import { NextRequest } from "next/server";
import { endpoint, operator, query } from "@/lib/operations/core";
import { listDepositRequests, requestQuery } from "@/lib/operations/deposit-approval";
export async function GET(req: NextRequest) {
    return endpoint(async () => {
        await operator(req);
        return listDepositRequests(requestQuery.parse(query(req)));
    });
}
