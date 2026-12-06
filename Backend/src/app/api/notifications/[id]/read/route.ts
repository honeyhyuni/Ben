import { NextRequest } from "next/server";
import { z } from "zod";
import { endpoint, body, uuid } from "@/lib/operations/core";
import { requireAuth } from "@/lib/auth/request-auth";
import * as o from "@/lib/operations/overview";
export async function POST(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        const a = await requireAuth(req);
        const b = await body(req, z.object({ source: z.enum(["NOTICE", "DEPOSIT"]) }).strict());
        return o.markNotification(a, b.source, uuid((await ctx.params).id));
    });
}
