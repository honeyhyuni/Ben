import { ImageIcon, RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { categoryLabel } from '@/lib/categories'
import { lastMadeText, photoUrl, specsOf, type OemProduct } from '@/lib/oem'
import { cn } from '@/lib/utils'
import { useReorder } from './reorder'

/** 대표 사진(첫 장). 없으면 자리표시 */
export function ProductPhoto({ product: p, className }: { product: OemProduct; className?: string }) {
  const { t } = useTranslation()
  const first = p.images[0]
  return (
    <div className={cn('flex flex-col items-center justify-center gap-1 overflow-hidden bg-muted text-xs text-subtle-foreground', className)}>
      {first ? (
        <img src={photoUrl(p.id, first.id)} alt="" className="size-full object-cover" />
      ) : (
        <>
          <ImageIcon className="size-5" />
          {t('products.photo')}
        </>
      )}
    </div>
  )
}

function Spec({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('space-y-1 px-3 py-2.5', className)}>
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="text-[15px] font-bold tabular-nums">{children}</dd>
    </div>
  )
}

/** 카드 보기: 사진 + 기본 정보 + 단가/MOQ/납기/진행 횟수 + 리오더 버튼 */
export function ProductCard({ product: p }: { product: OemProduct }) {
  const { t } = useTranslation()
  const reorder = useReorder()
  const specs = specsOf(p, t)

  return (
    <article className="flex flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-border">
      <Link to={`/products/${p.id}`} tabIndex={-1} aria-hidden>
        <ProductPhoto product={p} className="aspect-[16/10]" />
      </Link>

      <div className="flex flex-1 flex-col gap-4 p-4">
        <div className="space-y-1">
          <h3 className="text-[15px] font-bold">
            <Link to={`/products/${p.id}`} className="hover:underline">
              {p.name}
            </Link>
          </h3>
          <div className="text-[13px] text-muted-foreground">{categoryLabel(p.category)}</div>
          <div className="text-xs text-muted-foreground">{lastMadeText(p, t)}</div>
        </div>

        <dl className="grid grid-cols-2 overflow-hidden rounded-xl border">
          <Spec label={t('products.unitPrice')} className="border-r border-b">
            {specs.unitPrice}
          </Spec>
          <Spec label={t('products.moq')} className="border-b">
            {specs.moq}
          </Spec>
          <Spec label={t('products.avgLead')} className="border-r">
            {specs.avgLead}
          </Spec>
          <Spec label={t('products.runs')}>{specs.runs}</Spec>
        </dl>

        <Button className="mt-auto h-11 w-full font-semibold" onClick={() => reorder(p)}>
          <RefreshCw /> {t('products.reorder')}
        </Button>
      </div>
    </article>
  )
}

const COLS = 'grid grid-cols-[minmax(0,1fr)_88px_96px_88px_72px_120px] items-center gap-4'

/** 목록 보기: 한 줄에 한 제품 */
export function ProductTable({ products }: { products: OemProduct[] }) {
  const { t } = useTranslation()
  const reorder = useReorder()

  return (
    <div className="overflow-x-auto rounded-2xl bg-card ring-1 ring-border">
      <div className="min-w-[720px]">
        <div className={cn(COLS, 'border-b px-5 py-3 text-xs text-subtle-foreground')}>
          <span>{t('products.colProduct')}</span>
          <span className="text-right">{t('products.unitPrice')}</span>
          <span className="text-right">{t('products.moq')}</span>
          <span className="text-right">{t('products.avgLead')}</span>
          <span className="text-right">{t('products.runs')}</span>
          <span />
        </div>
        {products.map((p) => {
          const specs = specsOf(p, t)
          return (
            <div key={p.id} className={cn(COLS, 'border-b border-divider px-5 py-3.5 last:border-0')}>
              <div className="min-w-0 space-y-0.5">
                <Link to={`/products/${p.id}`} className="block truncate text-sm font-bold hover:underline">
                  {p.name}
                </Link>
                <div className="text-[13px] text-muted-foreground">{categoryLabel(p.category)}</div>
              </div>
              <span className="text-right text-sm font-semibold tabular-nums">{specs.unitPrice}</span>
              <span className="text-right text-sm tabular-nums">{specs.moq}</span>
              <span className="text-right text-sm tabular-nums">{specs.avgLead}</span>
              <span className="text-right text-sm tabular-nums">{specs.runs}</span>
              <Button size="sm" className="h-9 font-semibold" onClick={() => reorder(p)}>
                <RefreshCw /> {t('products.reorder')}
              </Button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
