import { and, asc, count, desc, eq, ilike, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/db/client";
import { accountAddresses, accountContacts, accountManagementEvents, accountManagerAssignments,
  accountMembers, accounts, benStaffProfiles, depositTransactions, purchaseOrders, users } from "@/db/schema";
import { AppError } from "@/lib/http";
import type { CustomerQuery } from "./schemas";

const owner = alias(users, "customer_owner");
const manager = alias(users, "customer_manager");
const search = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;
const fields = {
  id: accounts.id, code: accounts.code, name: accounts.name, customerNo: accounts.customerNo,
  active: accounts.active, joinedAt: accounts.createdAt, memberLimit: accounts.memberLimit,
  owner: { userId: owner.id, name: owner.name, email: owner.email, phone: owner.phone },
  manager: { userId: manager.id, name: manager.name, email: manager.email, title: benStaffProfiles.title },
  balance: sql<string>`coalesce((select sum(amount) from deposit_transactions where account_id = ${accounts.id}), 0)::text`,
  memberCount: sql<number>`(select count(*)::int from account_members where account_id = ${accounts.id} and status = 'ACTIVE')`,
};
function customerRows() {
  return getDb().select(fields).from(accounts).innerJoin(owner, eq(owner.id, accounts.ownerUserId))
    .leftJoin(accountManagerAssignments, eq(accountManagerAssignments.accountId, accounts.id))
    .leftJoin(manager, eq(manager.id, accountManagerAssignments.managerUserId))
    .leftJoin(benStaffProfiles, eq(benStaffProfiles.userId, manager.id));
}
export async function listCustomers(query: CustomerQuery) {
  const where = and(eq(owner.systemRole, "USER"),
    query.status === "ALL" ? undefined : eq(accounts.active, query.status === "ACTIVE"),
    query.managerUserId ? eq(accountManagerAssignments.managerUserId, query.managerUserId) : undefined,
    query.q ? or(ilike(accounts.name, search(query.q)), ilike(accounts.code, search(query.q)),
      ilike(owner.name, search(query.q)), ilike(owner.email, search(query.q))) : undefined);
  const [items, totals] = await Promise.all([
    customerRows().where(where).orderBy(desc(accounts.createdAt), asc(accounts.id)).limit(query.pageSize).offset((query.page - 1) * query.pageSize),
    getDb().select({ total: count() }).from(accounts).innerJoin(owner, eq(owner.id, accounts.ownerUserId))
      .leftJoin(accountManagerAssignments, eq(accountManagerAssignments.accountId, accounts.id)).where(where),
  ]);
  return { items: items.map(item => ({ ...item, manager: item.manager?.userId ? item.manager : null, status: item.active ? "ACTIVE" : "SUSPENDED" })),
    total: totals[0].total, page: query.page, pageSize: query.pageSize };
}
export async function customerDetail(id: string) {
  const [customer] = await customerRows().where(and(eq(accounts.id, id), eq(owner.systemRole, "USER")));
  if (!customer) throw new AppError(404, "CUSTOMER_NOT_FOUND", "고객사를 찾을 수 없습니다.");
  const db = getDb();
  const [company, contact, addresses, members, recentTransactions, recentPurchaseOrders, summary, events] = await Promise.all([
    db.select({ nameEn: accounts.nameEn, ceoName: accounts.ceoName, businessType: accounts.businessType,
      address: accounts.address, businessNumberLast4: accounts.businessNumberLast4 }).from(accounts).where(eq(accounts.id, id)),
    db.select().from(accountContacts).where(eq(accountContacts.accountId, id)),
    db.select().from(accountAddresses).where(eq(accountAddresses.accountId, id)).orderBy(desc(accountAddresses.isDefault), asc(accountAddresses.id)),
    db.select({ id: accountMembers.id, userId: users.id, name: users.name, email: users.email,
      type: accountMembers.type, role: accountMembers.role, status: accountMembers.status, authMethod: accountMembers.authMethod })
      .from(accountMembers).innerJoin(users, eq(users.id, accountMembers.userId)).where(eq(accountMembers.accountId, id)).orderBy(asc(accountMembers.createdAt), asc(accountMembers.id)),
    db.select({ id: depositTransactions.id, amount: depositTransactions.amount, description: depositTransactions.description,
      occurredOn: depositTransactions.occurredOn, orderCode: depositTransactions.orderCode })
      .from(depositTransactions).where(eq(depositTransactions.accountId, id)).orderBy(desc(depositTransactions.occurredOn), desc(depositTransactions.createdAt)).limit(10),
    db.select({ id: purchaseOrders.id, orderCode: purchaseOrders.orderCode, total: purchaseOrders.total,
      status: purchaseOrders.status, createdAt: purchaseOrders.createdAt }).from(purchaseOrders)
      .where(eq(purchaseOrders.accountId, id)).orderBy(desc(purchaseOrders.createdAt)).limit(10),
    db.select({ orderCount: count(), totalAmount: sql<string>`coalesce(sum(${purchaseOrders.total}), 0)::text` })
      .from(purchaseOrders).where(eq(purchaseOrders.accountId, id)),
    db.select().from(accountManagementEvents).where(eq(accountManagementEvents.accountId, id)).orderBy(desc(accountManagementEvents.createdAt)).limit(20),
  ]);
  return { ...customer, manager: customer.manager?.userId ? customer.manager : null, status: customer.active ? "ACTIVE" : "SUSPENDED", company: company[0], contact: contact[0] ?? null,
    addresses, members, recentTransactions, recentPurchaseOrders, purchaseSummary: summary[0], recentManagementEvents: events };
}
export async function listManagers(query: Pick<CustomerQuery, "q" | "page" | "pageSize">) {
  const where = and(eq(users.status, "ACTIVE"), or(eq(users.systemRole, "SUPER_ADMIN"), eq(users.systemRole, "BEN_ADMIN")),
    sql`exists (select 1 from account_members m join accounts a on a.id=m.account_id where m.user_id=${users.id} and m.status='ACTIVE' and a.active=true)`,
    query.q ? or(ilike(users.name, search(query.q)), ilike(users.email, search(query.q))) : undefined);
  const [items, totals] = await Promise.all([
    getDb().select({ userId: users.id, name: users.name, email: users.email, title: benStaffProfiles.title })
      .from(users).leftJoin(benStaffProfiles, eq(benStaffProfiles.userId, users.id)).where(where)
      .orderBy(asc(users.name), asc(users.id)).limit(query.pageSize).offset((query.page - 1) * query.pageSize),
    getDb().select({ total: count() }).from(users).where(where),
  ]);
  return { items, total: totals[0].total, page: query.page, pageSize: query.pageSize };
}
