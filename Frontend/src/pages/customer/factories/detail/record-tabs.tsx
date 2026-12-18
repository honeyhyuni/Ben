import { Download, FileText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { OrderStatusBadge } from '@/components/order/order-status-badge'
import { day, num } from '@/lib/format'
import { badgeOf, shortCode, totalQty, useOrders } from '@/lib/orders'
import { download } from '@/lib/download'
import { cn } from '@/lib/utils'
import { fileSize, useFactoryFiles, useFactoryIssues, type FactoryDetail as Factory } from '../data'

const box = 'rounded-2xl bg-card ring-1 ring-border'

function Empty() {
  const { t } = useTranslation()
  return <p className={cn(box, 'py-16 text-center text-sm text-muted-foreground')}>{t('factories.tabEmpty')}</p>
}

const HISTORY_COLS = 'grid grid-cols-[110px_minmax(0,1fr)_96px_96px_84px] items-center gap-4'

// ponytail: 오더에는 접수 때 고른 공장 이름만 있어 이름으로 거른다. BE가 오더에 공장 id를 주면 id로 바꾼다
export function HistoryTab({ factory }: { factory: Factory }) {
  const { t } = useTranslation()
  const { data } = useOrders({ kind: 'production' })
  const rows = (data?.items ?? []).filter((o) => o.details.factory === factory.name)
  if (rows.length === 0) return <Empty />
  return (
    <div className={cn(box, 'overflow-x-auto')}>
      <div className="min-w-[600px]">
        <div className={cn(HISTORY_COLS, 'border-b px-5 py-3 text-xs text-subtle-foreground')}>
          <span>{t('factories.history.order')}</span>
          <span>{t('factories.history.product')}</span>
          <span className="text-right">{t('factories.history.quantity')}</span>
          <span>{t('factories.history.date')}</span>
          <span>{t('factories.history.status')}</span>
        </div>
        {rows.map((o) => (
          <Link key={o.id} to={`/orders/${o.id}`} className={cn(HISTORY_COLS, 'border-b border-divider px-5 py-3.5 text-sm last:border-0 hover:bg-muted/60')}>
            <span className="font-semibold text-primary tabular-nums" title={o.orderCode}>{shortCode(o.orderCode)}</span>
            <span className="truncate">{o.productName}</span>
            <span className="text-right tabular-nums">{totalQty(o) ? t('units.pcs', { qty: num(totalQty(o)!) }) : '-'}</span>
            <span className="tabular-nums">{day(o.createdAt)}</span>
            <OrderStatusBadge status={badgeOf(o)} />
          </Link>
        ))}
      </div>
    </div>
  )
}

// ponytail: 고객 제작상품 응답에 공장이 없어(BE가 숨김) 공장별 제품을 거를 수 없다. BE가 공장 id를 주면 useOemProducts로 거른다
export function ProductsTab() {
  return <Empty />
}

export function IssuesTab({ factory }: { factory: Factory }) {
  const { t } = useTranslation()
  const { data: issues = [] } = useFactoryIssues(factory.id)
  if (issues.length === 0) return <Empty />

  return (
    <ul className={cn(box, 'divide-y divide-divider')}>
      {issues.map((i) => (
        <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-4">
          <Badge variant={i.type === 'defect' ? 'danger' : i.type === 'delay' ? 'warning' : 'neutral'}>
            {t(`factories.issueTypes.${i.type}`)}
          </Badge>
          <span className="min-w-0 flex-1 text-sm font-semibold">{i.title}</span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {i.orderCode && (
              <>
                <Link to={`/orders/${i.orderCode}`} className="font-semibold text-primary hover:underline">
                  {i.orderCode}
                </Link>
                {' · '}
              </>
            )}
            {day(i.occurredAt)}
          </span>
          <Badge variant={i.resolved ? 'success' : 'info'}>{t(`factories.issueStatus.${i.resolved ? 'resolved' : 'open'}`)}</Badge>
        </li>
      ))}
    </ul>
  )
}

export function FilesTab({ factory }: { factory: Factory }) {
  const { t } = useTranslation()
  const { data: files = [] } = useFactoryFiles(factory.id)
  if (files.length === 0) return <Empty />

  return (
    <ul className={cn(box, 'divide-y divide-divider')}>
      {files.map((f) => (
        <li key={f.id} className="flex items-center gap-3 px-5 py-3.5">
          <FileText className="size-5 shrink-0 text-subtle-foreground" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{f.name}</div>
            <div className="text-xs text-muted-foreground tabular-nums">
              {fileSize(f.sizeBytes)} · {day(f.createdAt)}
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => download(`/api/factories/${factory.id}/files/${f.id}/download`)}>
            <Download /> {t('factories.download')}
          </Button>
        </li>
      ))}
    </ul>
  )
}
