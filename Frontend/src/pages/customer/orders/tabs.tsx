import { Download, FileText, Upload } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Button, buttonVariants } from '@/components/ui/button'
import { download } from '@/lib/download'
import { day, num, yuan } from '@/lib/format'
import { fileUrl, useOrderActions, type OrderDetail } from '@/lib/orders'
import { cn } from '@/lib/utils'
import { categories } from '@/mocks/new-order'

const box = 'rounded-2xl bg-card ring-1 ring-border'

function Empty({ children }: { children: ReactNode }) {
  return <p className={cn(box, 'py-16 text-center text-sm text-muted-foreground')}>{children}</p>
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-4 border-b border-divider py-3 text-sm last:border-0">
      <dt className="w-28 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-keep whitespace-pre-line">{children}</dd>
    </div>
  )
}

/** 진행 기록 (최근 것이 위). 문구는 BE 이벤트 종류로 만든다 */
export function ProgressTab({ order }: { order: OrderDetail }) {
  const { t } = useTranslation()
  const events = order.history.toReversed()
  return (
    <ol className={cn(box, 'space-y-0 p-5')}>
      {events.map((e, i) => (
        <li key={e.id} className="relative flex gap-4 pb-6 last:pb-0">
          {i < events.length - 1 && <span aria-hidden className="absolute top-3 left-[5px] h-full w-px bg-border" />}
          <span className={cn('relative mt-1.5 size-[11px] shrink-0 rounded-full', i === 0 ? 'bg-primary' : 'bg-border')} />
          <div className="min-w-0">
            <div className="text-xs text-muted-foreground tabular-nums">{day(e.createdAt)}</div>
            <div className="text-sm font-semibold">
              {t(`orderDetail.events.${e.action}`, { defaultValue: e.action, step: t(`order.steps.${e.stage}`) })}
            </div>
            {e.message && <div className="mt-0.5 text-[13px] whitespace-pre-line text-muted-foreground">{e.message}</div>}
          </div>
        </li>
      ))}
    </ol>
  )
}

/** 처음 요청한 내용 (새 오더 화면에서 적은 값, 사입은 결제한 품목) */
export function RequestTab({ order }: { order: OrderDetail }) {
  const { t } = useTranslation()
  const d = order.details
  const shipping = d.shipping ?? order.purchase?.shippingMethod
  const rows: [string, ReactNode][] = [
    [t('newOrder.fields.category'), d.category && (categories.find((c) => c.value === d.category)?.label ?? d.category)],
    [t('newOrder.fields.process'), d.process && t(`newOrder.processTypes.${d.process}`)],
    [t('newOrder.fields.dueDate'), d.dueDate && day(d.dueDate)],
    [t('newOrder.fields.shipping'), shipping && t(`newOrder.shippingMethods.${shipping.toLowerCase() as 'sea' | 'air' | 'express' | 'recommend'}`)],
    [t('newOrder.fields.destination'), d.destination],
    [t(order.kind === 'logistics' ? 'orderDetail.fields.supplier' : 'newOrder.fields.factory'), d.supplier ?? d.factory],
    [t('orderDetail.fields.trackingNumber'), d.trackingNumber],
    [t('orderDetail.fields.boxes'), d.boxes],
    [t('orderDetail.fields.cbm'), d.cbm],
    [t('orderDetail.fields.weightKg'), d.weightKg],
    [t('newOrder.fields.inspection'), d.inspection],
    [t('newOrder.fields.internalCode'), d.internalCode],
    [t('newOrder.fields.memo'), d.memo],
  ]
  const lines = order.purchase
    ? order.purchase.items.map((i) => ({ key: i.id, name: i.snapshot.productNumber, color: i.snapshot.color, size: i.snapshot.size, qty: i.quantity }))
    : (d.quantities ?? []).map((q, i) => ({ key: String(i), name: '', ...q }))
  const total = lines.reduce((s, q) => s + q.qty, 0)

  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <section className={cn(box, 'px-5 py-2')}>
        <dl>
          {rows
            .filter(([, v]) => v !== undefined && v !== null && v !== '')
            .map(([label, v]) => (
              <Row key={label} label={label}>
                {v}
              </Row>
            ))}
        </dl>
      </section>

      {lines.length > 0 && (
        <section className={cn(box, 'space-y-4 p-5')}>
          <h3 className="text-sm font-bold">{t('newOrder.sections.quantity.title')}</h3>
          <table className="w-full text-sm">
            <thead className="text-xs text-subtle-foreground">
              <tr className="border-b">
                {order.purchase && <th className="pb-2 text-left font-normal">{t('orderDetail.fields.item')}</th>}
                <th className="pb-2 text-left font-normal">{t('newOrder.fields.color')}</th>
                <th className="pb-2 text-left font-normal">{t('newOrder.fields.size')}</th>
                <th className="pb-2 text-right font-normal">{t('newOrder.fields.qty')}</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((q) => (
                <tr key={q.key} className="border-b border-divider">
                  {order.purchase && <td className="py-2.5">{q.name}</td>}
                  <td className="py-2.5">{q.color}</td>
                  <td className="py-2.5">{q.size}</td>
                  <td className="py-2.5 text-right tabular-nums">{num(q.qty)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={order.purchase ? 3 : 2} className="pt-2.5 font-semibold">
                  {t('newOrder.fields.total')}
                </td>
                <td className="pt-2.5 text-right font-bold tabular-nums">{t('units.pcs', { qty: num(total) })}</td>
              </tr>
            </tfoot>
          </table>
        </section>
      )}
    </div>
  )
}

/** 접수 때 올린 첨부. 검토·보완 중에는 더 올릴 수 있다 (BE 규칙) */
export function FilesTab({ order }: { order: OrderDetail }) {
  const { t } = useTranslation()
  const { upload } = useOrderActions()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const open = order.status === 'pending' || order.status === 'needs_info'

  const add = async (files: FileList | null) => {
    setBusy(true)
    let ok = 0
    for (const f of files ?? []) if (await upload(order.id, f)) ok++
    setBusy(false)
    if (ok) toast.success(t('orderDetail.filesAdded', { count: ok }))
    if (input.current) input.current.value = ''
  }

  return (
    <div className="space-y-3">
      {open && (
        <>
          <input ref={input} type="file" multiple hidden accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(e) => add(e.target.files)} />
          <Button variant="outline" disabled={busy} onClick={() => input.current?.click()}>
            <Upload /> {t('orderDetail.addFiles')}
          </Button>
        </>
      )}
      {order.files.length === 0 ? (
        <Empty>{t('orderDetail.noFiles')}</Empty>
      ) : (
        <ul className={cn(box, 'divide-y divide-divider')}>
          {order.files.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-5 py-3.5">
              <FileText className="size-5 shrink-0 text-subtle-foreground" />
              <div className="min-w-0 flex-1 truncate text-sm font-semibold">{f.name}</div>
              <Button variant="outline" size="sm" onClick={() => download(fileUrl(order.id, f.id))}>
                <Download /> {t('factories.download')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** 금액: 생산은 BEN이 입력한 견적, 사입은 결제 금액. 예치금 차감은 BE가 아직 하지 않는다 */
export function PaymentTab({ order }: { order: OrderDetail }) {
  const { t } = useTranslation()
  const total = order.quoteCny ?? order.purchase?.total
  if (!total) return <Empty>{t('orderDetail.noPayment')}</Empty>
  return (
    <section className={cn(box, 'space-y-3 px-5 py-2')}>
      <dl>
        <Row label={t('orderDetail.total')}>
          <b className="tabular-nums">{yuan(Number(total))}</b>
        </Row>
      </dl>
      <Link to="/deposit" className={cn(buttonVariants({ variant: 'outline' }), 'mb-3 w-full')}>
        {t('orderDetail.toDeposit')}
      </Link>
    </section>
  )
}
