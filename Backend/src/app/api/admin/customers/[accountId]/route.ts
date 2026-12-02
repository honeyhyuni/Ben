import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { customerAdmin } from "@/lib/admin-customers/auth";
import { customerDetail } from "@/lib/admin-customers/repository";
import { jsonError } from "@/lib/http";
export async function GET(request: NextRequest, context: { params: Promise<{ accountId: string }> }) {
  try {
    await customerAdmin(request);
    return NextResponse.json(await customerDetail(z.uuid().parse((await context.params).accountId)), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}