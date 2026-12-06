import { activities } from "@/db/schema";
import type { Tx } from "./core";
export async function audit(tx: Tx, actorUserId: string, area: string, action: string, resourceId: string, reason?: string, detail: Record<string, unknown> = {}, accountId?: string) {
    await tx.insert(activities).values({ actorUserId, area, action, resourceId, reason, detail, accountId });
}
