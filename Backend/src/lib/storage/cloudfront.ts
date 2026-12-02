import { readFile } from "node:fs/promises";
import { getSignedUrl } from "@aws-sdk/cloudfront-signer";

// Called only after the route's user/account/product authorization check.
export async function signedFileUrl(objectKey: string | null) {
  if (process.env.CLOUDFRONT_ENABLED !== "true" || !objectKey?.startsWith("s3:")) return null;
  const key = objectKey.slice(3);
  if (!/^ben\/(purchase|invoices)\/(?:\d{4}\/(?:0[1-9]|1[0-2])\/)?[a-f0-9-]{36}$/.test(key)) throw new Error("Invalid CDN object key");
  const domain = new URL(process.env.CLOUDFRONT_URL ?? "");
  if (domain.protocol !== "https:" || domain.pathname !== "/" || domain.search || domain.hash || domain.username || domain.password) throw new Error("Invalid CLOUDFRONT_URL");
  const keyPairId = process.env.CLOUDFRONT_PUBLIC_KEY_ID;
  const keyFile = process.env.CLOUDFRONT_PRIVATE_KEY_FILE;
  if (!keyPairId || !keyFile) throw new Error("CloudFront signing configuration missing");
  return getSignedUrl({ url: new URL(key, domain).href, keyPairId,
    privateKey: await readFile(keyFile, "utf8"), dateLessThan: new Date(Date.now() + 60_000).toISOString() });
}
