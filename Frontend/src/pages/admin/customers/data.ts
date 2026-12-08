import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getJson, must, patchJson, putJson, type ApiResult } from '@/lib/api'
import { useApiDone } from '@/lib/hooks'

// 관리자 고객사 관리 API (BE docs/admin-customers-api.md). 금액은 소수 정밀도를 지킨 문자열로 온다

type Page<T> = { items: T[]; total: number; page: number; pageSize: number }
export type CustomerStatus = 'ACTIVE' | 'SUSPENDED'
export type Manager = { userId: string; name: string; email: string; title: string | null }

export type CustomerRow = {
  id: string
  code: string
  name: string
  customerNo: string | null
  active: boolean
  status: CustomerStatus
  joinedAt: string
  memberLimit: number
  owner: { userId: string; name: string; email: string; phone: string | null }
  manager: Manager | null
  balance: string
  memberCount: number
}

export type CustomerDetail = CustomerRow & {
  company: { nameEn: string | null; ceoName: string | null; businessType: string | null; address: string | null; businessNumberLast4: string | null }
  contact: { name: string; title: string; phone: string; email: string } | null
  addresses: { id: string; name: string; address: string; recipient: string; phone: string; isDefault: boolean }[]
  members: { id: string; userId: string; name: string; email: string; type: 'MAIN' | 'SUB'; role: string; status: string; authMethod: string }[]
  recentTransactions: { id: string; amount: string; description: string | null; occurredOn: string; orderCode: string | null }[]
  recentPurchaseOrders: { id: string; orderCode: string; total: string; status: string; createdAt: string }[]
  purchaseSummary: { orderCount: number; totalAmount: string }
  recentManagementEvents: {
    id: string
    actorUserId: string
    action: 'MANAGER_CHANGED' | 'STATUS_CHANGED' | string
    reason: string
    before: Record<string, unknown>
    after: Record<string, unknown>
    createdAt: string
  }[]
}

export const PAGE_SIZE = 20
const KEY = ['admin', 'customers']

export const useCustomers = (q: string, status: 'ALL' | CustomerStatus, page: number) =>
  useQuery({
    queryKey: [...KEY, 'list', q, status, page],
    queryFn: () => must(getJson<Page<CustomerRow>>(`/api/admin/customers?${new URLSearchParams({ q, status, page: String(page), pageSize: String(PAGE_SIZE) })}`)),
    placeholderData: keepPreviousData,
  })

export const useCustomer = (id: string | undefined) =>
  useQuery({
    queryKey: [...KEY, 'detail', id],
    queryFn: () => must(getJson<CustomerDetail>(`/api/admin/customers/${id}`)),
    enabled: !!id,
    retry: (count, error) => ![400, 404].includes((error as Error & { status?: number }).status ?? 0) && count < 2,
  })

// ponytail: 고객사 이름표는 100곳(BE 최대)까지. 고객사가 더 많아지면 주문 API가 이름을 같이 주도록 BE에 요청한다
// ponytail: 고객사 선택지·이름표는 앞 100곳(BE 최대)만. 고객사가 100곳을 넘으면 검색형 선택으로 바꾼다
export const useCustomerList = () =>
  useQuery({
    queryKey: [...KEY, 'names'],
    queryFn: async () => (await must(getJson<Page<CustomerRow>>('/api/admin/customers?pageSize=100'))).items,
  }).data ?? []

export const useCustomerNames = () => {
  const names = new Map(useCustomerList().map((c) => [c.id, c.name]))
  return (accountId: string) => names.get(accountId) ?? '-'
}

// ponytail: 담당자 후보는 100명까지만 받는다. 운영자가 더 많아지면 검색 상자로 바꾼다
export const useManagers = () =>
  useQuery({
    queryKey: [...KEY, 'managers'],
    queryFn: async () => (await must(getJson<Page<Manager>>('/api/admin/customers/managers?pageSize=100'))).items,
  })

/** 담당자 배정·이용 정지. 성공하면 목록과 상세를 다시 읽는다. 실패하면 문구를 띄우고 false */
export function useCustomerActions(id: string) {
  const done = useApiDone('adminPages.customers.errors', KEY)
  const run = async (call: Promise<ApiResult<unknown>>) => !!(await done(await call))
  return {
    assignManager: (managerUserId: string | null, reason: string) => run(putJson(`/api/admin/customers/${id}/manager`, { managerUserId, reason })),
    changeStatus: (active: boolean, reason: string) => run(patchJson(`/api/admin/customers/${id}/status`, { active, reason })),
  }
}
