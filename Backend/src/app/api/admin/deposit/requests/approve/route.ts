import { NextRequest } from "next/server";
import { endpoint, operator, body } from "@/lib/operations/core";
import { reviewDeposits, reviewInput } from "@/lib/operations/deposit-approval";
export async function POST(req: NextRequest) {
    return endpoint(async () => reviewDeposits(await operator(req, true), await body(req, reviewInput), "APPROVED"));
}
