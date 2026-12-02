import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { customerAdmin } from "@/lib/admin-customers/auth";
import { statusInput } from "@/lib/admin-customers/schemas";
import { changeCustomerStatus } from "@/lib/admin-customers/service";
import { readRequestBody } from "@/lib/request-body";
import { jsonError } from "@/lib/http";
export async function PATCH(request: NextRequest, context: { params: Promise<{ accountId: string }> }) {
  try {
    const actor = await customerAdmin(request, true);
    const id = z.uuid().parse((await context.params).accountId);
    const result = await changeCustomerStatus(actor, id, statusInput.parse(await readRequestBody(request)));
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}