import { Download, Search } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { FilterChips } from '@/components/filter-chips'
import { Pager } from '@/components/pager'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { downloadCsv } from '@/lib/csv'
import { cny, day, kstDate, signed } from '@/lib/format'
import { useDebounced } from '@/lib/hooks'
import { cn, uuid } from '@/lib/utils'
import { useCustomerList } from '../customers/data'
import { panel, td, th } from '../styles'
import { PageHead, Panel, Pick, Stat } from '../ui'
import { AMOUNT_RE, PAGE_SIZE, useDepositActions, useDepositSummary, useLedger, useRequests, type DepositRequest, type LedgerRow } from './data'

const TABS = ['all', 'in', 'use', 'pending', 'rejected'] as const
type Tab = (typeof TABS)[number]
const p = 'adminPages.deposit'

/** 예치금 등록: 저장하면 수퍼관리자 승인 대기로 들어간다 (수퍼관리자 본인 등록도 같다) */
function EntryForm() {
  const { t } = useTranslation()
  const f = `${p}.form`
  const { submit } = useDepositActions()
  const customers = useCustomerList().filter((c) => c.active)
  const [customerId, setCustomerId] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [sign, setSign] = useState<1 | -1>(1)
  const [amount, setAmount] = useState('')
  const [orderCode, setOrderCode] = useState('')
  const [date, setDate] = useState(kstDate)
  // 성공할 때까지 같은 값을 써서 다시 눌러도 두 번 들어가지 않게 한다
  const [key, setKey] = useState(uuid)
  const [busy, setBusy] = useState(false)
  const customer = customers.find((c) => c.id === customerId)
  const value = amount.replaceAll(',', '').trim()
  const valid = !!customer && !!text.trim() && !!date && AMOUNT_RE.test(value) && Number(value) > 0
  const signedValue = sign * Number(value || 0)

  const reset = () => {
    setCustomerId(null)
    setText('')
    setAmount('')
    setOrderCode('')
  }
  const save = async () => {
    if (!valid || !customer) return toast.error(t(`${f}.required`))
    setBusy(true)
    const ok = await submit(customer.id, {
      amount: sign < 0 ? `-${value}` : value,
      description: text.trim(),
      occurredOn: date,
      ...(orderCode.trim() ? { orderCode: orderCode.trim() } : {}),
      requestKey: key,
    })
    setBusy(false)
    if (!ok) return
    toast.success(t(`${f}.submitted`))
    reset()
    setKey(uuid())
  }

  return (
    <Panel title={t(`${f}.title`)}>
      <p className="-mt-3 mb-4 text-xs text-muted-foreground">{t(`${f}.desc`)}</p>
      <div className="grid items-end gap-3 lg:grid-cols-[1.3fr_2fr_1.3fr_1fr_1fr_auto]">
        <label className="space-y-1.5 text-[13px] font-semibold">
          {t(`${f}.customer`)}
          <Pick
            label={t(`${f}.customer`)}
            value={customerId}
            onChange={setCustomerId}
            placeholder={t(`${p}.pickCustomer`)}
            options={customers.map((c) => ({ value: c.id, label: `${c.name} (${c.code})` }))}
          />
        </label>
        <label className="space-y-1.5 text-[13px] font-semibold">
          {t(`${f}.text`)}
          <Input className="h-10" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder={t(`${f}.textPlaceholder`)} />
        </label>
        <div className="space-y-1.5 text-[13px] font-semibold">
          {t(`${f}.amount`)}
          <div className="flex">
            {([1, -1] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={sign === s}
                aria-label={t(`${f}.${s > 0 ? 'plus' : 'minus'}`)}
                onClick={() => setSign(s)}
                className={cn('h-10 w-9 border text-base font-bold first:rounded-l-lg', sign === s ? (s > 0 ? 'bg-primary-soft text-primary' : 'bg-danger-subtle text-destructive') : 'text-muted-foreground')}
              >
                {s > 0 ? '+' : '−'}
              </button>
            ))}
            <Input className="h-10 rounded-l-none text-right tabular-nums" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" aria-label={t(`${f}.amount`)} />
          </div>
        </div>
        <label className="space-y-1.5 text-[13px] font-semibold">
          {t(`${f}.order`)}
          <Input className="h-10" maxLength={100} value={orderCode} onChange={(e) => setOrderCode(e.target.value)} placeholder={t(`${f}.orderPlaceholder`)} />
        </label>
        <label className="space-y-1.5 text-[13px] font-semibold">
          {t(`${f}.date`)}
          <Input type="date" className="h-10" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <div className="flex gap-2">
          <Button variant="outline" className="h-10" onClick={reset}>{t('adminPages.cancel')}</Button>
          <Button className="h-10 px-5 font-bold" disabled={!valid || busy} onClick={save}>{t(`${f}.submit`)}</Button>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap justify-between gap-2 rounded-lg bg-muted/60 px-4 py-2.5 text-xs text-muted-foreground">
        <span>{t(`${f}.flow`)}</span>
        {customer && signedValue !== 0 && !Number.isNaN(signedValue) && (
          <span>{t(`${f}.preview`, { customer: customer.name, now: cny(Number(customer.balance)), after: cny(Number(customer.balance) + signedValue) })}</span>
        )}
      </div>
    </Panel>
  )
}

/** 표 한 줄. 원장(승인 완료)과 요청(대기·반려)을 같은 모양으로 그린다 */
type Row = { id: string; customer: string; text: string; orderCode: string | null; reversal: boolean; amount: number; date: string; by: string; state: 'approved' | 'pending' | 'rejected'; note: string | null }
const fromLedger = (r: LedgerRow): Row => ({ id: r.id, customer: r.customerName, text: r.description, orderCode: r.orderCode, reversal: !!r.reversalOf, amount: Number(r.amount), date: r.occurredOn, by: '-', state: 'approved', note: null })
const fromRequest = (r: DepositRequest): Row => ({
  id: r.id,
  customer: r.customerName,
  text: r.description,
  orderCode: r.orderCode,
  reversal: !!r.reversalOf,
  amount: Number(r.amount),
  date: r.occurredOn,
  by: r.createdByName,
  state: r.status === 'REJECTED' ? 'rejected' : 'pending',
  note: r.status === 'REJECTED' ? r.reviewReason : r.projectedBalance,
})
const STATE_BADGE = { pending: 'warning', approved: 'success', rejected: 'danger' } as const

/** 예치금 사용내역: 전체 고객사의 승인된 입금·사용 원장과 승인 대기·반려 요청 */
export default function AdminDeposit() {
  const { t } = useTranslation()
  // 탭은 주소(?tab=)에 둔다. 알림에서 반려 탭으로 바로 들어올 수 있게
  const [params, setParams] = useSearchParams()
  const tab = TABS.find((v) => v === params.get('tab')) ?? 'all'
  const [query, setQuery] = useState('')
  const [customerId, setCustomerId] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const customers = useCustomerList()
  const { data: summary } = useDepositSummary()

  // 검색은 입력을 멈추고 0.3초 뒤에 서버로
  const q = useDebounced(query.trim())

  const isRequest = tab === 'pending' || tab === 'rejected'
  const accountId = customerId && customerId !== 'all' ? customerId : undefined
  const ledger = useLedger({ type: tab === 'in' ? 'in' : tab === 'use' ? 'out' : 'all', accountId, q, page }, !isRequest)
  const requests = useRequests({ status: tab === 'rejected' ? 'REJECTED' : 'PENDING', accountId, q, page }, isRequest)
  const active = isRequest ? requests : ledger
  const rows: Row[] = isRequest ? (requests.data?.items ?? []).map(fromRequest) : (ledger.data?.items ?? []).map(fromLedger)
  const pick = (v: Tab) => {
    setParams(v === 'all' ? {} : { tab: v }, { replace: true })
    setPage(1)
  }
  const tabs = TABS.map((v) => ({ value: v, label: t(`${p}.tabs.${v}`), count: v === 'pending' ? summary?.pending.count : undefined }))
  const cols = (['customer', 'text', 'amount', 'date', 'by', 'state'] as const).filter((c) => isRequest || c !== 'by')

  // ponytail: 엑셀은 지금 보고 있는 쪽만 내려받는다. 기간 전체가 필요하면 BE CSV API를 붙인다
  const exportCsv = () => {
    const head = cols.map((c) => t(`${p}.cols.${c}`))
    downloadCsv('deposit.csv', [head, ...rows.map((r) => [r.customer, r.text, r.amount, r.date, ...(isRequest ? [r.by] : []), t(`${p}.states.${r.state}`)])])
  }

  return (
    <div className="space-y-4">
      <PageHead title={t(`${p}.title`)} desc={t(`${p}.desc`)} actions={<Button variant="outline" disabled={!rows.length} onClick={exportCsv}><Download /> {t(`${p}.excel`)}</Button>} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t(`${p}.kpi.total`)} value={cny(Number(summary?.balance ?? 0))} unit={t('adminPages.yuanUnit')} tone={Number(summary?.balance) < 0 ? 'danger' : 'default'} note={t(`${p}.kpi.totalNote`)} />
        <Stat label={t(`${p}.kpi.monthIn`)} value={signed(Number(summary?.monthIn ?? 0))} unit={t('adminPages.yuanUnit')} tone="primary" note={t(`${p}.kpi.monthNote`)} />
        <Stat label={t(`${p}.kpi.monthUse`)} value={signed(-Number(summary?.monthUsed ?? 0))} unit={t('adminPages.yuanUnit')} note={t(`${p}.kpi.monthNote`)} />
        <Link to="/admin/deposit/approvals" className="block">
          <Stat
            label={t(`${p}.kpi.pending`)}
            value={summary?.pending.count ?? 0}
            unit={t('adminPages.caseUnit')}
            tone="warning"
            highlight="warning"
            noteTone="warning"
            note={t(`${p}.kpi.pendingNote`, { amount: signed(Number(summary?.pending.amount ?? 0)) })}
          />
        </Link>
      </div>

      <EntryForm />

      <FilterChips options={tabs} value={tab} onChange={pick} />

      <section className={cn(panel, 'overflow-hidden')}>
        <div className="flex flex-wrap items-center gap-2 p-4">
          <div className="relative w-full sm:w-72">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => {
                setQuery(e.target.value)
                setPage(1)
              }} placeholder={t(`${p}.searchPlaceholder`)} aria-label={t('adminPages.search')} className="h-10 pl-9" />
          </div>
          <Pick
            className="w-44"
            label={t(`${p}.allCustomers`)}
            value={customerId}
            onChange={(v) => {
              setCustomerId(v)
              setPage(1)
            }}
            placeholder={t(`${p}.allCustomers`)}
            options={[{ value: 'all', label: t(`${p}.allCustomers`) }, ...customers.map((c) => ({ value: c.id, label: c.name }))]}
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px]">
            <thead>
              <tr className="border-y bg-muted/40">
                {cols.map((c) => (
                  <th key={c} className={cn(th, c === 'amount' && 'text-right')}>{t(`${p}.cols.${c}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={cols.length} className="py-14 text-center text-sm text-muted-foreground">
                    {t(active.isPending ? `${p}.loading` : active.isError ? `${p}.loadError` : `${p}.empty`)}
                  </td>
                </tr>
              )}
              {rows.map((r) => (
                <tr key={r.id} className={cn('border-b border-divider', r.state === 'pending' && 'bg-warning-subtle/40', r.state === 'rejected' && 'opacity-70')}>
                  <td className={cn(td, 'font-semibold')}>{r.customer}</td>
                  <td className={cn(td, 'whitespace-normal')}>
                    <Badge variant={r.amount > 0 ? 'info' : 'danger'} className="mr-2">{t(`${p}.types.${r.amount > 0 ? 'in' : 'use'}`)}</Badge>
                    {r.text}
                    {r.orderCode && <span className="ml-1.5 text-xs text-muted-foreground">{r.orderCode}</span>}
                    {r.reversal && <Badge variant="neutral" className="ml-1.5">{t(`${p}.reversal`)}</Badge>}
                  </td>
                  <td className={cn(td, 'text-right font-bold tabular-nums', r.amount > 0 ? 'text-primary' : 'text-destructive')}>
                    {signed(r.amount)} {t('adminPages.yuanUnit')}
                  </td>
                  <td className={cn(td, 'tabular-nums')}>{day(r.date)}</td>
                  {isRequest && <td className={td}>{r.by}</td>}
                  <td className={td}>
                    <Badge variant={STATE_BADGE[r.state]}>{t(`${p}.states.${r.state}`)}</Badge>
                    {r.note && (
                      <div className="mt-0.5 max-w-60 truncate text-[11px] text-muted-foreground" title={r.note}>
                        {r.state === 'pending' ? t(`${p}.afterApproval`, { amount: cny(Number(r.note)) }) : r.note}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager page={page} total={active.data?.total ?? 0} pageSize={PAGE_SIZE} onChange={setPage} className="border-t p-3" />
        <div className="border-t px-4 py-3 text-xs text-muted-foreground">{t(`${p}.footer`)}</div>
      </section>
    </div>
  )
}
