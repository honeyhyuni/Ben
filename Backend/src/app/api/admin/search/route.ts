import { NextRequest } from "next/server";
import { z } from "zod";
import { endpoint, operator } from "@/lib/operations/core";
import * as o from "@/lib/operations/overview";
export async function GET(req: NextRequest) {
    return endpoint(async () => {
        const a = await operator(req);
        return o.search(a, z.string().trim().min(1).max(100).parse(req.nextUrl.searchParams.get('q')), true);
    });
}
