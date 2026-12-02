import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { customerAdmin } from "@/lib/admin-customers/auth";
import { managerInput } from "@/lib/admin-customers/schemas";
import { assignManager } from "@/lib/admin-customers/service";
import { readRequestBody } from "@/lib/request-body";
import { jsonError } from "@/lib/http";
export async function PUT(request: NextRequest, context: { params: Promise<{ accountId: string }> }) {
  try {
    const actor = await customerAdmin(request);
    const id = z.uuid().parse((await context.params).accountId);
    const result = await assignManager(actor, id, managerInput.parse(await readRequestBody(request)));
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}