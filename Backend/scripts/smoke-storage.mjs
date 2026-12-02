// Explicit opt-in: creates disposable users/products and deletes them in finally.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import Redis from 'ioredis';
import { SignJWT } from 'jose';
import { S3Client, DeleteObjectCommand } from '@aws-sdk/client-s3';
if (process.env.BEN_STORAGE_SMOKE !== '1') throw Error('Set BEN_STORAGE_SMOKE=1 explicitly');
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const redis = new Redis(process.env.REDIS_URL);
const s3 = new S3Client({ region: process.env.AWS_REGION });
const base = process.env.SMOKE_BASE_URL ?? 'http://backend:3000';
const people = [], objects = [];
let productId;
async function actor(systemRole) {
  const userId = randomUUID(), accountId = randomUUID(), memberId = randomUUID(), sid = randomUUID();
  await sql.begin(async tx => {
    await tx`insert into users(id,name,system_role) values(${userId},'storage-smoke',${systemRole})`;
    await tx`insert into accounts(id,code,name,owner_user_id) values(${accountId},${'smoke-'+accountId},'storage-smoke',${userId})`;
    await tx`insert into account_members(id,account_id,user_id,type,role) values(${memberId},${accountId},${userId},'MAIN','OWNER')`;
  });
  const p = { userId, accountId, memberId, sid }; people.push(p);
  await redis.set('auth:session:'+sid, '{}', 'EX', 300);
  p.token = await new SignJWT({ aid: accountId, mid: memberId, mtp: 'MAIN', role: 'OWNER', sid, typ: 'access' })
    .setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setIssuedAt().setExpirationTime('5m')
    .sign(new TextEncoder().encode(process.env.JWT_ACCESS_SECRET));
  return p;
}
async function request(path, actor, options={}) {
  return fetch(base+path, { ...options, headers: { ...(actor ? { authorization: 'Bearer '+actor.token } : {}), ...options.headers }, signal: AbortSignal.timeout(30000) });
}
function form(bytes, name, type) { const f = new FormData(); f.set('file', new File([bytes], name, { type })); return f; }
try {
  const admin=await actor('SUPER_ADMIN'), customer=await actor('USER'), stranger=await actor('USER');
  productId=randomUUID();
  await sql`insert into purchase_products(id,market,shop_number,product_number,unit_price,created_by) values(${productId},'smoke','smoke',${productId},1,${admin.userId})`;
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
  const url='/api/admin/purchase/products/'+productId+'/images';
  assert.equal((await request(url,customer,{method:'POST',body:form(png,'test.png','image/png')})).status,403);
  const uploaded=await request(url,admin,{method:'POST',body:form(png,'test.png','image/png')});
  assert.equal(uploaded.status,201,await uploaded.clone().text());
  const image=await uploaded.json();
  const [row]=await sql`select object_key,content_base64 from purchase_product_images where id=${image.id}`;
  objects.push(row.object_key);
  assert.match(row.object_key,/^s3:ben\/purchase\/\d{4}\/(0[1-9]|1[0-2])\//); assert.equal(row.content_base64,null);
  assert.equal((await request(image.url,null)).status,401);
  if (process.env.CLOUDFRONT_ENABLED === 'true') {
    const redirect = await request(image.url,customer,{redirect:'manual'});
    assert.equal(redirect.status,302);
    assert.match(redirect.headers.get('cache-control'),/no-store/);
    const signed = new URL(redirect.headers.get('location'));
    assert.equal(signed.hostname,'d3gfn2gr5w7h89.cloudfront.net');
    assert.equal((await fetch(signed.origin+signed.pathname)).status,403);
    const invalid = new URL(signed); invalid.searchParams.set('Signature','invalid');
    assert.equal((await fetch(invalid)).status,403);
    console.log('CloudFront redirect, unsigned and invalid signature rejection PASS');
  }
  const downloaded=await request(image.url,customer); assert.equal(downloaded.status,200);
  assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()),png);
  assert.equal((await request(url+'/'+image.id,admin,{method:'DELETE'})).status,200);
  assert.equal((await request(image.url,customer)).status,404);
  console.log('S3 image API: upload/read/delete and authorization PASS');

  const pdf=Buffer.from('%PDF-1.4\n% BEN disposable smoke test\n%%EOF');
  const up=await request('/api/admin/accounts/'+customer.accountId+'/deposit/invoices',admin,{method:'POST',body:form(pdf,'test.pdf','application/pdf')});
  assert.equal(up.status,201,await up.clone().text()); const invoice=await up.json();
  const [ir]=await sql`select object_key,content_base64 from deposit_invoices where id=${invoice.id}`;
  objects.push(ir.object_key); assert.match(ir.object_key,/^s3:ben\/invoices\/\d{4}\/(0[1-9]|1[0-2])\//); assert.equal(ir.content_base64,null);
  const path='/api/deposit/invoices/'+invoice.id+'/download';
  assert.equal((await request(path,stranger)).status,404);
  assert.equal((await request(path,null)).status,401);
  const download=await request(path,customer); assert.equal(download.status,200);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()),pdf);
  console.log('S3 invoice API: upload/read and tenant isolation PASS');
} finally {
  // Query remaining references too, including an upload that succeeded before assertion failure.
  if(productId) {
    const rows=await sql`select object_key from purchase_product_images where product_id=${productId}`;
    objects.push(...rows.map(r=>r.object_key));
  }
  for(const p of people) {
    const rows=await sql`select object_key from deposit_invoices where account_id=${p.accountId}`;
    objects.push(...rows.map(r=>r.object_key));
  }
  for(const ref of new Set(objects.filter(Boolean))) await s3.send(new DeleteObjectCommand({Bucket:process.env.S3_BUCKET,Key:ref.slice(3)}));
  if(productId) await sql`delete from purchase_products where id=${productId}`;
  for(const p of people) await sql`delete from deposit_invoices where account_id=${p.accountId}`;
  for(const p of people) {
    await redis.del('auth:session:'+p.sid);
    await sql`delete from account_members where id=${p.memberId}`;
    await sql`delete from accounts where id=${p.accountId}`;
    await sql`delete from users where id=${p.userId}`;
  }
  await sql.end(); await redis.quit(); s3.destroy();
  console.log('Disposable database/session/S3 fixtures cleaned');
}
