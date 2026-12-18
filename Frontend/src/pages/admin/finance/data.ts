import { useQuery } from '@tanstack/react-query'
import { getJson, must, postJson, putJson } from '@/lib/api'
import { useApiDone } from '@/lib/hooks'

// 재무 (BE docs/operations-api.md "재무", 최고관리자 전용). 월마다 문서 하나, 금액은 전부 CNY 문자열
//
// ponytail: BE 줄에는 key·label·금액(CNY)만 있다. 시안의 원화 금액·환율·CBM 칸이 없어서
// 금액은 위안으로 바꿔 저장하고(BE 합계·CSV가 맞도록) 원화·환율·CBM은 label 끝에 " · ₩… · 환율 …"로 적어 다시 읽는다.
// BE가 rate·krw·cbm 칸을 주면 encode/decode만 바꾼다

export type FinanceKind = 'capital' | 'sales'
export type FinanceStatus = 'DRAFT' | 'CONFIRMED'
type Line = { key: string; label: string; amount: string }
type SalesLine = { key: string; label: string; sales: string; profit: string }
export type FinanceDoc<D> = {
  id: string
  month: string
  status: FinanceStatus
  revision: number
  data: D
  updatedBy: string
  updatedAt: string
  confirmedBy: string | null
  confirmedAt: string | null
  /** BE 합계 (CNY). 자본금: capital·holdings·difference / 매출: sales·profit */
  totals: Record<string, string>
}
export type CapitalData = { capital: Line[]; holdings: Line[] }
export type SalesData = { lines: SalesLine[] }

const KEY = ['admin', 'finance']
const base = (kind: FinanceKind) => `/api/admin/finance/${kind}`

/** 최근 100달 (연도를 주면 그해만), 최신 달부터 */
export const useFinanceList = <D>(kind: FinanceKind, year?: string) =>
  useQuery({
    queryKey: [...KEY, kind, 'list', year ?? 'all'],
    queryFn: async () => (await must(getJson<{ items: FinanceDoc<D>[] }>(`${base(kind)}?pageSize=100${year ? `&year=${year}` : ''}`))).items,
  })

export const csvUrl = (kind: FinanceKind, month: string) => `${base(kind)}/${month}/export`

/** 저장·확정·재개방. 실패면 문구를 띄우고 null */
export function useFinanceActions(kind: FinanceKind) {
  const done = useApiDone('adminPages.finance.errors', KEY)
  return {
    save: async <D>(month: string, expectedRevision: number, data: D) => done(await putJson<FinanceDoc<D>>(`${base(kind)}/${month}`, { expectedRevision, data })),
    confirm: async (month: string, expectedRevision: number, reason: string) => done(await postJson(`${base(kind)}/${month}/confirm`, { expectedRevision, reason })),
    reopen: async (month: string, expectedRevision: number, reason: string) => done(await postJson(`${base(kind)}/${month}/reopen`, { expectedRevision, reason })),
  }
}

/** 다음 달 (2026-12 → 2027-01) */
export const nextMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}
export const thisMonth = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 7)

const money = (n: number) => (Math.round(n * 100) / 100).toFixed(2)
const won = (n: number) => `₩${Math.round(n).toLocaleString('ko-KR')}`
const parseWon = (s: string) => Number(s.replace(/[₩,]/g, ''))
/** label 끝의 " · 환율 200" */
const rateIn = (label: string) => Number(label.match(/환율 ([\d.]+)/)?.[1] ?? 0)

// ── 자본금정산 ──
export const CAPITAL_ITEMS = ['purchaseMargin', 'importMargin', 'oemMargin', 'ttMargin', 'customerTT'] as const
export const KRW_HOLDINGS = ['taeramKrw', 'seungjunKrw'] as const
export const BANKS = ['taeramBank', 'seungjunBank'] as const
export type CapitalForm = {
  capital: Record<(typeof CAPITAL_ITEMS)[number], number>
  rate: number
  krw: Record<(typeof KRW_HOLDINGS)[number], number>
  banks: Record<(typeof BANKS)[number], number>
}
const zeros = <K extends string>(keys: readonly K[]) => Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>
export const emptyCapital = (rate = 0): CapitalForm => ({ capital: zeros(CAPITAL_ITEMS), rate, krw: zeros(KRW_HOLDINGS), banks: zeros(BANKS) })
export const krwToCny = (krw: number, rate: number) => (rate ? krw / rate : 0)

export function encodeCapital(f: CapitalForm, label: (key: string) => string): CapitalData {
  return {
    capital: CAPITAL_ITEMS.map((key) => ({ key, label: label(key), amount: money(f.capital[key]) })),
    holdings: [
      ...KRW_HOLDINGS.map((key) => ({ key, label: `${label(key)} · ${won(f.krw[key])} · 환율 ${f.rate}`, amount: money(krwToCny(f.krw[key], f.rate)) })),
      ...BANKS.map((key) => ({ key, label: label(key), amount: money(f.banks[key]) })),
    ],
  }
}

export function decodeCapital(d: CapitalData): CapitalForm {
  const f = emptyCapital()
  const amount = (lines: Line[], key: string) => Number(lines.find((l) => l.key === key)?.amount ?? 0)
  for (const k of CAPITAL_ITEMS) f.capital[k] = amount(d.capital, k)
  for (const k of BANKS) f.banks[k] = amount(d.holdings, k)
  for (const k of KRW_HOLDINGS) {
    const line = d.holdings.find((l) => l.key === k)
    if (!line) continue
    const krw = line.label.match(/₩(-?[\d,]+)/)?.[1]
    f.rate ||= rateIn(line.label)
    // 원화가 label에 없으면 위안 × 환율로 되돌린다
    f.krw[k] = krw ? parseWon(krw) : Number(line.amount) * f.rate
  }
  return f
}

export const capitalTotals = (f: CapitalForm) => {
  const capital = CAPITAL_ITEMS.reduce((s, k) => s + f.capital[k], 0)
  const cash = KRW_HOLDINGS.reduce((s, k) => s + krwToCny(f.krw[k], f.rate), 0) + BANKS.reduce((s, k) => s + f.banks[k], 0)
  return { capital, cash, diff: capital - cash }
}

// ── 월 매출 ──
/** 매출 파트. 원화 파트는 원화로 입력하고, 합계는 그 달 환율로 원화 환산 */
export const SALES_PARTS = [
  { key: 'payment', currency: 'KRW' },
  { key: 'purchase', currency: 'CNY' },
  { key: 'tt', currency: 'CNY' },
  { key: 'customs', currency: 'KRW', cbm: true },
  { key: 'ecommerce', currency: 'KRW' },
  { key: 'import', currency: 'CNY' },
  { key: 'oem', currency: 'CNY' },
] as const
export type SalesPart = (typeof SALES_PARTS)[number]['key']
export type SalesRow = { sales: number; profit: number }
/** 파트별 값은 각 파트 통화 그대로 */
export type SalesForm = { rate: number; cbm: number; rows: Record<SalesPart, SalesRow> }
const isKrw = (part: SalesPart) => SALES_PARTS.find((p) => p.key === part)!.currency === 'KRW'

export const emptySales = (rate = 0): SalesForm => ({ rate, cbm: 0, rows: Object.fromEntries(SALES_PARTS.map((p) => [p.key, { sales: 0, profit: 0 }])) as Record<SalesPart, SalesRow> })
/** 파트 통화 값을 원화로 */
export const toKrw = (part: SalesPart, v: number, rate: number) => (isKrw(part) ? v : v * rate)

export function encodeSales(f: SalesForm, label: (key: SalesPart) => string): SalesData {
  return {
    lines: SALES_PARTS.map(({ key }) => {
      const r = f.rows[key]
      const krw = isKrw(key)
      const toCny = (v: number) => (krw ? krwToCny(v, f.rate) : v)
      const meta = [krw && `${won(r.sales)} / ${won(r.profit)}`, `환율 ${f.rate}`, key === 'customs' && `${f.cbm}CBM`].filter(Boolean).join(' · ')
      return { key, label: `${label(key)} · ${meta}`, sales: money(toCny(r.sales)), profit: money(toCny(r.profit)) }
    }),
  }
}

export function decodeSales(d: SalesData): SalesForm {
  const f = emptySales(d.lines.map((l) => rateIn(l.label)).find(Boolean) ?? 0)
  for (const { key } of SALES_PARTS) {
    const line = d.lines.find((l) => l.key === key)
    if (!line) continue
    const krw = line.label.match(/₩(-?[\d,]+) \/ ₩(-?[\d,]+)/)
    f.rows[key] = isKrw(key)
      ? krw
        ? { sales: parseWon(krw[1]), profit: parseWon(krw[2]) }
        : { sales: Number(line.sales) * f.rate, profit: Number(line.profit) * f.rate }
      : { sales: Number(line.sales), profit: Number(line.profit) }
    if (key === 'customs') f.cbm = Number(line.label.match(/([\d.]+)CBM/)?.[1] ?? 0)
  }
  return f
}

/** 원화 환산 합계 */
export const salesTotalKrw = (f: SalesForm, field: keyof SalesRow) => SALES_PARTS.reduce((s, p) => s + toKrw(p.key, f.rows[p.key][field], f.rate), 0)

/** 간단한 자기 점검: 저장 → 읽기가 같은 값이어야 한다 (개발 중 콘솔에서 checkFinanceCodec()) */
export function checkFinanceCodec() {
  const c = emptyCapital(200)
  c.capital.customerTT = -435614.5
  c.krw.seungjunKrw = -57386000
  c.banks.taeramBank = 177110
  const back = decodeCapital(encodeCapital(c, (k) => k))
  console.assert(JSON.stringify(back) === JSON.stringify(c), 'capital codec', back, c)
  const s = emptySales(210)
  s.cbm = 141
  s.rows.payment = { sales: 413671000, profit: 16546855 }
  s.rows.oem = { sales: 48700.5, profit: 7306 }
  const sb = decodeSales(encodeSales(s, (k) => k))
  console.assert(JSON.stringify(sb) === JSON.stringify(s), 'sales codec', sb, s)
  return true
}
