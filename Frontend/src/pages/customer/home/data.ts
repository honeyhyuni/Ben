import { useQuery } from '@tanstack/react-query'
import type { OrderKind, OrderStep } from '@/components/order/steps'
import { getJson, must } from '@/lib/api'
import { ORDERS_KEY, type BadgeStatus, type WorkflowStatus } from '@/lib/orders'

// 고객 홈 (GET /api/dashboard). 배지·필터·할 일은 BE가 계산해서 준다

export type HomeFilter = 'quote_pending' | 'inbound_pending' | 'needs_check' | 'in_progress' | 'shipping'

/** 진행 중 오더 한 줄 (검토·보완·진행 중만 온다) */
export type HomeOrder = {
  id: string
  orderCode: string
  kind: OrderKind
  name: string
  stage: OrderStep
  workflowStatus: WorkflowStatus
  status: BadgeStatus
  delayed: boolean
  filters: HomeFilter[]
  factory: string | null
  quantity: number | null
  dueDate: string | null
  step: number
  progress: number
}

/** 제목·설명은 서버 문구 (번역하지 않음). deposit은 오더가 없다 */
export type HomeTodo = { id: string; type: 'info' | 'qc' | 'delay' | 'deposit'; orderId: string | null; title: string; meta: string }

type Dashboard = { orders: HomeOrder[]; todos: HomeTodo[] }

// 오더 키 아래에 둬서 오더를 바꾸면 홈도 다시 읽는다
export const useDashboard = () => useQuery({ queryKey: [...ORDERS_KEY, 'dashboard'], queryFn: () => must(getJson<Dashboard>('/api/dashboard')) })
