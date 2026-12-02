import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { AppError } from "@/lib/http";

type Driver = "local" | "s3";
function config() {
  const driver = process.env.STORAGE_DRIVER ?? "local";
  if (driver !== "local" && driver !== "s3") throw new Error("Invalid STORAGE_DRIVER");
  if (driver === "s3" && !process.env.S3_BUCKET) throw new Error("S3_BUCKET is required");
  return { driver: driver as Driver, bucket: process.env.S3_BUCKET };
}
function client() {
  return new S3Client({ region: process.env.AWS_REGION ?? "ap-northeast-2", maxAttempts: 3,
    requestHandler: { connectionTimeout: 5000, requestTimeout: 15000 } });
}
function reference(ref: string) {
  const match = /^(local|s3):(ben\/(?:purchase|invoices)\/(?:\d{4}\/(?:0[1-9]|1[0-2])\/)?[a-f0-9-]{36})$/.exec(ref);
  if (!match) throw new Error("Invalid storage reference");
  return { driver: match[1], key: match[2] };
}
function localPath(key: string) {
  return resolve(process.env.STORAGE_LOCAL_DIR ?? ".data/uploads", ...key.split("/"));
}
export async function deleteObject(ref: string) {
  const { driver, key } = reference(ref);
  if (driver === "local") {
    await unlink(localPath(key)).catch((e: NodeJS.ErrnoException) => { if (e.code !== "ENOENT") throw e; });
  } else {
    if (!process.env.S3_BUCKET) throw new Error("S3_BUCKET is required");
    const s3 = client();
    try { await s3.send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key })); }
    finally { s3.destroy(); }
  }
}
export async function cleanupObject(ref: string) {
  try { await deleteObject(ref); }
  catch { console.error("STORAGE_CLEANUP_REQUIRED", ref); }
}
export async function storeObject(kind: "purchase" | "invoices", body: Buffer, contentType: string) {
  const { driver, bucket } = config();
  const parts = new Intl.DateTimeFormat("en", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit" }).formatToParts(new Date());
  const year = parts.find(part => part.type === "year")!.value;
  const month = parts.find(part => part.type === "month")!.value;
  const key = `ben/${kind}/${year}/${month}/${randomUUID()}`;
  const ref = `${driver}:${key}`;
  try {
    if (driver === "local") {
      const path = localPath(key);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, body, { flag: "wx", mode: 0o600 });
    } else {
      const s3 = client();
      try { await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType,
        CacheControl: "private, no-store" })); }
      finally { s3.destroy(); }
    }
    return ref;
  } catch {
    // A timed-out PUT may already have persisted the object.
    await cleanupObject(ref);
    throw new AppError(503, "STORAGE_UNAVAILABLE", "파일 저장소를 사용할 수 없습니다. 다시 시도해 주세요.");
  }
}
export async function readObject(item: { objectKey: string | null; contentBase64: string | null }) {
  if (!item.objectKey) {
    if (item.contentBase64 === null) throw new AppError(404, "FILE_NOT_FOUND", "파일이 없습니다.");
    return Buffer.from(item.contentBase64, "base64");
  }
  const { driver, key } = reference(item.objectKey);
  try {
    if (driver === "local") return await readFile(localPath(key));
    if (!process.env.S3_BUCKET) throw new Error("S3_BUCKET is required");
    const s3 = client();
    try {
      const result = await s3.send(new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }));
      if (!result.Body) throw new Error("Empty object response");
      return Buffer.from(await result.Body.transformToByteArray());
    } finally { s3.destroy(); }
  } catch {
    throw new AppError(503, "STORAGE_UNAVAILABLE", "파일을 불러올 수 없습니다. 다시 시도해 주세요.");
  }
}
