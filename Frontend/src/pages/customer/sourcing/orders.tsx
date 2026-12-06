import { ChevronDown, ChevronLeft } from 'lucide-react'
import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { cny, day } from '@/lib/format'
import { cn } from '@/lib/utils'
import { marketLabel, ORDERS_PAGE_SIZE, usePurchaseOrder, usePurchaseOrders } from './data'

const box = 'rounded-2xl bg-card ring-1 ring-border'

/** 주문 한 건의 상품 줄 (펼쳤을 때만 불러온다) */
function OrderLines({ id, admin }: { id: string; admin: boolean }) {
  const { t } = useTranslation()
  const { data } = usePurchaseOrder(id, admin)
  if (!data) return <p className="py-4 text-center text-sm text-muted-foreground">{t('sourcing.orders.loading')}</p>
  return (
    <ul className="divide-y divide-divider">
      {data.items.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
          <span className="min-w-0 flex-1">
            <b>{l.snapshot.productNumber}</b>{' '}
            <span className="text-muted-foreground">
              {marketLabel(t, l.snapshot.market)} {l.snapshot.shopNumber}
            </span>
            <span className="ml-2 inline-flex items-center gap-1">
              {l.snapshot.colorHex && <span className="size-2.5 rounded-full ring-1 ring-border" style={{ background: l.snapshot.colorHex }} />}
              {l.snapshot.color} / {l.snapshot.size}
            </span>
            {l.note && <span className="block text-xs text-muted-foreground">{l.note}</span>}
          </span>
          <span className="text-muted-foreground tabular-nums">
            ¥{cny(Number(l.snapshot.unitPrice))} × {l.quantity}
          </span>
          <b className="w-28 text-right tabular-nums">¥{cny(Number(l.amount))}</b>
        </li>
      ))}
    </ul>
  )
}

/** 사입 주문 목록. 줄을 누르면 상품이 펼쳐진다. admin이면 고객사 이름 칸이 붙는다 */
export function OrderList({ admin = false, customerName }: { admin?: boolean; customerName?: (accountId: string) => string }) {
  const { t } = useTranslation()
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<string | null>(null)
  const { data, isPending, isError } = usePurchaseOrders(page, admin)
  const rows = data?.items ?? []
  const lastPage = Math.max(1, Math.ceil((data?.total ?? 0) / ORDERS_PAGE_SIZE))
  const cols = (['code', 'customer', 'date', 'shipping', 'status', 'total'] as const).filter((c) => admin || c !== 'customer')

  return (
    <section className={cn(box, 'overflow-hidden')}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              {cols.map((c) => (
                <th key={c} className={cn('px-4 py-3 font-medium', c === 'total' && 'text-right')}>{t(`sourcing.orders.cols.${c}`)}</th>
              ))}
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={cols.length + 1} className="py-14 text-center text-muted-foreground">
                  {t(isPending ? 'sourcing.orders.loading' : isError ? 'sourcing.orders.loadError' : 'sourcing.orders.empty')}
                </td>
              </tr>
            )}
            {rows.map((o) => (
              <Fragment key={o.id}>
                <tr onClick={() => setOpen(open === o.id ? null : o.id)} aria-expanded={open === o.id} className="cursor-pointer border-b border-divider hover:bg-muted/40">
                  <td title={o.orderCode} className="px-4 py-3 font-semibold tabular-nums">{o.orderCode.slice(0, 11)}</td>
                  {admin && <td className="px-4 py-3">{customerName?.(o.accountId) ?? '-'}</td>}
                  <td className="px-4 py-3 tabular-nums">{day(o.createdAt)}</td>
                  <td className="px-4 py-3">{t(`sourcing.orders.shipping.${o.shippingMethod}`)}</td>
                  <td className="px-4 py-3">
                    <Badge variant="neutral">{t(`sourcing.orders.status.${o.status as 'PLACED'}`, { defaultValue: o.status })}</Badge>
                  </td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums">¥{cny(Number(o.total))}</td>
                  <td className="px-2 text-muted-foreground">
                    <ChevronDown className={cn('size-4 transition-transform', open === o.id && 'rotate-180')} />
                  </td>
                </tr>
                {open === o.id && (
                  <tr className="border-b border-divider bg-muted/20">
                    <td colSpan={cols.length + 1} className="px-4 py-1">
                      <OrderLines id={o.id} admin={admin} />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {lastPage > 1 && (
        <div className="flex items-center justify-center gap-3 p-3 text-sm">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('sourcing.orders.prev')}</Button>
          <span className="tabular-nums">{page} / {lastPage}</span>
          <Button size="sm" variant="outline" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>{t('sourcing.orders.next')}</Button>
        </div>
      )}
    </section>
  )
}

/** 고객: 우리 회사 사입 주문 내역 */
export default function SourcingOrders() {
  const { t } = useTranslation()
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-bold">{t('sourcing.orders.title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('sourcing.orders.desc')}</p>
        </div>
        <Link to="/sourcing" className={cn(buttonVariants({ variant: 'outline' }), 'h-10')}>
          <ChevronLeft /> {t('sourcing.orders.back')}
        </Link>
      </header>
      <OrderList />
    </div>
  )
}
