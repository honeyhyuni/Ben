import { ArrowLeft, Clock, RefreshCw } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { OrderProgress } from '@/components/order/order-progress'
import { OrderStatusBadge } from '@/components/order/order-status-badge'
import { KIND_BADGE } from '@/components/order/steps'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { day, num } from '@/lib/format'
import { useOemProducts } from '@/lib/oem'
import { badgeOf, isDelayed, shortCode, totalQty, useOrder, useOrderActions, type OrderDetail } from '@/lib/orders'
import { cn } from '@/lib/utils'
import type { ReorderState } from '../products/reorder'
import { FilesTab, PaymentTab, ProgressTab, RequestTab } from './tabs'

const ORDER_TABS = ['progress', 'request', 'files', 'payment'] as const
type Tab = (typeof ORDER_TABS)[number]

const box = 'rounded-2xl bg-card ring-1 ring-border'

/** 들어온 화면(업무·제품·공장 등)으로 돌아간다. 주소로 바로 들어왔으면 업무 목록 */
function BackLink() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  // react-router가 history.state.idx에 앱 안에서 이동한 횟수를 남긴다
  const back = () => ((window.history.state as { idx?: number } | null)?.idx ? navigate(-1) : navigate('/tasks'))
  return (
    <button type="button" onClick={back} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" />
      {t('orderDetail.back')}
    </button>
  )
}

/** BEN이 보완·검품 확인을 요청했을 때 고객 답변 (POST /reply) */
function ReplyBox({ order, title, message }: { order: OrderDetail; title: string; message?: string | null }) {
  const { t } = useTranslation()
  const { reply } = useOrderActions()
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const text = String(new FormData(form).get('reply') ?? '').trim()
    if (!text) return
    setBusy(true)
    const ok = await reply(order, text)
    setBusy(false)
    if (!ok) return
    form.reset()
    toast.success(t('orderDetail.replied'))
  }
  return (
    <form onSubmit={submit} className="space-y-2.5 rounded-xl bg-warning-subtle p-4">
      <div className="text-sm font-bold">{title}</div>
      {message && <p className="text-[13px] whitespace-pre-line">{message}</p>}
      <Textarea name="reply" rows={3} required maxLength={500} className="bg-card" placeholder={t('orderDetail.replyPlaceholder')} aria-label={title} />
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>
          {t('orderDetail.replySubmit')}
        </Button>
      </div>
    </form>
  )
}

function StageCard({ order }: { order: OrderDetail }) {
  const { t } = useTranslation()
  const lastMessage = (action: string) => order.history.findLast((e) => e.action === action)?.message

  if (order.status === 'rejected') {
    return (
      <section className={cn(box, 'space-y-2 p-5')}>
        <div className="text-[15px] font-bold text-destructive">{t('orderDetail.rejectedTitle')}</div>
        {lastMessage('reject') && <p className="rounded-lg bg-danger-subtle px-3 py-2.5 text-[13px] whitespace-pre-line">{lastMessage('reject')}</p>}
      </section>
    )
  }

  if (order.status === 'pending' || order.status === 'needs_info') {
    return (
      <section className={cn(box, 'space-y-3 p-5')}>
        <div className="flex items-center gap-3.5 rounded-xl bg-accent px-4 py-4">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-card text-primary">
            <Clock className="size-5" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-bold">{t('tasks.reviewing.title')}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">{t('tasks.reviewing.description')}</div>
          </div>
        </div>
        {order.status === 'needs_info' && <ReplyBox order={order} title={t('orderDetail.needsInfoTitle')} message={lastMessage('request_info')} />}
      </section>
    )
  }

  const done = order.status === 'completed'
  const delayed = isDelayed(order)
  return (
    <section className={cn(box, 'space-y-4 p-5')}>
      <div className={cn('text-[15px] font-bold', delayed ? 'text-destructive' : 'text-primary')}>
        {t(done ? 'tasks.stage.completed' : `tasks.stage.${order.stage}`)}
      </div>
      <div className="overflow-x-auto pb-1">
        <OrderProgress kind={order.kind} current={done ? order.steps.length : order.step} delayed={delayed} size="lg" />
      </div>
      {order.shipDate && !done && (
        <div className="text-[13px]">
          <span className="text-muted-foreground">{t('orderDetail.shipDate')}</span> <b className="font-semibold tabular-nums">{day(order.shipDate)}</b>
        </div>
      )}
      {order.qcRequested && <ReplyBox order={order} title={t('orderDetail.qcPendingTitle')} message={lastMessage('request_qc')} />}
    </section>
  )
}

export default function OrderDetailPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data: order, isPending } = useOrder(useParams().id)
  const { data: oemProducts = [] } = useOemProducts()
  const [params, setParams] = useSearchParams()

  const raw = params.get('tab')
  const tab: Tab = ORDER_TABS.includes(raw as Tab) ? (raw as Tab) : 'progress'
  const setTab = (next: Tab) => setParams({ tab: next }, { replace: true })

  if (!order) {
    return (
      <div className="space-y-5">
        <BackLink />
        {!isPending && <p className={cn(box, 'py-16 text-center text-sm text-muted-foreground')}>{t('orderDetail.notFound')}</p>}
      </div>
    )
  }

  const d = order.details
  // 사입은 제목이 "사입 주문"으로 고정이라 결제한 품번을 보여준다
  const title = order.purchase ? [...new Set(order.purchase.items.map((i) => i.snapshot.productNumber))].join(', ') : order.productName
  const qty = order.purchase ? order.purchase.items.reduce((s, i) => s + i.quantity, 0) : totalQty(order)
  const source = d.supplier ?? d.factory
  // 공개된 제작상품에 연결된 오더면 그 상품 이력에 잇는다 (숨긴 상품을 보내면 BE가 거절한다)
  const product = oemProducts.find((x) => x.id === order.oemProductId)
  const reorder = () =>
    navigate('/orders/new/production', {
      state: { reorder: { productName: product?.name ?? order.productName, category: product?.category ?? d.category ?? '', oemProductId: product?.id } satisfies ReorderState },
    })

  return (
    <div className="space-y-5">
      <h1 className="text-[22px] font-bold">{t('orderDetail.title')}</h1>
      <BackLink />

      <section className={cn(box, 'flex flex-col gap-4 p-5 sm:flex-row lg:p-6')}>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground tabular-nums" title={order.orderCode}>
              {shortCode(order.orderCode)}
            </span>
            <Badge variant={KIND_BADGE[order.kind]}>{t(`order.kinds.${order.kind}`)}</Badge>
            <OrderStatusBadge status={badgeOf(order)} />
          </div>
          <h2 className="text-xl font-extrabold break-keep">{title}</h2>
          <div className="flex flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground">
            {[source, qty !== undefined && t('units.pcs', { qty: num(qty) }), d.dueDate && t('tasks.requestedArrival', { date: day(d.dueDate) })]
              .filter(Boolean)
              .map((v, i) => (
                <span key={i} className="flex items-center gap-x-2 tabular-nums">
                  {i > 0 && <span aria-hidden className="h-3 w-px bg-border" />}
                  {v}
                </span>
              ))}
          </div>
          <div className="text-[13px] text-muted-foreground">{t('tasks.received', { date: day(order.createdAt) })}</div>
        </div>
        {order.kind === 'production' && order.status === 'completed' && (
          <Button className="h-9 sm:self-start" onClick={reorder}>
            <RefreshCw /> {t('products.reorder')}
          </Button>
        )}
      </section>

      <StageCard order={order} />

      <div role="tablist" className="flex overflow-x-auto overflow-y-hidden border-b">
        {ORDER_TABS.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              '-mb-px shrink-0 border-b-2 px-5 py-3 text-sm whitespace-nowrap transition-colors',
              tab === key ? 'border-primary font-bold text-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {t(`orderDetail.tabs.${key}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === 'progress' && <ProgressTab order={order} />}
        {tab === 'request' && <RequestTab order={order} />}
        {tab === 'files' && <FilesTab order={order} />}
        {tab === 'payment' && <PaymentTab order={order} />}
      </div>
    </div>
  )
}
