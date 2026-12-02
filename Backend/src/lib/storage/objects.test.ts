import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deleteObject, readObject, storeObject } from "./objects";

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "ben-storage-"));
  vi.stubEnv("STORAGE_DRIVER", "local");
  vi.stubEnv("STORAGE_LOCAL_DIR", directory);
});
afterEach(async () => { vi.useRealTimers(); vi.unstubAllEnvs(); await rm(directory, { recursive: true, force: true }); });
it("stores and reads exact binary bytes outside public and deletes idempotently", async () => {
  const bytes = Buffer.from([0, 255, 17, 1]);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-31T15:00:00Z"));
  const key = await storeObject("purchase", bytes, "image/png");
  expect(key).toMatch(/^local:ben\/purchase\/2027\/01\//);
  expect(await readObject({ objectKey: key, contentBase64: null })).toEqual(bytes);
  await deleteObject(key);
  await deleteObject(key);
  await expect(readObject({ objectKey: key, contentBase64: null })).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
});
it("still reads and deletes objects stored before date prefixes were introduced", async () => {
  const key = "ben/invoices/12345678-1234-1234-1234-123456789abc";
  await mkdir(join(directory, "ben/invoices"), { recursive: true });
  await writeFile(join(directory, key), "legacy");
  expect(await readObject({ objectKey: `local:${key}`, contentBase64: null })).toEqual(Buffer.from("legacy"));
  await deleteObject(`local:${key}`);
});
it("reads legacy DB content without requiring S3 credentials", async () => {
  expect(await readObject({ objectKey: null, contentBase64: "aGVsbG8=" })).toEqual(Buffer.from("hello"));
});
it("rejects path traversal and unsupported storage references", async () => {
  for (const key of ["local:../../secret", "s3:other-bucket/file", "local:ben/purchase/../../secret"]) {
    await expect(readObject({ objectKey: key, contentBase64: null })).rejects.toThrow("Invalid storage reference");
    await expect(deleteObject(key)).rejects.toThrow("Invalid storage reference");
  }
});
it("does not silently fall back to local disk when S3 is misconfigured", async () => {
  vi.stubEnv("STORAGE_DRIVER", "s3");
  vi.stubEnv("S3_BUCKET", "");
  await expect(storeObject("invoices", Buffer.from("pdf"), "application/pdf")).rejects.toThrow("S3_BUCKET is required");
});
