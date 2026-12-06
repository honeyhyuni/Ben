import { csvCell } from "@/lib/deposits/csv";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { financeDocuments } from "@/db/schema";
import type { AuthContext } from "@/lib/auth/types";
import { AppError } from "@/lib/http";
import { audit } from "./audit";
import { lockOperator, offset, paging } from "./core";
export const monthSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
export const kindSchema = z.enum(["CAPITAL", "SALES"]);
export const amount = z.string().regex(/^-?(0|[1-9]\d{0,12})(\.\d{1,2})?$/);
export function cents(v: string) {
    const negative = v.startsWith("-");
    const [a, b = ""] = v.replace(/^-/, "").split(".");
    return (negative ? -BigInt(1) : BigInt(1)) * (BigInt(a) * BigInt(100) + BigInt(b.padEnd(2, "0")));
}
export function money(v: bigint) {
    return `${v < 0 ? "-" : ""}${(v < 0 ? -v : v) / BigInt(100)}.${String((v < 0 ? -v : v) % BigInt(100)).padStart(2, "0")}`;
}
const line = z.object({ key: z.string().regex(/^[a-zA-Z0-9_-]{1,50}$/), label: z.string().trim().min(1).max(100), amount }).strict();
const unique = (rows: {
    key: string;
}[]) => new Set(rows.map(x => x.key)).size === rows.length;
export const capitalData = z.object({ capital: z.array(line).min(1).max(100).refine(unique), holdings: z.array(line).min(1).max(100).refine(unique) }).strict();
export const salesData = z.object({ lines: z.array(z.object({ key: line.shape.key, label: line.shape.label, sales: amount, profit: amount }).strict()).min(1).max(100).refine(unique) }).strict();
export const financeInput = z.object({ expectedRevision: z.number().int().min(0), data: z.unknown() }).strict();
export function totals(kind: string, data: unknown) {
    if (kind === "CAPITAL") {
        const d = capitalData.parse(data);
        const capital = d.capital.reduce((s, x) => s + cents(x.amount), BigInt(0)), holdings = d.holdings.reduce((s, x) => s + cents(x.amount), BigInt(0));
        return { currency: "CNY", capital: money(capital), holdings: money(holdings), difference: money(capital - holdings) };
    }
    const d = salesData.parse(data);
    return { currency: "CNY", sales: money(d.lines.reduce((s, x) => s + cents(x.sales), BigInt(0))), profit: money(d.lines.reduce((s, x) => s + cents(x.profit), BigInt(0))) };
}
export const financeQuery = paging.extend({ year: z.string().regex(/^20\d{2}$/).optional() });
export async function list(kind: string, q: z.infer<typeof financeQuery>) {
    const where = and(eq(financeDocuments.kind, kind), q.year ? sql `${financeDocuments.month} like ${q.year + "-%"}` : undefined);
    const [items, total] = await Promise.all([getDb().select().from(financeDocuments).where(where).orderBy(desc(financeDocuments.month)).limit(q.pageSize).offset(offset(q)), getDb().select({ total: count() }).from(financeDocuments).where(where)]);
    return { items: items.map(x => ({ ...x, totals: totals(kind, x.data) })), total: total[0].total, page: q.page, pageSize: q.pageSize };
}
export async function detail(kind: string, month: string) {
    const [r] = await getDb().select().from(financeDocuments).where(and(eq(financeDocuments.kind, kind), eq(financeDocuments.month, month)));
    if (!r)
        throw new AppError(404, "FINANCE_NOT_FOUND", "월 자료가 없습니다.");
    return { ...r, totals: totals(kind, r.data) };
}
export async function save(actor: AuthContext, kind: string, month: string, input: z.infer<typeof financeInput>) {
    const data = (kind === "CAPITAL" ? capitalData : salesData).parse(input.data);
    return getDb().transaction(async (tx) => {
        await lockOperator(tx, actor, true);
        const [prior] = await tx.select().from(financeDocuments).where(and(eq(financeDocuments.kind, kind), eq(financeDocuments.month, month))).for("update");
        if (prior?.status === "CONFIRMED")
            throw new AppError(409, "FINANCE_LOCKED", "확정된 자료는 재개방 후 수정하세요.");
        if ((prior?.revision ?? 0) !== input.expectedRevision)
            throw new AppError(409, "REVISION_CONFLICT", "다른 변경이 있습니다. 다시 조회하세요.");
        const [row] = prior ? await tx.update(financeDocuments).set({ data, revision: prior.revision + 1, updatedBy: actor.userId, updatedAt: new Date() }).where(eq(financeDocuments.id, prior.id)).returning() : await tx.insert(financeDocuments).values({ kind, month, data, updatedBy: actor.userId }).returning();
        await audit(tx, actor.userId, "FINANCE", "SAVE", row.id, undefined, { kind, month, revision: row.revision });
        return { ...row, totals: totals(kind, row.data) };
    });
}
export async function transition(actor: AuthContext, kind: string, month: string, expectedRevision: number, confirm: boolean, reason: string) {
    return getDb().transaction(async (tx) => {
        await lockOperator(tx, actor, true);
        const [r] = await tx.select().from(financeDocuments).where(and(eq(financeDocuments.kind, kind), eq(financeDocuments.month, month))).for("update");
        if (!r)
            throw new AppError(404, "FINANCE_NOT_FOUND", "자료가 없습니다.");
        if (r.revision !== expectedRevision)
            throw new AppError(409, "REVISION_CONFLICT", "다시 조회하세요.");
        if (r.status !== (confirm ? "DRAFT" : "CONFIRMED"))
            throw new AppError(409, "INVALID_TRANSITION", "현재 상태에서 처리할 수 없습니다.");
        const [row] = await tx.update(financeDocuments).set({ status: confirm ? "CONFIRMED" : "DRAFT", confirmedBy: confirm ? actor.userId : null, confirmedAt: confirm ? new Date() : null, revision: r.revision + 1, updatedAt: new Date(), updatedBy: actor.userId }).where(eq(financeDocuments.id, r.id)).returning();
        await audit(tx, actor.userId, "FINANCE", confirm ? "CONFIRM" : "REOPEN", r.id, reason, { revision: row.revision });
        return { ...row, totals: totals(kind, row.data) };
    });
}
export async function exportCsv(kind: string, month: string) {
    const d = await detail(kind, month);
    const lines = kind === "CAPITAL" ? (() => {
        const data = capitalData.parse(d.data);
        return [...data.capital.map(x => ["capital", x.label, x.amount]), ...data.holdings.map(x => ["holdings", x.label, x.amount])];
    })() : salesData.parse(d.data).lines.map(x => [x.label, x.sales, x.profit]);
    const header = kind === "CAPITAL" ? ["section", "label", "amount_CNY"] : ["label", "sales_CNY", "profit_CNY"];
    return new Response("\uFEFF" + [header, ...lines].map(r => r.map(csvCell).join(",")).join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${kind}-${month}.csv"`, "Cache-Control": "private, no-store" } });
}
