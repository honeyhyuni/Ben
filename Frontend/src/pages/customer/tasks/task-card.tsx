import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { KindBadge } from '@/components/order/kind-badge'
import { OrderProgress } from '@/components/order/order-progress'
import { OrderStatusBadge } from '@/components/order/order-status-badge'
import { ReviewingNotice } from '@/components/order/reviewing-notice'
import { day, kstDate, num } from '@/lib/format'
import { badgeOf, factoryLabel, isDelayed, shortCode, totalQty, type ApiOrder } from '@/lib/orders'
import { cn } from '@/lib/utils'
import { TaskActions } from './task-actions'

/** 공장 | 제품 | 수량 처럼 세로 구분선으로 잇는 한 줄 */
function MetaLine({ items }: { items: (string | undefined)[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground">
      {items.filter(Boolean).map((item, i) => (
        <span key={i} className="flex items-center gap-2">
          {i > 0 && <span aria-hidden className="h-3 w-px bg-border" />}
          {item}
        </span>
      ))}
    </div>
  )
}

export function TaskCard({ order: o }: { order: ApiOrder }) {
  const { t } = useTranslation()
  // 승인 전(검토·보완)은 단계 대신 확인 중 안내
  const reviewing = o.status === 'pending' || o.status === 'needs_info'
  const active = o.status === 'active'
  const delayed = isDelayed(o)
  const qty = totalQty(o)
  const [, month, date] = kstDate(o.createdAt).split('-').map(Number)
  // 종류마다 보여 주는 것이 다르다 (최종 시안 7번). 물류는 오더 이름만
  const meta = {
    production: [factoryLabel(o.details.factory), o.productName, qty ? t('units.pcs', { qty: num(qty) }) : undefined],
    purchase: [t('tasks.purchaseTitle', { month, date }), o.totalQuantity ? t('tasks.totalQty', { qty: num(o.totalQuantity) }) : undefined],
    logistics: [o.productName],
  }[o.kind]

  const stageTitle = active ? t(`tasks.stage.${o.stage}`) : reviewing ? t('tasks.stage.reviewing') : t(`order.status.${badgeOf(o)}`)

  return (
    <article
      className={cn(
        'overflow-hidden rounded-2xl bg-card ring-1 ring-border lg:grid lg:grid-cols-[minmax(0,1fr)_330px]',
        reviewing && 'ring-primary', // 확인 중인 오더는 강조
      )}
    >
      <div className="space-y-5 p-5">
        {/* 상단: 이미지 + 기본 정보 + 현재 단계 */}
        <div className="flex gap-4">
          <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted text-[10px] text-subtle-foreground">
            {t('tasks.productImage')}
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <KindBadge kind={o.kind} />
              <Link to={`/orders/${o.id}`} title={o.orderCode} className="text-[15px] font-bold whitespace-nowrap hover:text-primary hover:underline">
                {shortCode(o.orderCode)}
              </Link>
              <OrderStatusBadge status={badgeOf(o)} />
            </div>
            <MetaLine items={meta} />
            <div className="text-[13px] text-muted-foreground">
              {o.details.dueDate && t(reviewing ? 'tasks.requestedArrival' : 'tasks.due', { date: day(o.details.dueDate) })}
            </div>
          </div>

          <div className="hidden shrink-0 text-right sm:block">
            <div className={cn('text-[15px] font-bold', delayed ? 'text-destructive' : 'text-primary')}>{stageTitle}</div>
            {reviewing && <div className="mt-1 text-xs text-muted-foreground">{t('tasks.received', { date: day(o.createdAt) })}</div>}
            {active && (
              <>
                <div className="mt-1 text-xs text-muted-foreground">
                  {t('tasks.progress')} <span className="text-lg font-bold text-foreground tabular-nums">{o.progress}%</span>
                </div>
                <div className="mt-1.5 ml-auto h-[5px] w-44 overflow-hidden rounded-full bg-border">
                  <div className={cn('h-full rounded-full', delayed ? 'bg-destructive' : 'bg-primary')} style={{ width: `${o.progress}%` }} />
                </div>
              </>
            )}
          </div>
        </div>

        {/* 모바일: 현재 단계를 정보 아래에 */}
        <div className={cn('text-sm font-bold sm:hidden', delayed ? 'text-destructive' : 'text-primary')}>
          {stageTitle}
          {active && <span className="ml-2 text-xs font-medium text-muted-foreground tabular-nums">{o.progress}%</span>}
        </div>

        {/* 하단: 진행 단계 또는 확인 중 안내 */}
        {active && (
          <div className="overflow-x-auto pb-1">
            <OrderProgress kind={o.kind} current={o.step} delayed={delayed} size="lg" />
          </div>
        )}

        {reviewing && <ReviewingNotice />}
      </div>

      {/* 오른쪽(모바일은 아래): 동작 버튼 */}
      <div className="border-t p-5 lg:border-t-0 lg:border-l">
        <TaskActions order={o} />
      </div>
    </article>
  )
}
