import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { KindTabs, type KindTab } from '@/components/order/kind-tabs'
import { useOrders, type ApiOrder } from '@/lib/orders'
import { cn } from '@/lib/utils'
import { TaskCard } from './task-card'

const TABS = ['active', 'done', 'all'] as const
type Tab = (typeof TABS)[number]

const finished = (o: ApiOrder) => o.status === 'completed' || o.status === 'rejected'

export default function Tasks() {
  const { t } = useTranslation()
  const [tab, setTab] = useState<Tab>('active')
  const [kind, setKind] = useState<KindTab>('all')
  // ponytail: 최근 100건만. 넘으면 페이지 넘김을 붙인다
  const { data } = useOrders({})
  const orders = data?.items ?? []
  const ofKind = kind === 'all' ? orders : orders.filter((x) => x.kind === kind)

  const activeCount = ofKind.filter((x) => !finished(x)).length
  const rows =
    tab === 'all' ? ofKind : ofKind.filter((x) => (tab === 'done') === finished(x))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-[22px] font-bold">{t('nav.tasks')}</h1>
        <KindTabs value={kind} onChange={setKind} />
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

      {rows.length === 0 ? (
        <p className="rounded-2xl bg-card py-16 text-center text-sm text-muted-foreground ring-1 ring-border">{t('tasks.empty')}</p>
      ) : (
        <div className="space-y-4">
          {rows.map((o) => (
            <TaskCard key={o.id} order={o} />
          ))}
        </div>
      )}
    </div>
  )
}
