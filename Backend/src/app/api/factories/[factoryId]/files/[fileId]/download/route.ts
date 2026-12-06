import { NextRequest } from "next/server";
import { endpoint, uuid } from "@/lib/operations/core";
import { requireAuth } from "@/lib/auth/request-auth";
import * as f from "@/lib/operations/files";
export async function GET(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        const a = await requireAuth(req);
        const p = await ctx.params;
        return f.download('factory', uuid(p.factoryId), uuid(p.fileId), a);
    });
}
