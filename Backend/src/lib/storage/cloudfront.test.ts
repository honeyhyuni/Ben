import { generateKeyPairSync, verify } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { signedFileUrl } from "./cloudfront";

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "ben-cf-")); });
afterEach(async () => { vi.unstubAllEnvs(); vi.useRealTimers(); await rm(dir, { recursive: true, force: true }); });
it("leaves local files and disabled deployments on the existing path", async () => {
  vi.stubEnv("CLOUDFRONT_ENABLED", "false");
  expect(await signedFileUrl("s3:ben/purchase/12345678-1234-1234-1234-123456789abc")).toBeNull();
  vi.stubEnv("CLOUDFRONT_ENABLED", "true");
  expect(await signedFileUrl("local:ben/purchase/12345678-1234-1234-1234-123456789abc")).toBeNull();
  expect(await signedFileUrl(null)).toBeNull();
});
it("creates a cryptographically valid, object-scoped URL expiring in 60 seconds", async () => {
  const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const file = join(dir, "private.pem");
  await writeFile(file, pair.privateKey.export({ type: "pkcs8", format: "pem" }));
  vi.stubEnv("CLOUDFRONT_ENABLED", "true");
  vi.stubEnv("CLOUDFRONT_URL", "https://d3gfn2gr5w7h89.cloudfront.net");
  vi.stubEnv("CLOUDFRONT_PUBLIC_KEY_ID", "TESTKEY");
  vi.stubEnv("CLOUDFRONT_PRIVATE_KEY_FILE", file);
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-02T00:00:00Z"));
  const key = "ben/purchase/2026/12/12345678-1234-1234-1234-123456789abc";
  const url = new URL((await signedFileUrl(`s3:${key}`))!);
  const expiry = Math.floor(Date.now() / 1000) + 60;
  expect(url.searchParams.get("Expires")).toBe(String(expiry));
  expect(url.searchParams.get("Key-Pair-Id")).toBe("TESTKEY");
  const policy = JSON.stringify({ Statement: [{ Resource: url.origin + "/" + key, Condition: { DateLessThan: { "AWS:EpochTime": expiry } } }] });
  const signature = Buffer.from(url.searchParams.get("Signature")!.replace(/-/g, "+").replace(/_/g, "=").replace(/~/g, "/"), "base64");
  expect(verify("RSA-SHA1", Buffer.from(policy), pair.publicKey, signature)).toBe(true);
  await expect(signedFileUrl("s3:ben/purchase/../../secret")).rejects.toThrow();
});
