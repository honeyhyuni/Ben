import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Pager } from '@/components/pager'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { getJson, must } from '@/lib/api'
import { cny, day, kstDate, signed } from '@/lib/format'
import { cn, uuid } from '@/lib/utils'
import { AMOUNT_RE, useDepositActions, useRequests } from '../deposit/data'
import { Panel } from '../ui'

// 고객사 예치금 (BE docs/deposit-api.md 운영자). 등록·취소는 승인 요청으로 들어가고 수퍼관리자가 승인해야 반영된다.
// 잘못 넣은 건은 지우지 않고 취소 거래(반대 금액)를 요청한다

type Tx = { id: string; date: string; description: string; orderId: string | null; amount: string; type: 'in' | 'out'; balance: string; reversalOf: string | null }
const PAGE_SIZE = 10
const p = 'adminPages.customers.depositPanel'

/** 관리자 고객 상세의 예치금 패널: 내역, 입금·사용 등록, 거래 취소 */
export function DepositPanel({ accountId }: { accountId: string }) {
  const { t } = useTranslation()
  const { submit: request, reverse: requestReverse } = useDepositActions()
  const base = `/api/admin/accounts/${accountId}/deposit`
  const [page, setPage] = useState(1)
  const { data, isPending } = useQuery({
    queryKey: ['admin', 'deposit', accountId, page],
    queryFn: () => must(getJson<{ items: Tx[]; total: number }>(`${base}/transactions?period=all&page=${page}&pageSize=${PAGE_SIZE}`)),
    placeholderData: keepPreviousData,
  })
  const rows = data?.items ?? []
  // 이 고객사의 승인 대기 요청. 취소 요청이 걸린 거래는 다시 취소하지 못하게 한다
  const { data: pendingData } = useRequests({ status: 'PENDING', accountId, pageSize: 100 })
  const pending = pendingData?.items ?? []
  const reversed = new Set([...rows.map((r) => r.reversalOf), ...pending.map((r) => r.reversalOf)].filter(Boolean))

  // 등록 폼. requestKey는 성공할 때까지 같은 값을 써서 다시 눌러도 두 번 들어가지 않게 한다
  const [sign, setSign] = useState<1 | -1>(1)
  const [amount, setAmount] = useState('')
  const [text, setText] = useState('')
  const [date, setDate] = useState(kstDate)
  const [orderCode, setOrderCode] = useState('')
  const [key, setKey] = useState(() => uuid())
  const [busy, setBusy] = useState(false)
  const value = amount.replaceAll(',', '').trim()
  const valid = AMOUNT_RE.test(value) && Number(value) > 0 && text.trim() && date

  const submit = async () => {
    setBusy(true)
    const ok = await request(accountId, {
      amount: sign < 0 ? `-${value}` : value,
      description: text.trim(),
      occurredOn: date,
      ...(orderCode.trim() ? { orderCode: orderCode.trim() } : {}),
      requestKey: key,
    })
    setBusy(false)
    if (!ok) return
    toast.success(t(`${p}.added`))
    setAmount('')
    setText('')
    setOrderCode('')
    setKey(uuid())
  }

  // 취소 거래
  const [target, setTarget] = useState<Tx | null>(null)
  const [reason, setReason] = useState('')
  const [reverseDate, setReverseDate] = useState(kstDate)
  const [reverseKey, setReverseKey] = useState(() => uuid())
  const reverse = async () => {
    if (!target) return
    setBusy(true)
    const ok = await requestReverse(accountId, target.id, { description: reason.trim(), occurredOn: reverseDate, requestKey: reverseKey })
    setBusy(false)
    if (!ok) return
    toast.success(t(`${p}.reversed`))
    setTarget(null)
    setReason('')
    setReverseKey(uuid())
  }

  return (
    <Panel title={t(`${p}.title`)}>
      <div className="space-y-3 rounded-xl bg-muted/50 p-3">
        <div className="grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)_150px]">
          <div className="flex">
            {([1, -1] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={sign === s}
                onClick={() => setSign(s)}
                className={cn('h-10 border px-3 text-sm font-semibold first:rounded-l-lg last:rounded-r-lg', sign === s ? (s > 0 ? 'bg-primary-soft text-primary' : 'bg-danger-subtle text-destructive') : 'bg-card text-muted-foreground')}
              >
                {t(`${p}.${s > 0 ? 'in' : 'out'}`)}
              </button>
            ))}
          </div>
          <Input className="h-10 text-right tabular-nums" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" aria-label={t(`${p}.amount`)} />
          <Input type="date" className="h-10" value={date} onChange={(e) => setDate(e.target.value)} aria-label={t(`${p}.date`)} />
        </div>
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_160px_auto]">
          <Input className="h-10" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder={t(`${p}.textPlaceholder`)} aria-label={t(`${p}.text`)} />
          <Input className="h-10" maxLength={100} value={orderCode} onChange={(e) => setOrderCode(e.target.value)} placeholder={t(`${p}.orderPlaceholder`)} aria-label={t(`${p}.order`)} />
          <Button className="h-10 font-bold" disabled={!valid || busy} onClick={submit}>{t(`${p}.submit`)}</Button>
        </div>
        <p className="text-xs text-muted-foreground">{t(`${p}.hint`)}</p>
      </div>

      {pending.length > 0 && (
        <div className="mt-3 rounded-xl bg-warning-subtle/40 p-3">
          <h3 className="mb-1 text-xs font-semibold text-warning">{t(`${p}.pendingTitle`, { count: pending.length })}</h3>
          <ul className="divide-y divide-divider">
            {pending.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                <span className="w-20 text-xs text-muted-foreground tabular-nums">{day(r.occurredOn)}</span>
                <span className="min-w-0 flex-1">
                  {r.description}
                  {r.reversalOf && <Badge variant="neutral" className="ml-1.5">{t(`${p}.reversal`)}</Badge>}
                  <span className="ml-1.5 text-xs text-muted-foreground">{r.createdByName}</span>
                </span>
                <b className={cn('tabular-nums', Number(r.amount) > 0 ? 'text-primary' : 'text-destructive')}>{signed(Number(r.amount))}</b>
                <Badge variant="warning">{t('adminPages.deposit.states.pending')}</Badge>
              </li>
            ))}
          </ul>
        </div>
      )}

      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t(isPending ? 'adminPages.customers.loading' : 'adminPages.customers.none')}</p>
      ) : (
        <ul className="mt-2 divide-y divide-divider">
          {rows.map((r) => {
            const amt = Number(r.amount)
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
                <span className="w-20 text-xs text-muted-foreground tabular-nums">{day(r.date)}</span>
                <span className="min-w-0 flex-1">
                  {r.description}
                  {r.orderId && <span className="ml-1.5 text-xs text-muted-foreground">{r.orderId}</span>}
                  {r.reversalOf && <Badge variant="neutral" className="ml-1.5">{t(`${p}.reversal`)}</Badge>}
                </span>
                <b className={cn('tabular-nums', amt > 0 ? 'text-primary' : 'text-destructive')}>{signed(amt)}</b>
                <span className="w-24 text-right text-xs text-muted-foreground tabular-nums">{cny(Number(r.balance))}</span>
                {!r.reversalOf && !reversed.has(r.id) ? (
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-muted-foreground" onClick={() => setTarget(r)}>{t(`${p}.reverse`)}</Button>
                ) : (
                  <span className="w-12" />
                )}
              </li>
            )
          })}
        </ul>
      )}
      <Pager page={page} total={data?.total ?? 0} pageSize={PAGE_SIZE} onChange={setPage} className="mt-2" />

      <Dialog open={!!target} onOpenChange={(open) => !open && setTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t(`${p}.reverseTitle`)}</DialogTitle>
            <DialogDescription>
              {target && t(`${p}.reverseBody`, { text: target.description, amount: signed(-Number(target.amount)) })}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_150px]">
            <Input className="h-10" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t(`${p}.reasonPlaceholder`)} aria-label={t(`${p}.text`)} />
            <Input type="date" className="h-10" value={reverseDate} onChange={(e) => setReverseDate(e.target.value)} aria-label={t(`${p}.date`)} />
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" className="h-10 px-4" />}>{t('adminPages.cancel')}</DialogClose>
            <Button variant="destructive" className="h-10 px-5 font-semibold" disabled={!reason.trim() || !reverseDate || busy} onClick={reverse}>
              {t(`${p}.reverse`)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  )
}
