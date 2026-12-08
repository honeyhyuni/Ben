import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router'
import { Pager } from '@/components/pager'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { useManagers } from '../customers/data'
import { useAdminUser } from '../me'
import { panel, td, th } from '../styles'
import { PageHead, Panel, Pick } from '../ui'
import { PAGE_SIZE, useActivities, useStaff, type ActivityArea } from './data'
import { Notices } from './notices'
import { Roles } from './staff'

type Section = 'notices' | 'roles' | 'activity'
const p = 'adminPages.settings'
const AREAS: ActivityArea[] = ['CUSTOMER', 'DEPOSIT', 'FACTORY', 'NOTICE', 'STAFF', 'FINANCE', 'AUTH']
const ALL = 'all'

function Activity() {
  const { t } = useTranslation()
  const [who, setWho] = useState(ALL)
  const [area, setArea] = useState(ALL)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const { data: managers = [] } = useManagers()
  // 담당자 목록은 활성 운영자만이라, 수퍼관리자는 정지된 운영자 이름도 운영자 목록에서 찾는다
  const { data: staff = [] } = useStaff(useAdminUser().role === 'SUPER')
  const { data, isPending, isError } = useActivities({
    actorUserId: who === ALL ? undefined : who,
    area: area === ALL ? undefined : area,
    from: from ? `${from}T00:00:00+09:00` : undefined,
    to: to ? `${to}T23:59:59+09:00` : undefined,
    page,
  })
  const rows = data?.items ?? []
  const name = (id: string | null) => (id ? (managers.find((m) => m.userId === id)?.name ?? staff.find((s) => s.id === id)?.name ?? t(`${p}.activity.unknown`)) : t(`${p}.activity.system`))
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setPage(1)
  }
  return (
    <Panel
      title={t(`${p}.activity.title`)}
      action={
        <div className="flex flex-wrap items-center gap-2">
          <Pick className="w-32" label={t(`${p}.activity.allStaff`)} value={who} onChange={reset(setWho)} options={[{ value: ALL, label: t(`${p}.activity.allStaff`) }, ...managers.map((m) => ({ value: m.userId, label: m.name }))]} />
          <Pick className="w-32" label={t(`${p}.activity.allMenus`)} value={area} onChange={reset(setArea)} options={[{ value: ALL, label: t(`${p}.activity.allMenus`) }, ...AREAS.map((a) => ({ value: a, label: t(`${p}.activity.areas.${a}`) }))]} />
          <Input type="date" className="h-10 w-36" value={from} max={to || undefined} onChange={(e) => reset(setFrom)(e.target.value)} aria-label={t(`${p}.activity.from`)} />
          ~
          <Input type="date" className="h-10 w-36" value={to} min={from || undefined} onChange={(e) => reset(setTo)(e.target.value)} aria-label={t(`${p}.activity.to`)} />
        </div>
      }
    >
      <p className="-mt-3 mb-4 text-xs text-muted-foreground">{t(`${p}.activity.desc`)}</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead>
            <tr className="bg-muted/40">
              {(['at', 'who', 'menu', 'text'] as const).map((c) => (
                <th key={c} className={th}>{t(`${p}.activity.cols.${c}`)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} className="py-10 text-center text-sm text-muted-foreground">
                  {t(isPending ? 'adminPages.deposit.loading' : isError ? 'adminPages.deposit.loadError' : `${p}.activity.empty`)}
                </td>
              </tr>
            )}
            {rows.map((a) => (
              <tr key={a.id} className="border-b border-divider">
                <td className={cn(td, 'text-muted-foreground tabular-nums')}>{new Date(a.createdAt).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })}</td>
                <td className={cn(td, 'font-bold')}>{name(a.actorUserId)}</td>
                <td className={td}><Badge variant="neutral">{t(`${p}.activity.areas.${a.area}`)}</Badge></td>
                <td className={cn(td, 'whitespace-normal')}>
                  {t(`${p}.activity.actions.${a.action}`, { defaultValue: a.action })}
                  {a.reason && <span className="ml-1.5 text-xs text-muted-foreground">({a.reason})</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} total={data?.total ?? 0} pageSize={PAGE_SIZE} onChange={setPage} className="mt-3" />
    </Panel>
  )
}

/** 설정: 왼쪽 하위 메뉴 + 공지사항·관리자 권한·활동 기록 */
export default function AdminSettings({ section }: { section: Section }) {
  const { t } = useTranslation()
  const links: { key: Section | 'site'; to?: string }[] = [
    { key: 'notices', to: '/admin/settings/notices' },
    { key: 'roles', to: '/admin/settings/roles' },
    { key: 'activity', to: '/admin/settings/activity' },
    { key: 'site' },
  ]
  return (
    <div>
      <PageHead title={t(`${p}.title`)} desc={t(`${p}.desc`)} />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav className={cn(panel, 'flex gap-1 overflow-x-auto p-2 lg:flex-col')}>
          {links.map((l) =>
            l.to ? (
              <NavLink
                key={l.key}
                to={l.to}
                className={({ isActive }) => cn('shrink-0 rounded-lg px-3 py-2.5 text-sm', isActive ? 'bg-primary-soft font-semibold text-primary' : 'hover:bg-muted')}
              >
                {t(`${p}.menu.${l.key}`)}
              </NavLink>
            ) : (
              <span key={l.key} aria-disabled className="flex shrink-0 items-center justify-between gap-2 border-divider px-3 py-2.5 text-sm text-subtle-foreground lg:mt-1 lg:border-t">
                {t(`${p}.menu.${l.key}`)}
                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px]">{t('admin.tags.hold')}</span>
              </span>
            ),
          )}
        </nav>
        {section === 'notices' && <Notices />}
        {section === 'roles' && <Roles />}
        {section === 'activity' && <Activity />}
      </div>
    </div>
  )
}
