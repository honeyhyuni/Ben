import { NextRequest } from "next/server";
import { endpoint, operator, body, query } from "@/lib/operations/core";
import * as f from "@/lib/operations/factories";
export async function GET(req: NextRequest) {
    return endpoint(async () => {
        await operator(req);
        return f.listFactories(f.factoryQuery.parse(query(req)));
    });
}
export async function POST(req: NextRequest) {
    return endpoint(async () => {
        const a = await operator(req);
        return f.saveFactory(a, await body(req, f.factoryInput));
    });
}
