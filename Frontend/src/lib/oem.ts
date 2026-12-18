import { useQuery } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { getJson, must } from './api'
import { day, num, yuan } from './format'
import type { OrderStep } from '@/components/order/steps'
import { shortCode, type WorkflowStatus } from './orders'

/** 제작상품(OEM). 고객 응답에는 quality·qualityMemo·factoryId가 없다 */
export type OemProduct = {
  id: string
  accountId: string
  name: string
  category: string
  factoryId?: string | null
  /** first: 첫 양산 승인 때 자동 생성 / manual: 관리자가 직접 추가 */
  origin: 'first' | 'manual'
  unitPrice: string | null
  moq: number | null
  moqUnit: 'pcs' | 'ea'
  avgLeadDays: number | null
  quality?: 'A' | 'B' | 'C' | null
  qualityMemo?: string | null
  visible: boolean
  createdAt: string
  images: { id: string; name: string }[]
  /** 연결된 오더, 최신순 */
  history: { id: string; orderCode: string; stage: OrderStep; status: WorkflowStatus; createdAt: string; updatedAt: string }[]
  /** 배송 완료된 오더 수와 그 마지막 날짜 */
  runs: number
  lastMadeAt: string | null
}

export const OEM_KEY = ['oem'] as const
const base = (admin: boolean) => `/api/${admin ? 'admin/' : ''}oem/products`

// ponytail: 100개(BE 최대)까지 받아 화면에서 거른다. 넘으면 검색·페이지를 서버로 옮긴다
export const useOemProducts = (admin = false) =>
  useQuery({
    queryKey: [...OEM_KEY, admin ? 'admin' : 'mine'],
    queryFn: async () => (await must(getJson<{ items: OemProduct[] }>(`${base(admin)}?pageSize=100`))).items,
  })

export const useOemProduct = (id: string | undefined) =>
  useQuery({
    queryKey: [...OEM_KEY, 'mine', id],
    queryFn: () => must(getJson<OemProduct>(`${base(false)}/${id}`)),
    enabled: !!id,
    retry: (count, error) => ![400, 404].includes((error as Error & { status?: number }).status ?? 0) && count < 2,
  })

export const photoUrl = (productId: string, fileId: string, admin = false) => `${base(admin)}/${productId}/photos/${fileId}`
export const photoUploadUrl = (productId: string) => `${base(true)}/${productId}/photos`

/** 제작 이력의 오더 상태를 고객 배지로 */
export const HISTORY_BADGE = { pending: 'reviewing', needs_info: 'needs_check', active: 'normal', completed: 'completed', rejected: 'rejected' } as const

/** 최근 제작일 | 마지막 오더 번호 */
export function lastMadeText(p: OemProduct, t: TFunction) {
  const date = p.lastMadeAt ? t('products.lastMade', { date: day(p.lastMadeAt) }) : t('products.notMadeYet')
  return p.history[0] ? `${date} | ${shortCode(p.history[0].orderCode)}` : date
}

export function specsOf(p: OemProduct, t: TFunction) {
  return {
    unitPrice: p.unitPrice === null ? '-' : yuan(Number(p.unitPrice)),
    moq: p.moq === null ? '-' : t(p.moqUnit === 'pcs' ? 'units.pcs' : 'units.ea', { qty: num(p.moq) }),
    avgLead: p.avgLeadDays === null ? '-' : t('units.days', { count: p.avgLeadDays }),
    runs: t('units.times', { count: p.runs }),
  }
}
