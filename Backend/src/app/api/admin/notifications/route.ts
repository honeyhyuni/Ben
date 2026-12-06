import { NextRequest } from "next/server";
import { endpoint, operator, query, paging } from "@/lib/operations/core";
import { operatorInbox } from "@/lib/operations/deposit-approval";
export async function GET(req: NextRequest) {
    return endpoint(async () => operatorInbox(await operator(req), paging.parse(query(req))));
}
