import { and, asc, count, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { accounts, accountFactories, factories, factoryPrivateProfiles, factoryTags, factoryNotes, factoryIssues, users } from "@/db/schema";
import type { AuthContext } from "@/lib/auth/types";
import { AppError } from "@/lib/http";
import { audit } from "./audit";
import { like, lockOperator, offset, paging } from "./core";
const text = z.string().trim().max(500);
export const factoryInput = z.object({
    code: z.string().trim().min(1).max(50).regex(/^[a-zA-Z0-9_-]+$/), name: z.string().trim().min(1).max(160), legalName: text.nullable().default(null),
    countryCode: z.string().regex(/^[A-Z]{2}$/).default("CN"), region: text.min(1), address: text.default(""), primaryCategory: text.min(1),
    grade: z.enum(["GOOD", "EXCELLENT"]).default("GOOD"), status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
    tags: z.array(z.string().trim().min(1).max(50)).max(30).default([]), managerUserId: z.uuid().nullable().default(null),
    items: text.default(""), capacity: text.default(""), moq: text.default(""), lead: text.default(""), sample: text.default(""), payment: text.default(""),
    contactName: text.default(""), contactTitle: text.default(""), wechat: text.default(""), phone: text.default(""), email: z.union([z.email().max(254), z.literal("")]).default(""),
}).strict();
export const factoryQuery = paging.extend({ status: z.enum(["ALL", "ACTIVE", "INACTIVE"]).default("ALL") });
export async function listFactories(q: z.infer<typeof factoryQuery>) {
    const where = and(q.q ? or(ilike(factories.name, like(q.q)), ilike(factories.code, like(q.q)), ilike(factories.region, like(q.q))) : undefined, q.status === "ALL" ? undefined : eq(factories.status, q.status));
    const [items, totals] = await Promise.all([getDb().select().from(factories).where(where).orderBy(asc(factories.name), asc(factories.id)).limit(q.pageSize).offset(offset(q)), getDb().select({ total: count() }).from(factories).where(where)]);
    return { items, total: totals[0].total, page: q.page, pageSize: q.pageSize };
}
export async function requireFactory(id: string) {
    const [f] = await getDb().select().from(factories).where(eq(factories.id, id));
    if (!f)
        throw new AppError(404, "FACTORY_NOT_FOUND", "공장이 없습니다.");
    return f;
}
export async function detail(id: string) {
    const factory = await requireFactory(id);
    const db = getDb();
    const [profile, tags, connections, notes] = await Promise.all([db.select().from(factoryPrivateProfiles).where(eq(factoryPrivateProfiles.factoryId, id)), db.select({ tag: factoryTags.tag }).from(factoryTags).where(eq(factoryTags.factoryId, id)), db.select({ accountId: accountFactories.accountId, name: accounts.name, status: accountFactories.status }).from(accountFactories).innerJoin(accounts, eq(accounts.id, accountFactories.accountId)).where(eq(accountFactories.factoryId, id)), db.select({ id: factoryNotes.id, content: factoryNotes.content, actorUserId: factoryNotes.actorUserId, createdAt: factoryNotes.createdAt }).from(factoryNotes).where(eq(factoryNotes.factoryId, id)).orderBy(desc(factoryNotes.createdAt)).limit(100)]);
    return { factory, internal: profile[0] ?? null, tags: tags.map(x => x.tag), accounts: connections, notes };
}
export async function saveFactory(actor: AuthContext, input: z.infer<typeof factoryInput>, id?: string) {
    return getDb().transaction(async (tx) => {
        await lockOperator(tx, actor);
        if (id) {
            const [row] = await tx.select().from(factories).where(eq(factories.id, id)).for("update");
            if (!row)
                throw new AppError(404, "FACTORY_NOT_FOUND", "공장이 없습니다.");
        }
        if (input.managerUserId) {
            const [u] = await tx.select().from(users).where(and(eq(users.id, input.managerUserId), eq(users.status, "ACTIVE"), inArray(users.systemRole, ["SUPER_ADMIN", "BEN_ADMIN"])));
            if (!u)
                throw new AppError(400, "INVALID_MANAGER", "활성 운영자를 선택하세요.");
        }
        const { tags, managerUserId, items, capacity, moq, lead, sample, payment, contactName, contactTitle, wechat, phone, email, ...publicFields } = input;
        const [row] = id ? await tx.update(factories).set({ ...publicFields, updatedAt: new Date() }).where(eq(factories.id, id)).returning() : await tx.insert(factories).values(publicFields).returning();
        const profile = { factoryId: row.id, managerUserId, items, capacity, moq, lead, sample, payment, contactName, contactTitle, wechat, phone, email, updatedAt: new Date() };
        await tx.insert(factoryPrivateProfiles).values(profile).onConflictDoUpdate({ target: factoryPrivateProfiles.factoryId, set: profile });
        await tx.delete(factoryTags).where(eq(factoryTags.factoryId, row.id));
        if (tags.length)
            await tx.insert(factoryTags).values([...new Set(tags)].map(tag => ({ factoryId: row.id, tag })));
        await audit(tx, actor.userId, "FACTORY", id ? "UPDATE" : "CREATE", row.id);
        return row;
    });
}
export async function connectFactory(actor: AuthContext, id: string, accountId: string, status: "ACTIVE" | "ARCHIVED") {
    return getDb().transaction(async (tx) => {
        await lockOperator(tx, actor);
        const [f] = await tx.select().from(factories).where(eq(factories.id, id)).for("update");
        if (!f)
            throw new AppError(404, "FACTORY_NOT_FOUND", "공장이 없습니다.");
        const [a] = await tx.select({ id: accounts.id }).from(accounts).innerJoin(users, eq(users.id, accounts.ownerUserId)).where(and(eq(accounts.id, accountId), eq(users.systemRole, "USER")));
        if (!a)
            throw new AppError(404, "CUSTOMER_NOT_FOUND", "고객사가 없습니다.");
        const [row] = await tx.insert(accountFactories).values({ factoryId: id, accountId, status }).onConflictDoUpdate({ target: [accountFactories.accountId, accountFactories.factoryId], set: { status, updatedAt: new Date() } }).returning();
        await audit(tx, actor.userId, "FACTORY", "CONNECTION", id, undefined, { status }, accountId);
        return row;
    });
}
export async function addNote(actor: AuthContext, id: string, content: string) {
    return getDb().transaction(async (tx) => {
        await lockOperator(tx, actor);
        await requireFactory(id);
        const [row] = await tx.insert(factoryNotes).values({ factoryId: id, actorUserId: actor.userId, content }).returning();
        await audit(tx, actor.userId, "FACTORY", "NOTE", id);
        return row;
    });
}
export const issueInput = z.object({ accountId: z.uuid(), type: z.enum(["DELAY", "DEFECT", "ETC"]), title: z.string().trim().min(1).max(300), orderCode: z.string().trim().max(100).nullable().default(null), occurredAt: z.iso.datetime({ offset: true }) }).strict();
export async function issues(id: string, q: z.infer<typeof paging>) {
    await requireFactory(id);
    const [items, total] = await Promise.all([getDb().select().from(factoryIssues).where(eq(factoryIssues.factoryId, id)).orderBy(desc(factoryIssues.occurredAt)).limit(q.pageSize).offset(offset(q)), getDb().select({ total: count() }).from(factoryIssues).where(eq(factoryIssues.factoryId, id))]);
    return { items, total: total[0].total, page: q.page, pageSize: q.pageSize };
}
export async function addIssue(actor: AuthContext, id: string, input: z.infer<typeof issueInput>) {
    return getDb().transaction(async (tx) => {
        await lockOperator(tx, actor);
        const [link] = await tx.select().from(accountFactories).where(and(eq(accountFactories.factoryId, id), eq(accountFactories.accountId, input.accountId), eq(accountFactories.status, "ACTIVE")));
        if (!link)
            throw new AppError(404, "FACTORY_NOT_FOUND", "거래 연결이 없습니다.");
        const [row] = await tx.insert(factoryIssues).values({ ...input, factoryId: id, occurredAt: new Date(input.occurredAt) }).returning();
        await audit(tx, actor.userId, "FACTORY", "ISSUE_CREATE", row.id, undefined, {}, input.accountId);
        return row;
    });
}
export async function resolveIssue(actor: AuthContext, id: string, issueId: string, resolved: boolean) {
    return getDb().transaction(async (tx) => {
        await lockOperator(tx, actor);
        const [row] = await tx.update(factoryIssues).set({ resolved, resolvedAt: resolved ? new Date() : null }).where(and(eq(factoryIssues.id, issueId), eq(factoryIssues.factoryId, id))).returning();
        if (!row)
            throw new AppError(404, "ISSUE_NOT_FOUND", "이슈가 없습니다.");
        await audit(tx, actor.userId, "FACTORY", "ISSUE_RESOLVE", row.id, undefined, { resolved }, row.accountId);
        return row;
    });
}
