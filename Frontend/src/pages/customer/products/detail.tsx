import { ArrowLeft, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { OrderStatusBadge } from '@/components/order/order-status-badge'
import { Button } from '@/components/ui/button'
import { categoryLabel } from '@/lib/categories'
import { day } from '@/lib/format'
import { HISTORY_BADGE, lastMadeText, photoUrl, specsOf, useOemProduct } from '@/lib/oem'
import { shortCode } from '@/lib/orders'
import { cn } from '@/lib/utils'
import { useReorder } from './reorder'

const box = 'rounded-2xl bg-card ring-1 ring-border'
const COLS = 'grid grid-cols-[minmax(0,1fr)_96px_110px_96px] items-center gap-4'

function BackLink() {
  const { t } = useTranslation()
  return (
    <Link to="/products" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" />
      {t('productDetail.backToList')}
    </Link>
  )
}

/** 제작 제품 상세: 기본 사양 + 제작 이력(오더 상세로 이동) + 리오더 */
export default function ProductDetail() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const reorder = useReorder()
  const { data: p, isPending } = useOemProduct(useParams().id)
  const [photo, setPhoto] = useState(0)

  if (!p) {
    return (
      <div className="space-y-5">
        <BackLink />
        {!isPending && <p className={cn(box, 'py-16 text-center text-sm text-muted-foreground')}>{t('productDetail.notFound')}</p>}
      </div>
    )
  }

  const history = p.history
  const s = specsOf(p, t)
  const specs = [
    { label: t('products.unitPrice'), value: s.unitPrice },
    { label: t('products.moq'), value: s.moq },
    { label: t('products.avgLead'), value: s.avgLead },
    { label: t('products.runs'), value: s.runs },
  ]
  const shown = p.images[photo] ?? p.images[0]

  return (
    <div className="space-y-5">
      <h1 className="text-[22px] font-bold">{t('nav.products')}</h1>
      <BackLink />

      <section className={cn(box, 'flex flex-col gap-5 p-5 sm:flex-row lg:p-6')}>
        <div className="shrink-0 space-y-2 sm:w-56">
          <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl bg-muted text-xs text-subtle-foreground">
            {shown ? <img src={photoUrl(p.id, shown.id)} alt={shown.name} className="size-full object-cover" /> : t('products.photo')}
          </div>
          {p.images.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {p.images.map((img, i) => (
                <button
                  key={img.id}
                  type="button"
                  aria-label={img.name}
                  aria-pressed={img === shown}
                  onClick={() => setPhoto(i)}
                  className={cn('size-11 overflow-hidden rounded-lg ring-1 ring-border', img === shown && 'ring-2 ring-primary')}
                >
                  <img src={photoUrl(p.id, img.id)} alt="" className="size-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 className="text-2xl font-extrabold">{p.name}</h2>
            <Button className="h-9" onClick={() => reorder(p)}>
              <RefreshCw /> {t('products.reorder')}
            </Button>
          </div>
          <div className="text-[13px] text-muted-foreground">{categoryLabel(p.category)}</div>
          <div className="text-[13px] text-muted-foreground">{lastMadeText(p, t)}</div>
          <dl className="grid grid-cols-2 gap-3 pt-1 sm:grid-cols-4">
            {specs.map((s) => (
              <div key={s.label} className="rounded-xl bg-muted/50 px-3 py-2.5">
                <dt className="text-[11px] text-muted-foreground">{s.label}</dt>
                <dd className="text-[15px] font-bold tabular-nums">{s.value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">{t('products.notice')}</p>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-bold">{t('productDetail.history')}</h2>
        {history.length === 0 ? (
          <p className={cn(box, 'py-12 text-center text-sm text-muted-foreground')}>{t('productDetail.noHistory')}</p>
        ) : (
          <div className={cn(box, 'overflow-x-auto')}>
            <div className="min-w-[520px]">
              <div className={cn(COLS, 'border-b px-5 py-3 text-xs text-subtle-foreground')}>
                <span>{t('factories.history.order')}</span>
                <span>{t('productDetail.stage')}</span>
                <span>{t('factories.history.date')}</span>
                <span>{t('factories.history.status')}</span>
              </div>
              {history.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => navigate(`/orders/${o.id}`)}
                  className={cn(COLS, 'w-full border-b border-divider px-5 py-3.5 text-left text-sm last:border-0 hover:bg-muted/60')}
                >
                  <span className="font-semibold text-primary tabular-nums" title={o.orderCode}>{shortCode(o.orderCode)}</span>
                  <span>{t(`order.steps.${o.stage}`)}</span>
                  <span className="tabular-nums">{day(o.createdAt)}</span>
                  <OrderStatusBadge status={HISTORY_BADGE[o.status]} />
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
