import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { KindBadge } from '@/components/order/kind-badge'
import { KindTabs, type KindTab } from '@/components/order/kind-tabs'
import { OrderProgress } from '@/components/order/order-progress'
import { OrderStatusBadge } from '@/components/order/order-status-badge'
import { ORDER_KINDS } from '@/components/order/steps'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { day, num } from '@/lib/format'
import { shortCode } from '@/lib/orders'
import { cn } from '@/lib/utils'
import type { HomeFilter, HomeOrder } from './data'

const COLS = 'grid grid-cols-[170px_minmax(0,1fr)_130px_90px_80px_20px] items-center gap-4'

/** 진행률 막대 + % */
export function RateBar({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-3">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary" style={{ width: `${value}%` }} />
      </div>
      <b className="w-9 text-right text-[13px] text-primary tabular-nums">{value}%</b>
    </div>
  )
}

/** 승인 전(검토·보완)이면 단계 대신 안내 문구 */
const reviewing = (o: HomeOrder) => o.workflowStatus !== 'active'

/** 진행 중 오더: 종류 탭 + (종류를 고르면) 상태 칩 */
export function OrderTable({ orders }: { orders: HomeOrder[] }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [kind, setKind] = useState<KindTab>('all')
  const [filter, setFilter] = useState<HomeFilter | 'all'>('all')
  const ofKind = kind === 'all' ? orders : orders.filter((o) => o.kind === kind)
  const rows = filter === 'all' ? ofKind : ofKind.filter((o) => o.filters.includes(filter))
  const filters: HomeFilter[] = [kind === 'logistics' ? 'inbound_pending' : 'quote_pending', 'needs_check', 'in_progress', 'shipping']
  const chips = [
    { key: 'all' as const, count: ofKind.length },
    ...filters.map((f) => ({ key: f, count: ofKind.filter((o) => o.filters.includes(f)).length })),
  ]
  const counts = Object.fromEntries([['all', orders.length], ...ORDER_KINDS.map((k) => [k, orders.filter((o) => o.kind === k).length])])

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <CardTitle>{t('home.orders.title')}</CardTitle>
          <KindTabs
            value={kind}
            counts={counts}
            onChange={(k) => {
              setKind(k)
              setFilter('all')
            }}
          />
        </div>
        {kind !== 'all' && (
          <div className="flex flex-wrap gap-1.5">
            {chips.map((c) => (
              <button
                key={c.key}
                type="button"
                aria-pressed={filter === c.key}
                onClick={() => setFilter(c.key)}
                className={cn(
                  'h-8 rounded-full border px-3 text-xs font-semibold transition-colors',
                  filter === c.key ? 'border-primary bg-primary text-primary-foreground' : 'bg-card text-foreground/80 hover:bg-muted',
                )}
              >
                {t(`order.filters.${c.key}`)} {c.count}
              </button>
            ))}
          </div>
        )}
      </CardHeader>

      <CardContent className="overflow-x-auto">
        <div className="min-w-[880px]">
          <div className={cn(COLS, 'border-b px-2 pb-2.5 text-xs text-subtle-foreground')}>
            <span>{t('home.orders.colOrder')}</span>
            <span>{t('home.orders.colProgress')}</span>
            <span>{t('home.orders.colRate')}</span>
            <span>{t('home.orders.colDue')}</span>
            <span>{t('home.orders.colStatus')}</span>
            <span />
          </div>

          {rows.map((o) => (
            <div
              key={o.id}
              role="link"
              tabIndex={0}
              onClick={() => navigate(`/orders/${o.id}`)}
              onKeyDown={(e) => e.key === 'Enter' && navigate(`/orders/${o.id}`)}
              className={cn(COLS, 'cursor-pointer border-b border-divider px-2 py-3 hover:bg-muted/60')}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  {kind === 'all' && <KindBadge kind={o.kind} />}
                  <span title={o.orderCode}>{shortCode(o.orderCode)}</span>
                </div>
                <div className="truncate text-sm font-bold">{o.name}</div>
                <div className="text-xs text-muted-foreground">
                  {[o.factory, o.quantity && t('units.pcs', { qty: num(o.quantity) })].filter(Boolean).join(' · ')}
                </div>
              </div>

              {reviewing(o) ? (
                <span className="text-[13px] text-muted-foreground">{t('order.quoteReviewing')}</span>
              ) : (
                <OrderProgress kind={o.kind} current={o.step} delayed={o.delayed} />
              )}
              {reviewing(o) ? <span className="text-subtle-foreground">-</span> : <RateBar value={o.progress} />}

              <span className={cn('text-[13px] tabular-nums', o.delayed && 'font-semibold text-destructive')}>
                {o.dueDate ? day(o.dueDate) : t('common.tbd')}
              </span>
              <OrderStatusBadge status={o.status} />
              <ChevronRight className="size-4 text-subtle-foreground" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
