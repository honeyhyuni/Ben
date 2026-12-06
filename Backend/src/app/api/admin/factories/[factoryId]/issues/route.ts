import { NextRequest } from "next/server";
import { endpoint, operator, body, query, uuid, paging } from "@/lib/operations/core";
import * as f from "@/lib/operations/factories";
export async function GET(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        await operator(req);
        return f.issues(uuid((await ctx.params).factoryId), paging.parse(query(req)));
    });
}
export async function POST(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        const a = await operator(req);
        return f.addIssue(a, uuid((await ctx.params).factoryId), await body(req, f.issueInput));
    });
}
