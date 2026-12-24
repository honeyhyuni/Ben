import { z } from 'zod'
import type { OptionGroup, SourcingColor } from '../customer/sourcing/data'
import { kstDate } from '@/lib/format'
import { reasonText as reason } from '@/lib/validators'
import { AMOUNT_RE } from './deposit/data'
import { BANKS, CAPITAL_ITEMS, KRW_HOLDINGS, SALES_PARTS, type SalesPart } from './finance/data'

// 관리자 화면의 입력 규칙은 모두 여기에 둔다. 화면은 zodResolver로 연결하고, 버튼은 막아 두지 않고 누르면 칸 아래에 이유를 보여 준다.
// 에러 메시지는 번역 키 (Field·FieldError가 화면 언어로 바꿔 보여준다). 한도는 BE와 맞춘다

const v = (key: string) => `adminPages.validation.${key}`
const required = (max = 500, message = 'validation.required') => z.string().trim().min(1, message).max(max)
const optional = (max = 500) => z.string().trim().max(max)
const picked = (key: string) => z.string().min(1, v(key))
const date = z.iso.date(v('date'))
const optionalDate = z.union([z.literal(''), date])
/** 0보다 큰 금액. 쉼표를 넣어도 된다 */
const amount = z
  .string()
  .overwrite((s) => s.replaceAll(',', '').trim())
  .refine((s) => AMOUNT_RE.test(s) && Number(s) > 0, v('amount'))

export const reasonSchema = z.object({ reason })
export type ReasonForm = z.infer<typeof reasonSchema>

// ── 오더 ──

const shipDateSaved = z.iso.date(v('shipDateSaved'))
/** 다음 단계로 넘기려면 오더에 저장돼 있어야 하는 값 (현재 단계별). 여기 없는 단계는 검사 없이 넘어간다 */
export const STAGE_RULES: Record<string, z.ZodType | undefined> = {
  sample: z.object({ shipDate: shipDateSaved }),
  mass: z.object({ quoteCny: z.string(v('quoteSaved')), shipDate: shipDateSaved }),
}

/** 신규 오더 확인: 승인은 메인 담당, 추가 정보 요청·반려는 메시지가 필수 */
export const confirmSchema = z
  .object({ action: z.enum(['approve', 'request_info', 'reject']), managerId: z.string(), assistantId: z.string(), factoryId: z.string(), message: optional() })
  .refine((f) => f.action !== 'approve' || f.managerId, { path: ['managerId'], message: v('manager') })
  .refine((f) => f.action === 'approve' || f.message, { path: ['message'], message: v('message') })
export type ConfirmForm = z.infer<typeof confirmSchema>

export const assignSchema = z.object({ managerId: picked('manager'), assistantId: z.string() })
export const quoteSchema = z.object({ quote: amount })
/** 0도 되는 금액. 비우면 0 */
const fee = z
  .string()
  .overwrite((s) => s.replaceAll(',', '').trim() || '0')
  .regex(/^(0|[1-9]\d{0,12})(\.\d{1,2})?$/, v('fee'))
/** 발주 금액. BE는 세 값을 함께 받는다 */
export const amountsSchema = z.object({ sampleFee: fee, deposit: fee, balance: fee })
/** 출고 예정일: 오늘부터. 비우면 예정일을 지운다 */
export const shipDateSchema = z.object({ shipDate: z.union([z.literal(''), date.refine((d) => d >= kstDate(), 'validation.dueDateFuture')]) })
export const qcSchema = z.object({ message: required(500, v('message')) })

// ── 고객사·예치금 ──

/** 처음 배정할 때(first)는 사유를 묻지 않는다 */
export const managerSchema = (first: boolean) => z.object({ managerUserId: z.string(), reason: first ? optional() : reason })
export type ManagerForm = z.infer<ReturnType<typeof managerSchema>>

export const depositSchema = z.object({
  sign: z.union([z.literal(1), z.literal(-1)]),
  amount,
  description: required(),
  occurredOn: date,
  orderCode: optional(100),
})
export type DepositForm = z.infer<typeof depositSchema>
export const depositEntrySchema = depositSchema.extend({ accountId: picked('customer') })
export type DepositEntryForm = z.infer<typeof depositEntrySchema>
export const reverseSchema = z.object({ description: reason, occurredOn: date })
export type ReverseForm = z.infer<typeof reverseSchema>

// ── 공장 ──

export const issueSchema = z.object({
  accountId: picked('customer'),
  type: z.enum(['DELAY', 'DEFECT', 'ETC']),
  title: required(300),
  orderCode: optional(100),
  date,
})
export type IssueForm = z.infer<typeof issueSchema>
export const noteSchema = z.object({ content: required(5000) })

/** 공장 태그 한도 (BE factoryInput과 같다) */
export const TAG_MAX = 30
export const TAG_LENGTH = 50
export const factorySchema = z.object({
  code: required(50).regex(/^[a-zA-Z0-9_-]+$/, v('code')),
  name: required(160),
  legalName: optional(),
  countryCode: z.string(),
  region: required(),
  address: optional(),
  primaryCategory: required(500, v('category')),
  grade: z.enum(['EXCELLENT', 'GOOD']),
  status: z.enum(['ACTIVE', 'INACTIVE']),
  tags: z.array(z.string().max(TAG_LENGTH)).max(TAG_MAX, v('tags')),
  managerUserId: z.string(),
  items: optional(),
  capacity: optional(),
  moq: optional(),
  lead: optional(),
  sample: optional(),
  payment: optional(),
  contactName: optional(),
  contactTitle: optional(),
  wechat: optional(),
  phone: optional(),
  email: z.string().trim().pipe(z.union([z.literal(''), z.email('validation.email')])),
  memo: optional(5000),
})
export type FactoryForm = z.infer<typeof factorySchema>

// ── 상품 ──

export const oemSchema = z.object({
  accountId: picked('customer'),
  name: required(160),
  category: z.string(),
  factoryId: z.string().nullable(),
  // 단가·MOQ·납기·퀄리티는 꼭 받는다 (비우면 저장·공개 불가). 상한은 BE oemInput과 같다
  unitPrice: amount,
  moq: z.string().refine((s) => Number(s) >= 1 && Number(s) <= 1e7, v('moq')),
  moqUnit: z.enum(['pcs', 'ea']),
  avgLeadDays: z.string().refine((s) => Number(s) >= 1 && Number(s) <= 3650, v('lead')),
  quality: z.enum(['A', 'B', 'C']).nullable().refine(Boolean, v('quality')),
  qualityMemo: optional(2000),
  visible: z.boolean(),
})
export type OemForm = z.infer<typeof oemSchema>

const MAX_COMBOS = 500
export const itemSchema = z
  .object({
    id: z.string().optional(),
    /** 공개할 화주. 비면 모든 화주에 공개 */
    accountIds: z.array(z.string()),
    category: z.string().nullable().refine(Boolean, 'validation.category'),
    code: required(100),
    name: optional(100),
    /** 구매처: 도매시장(시장·가게번호) / 1688·타오바오(상품 링크) */
    source: z.enum(['market', '1688', 'taobao']),
    /** 시장 이름 (BE에 그대로 저장) */
    market: z.string(),
    shop: optional(100),
    url: optional(2000),
    /** 운영자만 보는 가게 메모 */
    shopMemo: optional(2000),
    sizes: z.array(z.string()).min(1, v('sizes')),
    colors: z.array(z.custom<SourcingColor>()).min(1, v('colors')),
    /** 사이즈·컬러 외 옵션 (예: 재질 = 면, 린넨) */
    groups: z.array(z.custom<OptionGroup>()),
    unit: z.string(),
    boxQuantity: z.string(),
    price: z.string().refine((s) => Number(s) > 0, v('amount')),
    moq: z.string(),
    lead: optional(100),
    memo: optional(2000),
    /** 저장된 사진 (수정 중일 때) */
    photos: z.array(z.object({ id: z.string(), url: z.string() })),
    status: z.enum(['on', 'soldOut', 'off']),
    /** 새 품목에 올릴 사진. 등록한 뒤 업로드한다 */
    files: z.array(z.object({ file: z.instanceof(File), url: z.string() })),
  })
  .refine((f) => f.source !== 'market' || f.shop, { path: ['shop'], message: 'validation.required' })
  .refine((f) => f.source === 'market' || /^https?:\/\/\S+$/.test(f.url), { path: ['url'], message: v('url') })
  .refine((f) => f.unit !== 'box' || Number(f.boxQuantity) > 0, { path: ['boxQuantity'], message: v('box') })
  .refine((f) => f.groups.reduce((n, g) => n * (g.name.trim() ? g.values.length || 1 : 1), f.sizes.length * f.colors.length) <= MAX_COMBOS, { path: ['groups'], message: v('combos') })
export type ItemForm = z.infer<typeof itemSchema>

// ── 정산 (환율이 있어야 원화·위안을 바꿀 수 있다) ──

const rate = z.number().positive(v('rate'))
export const capitalSchema = z.object({
  capital: z.record(z.enum(CAPITAL_ITEMS), z.number()),
  rate,
  krw: z.record(z.enum(KRW_HOLDINGS), z.number()),
  banks: z.record(z.enum(BANKS), z.number()),
})
export const salesSchema = z.object({
  rate,
  cbm: z.number(),
  rows: z.record(z.enum(SALES_PARTS.map((s) => s.key) as [SalesPart, ...SalesPart[]]), z.object({ sales: z.number(), profit: z.number() })),
})

// ── 설정 ──

/** 기간은 날짜만 고른다. 종료일은 비워도 된다 */
export const noticeSchema = z
  .object({
    title: required(200),
    body: required(20000),
    audience: z.enum(['ALL', 'SELECTED']),
    accountIds: z.array(z.string()),
    from: date,
    to: optionalDate,
    pinned: z.boolean(),
    popup: z.boolean(),
  })
  .refine((f) => !f.to || f.to >= f.from, { path: ['to'], message: v('dateOrder') })
  .refine((f) => f.audience === 'ALL' || f.accountIds.length, { path: ['accountIds'], message: v('customer') })
export type NoticeForm = z.infer<typeof noticeSchema>

export const staffSchema = z.object({
  email: required(254).pipe(z.email('validation.email')),
  name: required(80),
  title: optional(100),
  password: z.string().min(10, 'validation.passwordMin').max(128, 'validation.passwordMax'),
  systemRole: z.enum(['SUPER_ADMIN', 'BEN_ADMIN']),
})
export type StaffForm = z.infer<typeof staffSchema>
