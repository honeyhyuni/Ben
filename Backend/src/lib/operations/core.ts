import { and, count, eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db/client";
import { accountMembers, accounts, users } from "@/db/schema";
import { requireAuth } from "@/lib/auth/request-auth";
import { currentRole } from "@/lib/auth/roles";
import type { AuthContext } from "@/lib/auth/types";
import { AppError, jsonError } from "@/lib/http";
import { readRequestBody } from "@/lib/request-body";
export type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
export const paging = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20), q: z.string().trim().max(100).default("") });
export const reason = z.string().trim().min(1).max(500);
export const uuid = (value: unknown) => z.uuid().parse(value);
export const like = (s: string) => `%${s.replace(/[\\%_]/g, "\\$&")}%`;
export const offset = (q: {
    page: number;
    pageSize: number;
}) => (q.page - 1) * q.pageSize;
export const body = async <T extends z.ZodType>(req: Request, schema: T) => schema.parse(await readRequestBody(req)) as z.output<T>;
export async function operator(req: NextRequest, superOnly = false) {
    const actor = await requireAuth(req);
    const live = await currentRole(actor);
    if (!(superOnly ? live.accountRole === "SUPER_ADMIN" : ["ADMIN", "SUPER_ADMIN"].includes(live.accountRole)))
        throw new AppError(403, "ADMIN_REQUIRED", "운영 권한이 없습니다.");
    return actor;
}
export async function lockOperator(tx: Tx, actor: AuthContext, superOnly = false) {
    await tx.execute(sql `select pg_advisory_xact_lock(76423981)`);
    const [u] = await tx.select({ role: users.systemRole }).from(users).innerJoin(accountMembers, eq(accountMembers.userId, users.id)).innerJoin(accounts, eq(accounts.id, accountMembers.accountId))
        .where(and(eq(users.id, actor.userId), eq(users.status, "ACTIVE"), eq(accountMembers.id, actor.memberId), eq(accountMembers.status, "ACTIVE"), eq(accounts.active, true)));
    if (!u || !(superOnly ? u.role === "SUPER_ADMIN" : ["SUPER_ADMIN", "BEN_ADMIN"].includes(u.role)))
        throw new AppError(403, "ADMIN_REQUIRED", "운영 권한이 없습니다.");
}
export const query = (req: NextRequest) => Object.fromEntries(req.nextUrl.searchParams);
export async function endpoint(fn: () => Promise<unknown>, status = 200) {
    try {
        const result = await fn();
        return result instanceof Response ? result : NextResponse.json(result, { status, headers: { "Cache-Control": "private, no-store" } });
    }
    catch (e) {
        const code = (e as {
            cause?: {
                code?: string;
            };
            code?: string;
        })?.cause?.code ?? (e as {
            code?: string;
        })?.code;
        const response = jsonError(code === "23505" ? new AppError(409, "ALREADY_EXISTS", "이미 등록된 값입니다.") : e);
        response.headers.set("Cache-Control", "private, no-store");
        return response;
    }
}
export { count };
