import { NextRequest, NextResponse } from "next/server";
import { customerAdmin } from "@/lib/admin-customers/auth";
import { customerQuery } from "@/lib/admin-customers/schemas";
import { listCustomers } from "@/lib/admin-customers/repository";
import { jsonError } from "@/lib/http";
export async function GET(request: NextRequest) {
  try {
    await customerAdmin(request);
    const result = await listCustomers(customerQuery.parse(Object.fromEntries(request.nextUrl.searchParams)));
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}