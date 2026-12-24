import { zodResolver } from '@hookform/resolvers/zod'
import { useState, type ReactNode } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { FilterChips } from '@/components/filter-chips'
import { FieldError } from '@/components/form/field'
import { Pager } from '@/components/pager'
import { KindBadge } from '@/components/order/kind-badge'
import type { KindTab } from '@/components/order/kind-tabs'
import { ORDER_KINDS } from '@/components/order/steps'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { day, num } from '@/lib/format'
import { shortCode, totalQty, useOrder, useOrderActions, useOrderCounts, useOrders, type ApiOrder, type OrderDetail, type OrderQuery } from '@/lib/orders'
import { usePage } from '@/lib/hooks'
import { cn } from '@/lib/utils'
import { RequestTab } from '@/pages/customer/orders/tabs'
import { useManagers } from '../customers/data'
import { useFactoryChoices } from '../factories/data'
import { confirmSchema, type ConfirmForm } from '../schema'
import { panel } from '../styles'
import { FormPick, PageHead, StatusChips } from '../ui'
import { Attachments } from './attachments'
import { Submissions } from './submissions'
import { useSubmissionCount, type SubmissionStatus } from './submissions-data'

type Tab = 'waiting' | 'info_requested' | 'files'
const p = 'adminPages.incoming'
const PAGE_SIZE = 10


function Section({ title, children, className }: { title: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('space-y-3 border-t p-5', className)}>
      <h3 className="text-sm font-bold">{title}</h3>
      {children}
    </section>
  )
}

/** 메인·서브 담당, (생산) 공장, 고객 메시지 + 승인·추가 정보 요청·반려. 고객 답변을 기다리는 중에는 반려만 할 수 있다 (BE 규칙) */
function ConfirmBox({ order, onDone }: { order: OrderDetail; onDone: () => void }) {
  const { t } = useTranslation()
  const { command } = useOrderActions()
  const managers = useManagers().data ?? []
  const factories = useFactoryChoices()
  const { register, control, setValue, handleSubmit, formState: { errors, isSubmitting } } = useForm<ConfirmForm>({
    resolver: zodResolver(confirmSchema),
    defaultValues: { action: 'approve', managerId: order.managerId ?? '', assistantId: order.assistantId ?? '', factoryId: order.factoryId ?? 'ben', message: '' },
  })
  const main = useWatch({ control, name: 'managerId' })
  const waiting = order.status === 'needs_info'
  const people = managers.map((m) => ({ value: m.userId, label: m.name }))
  const factoryOptions = [{ value: 'ben', label: t(`${p}.ben`) }, ...factories.map((f) => ({ value: f.id, label: f.name }))]

  const submit = handleSubmit(async (f) => {
    const ok = await command(
      order,
      f.action === 'approve'
        ? {
            action: f.action,
            managerId: f.managerId,
            assistantId: f.assistantId || undefined,
            factoryId: order.kind === 'production' && f.factoryId !== 'ben' ? f.factoryId : undefined,
          }
        : { action: f.action, message: f.message },
    )
    if (!ok) return
    toast.success(t(`${p}.toasts.${f.action}`))
    onDone()
  })
  const run = (action: ConfirmForm['action']) => {
    setValue('action', action)
    submit()
  }

  return (
    <Section title={t(`${p}.confirm`)} className="bg-muted/30">
      {waiting && <p className="rounded-lg bg-warning-subtle px-3 py-2.5 text-[13px]">{t(`${p}.waitingReply`)}</p>}
      <div className={cn('grid gap-3 sm:grid-cols-3', waiting && 'hidden')}>
        <label className="space-y-1.5 text-xs text-muted-foreground">
          {t(`${p}.main`)}
          <FormPick control={control} name="managerId" label={t(`${p}.main`)} options={people} placeholder={t(`${p}.select`)} />
          <FieldError error={errors.managerId?.message} />
        </label>
        <label className="space-y-1.5 text-xs text-muted-foreground">
          {t(`${p}.sub`)}
          <FormPick control={control} name="assistantId" label={t(`${p}.sub`)} options={people.filter((x) => x.value !== main)} placeholder={t(`${p}.select`)} />
        </label>
        {order.kind === 'production' && (
          <label className="space-y-1.5 text-xs text-muted-foreground">
            {t(`${p}.assignFactory`)}
            <FormPick control={control} name="factoryId" label={t(`${p}.assignFactory`)} options={factoryOptions} />
          </label>
        )}
      </div>
      <label className="block space-y-1.5 text-xs text-muted-foreground">
        {t(`${p}.message`)}
        <Textarea rows={3} maxLength={500} {...register('message')} aria-invalid={!!errors.message} placeholder={t(`${p}.messagePlaceholder`)} />
        <FieldError error={errors.message?.message} />
      </label>
      <div className="flex flex-wrap gap-2 pt-1">
        {!waiting && (
          <Button
            variant="outline"
            disabled={isSubmitting}
            className="h-11 border-warning/50 bg-warning-subtle text-warning hover:bg-warning-soft"
            onClick={() => run('request_info')}
          >
            {t(`${p}.requestInfo`)}
          </Button>
        )}
        <Button variant="outline" disabled={isSubmitting} className="h-11" onClick={() => run('reject')}>
          {t(`${p}.reject`)}
        </Button>
        {!waiting && (
          <Button disabled={isSubmitting} className="ml-auto h-11 px-5 font-bold" onClick={() => run('approve')}>
            {t(`${p}.complete`)}
          </Button>
        )}
      </div>
    </Section>
  )
}

function Detail({ selected, rows, onDone }: { selected: ApiOrder; rows: ApiOrder[]; onDone: () => void }) {
  const { t } = useTranslation()
  // 불러오는 동안 비우면 화면이 짧아져 스크롤이 맨 위로 튄다. 새 오더가 오면 한 번에 바꾼다
  const { data: d } = useOrder(selected.id, true, true)
  const order = d ?? selected
  // 추가 정보 요청·고객 답변처럼 글이 있는 기록만
  const talk = d?.history.filter((e) => e.message) ?? []

  return (
    <article className={cn(panel, 'overflow-hidden')}>
      <header className="flex flex-wrap items-start justify-between gap-3 p-5">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <KindBadge kind={order.kind} />
            {t(`${p}.received`, { at: day(order.createdAt) })}
            <span title={order.orderCode}>· {shortCode(order.orderCode)}</span>
          </div>
          <h2 className="text-xl font-extrabold">{order.productName}</h2>
          <p className="text-[13px] text-muted-foreground">{rows.find((o) => o.accountId === order.accountId)?.customerName}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" nativeButton={false} render={<Link to={`/admin/customers/${order.accountId}`} />}>
            {t(`${p}.customerInfo`)}
          </Button>
          <Button variant="outline" size="sm" nativeButton={false} render={<Link to={`/admin/orders?customer=${order.accountId}`} />}>
            {t(`${p}.customerOrders`)}
          </Button>
        </div>
      </header>

      {d && (
        <>
          <Section title={t(`${p}.basic`)}>
            <RequestTab order={d} />
          </Section>
          {d.files.length > 0 && (
            <Section title={t(`${p}.fields.attach`)}>
              <Attachments orderId={d.id} files={d.files} />
            </Section>
          )}
          {talk.length > 0 && (
            <Section title={t(`${p}.talk`)}>
              <ul className="space-y-2">
                {talk.map((e) => (
                  <li key={e.id} className={cn('rounded-xl px-4 py-3 text-sm', e.action === 'reply' ? 'bg-primary-soft' : 'bg-muted/60')}>
                    <div className="mb-1 text-xs text-muted-foreground">
                      {t(`orderDetail.events.${e.action}`, { defaultValue: e.action, step: '' })} · {day(e.createdAt)}
                    </div>
                    <p className="whitespace-pre-line">{e.message}</p>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <ConfirmBox key={`${d.id}-${d.version}`} order={d} onDone={onDone} />
        </>
      )}
    </article>
  )
}

/** 신규 오더 확인: 왼쪽 접수 목록(검토·보완 중), 오른쪽 선택한 오더 확인·배정. "고객 양식 파일"은 엑셀로 일괄 등록한 접수 */
export default function IncomingOrders() {
  const { t } = useTranslation()
  const [tab, setTab] = useState<Tab>('waiting')
  const [kind, setKind] = useState<KindTab>('all')
  const [handled, setHandled] = useState<SubmissionStatus>('PENDING')
  const [selectedId, setSelectedId] = useState<string>()
  const [page, setPage] = usePage(tab, kind)
  const k = kind === 'all' ? undefined : kind
  const { data } = useOrders({ status: [tab === 'info_requested' ? 'needs_info' : 'pending'], kind: k, page, pageSize: PAGE_SIZE }, true)
  const rows = data?.items ?? []
  const selected = rows.find((o) => o.id === selectedId) ?? rows[0]

  const both: OrderQuery = { status: ['pending', 'needs_info'] }
  const counts = {
    all: useOrderCounts(both, true)?.all,
    production: useOrderCounts({ ...both, kind: 'production' }, true)?.all,
    purchase: useOrderCounts({ ...both, kind: 'purchase' }, true)?.all,
    logistics: useOrderCounts({ ...both, kind: 'logistics' }, true)?.all,
  }
  const submissions = { PENDING: useSubmissionCount('PENDING'), COMPLETED: useSubmissionCount('COMPLETED') }
  const tabs = [
    { value: 'waiting' as const, label: t(`${p}.tabs.waiting`), count: useOrderCounts({ status: ['pending'], kind: k }, true)?.all },
    { value: 'info_requested' as const, label: t(`${p}.tabs.info_requested`), count: useOrderCounts({ status: ['needs_info'], kind: k }, true)?.all },
    { value: 'files' as const, label: t(`${p}.tabs.files`), count: submissions.PENDING },
  ]

  return (
    <div>
      <PageHead crumb={t(`${p}.crumb`)} title={t(`${p}.title`)} desc={t(`${p}.desc`)} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {/* 시안: 종류는 남색 채움 칩, 상태는 파란 둥근 칩 */}
        {tab === 'files' ? (
          <FilterChips
            options={(['PENDING', 'COMPLETED'] as const).map((s) => ({ value: s, label: t(`${p}.submissions.status.${s}`), count: submissions[s] }))}
            value={handled}
            onChange={setHandled}
          />
        ) : (
          <FilterChips
            options={(['all', ...ORDER_KINDS] as const).map((k) => ({
              value: k,
              label: t(`adminPages.orders.kinds.${k}`),
              count: counts[k],
            }))}
            value={kind}
            onChange={setKind}
          />
        )}
        <StatusChips options={tabs} value={tab} onChange={setTab} />
      </div>

      {tab === 'files' ? (
        <Submissions status={handled} />
      ) : rows.length === 0 ? (
        <p className={cn(panel, 'py-16 text-center text-sm text-muted-foreground')}>{t(`${p}.empty`)}</p>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
          <div className="space-y-3">
          <ul className="space-y-2.5">
            {rows.map((o) => {
              const qty = totalQty(o)
              return (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(o.id)}
                    className={cn(panel, 'w-full space-y-2 p-4 text-left transition-shadow hover:shadow-md', selected?.id === o.id && 'ring-2 ring-primary')}
                  >
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <KindBadge kind={o.kind} />
                      {day(o.createdAt)}
                    </div>
                    <div className="truncate font-bold">{o.productName}</div>
                    <div className="truncate text-[13px] text-muted-foreground">
                      {[o.customerName, qty && t(`${p}.qtyTotal`, { count: num(qty) })].filter(Boolean).join(' · ')}
                    </div>
                    <div className="flex items-center justify-between pt-1 text-xs">
                      <span className="text-muted-foreground">{o.details.dueDate && t(`${p}.due`, { date: day(o.details.dueDate) })}</span>
                      <span className={cn('flex items-center gap-1.5 font-semibold', o.status === 'needs_info' ? 'text-violet-600' : 'text-destructive')}>
                        <span className={cn('size-1.5 rounded-full', o.status === 'needs_info' ? 'bg-violet-500' : 'bg-destructive')} />
                        {t(`${p}.states.${o.status === 'needs_info' ? 'info_requested' : 'unchecked'}`)}
                      </span>
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>
          <Pager page={page} total={data?.total ?? 0} pageSize={PAGE_SIZE} onChange={(n) => { setPage(n); setSelectedId(undefined) }} />
          </div>
          {/* 아래쪽 카드를 눌러도 상세가 바로 보이게 따라온다 */}
          <div className="min-w-0 lg:sticky lg:top-20">{selected && <Detail selected={selected} rows={rows} onDone={() => setSelectedId(undefined)} />}</div>
        </div>
      )}
    </div>
  )
}
