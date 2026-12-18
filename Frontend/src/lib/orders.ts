import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { OrderKind, OrderStep } from '@/components/order/steps'
import type { PurchaseOrder, PurchaseOrderItem } from '@/pages/customer/sourcing/data'
import { getJson, must, postJson, qs, type ApiResult } from './api'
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
export type OrderFile = { id: string; name: string; type: string }
/** 사입 오더는 결제 원본(품목·금액)이 같이 온다 */
export type OrderDetail = ApiOrder & { history: OrderEvent[]; files: OrderFile[]; purchase: (PurchaseOrder & { items: PurchaseOrderItem[] }) | null }

type Page<T> = { items: T[]; total: number; page: number; pageSize: number }
export type OrderQuery = { kind?: OrderKind; status?: WorkflowStatus; q?: string; page?: number; pageSize?: number }

export const ORDERS_KEY = ['orders'] as const
const base = (admin: boolean) => (admin ? '/api/admin/orders' : '/api/orders')

export function useOrders(query: OrderQuery, admin = false) {
  return useQuery({
    queryKey: [...ORDERS_KEY, admin ? 'admin' : 'customer', 'list', query],
    queryFn: () => must(getJson<Page<ApiOrder>>(`${base(admin)}?${qs({ pageSize: 100, ...query })}`)),
  })
}

export function useOrder(id: string | undefined, admin = false) {
  return useQuery({
    queryKey: [...ORDERS_KEY, admin ? 'admin' : 'customer', 'detail', id],
    queryFn: () => must(getJson<OrderDetail>(`${base(admin)}/${id}`)),
    enabled: !!id,
    // 없는 오더(400·404)는 다시 물어도 같다
    retry: (count, error) => ![400, 404].includes((error as Error & { status?: number }).status ?? 0) && count < 2,
  })
}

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
    upload: async (id: string, file: File) => {
      const body = new FormData()
      body.append('file', file)
      return done(await postJson<OrderFile>(`/api/orders/${id}/files`, body))
    },
  }
}

/** 화면에 보이는 오더 번호: OEM-<uuid>는 길어서 앞 종류 + 끝 8자리만 */
export function shortCode(code: string) {
  const m = code.match(/^([A-Z]+)-.*([0-9a-f]{8})$/i)
  // ponytail: BE가 짧은 번호(BEN-2026-0001)를 주면 이 줄만 지운다
  return m ? `${m[1]}-${m[2].toUpperCase()}` : code
}

export const fileUrl = (orderId: string, fileId: string, admin = false) => `${base(admin)}/${orderId}/files/${fileId}`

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
