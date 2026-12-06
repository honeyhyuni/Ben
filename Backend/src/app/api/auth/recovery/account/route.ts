import { NextRequest } from "next/server";
import { endpoint, body } from "@/lib/operations/core";
import * as r from "@/lib/operations/recovery";
export async function POST(req: NextRequest) {
    return endpoint(async () => {
        return r.findAccount(await body(req, r.recoveryInput));
    });
}
