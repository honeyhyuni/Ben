import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { KindTabs, type KindTab } from '@/components/order/kind-tabs'
import { Pager } from '@/components/pager'
import { usePage } from '@/lib/hooks'
import { ORDER_PAGE_SIZE, useOrderCounts, useOrders, type WorkflowStatus } from '@/lib/orders'
import { cn } from '@/lib/utils'
import { TaskCard } from './task-card'

const TABS = ['active', 'done', 'all'] as const
type Tab = (typeof TABS)[number]

const STATUS: Record<Tab, WorkflowStatus[] | undefined> = { active: ['pending', 'needs_info', 'active'], done: ['completed', 'rejected'], all: undefined }

export default function Tasks() {
  const { t } = useTranslation()
  const [tab, setTab] = useState<Tab>('active')
  const [kind, setKind] = useState<KindTab>('all')
  const [page, setPage] = usePage(tab, kind)
  const k = kind === 'all' ? undefined : kind
  const { data, isPending } = useOrders({ kind: k, status: STATUS[tab], page })
  const rows = data?.items ?? []
  const activeCount = useOrderCounts({ kind: k, status: STATUS.active })?.all ?? 0

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-10 gap-y-3">
        <h1 className="text-[22px] font-bold">{t('nav.tasks')}</h1>
        <KindTabs value={kind} onChange={setKind} className="sm:*:px-4.5" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">
          {t('tasks.summaryTitle')}{' '}
          <span className="text-[13px] font-normal text-muted-foreground">{t('tasks.inProgressCount', { count: activeCount })}</span>
        </h2>
        {/* 진행 중 / 완료 / 전체 */}
        <div className="flex rounded-xl bg-card p-1 ring-1 ring-border">
          {TABS.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={tab === key}
              onClick={() => setTab(key)}
              className={cn(
                'h-8 rounded-lg px-4 text-[13px] font-semibold transition-colors',
                tab === key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t(`tasks.tabs.${key}`)}
            </button>
          ))}
        </div>
      </div>

      {isPending ? null : rows.length === 0 ? (
        <p className="rounded-2xl bg-card py-16 text-center text-sm text-muted-foreground ring-1 ring-border">{t('tasks.empty')}</p>
      ) : (
        <div className="space-y-4">
          {rows.map((o) => (
            <TaskCard key={o.id} order={o} />
          ))}
          <Pager page={page} total={data?.total ?? 0} pageSize={ORDER_PAGE_SIZE} onChange={setPage} />
        </div>
      )}
    </div>
  )
}
