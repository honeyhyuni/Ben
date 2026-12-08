import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cny, day, signed } from '@/lib/format'
import { cn } from '@/lib/utils'
import { panel } from '../styles'
import { PageHead, Panel } from '../ui'
import { useDepositActions, useRequests } from './data'

const p = 'adminPages.deposit.approvals'

/** 승인 대기 (수퍼관리자 전용): 등록된 예치금 요청을 승인·반려한다. 승인해야 고객 잔액에 들어간다 */
export default function DepositApprovals() {
  const { t } = useTranslation()
  // 한 번에 처리할 수 있는 최대 100건을 받아 화면에 보이는 것만 승인한다 (나중에 생긴 요청은 묵시적으로 승인하지 않는다)
  const { data, isPending } = useRequests({ status: 'PENDING', pageSize: 100 })
  const pending = data?.items ?? []
  const total = data?.total ?? 0
  const { approve, reject } = useDepositActions()
  const [checked, setChecked] = useState<string[]>([])
  const [currentId, setCurrentId] = useState<string>()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const current = pending.find((e) => e.id === currentId) ?? pending[0]
  const live = checked.filter((id) => pending.some((e) => e.id === id))

  const doApprove = async (ids: string[]) => {
    if (!ids.length) return
    setBusy(true)
    const ok = await approve(ids)
    setBusy(false)
    if (!ok) return
    setChecked((l) => l.filter((id) => !ids.includes(id)))
    toast.success(t(`${p}.approvedToast`, { count: ids.length }))
  }
  const doReject = async () => {
    if (!current) return
    if (!reason.trim()) return toast.error(t(`${p}.reasonRequired`))
    setBusy(true)
    const ok = await reject([current.id], reason.trim())
    setBusy(false)
    if (!ok) return
    setReason('')
    toast.success(t(`${p}.rejectedToast`))
  }

  return (
    <>
      <PageHead
        title={<>{t(`${p}.title`)} <span className="text-warning">{total}</span></>}
        desc={t(`${p}.desc`)}
        actions={
          <>
            <Button variant="outline" disabled={!live.length || busy} onClick={() => doApprove(live)}>{t(`${p}.approveSelected`, { count: live.length })}</Button>
            <Button className="bg-foreground text-background hover:bg-foreground/90" disabled={!pending.length || busy} onClick={() => doApprove(pending.map((e) => e.id))}>
              {t(`${p}.approveAll`, { count: pending.length })}
            </Button>
          </>
        }
      />
      {total > pending.length && <p className="mb-3 text-xs text-muted-foreground">{t(`${p}.more`, { shown: pending.length, total })}</p>}
      {pending.length === 0 ? (
        <p className={cn(panel, 'py-16 text-center text-sm text-muted-foreground')}>{t(isPending ? 'adminPages.deposit.loading' : `${p}.empty`)}</p>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
          <section className={cn(panel, 'overflow-hidden')}>
            <div className="flex items-center justify-between border-b px-5 py-4">
              <h2 className="font-bold">{t(`${p}.list`)}</h2>
              <span className="text-xs text-muted-foreground">
                {t(`${p}.listSummary`, { in: pending.filter((e) => Number(e.amount) > 0).length, use: pending.filter((e) => Number(e.amount) < 0).length })}
              </span>
            </div>
            <ul className="divide-y divide-divider">
              {pending.map((e) => {
                const amount = Number(e.amount)
                const isCurrent = current?.id === e.id
                return (
                  <li key={e.id} className={cn('flex items-center gap-4 px-5 py-4', isCurrent && 'bg-primary-soft/40 shadow-[inset_3px_0_0_var(--primary)]')}>
                    <input
                      type="checkbox"
                      aria-label={`${e.customerName} ${e.description}`}
                      checked={checked.includes(e.id)}
                      onChange={(ev) => setChecked((l) => (ev.target.checked ? [...l, e.id] : l.filter((x) => x !== e.id)))}
                      className="size-4 accent-primary"
                    />
                    <button type="button" onClick={() => setCurrentId(e.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <Badge variant={amount > 0 ? 'info' : 'danger'}>{t(`adminPages.deposit.types.${amount > 0 ? 'in' : 'use'}`)}</Badge>
                          {e.reversalOf && <Badge variant="neutral">{t('adminPages.deposit.reversal')}</Badge>}
                          <b className="truncate">{e.customerName}</b>
                        </div>
                        <div className="truncate text-[13px] text-muted-foreground">{[e.description, e.orderCode].filter(Boolean).join(' · ')}</div>
                        <div className="text-xs text-subtle-foreground">{t(`${p}.enteredBy`, { name: e.createdByName, at: day(e.createdAt) })}</div>
                      </div>
                      <div className={cn('text-right text-lg font-bold tabular-nums', amount > 0 ? 'text-primary' : 'text-destructive')}>
                        {signed(amount)}
                        <div className="text-xs font-normal text-muted-foreground">{t('adminPages.yuanUnit')}</div>
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>

          {current && (
            <Panel title={<>{t(`${p}.detail`)} <Badge variant="warning">{t('adminPages.deposit.states.pending')}</Badge></>}>
              <dl className="divide-y divide-divider text-sm">
                {[
                  [t(`${p}.rows.customer`), current.customerName],
                  [t(`${p}.rows.text`), current.description],
                  [t(`${p}.rows.amount`), `${signed(Number(current.amount))} ${t('adminPages.yuanUnit')}`],
                  [t(`${p}.rows.date`), day(current.occurredOn)],
                  [t(`${p}.rows.order`), current.orderCode ?? '-'],
                  [t(`${p}.rows.entered`), `${current.createdByName} · ${day(current.createdAt)}`],
                ].map(([l, v], i) => (
                  <div key={l} className="flex gap-4 py-2.5">
                    <dt className="w-20 shrink-0 text-muted-foreground">{l}</dt>
                    <dd className={cn('min-w-0 break-words', i === 2 && (Number(current.amount) > 0 ? 'font-bold text-primary' : 'font-bold text-destructive'))}>{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-4 flex items-center justify-around rounded-xl bg-muted/60 py-4 text-center">
                <div>
                  <div className="text-xs text-muted-foreground">{t(`${p}.now`)}</div>
                  <div className="text-xl font-bold tabular-nums">{cny(Number(current.currentBalance))}</div>
                </div>
                <span className="text-muted-foreground">→</span>
                <div>
                  <div className="text-xs text-muted-foreground">{t(`${p}.after`)}</div>
                  <div className={cn('text-xl font-bold tabular-nums', Number(current.projectedBalance) < 0 && 'text-destructive')}>{cny(Number(current.projectedBalance))}</div>
                </div>
              </div>
              <p className="mt-2 text-center text-[11px] text-muted-foreground">{t(`${p}.afterNote`)}</p>
              <label className="mt-4 block space-y-1.5 text-[13px] font-semibold">
                <span>
                  {t(`${p}.reason`)} <span className="font-normal text-muted-foreground">{t(`${p}.reasonHint`)}</span>
                </span>
                <Textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t(`${p}.reasonPlaceholder`)} />
              </label>
              <div className="mt-4 grid grid-cols-[1fr_1.5fr] gap-2">
                <Button variant="outline" className="h-12 border-destructive/40 text-destructive hover:text-destructive" disabled={busy} onClick={doReject}>{t(`${p}.reject`)}</Button>
                <Button className="h-12 bg-foreground font-bold text-background hover:bg-foreground/90" disabled={busy} onClick={() => doApprove([current.id])}>{t(`${p}.approve`)}</Button>
              </div>
            </Panel>
          )}
        </div>
      )}
    </>
  )
}
