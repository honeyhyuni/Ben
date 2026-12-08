import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getJson, must, postJson, qs } from '@/lib/api'
import { useApiDone } from '@/lib/hooks'

// 관리자 예치금 (BE docs/operations-api.md "예치금 승인 흐름").
// 수기 등록·취소는 승인 요청(PENDING)으로 저장되고, 수퍼관리자가 승인해야 원장·잔액에 들어간다

export type RequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED'
export type DepositRequest = {
  id: string
  accountId: string
  customerName: string
  amount: string
  description: string
  occurredOn: string
  orderCode: string | null
  reversalOf: string | null
  status: RequestStatus
  createdBy: string
  createdByName: string
  createdAt: string
  reviewedAt: string | null
  reviewReason: string | null
  /** 승인 잔액 */
  currentBalance: string
  /** 이 요청 한 건만 반영했을 때 */
  projectedBalance: string
}
export type LedgerRow = {
  id: string
  accountId: string
  customerName: string
  amount: string
  description: string
  occurredOn: string
  orderCode: string | null
  reversalOf: string | null
  createdAt: string
}
export type DepositSummary = { balance: string; monthIn: string; monthUsed: string; pending: { count: number; amount: string } }
export type DepositFilter = { type: 'all' | 'in' | 'out'; accountId?: string; q?: string; page: number }
type Page<T> = { items: T[]; total: number }

export const PAGE_SIZE = 20
const KEY = ['admin', 'deposit']

const params = (f: Partial<DepositFilter> & { status?: RequestStatus; pageSize?: number }) => qs({ ...f, pageSize: f.pageSize ?? PAGE_SIZE })

export const useDepositSummary = () =>
  useQuery({ queryKey: [...KEY, 'summary'], queryFn: () => must(getJson<DepositSummary>('/api/admin/deposit/summary')) })

/** 승인된 원장 (전체 고객사) */
export const useLedger = (f: DepositFilter, enabled = true) =>
  useQuery({
    queryKey: [...KEY, 'ledger', f],
    queryFn: () => must(getJson<Page<LedgerRow>>(`/api/admin/deposit/transactions?${params(f)}`)),
    placeholderData: keepPreviousData,
    enabled,
  })

/** 승인 요청과 처리 이력 */
export const useRequests = (f: Partial<DepositFilter> & { status?: RequestStatus; pageSize?: number }, enabled = true) =>
  useQuery({
    queryKey: [...KEY, 'requests', f],
    queryFn: () => must(getJson<Page<DepositRequest>>(`/api/admin/deposit/requests?${params(f)}`)),
    placeholderData: keepPreviousData,
    enabled,
  })

/** 등록 입력. amount는 부호 있는 십진 문자열 */
export type DepositInput = { amount: string; description: string; occurredOn: string; orderCode?: string; requestKey: string }

/** 등록·취소 요청, 승인·반려. 실패면 문구를 띄우고 null. 성공하면 예치금 관련 캐시를 모두 다시 읽는다 */
export function useDepositActions() {
  const done = useApiDone('adminPages.deposit.errors', ['admin'])
  return {
    submit: async (accountId: string, input: DepositInput) => done(await postJson(`/api/admin/accounts/${accountId}/deposit/transactions`, input)),
    reverse: async (accountId: string, transactionId: string, input: Omit<DepositInput, 'amount' | 'orderCode'>) =>
      done(await postJson(`/api/admin/accounts/${accountId}/deposit/transactions/${transactionId}/reverse`, input)),
    approve: async (ids: string[]) => done(await postJson('/api/admin/deposit/requests/approve', { ids })),
    reject: async (ids: string[], reason: string) => done(await postJson('/api/admin/deposit/requests/reject', { ids, reason })),
  }
}

/** 금액 입력 검사 (BE: 소수 2자리, 13자리 이내) */
export const AMOUNT_RE = /^(0|[1-9]\d{0,12})(\.\d{1,2})?$/
