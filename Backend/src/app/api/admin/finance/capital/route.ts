import { NextRequest } from "next/server";
import { endpoint, operator, query } from "@/lib/operations/core";
import * as f from "@/lib/operations/finance";
export async function GET(req: NextRequest) {
    return endpoint(async () => {
        await operator(req, true);
        return f.list('CAPITAL', f.financeQuery.parse(query(req)));
    });
}
