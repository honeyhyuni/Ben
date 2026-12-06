import { NextRequest } from "next/server";
import { endpoint, operator, body, uuid } from "@/lib/operations/core";
import * as f from "@/lib/operations/factories";
export async function GET(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        await operator(req);
        return f.detail(uuid((await ctx.params).factoryId));
    });
}
export async function PUT(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        const a = await operator(req);
        return f.saveFactory(a, await body(req, f.factoryInput), uuid((await ctx.params).factoryId));
    });
}
