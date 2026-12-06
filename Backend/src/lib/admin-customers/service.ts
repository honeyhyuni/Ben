import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { accountManagementEvents, accountManagerAssignments, accountMembers, accounts, users } from "@/db/schema";
import type { AuthContext } from "@/lib/auth/types";
import { revokeMemberSessions } from "@/lib/auth/session-store";
import { AppError } from "@/lib/http";
import { assertCustomerAdmin } from "./auth";
import { audit } from "@/lib/operations/audit";

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
async function lockCustomer(tx: Tx, actor: AuthContext, id: string, superOnly = false) {
  // Same lock as operator role changes: prevent permissions changing mid-mutation.
  await tx.execute(sql`select pg_advisory_xact_lock(76423981)`);
  const [user] = await tx.select().from(users).where(eq(users.id, actor.userId));
  if (!user || user.status !== "ACTIVE" || !(superOnly ? user.systemRole === "SUPER_ADMIN" : ["SUPER_ADMIN", "BEN_ADMIN"].includes(user.systemRole))) {
    throw new AppError(403, "ADMIN_REQUIRED", "고객사 관리 권한이 없습니다.");
  }
  const [target] = await tx.select().from(accounts).where(eq(accounts.id, id)).for("update");
  if (!target) throw new AppError(404, "CUSTOMER_NOT_FOUND", "고객사를 찾을 수 없습니다.");
  const [owner] = await tx.select().from(users).where(eq(users.id, target.ownerUserId));
  if (owner?.systemRole !== "USER" || actor.accountId === id) throw new AppError(403, "INTERNAL_ACCOUNT_PROTECTED", "운영 계정은 고객사 관리 대상으로 변경할 수 없습니다.");
  return target;
}
export async function assignManager(actor: AuthContext, id: string, input: { managerUserId: string | null; reason: string }) {
  await assertCustomerAdmin(actor);
  return getDb().transaction(async tx => {
    await lockCustomer(tx, actor, id);
    if (input.managerUserId) {
      const [manager] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, input.managerUserId),
        eq(users.status, "ACTIVE"), sql`${users.systemRole} in ('BEN_ADMIN','SUPER_ADMIN')`,
        sql`exists (select 1 from account_members m join accounts a on a.id=m.account_id where m.user_id=${users.id} and m.status='ACTIVE' and a.active=true)`));
      if (!manager) throw new AppError(400, "INVALID_MANAGER", "활성 운영자만 담당자로 배정할 수 있습니다.");
    }
    const [existing] = await tx.select().from(accountManagerAssignments).where(eq(accountManagerAssignments.accountId, id));
    const previous = existing?.managerUserId ?? null;
    if (previous === input.managerUserId) return { accountId: id, managerUserId: previous, changed: false };
    if (input.managerUserId) {
      await tx.insert(accountManagerAssignments).values({ accountId: id, managerUserId: input.managerUserId })
        .onConflictDoUpdate({ target: accountManagerAssignments.accountId, set: { managerUserId: input.managerUserId, assignedAt: new Date(), updatedAt: new Date() } });
    } else await tx.delete(accountManagerAssignments).where(eq(accountManagerAssignments.accountId, id));
    await tx.insert(accountManagementEvents).values({ accountId: id, actorUserId: actor.userId, action: "MANAGER_CHANGED",
      reason: input.reason, before: { managerUserId: previous }, after: { managerUserId: input.managerUserId } });
    await audit(tx,actor.userId,"CUSTOMER","MANAGER_CHANGED",id,input.reason,{managerUserId:input.managerUserId},id);
    return { accountId: id, managerUserId: input.managerUserId, changed: true };
  });
}
export async function changeCustomerStatus(actor: AuthContext, id: string, input: { active: boolean; reason: string }) {
  await assertCustomerAdmin(actor, true);
  return getDb().transaction(async tx => {
    const account = await lockCustomer(tx, actor, id, true);
    const operators = await tx.select({ id: users.id }).from(accountMembers).innerJoin(users, eq(users.id, accountMembers.userId))
      .where(and(eq(accountMembers.accountId, id), sql`${users.systemRole} in ('BEN_ADMIN','SUPER_ADMIN')`));
    if (operators.length) throw new AppError(409, "INTERNAL_ACCOUNT_PROTECTED", "운영자가 소속된 고객사는 이용 상태를 변경할 수 없습니다.");
    if (account.active === input.active) return { accountId: id, active: account.active, status: account.active ? "ACTIVE" : "SUSPENDED", changed: false };
    const members = await tx.select({ id: accountMembers.id }).from(accountMembers).where(eq(accountMembers.accountId, id));
    // Clear sessions on both transitions. Redis failure aborts the DB state change.
    try { for (const member of members) await revokeMemberSessions(member.id); }
    catch { throw new AppError(503, "SESSION_STORE_UNAVAILABLE", "세션을 종료할 수 없어 이용 상태를 변경하지 않았습니다. 다시 시도해 주세요."); }
    await tx.update(accounts).set({ active: input.active, updatedAt: new Date() }).where(eq(accounts.id, id));
    await tx.insert(accountManagementEvents).values({ accountId: id, actorUserId: actor.userId, action: "STATUS_CHANGED",
      reason: input.reason, before: { active: account.active }, after: { active: input.active } });
    await audit(tx,actor.userId,"CUSTOMER","STATUS_CHANGED",id,input.reason,{active:input.active},id);
    return { accountId: id, active: input.active, status: input.active ? "ACTIVE" : "SUSPENDED", changed: true };
  });
}
