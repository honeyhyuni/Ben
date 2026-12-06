import { NextRequest } from "next/server";
import { endpoint, operator, query } from "@/lib/operations/core";
import * as o from "@/lib/operations/overview";
export async function GET(req: NextRequest) {
    return endpoint(async () => {
        await operator(req);
        return o.globalDeposits(o.depositQuery.parse(query(req)));
    });
}
