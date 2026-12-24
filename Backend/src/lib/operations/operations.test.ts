import ExcelJS from "exceljs";
import {orderSubmissions,submissionFiles} from "@/db/schema";
import { randomUUID, createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import sharp from "sharp";
import { oemProducts, orderEvents, remittanceAccounts, accountCertificates, orderFiles, workOrders } from "@/db/schema";
import { oauthIdentities, activities, notices, financeDocuments, factories, accountMembers, accounts, users, localCredentials, factoryFiles, depositRequests, depositTransactions, depositAlerts, operatorNotifications } from "@/db/schema";
import { issueTokenPair } from "@/lib/auth/jwt";
import { createSession, revokeMemberSessions, sessionExists } from "@/lib/auth/session-store";
import type { AuthContext } from "@/lib/auth/types";
import { hashPassword } from "@/lib/auth/password";
import { businessNumberHash } from "@/lib/business-number";
import { signupProof, commitSignup } from "@/lib/auth/phone-verification";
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
    async function excel(res: Response){
        expect(res.status).toBe(200)
        expect(res.headers.get("content-disposition")).toContain(".xlsx")
        const book=new ExcelJS.Workbook()
        await book.xlsx.load(await res.arrayBuffer())
        return book.worksheets[0]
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
    it("accepts customer files, scopes the inbox and records operator completion",async()=>{
        const form=new FormData()
        form.append("files",new Blob(["%PDF-test"],{type:"application/pdf"}),"테스트.pdf")
        form.append("files",new Blob(["style,qty\\nshirt,3"]),"items.csv")
        form.set("memo","sample")
        const path="/api/order-submissions"
        const adminPath="/api/admin/order-submissions"
        const res=await call(path,sub,"POST",form)
        expect(res.status).toBe(201)
        const row=await res.json()
        try{
            expect(row.files).toHaveLength(2)
            expect(row.files[0]).not.toHaveProperty("objectKey")
            expect((await json(path,owner)).items[0].id).toBe(row.id)
            expect((await json(path+"?accountId="+owner.accountId,other)).items).toHaveLength(0)
            expect((await json(adminPath+"?status=PENDING&accountId="+owner.accountId,admin)).total).toBe(1)
            const file="/"+row.id+"/files/"+row.files.find((f:{name:string})=>f.name.endsWith(".pdf")).id
            expect((await call(path+file,other)).status).toBe(404)
            expect(await (await call(adminPath+file,admin)).text()).toBe("%PDF-test")
            const close=adminPath+"/"+row.id+"/complete"
            expect((await call(close,owner,"POST")).status).toBe(403)
            expect((await json(close,admin,"POST")).status).toBe("COMPLETED")
            expect((await json(close,root,"POST")).handledBy).toBe(admin.userId)
        }finally{
            for(const f of await db().select().from(submissionFiles).where(eq(submissionFiles.submissionId,row.id)))await cleanupObject(f.objectKey)
            await db().delete(orderSubmissions).where(eq(orderSubmissions.id,row.id))
        }
    })
    it("keeps signup proof on conflict and rollback, then admits one concurrent retry", async () => {
        const redis = await ensureRedisConnected();
        const phone = "010" + String(Math.floor(Math.random() * 100000000)).padStart(8, "0");
        const token = randomUUID();
        const key = `auth:sms:verified:${token}`;
        redisKeys.push(key);
        await redis.set(key, JSON.stringify({ phone, purpose: "MAIN_SIGNUP" }), "EX", 90);
        const data = {
            accountCode: token.slice(0, 20), phone, phoneVerificationToken: token,
            name: "test", accountName: "test", businessRegistrationNumber: "0000000000",
            password: randomUUID(), email: owner.email,
        };
        const signup = () => call("/api/auth/main/register", undefined, "POST", data);
        const conflict = await signup();
        expect(conflict.status).toBe(409);
        const body = await conflict.text();
        expect(JSON.parse(body).error.code).toBe("EMAIL_EXISTS");
        expect(await redis.ttl(key)).toBeGreaterThan(0);
        await expect(signupProof(token, phone, "SUB_SIGNUP")).rejects.toMatchObject({ code: "PHONE_VERIFICATION_MISMATCH" });
        const proof = await signupProof(token, phone, "MAIN_SIGNUP");
        const ttl = await redis.pttl(key);
        await expect(commitSignup(proof, async () => { throw new Error("rollback"); })).rejects.toThrow("rollback");
        expect(await redis.pttl(key)).toBeLessThanOrEqual(ttl);
        data.email = token + "@example.invalid";
        const results = await Promise.all([signup(), signup()]);
        const rows = await db().select().from(accountMembers).innerJoin(users, eq(users.id, accountMembers.userId)).where(eq(users.email, data.email));
        for (const row of rows) {
            userIds.push(row.users.id);
            accountIds.push(row.account_members.accountId);
            memberIds.push(row.account_members.id);
        }
        expect(rows).toHaveLength(1);
        const [created] = await db().select({ number: accounts.businessNumber }).from(accounts)
            .where(eq(accounts.id, rows[0].account_members.accountId));
        expect(created.number).toBe("0000000000");
        expect(results.filter(r => r.status === 201)).toHaveLength(1);
        expect(await redis.exists(key)).toBe(0);
        expect((await signup()).status).toBe(400);
    }, 30000);
    afterEach(async () => {
        for (const id of memberIds)
            await revokeMemberSessions(id);
        if (noticeIds.length)
            await db().delete(notices).where(inArray(notices.id, noticeIds));
        if (financeIds.length)
            await db().delete(financeDocuments).where(inArray(financeDocuments.id, financeIds));
        if (userIds.length)
            await db().delete(activities).where(inArray(activities.actorUserId, userIds));
        if (accountIds.length) {
            const ids=db().select({id:workOrders.id}).from(workOrders).where(inArray(workOrders.accountId,accountIds));
            await db().delete(operatorNotifications).where(inArray(operatorNotifications.resourceId,ids));
            const attachments = await db().select({key:orderFiles.objectKey}).from(orderFiles)
                .innerJoin(workOrders,eq(orderFiles.orderId,workOrders.id)).where(inArray(workOrders.accountId,accountIds));
            for(const file of attachments) await cleanupObject(file.key);
            for(const file of await db().select().from(accountCertificates).where(inArray(accountCertificates.accountId,accountIds))) await cleanupObject(file.objectKey);
            const requests = await db().select({ id: depositRequests.id }).from(depositRequests).where(inArray(depositRequests.accountId, accountIds));
            if (requests.length)
                await db().delete(operatorNotifications).where(inArray(operatorNotifications.resourceId, requests.map(r => r.id)));
            await db().delete(depositRequests).where(inArray(depositRequests.accountId, accountIds));
            await db().delete(depositAlerts).where(inArray(depositAlerts.accountId, accountIds));
            await db().delete(depositTransactions).where(inArray(depositTransactions.accountId, accountIds));
        }
        if (accountIds.length)
            await db().delete(accounts).where(inArray(accounts.id, accountIds));
        if (factoryIds.length) {
            const files = await db().select().from(factoryFiles).where(inArray(factoryFiles.factoryId, factoryIds));
            for (const f of files)
                await cleanupObject(f.objectKey);
            await db().delete(factories).where(inArray(factories.id, factoryIds));
        }
        if (userIds.length)
            await db().delete(users).where(inArray(users.id, userIds));
        if (redisKeys.length)
            await (await ensureRedisConnected()).del(...redisKeys);
        for (const list of [userIds, accountIds, memberIds, factoryIds, noticeIds, financeIds, redisKeys])
            list.length = 0;
    }, 30000);
    it("groups customer pages and counts all visible categories with other filters intact",async()=>{
        const term=randomUUID();
        for (const [person,name] of [[owner,"AAA"],[other,"BBB"]] as const) {
            await db().update(accounts).set({name}).where(eq(accounts.id,person.accountId));
            await json("/api/orders",person,"POST",{kind:"logistics",supplier:"test",productName:term,requestKey:randomUUID(),destination:"home",shipping:"sea"});
            for (const category of ["coat","shirt"]) {
                await db().insert(oemProducts).values({accountId:person.accountId,name:term,category,visible:true,origin:"manual"});
            }
        }
        await db().insert(oemProducts).values({accountId:owner.accountId,name:term,category:"hidden",visible:false,origin:"manual"});
        const orders="/api/admin/orders?sort=customer&q="+term+"&pageSize=1&page=";
        expect((await json(orders+"1",admin)).items[0].customerName).toBe("AAA");
        expect((await json(orders+"2",admin)).items[0].customerName).toBe("BBB");
        const products="/api/admin/oem/products?sort=customer&q="+term+"&pageSize=2&page=";
        expect((await json(products+"2",admin)).items.map((r:{accountId:string})=>r.accountId)).toEqual([owner.accountId,other.accountId]);
        const filtered=await json("/api/oem/products?q="+term+"&category=coat",sub);
        expect(filtered.total).toBe(1);
        expect(filtered.categoryCounts).toEqual({coat:1,shirt:1});
        expect((await json("/api/oem/products?q="+term+"&category=missing",owner)).total).toBe(0);
    },30000);
    it("keeps yesterday's overdue count after an operator changes the due date",async()=>{
        const row=await json("/api/orders",owner,"POST",{kind:"logistics",requestKey:randomUUID(),supplier:"mall",
            productName:"prior",destination:"Seoul",shipping:"air",dueDate:"2000-01-01"});
        const path="/api/admin/orders/"+row.id;
        await json(path+"/actions",admin,"POST",{version:0,action:"approve",managerId:admin.userId});
        await db().update(orderEvents).set({createdAt:new Date(Date.now()-172800000)}).where(eq(orderEvents.orderId,row.id));
        const before=(await json("/api/admin/dashboard",admin)).delayed;
        await json(path,admin,"PATCH",{version:1,details:{dueDate:"2099-01-01"}});
        await json(path,admin,"PATCH",{version:2,details:{memo:"note"}});
        const after=(await json("/api/admin/dashboard",admin)).delayed;
        expect(after.value).toBe(before.value-1);
        expect(after.diff).toBe(before.diff-1);
    },30000);
    it("hands edits to operators only after approval and preserves the outbound stage", async()=>{
        const row=await json("/api/orders",owner,"POST",{kind:"logistics",requestKey:randomUUID(),supplier:"mall",
            productName:"test",destination:"Seoul",shipping:"air"});
        const path="/api/orders/"+row.id, management="/api/admin/orders/"+row.id, actions=management+"/actions";
        const patch={version:0,details:{memo:"first"}};
        expect((await call(path,other,"PATCH",patch)).status).toBe(404);
        expect((await call(management,admin,"PATCH",patch)).status).toBe(409);
        expect((await call(path,owner,"PATCH",{version:0,details:{kind:"production"}})).status).toBe(400);
        expect(await json(path,owner,"PATCH",patch)).toMatchObject({version:1});
        expect((await call(path,owner,"PATCH",patch)).status).toBe(409);
        await json(actions,admin,"POST",{action:"request_info",version:1,message:"more?"});
        await json(path,sub,"PATCH",{version:2,details:{memo:null,boxes:2}});
        const form=new FormData();
        form.set("file",new Blob(["%PDF-order-test"],{type:"application/pdf"}),"order.pdf");
        const file=await json(path+"/files",owner,"POST",form);
        expect(await json(path+"/files/"+file.id+"?version=3",owner,"DELETE")).toMatchObject({version:4});
        await json(path+"/reply",sub,"POST",{version:4,message:"done"});
        await json(actions,admin,"POST",{action:"approve",version:5,managerId:admin.userId});
        for (const version of [6,7]) await json(actions,admin,"POST",{action:"advance",version});
        const edit={version:8,details:{destination:"Busan",quantities:[{color:"navy",size:"XL",qty:50}]}};
        expect((await call(path,owner,"PATCH",edit)).status).toBe(409);
        await json(management,admin,"PATCH",edit);
        const after=await json(path,owner);
        expect(after).toMatchObject({version:9,stage:"outbound",details:{...edit.details,boxes:2},files:[]});
        expect(after.details.memo).toBeUndefined();
        expect(after.history.at(-1).action).toBe("admin_edit");
    },30000);
    it("serializes production approval against content changes",async()=>{
        const row=await json("/api/orders",owner,"POST",{kind:"production",requestKey:randomUUID(),productName:"coat",category:"winter",process:"sample",dueDate:"2099-01-01",destination:"Seoul",shipping:"air",quantities:[{color:"red",size:"S",qty:4}]});
        const path="/api/orders/"+row.id;
        const edit={productName:"edited",version:0,details:{category:"outer"}};
        const results=await Promise.all([call(path,owner,"PATCH",edit),call("/api/admin/orders/"+row.id+"/actions",admin,"POST",{action:"approve",version:0,managerId:admin.userId})]);
        expect(results.map(r=>r.status).sort()).toEqual([200,409]);
        const saved=await json(path,owner);
        expect(saved.version).toBe(1);
        expect(saved.productName).toBe(saved.status==="active"?"coat":"edited");
    },30000);
    it("limits replacement and download of company certificates and exposes TT holder address",async()=>{
        const path="/api/my-info/company/certificate";
        const form=new FormData();
        form.set("file",new Blob(["%PDF-first"],{type:"application/pdf"}),"old.pdf");
        expect((await call(path,sub,"PUT",form)).status).toBe(403);
        await json(path,owner,"PUT",form);
        form.set("file",new Blob(["%PDF-second"],{type:"application/pdf"}),"new.pdf");
        await json(path,owner,"PUT",form);
        expect((await json("/api/my-info",owner)).company.certificate.name).toBe("new.pdf");
        expect((await call(path,other)).status).toBe(404);
        expect((await call(path,sub)).status).toBe(403);
        const detail="/api/admin/customers/"+owner.accountId;
        expect((await json(detail,admin)).company.certificate.name).toBe("new.pdf");
        expect(await (await call(detail+"/certificate",admin)).text()).toBe("%PDF-second");
        const [tt]=await db().insert(remittanceAccounts).values({holder:"test",holderAddress:"company",address:"bank",
            swift:"test",account:randomUUID(),bank:"test"}).returning();
        try {
            expect((await json("/api/deposit",owner)).remittanceAccounts).toContainEqual(expect.objectContaining({id:tt.id,holderAddress:"company",address:"bank"}));
        } finally { await db().delete(remittanceAccounts).where(eq(remittanceAccounts.id,tt.id)); }
    },30000);
    it("aggregates orders, scheduled shipping, spending and tenant-scoped notifications",async()=>{
        const name=randomUUID();
        const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Seoul"}).format(new Date());
        const before=await json("/api/admin/dashboard",admin);
        const row=await json("/api/orders",owner,"POST",{kind:"logistics",requestKey:randomUUID(),supplier:"mall",
          productName:name,shipping:"sea",destination:"Seoul",dueDate:"2000-01-01"});
        const actions="/api/admin/orders/"+row.id+"/actions";
        const reply="/api/orders/"+row.id+"/reply";
        expect((await json("/api/search?q="+name,sub)).orders[0].id).toBe(row.id);
        expect((await json("/api/search?q="+name,other)).orders).toEqual([]);
        expect((await json("/api/admin/search?q="+name,admin)).orders[0].id).toBe(row.id);
        await json(actions,admin,"POST",{version:0,action:"request_info",message:"tracking?"});
        expect((await json("/api/dashboard",sub)).todos[0].type).toBe("info");
        const alert=(await json("/api/notifications",sub)).orders[0];
        expect(alert).toMatchObject({source:"ORDER",read:false,orderId:row.id});
        const read="/api/notifications/"+alert.id+"/read";
        expect((await call(read,other,"POST",{source:"ORDER"})).status).toBe(404);
        await json(read,sub,"POST",{source:"ORDER"});
        expect((await json("/api/notifications",sub)).orders[0].read).toBe(true);
        expect((await json("/api/notifications",owner)).orders[0].read).toBe(false);
        await json(reply,sub,"POST",{version:1,message:"sent"});
        expect((await json("/api/admin/notifications",root)).items[0]).toMatchObject({type:"ORDER_REPLY",resourceId:row.id});
        await json(actions,admin,"POST",{version:2,action:"approve",managerId:admin.userId});
        expect((await call(actions,admin,"POST",{version:3,action:"schedule",shipDate:"2000-01-01"})).status).toBe(400);
        await json(actions,admin,"POST",{version:3,action:"schedule",shipDate:today});
        await json(actions,admin,"POST",{version:4,action:"advance"});
        await json(actions,admin,"POST",{version:5,action:"request_qc",message:"check"});
        const filtered=await json("/api/orders?status=active,pending&filter=delayed&pageSize=1",owner);
        expect(filtered).toMatchObject({total:1,counts:{ship_today:1,delayed:1,needs_check:1}});
        const home=await json("/api/dashboard",owner);
        expect(home.stepCounts.logistics[1]).toBe(1);
        expect(home.todos.map((t:{type:string})=>t.type)).toEqual(["qc","delay"]);
        const after=await json("/api/admin/dashboard",admin);
        expect(after.shipToday.value).toBe(before.shipToday.value+1);
        expect(after.delayed.value).toBe(before.delayed.value+1);
        expect(after.monthly).toHaveLength(12);
        await json(reply,owner,"POST",{version:6,message:"ok"});
        expect((await json("/api/admin/notifications",admin)).items).toHaveLength(2);
        expect((await json("/api/admin/notifications",root)).items).toHaveLength(1);
        const debit={accountId:owner.accountId,amount:"-87654321.21",description:"test",occurredOn:today,createdBy:admin.userId,requestKey:randomUUID()};
        const [entry]=await db().insert(depositTransactions).values(debit).returning();
        expect((await json("/api/admin/customers?negativeBalance=true",admin)).items).toContainEqual(expect.objectContaining({id:owner.accountId}));
        expect(await json("/api/deposit/alerts?pageSize=1",owner)).toMatchObject({total:0,items:[]});
        expect(await json("/api/purchase/products?sort=priceLow&newOnly=true",owner)).toMatchObject({total:expect.any(Number)});
        const spent=await json("/api/admin/dashboard",root);
        expect(spent.topCustomers).toContainEqual(expect.objectContaining({id:owner.accountId,amount:"87654321.21"}));
        expect((await json("/api/dashboard",sub)).todos).toContainEqual(expect.objectContaining({type:"deposit"}));
        await db().insert(depositTransactions).values({...debit,amount:"87654321.21",requestKey:randomUUID(),reversalOf:entry.id});
        const reversed=await json("/api/admin/dashboard",root);
        expect(reversed.topCustomers).not.toContainEqual(expect.objectContaining({id:owner.accountId}));
        const month=Number(today.slice(5,7))-1;
        expect(Number(spent.monthly[month][1])-Number(reversed.monthly[month][1])).toBeCloseTo(87654321.21,2);
    },60000);
    it("restores sample, information requests and mass production without recreating the product",async()=>{
        const details={category:"outer",process:"sample",dueDate:"2027-02-01",quantities:[{color:"black",size:"M",qty:10}],
          shipping:"sea",destination:"Seoul",internalCode:"AA",memo:"test",factory:"BEN",inspection:"check"};
        const input={kind:"production",requestKey:randomUUID(),productName:"coat",...details};
        const order=await json("/api/orders",owner,"POST",input);
        expect(order.details).toEqual(details);
        const path="/api/admin/orders/"+order.id+"/actions";
        const act=(action:string,version:number)=>json(path,admin,"POST",{action,version,message:"reason"});
        await act("reject",0);
        expect(await act("restore",1)).toMatchObject({status:"pending",stage:"sample"});
        await act("request_info",2);
        await act("reject",3);
        expect(await act("restore",4)).toMatchObject({status:"needs_info"});
        await json("/api/orders/"+order.id+"/reply",sub,"POST",{version:5,message:"ok"});
        const mass=await json(path,admin,"POST",{action:"approve",version:6,managerId:admin.userId});
        await json(path,admin,"POST",{action:"quote",version:7,quoteCny:"125.12"});
        await act("reject",8);
        const restore={version:9,action:"restore",message:"resume"};
        expect((await call(path,owner,"POST",restore)).status).toBe(403);
        const results=await Promise.all([admin,root].map(a=>call(path,a,"POST",restore)));
        expect(results.map(r=>r.status).sort()).toEqual([200,409]);
        const customerPath="/api/orders/"+order.id;
        const staffPath="/api/admin/orders/"+order.id;
        const management=staffPath+"/management";
        const revision=await json(management,admin,"PATCH",{expectedRevision:0,memo:"private",checklist:[{label:"QC",checked:true}],issue:{action:"open",text:"repair"},amounts:{sampleFee:"10",deposit:"20",balance:"30"}});
        expect((await call(management,admin,"PATCH",{expectedRevision:0,memo:"stale"})).status).toBe(409);
        expect((await call(management,owner,"PATCH",{expectedRevision:1,memo:"bad"})).status).toBe(403);
        await json(management,admin,"PATCH",{expectedRevision:1,issue:{action:"resolve",id:revision.issues[0].id,resolution:"done"}});
        expect((await json(staffPath,admin)).management.issues[0].resolution).toBe("done");
        const form=new FormData();
        form.set("file",new Blob(["%PDF-qa"],{type:"application/pdf"}),"qa.pdf");
        form.set("category","CUSTOMS_INVOICE");
        const upload=async()=>{
          const r=await call(staffPath+"/files",admin,"POST",form);
          expect(r.status).toBe(201);
          return (await r.json()).id;
        };
        const first=await upload();
        const publish=(visible:boolean)=>json(staffPath+"/files",admin,"PATCH",{category:"CUSTOMS_INVOICE",visible});
        const fetchFile=(id:string,actor=owner)=>call(customerPath+"/files/"+id,actor);
        expect((await fetchFile(first)).status).toBe(404);
        await publish(true);
        expect((await fetchFile(first,other)).status).toBe(404);
        expect((await fetchFile(first,sub)).status).toBe(200);
        expect((await json("/api/orders",owner)).items[0].publicFileKinds).toContain("CUSTOMS_INVOICE");
        form.set("replacesId",first);
        const second=await upload();
        expect((await fetchFile(first)).status).toBe(404);
        expect((await fetchFile(second)).status).toBe(404);
        expect((await call(staffPath+"/files/"+first,admin)).status).toBe(200);
        await publish(true);
        expect((await fetchFile(second)).status).toBe(200);
        await publish(false);
        expect((await fetchFile(second)).status).toBe(404);
        form.delete("replacesId");
        const third=await upload();
        await publish(true);
        const del=(id:string,actor=admin)=>call(staffPath+"/files/"+id,actor,"DELETE");
        expect((await del(second,owner)).status).toBe(403);
        expect((await del(first)).status).toBe(404);
        expect((await del(second)).status).toBe(200);
        expect((await fetchFile(second)).status).toBe(404);
        expect((await json("/api/orders",owner)).items[0].publicFileKinds).toContain("CUSTOMS_INVOICE");
        const deleted=await Promise.all([del(third,root),del(third,root)]);
        expect(deleted.map(r=>r.status).sort()).toEqual([200,404]);
        expect((await json("/api/orders",owner)).items[0].publicFileKinds).toEqual([]);
        const logs=await db().select().from(activities).where(eq(activities.resourceId,order.id));
        expect(logs.filter(r=>r.detail.fileId===third && r.action==="관리자 첨부파일 삭제" && r.actorUserId===root.userId)).toHaveLength(1);
        expect((await call(staffPath+"/files/"+first,admin)).status).toBe(200);
        const restored=await json(customerPath,owner);
        expect(restored.management).toBeUndefined();
        expect(restored.publicFileKinds).toEqual([]);
        expect(restored.files.some((f:{uploadedBy:string})=>f.uploadedBy==="ADMIN")).toBe(false);
        expect(restored).toMatchObject({details,stage:"mass",status:"active",quoteCny:"125.12",oemProductId:mass.oemProductId});
        expect(restored.history.at(-1)).toMatchObject({action:"restore",message:"resume"});
        expect((await json("/api/admin/oem/products?accountId="+owner.accountId,admin)).total).toBe(1);
        expect((await json("/api/orders",owner,"POST",input)).details).toEqual(details);
        expect((await json("/api/orders",owner)).items[0].details).toEqual(details);
        expect((await call(path,admin,"POST",{action:"advance",version:10})).status).toBe(409);
        await json(path,admin,"POST",{action:"schedule",shipDate:"2099-01-01",version:10});
        expect((await json(path,admin,"POST",{action:"advance",version:11})).stage).toBe("inbound");
    },30000);
    it("moves back one step and scopes assigned names and factory links",async()=>{
        const f=await json("/api/admin/factories",admin,"POST",{code:"test-"+randomUUID(),name:"factory-test",region:"Seoul",primaryCategory:"coat",contactName:"internal"});
        factoryIds.push(f.id);
        const input={kind:"production",requestKey:randomUUID(),productName:"jacket",shipping:"sea",destination:"Seoul",
            category:"outer",process:"sample",dueDate:"2027-02-01",quantities:[{color:"red",size:"M",qty:5}]};
        const created=await json("/api/orders",owner,"POST",input);
        expect(created.orderCode).toMatch(/^BEN-[0-9]{4}-[0-9]{4,}$/);
        expect((await json("/api/orders",owner,"POST",input)).orderCode).toBe(created.orderCode);
        const path="/api/orders/"+created.id;
        const actions="/api/admin/orders/"+created.id+"/actions";
        const mass=await json(actions,admin,"POST",{action:"approve",version:0,managerId:admin.userId,assistantId:root.userId,factoryId:f.id});
        const product="/api/oem/products/"+mass.oemProductId;
        await json("/api/admin/oem/products/"+mass.oemProductId,admin,"PATCH",{visible:true,quality:"A",qualityMemo:"secret"});
        expect(await json(path,sub)).toMatchObject({factoryId:null,factoryName:null});
        expect(await json(product,owner)).toMatchObject({factoryId:null,factoryName:null});
        await json("/api/admin/factories/"+f.id+"/accounts/"+owner.accountId,admin,"PUT",{status:"ACTIVE"});
        expect(await json("/api/oem/products?sort=runs&factoryId="+f.id+"&q="+created.orderCode,owner)).toMatchObject({total:1});
        expect(await json("/api/oem/products?sort=recent&q=factory-test",owner)).toMatchObject({total:1});
        const linked={factoryId:f.id,factoryName:"factory-test"};
        for(const row of [await json(path,owner),(await json("/api/orders",sub)).items[0]]){
            expect(row).toMatchObject({...linked,managerName:"ops-test",assistantName:"ops-test"});
            expect(row).not.toHaveProperty("managerId");
            expect(row).not.toHaveProperty("assistantId");
        }
        for(const item of [await json(product,owner),(await json("/api/oem/products",sub)).items[0]]){
            expect(item).toMatchObject(linked);
            expect(item).not.toHaveProperty("quality");
            expect(item).not.toHaveProperty("qualityMemo");
        }
        expect((await call(product,other)).status).toBe(404);
        await json(actions,admin,"POST",{action:"quote",version:1,quoteCny:"95.00"});
        const back={action:"revert",version:2};
        expect((await call(actions,owner,"POST",back)).status).toBe(403);
        const requests=await Promise.all([admin,root].map(u=>call(actions,u,"POST",back)));
        expect(requests.map(r=>r.status).sort()).toEqual([200,409]);
        const sample=await json(path,owner);
        expect(sample).toMatchObject({stage:"sample",status:"active",quoteCny:"95.00",oemProductId:mass.oemProductId});
        expect(sample.history.at(-1).action).toBe("revert");
        expect((await json("/api/notifications",sub)).orders[0].action).toBe("revert");
        expect((await call(actions,admin,"POST",{...back,version:3})).status).toBe(409);
        expect((await call(actions,admin,"POST",{action:"advance",version:3})).status).toBe(409);
        await json(actions,admin,"POST",{action:"schedule",shipDate:"2099-01-01",version:3});
        expect(await json(actions,admin,"POST",{action:"advance",version:4})).toMatchObject({stage:"mass",status:"active",quoteCny:"95.00",oemProductId:mass.oemProductId});
    },60000);
    it("scopes order review, handles retries and advances once under contention", async () => {
        const input = {kind:"production",requestKey:randomUUID(),productName:"coat",shipping:"sea",destination:"Seoul",
            category:"outer",process:"sample",dueDate:"2027-02-01",quantities:[{color:"black",size:"M",qty:10}]};
        const order = await json("/api/orders",sub,"POST",input);
        const path = "/api/orders/"+order.id;
        const actions = "/api/admin/orders/"+order.id+"/actions";
        expect(order).toMatchObject({stage:"sample",status:"pending",version:0});
        expect((await json("/api/orders",sub,"POST",input)).id).toBe(order.id);
        expect((await call("/api/orders",sub,"POST",{...input,productName:"other"})).status).toBe(409);
        expect((await call(path,other)).status).toBe(404);
        const form=new FormData();
        form.set("file",new Blob(["%PDF-order-test"],{type:"application/pdf"}),"order.pdf");
        const file=await json(path+"/files",sub,"POST",form);
        expect((await call("/api/admin/orders/"+order.id+"/files/"+file.id,admin,"DELETE")).status).toBe(404);
        expect((await call(path+"/files/"+file.id,other)).status).toBe(404);
        expect(await (await call("/api/admin/orders/"+order.id+"/files/"+file.id,admin)).text()).toBe("%PDF-order-test");
        expect((await json("/api/orders?accountId="+owner.accountId,other)).total).toBe(0);
        expect((await call(actions,owner,"POST",{})).status).toBe(403);
        await json(actions,admin,"POST",{version:0,action:"request_info",message:"color?"});
        await json(path+"/reply",owner,"POST",{version:1,message:"black"});
        const approve={version:2,action:"approve",managerId:admin.userId};
        const results=await Promise.all([admin,root].map(a=>call(actions,a,"POST",approve)));
        expect(results.map(r=>r.status).sort()).toEqual([200,409]);
        expect(await json(actions,root,"POST",{version:3,action:"quote",quoteCny:"99.50"})).toMatchObject({stage:"mass",quoteCny:"99.50"});
        await json(actions,admin,"POST",{action:"schedule",shipDate:"2099-01-01",version:4});
        for(let version=5;version<10;version++) await json(actions,admin,"POST",{action:"advance",version});
        await json(actions,admin,"POST",{action:"complete",version:10});
        const detail=await json(path,owner);
        expect(detail).toMatchObject({progress:100,status:"completed"});
        expect(detail.history).toHaveLength(12);
        const oemPath="/api/oem/products/"+detail.oemProductId;
        expect((await call(oemPath,owner)).status).toBe(404);
        const adminPath="/api/admin/oem/products/"+detail.oemProductId;
        await json(adminPath,admin,"PATCH",{quality:"A",qualityMemo:"private",visible:true,avgLeadDays:30});
        const product=await json(oemPath,sub);
        expect(product.history).toHaveLength(1);
        expect(product).not.toHaveProperty("qualityMemo");
        const photo=new FormData();
        photo.set("file",new Blob([new Uint8Array(await sharp({create:{width:720,height:360,channels:3,background:"red"}}).png().toBuffer())],{type:"image/png"}),"photo.png");
        const image=await json(adminPath+"/photos",admin,"POST",photo);
        try {
            expect((await call(oemPath+"/photos/"+image.id,other)).status).toBe(404);
            expect((await call(oemPath+"/photos/"+image.id,owner)).status).toBe(200);
            const url=oemPath+"/photos/"+image.id+"?size=thumb";
            const response=await call(url,owner);
            expect(response.status).toBe(200);
            expect(await sharp(Buffer.from(await response.arrayBuffer())).metadata()).toMatchObject({width:360,height:180,format:"webp"});
            const cached=(user:Actor)=>fetch(base+url,{headers:{authorization:"Bearer "+user.accessToken,"If-None-Match":response.headers.get("etag")!}});
            expect((await cached(owner)).status).toBe(304);
            expect((await cached(other)).status).toBe(404);
        } finally {
            await json(adminPath+"/photos/"+image.id,admin,"DELETE");
        }
        expect((await call(oemPath,other)).status).toBe(404);
        const reorder={...input,requestKey:randomUUID(),process:"reorder",oemProductId:product.id};
        expect((await call("/api/orders",other,"POST",reorder)).status).toBe(404);
        expect(detail).not.toHaveProperty("requestHash");
        expect((await call(actions,admin,"POST",{version:11,action:"advance"})).status).toBe(409);
        const logistics=await json("/api/orders",owner,"POST",{kind:"logistics",requestKey:randomUUID(),
            productName:"shirts",supplier:"online",shipping:"air",destination:"Seoul"});
        const logisticsPath="/api/admin/orders/"+logistics.id+"/actions";
        expect(await json(logisticsPath,admin,"POST",{...approve,version:0})).toMatchObject({stage:"inbound"});
        expect(await json(logisticsPath,admin,"POST",{version:1,action:"advance"})).toMatchObject({stage:"check"});
        expect((await json("/api/admin/orders?accountId="+owner.accountId,root)).total).toBe(2);
        const second=await json("/api/orders",owner,"POST",reorder);
        const actionPath="/api/admin/orders/"+second.id+"/actions";
        expect(await json(actionPath,admin,"POST",{version:0,action:"reject",message:"sample cancelled"})).toMatchObject({status:"rejected"});
        expect((await call(actionPath,admin,"POST",{...approve,version:1})).status).toBe(409);
        expect((await json("/api/deposit",owner)).summary.balance).toBe("0");
    },60000);
    it("logs employees in by email without a company code and preserves SUB permissions", async () => {
        const password = "EmailMember!2026";
        const passwordHash = await hashPassword(password);
        await db().insert(localCredentials).values([
            {memberId:sub.memberId,accountId:sub.accountId,loginId:"legacy-sub-id",passwordHash},
            {memberId:owner.memberId,accountId:owner.accountId,loginId:owner.email,passwordHash},
        ]);
        const response=await call("/api/auth/main/login",undefined,"POST",{email:` ${sub.email.toUpperCase()} `,password});
        expect(response.status).toBe(200);
        expect(response.headers.get("set-cookie")).toContain("ben_access_token=");
        const login=await response.json();
        expect(login.account).toMatchObject({id:owner.accountId,memberType:"SUB",role:"MEMBER"});
        const signedIn={...sub,accessToken:login.accessToken};
        const me=await json("/api/auth/me",signedIn);
        expect(me).toMatchObject({accountId:owner.accountId,memberType:"SUB",accountRole:"SUB",role:"MEMBER"});
        expect((await call("/api/admin/staff",signedIn)).status).toBe(403);
        expect((await call("/api/accounts/sub-users",signedIn)).status).toBe(403);
        expect((await call("/api/deposit",signedIn)).status).toBe(200);
        await call("/api/auth/logout",signedIn,"POST",{});
        expect((await call("/api/auth/main/login",undefined,"POST",{email:sub.email,password:"wrong"})).status).toBe(401);
        const main=await json("/api/auth/main/login",owner,"POST",{email:owner.email,password});
        expect(main.account.memberType).toBe("MAIN");
        await call("/api/auth/logout",{...owner,accessToken:main.accessToken},"POST",{});
        await db().update(accountMembers).set({status:"DISABLED"}).where(eq(accountMembers.id,sub.memberId));
        expect((await call("/api/auth/main/login",undefined,"POST",{email:sub.email,password})).status).toBe(403);
        await db().update(accountMembers).set({status:"ACTIVE",authMethod:"SSO_ONLY"}).where(eq(accountMembers.id,sub.memberId));
        expect((await call("/api/auth/main/login",undefined,"POST",{email:sub.email,password})).status).toBe(403);
    },30000);
    it("does not choose an arbitrary company when the same email/password matches multiple memberships", async () => {
        const password="EmailMember!2026";
        const passwordHash=await hashPassword(password);
        const [second]=await db().insert(accountMembers).values({userId:sub.userId,accountId:other.accountId,type:"SUB",role:"MEMBER"}).returning();
        memberIds.push(second.id);
        await db().insert(localCredentials).values([
            {memberId:sub.memberId,accountId:sub.accountId,loginId:"employee-a",passwordHash},
            {memberId:second.id,accountId:other.accountId,loginId:"employee-b",passwordHash},
        ]);
        const response=await call("/api/auth/main/login",undefined,"POST",{email:sub.email,password});
        expect(response.status).toBe(409);
        expect((await response.json()).error.code).toBe("MULTIPLE_MEMBERSHIPS");
        await db().update(accounts).set({active:false}).where(eq(accounts.id,other.accountId));
        const login=await json("/api/auth/main/login",sub,"POST",{email:sub.email,password});
        expect(login.account).toMatchObject({id:sub.accountId,memberType:"SUB"});
        await call("/api/auth/logout",{...sub,accessToken:login.accessToken},"POST",{});
    },30000);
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
        const exportQuery="?page=2&pageSize=1&accountId="+owner.accountId
        const txExport="/api/admin/deposit/transactions/export"+exportQuery
        expect((await call(txExport,sub)).status).toBe(403)
        expect((await excel(await call(txExport,admin))).rowCount).toBe(3)
        expect((await excel(await call("/api/admin/deposit/requests/export"+exportQuery+"&status=REJECTED",admin))).rowCount).toBe(2)
        expect((await excel(await call("/api/deposit/transactions/export",sub))).rowCount).toBe(3)
        const debit = await call(path, root, "POST", { ...input, amount: "-200.00", requestKey: randomUUID() });
        const debitRequest = await debit.json();
        expect(debitRequest.status).toBe("PENDING");
        await json(approve, root, "POST", { ids: [debitRequest.id] });
        const alerts=await json("/api/deposit/alerts",owner);
        expect(alerts.items).toMatchObject([
            {type:"confirmed",direction:"DEBIT",amount:"200.00"},
            {type:"confirmed",direction:"DEBIT",amount:"100.10"},
            {type:"confirmed",direction:"CREDIT",amount:"100.10"},
        ]);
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
    it("recovers a legacy company number only for its owner and retains the full digits", async () => {
        const number = "1234567891";
        const businessNo = "123-45-67891";
        const hash = businessNumberHash(number);
        await db().update(accounts).set({ businessNumberHash: hash, businessNumberLast4: "7891" })
            .where(eq(accounts.id, owner.accountId));
        const patch = (actor: Actor, value: string) => call("/api/my-info/company", actor, "PATCH", { businessNo: value });
        expect((await json("/api/my-info", owner)).company.businessNo).toBe("***-**-*7891");
        expect((await patch(sub, number)).status).toBe(403);
        expect((await patch(owner, "1234567890")).status).toBe(400);
        expect((await patch(owner, "0000000015")).status).toBe(409);
        expect((await patch(owner, businessNo)).status).toBe(200);
        expect((await patch(owner, number)).status).toBe(200);
        expect((await patch(owner, "0000000015")).status).toBe(409);
        expect((await patch(other, number)).status).toBe(409);
        const [saved] = await db().select().from(accounts).where(eq(accounts.id, owner.accountId));
        expect(saved).toMatchObject({ businessNumber: number, businessNumberHash: hash, businessNumberLast4: "7891" });
        expect((await json("/api/my-info", owner)).company.businessNo).toBe(businessNo);
        expect((await json("/api/my-info", sub)).company.businessNo).toBe("***-**-*7891");
        const detail = await json("/api/admin/customers/" + owner.accountId, admin);
        expect(detail.company).toMatchObject({ businessNo, businessNumberLast4: "7891" });
        expect(JSON.stringify(detail)).not.toContain(hash);
    }, 30000);
    it("blocks disabled SSO accounts before onboarding",async()=>{
        const { completeOAuth }=await import("@/lib/auth/service");
        const subject=randomUUID();
        await db().insert(oauthIdentities).values({provider:"KAKAO",providerSubject:subject,userId:owner.userId});
        await db().update(accountMembers).set({authMethod:"BOTH",ssoProvider:"KAKAO"}).where(eq(accountMembers.userId,owner.userId));
        await db().update(accounts).set({active:false}).where(eq(accounts.id,owner.accountId));
        for(const action of ["LOGIN","MAIN_LOGIN"] as const)
            await expect(completeOAuth({subject,provider:"kakao",email:null,emailVerified:false,name:"test",phone:null,profileImageUrl:null},{action,provider:"kakao"})).rejects.toMatchObject({code:"ACCOUNT_DISABLED"});
    });
    it("filters historical ORDER and OEM activities before counting and paging", async () => {
        const resourceId = randomUUID();
        await db().insert(activities).values([
            { actorUserId: admin.userId, area: "ORDER", action: "schedule", resourceId },
            { actorUserId: admin.userId, area: "ORDER", action: "restore", resourceId, reason: "retry" },
            { actorUserId: admin.userId, area: "OEM", action: "CREATE", resourceId },
        ]);
        const path = `/api/admin/activities?resourceId=${resourceId}&pageSize=1&area=`;
        const pages = await Promise.all([1, 2].map(page => json(path + "ORDER&page=" + page, admin)));
        expect(await json(path+"ORDER&cursor="+encodeURIComponent(pages[0].nextCursor),admin)).toMatchObject({items:pages[1].items,nextCursor:null,total:2});
        expect(pages.map(p => p.total)).toEqual([2, 2]);
        expect(pages.map(p => p.items[0].action).sort()).toEqual(["restore", "schedule"]);
        expect(await json(path + "OEM", admin)).toMatchObject({ total: 1, items: [{ area: "OEM", action: "CREATE" }] });
        expect((await call(path + "INVALID", admin)).status).toBe(400);
    });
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
        const sheet=await excel(csv)
        expect(sheet.getCell("C1").text).toContain("CNY")
        expect(sheet.getCell("C2").value).toBe(100.1)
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
