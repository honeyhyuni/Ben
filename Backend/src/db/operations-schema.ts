import { pgTable, uuid, text, timestamp, boolean, jsonb, integer, index, primaryKey, uniqueIndex, numeric, date } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { accounts, factories, users, depositTransactions } from "./schema";
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
export const activities = pgTable("activities", {
    id: uuid("id").primaryKey().defaultRandom(), actorUserId: uuid("actor_user_id").references(() => users.id),
    area: text("area").notNull(), action: text("action").notNull(), resourceId: uuid("resource_id"), accountId: uuid("account_id").references(() => accounts.id),
    reason: text("reason"), detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}), createdAt: createdAt(),
}, t => [index("activities_date_idx").on(t.createdAt), index("activities_resource_idx").on(t.resourceId)]);
export const factoryPrivateProfiles = pgTable("factory_private_profiles", {
    factoryId: uuid("factory_id").primaryKey().references(() => factories.id, { onDelete: "cascade" }),
    managerUserId: uuid("manager_user_id").references(() => users.id),
    items: text("items").notNull().default(""), capacity: text("capacity").notNull().default(""), moq: text("moq").notNull().default(""), lead: text("lead").notNull().default(""), sample: text("sample").notNull().default(""), payment: text("payment").notNull().default(""),
    contactName: text("contact_name").notNull().default(""), contactTitle: text("contact_title").notNull().default(""), wechat: text("wechat").notNull().default(""), phone: text("phone").notNull().default(""), email: text("email").notNull().default(""),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
export const factoryNotes = pgTable("factory_notes", {
    id: uuid("id").primaryKey().defaultRandom(), factoryId: uuid("factory_id").notNull().references(() => factories.id, { onDelete: "cascade" }), actorUserId: uuid("actor_user_id").notNull().references(() => users.id), content: text("content").notNull(), createdAt: createdAt(),
});
export const notices = pgTable("notices", {
    id: uuid("id").primaryKey().defaultRandom(), title: text("title").notNull(), body: text("body").notNull(),
    audience: text("audience").notNull().default("ALL"), status: text("status").notNull().default("DRAFT"),
    pinned: boolean("pinned").notNull().default(false), popup: boolean("popup").notNull().default(false),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(), endsAt: timestamp("ends_at", { withTimezone: true }),
    createdBy: uuid("created_by").notNull().references(() => users.id), createdAt: createdAt(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("notices_period_idx").on(t.status, t.startsAt)]);
export const noticeTargets = pgTable("notice_targets", {
    noticeId: uuid("notice_id").notNull().references(() => notices.id, { onDelete: "cascade" }), accountId: uuid("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
}, t => [primaryKey({ columns: [t.noticeId, t.accountId] })]);
export const noticeReads = pgTable("notice_reads", {
    noticeId: uuid("notice_id").notNull().references(() => notices.id, { onDelete: "cascade" }), userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), readAt: timestamp("read_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.noticeId, t.userId] })]);
export const noticeFiles = pgTable("notice_files", {
    id: uuid("id").primaryKey().defaultRandom(), noticeId: uuid("notice_id").notNull().references(() => notices.id, { onDelete: "cascade" }), name: text("name").notNull(), objectKey: text("object_key").notNull().unique(), contentType: text("content_type").notNull(), sizeBytes: integer("size_bytes").notNull(), createdAt: createdAt(),
});
export const notificationReads = pgTable("notification_reads", {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), source: text("source").notNull(), sourceId: uuid("source_id").notNull(), readAt: timestamp("read_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.userId, t.source, t.sourceId] })]);
export const financeDocuments = pgTable("finance_documents", {
    id: uuid("id").primaryKey().defaultRandom(), kind: text("kind").notNull(), month: text("month").notNull(), status: text("status").notNull().default("DRAFT"), revision: integer("revision").notNull().default(1),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(), updatedBy: uuid("updated_by").notNull().references(() => users.id), confirmedBy: uuid("confirmed_by").references(() => users.id), confirmedAt: timestamp("confirmed_at", { withTimezone: true }), createdAt: createdAt(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [uniqueIndex("finance_month_kind_unique").on(t.kind, t.month)]);
export const depositRequests = pgTable("deposit_requests", {
    id: uuid("id").primaryKey().defaultRandom(), accountId: uuid("account_id").notNull().references(() => accounts.id),
    amount: numeric("amount", { precision: 18, scale: 2 }).notNull(), description: text("description").notNull(), occurredOn: date("occurred_on").notNull(), orderCode: text("order_code"), requestKey: uuid("request_key").notNull(),
    reversalOf: uuid("reversal_of").references(() => depositTransactions.id), status: text("status").notNull().default("PENDING"),
    createdBy: uuid("created_by").notNull().references(() => users.id), reviewedBy: uuid("reviewed_by").references(() => users.id), reviewedAt: timestamp("reviewed_at", { withTimezone: true }), reviewReason: text("review_reason"),
    transactionId: uuid("transaction_id").references(() => depositTransactions.id).unique(), createdAt: createdAt(),
}, t => [uniqueIndex("deposit_requests_key_unique").on(t.accountId, t.requestKey), uniqueIndex("deposit_requests_reversal_unique").on(t.reversalOf).where(sql `${t.status} in ('PENDING','APPROVED')`), index("deposit_requests_status_idx").on(t.status, t.createdAt)]);
export const operatorNotifications = pgTable("operator_notifications", {
    id: uuid("id").primaryKey().defaultRandom(), userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), type: text("type").notNull(), resourceId: uuid("resource_id").notNull(), message: text("message").notNull(), readAt: timestamp("read_at", { withTimezone: true }), createdAt: createdAt(),
}, t => [index("operator_notifications_user_idx").on(t.userId, t.createdAt)]);
