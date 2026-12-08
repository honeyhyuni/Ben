import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { getJson, must } from '@/lib/api'
import { day } from '@/lib/format'
import { PageHead, Panel } from './ui'

// 통합 검색 (BE GET /api/admin/search). 공지·공장·고객사를 종류별 10개까지
type Result = {
  notices: { id: string; title: string; createdAt: string }[]
  factories: { id: string; name: string }[]
  customers: { id: string; name: string }[]
}

export default function AdminSearch() {
  const { t } = useTranslation()
  const q = (useSearchParams()[0].get('q') ?? '').trim()
  const { data, isPending, isError } = useQuery({
    queryKey: ['admin', 'search', q],
    queryFn: () => must(getJson<Result>(`/api/admin/search?${new URLSearchParams({ q })}`)),
    enabled: !!q,
  })
  const groups = [
    { key: 'customers', items: (data?.customers ?? []).map((c) => ({ id: c.id, label: c.name, to: `/admin/customers/${c.id}` })) },
    { key: 'factories', items: (data?.factories ?? []).map((f) => ({ id: f.id, label: f.name, to: `/admin/factories/${f.id}` })) },
    { key: 'notices', items: (data?.notices ?? []).map((n) => ({ id: n.id, label: n.title, note: day(n.createdAt), to: `/admin/settings/notices?id=${n.id}` })) },
  ] as const
  const empty = groups.every((g) => g.items.length === 0)

  return (
    <div className="space-y-4">
      <PageHead title={t('adminPages.searchPage.title', { q })} desc={t('adminPages.searchPage.desc')} />
      {!q || (data && empty) || isError ? (
        <p className="py-16 text-center text-sm text-muted-foreground">{t(isError ? 'adminPages.searchPage.error' : 'adminPages.searchPage.empty')}</p>
      ) : isPending ? (
        <p className="py-16 text-center text-sm text-muted-foreground">{t('adminPages.deposit.loading')}</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {groups.map((g) => (
            <Panel key={g.key} title={`${t(`adminPages.searchPage.groups.${g.key}`)} ${g.items.length}`}>
              {g.items.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">-</p>
              ) : (
                <ul className="divide-y divide-divider">
                  {g.items.map((it) => (
                    <li key={it.id}>
                      <Link to={it.to} className="flex items-center gap-2 py-2.5 text-sm hover:underline">
                        <span className="min-w-0 flex-1 truncate">{it.label}</span>
                        {'note' in it && <span className="text-xs text-muted-foreground tabular-nums">{it.note}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          ))}
        </div>
      )}
    </div>
  )
}
