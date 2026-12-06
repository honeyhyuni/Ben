import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { activities, accountManagementEvents, accountManagerAssignments, accountMembers, accounts, depositTransactions, localCredentials, users } from "@/db/schema";
import { issueTokenPair } from "@/lib/auth/jwt";
import { createSession, revokeSession, sessionExists } from "@/lib/auth/session-store";
import { completeOAuth } from "@/lib/auth/service";
import { hashPassword } from "@/lib/auth/password";
import type { AuthContext } from "@/lib/auth/types";
import { customerQuery, managerInput, statusInput } from "./schemas";

it("validates paging, explicit status changes, and manager removal", () => {
  expect(customerQuery.safeParse({ pageSize: 101 }).success).toBe(false);
  expect(statusInput.safeParse({ active: "false", reason: "test" }).success).toBe(false);
  expect(statusInput.safeParse({ active: false, reason: " " }).success).toBe(false);
  expect(managerInput.parse({ managerUserId: null, reason: "해제" }).managerUserId).toBeNull();
});
it("rejects previously issued legacy administrator signup state", async () => {
  await expect(completeOAuth({ provider: "naver", subject: "legacy", email: null, emailVerified: false,
    name: "test", phone: null, profileImageUrl: null }, { action: "MAIN_SIGNUP", provider: "naver" }))
    .rejects.toMatchObject({ status: 410, code: "LEGACY_SIGNUP_REMOVED" });
});

type Actor = AuthContext & { accessToken: string; refreshToken: string; email: string };
describe.skipIf(process.env.BEN_ADMIN_CUSTOMERS_HTTP_TEST !== "1")("administrator customer HTTP integration", () => {
  const userIds: string[] = [], accountIds: string[] = [], memberIds: string[] = [], sessions: string[] = [];
  let root: Actor, admin: Actor, owner: Actor, sub: Actor, other: Actor;
  const password = "FixturePassword!2026";
  const base = process.env.BEN_TEST_BASE_URL ?? "http://localhost:3002";
  async function request(path: string, actor?: Actor, method = "GET", body?: unknown, refresh = false) {
    return fetch(base + path, { method, headers: { ...(actor ? { authorization: `Bearer ${actor.accessToken}` } : {}),
      ...(refresh && actor ? { cookie: `ben_refresh_token=${actor.refreshToken}` } : {}),
      ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  }
  beforeEach(async () => {
    process.loadEnvFile(".env.local");
    const db = getDb();
    async function actor(systemRole: "USER" | "BEN_ADMIN" | "SUPER_ADMIN", accountId?: string): Promise<Actor> {
      const email = `customer-api-${randomUUID()}@example.invalid`;
      const [u] = await db.insert(users).values({ email, name: "customer-api-test", systemRole }).returning(); userIds.push(u.id);
      let aid = accountId;
      if (!aid) {
        const [a] = await db.insert(accounts).values({ code: `cust-${randomUUID()}`, name: `customer-api-${randomUUID()}`, ownerUserId: u.id }).returning();
        aid = a.id; accountIds.push(aid);
      }
      const [m] = await db.insert(accountMembers).values({ accountId: aid, userId: u.id,
        type: accountId ? "SUB" : "MAIN", role: accountId ? "MEMBER" : "OWNER" }).returning(); memberIds.push(m.id);
      const ctx: AuthContext = { userId: u.id, accountId: aid, memberId: m.id, memberType: m.type, role: m.role, sessionId: randomUUID() };
      const tokens = await issueTokenPair(ctx); sessions.push(ctx.sessionId);
      await createSession(ctx, tokens.refreshToken, tokens.refreshExpiresAt);
      return { ...ctx, ...tokens, email };
    }
    root = await actor("SUPER_ADMIN"); admin = await actor("BEN_ADMIN"); owner = await actor("USER");
    sub = await actor("USER", owner.accountId); other = await actor("USER");
    await db.insert(localCredentials).values({ memberId: owner.memberId, accountId: owner.accountId, loginId: owner.email, passwordHash: await hashPassword(password) });
  });
  afterEach(async () => {
    const db = getDb();
    for (const sid of sessions.splice(0)) await revokeSession(sid);
    await db.delete(accountManagementEvents).where(inArray(accountManagementEvents.accountId, accountIds));
    await db.delete(accountManagerAssignments).where(inArray(accountManagerAssignments.accountId, accountIds));
    await db.delete(depositTransactions).where(inArray(depositTransactions.accountId, accountIds));
    await db.delete(localCredentials).where(inArray(localCredentials.memberId, memberIds));
    await db.delete(accountMembers).where(inArray(accountMembers.id, memberIds));
    await db.delete(activities).where(inArray(activities.actorUserId, userIds));
    await db.delete(accounts).where(inArray(accounts.id, accountIds));
    await db.delete(users).where(inArray(users.id, userIds));
    userIds.length = accountIds.length = memberIds.length = 0;
  });
  it("denies anonymous/customer callers and omits internal accounts and secret fields", async () => {
    expect((await request("/api/admin/customers")).status).toBe(401);
    for (const actor of [owner, sub]) expect((await request("/api/admin/customers", actor)).status).toBe(403);
    expect((await request("/api/admin/customers?q=customer-api&pageSize=101", root)).status).toBe(400);
    const response = await request("/api/admin/customers?q=customer-api", admin);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.items.map((r: { id: string }) => r.id)).toContain(owner.accountId);
    expect(body.items.map((r: { id: string }) => r.id)).not.toContain(root.accountId);
    expect(body.items.map((r: { id: string }) => r.id)).not.toContain(admin.accountId);
    const detail = await (await request(`/api/admin/customers/${owner.accountId}`, admin)).json();
    expect(detail.members).toHaveLength(2);
    expect(detail.manager).toBeNull();
    const firstPage = await (await request("/api/admin/customers?q=customer-api&pageSize=1", admin)).json();
    expect(firstPage.items).toHaveLength(1);
    expect(firstPage.total).toBe(2);
    expect(JSON.stringify(detail)).not.toMatch(/passwordHash|password_hash|invitationCode|invitation_code|businessNumberHash/);
    expect((await request(`/api/admin/customers/${root.accountId}`, root)).status).toBe(404);
    expect((await request(`/api/admin/customers/${randomUUID()}`, root)).status).toBe(404);
  });
  it("assigns/removes active managers, updates my-info, and writes an idempotent audit", async () => {
    const path = `/api/admin/customers/${owner.accountId}/manager`;
    const candidates = await (await request("/api/admin/customers/managers?q=customer-api", root)).json();
    expect(candidates.items.map((r: { userId: string }) => r.userId)).toContain(admin.userId);
    expect(candidates.items.map((r: { userId: string }) => r.userId)).not.toContain(owner.userId);
    expect((await request(path, admin, "PUT", { managerUserId: owner.userId, reason: "invalid" })).status).toBe(400);
    const body = { managerUserId: admin.userId, reason: "담당자 배정 테스트" };
    expect((await request(path, admin, "PUT", body)).status).toBe(200);
    expect((await (await request(path, admin, "PUT", body)).json()).changed).toBe(false);
    const info = await (await request("/api/my-info", owner)).json();
    expect(info.benManager.email).toBe(admin.email);
    const filtered = await (await request(`/api/admin/customers?managerUserId=${admin.userId}`, admin)).json();
    expect(filtered.items.map((row: { id: string }) => row.id)).toEqual([owner.accountId]);
    expect((await request(path, admin, "PUT", { managerUserId: null, reason: "해제" })).status).toBe(200);
    const rows = await getDb().select().from(accountManagementEvents).where(eq(accountManagementEvents.accountId, owner.accountId));
    expect(rows).toHaveLength(2);
    expect(rows[0].actorUserId).toBe(admin.userId);
  });
  it("suspends all customer members, blocks refresh/login and never revives old sessions", async () => {
    const path = `/api/admin/customers/${owner.accountId}/status`;
    const body = { active: false, reason: "테스트 이용 정지" };
    expect((await request(path, admin, "PATCH", body)).status).toBe(403);
    expect((await request(`/api/admin/customers/${root.accountId}/status`, root, "PATCH", body)).status).toBe(403);
    expect((await request(path, root, "PATCH", body)).status).toBe(200);
    const suspended = await (await request("/api/admin/customers?q=customer-api&status=SUSPENDED", root)).json();
    expect(suspended.items.map((row: { id: string }) => row.id)).toEqual([owner.accountId]);
    expect((await (await request(path, root, "PATCH", body)).json()).changed).toBe(false);
    expect(await sessionExists(owner.sessionId)).toBe(false);
    expect(await sessionExists(sub.sessionId)).toBe(false);
    expect((await request("/api/auth/me", owner)).status).toBe(401);
    expect((await request("/api/auth/me", other)).status).toBe(200);
    expect((await request("/api/auth/refresh", owner, "POST", {}, true)).status).toBe(401);
    expect((await request("/api/auth/main/login", undefined, "POST", { email: owner.email, password })).status).toBe(403);
    expect((await request(path, root, "PATCH", { active: true, reason: "재개" })).status).toBe(200);
    expect((await request("/api/auth/me", owner)).status).toBe(401);
    const login = await request("/api/auth/main/login", undefined, "POST", { email: owner.email, password });
    expect(login.status).toBe(200);
    const value = await login.json();
    const logout = await fetch(base+"/api/auth/logout", { method: "POST", headers: { authorization: `Bearer ${value.accessToken}` } });
    expect(logout.status).toBe(200);
    const events = await getDb().select().from(accountManagementEvents).where(eq(accountManagementEvents.accountId, owner.accountId));
    expect(events).toHaveLength(2);
    expect(events.every(row => row.action === "STATUS_CHANGED" && row.actorUserId === root.userId)).toBe(true);
  });
  it("reports ledger balance accurately and rejects retired signup without creating data", async () => {
    await getDb().insert(depositTransactions).values({ accountId: owner.accountId, amount: "100.25", description: "fixture", occurredOn: "2026-12-02", requestKey: randomUUID(), createdBy: root.userId });
    const detail = await (await request(`/api/admin/customers/${owner.accountId}`, root)).json();
    expect(detail.balance).toBe("100.25"); expect(detail.recentTransactions).toHaveLength(1);
    const res = await request("/api/auth/main/oauth/naver/register", root, "POST", {});
    expect(res.status).toBe(410); expect((await res.json()).error.code).toBe("LEGACY_SIGNUP_REMOVED");
  });
});
