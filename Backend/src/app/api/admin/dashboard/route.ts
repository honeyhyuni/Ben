import { NextRequest } from "next/server";
import { endpoint, operator } from "@/lib/operations/core";
import * as o from "@/lib/operations/overview";
export async function GET(req: NextRequest) {
    return endpoint(async () => {
        const a = await operator(req);
        return o.dashboard(a, true);
    });
}
