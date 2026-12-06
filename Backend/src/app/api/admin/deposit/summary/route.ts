import { NextRequest } from "next/server";
import { endpoint, operator } from "@/lib/operations/core";
import * as o from "@/lib/operations/overview";
export async function GET(req: NextRequest) {
    return endpoint(async () => {
        await operator(req);
        return o.depositSummary();
    });
}
