import { useQuery } from '@tanstack/react-query'
import type { OrderKind } from '@/components/order/steps'
import { getJson, must } from '@/lib/api'
import { ORDERS_KEY } from '@/lib/orders'

// 관리자 홈 지표 (GET /api/admin/dashboard). 금액은 CNY 문자열, 날짜 기준은 서울

type Metric = { value: number; diff: number }
export type AdminIssue = { id: string; type: 'new' | 'missing' | 'delay' | 'deposit'; orderCode?: string; title: string; meta: string; at: string }
export type AdminDashboard = {
  newOrders: number
  lastIncoming: { id: string; orderCode: string; customer: string; at: string } | null
  active: Metric
  delayed: Metric
  shipToday: Metric
  shortage: number
  stepCounts: Record<OrderKind, number[]>
  year: number
  /** 1~12월 [작년, 올해] 거래액 */
  monthly: [string, string][]
  topCustomers: { id: string; name: string; amount: string; orders: number }[]
  issues: AdminIssue[]
}

// 오더 키 아래에 둬서 오더를 처리하면 숫자도 다시 읽는다
export const useAdminDashboard = () =>
  useQuery({ queryKey: [...ORDERS_KEY, 'admin', 'dashboard'], queryFn: () => must(getJson<AdminDashboard>('/api/admin/dashboard')) })
