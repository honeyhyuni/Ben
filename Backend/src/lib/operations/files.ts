import { and, desc, eq, isNull, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { factoryFiles, noticeFiles, accountFactories, factories } from "@/db/schema";
import type { AuthContext } from "@/lib/auth/types";
import { AppError } from "@/lib/http";
import { cleanupObject, readObject, storeObject } from "@/lib/storage/objects";
import { signedFileUrl } from "@/lib/storage/cloudfront";
import { audit } from "./audit";
import { lockOperator } from "./core";
import { getNotice } from "./notices";
import { requireFactory } from "./factories";
type Kind = "factory" | "notice";
export async function parseFile(req: Request) {
    const length = Number(req.headers.get("content-length") ?? 0);
    if (length > 11 * 1024 * 1024)
        throw new AppError(413, "FILE_TOO_LARGE", "최대 10MiB입니다.");
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File) || !file.size || file.size > 10 * 1024 * 1024)
        throw new AppError(400, "INVALID_FILE", "최대 10MiB 파일을 선택하세요.");
    const bytes = Buffer.from(await file.arrayBuffer());
    const type = bytes.subarray(0, 5).toString() === "%PDF-" ? "application/pdf" : bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? "image/png" : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? "image/jpeg" : bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP" ? "image/webp" : null;
    if (!type || file.type !== type)
        throw new AppError(400, "INVALID_FILE_TYPE", "PDF, PNG, JPEG, WebP만 지원합니다.");
    const name = file.name.replace(/[\r\n\x00-\x1f\\/]/g, "_").slice(0, 200) || "file";
    return { bytes, type, name, form };
}
export async function canReadFactory(actor: AuthContext, id: string) {
    const [link] = await getDb().select({ id: factories.id }).from(accountFactories).innerJoin(factories, eq(factories.id, accountFactories.factoryId)).where(and(eq(accountFactories.factoryId, id), eq(accountFactories.accountId, actor.accountId), eq(accountFactories.status, "ACTIVE"), eq(factories.status, "ACTIVE")));
    if (!link)
        throw new AppError(404, "FACTORY_NOT_FOUND", "공장이 없습니다.");
}
export async function listFiles(kind: Kind, id: string, actor?: AuthContext) {
    if (kind === "notice") {
        await getNotice(id, actor);
        const rows = await getDb().select().from(noticeFiles).where(eq(noticeFiles.noticeId, id)).orderBy(desc(noticeFiles.createdAt));
        return { items: rows.map(({ objectKey: _, ...r }) => {
                void _;
                return r;
            }) };
    }
    if (actor)
        await canReadFactory(actor, id);
    else
        await requireFactory(id);
    const rows = await getDb().select().from(factoryFiles).where(and(eq(factoryFiles.factoryId, id), actor ? and(eq(factoryFiles.visibility, "CUSTOMERS"), or(isNull(factoryFiles.accountId), eq(factoryFiles.accountId, actor.accountId))) : undefined)).orderBy(desc(factoryFiles.createdAt));
    return { items: rows.map(({ objectKey: _, ...r }) => {
            void _;
            return r;
        }) };
}
export async function upload(kind: Kind, id: string, actor: AuthContext, req: Request) {
    if (kind === "notice")
        await getNotice(id);
    else
        await requireFactory(id);
    const f = await parseFile(req);
    const visibility = f.form.get("visibility") ?? "INTERNAL";
    if (!["INTERNAL", "CUSTOMERS"].includes(String(visibility)))
        throw new AppError(400, "INVALID_VISIBILITY", "파일 공개 범위를 확인하세요.");
    // Reuse the already protected CloudFront/IAM prefix; resource ownership stays in DB.
    const key = await storeObject("invoices", f.bytes, f.type);
    try {
        return await getDb().transaction(async (tx) => {
            await lockOperator(tx, actor);
            const common = { name: f.name, objectKey: key, contentType: f.type, sizeBytes: f.bytes.length };
            const [row] = kind === "notice" ? await tx.insert(noticeFiles).values({ ...common, noticeId: id }).returning() : await tx.insert(factoryFiles).values({ ...common, factoryId: id, visibility: String(visibility) }).returning();
            await audit(tx, actor.userId, kind === "notice" ? "NOTICE" : "FACTORY", "FILE_UPLOAD", id, undefined, { fileId: row.id });
            const { objectKey: _, ...safe } = row;
            void _;
            return safe;
        });
    }
    catch (e) {
        await cleanupObject(key);
        throw e;
    }
}
export async function download(kind: Kind, id: string, fileId: string, actor?: AuthContext) {
    if (kind === "notice")
        await getNotice(id, actor);
    else if (actor)
        await canReadFactory(actor, id);
    else
        await requireFactory(id);
    const [row] = kind === "notice" ? await getDb().select().from(noticeFiles).where(and(eq(noticeFiles.id, fileId), eq(noticeFiles.noticeId, id))) : await getDb().select().from(factoryFiles).where(and(eq(factoryFiles.id, fileId), eq(factoryFiles.factoryId, id), actor ? and(eq(factoryFiles.visibility, "CUSTOMERS"), or(isNull(factoryFiles.accountId), eq(factoryFiles.accountId, actor.accountId))) : undefined));
    if (!row)
        throw new AppError(404, "FILE_NOT_FOUND", "파일이 없습니다.");
    if (!/^(s3|local):/.test(row.objectKey))
        throw new AppError(409, "LEGACY_FILE_UNAVAILABLE", "기존 파일의 실제 객체를 등록해야 합니다.");
    const signed = await signedFileUrl(row.objectKey);
    let bytes: Buffer;
    if (signed) {
        const res = await fetch(signed, { signal: AbortSignal.timeout(15000) });
        if (!res.ok)
            throw new AppError(503, "STORAGE_UNAVAILABLE", "파일을 불러올 수 없습니다.");
        bytes = Buffer.from(await res.arrayBuffer());
    }
    else
        bytes = await readObject({ objectKey: row.objectKey, contentBase64: null });
    return new Response(new Uint8Array(bytes), { headers: { "Content-Type": row.contentType, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(row.name)}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
export async function removeFile(kind: Kind, id: string, fileId: string, actor: AuthContext) {
    const row = await getDb().transaction(async (tx) => {
        await lockOperator(tx, actor);
        const [r] = kind === "notice" ? await tx.delete(noticeFiles).where(and(eq(noticeFiles.id, fileId), eq(noticeFiles.noticeId, id))).returning() : await tx.delete(factoryFiles).where(and(eq(factoryFiles.id, fileId), eq(factoryFiles.factoryId, id))).returning();
        if (!r)
            throw new AppError(404, "FILE_NOT_FOUND", "파일이 없습니다.");
        await audit(tx, actor.userId, kind === "notice" ? "NOTICE" : "FACTORY", "FILE_DELETE", id, undefined, { fileId });
        return r;
    });
    if (/^(s3|local):/.test(row.objectKey))
        await cleanupObject(row.objectKey);
    return { deleted: true };
}
