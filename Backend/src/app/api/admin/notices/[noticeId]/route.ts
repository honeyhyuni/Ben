import { NextRequest } from "next/server";
import { endpoint, operator, body, uuid } from "@/lib/operations/core";
import * as n from "@/lib/operations/notices";
export async function GET(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        await operator(req);
        return n.noticeDetail(uuid((await ctx.params).noticeId));
    });
}
export async function PUT(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        const a = await operator(req);
        return n.saveNotice(a, await body(req, n.noticeInput), uuid((await ctx.params).noticeId));
    });
}
export async function DELETE(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        const a = await operator(req);
        return n.archiveNotice(a, uuid((await ctx.params).noticeId));
    });
}
