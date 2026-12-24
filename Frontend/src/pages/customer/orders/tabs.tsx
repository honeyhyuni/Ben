import { Trash2, Upload } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'
import { FilePicker } from '@/components/file-picker'
import { FilePreview } from '@/components/file-preview'
import { toast } from 'sonner'
import { ask } from '@/components/ui/ask'
import { Button, buttonVariants } from '@/components/ui/button'
import { day, num, yuan } from '@/lib/format'
import { benFileGroups, factoryLabel, fileUrl, useOrderActions, type OrderDetail } from '@/lib/orders'
import { cn } from '@/lib/utils'
import { categoryLabel } from '@/lib/categories'
import { optionLabel } from '@/lib/options'
import { box } from '../styles'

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
    [t('newOrder.fields.category'), d.category && categoryLabel(d.category)],
    [t('newOrder.fields.process'), d.process && t(`newOrder.processTypes.${d.process}`)],
    [t('newOrder.fields.dueDate'), d.dueDate && day(d.dueDate)],
    [t('newOrder.fields.shipping'), shipping && t(`newOrder.shippingMethods.${shipping.toLowerCase() as 'sea' | 'air' | 'express' | 'recommend'}`)],
    [t('newOrder.fields.destination'), d.destination],
    [t(order.kind === 'logistics' ? 'orderDetail.fields.supplier' : 'newOrder.fields.factory'), factoryLabel(d.supplier ?? d.factory)],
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
                  <td className="py-2.5">{optionLabel(q.color)}</td>
                  <td className="py-2.5">{optionLabel(q.size)}</td>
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


/** 첨부 파일: BEN 자료는 종류별로, 내가 보낸 것은 따로 나눠 미리보기로 보여 준다. 내가 보낸 파일은 검토·보완 중에 더 올리거나 지울 수 있다 (BE 규칙) */
export function FilesTab({ order }: { order: OrderDetail }) {
  const { t } = useTranslation()
  const { upload, removeFile } = useOrderActions()
  const [busy, setBusy] = useState(false)
  const open = order.status === 'pending' || order.status === 'needs_info'
  // 업무 카드 버튼(#QC 등)으로 들어오면 그 칸으로 가서 테두리로 표시한다. 파일이 없어도 빈 칸을 보여 준다
  const target = useLocation().hash.slice(1)
  useEffect(() => {
    if (target) document.getElementById(target)?.scrollIntoView()
  }, [target])
  const mine = order.files.filter((f) => f.uploadedBy === 'CUSTOMER')
  const groups = [
    ...benFileGroups(order).map((g) => ({ key: g.kind as string, title: t(`orderDetail.fileKinds.${g.label}`), files: g.files })),
    { key: 'mine', title: t('orderDetail.myFiles'), files: mine },
  ].filter((g) => g.files.length > 0 || g.key === target)

  const add = async (files: File[]) => {
    setBusy(true)
    let ok = 0
    for (const f of files) if (await upload(order.id, f)) ok++
    setBusy(false)
    if (ok) toast.success(t('orderDetail.filesAdded', { count: ok }))
  }
  const remove = async (id: string, name: string) => {
    if ((await ask({ title: t('orderEdit.deleteFile'), desc: t('orderEdit.deleteFileDesc', { name }), ok: t('common.delete'), danger: true })) === null) return
    setBusy(true)
    if (await removeFile(order, id)) toast.success(t('orderEdit.fileDeleted'))
    setBusy(false)
  }

  return (
    <div className="space-y-3">
      {open && (
        <>
          <FilePicker
            accept="application/pdf,image/jpeg,image/png,image/webp"
            room={10 - mine.length}
            disabled={busy}
            onFiles={add}
            className={buttonVariants({ variant: 'outline' })}
          >
            <Upload /> {t('orderDetail.addFiles')}
          </FilePicker>
        </>
      )}
      {groups.length === 0 ? (
        <Empty>{t('orderDetail.noFiles')}</Empty>
      ) : (
        groups.map((g) => (
          <section key={g.key} id={g.key} className={cn(box, 'scroll-mt-24 space-y-3 p-5', g.key === target && 'ring-2 ring-primary')}>
            <h3 className="text-[15px] font-bold">
              {g.title}{' '}
              <span className="font-normal text-muted-foreground tabular-nums">{g.files.length}</span>
            </h3>
            {g.files.length === 0 && <p className="text-sm text-muted-foreground">{t('orderDetail.noGroupFiles')}</p>}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-3 empty:hidden">
              {g.files.map((f) => (
                <div key={f.id} className="relative min-w-0">
                  <FilePreview name={f.name} type={f.type} url={fileUrl(order.id, f.id)} />
                  {open && g.key === 'mine' && (
                    <Button
                      variant="outline"
                      size="icon-sm"
                      disabled={busy}
                      aria-label={t('newOrder.fields.deleteFile', { name: f.name })}
                      onClick={() => remove(f.id, f.name)}
                      className="absolute top-1.5 right-1.5 bg-card dark:bg-card"
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </section>
        ))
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
