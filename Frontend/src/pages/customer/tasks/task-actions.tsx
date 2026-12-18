import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { ApiOrder } from '@/lib/orders'

type Action = { key: 'reply' | 'viewRequest' | 'progress' | 'files' | 'payment'; to: string; ready: boolean }

// 오더 상세의 탭으로 바로 간다. 샘플·QC 이미지, 통관 인보이스 같은 서류는 BE가 아직 주지 않는다
function actionsFor(o: ApiOrder): Action[] {
  const base = `/orders/${o.id}`
  return [
    ...(o.status === 'needs_info' || o.qcRequested ? [{ key: 'reply' as const, to: base, ready: true }] : []),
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
                className="flex h-11 w-full items-center justify-between rounded-lg border border-primary/50 bg-card px-3.5 text-[13px] font-semibold text-primary transition-colors hover:bg-accent dark:border-primary/80"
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
