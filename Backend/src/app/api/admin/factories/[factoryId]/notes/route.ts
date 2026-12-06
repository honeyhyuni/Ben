import { NextRequest } from "next/server";
import { z } from "zod";
import { endpoint, operator, body, uuid } from "@/lib/operations/core";
import * as f from "@/lib/operations/factories";
export async function POST(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        const a = await operator(req);
        const b = await body(req, z.object({ content: z.string().trim().min(1).max(5000) }).strict());
        return f.addNote(a, uuid((await ctx.params).factoryId), b.content);
    });
}
