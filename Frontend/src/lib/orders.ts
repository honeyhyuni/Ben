import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import type { OrderKind, OrderStep } from '@/components/order/steps'
import type { PurchaseOrder, PurchaseOrderItem } from '@/pages/customer/sourcing/data'
import i18n, { LANGUAGES } from '@/i18n'
import { deleteJson, getJson, must, patchJson, postJson, qs, type ApiResult } from './api'
import { kstDate } from './format'
import { useApiDone } from './hooks'

// 오더 API (BE docs/orders-api.md). 생산·사입·물류가 한 목록(work_orders)에 kind로 섞여 온다

export type WorkflowStatus = 'pending' | 'needs_info' | 'active' | 'completed' | 'rejected'

export type ApiOrder = {
  id: string
  orderCode: string
  kind: OrderKind
  productName: string
  /** 접수 때 받은 값 그대로 (dueDate, quantities, supplier, shipping …) */
  details: OrderDetails
  status: WorkflowStatus
  stage: OrderStep
  /** steps 안의 현재 위치 (0부터) */
  step: number
  steps: OrderStep[]
  progress: number
  /** 관리자 액션·고객 답변 때 그대로 돌려보낸다. 다르면 409 STALE_ORDER */
  version: number
  quoteCny: string | null
  quoteStatus: 'pending' | 'quoted' | null
  oemProductId: string | null
  shipDate: string | null
  qcRequested: boolean
  /** 고객에게 공개한 BEN 자료의 종류 */
  publicFileKinds: BenFileKind[]
  /** 사입 총 수량 */
  totalQuantity?: number
  createdAt: string
  updatedAt: string
  customerName?: string
  // 관리자 응답에만 있다
  accountId?: string
  managerId?: string | null
  assistantId?: string | null
  factoryId?: string | null
}

export type OrderDetails = {
  dueDate?: string
  category?: string
  process?: 'sample' | 'reorder'
  factory?: string
  supplier?: string
  inspection?: string
  quantities?: { color: string; size: string; qty: number }[]
  shipping?: 'sea' | 'air' | 'express' | 'recommend' | 'SEA' | 'AIR'
  destination?: string
  memo?: string
  internalCode?: string
  trackingNumber?: string
  boxes?: number
  cbm?: number
  weightKg?: number
  /** 사입: 결제 금액 */
  totalCny?: string
}

export type OrderEvent = { id: string; action: string; stage: OrderStep; status: WorkflowStatus; version: number; message: string | null; createdAt: string; actorId?: string }
/** BEN이 올리는 자료 종류. 고객 업무 카드의 버튼 하나와 짝이다 */
export type BenFileKind = 'SAMPLE' | 'QC' | 'CUSTOMS_INVOICE' | 'CLOSING'
/** current: 교체되지 않은 최신 파일. visible: 고객에게 공개 (BEN 파일만) */
export type OrderFile = { id: string; name: string; type: string; current: boolean; visible: boolean; createdAt: string } & (
  | { uploadedBy: 'CUSTOMER'; category: 'REQUEST' }
  | { uploadedBy: 'ADMIN'; category: BenFileKind }
)
/** 관리자 진행 관리. 저장할 때 읽은 revision을 돌려보낸다. 다르면 409 REVISION_CONFLICT */
export type OrderAmounts = { sampleFee: string; deposit: string; balance: string }
export type OrderManagement = { revision: number; checklist: { label: string; checked: boolean }[]; amounts?: OrderAmounts }
/** 사입 오더는 결제 원본(품목·금액)이 같이 온다. management는 관리자 응답에만 있다 */
export type OrderDetail = ApiOrder & { management?: OrderManagement; history: OrderEvent[]; files: OrderFile[]; purchase: (PurchaseOrder & { items: PurchaseOrderItem[] }) | null }

type Page<T> = { items: T[]; total: number; page: number; pageSize: number }
/** 서버가 계산하는 조건 (BE docs/orders-api.md). 한 오더가 여러 조건에 들 수 있다 */
export type OrderFilter = 'all' | 'waiting' | 'needs_check' | 'normal' | 'ship_today' | 'shipping' | 'delayed'
export type OrderQuery = { kind?: OrderKind; status?: WorkflowStatus[]; stage?: OrderStep; accountId?: string; managerId?: string; factoryId?: string; q?: string }
type OrderPage = Page<ApiOrder> & { counts: Record<OrderFilter, number> }
export const ORDER_PAGE_SIZE = 20

export const ORDERS_KEY = ['orders'] as const
const base = (admin: boolean) => (admin ? '/api/admin/orders' : '/api/orders')

const listUrl = (query: OrderQuery & { filter?: OrderFilter; page?: number; pageSize?: number }, admin: boolean) =>
  `${base(admin)}?${qs({ pageSize: ORDER_PAGE_SIZE, ...query, status: query.status?.join(',') })}`

/** 오더 목록 한 쪽. sort가 없으면 최신순, customer는 고객사 이름순 (관리자만) */
export function useOrders(query: OrderQuery & { filter?: OrderFilter; sort?: 'customer'; page: number; pageSize?: number }, admin = false) {
  return useQuery({
    queryKey: [...ORDERS_KEY, admin ? 'admin' : 'customer', 'list', query],
    queryFn: () => must(getJson<OrderPage>(listUrl(query, admin))),
    placeholderData: keepPreviousData,
  })
}

/** 조건별 오더 수 (all은 전체). 목록에서 고른 조건과 상관없이 센다 */
export const useOrderCounts = (query: OrderQuery, admin = false) =>
  useQuery({
    queryKey: [...ORDERS_KEY, admin ? 'admin' : 'customer', 'counts', query],
    queryFn: async () => (await must(getJson<OrderPage>(listUrl({ ...query, pageSize: 1 }, admin)))).counts,
    placeholderData: keepPreviousData,
  }).data

/** keep: 다른 오더로 바꿀 때 새 내용이 올 때까지 앞 오더를 그대로 보여 준다 */
export function useOrder(id: string | undefined, admin = false, keep = false) {
  return useQuery({
    queryKey: [...ORDERS_KEY, admin ? 'admin' : 'customer', 'detail', id],
    queryFn: () => must(getJson<OrderDetail>(`${base(admin)}/${id}`)),
    enabled: !!id,
    placeholderData: keep ? keepPreviousData : undefined,
    // 없는 오더(400·404)는 다시 물어도 같다
    retry: (count, error) => ![400, 404].includes((error as Error & { status?: number }).status ?? 0) && count < 2,
  })
}

/** 요청 내용을 고칠 수 있는지 (BE와 같은 규칙): 승인 전은 고객, 승인 후 진행 중은 관리자. 사입은 결제 건이라 안 된다 */
export const canEdit = (o: ApiOrder, admin = false) => o.kind !== 'purchase' && (admin ? o.status === 'active' : o.status === 'pending' || o.status === 'needs_info')

/** 관리자 액션 본문 (BE command). version은 보내는 쪽이 붙인다 */
export type AdminCommand =
  | { action: 'approve' | 'assign'; managerId: string; assistantId?: string | null; factoryId?: string | null }
  | { action: 'request_info' | 'reject' | 'restore' | 'request_qc'; message: string }
  | { action: 'quote'; quoteCny: string }
  | { action: 'schedule'; shipDate: string | null }
  | { action: 'advance' | 'complete'; message?: string }
  // BE 요청 중: 이전 단계로 한 칸 (pages/admin/orders/revert.ts)
  | { action: 'revert'; message?: string }

/** 오더 쓰기. 실패면 문구를 띄우고 null. 성공이든 실패든 오더 캐시를 다시 읽는다 (실패는 대개 다른 사람이 먼저 바꾼 경우) */
export function useOrderActions() {
  const qc = useQueryClient()
  const ok = useApiDone('order.errors', ORDERS_KEY)
  const done = async <T,>(res: ApiResult<T>) => {
    const out = await ok(res)
    if (out === null) await qc.invalidateQueries({ queryKey: ORDERS_KEY })
    return out
  }
  return {
    command: async (o: Pick<ApiOrder, 'id' | 'version'>, cmd: AdminCommand) =>
      done(await postJson<ApiOrder>(`/api/admin/orders/${o.id}/actions`, { ...cmd, version: o.version })),
    reply: async (o: Pick<ApiOrder, 'id' | 'version'>, message: string) =>
      done(await postJson<ApiOrder>(`/api/orders/${o.id}/reply`, { version: o.version, message })),
    create: async (body: Record<string, unknown>) => done(await postJson<ApiOrder>('/api/orders', body)),
    /** 바뀐 칸만 보낸다. 선택 칸을 비우면 null */
    edit: async (o: Pick<ApiOrder, 'id' | 'version'>, patch: { productName?: string; details: Record<string, unknown> }, admin: boolean) =>
      done(await patchJson<{ id: string; version: number }>(`${base(admin)}/${o.id}`, { ...patch, version: o.version })),
    removeFile: async (o: Pick<ApiOrder, 'id' | 'version'>, fileId: string) => done(await deleteJson(`${fileUrl(o.id, fileId)}?version=${o.version}`)),
    upload: async (id: string, file: File) => {
      const body = new FormData()
      body.append('file', file)
      return done(await postJson<OrderFile>(`/api/orders/${id}/files`, body))
    },
    /** BEN 자료 올리기 (진행 중만). 올린 직후는 비공개. replacesId를 주면 그 파일을 교체한다 */
    uploadBen: async (id: string, category: BenFileKind, file: File, replacesId?: string) => {
      const body = new FormData()
      body.append('file', file)
      body.append('category', category)
      if (replacesId) body.append('replacesId', replacesId)
      return done(await postJson<OrderFile>(`/api/admin/orders/${id}/files`, body))
    },
    manage: async (o: OrderDetail, patch: Partial<Pick<OrderManagement, 'checklist' | 'amounts'>>) =>
      done(await patchJson<OrderManagement>(`/api/admin/orders/${o.id}/management`, { ...patch, expectedRevision: o.management?.revision ?? 0 })),
    /** BEN 자료 공개·비공개. BE가 종류 단위로 바꾼다 */
    publishBen: async (id: string, category: BenFileKind, visible: boolean) =>
      done(await patchJson<{ count: number }>(`/api/admin/orders/${id}/files`, { category, visible })),
  }
}

/** 화면에 보이는 오더 번호: OEM-<uuid>는 길어서 앞 종류 + 끝 8자리만 */
export function shortCode(code: string) {
  const m = code.match(/^([A-Z]+)-.*([0-9a-f]{8})$/i)
  // ponytail: BE가 짧은 번호(BEN-2026-0001)를 주면 이 줄만 지운다
  return m ? `${m[1]}-${m[2].toUpperCase()}` : code
}

const BEN_KINDS: Record<OrderKind, BenFileKind[]> = {
  production: ['SAMPLE', 'QC', 'CUSTOMS_INVOICE', 'CLOSING'],
  purchase: ['QC', 'CUSTOMS_INVOICE', 'CLOSING'],
  logistics: ['CUSTOMS_INVOICE', 'CLOSING'],
}
/** BEN 자료를 종류별 칸으로. label은 orderDetail.fileKinds의 키 (사입은 QC를 검품이라 부른다) */
export const benFileGroups = (o: OrderDetail) =>
  BEN_KINDS[o.kind].map((kind) => ({
    kind,
    label: kind === 'QC' && o.kind === 'purchase' ? ('INSPECTION' as const) : kind,
    files: o.files.filter((f) => f.uploadedBy === 'ADMIN' && f.category === kind && f.current),
  }))

export const fileUrl = (orderId: string, fileId: string, admin = false) => `${base(admin)}/${orderId}/files/${fileId}`

/** "BEN에 맡기기"로 접수한 값인지. 예전 오더는 접수 때 언어로 저장돼 있어 모든 언어와 견준다 */
export const isBenFactory = (name?: string | null) => LANGUAGES.some((l) => i18n.t('newOrder.factoryBen.name', { lng: l.code }) === name)
/** 저장은 늘 한국어로, 화면에는 고른 언어로 */
export const benFactoryName = () => i18n.t('newOrder.factoryBen.name', { lng: 'ko' })
export const factoryLabel = <T extends string | null | undefined>(name: T) => (isBenFactory(name) ? i18n.t('newOrder.factoryBen.name') : name)

export type BadgeStatus = 'needs_check' | 'delayed' | 'reviewing' | 'quote_pending' | 'shipping' | 'normal' | 'completed' | 'rejected'

/** 홈 배지 (BE 고객 대시보드와 같은 규칙): 확인 필요 > 지연 > 검토 중 > 견적 대기 > 배송중 > 진행중 */
export function badgeOf(o: ApiOrder, today = kstDate()): BadgeStatus {
  if (o.status === 'completed' || o.status === 'rejected') return o.status
  if (o.status === 'needs_info' || o.qcRequested) return 'needs_check'
  if (isDelayed(o, today)) return 'delayed'
  if (o.status === 'pending') return 'reviewing'
  if (o.quoteStatus === 'pending') return 'quote_pending'
  if (['outbound', 'customs', 'delivery'].includes(o.stage)) return 'shipping'
  return 'normal'
}

export const isDelayed = (o: ApiOrder, today = kstDate()) => o.status === 'active' && !!o.details.dueDate && o.details.dueDate < today

/** 총 수량 (생산·물류는 접수 수량, 사입은 상세에서만 알 수 있다) */
export const totalQty = (o: ApiOrder) => o.details.quantities?.reduce((s, q) => s + q.qty, 0)
