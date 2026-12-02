import { NextRequest, NextResponse } from "next/server";
import { customerAdmin } from "@/lib/admin-customers/auth";
import { managerQuery } from "@/lib/admin-customers/schemas";
import { listManagers } from "@/lib/admin-customers/repository";
import { jsonError } from "@/lib/http";
export async function GET(request: NextRequest) {
  try {
    await customerAdmin(request);
    return NextResponse.json(await listManagers(managerQuery.parse(Object.fromEntries(request.nextUrl.searchParams))), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}