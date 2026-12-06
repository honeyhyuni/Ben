import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ParseKeys } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { getJson, postJson, type ApiResult } from '@/lib/api'
import { cny, day, signed } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Panel } from '../ui'

// 고객사 예치금 (BE docs/deposit-api.md 운영자). 등록하면 바로 반영되고, 잘못 넣은 건은 지우지 않고 취소 거래를 더한다

type Tx = { id: string; date: string; description: string; orderId: string | null; amount: string; type: 'in' | 'out'; balance: string; reversalOf: string | null }
const PAGE_SIZE = 10
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' })
const p = 'adminPages.customers.depositPanel'

function useError() {
  const { t, i18n } = useTranslation()
  return (res: ApiResult<unknown>) => {
    if (res.ok) return true
    const key = `${p}.errors.${res.code}`
    toast.error(t(i18n.exists(key) ? (key as ParseKeys) : `${p}.errors.default`))
    return false
  }
}

/** 관리자 고객 상세의 예치금 패널: 내역, 입금·사용 등록, 거래 취소 */
export function DepositPanel({ accountId }: { accountId: string }) {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const ok = useError()
  const base = `/api/admin/accounts/${accountId}/deposit`
  const [page, setPage] = useState(1)
  const { data, isPending } = useQuery({
    queryKey: ['admin', 'deposit', accountId, page],
    queryFn: async () => {
      const res = await getJson<{ items: Tx[]; total: number }>(`${base}/transactions?period=all&page=${page}&pageSize=${PAGE_SIZE}`)
      if (!res.ok) throw new Error(res.code)
      return res.data
    },
    placeholderData: keepPreviousData,
  })
  const rows = data?.items ?? []
  const lastPage = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE))
  const reversed = new Set(rows.map((r) => r.reversalOf).filter(Boolean))

  // 등록 폼. requestKey는 성공할 때까지 같은 값을 써서 다시 눌러도 두 번 들어가지 않게 한다
  const [sign, setSign] = useState<1 | -1>(1)
  const [amount, setAmount] = useState('')
  const [text, setText] = useState('')
  const [date, setDate] = useState(today)
  const [orderCode, setOrderCode] = useState('')
  const [key, setKey] = useState(() => crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const value = amount.replaceAll(',', '').trim()
  const valid = /^(0|[1-9]\d{0,12})(\.\d{1,2})?$/.test(value) && Number(value) > 0 && text.trim() && date

  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] })
  const submit = async () => {
    setBusy(true)
    const res = await postJson(`${base}/transactions`, {
      amount: sign < 0 ? `-${value}` : value,
      description: text.trim(),
      occurredOn: date,
      ...(orderCode.trim() ? { orderCode: orderCode.trim() } : {}),
      requestKey: key,
    })
    setBusy(false)
    if (!ok(res)) return
    toast.success(t(`${p}.added`))
    setAmount('')
    setText('')
    setOrderCode('')
    setKey(crypto.randomUUID())
    setPage(1)
    await refresh()
  }

  // 취소 거래
  const [target, setTarget] = useState<Tx | null>(null)
  const [reason, setReason] = useState('')
  const [reverseDate, setReverseDate] = useState(today)
  const [reverseKey, setReverseKey] = useState(() => crypto.randomUUID())
  const reverse = async () => {
    if (!target) return
    setBusy(true)
    const res = await postJson(`${base}/transactions/${target.id}/reverse`, { description: reason.trim(), occurredOn: reverseDate, requestKey: reverseKey })
    setBusy(false)
    if (!ok(res)) return
    toast.success(t(`${p}.reversed`))
    setTarget(null)
    setReason('')
    setReverseKey(crypto.randomUUID())
    await refresh()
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
      {lastPage > 1 && (
        <div className="mt-2 flex items-center justify-center gap-3 text-sm">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('adminPages.customers.prev')}</Button>
          <span className="tabular-nums">{page} / {lastPage}</span>
          <Button size="sm" variant="outline" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>{t('adminPages.customers.next')}</Button>
        </div>
      )}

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
