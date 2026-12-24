import { and, eq, count } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { orderFiles as files, orderManagement as management, workOrders, purchaseOrders } from "@/db/schema";
import type { AuthContext } from "@/lib/auth/types";
import { AppError } from "@/lib/http";
import { audit } from "@/lib/operations/audit";
import { lockOperator, type Tx } from "@/lib/operations/core";
import { parseFile } from "@/lib/operations/files";
import { storeObject, cleanupObject } from "@/lib/storage/objects";
import { missing } from "./service";

const category=z.enum(["SAMPLE","QC","CUSTOMS_INVOICE","CLOSING"]);
export const publication=z.object({category, visible:z.boolean()}).strict();
const label=z.string().trim().min(1).max(500);
const fee=z.string().regex(/^(0|[1-9]\d{0,12})(\.\d{1,2})?$/);
export const managementPatch=z.object({
  expectedRevision:z.number().int().nonnegative(),
  checklist:z.array(z.object({label,checked:z.boolean()}).strict()).max(100).optional(),
  memo:z.string().trim().max(5000).optional(),
  amounts:z.object({sampleFee:fee,deposit:fee,balance:fee}).strict().optional(),
  dueDate:z.iso.date().nullable().optional(),
  issue:z.discriminatedUnion("action",[
    z.object({action:z.literal("open"),text:label}).strict(),
    z.object({action:z.literal("resolve"),id:z.uuid(),resolution:label}).strict()
  ]).optional()
}).strict().refine(x=>Object.keys(x).length>1);
type Patch=z.infer<typeof managementPatch>;
type Info=Pick<Patch,"memo"|"amounts"|"checklist"> & {issues:{id:string,text:string,openedAt:string,openedBy:string,resolvedAt?:string,resolvedBy?:string,resolution?:string}[]};
async function lock(tx:Tx,id:string,actor:AuthContext){
  await lockOperator(tx,actor);
  const [row]=await tx.select().from(workOrders).where(eq(workOrders.id,id)).for("update");
  if(!row) throw missing();
  return row;
}
export async function readManagement(id:string,db:Tx|ReturnType<typeof getDb>=getDb()){
  const [row]=await db.select().from(management).where(eq(management.orderId,id));
  const data:Info={checklist:[],memo:"",issues:[],...row?.data as Info|undefined};
  return {revision:row?.revision??0,...data};
}
export function manage(id:string,actor:AuthContext,input:Patch){
  return getDb().transaction(async tx=>{
    const row=await lock(tx,id,actor);
    const {revision,...prior}=await readManagement(id,tx);
    const {expectedRevision,issue,dueDate,...changes}=input;
    if(expectedRevision!==revision) throw new AppError(409,"REVISION_CONFLICT","새로고침 후 다시 시도하세요.");
    if(dueDate!==undefined){
      if(!row.purchaseId) throw new AppError(400,"NOT_PURCHASE","사입 납기만 변경 가능합니다.");
      await tx.update(purchaseOrders).set({dueDate}).where(eq(purchaseOrders.id,row.purchaseId));
    }
    const data={...prior,...changes};
    const now=new Date().toISOString();
    if(issue?.action==="open") data.issues.push({id:crypto.randomUUID(),text:issue.text,openedAt:now,openedBy:actor.userId});
    if(issue?.action==="resolve"){
      const target=data.issues.find(i=>i.id===issue.id);
      if(!target||target.resolvedAt) throw new AppError(409,"INVALID_ISSUE","미해결 이슈를 확인하세요.");
      Object.assign(target,{resolution:issue.resolution,resolvedAt:now,resolvedBy:actor.userId});
    }
    const values={data,revision:revision+1};
    await tx.insert(management).values({orderId:id,...values}).onConflictDoUpdate({target:management.orderId,set:values});
    await audit(tx,actor.userId,"ORDER","management",id,undefined,{fields:Object.keys(input),revision:values.revision},row.accountId);
    return {revision:values.revision,...data,...(dueDate!==undefined?{dueDate}:{})};
  });
}
const group=(id:string,kind:string)=>and(eq(files.orderId,id),eq(files.uploadedBy,"ADMIN"),eq(files.category,kind),eq(files.current,true));
export async function attach(req:Request,id:string,actor:AuthContext){
  const {bytes,type,name,form}=await parseFile(req);
  const kind=category.parse(form.get("category"));
  const replacesId=z.uuid().nullable().parse(form.get("replacesId"));
  const objectKey=await storeObject("orders",bytes,type);
  try{
    return await getDb().transaction(async tx=>{
      const row=await lock(tx,id,actor);
      if(row.status!=="active") throw new AppError(409,"ORDER_LOCKED","진행 중에만 업로드 가능합니다.");
      let revision=1;
      if(replacesId){
        const [old]=await tx.update(files).set({current:false,visible:false}).where(and(group(id,kind),eq(files.id,replacesId))).returning();
        if(!old) throw new AppError(409,"INVALID_REPLACEMENT","교체할 최신 파일을 확인하세요.");
        revision=old.revision+1;
      }
      const [total]=await tx.select({n:count()}).from(files).where(group(id,kind));
      if(total.n>=100) throw new AppError(409,"FILE_LIMIT","종류별 최신 자료는 최대 100개입니다.");
      const [file]=await tx.insert(files).values({orderId:id,uploadedBy:"ADMIN",category:kind,name,type,objectKey,replacesId,revision})
        .returning({id:files.id,name:files.name,type:files.type,category:files.category,visible:files.visible,revision:files.revision});
      await audit(tx,actor.userId,"ORDER","upload",id,undefined,{fileId:file.id,kind,replacesId},row.accountId);
      return file;
    });
  }catch(e){await cleanupObject(objectKey);throw e;}
}
export function publish(id:string,actor:AuthContext,input:z.infer<typeof publication>){
  return getDb().transaction(async tx=>{
    const row=await lock(tx,id,actor);
    const updated=await tx.update(files).set({visible:input.visible}).where(group(id,input.category)).returning({id:files.id});
    if(!updated.length) throw new AppError(404,"FILE_NOT_FOUND","해당 자료가 없습니다.");
    await audit(tx,actor.userId,"ORDER","publication",id,undefined,input,row.accountId);
    return {...input,count:updated.length};
  });
}

export async function deleteAdminFile(id: string, fileId: string, actor: AuthContext) {
  const removed = await getDb().transaction(async (tx) => {
    const order = await lock(tx, id, actor);
    const [file] = await tx.delete(files).where(and(
      eq(files.orderId, id),
      eq(files.id, fileId),
      eq(files.uploadedBy, "ADMIN"),
      eq(files.current, true),
    )).returning();
    if (!file) throw new AppError(404, "FILE_NOT_FOUND", "삭제할 관리자 파일을 찾을 수 없습니다.");
    await audit(tx, actor.userId, "ORDER", "관리자 첨부파일 삭제", id, undefined, {
      fileId, category: file.category, revision: file.revision, visible: file.visible,
    }, order.accountId);
    return file;
  });
  await cleanupObject(removed.objectKey);
  return { id: fileId, category: removed.category, deleted: true };
}
