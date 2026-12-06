import { NextRequest } from "next/server";
import { endpoint, uuid } from "@/lib/operations/core";
import { requireAuth } from "@/lib/auth/request-auth";
import * as n from "@/lib/operations/notices";
export async function POST(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        const a = await requireAuth(req);
        return n.readNotice(a, uuid((await ctx.params).noticeId));
    });
}
