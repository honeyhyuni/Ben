import { NextRequest } from "next/server";
import { endpoint } from "@/lib/operations/core";
import { requireAuth } from "@/lib/auth/request-auth";
import * as o from "@/lib/operations/overview";
export async function GET(req: NextRequest) {
    return endpoint(async () => {
        const a = await requireAuth(req);
        return o.dashboard(a, false);
    });
}
