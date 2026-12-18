import { Clock, CreditCard, Mail, Package, Truck } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { cn } from '@/lib/utils'
import { day, num } from '@/lib/format'
import { shortCode } from '@/lib/orders'
import { KindTabs } from '@/components/order/kind-tabs'
import { KIND_STEPS, ORDER_KINDS, type OrderKind } from '@/components/order/steps'
import { useAdminDashboard, type AdminDashboard, type AdminIssue } from './dashboard'
import { noticeState, useNotices } from './settings/data'
import { panel } from './styles'
import { Panel } from './ui'
import { useAdminUser } from './me'

function Kpi({ to, icon, iconClass, label, value, note, noteClass, className }: {
  to: string
  icon: ReactNode
  iconClass: string
  label: string
  value: ReactNode
  note: string
  noteClass?: string
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <Link to={to} className={cn(panel, 'block p-5 transition-shadow hover:shadow-md', className)}>
      <div className="flex items-center gap-2.5 text-sm font-semibold">
        <span className={cn('flex size-9 items-center justify-center rounded-lg', iconClass)}>{icon}</span>
        {label}
      </div>
      <div className="mt-4 text-[28px] font-extrabold tabular-nums">
        {value}
        <span className="ml-1 text-sm font-semibold">{t('adminPages.caseUnit')}</span>
      </div>
      <div className={cn('mt-1 text-xs', noteClass ?? 'text-muted-foreground')}>{note}</div>
    </Link>
  )
}

/** 단계별 오더 수. 견적·샘플은 파랑, 생산·물류는 초록 */
function StepProgress({ counts }: { counts: AdminDashboard['stepCounts'] }) {
  const { t } = useTranslation()
  const [kind, setKind] = useState<OrderKind>('production')
  const total = (k: OrderKind) => counts[k].reduce((a, b) => a + b, 0)
  return (
    <Panel
      className="lg:col-span-2"
      title={
        <span className="flex flex-wrap items-center gap-3">
          {t('adminPages.home.progress')}
          <KindTabs
            value={kind}
            onChange={setKind}
            tabs={[...ORDER_KINDS]}
            counts={Object.fromEntries(ORDER_KINDS.map((k) => [k, total(k)]))}
            label={(k) => t(`adminPages.orders.kinds.${k}`)}
          />
        </span>
      }
      action={<span className="text-xs text-muted-foreground">{t('adminPages.home.progressTotal', { kind: t(`adminPages.orders.kinds.${kind}`), count: total(kind) })}</span>}
    >
      <div className="overflow-x-auto pb-1">
        <ol className="flex min-w-[480px] pt-2">
          {KIND_STEPS[kind].map((s, i, all) => (
            <li key={s} className="relative flex flex-1 flex-col items-center gap-2">
              {i < all.length - 1 && <span aria-hidden className="absolute top-[7px] left-1/2 h-0.5 w-full bg-primary" />}
              <span className="relative size-4 rounded-full border-2 border-primary bg-card" />
              <span className="text-xs text-muted-foreground">{t(`adminPages.steps.${s}`)}</span>
              <Link to={`/admin/orders/${kind}`} className="text-2xl font-extrabold tabular-nums hover:underline">
                {counts[kind][i]}
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </Panel>
  )
}

function NoticeCard() {
  const { t } = useTranslation()
  const { data } = useNotices(1)
  return (
    <Panel
      title={t('adminPages.home.notices')}
      action={
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" nativeButton={false} render={<Link to="/admin/settings/notices?compose=1" />}>
            {t('adminPages.home.write')}
          </Button>
          <Link to="/admin/settings/notices" className="text-[13px] font-semibold text-primary hover:underline">
            {t('adminPages.more')} ›
          </Link>
        </div>
      }
    >
      <ul className="divide-y divide-divider">
        {/* 관리자 목록엔 초안·예약·종료·보관도 섞여 있어 고객에게 보이는 공지만 */}
        {(data?.items ?? []).filter((n) => noticeState(n) === 'live').slice(0, 3).map((n) => (
          <li key={n.id}>
            <Link to={`/admin/settings/notices?id=${n.id}`} className="flex items-center gap-2.5 py-3 hover:underline">
              <Badge variant={n.pinned ? 'danger' : 'info'}>{n.pinned ? t('home.notice.important') : t('home.notice.normal')}</Badge>
              <span className="min-w-0 flex-1 truncate text-sm">{n.title}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{day(n.startsAt)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function MonthlyChart({ year, monthly }: Pick<AdminDashboard, 'year' | 'monthly'>) {
  const { t } = useTranslation()
  const config = {
    prev: { label: String(year - 1), color: 'var(--chart-soft)' },
    curr: { label: String(year), color: 'var(--primary)' },
  } satisfies ChartConfig
  const data = monthly.map(([prev, curr], i) => ({ month: `${i + 1}월`, prev: Number(prev), curr: Number(curr) }))
  return (
    <Panel
      title={t('adminPages.home.monthly')}
      action={
        <div className="flex gap-3 text-xs text-muted-foreground">
          {(['prev', 'curr'] as const).map((k) => (
            <span key={k} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: config[k].color }} />
              {config[k].label}
            </span>
          ))}
        </div>
      }
    >
      <ChartContainer config={config} className="aspect-auto h-60 w-full">
        <BarChart data={data} margin={{ left: -16, right: 0 }} barGap={2}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={11} />
          <YAxis tickLine={false} axisLine={false} fontSize={11} tickFormatter={(v: number) => `${num(v / 10000)}만`} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Bar dataKey="prev" fill="var(--color-prev)" radius={[3, 3, 0, 0]} maxBarSize={12} />
          <Bar dataKey="curr" fill="var(--color-curr)" radius={[3, 3, 0, 0]} maxBarSize={12} />
        </BarChart>
      </ChartContainer>
    </Panel>
  )
}

function TopCustomers({ customers }: { customers: AdminDashboard['topCustomers'] }) {
  const { t } = useTranslation()
  const max = Math.max(1, ...customers.map((c) => Number(c.amount)))
  return (
    <Panel title={<>{t('adminPages.home.topCustomers')} <span className="text-xs font-normal text-muted-foreground">{t('adminPages.home.last30')}</span></>}>
      <ul className="space-y-4">
        {customers.map((c) => (
          <li key={c.id} className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold">{c.name}</span>
              <span className="tabular-nums">
                <span className="mr-2 text-muted-foreground">{t('adminPages.count', { count: c.orders })}</span>
                <b>{num(Number(c.amount))} {t('adminPages.yuanUnit')}</b>
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary" style={{ width: `${(Number(c.amount) / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

const ISSUE_BADGE = { new: 'info', delay: 'danger', deposit: 'warning', missing: 'neutral' } as const

/** 이슈가 여는 곳: 신규는 확인 화면, 예치금은 고객, 나머지는 그 오더 */
const issueTo = (i: AdminIssue) => (i.type === 'new' ? '/admin/orders/incoming' : i.type === 'deposit' ? `/admin/customers/${i.id}` : `/admin/orders/${i.id}`)

function RecentIssues({ issues }: { issues: AdminIssue[] }) {
  const { t } = useTranslation()
  return (
    <Panel title={t('adminPages.home.issues')}>
      <ul className="divide-y divide-divider">
        {issues.map((i) => (
          <li key={`${i.type}${i.id}`}>
            <Link to={issueTo(i)} className="flex gap-3 py-3 first:pt-0 hover:bg-muted/40">
              <Badge variant={ISSUE_BADGE[i.type]} className="mt-0.5">
                {t(`adminPages.home.issueTypes.${i.type}`)}
              </Badge>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">{i.title}</div>
                <div className="truncate text-xs text-muted-foreground">{[i.orderCode && shortCode(i.orderCode), i.meta].filter(Boolean).join(' | ')}</div>
              </div>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{day(i.at)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

/** 관리자 홈: 신규 오더 바로가기, 지표, 단계별 현황, 공지, 거래액, 이슈 */
export default function AdminHome() {
  const { t } = useTranslation()
  const admin = useAdminUser()
  const k = 'adminPages.home.kpi'
  const { data } = useAdminDashboard()
  if (!data) return null
  const vs = (m: { diff: number }) => t(`${k}.vsYesterday`, { diff: `${m.diff > 0 ? '+' : ''}${m.diff}` })
  const last = data.lastIncoming
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-4 pb-1">
        <div>
          <h1 className="text-2xl font-bold">{t('adminPages.home.greeting', { name: admin.name })}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('adminPages.home.sub')}</p>
        </div>
        <Link
          to="/admin/orders/incoming"
          className="flex items-center gap-3 rounded-xl bg-primary px-5 py-3 text-primary-foreground shadow-md transition-opacity hover:opacity-90"
        >
          <Mail className="size-5" />
          <span>
            <span className="block text-[15px] font-bold">{t('adminPages.home.cta')}</span>
            {last && (
              <span className="block text-xs opacity-80">
                {t('adminPages.home.ctaSub', {
                  at: new Date(last.at).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' }),
                  customer: last.customer,
                })}
              </span>
            )}
          </span>
          <span className="ml-2 rounded-md bg-white px-2 py-0.5 text-sm font-bold text-destructive dark:text-red-700">
            {t('adminPages.count', { count: data.newOrders })}
          </span>
        </Link>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi to="/admin/orders/incoming" className="ring-primary" icon={<Mail className="size-5" />} iconClass="bg-primary-soft text-primary" label={t(`${k}.newOrders`)} value={<span className="text-primary">{data.newOrders}</span>} note={t(`${k}.newOrdersNote`)} noteClass="text-primary" />
        <Kpi to="/admin/orders" icon={<Package className="size-5" />} iconClass="bg-primary-soft text-primary" label={t(`${k}.active`)} value={data.active.value} note={vs(data.active)} noteClass="text-success" />
        <Kpi to="/admin/orders" icon={<Clock className="size-5" />} iconClass="bg-danger-subtle text-destructive" label={t(`${k}.delayed`)} value={<span className="text-destructive">{data.delayed.value}</span>} note={vs(data.delayed)} noteClass="text-success" />
        <Kpi to="/admin/orders/logistics" icon={<Truck className="size-5" />} iconClass="bg-success-soft text-success" label={t(`${k}.shipToday`)} value={data.shipToday.value} note={vs(data.shipToday)} />
        <Kpi to="/admin/customers" icon={<CreditCard className="size-5" />} iconClass="bg-warning-soft text-warning" label={t(`${k}.shortage`)} value={<span className="text-warning">{data.shortage}</span>} note={t(`${k}.shortageNote`)} noteClass="text-warning" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <StepProgress counts={data.stepCounts} />
        <NoticeCard />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <MonthlyChart year={data.year} monthly={data.monthly} />
        <TopCustomers customers={data.topCustomers} />
        <RecentIssues issues={data.issues} />
      </div>
    </div>
  )
}
