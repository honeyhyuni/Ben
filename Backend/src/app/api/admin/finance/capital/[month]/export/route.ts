import { NextRequest } from "next/server";
import { endpoint, operator } from "@/lib/operations/core";
import * as f from "@/lib/operations/finance";
export async function GET(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        await operator(req, true);
        return f.exportCsv('CAPITAL', f.monthSchema.parse((await ctx.params).month));
    });
}
