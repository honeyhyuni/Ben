import { randomUUID } from "node:crypto";
import { and, asc, count, eq, ilike, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { users, accounts, accountMembers, localCredentials, benStaffProfiles } from "@/db/schema";
import type { AuthContext } from "@/lib/auth/types";
import { hashPassword } from "@/lib/auth/password";
import { revokeMemberSessions } from "@/lib/auth/session-store";
import { AppError } from "@/lib/http";
import { audit } from "./audit";
import { like, lockOperator, offset, paging, reason } from "./core";
export const staffInput = z.object({ email: z.email().max(254).transform(s => s.toLowerCase()), name: z.string().trim().min(1).max(80), password: z.string().min(10).max(128), systemRole: z.enum(["BEN_ADMIN", "SUPER_ADMIN"]), title: z.string().trim().max(100).default("") }).strict();
export const staffUpdate = z.object({ systemRole: z.enum(["BEN_ADMIN", "SUPER_ADMIN"]).optional(), active: z.boolean().optional(), name: z.string().trim().min(1).max(80).optional(), title: z.string().trim().max(100).optional(), reason }).strict().refine(x => Object.keys(x).length > 1, "변경할 값이 필요합니다.");
export async function listStaff(q: z.infer<typeof paging>) {
    const where = and(inArray(users.systemRole, ["SUPER_ADMIN", "BEN_ADMIN"]), q.q ? or(ilike(users.name, like(q.q)), ilike(users.email, like(q.q))) : undefined);
    const [items, totals] = await Promise.all([getDb().select({ id: users.id, name: users.name, email: users.email, systemRole: users.systemRole, status: users.status, lastLoginAt: users.lastLoginAt, title: benStaffProfiles.title }).from(users).leftJoin(benStaffProfiles, eq(benStaffProfiles.userId, users.id)).where(where).orderBy(asc(users.name), asc(users.id)).limit(q.pageSize).offset(offset(q)), getDb().select({ total: count() }).from(users).where(where)]);
    return { items, total: totals[0].total, page: q.page, pageSize: q.pageSize };
}
export async function createStaff(actor: AuthContext, input: z.infer<typeof staffInput>) {
    const passwordHash = await hashPassword(input.password);
    return getDb().transaction(async (tx) => {
        await lockOperator(tx, actor, true);
        const [u] = await tx.insert(users).values({ name: input.name, email: input.email, systemRole: input.systemRole }).returning({ id: users.id, name: users.name, email: users.email, systemRole: users.systemRole, status: users.status });
        const [a] = await tx.insert(accounts).values({ code: `ops-${randomUUID()}`, name: `BEN 운영 ${input.name}`, ownerUserId: u.id }).returning();
        const [m] = await tx.insert(accountMembers).values({ accountId: a.id, userId: u.id, type: "MAIN", role: "OWNER", authMethod: "LOCAL_ONLY", permissions: ["*"] }).returning();
        await tx.insert(localCredentials).values({ memberId: m.id, accountId: a.id, loginId: input.email, passwordHash });
        await tx.insert(benStaffProfiles).values({ userId: u.id, title: input.title });
        await audit(tx, actor.userId, "STAFF", "CREATE", u.id, undefined, { systemRole: u.systemRole });
        return u;
    });
}
export async function updateStaff(actor: AuthContext, id: string, input: z.infer<typeof staffUpdate>) {
    return getDb().transaction(async (tx) => {
        await lockOperator(tx, actor, true);
        const [u] = await tx.select().from(users).where(and(eq(users.id, id), inArray(users.systemRole, ["SUPER_ADMIN", "BEN_ADMIN"]))).for("update");
        if (!u)
            throw new AppError(404, "STAFF_NOT_FOUND", "운영자가 없습니다.");
        if (id === actor.userId && (input.active === false || input.systemRole === "BEN_ADMIN"))
            throw new AppError(409, "SELF_LOCKOUT", "본인의 권한을 해제할 수 없습니다.");
        if (u.systemRole === "SUPER_ADMIN" && u.status === "ACTIVE" && (input.active === false || input.systemRole === "BEN_ADMIN")) {
            const [n] = await tx.select({ total: count() }).from(users).where(and(eq(users.systemRole, "SUPER_ADMIN"), eq(users.status, "ACTIVE")));
            if (n.total <= 1)
                throw new AppError(409, "LAST_SUPER_ADMIN", "마지막 최고관리자는 비활성화할 수 없습니다.");
        }
        const members = await tx.select().from(accountMembers).where(eq(accountMembers.userId, id));
        if (input.active !== undefined || input.systemRole !== undefined)
            for (const m of members)
                await revokeMemberSessions(m.id);
        const [row] = await tx.update(users).set({ ...(input.name ? { name: input.name } : {}), ...(input.systemRole ? { systemRole: input.systemRole } : {}), ...(input.active !== undefined ? { status: input.active ? "ACTIVE" as const : "SUSPENDED" as const } : {}), updatedAt: new Date() }).where(eq(users.id, id)).returning({ id: users.id, name: users.name, email: users.email, systemRole: users.systemRole, status: users.status });
        if (input.title !== undefined)
            await tx.insert(benStaffProfiles).values({ userId: id, title: input.title }).onConflictDoUpdate({ target: benStaffProfiles.userId, set: { title: input.title, updatedAt: new Date() } });
        await audit(tx, actor.userId, "STAFF", "UPDATE", id, input.reason, { before: { role: u.systemRole, status: u.status }, after: { role: row.systemRole, status: row.status } });
        return row;
    });
}
