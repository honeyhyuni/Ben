import { NextRequest } from "next/server";
import { endpoint, operator, uuid } from "@/lib/operations/core";
import * as f from "@/lib/operations/files";
export async function GET(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        await operator(req);
        return f.listFiles('factory', uuid((await ctx.params).factoryId));
    });
}
export async function POST(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        const a = await operator(req);
        return f.upload('factory', uuid((await ctx.params).factoryId), a, req);
    });
}
