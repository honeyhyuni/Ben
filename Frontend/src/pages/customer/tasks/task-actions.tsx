import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { ApiOrder, BenFileKind } from '@/lib/orders'

type Action = {
  key:
    | 'reply'
    | 'viewRequest'
    | 'progress'
    | 'files'
    | 'payment'
    | 'sampleImages'
    | 'qcImages'
    | 'orderDetail'
    | 'inspectionImages'
    | 'inboundDetail'
    | 'customsInvoice'
    | 'closingDocs'
  to: string
  ready: boolean
}

/** 진행 중·완료 오더의 버튼. 최종 시안 7번처럼 종류마다 다르다. 자료 버튼은 BEN이 그 자료를 공개해야 열린다 */
function docActions(o: ApiOrder): Action[] {
  const request = `/orders/${o.id}?tab=request`
  const doc = (key: Action['key'], kind: BenFileKind): Action => ({ key, to: `/orders/${o.id}?tab=files#${kind}`, ready: o.publicFileKinds.includes(kind) })
  const docs = [doc('customsInvoice', 'CUSTOMS_INVOICE'), doc('closingDocs', 'CLOSING')]
  if (o.kind === 'purchase') return [{ key: 'orderDetail', to: request, ready: true }, doc('inspectionImages', 'QC'), ...docs]
  if (o.kind === 'logistics') return [{ key: 'inboundDetail', to: request, ready: true }, ...docs]
  return [doc('sampleImages', 'SAMPLE'), doc('qcImages', 'QC'), ...docs]
}

function actionsFor(o: ApiOrder): Action[] {
  const base = `/orders/${o.id}`
  const reply: Action[] = o.status === 'needs_info' || o.qcRequested ? [{ key: 'reply', to: base, ready: true }] : []
  if (o.status === 'active' || o.status === 'completed') return [...reply, ...docActions(o)]
  return [
    ...reply,
    { key: 'viewRequest', to: `${base}?tab=request`, ready: true },
    { key: 'progress', to: `${base}?tab=progress`, ready: true },
    { key: 'files', to: `${base}?tab=files`, ready: true },
    // 사입은 결제 금액이 있다
    { key: 'payment', to: `${base}?tab=payment`, ready: !!o.quoteCny || o.kind === 'purchase' },
  ]
}

/** 업무 카드 오른쪽 동작 버튼 목록. 아직 준비 안 된 항목은 "준비 전"으로 비활성 */
export function TaskActions({ order }: { order: ApiOrder }) {
  const { t } = useTranslation()

  return (
    <ul className="space-y-2">
      {actionsFor(order).map((a) => {
        const label = t(`tasks.actions.${a.key}`)
        return (
          <li key={a.key}>
            {a.ready ? (
              <Link
                to={a.to}
                className="flex h-11 w-full items-center justify-between rounded-lg border border-primary bg-card px-3.5 text-[13px] font-semibold text-primary transition-colors hover:bg-accent hover:text-accent-foreground dark:border-primary/80"
              >
                {label}
                <ChevronRight className="size-4" />
              </Link>
            ) : (
              <div
                aria-disabled
                className="flex h-11 w-full items-center justify-between rounded-lg border border-dashed px-3.5 text-[13px] text-subtle-foreground"
              >
                {label}
                <span className="text-[11px]">{t('tasks.notReady')}</span>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
