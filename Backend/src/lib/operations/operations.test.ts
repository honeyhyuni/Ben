import { randomUUID, createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { activities, notices, financeDocuments, factories, accountMembers, accounts, users, localCredentials, factoryFiles, depositRequests, depositTransactions, depositAlerts, operatorNotifications } from "@/db/schema";
import { issueTokenPair } from "@/lib/auth/jwt";
import { createSession, revokeMemberSessions, sessionExists } from "@/lib/auth/session-store";
import type { AuthContext } from "@/lib/auth/types";
import { hashPassword } from "@/lib/auth/password";
import { ensureRedisConnected } from "@/lib/redis";
import { getEnv } from "@/lib/env";
import { cleanupObject } from "@/lib/storage/objects";
import { totals, capitalData, cents, money } from "./finance";
it("uses exact CNY sums, signed values, bounded precision, and unique line keys", () => {
    expect(totals("CAPITAL", { capital: [{ key: "a", label: "A", amount: "0.10" }, { key: "b", label: "B", amount: "0.20" }], holdings: [{ key: "h", label: "H", amount: "-2.01" }] })).toMatchObject({ capital: "0.30", holdings: "-2.01", difference: "2.31" });
    expect(totals("SALES", { lines: [{ key: "a", label: "A", sales: "9000000000000.99", profit: "-0.01" }] })).toMatchObject({ sales: "9000000000000.99", profit: "-0.01" });
    expect(money(cents("-0.01"))).toBe("-0.01");
    expect(capitalData.safeParse({ capital: [{ key: "a", label: "A", amount: "1.001" }], holdings: [] }).success).toBe(false);
});
type Actor = AuthContext & {
    accessToken: string;
    email: string;
};
describe.skipIf(process.env.BEN_OPERATIONS_HTTP_TEST !== "1")("operations real HTTP integration", () => {
    const base = process.env.BEN_TEST_BASE_URL ?? "http://localhost:3000";
    const userIds: string[] = [], accountIds: string[] = [], memberIds: string[] = [], factoryIds: string[] = [], noticeIds: string[] = [], financeIds: string[] = [], redisKeys: string[] = [];
    let root: Actor, admin: Actor, owner: Actor, other: Actor, sub: Actor;
    const db = getDb;
    async function call(path: string, actor?: Actor, method = "GET", value?: unknown) {
        return fetch(base + path, { method, headers: { ...(actor ? { authorization: `Bearer ${actor.accessToken}` } : {}), ...(value && !(value instanceof FormData) ? { "content-type": "application/json" } : {}) }, body: value instanceof FormData ? value : value ? JSON.stringify(value) : undefined });
    }
    async function json(path: string, actor: Actor, method = "GET", value?: unknown) {
        const r = await call(path, actor, method, value);
        const b = await r.json();
        expect(r.status, JSON.stringify(b)).toBe(200);
        return b;
    }
    beforeEach(async () => {
        process.loadEnvFile(".env.local");
        async function actor(role: "USER" | "BEN_ADMIN" | "SUPER_ADMIN", accountId?: string): Promise<Actor> {
            const email = `ops-test-${randomUUID()}@example.invalid`;
            const [u] = await db().insert(users).values({ name: "ops-test", email, systemRole: role }).returning();
            userIds.push(u.id);
            let aid = accountId;
            if (!aid) {
                const [a] = await db().insert(accounts).values({ code: `ops-test-${randomUUID()}`, name: "ops-test", ownerUserId: u.id }).returning();
                aid = a.id;
                accountIds.push(aid);
            }
            const [m] = await db().insert(accountMembers).values({ userId: u.id, accountId: aid, type: accountId ? "SUB" : "MAIN", role: accountId ? "MEMBER" : "OWNER" }).returning();
            memberIds.push(m.id);
            const ctx: AuthContext = { userId: u.id, accountId: aid, memberId: m.id, memberType: m.type, role: m.role, sessionId: randomUUID() };
            const pair = await issueTokenPair(ctx);
            await createSession(ctx, pair.refreshToken, pair.refreshExpiresAt);
            return { ...ctx, accessToken: pair.accessToken, email };
        }
        root = await actor("SUPER_ADMIN");
        admin = await actor("BEN_ADMIN");
        owner = await actor("USER");
        other = await actor("USER");
        sub = await actor("USER", owner.accountId);
    });
    afterEach(async () => {
        for (const id of memberIds)
            await revokeMemberSessions(id);
        if (factoryIds.length) {
            const files = await db().select().from(factoryFiles).where(inArray(factoryFiles.factoryId, factoryIds));
            for (const f of files)
                await cleanupObject(f.objectKey);
            await db().delete(factories).where(inArray(factories.id, factoryIds));
        }
        if (noticeIds.length)
            await db().delete(notices).where(inArray(notices.id, noticeIds));
        if (financeIds.length)
            await db().delete(financeDocuments).where(inArray(financeDocuments.id, financeIds));
        if (userIds.length)
            await db().delete(activities).where(inArray(activities.actorUserId, userIds));
        if (accountIds.length) {
            const requests = await db().select({ id: depositRequests.id }).from(depositRequests).where(inArray(depositRequests.accountId, accountIds));
            if (requests.length)
                await db().delete(operatorNotifications).where(inArray(operatorNotifications.resourceId, requests.map(r => r.id)));
            await db().delete(depositRequests).where(inArray(depositRequests.accountId, accountIds));
            await db().delete(depositAlerts).where(inArray(depositAlerts.accountId, accountIds));
            await db().delete(depositTransactions).where(inArray(depositTransactions.accountId, accountIds));
        }
        if (accountIds.length)
            await db().delete(accounts).where(inArray(accounts.id, accountIds));
        if (userIds.length)
            await db().delete(users).where(inArray(users.id, userIds));
        if (redisKeys.length)
            await (await ensureRedisConnected()).del(...redisKeys);
        for (const list of [userIds, accountIds, memberIds, factoryIds, noticeIds, financeIds, redisKeys])
            list.length = 0;
    }, 30000);
    it("requires approval for every manual entry/reversal and posts concurrent approvals exactly once", async () => {
        const path = `/api/admin/accounts/${owner.accountId}/deposit/transactions`;
        const input = { amount: "100.10", description: "pending credit", occurredOn: "2026-12-06", requestKey: randomUUID() };
        const response = await call(path, admin, "POST", input);
        expect(response.status).toBe(202);
        const request = await response.json();
        expect(request.status).toBe("PENDING");
        expect((await db().select().from(depositTransactions).where(eq(depositTransactions.accountId, owner.accountId)))).toHaveLength(0);
        expect((await json("/api/deposit", owner)).summary.balance).toBe("0");
        const queue = await json(`/api/admin/deposit/requests?accountId=${owner.accountId}&status=PENDING`, root);
        expect(queue.items[0].projectedBalance).toBe("100.10");
        expect((await call(path, owner, "POST", input)).status).toBe(403);
        expect((await call(path, sub, "POST", input)).status).toBe(403);
        const retry = await call(path, root, "POST", input);
        expect((await retry.json()).id).toBe(request.id);
        expect((await call(path, admin, "POST", { ...input, amount: "1.00" })).status).toBe(409);
        const approve = "/api/admin/deposit/requests/approve", reject = "/api/admin/deposit/requests/reject";
        expect((await call(approve, admin, "POST", { ids: [request.id] })).status).toBe(403);
        expect((await call(approve, root, "POST", { ids: [request.id, randomUUID()] })).status).toBe(404);
        expect((await json("/api/deposit", owner)).summary.balance).toBe("0");
        const reviews = await Promise.all([call(approve, root, "POST", { ids: [request.id] }), call(approve, root, "POST", { ids: [request.id] })]);
        expect(reviews.map(r => r.status)).toEqual([200, 200]);
        let ledger = await db().select().from(depositTransactions).where(eq(depositTransactions.accountId, owner.accountId));
        expect(ledger).toHaveLength(1);
        expect(ledger[0].amount).toBe("100.10");
        const rev = await call(path + `/${ledger[0].id}/reverse`, root, "POST", { description: "cancel", occurredOn: "2026-12-06", requestKey: randomUUID() });
        expect(rev.status).toBe(202);
        const reversal = await rev.json();
        expect(reversal.status).toBe("PENDING");
        expect((await call(reject, root, "POST", { ids: [reversal.id] })).status).toBe(400);
        await json(reject, root, "POST", { ids: [reversal.id], reason: "증빙 확인 필요" });
        expect((await call(approve, root, "POST", { ids: [reversal.id] })).status).toBe(409);
        const rev2 = await call(path + `/${ledger[0].id}/reverse`, root, "POST", { description: "cancel again", occurredOn: "2026-12-06", requestKey: randomUUID() });
        const reversal2 = await rev2.json();
        expect(rev2.status, JSON.stringify(reversal2)).toBe(202);
        await json(approve, root, "POST", { ids: [reversal2.id] });
        const debit = await call(path, root, "POST", { ...input, amount: "-200.00", requestKey: randomUUID() });
        const debitRequest = await debit.json();
        expect(debitRequest.status).toBe("PENDING");
        await json(approve, root, "POST", { ids: [debitRequest.id] });
        ledger = await db().select().from(depositTransactions).where(eq(depositTransactions.accountId, owner.accountId));
        expect(ledger).toHaveLength(3);
        expect(ledger.reduce((s, r) => s + cents(r.amount), BigInt(0))).toBe(cents("-200.00"));
        const inbox = await json("/api/admin/notifications", root);
        expect(inbox.items.some((r: {
            type: string;
        }) => r.type === "DEPOSIT_REJECTED")).toBe(true);
        const own = (await json("/api/admin/notifications", admin)).items.find((r: {
            resourceId: string;
        }) => r.resourceId === request.id);
        expect(own).toBeTruthy();
        expect((await call(`/api/admin/notifications/${own.id}/read`, root, "POST")).status).toBe(404);
        await json(`/api/admin/notifications/${own.id}/read`, admin, "POST");
    }, 60000);
    it("protects operations routes and uses real scoped dashboards/search", async () => {
        for (const path of ["/api/admin/factories", "/api/admin/notices", "/api/admin/staff", "/api/admin/finance/capital", "/api/admin/activities", "/api/admin/deposit/transactions", "/api/admin/dashboard"]) {
            expect((await call(path)).status).toBe(401);
            expect((await call(path, owner)).status).toBe(403);
        }
        expect((await call("/api/admin/staff", admin)).status).toBe(403);
        expect((await call("/api/admin/finance/sales", admin)).status).toBe(403);
        expect((await json("/api/dashboard", owner)).memberCount).toBe(2);
        expect((await json("/api/search?q=ops-test", owner)).customers).toEqual([]);
        expect((await json("/api/admin/deposit/summary", admin)).allowNegativeBalance).toBe(true);
        expect((await json("/api/admin/activities", admin)).items).toBeInstanceOf(Array);
    }, 30000);
    it("manages factories, tenant connections, internal data, issue resolution and private files", async () => {
        const f = await json("/api/admin/factories", admin, "POST", { code: `test-${randomUUID()}`, name: "ops-test-factory", region: "서울", primaryCategory: "의류", contactName: "private-contact" });
        factoryIds.push(f.id);
        const path = `/api/admin/factories/${f.id}`;
        await json(`${path}/accounts/${owner.accountId}`, admin, "PUT", { status: "ACTIVE" });
        expect((await call(`/api/factories/${f.id}`, other)).status).toBe(404);
        const detail = await json(`/api/factories/${f.id}`, owner);
        expect(JSON.stringify(detail)).not.toContain("private-contact");
        await json(path + "/notes", admin, "POST", { content: "private note" });
        expect((await json(path, admin)).notes).toHaveLength(1);
        const issue = await json(path + "/issues", admin, "POST", { accountId: owner.accountId, type: "ETC", title: "test", occurredAt: new Date().toISOString() });
        await json(path + `/issues/${issue.id}`, admin, "PATCH", { resolved: true });
        expect((await json(`/api/factories/${f.id}/issues`, owner)).items[0].resolved).toBe(true);
        const upload = async (visibility: string) => {
            const form = new FormData();
            form.set("file", new Blob(["%PDF-1.4\ntest"], { type: "application/pdf" }), "test.pdf");
            form.set("visibility", visibility);
            return json(path + "/files", admin, "POST", form);
        };
        const internal = await upload("INTERNAL"), shared = await upload("CUSTOMERS");
        expect(internal.visibility).toBe("INTERNAL");
        expect(shared.visibility).toBe("CUSTOMERS");
        expect((await json(`/api/factories/${f.id}/files`, owner)).items.map((x: {
            id: string;
        }) => x.id)).toEqual([shared.id]);
        expect((await call(`/api/factories/${f.id}/files/${internal.id}/download`, owner)).status).toBe(404);
        expect((await call(`/api/factories/${f.id}/files/${shared.id}/download`, other)).status).toBe(404);
        expect((await call(`/api/factories/${f.id}/files/${shared.id}/download`, sub)).status).toBe(200);
        await json(`${path}/accounts/${owner.accountId}`, admin, "PUT", { status: "ARCHIVED" });
        expect((await call(`/api/factories/${f.id}/files/${shared.id}/download`, owner)).status).toBe(404);
    }, 30000);
    it("keeps draft/expired/other-tenant notices private and read receipts idempotent", async () => {
        const b = { title: "ops-test-notice", body: "plain text", audience: "SELECTED", accountIds: [owner.accountId], status: "DRAFT", startsAt: new Date(Date.now() - 60000).toISOString(), endsAt: null };
        const n = await json("/api/admin/notices", admin, "POST", b);
        noticeIds.push(n.id);
        expect((await call(`/api/notices/${n.id}`, owner)).status).toBe(404);
        await json(`/api/admin/notices/${n.id}`, admin, "PUT", { ...b, status: "PUBLISHED" });
        expect((await call(`/api/notices/${n.id}`, other)).status).toBe(404);
        expect((await call(`/api/notices/${n.id}`, sub)).status).toBe(200);
        await json(`/api/notices/${n.id}/read`, owner, "POST");
        await json(`/api/notices/${n.id}/read`, owner, "POST");
        const list = await json("/api/admin/notices?q=ops-test-notice", admin);
        expect(list.items.find((x: {
            id: string;
        }) => x.id === n.id).views).toBe(1);
        await json(`/api/notifications/${n.id}/read`, owner, "POST", { source: "NOTICE" });
        expect((await json("/api/notifications", owner)).notices.find((x: {
            id: string;
        }) => x.id === n.id).read).toBe(true);
        await json(`/api/admin/notices/${n.id}`, admin, "DELETE");
        expect((await call(`/api/notices/${n.id}`, owner)).status).toBe(404);
    }, 30000);
    it("serializes finance edits and confirmation, prevents stale writes and exports CNY", async () => {
        const month = `2099-${String(1 + Math.floor(Math.random() * 12)).padStart(2, "0")}`;
        const path = `/api/admin/finance/capital/${month}`;
        const data = { capital: [{ key: "a", label: "자본금", amount: "100.10" }], holdings: [{ key: "b", label: "보유금", amount: "90.05" }] };
        const d = await json(path, root, "PUT", { expectedRevision: 0, data });
        financeIds.push(d.id);
        expect(d.totals.difference).toBe("10.05");
        const updates = await Promise.all([call(path, root, "PUT", { expectedRevision: 1, data }), call(path, root, "PUT", { expectedRevision: 1, data })]);
        expect(updates.map(r => r.status).sort()).toEqual([200, 409]);
        await json(path + "/confirm", root, "POST", { expectedRevision: 2, reason: "월 마감" });
        expect((await call(path, root, "PUT", { expectedRevision: 3, data })).status).toBe(409);
        await json(path + "/reopen", root, "POST", { expectedRevision: 3, reason: "오입력 수정" });
        expect((await json(path, root)).revision).toBe(4);
        const csv = await call(path + "/export", root);
        expect(csv.status).toBe(200);
        expect(await csv.text()).toContain("amount_CNY");
    }, 30000);
    it("creates operators, rejects self-lockout, and revokes disabled operator sessions", async () => {
        const email = `ops-test-${randomUUID()}@example.invalid`;
        const staff = await json("/api/admin/staff", root, "POST", { name: "new operator", email, password: "TempPassword!2026", systemRole: "BEN_ADMIN" });
        userIds.push(staff.id);
        const [a] = await db().select().from(accounts).where(eq(accounts.ownerUserId, staff.id));
        accountIds.push(a.id);
        const [m] = await db().select().from(accountMembers).where(eq(accountMembers.userId, staff.id));
        memberIds.push(m.id);
        const login = await json("/api/auth/main/login", root, "POST", { email, password: "TempPassword!2026" });
        expect((await call(`/api/admin/staff/${root.userId}`, root, "PATCH", { active: false, reason: "test" })).status).toBe(409);
        await json(`/api/admin/staff/${staff.id}`, root, "PATCH", { active: false, reason: "퇴사" });
        expect((await call("/api/auth/me", { ...root, accessToken: login.accessToken })).status).toBe(401);
        expect((await call("/api/auth/main/login", undefined, "POST", { email, password: "TempPassword!2026" })).status).toBe(403);
    }, 30000);
    it("uses purpose-bound one-time SMS proof, atomic code checks, and resets local credentials only", async () => {
        const phone = "010" + String(Math.floor(Math.random() * 100000000)).padStart(8, "0");
        const redis = await ensureRedisConnected();
        await db().update(users).set({ phone, phoneVerifiedAt: new Date() }).where(eq(users.id, owner.userId));
        const proof = async (purpose: string) => {
            const token = randomUUID() + randomUUID();
            const key = `auth:sms:verified:${token}`;
            redisKeys.push(key);
            await redis.set(key, JSON.stringify({ phone, purpose }), "EX", 60);
            return token;
        };
        const verificationToken = await proof("ACCOUNT_RECOVERY");
        expect((await json("/api/auth/recovery/account", root, "POST", { phone, verificationToken })).items[0].memberId).toBe(owner.memberId);
        expect((await call("/api/auth/recovery/account", undefined, "POST", { phone, verificationToken })).status).toBe(400);
        await db().insert(localCredentials).values({ memberId: owner.memberId, accountId: owner.accountId, loginId: owner.email, passwordHash: await hashPassword("BeforePassword!2026") });
        const wrong = await proof("MAIN_SIGNUP");
        expect((await call("/api/auth/recovery/password", undefined, "POST", { phone, verificationToken: wrong, memberId: owner.memberId, newPassword: "AfterPassword!2026" })).status).toBe(400);
        await json("/api/auth/recovery/password", root, "POST", { phone, verificationToken: await proof("PASSWORD_RESET"), memberId: owner.memberId, newPassword: "AfterPassword!2026" });
        expect(await sessionExists(owner.sessionId)).toBe(false);
        expect((await call("/api/auth/main/login", undefined, "POST", { email: owner.email, password: "BeforePassword!2026" })).status).toBe(401);
        const login = await json("/api/auth/main/login", root, "POST", { email: owner.email, password: "AfterPassword!2026" });
        await call("/api/auth/logout", { ...owner, accessToken: login.accessToken }, "POST");
        const key = `auth:sms:code:${phone}`;
        redisKeys.push(key);
        await redis.set(key, JSON.stringify({ hash: createHmac("sha256", getEnv().JWT_REFRESH_SECRET).update(`${phone}:123456`).digest("hex"), purpose: "PASSWORD_RESET", attempts: 0 }), "EX", 60);
        const res = await Promise.all([call("/api/auth/phone/verify", undefined, "POST", { phone, code: "123456", purpose: "PASSWORD_RESET" }), call("/api/auth/phone/verify", undefined, "POST", { phone, code: "123456", purpose: "PASSWORD_RESET" })]);
        expect(res.map(x => x.status).sort()).toEqual([200, 400]);
        for (const r of res)
            if (r.ok)
                redisKeys.push(`auth:sms:verified:${(await r.json()).verificationToken}`);
    }, 30000);
});
