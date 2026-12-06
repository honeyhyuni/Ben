import { NextRequest } from "next/server";
import { endpoint, operator, body, uuid } from "@/lib/operations/core";
import * as s from "@/lib/operations/staff";
export async function PATCH(req: NextRequest, ctx: {
    params: Promise<Record<string, string>>;
}) {
    return endpoint(async () => {
        const a = await operator(req, true);
        return s.updateStaff(a, uuid((await ctx.params).userId), await body(req, s.staffUpdate));
    });
}
