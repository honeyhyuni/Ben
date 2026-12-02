import { NextRequest } from "next/server";
import { z } from "zod";
import { depositAuth } from "@/lib/deposits/auth";
import { invoice } from "@/lib/deposits/repository";
import { AppError, jsonError } from "@/lib/http";
import { readObject } from "@/lib/storage/objects";
import { signedFileUrl } from "@/lib/storage/cloudfront";
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
 try {
  const auth = await depositAuth(req);
  const item = await invoice(auth.accountId, z.uuid().parse((await ctx.params).id));
  const url = await signedFileUrl(item.objectKey);
  let bytes: Uint8Array;
  if (url) {
    // Keep the existing attachment filename and same-origin download contract.
    try {
      const response = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error("CDN request failed");
      bytes = new Uint8Array(await response.arrayBuffer());
    } catch { throw new AppError(503, "STORAGE_UNAVAILABLE", "파일을 불러올 수 없습니다. 다시 시도해 주세요."); }
  } else bytes = new Uint8Array(await readObject(item));
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": "application/pdf", "Content-Disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(item.fileName),
    "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
  } });
 } catch(e) { return jsonError(e); }
}
