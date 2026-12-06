import { NextRequest } from "next/server";
import { endpoint, operator, body } from "@/lib/operations/core";
import * as f from "@/lib/operations/finance";
export async function GET(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        await operator(req, true);
        return f.detail('CAPITAL', f.monthSchema.parse((await ctx.params).month));
    });
}
export async function PUT(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        const a = await operator(req, true);
        return f.save(a, 'CAPITAL', f.monthSchema.parse((await ctx.params).month), await body(req, f.financeInput));
    });
}
