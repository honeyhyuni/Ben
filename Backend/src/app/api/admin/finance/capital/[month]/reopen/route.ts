import { NextRequest } from "next/server";
import { z } from "zod";
import { endpoint, operator, body, reason } from "@/lib/operations/core";
import * as f from "@/lib/operations/finance";
export async function POST(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        const a = await operator(req, true);
        const b = await body(req, z.object({ expectedRevision: z.number().int().positive(), reason }).strict());
        return f.transition(a, 'CAPITAL', f.monthSchema.parse((await ctx.params).month), b.expectedRevision, false, b.reason);
    });
}
