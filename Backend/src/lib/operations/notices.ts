import { and, count, desc, eq, ilike, inArray, isNull, lte, gt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { notices, noticeTargets, noticeReads, accounts, users } from "@/db/schema";
import type { AuthContext } from "@/lib/auth/types";
import { AppError } from "@/lib/http";
import { audit } from "./audit";
import { like, lockOperator, offset, paging } from "./core";
export const noticeInput = z.object({ title: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(20000), audience: z.enum(["ALL", "SELECTED"]), accountIds: z.array(z.uuid()).max(500).default([]), status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).default("DRAFT"), pinned: z.boolean().default(false), popup: z.boolean().default(false), startsAt: z.iso.datetime({ offset: true }), endsAt: z.iso.datetime({ offset: true }).nullable().default(null) }).strict().refine(x => !x.endsAt || Date.parse(x.endsAt) > Date.parse(x.startsAt), "종료일은 시작일 이후여야 합니다.").refine(x => x.audience === "ALL" ? x.accountIds.length === 0 : x.accountIds.length > 0, "대상 고객사를 확인하세요.");
export function visible(accountId: string) {
    const now = new Date();
    return and(eq(notices.status, "PUBLISHED"), lte(notices.startsAt, now), or(isNull(notices.endsAt), gt(notices.endsAt, now)), or(eq(notices.audience, "ALL"), sql `exists(select 1 from notice_targets where notice_id=${notices.id} and account_id=${accountId})`));
}
export async function getNotice(id: string, actor?: AuthContext) {
    const [row] = await getDb().select().from(notices).where(and(eq(notices.id, id), actor ? visible(actor.accountId) : undefined));
    if (!row)
        throw new AppError(404, "NOTICE_NOT_FOUND", "공지가 없습니다.");
    return row;
}
export async function listNotices(q: z.infer<typeof paging>, actor?: AuthContext) {
    const where = and(actor ? visible(actor.accountId) : undefined, q.q ? ilike(notices.title, like(q.q)) : undefined);
    const [items, totals] = await Promise.all([getDb().select({ id: notices.id, title: notices.title, status: notices.status, audience: notices.audience, pinned: notices.pinned, popup: notices.popup, startsAt: notices.startsAt, endsAt: notices.endsAt, createdAt: notices.createdAt, views: sql<number> `(select count(*)::int from notice_reads where notice_id=${notices.id})` }).from(notices).where(where).orderBy(desc(notices.pinned), desc(notices.createdAt), desc(notices.id)).limit(q.pageSize).offset(offset(q)), getDb().select({ total: count() }).from(notices).where(where)]);
    return { items, total: totals[0].total, page: q.page, pageSize: q.pageSize };
}
export async function noticeDetail(id: string, actor?: AuthContext) {
    const row = await getNotice(id, actor);
    if (actor)
        return row;
    const targets = await getDb().select({ accountId: noticeTargets.accountId }).from(noticeTargets).where(eq(noticeTargets.noticeId, id));
    return { ...row, accountIds: targets.map(x => x.accountId) };
}
export async function saveNotice(actor: AuthContext, input: z.infer<typeof noticeInput>, id?: string) {
    return getDb().transaction(async (tx) => {
        await lockOperator(tx, actor);
        if (id) {
            const [row] = await tx.select().from(notices).where(eq(notices.id, id)).for("update");
            if (!row)
                throw new AppError(404, "NOTICE_NOT_FOUND", "공지가 없습니다.");
        }
        const ids = [...new Set(input.accountIds)];
        if (ids.length) {
            const found = await tx.select({ id: accounts.id }).from(accounts).innerJoin(users, eq(users.id, accounts.ownerUserId)).where(and(inArray(accounts.id, ids), eq(users.systemRole, "USER")));
            if (found.length !== ids.length)
                throw new AppError(400, "INVALID_TARGET", "고객사 대상을 확인하세요.");
        }
        const { accountIds: _, ...fields } = input;
        void _;
        const values = { ...fields, startsAt: new Date(input.startsAt), endsAt: input.endsAt ? new Date(input.endsAt) : null, updatedAt: new Date() };
        const [row] = id ? await tx.update(notices).set(values).where(eq(notices.id, id)).returning() : await tx.insert(notices).values({ ...values, createdBy: actor.userId }).returning();
        await tx.delete(noticeTargets).where(eq(noticeTargets.noticeId, row.id));
        if (ids.length)
            await tx.insert(noticeTargets).values(ids.map(accountId => ({ noticeId: row.id, accountId })));
        await audit(tx, actor.userId, "NOTICE", id ? "UPDATE" : "CREATE", row.id);
        return row;
    });
}
export async function archiveNotice(actor: AuthContext, id: string) {
    return getDb().transaction(async (tx) => {
        await lockOperator(tx, actor);
        const [row] = await tx.update(notices).set({ status: "ARCHIVED", updatedAt: new Date() }).where(eq(notices.id, id)).returning();
        if (!row)
            throw new AppError(404, "NOTICE_NOT_FOUND", "공지가 없습니다.");
        await audit(tx, actor.userId, "NOTICE", "ARCHIVE", id);
        return { id, status: row.status };
    });
}
export async function readNotice(actor: AuthContext, id: string) {
    await getNotice(id, actor);
    await getDb().insert(noticeReads).values({ noticeId: id, userId: actor.userId }).onConflictDoNothing();
    return { read: true };
}
