import { NextRequest } from "next/server";
import { endpoint, operator, uuid } from "@/lib/operations/core";
import { readOperatorNotification } from "@/lib/operations/deposit-approval";
export async function POST(req: NextRequest, ctx: {
    params: Promise<{
        id: string;
    }>;
}) {
    return endpoint(async () => readOperatorNotification(await operator(req), uuid((await ctx.params).id)));
}
