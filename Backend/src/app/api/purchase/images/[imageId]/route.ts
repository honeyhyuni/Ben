import { NextRequest } from "next/server";
import { z } from "zod";
import { purchaseAuth } from "@/lib/purchase/auth";
import { imageRecord } from "@/lib/purchase/images";
import { readObject } from "@/lib/storage/objects";
import { signedFileUrl } from "@/lib/storage/cloudfront";
import { jsonError } from "@/lib/http";
export async function GET(req: NextRequest, ctx: { params: Promise<{ imageId: string }> }) {
  try {
    const auth = await purchaseAuth(req);
    const row = await imageRecord(z.uuid().parse((await ctx.params).imageId), ["ADMIN", "SUPER_ADMIN"].includes(auth.accountRole));
    const url = await signedFileUrl(row.objectKey);
    if (url) return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
    return new Response(new Uint8Array(await readObject(row)), {
      headers: { "Content-Type": row.contentType, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) { return jsonError(error); }
}
