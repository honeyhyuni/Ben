import { Check, Download } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import { KindBadge } from '@/components/order/kind-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { download } from '@/lib/download'
import { day, num } from '@/lib/format'
import { badgeOf, fileUrl, shortCode, totalQty, useOrder, useOrderActions, type AdminCommand, type OrderDetail } from '@/lib/orders'
import { cn } from '@/lib/utils'
import { RequestTab } from '@/pages/customer/orders/tabs'
import { useCustomerNames, useManagers } from '../customers/data'
import { panel } from '../styles'
import { Panel, Pick } from '../ui'
import { canRevert, useRejectRestore, useRevert } from './revert'

const p = 'adminPages.orderDetail'

/** 단계 타임라인. 날짜는 그 단계에 들어선 기록에서 */
function Timeline({ order, delayed }: { order: OrderDetail; delayed: boolean }) {
  const { t } = useTranslation()
  const finished = order.status === 'completed'
  const enteredAt = (stage: string) => order.history.find((e) => e.stage === stage)?.createdAt
  return (
    <div className="overflow-x-auto pb-1">
      <ol className="flex min-w-[560px]">
        {order.steps.map((s, i) => {
          const done = finished || i < order.step
          const current = !finished && order.status === 'active' && i === order.step
          const date = enteredAt(s)
          return (
            <li key={s} className="relative flex flex-1 flex-col items-center gap-1.5">
              {i < order.steps.length - 1 && <span aria-hidden className={cn('absolute top-[11px] left-1/2 h-0.5 w-full', done ? 'bg-primary' : 'bg-border')} />}
              <span
                className={cn(
                  'relative flex size-6 items-center justify-center rounded-full border-2',
                  done && 'border-primary bg-primary',
                  current && (delayed ? 'border-destructive bg-card' : 'border-primary bg-card'),
                  !done && !current && 'border-border bg-card',
                )}
              >
                {done && <Check className="size-3.5 text-white" strokeWidth={3} />}
                {current && <span className={cn('size-2.5 rounded-full', delayed ? 'bg-destructive' : 'bg-primary')} />}
              </span>
              <span className={cn('text-xs', current ? 'font-bold text-primary' : 'text-foreground')}>{t(`adminPages.steps.${s}`)}</span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {current ? t(`${p}.inProgress`) : date ? day(date) : s === 'outbound' && order.shipDate ? t(`${p}.planned`, { date: day(order.shipDate) }) : '-'}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** 진행 중 액션: 견적(양산), 출고 예정일, 검품 확인 요청. BE가 허용하는 단계에서만 보인다 */
function Actions({ order, run }: { order: OrderDetail; run: (cmd: AdminCommand, done: string) => Promise<unknown> }) {
  const { t } = useTranslation()
  const canQuote = order.stage === 'mass'
  const canSchedule = !['customs', 'delivery'].includes(order.stage)
  const canQc = ['inspection', 'check'].includes(order.stage) && !order.qcRequested
  const value = (e: FormEvent<HTMLFormElement>, name: string) => {
    e.preventDefault()
    return String(new FormData(e.currentTarget).get(name) ?? '').trim()
  }

  return (
    <Panel title={t(`${p}.actions`)}>
      <div className="space-y-4">
        {canQuote && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              const v = value(e, 'quote')
              if (v) run({ action: 'quote', quoteCny: v }, t(`${p}.toasts.quote`))
            }}
          >
            <label className="flex-1 space-y-1.5 text-xs text-muted-foreground">
              {t(`${p}.quote`)}
              <Input name="quote" inputMode="decimal" pattern="\d+(\.\d{1,2})?" defaultValue={order.quoteCny ?? ''} className="h-10 text-right tabular-nums" />
            </label>
            <Button type="submit" className="h-10">{t('adminPages.save')}</Button>
          </form>
        )}
        {canSchedule && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => run({ action: 'schedule', shipDate: value(e, 'shipDate') || null }, t(`${p}.toasts.schedule`))}
          >
            <label className="flex-1 space-y-1.5 text-xs text-muted-foreground">
              {t(`${p}.shipDate`)}
              <Input name="shipDate" type="date" defaultValue={order.shipDate ?? ''} className="h-10" />
            </label>
            <Button type="submit" variant="outline" className="h-10">{t('adminPages.save')}</Button>
          </form>
        )}
        {canQc && (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              const v = value(e, 'qc')
              if (v) run({ action: 'request_qc', message: v }, t(`${p}.toasts.request_qc`))
            }}
          >
            <label className="block space-y-1.5 text-xs text-muted-foreground">
              {t(`${p}.qcRequest`)}
              <Textarea name="qc" rows={3} required maxLength={500} placeholder={t(`${p}.qcPlaceholder`)} />
            </label>
            <Button type="submit" variant="outline" className="w-full">{t(`${p}.qcSend`)}</Button>
          </form>
        )}
        {order.qcRequested && <p className="rounded-lg bg-warning-subtle px-3 py-2.5 text-[13px]">{t(`${p}.qcWaiting`)}</p>}
      </div>
    </Panel>
  )
}

/** 메인·서브 담당 변경 (assign) */
function Managers({ order, run }: { order: OrderDetail; run: (cmd: AdminCommand, done: string) => Promise<unknown> }) {
  const { t } = useTranslation()
  const managers = useManagers().data ?? []
  const [main, setMain] = useState<string | null>(order.managerId ?? null)
  const [sub, setSub] = useState<string | null>(order.assistantId ?? null)
  const people = managers.map((m) => ({ value: m.userId, label: m.name }))
  const changed = main !== (order.managerId ?? null) || sub !== (order.assistantId ?? null)
  return (
    <Panel title={t(`${p}.managers`)} action={<span className="text-xs text-muted-foreground">{t(`${p}.managerHint`)}</span>}>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1.5 text-xs text-muted-foreground">
          {t('adminPages.incoming.main')}
          <Pick label={t('adminPages.incoming.main')} value={main} onChange={setMain} options={people} placeholder={t('adminPages.incoming.select')} />
        </label>
        <label className="space-y-1.5 text-xs text-muted-foreground">
          {t('adminPages.incoming.sub')}
          <Pick label={t('adminPages.incoming.sub')} value={sub} onChange={setSub} options={people.filter((x) => x.value !== main)} placeholder={t('adminPages.incoming.select')} />
        </label>
      </div>
      {changed && main && (
        <Button className="mt-3 w-full" onClick={() => run({ action: 'assign', managerId: main, assistantId: sub || null }, t(`${p}.toasts.assign`))}>
          {t('adminPages.save')}
        </Button>
      )}
    </Panel>
  )
}

/** 관리자 주문 상세: 단계, 진행 액션, 요청 내용, 첨부, 금액, 담당자, 활동 기록 */
export default function AdminOrderDetail() {
  const { t } = useTranslation()
  const { data: order, isPending } = useOrder(useParams().id, true)
  const { command } = useOrderActions()
  const managers = useManagers().data ?? []
  const nameOf = (id: string | null | undefined) => managers.find((m) => m.userId === id)?.name
  const customerOf = useCustomerNames()
  const revert = useRevert()
  const rejectRestore = useRejectRestore()

  if (!order) {
    return (
      <div className="space-y-4">
        <Link to="/admin/orders" className="text-[13px] text-muted-foreground hover:text-foreground">← {t(`${p}.back`)}</Link>
        {!isPending && <p className={cn(panel, 'py-16 text-center text-sm text-muted-foreground')}>{t(`${p}.notFound`)}</p>}
      </div>
    )
  }

  const run = async (cmd: AdminCommand, done: string) => {
    if (await command(order, cmd)) toast.success(done)
  }
  const badge = badgeOf(order)
  const active = order.status === 'active'
  const last = order.step === order.steps.length - 1
  const next = last ? t('adminPages.orders.completeStep') : t(`adminPages.steps.${order.steps[order.step + 1]}`)
  const advance = () => {
    if (!confirm(t('adminPages.orders.advanceConfirm', { id: shortCode(order.orderCode), step: next }))) return
    run({ action: last ? 'complete' : 'advance' }, t(`adminPages.orders.${last ? 'completed' : 'stepChanged'}`, { id: shortCode(order.orderCode), step: next }))
  }
  const qty = order.purchase ? order.purchase.items.reduce((s, i) => s + i.quantity, 0) : totalQty(order)
  const amount = order.quoteCny ?? order.purchase?.total
  // 상세 응답에는 고객사명이 없어 고객 목록에서 찾는다
  const customerName = order.customerName ?? customerOf(order.accountId!)

  return (
    <div className="space-y-4">
      <Link to="/admin/orders" className="text-[13px] text-muted-foreground hover:text-foreground">← {t(`${p}.back`)}</Link>

      <section className={cn(panel, 'space-y-5 p-6')}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <KindBadge kind={order.kind} />
              <h1 className="text-2xl font-extrabold tabular-nums" title={order.orderCode}>{shortCode(order.orderCode)}</h1>
              <Badge variant={badge === 'delayed' || badge === 'rejected' ? 'danger' : badge === 'needs_check' ? 'warning' : 'success'}>{t(`order.status.${badge}`)}</Badge>
              {active && <Badge variant="info">{t('adminPages.stepNow', { step: t(`adminPages.steps.${order.stage}`) })}</Badge>}
            </div>
            <div className="font-semibold">
              {order.productName} {qty ? t('units.pcs', { qty: num(qty) }) : ''}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
              <span>
                {t(`${p}.meta.customer`)}{' '}
                <Link to={`/admin/customers/${order.accountId}`} className="font-semibold text-primary hover:underline">{customerName}</Link>
              </span>
              {(order.details.factory ?? order.details.supplier) && (
                <span>
                  {t(`${p}.meta.factory`)} {order.details.factory ?? order.details.supplier}
                </span>
              )}
              {order.details.dueDate && <span>{t(`${p}.meta.due`, { date: day(order.details.dueDate) })}</span>}
              <span>{t(`${p}.meta.managers`, { main: nameOf(order.managerId) ?? '-', sub: nameOf(order.assistantId) ?? '-' })}</span>
            </div>
          </div>
          {(active || order.status === 'rejected') && (
            <div className="flex gap-2">
              <Button variant="outline" className={cn(active && 'text-destructive')} onClick={() => rejectRestore(order)}>
                {t(`adminPages.orders.${active ? 'reject' : 'restore'}`)}
              </Button>
              {canRevert(order) && (
                <Button variant="outline" onClick={() => revert(order)}>
                  {t(`${p}.prevStep`, { step: t(`adminPages.steps.${order.steps[order.step - 1]}`) })}
                </Button>
              )}
              {active && <Button onClick={advance}>{last ? t('adminPages.orders.completeStep') : t(`${p}.nextStep`, { step: next })}</Button>}
            </div>
          )}
        </div>
        <Timeline order={order} delayed={badge === 'delayed'} />
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          <Panel title={t(`${p}.request`)}>
            <RequestTab order={order} />
          </Panel>
          <Panel title={t(`${p}.files`)}>
            {order.files.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">{t(`${p}.noFiles`)}</p>
            ) : (
              <ul className="divide-y divide-divider rounded-xl border">
                {order.files.map((f) => (
                  <li key={f.id} className="flex items-center gap-2 px-4 py-2.5 text-sm">
                    <span className="min-w-0 flex-1 truncate">{f.name}</span>
                    <Button variant="outline" size="sm" onClick={() => download(fileUrl(order.id, f.id, true))}>
                      <Download /> {t('adminPages.download')}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title={t(`${p}.amount`)} action={<Link to="/admin/deposit" className="text-[13px] font-semibold text-primary hover:underline">{t(`${p}.depositLink`)} ›</Link>}>
            <div className="flex items-center justify-between">
              <b>{t(`${p}.total`)}</b>
              <span className="text-2xl font-extrabold tabular-nums">{amount ? `${Number(amount).toLocaleString('ko-KR')} ${t('adminPages.yuanUnit')}` : t('adminPages.tbd')}</span>
            </div>
          </Panel>
        </div>

        <div className="space-y-4">
          {active && <Actions key={order.version} order={order} run={run} />}
          <Managers key={`m${order.version}`} order={order} run={run} />
          <Panel title={t(`${p}.activity`)}>
            <ol className="space-y-4">
              {order.history.toReversed().map((e) => (
                <li key={e.id} className="flex gap-3">
                  <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', e.action === 'reject' ? 'bg-destructive' : 'bg-primary')} />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold">{t(`orderDetail.events.${e.action}`, { defaultValue: e.action, step: t(`adminPages.steps.${e.stage}`) })}</div>
                    {e.message && <p className="text-[13px] whitespace-pre-line">{e.message}</p>}
                    <div className="text-xs text-muted-foreground">
                      {[nameOf(e.actorId) ?? (e.action === 'reply' || e.action === 'create' ? customerName : undefined), day(e.createdAt)].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>
    </div>
  )
}
