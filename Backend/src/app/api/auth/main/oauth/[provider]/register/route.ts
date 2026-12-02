import { AppError, jsonError } from "@/lib/http";

// Tombstone for clients still using the retired administrator-provisioned flow.
export async function POST() {
  return jsonError(new AppError(410, "LEGACY_SIGNUP_REMOVED", "통합 SSO 로그인 후 직접 회원가입을 진행해 주세요."));
}