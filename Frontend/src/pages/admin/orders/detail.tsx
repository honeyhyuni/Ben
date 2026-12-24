import { zodResolver } from '@hookform/resolvers/zod'
import { Check } from 'lucide-react'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import { FormDate } from '@/components/form/date-input'
import { FieldError } from '@/components/form/field'
import { KindBadge } from '@/components/order/kind-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { day, kstDate, num } from '@/lib/format'
import { badgeOf, canEdit, factoryLabel, shortCode, totalQty, useOrder, useOrderActions, type AdminCommand, type OrderDetail } from '@/lib/orders'
import { cn } from '@/lib/utils'
import { RequestTab } from '@/pages/customer/orders/tabs'
import { useCustomerNames, useManagers } from '../customers/data'
import { assignSchema, qcSchema, quoteSchema, shipDateSchema } from '../schema'
import { panel } from '../styles'
import { FormPick, Panel } from '../ui'
import { Amounts } from './amounts'
import { Attachments } from './attachments'
import { BenFiles } from './ben-files'
import { Checklist } from './checklist'
import { beforeOutbound, canRevert, checklistOf, useAdvance, useRejectRestore, useRevert } from './revert'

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
          const date = finished || i <= order.step ? enteredAt(s) : undefined // 되돌린 단계의 지난 날짜는 안 보인다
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

type Run = (cmd: AdminCommand, done: string) => Promise<unknown>

/** 견적 금액 (양산 단계) */
function QuoteForm({ order, run, missing }: { order: OrderDetail; run: Run; missing?: string }) {
  const { t } = useTranslation()
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(quoteSchema), defaultValues: { quote: order.quoteCny ?? '' } })
  const error = errors.quote?.message ?? missing
  return (
    <form noValidate onSubmit={handleSubmit((f) => run({ action: 'quote', quoteCny: f.quote }, t(`${p}.toasts.quote`)))}>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex-1 space-y-1.5 text-xs text-muted-foreground">
          {t(`${p}.quote`)}
          <Input inputMode="decimal" className="h-10 text-right tabular-nums" {...register('quote')} aria-invalid={!!error} />
        </label>
        <Button type="submit" className="h-10">{t('adminPages.save')}</Button>
      </div>
      <FieldError error={error} className="mt-1.5" />
    </form>
  )
}

/** 출고 예정일. 비우면 예정일을 지운다 */
function ShipDateForm({ order, run, missing }: { order: OrderDetail; run: Run; missing?: string }) {
  const { t } = useTranslation()
  const { control, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(shipDateSchema), defaultValues: { shipDate: order.shipDate ?? '' } })
  const error = errors.shipDate?.message ?? missing
  return (
    <form noValidate onSubmit={handleSubmit((f) => run({ action: 'schedule', shipDate: f.shipDate || null }, t(`${p}.toasts.schedule`)))}>
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex-1 space-y-1.5 text-xs text-muted-foreground">
          <label htmlFor="ship-date">{t(`${p}.shipDate`)}</label>
          <FormDate id="ship-date" control={control} name="shipDate" label={t(`${p}.shipDate`)} min={kstDate()} clearable invalid={!!error} />
        </div>
        <Button type="submit" variant="outline" className="h-10">{t('adminPages.save')}</Button>
      </div>
      <FieldError error={error} className="mt-1.5" />
    </form>
  )
}

/** 고객에게 검품 확인 요청 */
function QcForm({ run }: { run: Run }) {
  const { t } = useTranslation()
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(qcSchema), defaultValues: { message: '' } })
  return (
    <form noValidate className="space-y-2" onSubmit={handleSubmit((f) => run({ action: 'request_qc', message: f.message }, t(`${p}.toasts.request_qc`)))}>
      <label className="block space-y-1.5 text-xs text-muted-foreground">
        {t(`${p}.qcRequest`)}
        <Textarea rows={3} maxLength={500} placeholder={t(`${p}.qcPlaceholder`)} {...register('message')} aria-invalid={!!errors.message} />
      </label>
      <FieldError error={errors.message?.message} />
      <Button type="submit" variant="outline" className="w-full">{t(`${p}.qcSend`)}</Button>
    </form>
  )
}

/** 진행 중 액션: 견적(양산), 출고 예정일, 검품 확인 요청. BE가 허용하는 단계에서만 보인다 */
function Actions({ order, run, missing }: { order: OrderDetail; run: Run; missing: Record<string, string> }) {
  const { t } = useTranslation()
  return (
    <Panel title={t(`${p}.actions`)}>
      <div className="space-y-4">
        {order.stage === 'mass' && <QuoteForm order={order} run={run} missing={missing.quoteCny} />}
        {!['customs', 'delivery'].includes(order.stage) && <ShipDateForm order={order} run={run} missing={missing.shipDate} />}
        {['inspection', 'check'].includes(order.stage) && !order.qcRequested && <QcForm run={run} />}
        {order.qcRequested && <p className="rounded-lg bg-warning-subtle px-3 py-2.5 text-[13px]">{t(`${p}.qcWaiting`)}</p>}
      </div>
    </Panel>
  )
}

/** 메인·서브 담당 변경 (assign) */
function Managers({ order, run }: { order: OrderDetail; run: Run }) {
  const { t } = useTranslation()
  const managers = useManagers().data ?? []
  const { control, handleSubmit, formState: { errors, isDirty } } = useForm({
    resolver: zodResolver(assignSchema),
    defaultValues: { managerId: order.managerId ?? '', assistantId: order.assistantId ?? '' },
  })
  const main = useWatch({ control, name: 'managerId' })
  const people = managers.map((m) => ({ value: m.userId, label: m.name }))
  return (
    <Panel title={t(`${p}.managers`)} action={<span className="text-xs text-muted-foreground">{t(`${p}.managerHint`)}</span>}>
      <form noValidate onSubmit={handleSubmit((f) => run({ action: 'assign', managerId: f.managerId, assistantId: f.assistantId || null }, t(`${p}.toasts.assign`)))}>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1.5 text-xs text-muted-foreground">
            {t('adminPages.incoming.main')}
            <FormPick control={control} name="managerId" label={t('adminPages.incoming.main')} options={people} placeholder={t('adminPages.incoming.select')} />
            <FieldError error={errors.managerId?.message} />
          </label>
          <label className="space-y-1.5 text-xs text-muted-foreground">
            {t('adminPages.incoming.sub')}
            <FormPick control={control} name="assistantId" label={t('adminPages.incoming.sub')} options={people.filter((x) => x.value !== main)} placeholder={t('adminPages.incoming.select')} />
          </label>
        </div>
        {isDirty && <Button type="submit" className="mt-3 w-full">{t('adminPages.save')}</Button>}
      </form>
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
  // 넘기기에서 빠졌다고 나온 칸. 저장해서 오더 버전이 바뀌면 사라진다
  const [blocked, setBlocked] = useState<{ version: number; errors: Record<string, string> }>()
  const advance = useAdvance((o, errors) => setBlocked({ version: o.version, errors }))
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
  const customerFiles = order.files.filter((f) => f.uploadedBy === 'CUSTOMER')
  const left = beforeOutbound(order) ? checklistOf(order).filter((i) => !i.done).length : 0
  const last = order.step === order.steps.length - 1
  const next = last ? t('adminPages.orders.completeStep') : t(`adminPages.steps.${order.steps[order.step + 1]}`)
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
                  {t(`${p}.meta.factory`)} {factoryLabel(order.details.factory ?? order.details.supplier)}
                </span>
              )}
              {order.details.dueDate && <span>{t(`${p}.meta.due`, { date: day(order.details.dueDate) })}</span>}
              <span>{t(`${p}.meta.managers`, { main: nameOf(order.managerId) ?? '-', sub: nameOf(order.assistantId) ?? '-' })}</span>
            </div>
          </div>
          {(active || order.status === 'rejected') && (
            <div className="space-y-1.5">
              <div className="flex gap-2">
                <Button variant="outline" className={cn(active && 'text-destructive')} onClick={() => rejectRestore(order)}>
                  {t(`adminPages.orders.${active ? 'reject' : 'restore'}`)}
                </Button>
                {canRevert(order) && (
                  <Button variant="outline" onClick={() => revert(order)}>
                    {t(`${p}.prevStep`, { step: t(`adminPages.steps.${order.steps[order.step - 1]}`) })}
                  </Button>
                )}
                {active && <Button onClick={() => advance(order)}>{last ? t('adminPages.orders.completeStep') : t(`${p}.nextStep`, { step: next })}</Button>}
              </div>
              {left > 0 && <p className="text-right text-xs text-warning">{t(`${p}.checklist.left`, { count: left })}</p>}
            </div>
          )}
        </div>
        <Timeline order={order} delayed={badge === 'delayed'} />
      </section>

      {beforeOutbound(order) && <Checklist order={order} />}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          <Panel
            title={t(`${p}.request`)}
            action={canEdit(order, true) && <Link to={`/admin/orders/${order.id}/edit`} className="text-[13px] font-semibold text-primary hover:underline">{t('common.edit')} ›</Link>}
          >
            <RequestTab order={order} />
          </Panel>
          <Panel title={t(`${p}.files`)}>
            {customerFiles.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">{t(`${p}.noFiles`)}</p>
            ) : (
              <Attachments orderId={order.id} files={customerFiles} />
            )}
          </Panel>
          <BenFiles order={order} />
          <Panel title={t(order.kind === 'production' ? `${p}.amounts.title` : `${p}.amount`)} action={<Link to="/admin/deposit" className="text-[13px] font-semibold text-primary hover:underline">{t(`${p}.depositLink`)} ›</Link>}>
            {order.kind === 'production' ? (
              <Amounts key={JSON.stringify(order.management?.amounts)} order={order} />
            ) : (
              <div className="flex items-center justify-between">
                <b>{t(`${p}.total`)}</b>
                <span className="text-2xl font-extrabold tabular-nums">{amount ? `${Number(amount).toLocaleString('ko-KR')} ${t('adminPages.yuanUnit')}` : t('adminPages.tbd')}</span>
              </div>
            )}
          </Panel>
        </div>

        <div className="space-y-4">
          {active && <Actions key={order.version} order={order} run={run} missing={blocked?.version === order.version ? blocked.errors : {}} />}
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
                      {[nameOf(e.actorId) ?? (['create', 'reply', 'customer_edit', 'delete_attachment'].includes(e.action) ? customerName : undefined), day(e.createdAt)].filter(Boolean).join(' · ')}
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
