import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { FilterChips } from '@/components/filter-chips'
import { KindBadge } from '@/components/order/kind-badge'
import type { KindTab } from '@/components/order/kind-tabs'
import { ORDER_KINDS } from '@/components/order/steps'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { getJson, must } from '@/lib/api'
import { download } from '@/lib/download'
import { day, num } from '@/lib/format'
import { fileUrl, shortCode, totalQty, useOrder, useOrderActions, useOrders, type ApiOrder, type OrderDetail } from '@/lib/orders'
import { cn } from '@/lib/utils'
import { RequestTab } from '@/pages/customer/orders/tabs'
import { useManagers } from '../customers/data'
import type { AdminFactory } from '../factories/data'
import { panel } from '../styles'
import { PageHead, Pick, StatusChips } from '../ui'

type Tab = 'waiting' | 'info_requested'
const p = 'adminPages.incoming'

// ponytail: 공장 선택지는 앞 100곳만. 넘으면 검색형 선택으로 바꾼다
const useFactoryChoices = () =>
  useQuery({
    queryKey: ['admin', 'factories', 'choices'],
    queryFn: async () => (await must(getJson<{ items: AdminFactory[] }>('/api/admin/factories?status=ACTIVE&pageSize=100'))).items,
  }).data ?? []

function Section({ title, children, className }: { title: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('space-y-3 border-t p-5', className)}>
      <h3 className="text-sm font-bold">{title}</h3>
      {children}
    </section>
  )
}

/** 메인·서브 담당, (생산) 공장, 고객 메시지 + 승인·보완 요청·반려 */
function ConfirmBox({ order, onDone }: { order: OrderDetail; onDone: () => void }) {
  const { t } = useTranslation()
  const { command } = useOrderActions()
  const managers = useManagers().data ?? []
  const factories = useFactoryChoices()
  const [main, setMain] = useState<string | null>(order.managerId ?? null)
  const [sub, setSub] = useState<string | null>(order.assistantId ?? null)
  const [factory, setFactory] = useState<string>(order.factoryId ?? 'ben')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const people = managers.map((m) => ({ value: m.userId, label: m.name }))
  const factoryOptions = [{ value: 'ben', label: t(`${p}.ben`) }, ...factories.map((f) => ({ value: f.id, label: f.name }))]

  const run = async (action: 'approve' | 'request_info' | 'reject') => {
    if (action === 'approve' && !main) return toast.error(t(`${p}.mainRequired`))
    if (action !== 'approve' && !message.trim()) return toast.error(t(`${p}.messageRequired`))
    setBusy(true)
    const ok = await command(
      order,
      action === 'approve'
        ? {
            action,
            managerId: main!,
            assistantId: sub || undefined,
            factoryId: order.kind === 'production' && factory !== 'ben' ? factory : undefined,
          }
        : { action, message: message.trim() },
    )
    setBusy(false)
    if (!ok) return
    toast.success(t(`${p}.toasts.${action}`))
    onDone()
  }

  return (
    <Section title={t(`${p}.confirm`)} className="bg-muted/30">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1.5 text-xs text-muted-foreground">
          {t(`${p}.main`)}
          <Pick label={t(`${p}.main`)} value={main} onChange={setMain} options={people} placeholder={t(`${p}.select`)} />
        </label>
        <label className="space-y-1.5 text-xs text-muted-foreground">
          {t(`${p}.sub`)}
          <Pick label={t(`${p}.sub`)} value={sub} onChange={setSub} options={people.filter((x) => x.value !== main)} placeholder={t(`${p}.select`)} />
        </label>
        {order.kind === 'production' && (
          <label className="space-y-1.5 text-xs text-muted-foreground">
            {t(`${p}.assignFactory`)}
            <Pick label={t(`${p}.assignFactory`)} value={factory} onChange={setFactory} options={factoryOptions} />
          </label>
        )}
      </div>
      <label className="block space-y-1.5 text-xs text-muted-foreground">
        {t(`${p}.message`)}
        <Textarea rows={3} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={t(`${p}.messagePlaceholder`)} />
      </label>
      <div className="flex flex-wrap gap-2 pt-1">
        <Button
          variant="outline"
          disabled={busy}
          className="h-11 border-warning/50 bg-warning-subtle text-warning hover:bg-warning-soft"
          onClick={() => run('request_info')}
        >
          {t(`${p}.requestInfo`)}
        </Button>
        <Button variant="outline" disabled={busy} className="h-11" onClick={() => run('reject')}>
          {t(`${p}.reject`)}
        </Button>
        <Button disabled={busy} className="ml-auto h-11 px-5 font-bold" onClick={() => run('approve')}>
          {t(`${p}.complete`)}
        </Button>
      </div>
    </Section>
  )
}

function Detail({ order, onDone }: { order: ApiOrder; onDone: () => void }) {
  const { t } = useTranslation()
  const { data: d } = useOrder(order.id, true)
  // 보완 요청·고객 답변처럼 글이 있는 기록만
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
          <p className="text-[13px] text-muted-foreground">{order.customerName}</p>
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
              <div className="flex flex-wrap gap-2">
                {d.files.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => download(fileUrl(d.id, f.id, true))}
                    className="flex items-center gap-1 rounded-md bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary hover:underline"
                  >
                    <Download className="size-3.5" /> {f.name}
                  </button>
                ))}
              </div>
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
          <ConfirmBox key={d.version} order={d} onDone={onDone} />
        </>
      )}
    </article>
  )
}

/** 신규 오더 확인: 왼쪽 접수 목록(검토·보완 중), 오른쪽 선택한 오더 확인·배정 */
export default function IncomingOrders() {
  const { t } = useTranslation()
  const pending = useOrders({ status: 'pending' }, true).data?.items ?? []
  const needsInfo = useOrders({ status: 'needs_info' }, true).data?.items ?? []
  const [tab, setTab] = useState<Tab>('waiting')
  const [kind, setKind] = useState<KindTab>('all')
  const ofKind = (l: ApiOrder[]) => (kind === 'all' ? l : l.filter((o) => o.kind === kind))
  const rows = ofKind(tab === 'waiting' ? pending : needsInfo)
  const [selectedId, setSelectedId] = useState<string>()
  const selected = rows.find((o) => o.id === selectedId) ?? rows[0]
  const all = [...pending, ...needsInfo]

  const tabs = [
    { value: 'waiting' as const, label: t(`${p}.tabs.waiting`), count: ofKind(pending).length },
    { value: 'info_requested' as const, label: t(`${p}.tabs.info_requested`), count: ofKind(needsInfo).length },
  ]

  return (
    <div>
      <PageHead crumb={t(`${p}.crumb`)} title={t(`${p}.title`)} desc={t(`${p}.desc`)} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {/* 시안: 종류는 남색 채움 칩, 상태는 파란 둥근 칩 */}
        <FilterChips
          options={(['all', ...ORDER_KINDS] as const).map((k) => ({
            value: k,
            label: t(`adminPages.orders.kinds.${k}`),
            count: all.filter((o) => k === 'all' || o.kind === k).length,
          }))}
          value={kind}
          onChange={setKind}
        />
        <StatusChips options={tabs} value={tab} onChange={setTab} />
      </div>

      {rows.length === 0 ? (
        <p className={cn(panel, 'py-16 text-center text-sm text-muted-foreground')}>{t(`${p}.empty`)}</p>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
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
          {selected && <Detail key={selected.id} order={selected} onDone={() => setSelectedId(undefined)} />}
        </div>
      )}
    </div>
  )
}
