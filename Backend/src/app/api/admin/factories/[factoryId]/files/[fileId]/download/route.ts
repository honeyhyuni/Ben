import { NextRequest } from "next/server";
import { endpoint, operator, uuid } from "@/lib/operations/core";
import * as f from "@/lib/operations/files";
export async function GET(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        await operator(req);
        const p = await ctx.params;
        return f.download('factory', uuid(p.factoryId), uuid(p.fileId));
    });
}
