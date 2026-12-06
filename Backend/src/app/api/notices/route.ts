import { NextRequest } from "next/server";
import { endpoint, query, paging } from "@/lib/operations/core";
import { requireAuth } from "@/lib/auth/request-auth";
import * as n from "@/lib/operations/notices";
export async function GET(req: NextRequest) {
    return endpoint(async () => {
        const a = await requireAuth(req);
        return n.listNotices(paging.parse(query(req)), a);
    });
}
