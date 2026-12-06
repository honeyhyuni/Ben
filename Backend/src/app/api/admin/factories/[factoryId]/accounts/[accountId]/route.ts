import { NextRequest } from "next/server";
import { z } from "zod";
import { endpoint, operator, body, uuid } from "@/lib/operations/core";
import * as f from "@/lib/operations/factories";
export async function PUT(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        const a = await operator(req);
        const p = await ctx.params;
        const b = await body(req, z.object({ status: z.enum(["ACTIVE", "ARCHIVED"]) }).strict());
        return f.connectFactory(a, uuid(p.factoryId), uuid(p.accountId), b.status);
    });
}
