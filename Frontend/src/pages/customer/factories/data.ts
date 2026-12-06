import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getJson, patchJson, type ApiResult } from '@/lib/api'
import type { FactoryGrade } from '@/mocks/factories'

// 고객 공장 API (BE src/lib/factories). 우리 고객사와 거래 중인 공장만 내려온다

export type FactoryRow = {
  id: string
  name: string
  grade: FactoryGrade
  /** 주 품목 */
  category: string
  region: string
  photoUrl: string | null
  tags: string[]
  deals: number
  totalAmount: number
  onTimeRate: number
  defectRate: number
  avgLeadDays: number
}
export type FactoryDetail = FactoryRow & {
  legalName: string | null
  address: string | null
  manager: string | null
  memo: string | null
  yearly: { year: number; deals: number; amount: number }[]
  categoryShare: { name: string; deals: number }[]
  canEditMemo: boolean
}
export type FactoryIssue = { id: string; type: 'delay' | 'defect' | 'etc'; title: string; orderCode: string | null; occurredAt: string; resolved: boolean }
export type FactoryFile = { id: string; name: string; contentType: string; sizeBytes: number; createdAt: string }

type ApiDetail = {
  factory: Omit<FactoryDetail, 'deals' | 'totalAmount' | 'onTimeRate' | 'defectRate' | 'avgLeadDays' | 'yearly' | 'categoryShare' | 'canEditMemo'>
  metrics: Pick<FactoryRow, 'deals' | 'totalAmount' | 'onTimeRate' | 'defectRate' | 'avgLeadDays'>
  yearly: FactoryDetail['yearly']
  categoryShare: FactoryDetail['categoryShare']
  capabilities: { canEditMemo: boolean }
}

const KEY = ['factories']

async function must<T>(call: Promise<ApiResult<T>>) {
  const res = await call
  if (!res.ok) throw Object.assign(new Error(res.code), { status: res.status })
  return res.data
}

// ponytail: 한 번에 50개(BE 최대)까지 받아 화면에서 검색한다. 거래 공장이 50곳을 넘으면 서버 검색·페이지로 바꾼다
export const useFactories = () =>
  useQuery({
    queryKey: [...KEY, 'list'],
    queryFn: async () => (await must(getJson<{ items: FactoryRow[] }>('/api/factories?size=50'))).items,
  })

export const useFactory = (id: string | undefined) =>
  useQuery({
    queryKey: [...KEY, 'detail', id],
    queryFn: async () => {
      const d = await must(getJson<ApiDetail>(`/api/factories/${id}`))
      return { ...d.factory, ...d.metrics, yearly: d.yearly, categoryShare: d.categoryShare, canEditMemo: d.capabilities.canEditMemo } satisfies FactoryDetail
    },
    enabled: !!id,
    retry: (count, error) => ![400, 404].includes((error as Error & { status?: number }).status ?? 0) && count < 2,
  })

/** id가 없으면(상세를 아직 못 읽었거나 없는 공장) 부르지 않는다 */
export const useFactoryIssues = (id: string | undefined) =>
  useQuery({
    queryKey: [...KEY, 'issues', id],
    queryFn: async () => (await must(getJson<{ items: FactoryIssue[] }>(`/api/factories/${id}/issues`))).items,
    enabled: !!id,
  })

/** id가 없으면(상세를 아직 못 읽었거나 없는 공장) 부르지 않는다 */
export const useFactoryFiles = (id: string | undefined) =>
  useQuery({
    queryKey: [...KEY, 'files', id],
    queryFn: async () => (await must(getJson<{ items: FactoryFile[] }>(`/api/factories/${id}/files`))).items,
    enabled: !!id,
  })

/** 메모 저장. 빈 값은 지운다. 성공하면 상세를 다시 읽는다 */
export function useSaveMemo(id: string) {
  const qc = useQueryClient()
  return async (memo: string) => {
    const res = await patchJson(`/api/factories/${id}/memo`, { memo: memo.trim() || null })
    if (res.ok) await qc.invalidateQueries({ queryKey: [...KEY, 'detail', id] })
    return res.ok
  }
}

/** 새 오더의 공장 선택지 (거래 이력 있는 공장). value는 공장 id */
export type FactoryOption = { value: string; name: string; description: string; history: number }
export const useFactoryOptions = () =>
  useQuery({
    queryKey: [...KEY, 'options'],
    queryFn: async () => (await must(getJson<{ items: FactoryOption[] }>('/api/factories/options'))).items,
  })

/** 1536 → 1.5KB */
export const fileSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(bytes / 1024))}KB`
