import { NextRequest } from "next/server";
import { endpoint, operator, body, query, paging } from "@/lib/operations/core";
import * as s from "@/lib/operations/staff";
export async function GET(req: NextRequest) {
    return endpoint(async () => {
        await operator(req, true);
        return s.listStaff(paging.parse(query(req)));
    });
}
export async function POST(req: NextRequest) {
    return endpoint(async () => {
        const a = await operator(req, true);
        return s.createStaff(a, await body(req, s.staffInput));
    });
}
