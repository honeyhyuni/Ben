import { NextRequest } from "next/server";
import { endpoint, uuid } from "@/lib/operations/core";
import { requireAuth } from "@/lib/auth/request-auth";
import * as n from "@/lib/operations/notices";
export async function GET(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        const a = await requireAuth(req);
        return n.noticeDetail(uuid((await ctx.params).noticeId), a);
    });
}
