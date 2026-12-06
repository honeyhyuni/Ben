// Run from Backend: node scripts/generate-operations-spec.mjs
// Request schemas are generated from the validators used by the handlers.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const cache=path.resolve('node_modules/.cache/ben-operations-contract.cjs');
fs.mkdirSync(path.dirname(cache),{recursive:true});
await build({stdin:{contents:`
import { z } from 'zod';
import { getTableColumns } from 'drizzle-orm';
import * as db from '@/db/schema';
import * as f from '@/lib/operations/factories';
import * as n from '@/lib/operations/notices';
import * as s from '@/lib/operations/staff';
import * as fi from '@/lib/operations/finance';
import * as d from '@/lib/operations/deposit-approval';
import * as o from '@/lib/operations/overview';
import * as r from '@/lib/operations/recovery';
import { paging, reason } from '@/lib/operations/core';
const schemas={FactoryInput:f.factoryInput,FactoryQuery:f.factoryQuery,IssueInput:f.issueInput,NoticeInput:n.noticeInput,StaffInput:s.staffInput,StaffUpdate:s.staffUpdate,CapitalInput:fi.financeInput.extend({data:fi.capitalData}),SalesInput:fi.financeInput.extend({data:fi.salesData}),FinanceQuery:fi.financeQuery,ReviewInput:d.reviewInput,RejectInput:d.reviewInput.extend({reason}),RequestQuery:d.requestQuery,ActivityQuery:o.activityQuery,DepositQuery:o.depositQuery,RecoveryInput:r.recoveryInput,ResetInput:r.resetInput,Paging:paging,TransitionInput:z.object({expectedRevision:z.number().int().positive(),reason}).strict()};
export const inputs=Object.fromEntries(Object.entries(schemas).map(([k,v])=>{const out=z.toJSONSchema(v,{io:'input'});delete out.$schema;return [k,out]}));
const tables={Factory:db.factories,FactoryInternal:db.factoryPrivateProfiles,FactoryNote:db.factoryNotes,FactoryIssue:db.factoryIssues,FactoryConnection:db.accountFactories,Notice:db.notices,NoticeFile:db.noticeFiles,FactoryFile:db.factoryFiles,FinanceDocument:db.financeDocuments,Activity:db.activities,DepositRequest:db.depositRequests,OperatorNotification:db.operatorNotifications};
export const outputs=Object.fromEntries(Object.entries(tables).map(([name,table])=>{
 const properties=Object.fromEntries(Object.entries(getTableColumns(table)).filter(([key])=>key!=='objectKey').map(([key,c])=>{
 let field=c.dataType==='number'?{type:'number'}:c.dataType==='boolean'?{type:'boolean'}:c.dataType==='json'?{type:'object',additionalProperties:true}:{type:'string'};
 if(c.columnType==='PgUUID')field.format='uuid';if(c.dataType==='date')field.format='date-time';
 if(!c.notNull)field={anyOf:[field,{type:'null'}]};return [key,field];
 }));return [name,{type:'object',properties,required:Object.keys(properties)}];
}));`,resolveDir:process.cwd(),loader:'ts'},bundle:true,packages:'external',platform:'node',format:'cjs',outfile:cache,tsconfig:'tsconfig.json',logLevel:'silent'});
const {inputs,outputs}=require(cache);
const str={type:'string'},bool={type:'boolean'},uuid={type:'string',format:'uuid'},integer={type:'integer'};
const object=(properties,required=Object.keys(properties))=>({type:'object',properties,required});
const ref=name=>({$ref:`#/components/schemas/${name}`});
const arr=items=>({type:'array',items});
const list=item=>object({items:arr(item),total:integer,page:integer,pageSize:integer});
const generic={type:'object',additionalProperties:true};
outputs.Staff=object({id:uuid,name:str,email:{anyOf:[str,{type:'null'}]},systemRole:{enum:['BEN_ADMIN','SUPER_ADMIN']},status:str},['id','name','systemRole','status']);
outputs.DepositRequest.properties.status={enum:['PENDING','APPROVED','REJECTED']};
outputs.FinanceDocument.properties.status={enum:['DRAFT','CONFIRMED']};
outputs.FinanceDocument.properties.totals=generic;outputs.FinanceDocument.required.push('totals');
outputs.Error=object({error:object({code:str,message:str,details:generic},['code','message'])});
const paths={};
function add(route,method,summary,{body,query,response=generic,access='ADMIN/SUPER_ADMIN',binary=false}={}){
 const parameters=[...route.matchAll(/\{([^}]+)\}/g)].map(([,name])=>({name,in:'path',required:true,schema:name==='month'?{type:'string',pattern:'^20[0-9]{2}-(0[1-9]|1[0-2])$'}:uuid}));
 if(query){const q=inputs[query];for(const [name,schema] of Object.entries(q.properties))parameters.push({name,in:'query',required:false,schema});}
 const result={summary,description:`권한: ${access}. 상세 정책과 예시는 operations-api.md 참조.`,operationId:method+'_'+route.replace(/[^a-zA-Z0-9]/g,'_'),tags:[route.includes('/admin/')?'Operations':'Customer'],security:access==='SMS proof'?[]:[{bearerAuth:[]},{accessCookie:[]}],parameters,responses:{'200':{description:'성공',content:{[binary?'application/octet-stream':'application/json']:{schema:binary?{type:'string',format:'binary'}:response}}}}};
 for(const code of ['400','401','403','404','409','413','429','500','503'])result.responses[code]={description:({'400':'입력 오류','401':'미인증','403':'권한 부족','404':'없거나 접근 불가','409':'중복·상태·버전 충돌','413':'파일 크기 초과','429':'요청 제한','500':'서버 오류','503':'저장소 장애'})[code],content:{'application/json':{schema:ref('Error')}}};
 if(body)result.requestBody={required:true,content:{[body==='Upload'?'multipart/form-data':'application/json']:{schema:typeof body==='string'?ref(body):body}}};
 (paths[route]??={})[method]=result;
}
const F='/api/admin/factories',N='/api/admin/notices',S='/api/admin/staff',D='/api/admin/deposit';
add(F,'get','공장 목록',{query:'FactoryQuery',response:list(ref('Factory'))});add(F,'post','공장 등록',{body:'FactoryInput',response:ref('Factory')});
add(F+'/{factoryId}','get','공장 내부 상세',{response:object({factory:ref('Factory'),internal:{anyOf:[ref('FactoryInternal'),{type:'null'}]},tags:arr(str),accounts:arr(generic),notes:arr(ref('FactoryNote'))})});
add(F+'/{factoryId}','put','공장 전체 수정',{body:'FactoryInput',response:ref('Factory')});
add(F+'/{factoryId}/accounts/{accountId}','put','고객사 거래 연결·해제',{body:object({status:{enum:['ACTIVE','ARCHIVED']}}),response:ref('FactoryConnection')});
add(F+'/{factoryId}/notes','post','공장 내부 메모',{body:object({content:{type:'string',minLength:1,maxLength:5000}}),response:ref('FactoryNote')});
add(F+'/{factoryId}/issues','get','공장 이슈 목록',{query:'Paging',response:list(ref('FactoryIssue'))});add(F+'/{factoryId}/issues','post','공장 이슈 등록',{body:'IssueInput',response:ref('FactoryIssue')});add(F+'/{factoryId}/issues/{issueId}','patch','이슈 해결 여부',{body:object({resolved:bool}),response:ref('FactoryIssue')});
const noticeSummary=object(Object.fromEntries(['id','title','status','audience','pinned','popup','startsAt','endsAt','createdAt'].map(k=>[k,outputs.Notice.properties[k]]).concat([['views',integer]])));
for(const admin of [true,false]){const base=admin?N:'/api/notices',access=admin?'ADMIN/SUPER_ADMIN':'MAIN/SUB: 대상 고객사·공개 기간 확인';add(base,'get','공지 목록',{query:'Paging',response:list(noticeSummary),access});add(base+'/{noticeId}','get','공지 상세',{response:ref('Notice'),access});if(!admin)add(base+'/{noticeId}/read','post','공지 읽음 기록',{response:object({read:bool}),access});}
add(N,'post','공지 등록·초안',{body:'NoticeInput',response:ref('Notice')});add(N+'/{noticeId}','put','공지 전체 수정',{body:'NoticeInput',response:ref('Notice')});add(N+'/{noticeId}','delete','공지 보관 처리',{response:object({id:uuid,status:{const:'ARCHIVED'}})});
outputs.Upload=object({file:{type:'string',format:'binary',description:'PDF/PNG/JPEG/WebP, 최대 10MiB, 실제 MIME 검사'},visibility:{enum:['INTERNAL','CUSTOMERS'],default:'INTERNAL',description:'공장 파일에 적용'}},['file']);
for(const [kind,id,fileType] of [['factories','factoryId','FactoryFile'],['notices','noticeId','NoticeFile']]){
 const base=`/api/admin/${kind}/{${id}}/files`;
 add(base,'get','첨부 목록',{response:object({items:arr(ref(fileType))})});add(base,'post','첨부 업로드',{body:'Upload',response:ref(fileType)});
 add(base+'/{fileId}','delete','첨부 삭제',{response:object({deleted:bool})});add(base+'/{fileId}/download','get','운영자 파일 다운로드',{binary:true});
 const customer=`/api/${kind}/{${id}}/files`;
 if(kind==='notices')add(customer,'get','공개 공지 첨부 목록',{response:object({items:arr(ref(fileType))}),access:'MAIN/SUB: 대상 공지'});
 add(customer+'/{fileId}/download','get','권한 확인 후 첨부 다운로드',{binary:true,access:'MAIN/SUB: 거래 공장 공개 파일 또는 대상 공지'});
}
add(S,'get','운영자 목록',{query:'Paging',response:list(ref('Staff')),access:'SUPER_ADMIN'});add(S,'post','운영자 직접 생성 (메일 발송 없음)',{body:'StaffInput',response:ref('Staff'),access:'SUPER_ADMIN'});add(S+'/{userId}','patch','운영자 권한·상태·프로필 변경',{body:'StaffUpdate',response:ref('Staff'),access:'SUPER_ADMIN'});
for(const kind of ['capital','sales']){const base='/api/admin/finance/'+kind,access='SUPER_ADMIN';add(base,'get','월 자료 목록',{query:'FinanceQuery',response:list(ref('FinanceDocument')),access});add(base+'/{month}','get','월 자료 상세',{response:ref('FinanceDocument'),access});add(base+'/{month}','put','월 자료 저장 (신규 revision=0)',{body:kind==='capital'?'CapitalInput':'SalesInput',response:ref('FinanceDocument'),access});for(const action of ['confirm','reopen'])add(base+'/{month}/'+action,'post',action==='confirm'?'월 자료 확정':'사유 기록 후 재개방',{body:'TransitionInput',response:ref('FinanceDocument'),access});add(base+'/{month}/export','get','월 자료 CNY CSV',{binary:true,access});paths[base+'/{month}/export'].get.responses['200'].content={'text/csv':{schema:str}};}
add('/api/admin/activities','get','활동 이력',{query:'ActivityQuery',response:list(ref('Activity'))});
add(D+'/transactions','get','전체 고객사 승인 거래',{query:'DepositQuery',response:list(generic)});add(D+'/summary','get','승인 잔액·월 합계·대기 집계');
add(D+'/requests','get','승인 요청 이력·대기 목록',{query:'RequestQuery',response:list({...outputs.DepositRequest,properties:{...outputs.DepositRequest.properties,currentBalance:str,projectedBalance:str,customerName:str,createdByName:str}})});
for(const action of ['approve','reject'])add(D+'/requests/'+action,'post',action==='approve'?'선택한 요청 원자적 승인':'사유 포함 반려',{body:action==='approve'?'ReviewInput':'RejectInput',response:object({items:arr(ref('DepositRequest'))}),access:'SUPER_ADMIN, 최대 100 IDs; 한 건도 배열로 전달'});
add('/api/admin/notifications','get','본인 승인 요청·결과 알림',{query:'Paging',response:list(ref('OperatorNotification'))});add('/api/admin/notifications/{id}/read','post','본인 운영 알림 읽음',{response:ref('OperatorNotification')});
for(const admin of [true,false]){const base=admin?'/api/admin':'/api',access=admin?'ADMIN/SUPER_ADMIN':'MAIN/SUB';add(base+'/dashboard','get','실제 데이터 대시보드',{access});add(base+'/search','get','권한 범위 통합 검색',{access});paths[base+'/search'].get.parameters.push({name:'q',in:'query',required:true,schema:{type:'string',minLength:1,maxLength:100}});}
add('/api/notifications','get','고객 공지·예치금 알림',{query:'Paging',access:'MAIN/SUB'});add('/api/notifications/{id}/read','post','고객 알림 읽음',{body:object({source:{enum:['NOTICE','DEPOSIT']}}),response:object({read:bool}),access:'MAIN/SUB'});
add('/api/auth/recovery/account','post','SMS 증명으로 계정 찾기',{body:'RecoveryInput',response:object({items:arr(object({memberId:uuid,email:{anyOf:[str,{type:'null'}]},loginId:{anyOf:[str,{type:'null'}]},accountCode:str,memberType:{enum:['MAIN','SUB']},authMethod:{enum:['LOCAL_ONLY','SSO_ONLY','BOTH']}}))}),access:'SMS proof'});add('/api/auth/recovery/password','post','SMS 증명으로 자체 비밀번호 재설정',{body:'ResetInput',access:'SMS proof'});
const spec={openapi:'3.1.0',info:{title:'BEN Operations API',version:'2026-12-06',description:'공장·공지·운영자·재무·예치금 승인·알림·복구. 제작관리/사입 신규 기능 제외.'},servers:[{url:'http://localhost:3000'}],paths,components:{securitySchemes:{bearerAuth:{type:'http',scheme:'bearer',bearerFormat:'JWT'},accessCookie:{type:'apiKey',in:'cookie',name:'ben_access_token'}},schemas:{...inputs,...outputs}}};
fs.writeFileSync('docs/operations-openapi.json',JSON.stringify(spec,null,2)+'\n');
let main=fs.readFileSync('docs/openapi.yaml','utf8').replace(/  # BEGIN OPERATIONS[\s\S]*?  # END OPERATIONS\r?\n/,'');
const references=Object.keys(paths).map(p=>`  ${p}:\n    $ref: './operations-openapi.json#/paths/${p.replaceAll('~','~0').replaceAll('/','~1')}'`).join('\n');
main=main.replace('paths:\n','paths:\n  # BEGIN OPERATIONS\n'+references+'\n  # END OPERATIONS\n').replace('paths:\r\n','paths:\r\n  # BEGIN OPERATIONS\n'+references+'\n  # END OPERATIONS\n');
main=main.replaceAll('enum: [MAIN_SIGNUP, SUB_SIGNUP, SSO_SIGNUP]','enum: [MAIN_SIGNUP, SUB_SIGNUP, SSO_SIGNUP, ACCOUNT_RECOVERY, PASSWORD_RESET]');
fs.writeFileSync('docs/openapi.yaml',main);
const deposit=JSON.parse(fs.readFileSync('docs/deposit-openapi.json','utf8'));deposit.info.version='2026-12-06';
for(const [p,v] of Object.entries(deposit.paths)){if(v.post&&(p.endsWith('/transactions')||p.endsWith('/reverse'))){delete v.post.responses['201'];v.post.responses['202']={description:'승인 대기 요청 저장. 잔액 미반영. 최고관리자 본인 등록·취소도 동일.',content:{'application/json':{schema:{$ref:'./operations-openapi.json#/components/schemas/DepositRequest'}}}};}}
fs.writeFileSync('docs/deposit-openapi.json',JSON.stringify(deposit,null,2)+'\n');
console.log(`${Object.keys(paths).length} paths, ${Object.values(paths).reduce((n,p)=>n+Object.keys(p).length,0)} operations documented.`);
