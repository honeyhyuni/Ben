import { NextRequest } from "next/server";
import { endpoint, operator, uuid } from "@/lib/operations/core";
import * as f from "@/lib/operations/files";
export async function GET(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        await operator(req);
        return f.listFiles('notice', uuid((await ctx.params).noticeId));
    });
}
export async function POST(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        const a = await operator(req);
        return f.upload('notice', uuid((await ctx.params).noticeId), a, req);
    });
}
