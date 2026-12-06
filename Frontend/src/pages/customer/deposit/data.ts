import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getJson, type ApiResult } from '@/lib/api'

// 고객 예치금 API (BE docs/deposit-api.md). 금액은 CNY 십진수 문자열로 와서 화면에서 숫자로 바꾼다

export type DepositAlert = { id: string; type: 'correction' | 'topup' | 'confirmed'; message: string; date: string; link: 'history' | 'invoice' | null }
export type RemittanceAccount = { id: string; bank: string; swift: string; account: string; holder: string; address: string }
export type DepositSummary = {
  balance: number
  totalCharged: number
  totalUsed: number
  /** 마지막 등록 시각 (ISO). 내역이 없으면 null */
  asOf: string | null
  next: { label: string; date: string; amount: number } | null
}
export type Transaction = {
  id: string
  /** YYYY-MM-DD */
  date: string
  description: string
  type: 'in' | 'out'
  orderId: string | null
  /** 입금은 +, 출금은 - */
  amount: number
  /** 이 거래 직후 잔액 */
  balance: number
}
export type TxFilter = { type: 'all' | 'in' | 'out'; period: '3m' | '6m' | '1y' | 'all' }

type ApiOverview = {
  summary: { balance: string; totalCharged: string; totalUsed: string; asOf: string | null; next: { label: string; date: string; amount: string } | null }
  remittanceAccounts: RemittanceAccount[]
  invoices: { id: string; fileName: string; createdAt: string }[]
}
type ApiTx = Omit<Transaction, 'amount' | 'balance'> & { amount: string; balance: string }

export const TX_PAGE_SIZE = 10

async function must<T>(call: Promise<ApiResult<T>>) {
  const res = await call
  if (!res.ok) throw Object.assign(new Error(res.code), { status: res.status })
  return res.data
}

/** PostgreSQL 시각 문자열(2026-12-05 23:01:02.12+00)을 Date가 읽는 ISO로 */
const iso = (v: string) => v.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')

/** 잔액·다음 차감 예정·송금 계좌·인보이스 */
export const useDepositOverview = () =>
  useQuery({
    queryKey: ['deposit', 'overview'],
    queryFn: async () => {
      const d = await must(getJson<ApiOverview>('/api/deposit'))
      const s = d.summary
      const summary: DepositSummary = {
        balance: Number(s.balance),
        totalCharged: Number(s.totalCharged),
        totalUsed: Number(s.totalUsed),
        asOf: s.asOf && iso(s.asOf),
        next: s.next && { ...s.next, amount: Number(s.next.amount) },
      }
      return { summary, remittance: d.remittanceAccounts[0] ?? null, invoice: d.invoices[0] ?? null }
    },
  })

// ponytail: 알림은 최근 20건까지. 더 오래된 알림을 볼 일이 생기면 페이지를 붙인다
export const useDepositAlerts = () =>
  useQuery({
    queryKey: ['deposit', 'alerts'],
    queryFn: async () => (await must(getJson<{ items: DepositAlert[] }>('/api/deposit/alerts?pageSize=20'))).items,
  })

const params = (f: TxFilter) => new URLSearchParams({ type: f.type, period: f.period })

/** 입출금 내역. 기간·종류·페이지는 서버가 거른다 */
export const useTransactions = (f: TxFilter, page: number) =>
  useQuery({
    queryKey: ['deposit', 'transactions', f.type, f.period, page],
    queryFn: async () => {
      const d = await must(getJson<{ items: ApiTx[]; total: number }>(`/api/deposit/transactions?${params(f)}&page=${page}&pageSize=${TX_PAGE_SIZE}`))
      return { total: d.total, items: d.items.map((x) => ({ ...x, amount: Number(x.amount), balance: Number(x.balance) })) }
    },
    placeholderData: keepPreviousData,
  })

/** 같은 필터의 전체 내역 CSV (BE가 만든다) */
export const exportUrl = (f: TxFilter) => `/api/deposit/transactions/export?${params(f)}`
export const invoiceUrl = (id: string) => `/api/deposit/invoices/${id}/download`

/** 파일 받기. 링크 이동은 토큰 갱신을 못 거치므로 먼저 로그인 상태를 확인(필요하면 갱신)하고 이동한다 */
export async function download(url: string) {
  await getJson('/api/auth/me')
  window.location.assign(url)
}
