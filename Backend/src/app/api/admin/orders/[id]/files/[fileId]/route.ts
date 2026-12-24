import type { NextRequest } from "next/server";
import { endpoint, operator, uuid } from "@/lib/operations/core";
import { deleteAdminFile } from "@/lib/orders/management";
import { download } from "@/lib/orders/files";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  return endpoint(async () => {
    await operator(req);
    const id = uuid((await params).id);
    return download(id, uuid((await params).fileId));
  });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  return endpoint(async () => {
    const actor = await operator(req);
    const { id, fileId } = await params;
    return deleteAdminFile(uuid(id), uuid(fileId), actor);
  });
}
