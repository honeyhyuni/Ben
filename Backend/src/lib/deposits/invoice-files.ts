import { getDb } from "@/db/client";
import { depositInvoices } from "@/db/schema";
import { cleanupObject, storeObject } from "@/lib/storage/objects";

export async function saveInvoice(accountId: string, createdBy: string, fileName: string, bytes: Buffer) {
  const objectKey = await storeObject("invoices", bytes, "application/pdf");
  try {
    const [item] = await getDb().insert(depositInvoices).values({ accountId, createdBy,
      fileName: fileName.slice(0, 200), objectKey }).returning({ id: depositInvoices.id, fileName: depositInvoices.fileName });
    return item;
  } catch (error) { await cleanupObject(objectKey); throw error; }
}
