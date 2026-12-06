import { and, count, desc, eq, inArray, sql, ilike, or, getTableColumns } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { accounts, users, depositRequests, depositTransactions, operatorNotifications, depositAlerts } from "@/db/schema";
import type { AuthContext } from "@/lib/auth/types";
import { AppError } from "@/lib/http";
import { transactionInput } from "@/lib/deposits/schemas";
import { audit } from "./audit";
import { lockOperator, paging, offset, reason, like, type Tx } from "./core";
import { cents, money } from "./finance";
export const requestQuery = paging.extend({ status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(), accountId: z.uuid().optional(), createdBy: z.uuid().optional(), type: z.enum(["all", "in", "out"]).default("all"), from: z.iso.date().optional(), to: z.iso.date().optional() });
export const reviewInput = z.object({ ids: z.array(z.uuid()).min(1).max(100).refine(x => new Set(x).size === x.length), reason: reason.optional() }).strict();
async function notify(tx: Tx, userIds: string[], type: string, resourceId: string, message: string) {
    if (userIds.length)
        await tx.insert(operatorNotifications).values(userIds.map(userId => ({ userId, type, resourceId, message })));
}
export async function submitDeposit(actor: AuthContext, accountId: string, input: z.infer<typeof transactionInput>, reversalOf?: string) {
    return getDb().transaction(async (tx) => {
        await lockOperator(tx, actor);
        const [account] = await tx.select({ id: accounts.id }).from(accounts).innerJoin(users, eq(users.id, accounts.ownerUserId)).where(and(eq(accounts.id, accountId), eq(accounts.active, true), eq(users.systemRole, "USER"))).for("update", { of: accounts });
        if (!account)
            throw new AppError(404, "ACCOUNT_NOT_FOUND", "활성 고객사가 없습니다.");
        let value = { ...input, amount: money(cents(input.amount)) };
        if (reversalOf) {
            const [original] = await tx.select().from(depositTransactions).where(and(eq(depositTransactions.id, reversalOf), eq(depositTransactions.accountId, accountId)));
            if (!original)
                throw new AppError(404, "TRANSACTION_NOT_FOUND", "거래가 없습니다.");
            if (original.reversalOf)
                throw new AppError(409, "REVERSAL_NOT_ALLOWED", "취소 거래를 다시 취소할 수 없습니다.");
            value = { ...value, amount: money(-cents(original.amount)), orderCode: original.orderCode ?? undefined };
        }
        const [prior] = await tx.select().from(depositRequests).where(and(eq(depositRequests.accountId, accountId), eq(depositRequests.requestKey, input.requestKey)));
        if (prior) {
            if (prior.amount !== value.amount || prior.description !== value.description || prior.occurredOn !== value.occurredOn || prior.orderCode !== (value.orderCode ?? null) || prior.reversalOf !== (reversalOf ?? null))
                throw new AppError(409, "IDEMPOTENCY_CONFLICT", "같은 requestKey에 다른 요청이 있습니다.");
            return prior;
        }
        if (reversalOf) {
            const [existing] = await tx.select({ id: depositTransactions.id }).from(depositTransactions).where(eq(depositTransactions.reversalOf, reversalOf));
            const [pending] = await tx.select({ id: depositRequests.id }).from(depositRequests).where(and(eq(depositRequests.reversalOf, reversalOf), inArray(depositRequests.status, ["PENDING", "APPROVED"])));
            if (existing || pending)
                throw new AppError(409, "ALREADY_REVERSED", "취소 처리 중이거나 이미 취소된 거래입니다.");
        }
        const [request] = await tx.insert(depositRequests).values({ ...value, accountId, createdBy: actor.userId, reversalOf }).returning();
        await audit(tx, actor.userId, "DEPOSIT", "REQUEST", request.id, undefined, { amount: request.amount, reversalOf: reversalOf ?? null }, accountId);
        // Keep recipients present until the notification insert commits.
        const reviewers = await tx.select({ id: users.id }).from(users).where(and(eq(users.systemRole, "SUPER_ADMIN"), eq(users.status, "ACTIVE"))).orderBy(users.id).for("key share");
        await notify(tx, reviewers.map(x => x.id), "DEPOSIT_PENDING", request.id, "예치금 승인 요청이 등록되었습니다.");
        return request;
    });
}
export async function listDepositRequests(q: z.infer<typeof requestQuery>) {
    const where = and(q.status ? eq(depositRequests.status, q.status) : undefined, q.accountId ? eq(depositRequests.accountId, q.accountId) : undefined, q.createdBy ? eq(depositRequests.createdBy, q.createdBy) : undefined, q.type === "all" ? undefined : q.type === "in" ? sql `${depositRequests.amount}>0` : sql `${depositRequests.amount}<0`, q.from ? sql `${depositRequests.occurredOn}>=${q.from}` : undefined, q.to ? sql `${depositRequests.occurredOn}<=${q.to}` : undefined, q.q ? or(ilike(depositRequests.description, like(q.q)), ilike(accounts.name, like(q.q))) : undefined);
    const [items, total] = await Promise.all([getDb().select({ ...getTableColumns(depositRequests), customerName: accounts.name, createdByName: users.name }).from(depositRequests).innerJoin(accounts, eq(accounts.id, depositRequests.accountId)).innerJoin(users, eq(users.id, depositRequests.createdBy)).where(where).orderBy(desc(depositRequests.createdAt), desc(depositRequests.id)).limit(q.pageSize).offset(offset(q)), getDb().select({ total: count() }).from(depositRequests).innerJoin(accounts, eq(accounts.id, depositRequests.accountId)).where(where)]);
    // Preview is informational; approval always uses the current ledger inside its transaction.
    const enriched = await Promise.all(items.map(async (item) => {
        const [b] = await getDb().select({ balance: sql<string> `coalesce(sum(${depositTransactions.amount}),0)::text` }).from(depositTransactions).where(eq(depositTransactions.accountId, item.accountId));
        return { ...item, currentBalance: money(cents(b.balance)), projectedBalance: money(cents(b.balance) + (item.status === "PENDING" ? cents(item.amount) : BigInt(0))) };
    }));
    return { items: enriched, total: total[0].total, page: q.page, pageSize: q.pageSize, currency: "CNY" };
}
export async function reviewDeposits(actor: AuthContext, input: z.infer<typeof reviewInput>, action: "APPROVED" | "REJECTED") {
    if (action === "REJECTED")
        reason.parse(input.reason);
    return getDb().transaction(async (tx) => {
        await lockOperator(tx, actor, true);
        const requests = await tx.select().from(depositRequests).where(inArray(depositRequests.id, [...input.ids].sort())).orderBy(depositRequests.id).for("update");
        if (requests.length !== input.ids.length)
            throw new AppError(404, "REQUEST_NOT_FOUND", "승인 요청이 없습니다.");
        if (requests.some(r => r.status !== "PENDING" && r.status !== action))
            throw new AppError(409, "REQUEST_ALREADY_REVIEWED", "이미 다른 결과로 처리한 요청입니다.");
        for (const accountId of [...new Set(requests.map(r => r.accountId))].sort()) {
            const [a] = await tx.select().from(accounts).where(eq(accounts.id, accountId)).for("update");
            if (action === "APPROVED" && !a?.active)
                throw new AppError(409, "ACCOUNT_INACTIVE", "이용 중지 고객사는 승인할 수 없습니다.");
        }
        const results = [];
        for (const r of requests) {
            if (r.status === action) {
                results.push(r);
                continue;
            }
            let transactionId: string | null = null;
            if (action === "APPROVED") {
                if (r.reversalOf) {
                    const [existing] = await tx.select({ id: depositTransactions.id }).from(depositTransactions).where(eq(depositTransactions.reversalOf, r.reversalOf));
                    if (existing)
                        throw new AppError(409, "ALREADY_REVERSED", "이미 취소된 거래입니다.");
                }
                const [entry] = await tx.insert(depositTransactions).values({ accountId: r.accountId, amount: r.amount, description: r.description, occurredOn: r.occurredOn, orderCode: r.orderCode, requestKey: r.id, createdBy: r.createdBy, reversalOf: r.reversalOf }).returning();
                transactionId = entry.id;
                await tx.insert(depositAlerts).values({ accountId: r.accountId, createdBy: actor.userId, type: "confirmed", message: `예치금 ${r.amount} CNY 내역이 승인되었습니다.`, link: "history" });
            }
            const [updated] = await tx.update(depositRequests).set({ status: action, reviewedBy: actor.userId, reviewedAt: new Date(), reviewReason: input.reason ?? null, transactionId }).where(eq(depositRequests.id, r.id)).returning();
            await audit(tx, actor.userId, "DEPOSIT", action, r.id, input.reason, { transactionId, amount: r.amount }, r.accountId);
            await notify(tx, [r.createdBy], `DEPOSIT_${action}`, r.id, action === "REJECTED" ? `예치금 요청 반려: ${input.reason}` : "예치금 요청이 승인되었습니다.");
            results.push(updated);
        }
        return { items: results };
    });
}
export async function operatorInbox(actor: AuthContext, q: z.infer<typeof paging>) {
    const where = eq(operatorNotifications.userId, actor.userId);
    const [items, total, unread] = await Promise.all([getDb().select().from(operatorNotifications).where(where).orderBy(desc(operatorNotifications.createdAt), desc(operatorNotifications.id)).limit(q.pageSize).offset(offset(q)), getDb().select({ total: count() }).from(operatorNotifications).where(where), getDb().select({ total: count() }).from(operatorNotifications).where(and(where, sql `${operatorNotifications.readAt} is null`))]);
    return { items, total: total[0].total, unread: unread[0].total, page: q.page, pageSize: q.pageSize };
}
export async function readOperatorNotification(actor: AuthContext, id: string) {
    const [r] = await getDb().update(operatorNotifications).set({ readAt: sql `coalesce(${operatorNotifications.readAt},now())` }).where(and(eq(operatorNotifications.id, id), eq(operatorNotifications.userId, actor.userId))).returning();
    if (!r)
        throw new AppError(404, "NOTIFICATION_NOT_FOUND", "알림이 없습니다.");
    return r;
}
