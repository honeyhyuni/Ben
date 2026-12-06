import { Download, FileText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { day } from '@/lib/format'
import { cn } from '@/lib/utils'
import { products } from '@/mocks/products'
import { fileSize, useFactoryFiles, useFactoryIssues, type FactoryDetail as Factory } from '../data'
import { ProductCard } from '../../products/product-card'

const box = 'rounded-2xl bg-card ring-1 ring-border'

function Empty() {
  const { t } = useTranslation()
  return <p className={cn(box, 'py-16 text-center text-sm text-muted-foreground')}>{t('factories.tabEmpty')}</p>
}

// ponytail: 공장별 제작 주문 내역 API가 아직 없어 비워 둔다. 주문 API가 생기면 공장 id로 거른다
export function HistoryTab() {
  return <Empty />
}

export function ProductsTab({ factory }: { factory: Factory }) {
  const rows = products.filter((p) => p.factoryId === factory.id)
  if (rows.length === 0) return <Empty />
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </div>
  )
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
          {/* TODO(API): BE 공장 파일 API에 다운로드 주소가 없다 */}
          <Button variant="outline" size="sm" onClick={() => toast(t('common.comingSoon'))}>
            <Download /> {t('factories.download')}
          </Button>
        </li>
      ))}
    </ul>
  )
}
