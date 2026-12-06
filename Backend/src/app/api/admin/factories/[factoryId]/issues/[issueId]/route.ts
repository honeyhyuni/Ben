import { NextRequest } from "next/server";
import { z } from "zod";
import { endpoint, operator, body, uuid } from "@/lib/operations/core";
import * as f from "@/lib/operations/factories";
export async function PATCH(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        const a = await operator(req);
        const p = await ctx.params;
        const b = await body(req, z.object({ resolved: z.boolean() }).strict());
        return f.resolveIssue(a, uuid(p.factoryId), uuid(p.issueId), b.resolved);
    });
}
