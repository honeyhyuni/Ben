import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth/request-auth";
import { currentRole } from "@/lib/auth/roles";
import type { AuthContext } from "@/lib/auth/types";
import { AppError } from "@/lib/http";

export async function assertCustomerAdmin(actor: AuthContext, superOnly = false) {
  const live = await currentRole(actor);
  if (!(superOnly ? live.accountRole === "SUPER_ADMIN" : ["ADMIN", "SUPER_ADMIN"].includes(live.accountRole))) {
    throw new AppError(403, superOnly ? "SUPER_ADMIN_REQUIRED" : "ADMIN_REQUIRED", "고객사 관리 권한이 없습니다.");
  }
}
export async function customerAdmin(request: NextRequest, superOnly = false) {
  const actor = await requireAuth(request);
  await assertCustomerAdmin(actor, superOnly);
  return actor;
}
