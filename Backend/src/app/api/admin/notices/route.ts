import { NextRequest } from "next/server";
import { endpoint, operator, body, query, paging } from "@/lib/operations/core";
import * as n from "@/lib/operations/notices";
export async function GET(req: NextRequest) {
    return endpoint(async () => {
        await operator(req);
        return n.listNotices(paging.parse(query(req)));
    });
}
export async function POST(req: NextRequest) {
    return endpoint(async () => {
        const a = await operator(req);
        return n.saveNotice(a, await body(req, n.noticeInput));
    });
}
