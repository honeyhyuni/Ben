import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { getJson, must } from '@/lib/api'
import { day } from '@/lib/format'

// 고객 통합 검색 (BE GET /api/search). 우리 고객사에 보이는 공지와 거래 중인 공장만, 종류별 10개까지
type Result = { notices: { id: string; title: string; startsAt: string }[]; factories: { id: string; name: string }[] }

export default function CustomerSearch() {
  const { t } = useTranslation()
  const q = (useSearchParams()[0].get('q') ?? '').trim()
  const { data, isPending, isError } = useQuery({
    queryKey: ['search', q],
    queryFn: () => must(getJson<Result>(`/api/search?${new URLSearchParams({ q })}`)),
    enabled: !!q,
  })
  const groups = [
    { key: 'notices', items: (data?.notices ?? []).map((n) => ({ id: n.id, label: n.title, note: day(n.startsAt), to: `/notices?id=${n.id}` })) },
    { key: 'factories', items: (data?.factories ?? []).map((f) => ({ id: f.id, label: f.name, note: '', to: `/factories/${f.id}` })) },
  ] as const
  const status = !q || isError ? (isError ? 'error' : 'empty') : isPending ? 'loading' : groups.every((g) => g.items.length === 0) ? 'empty' : null

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[22px] font-bold">{t('searchPage.title', { q })}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('searchPage.unavailable')}</p>
      </div>
      {status ? (
        <p className="rounded-2xl bg-card py-16 text-center text-sm text-muted-foreground ring-1 ring-border">{t(`searchPage.${status}`)}</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {groups.map((g) => (
            <section key={g.key} className="rounded-2xl bg-card p-5 ring-1 ring-border">
              <h2 className="mb-2 font-bold">
                {t(`searchPage.groups.${g.key}`)} <span className="text-muted-foreground">{g.items.length}</span>
              </h2>
              {g.items.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">-</p>
              ) : (
                <ul className="divide-y divide-divider">
                  {g.items.map((it) => (
                    <li key={it.id}>
                      <Link to={it.to} className="flex items-center gap-2 py-2.5 text-sm hover:underline">
                        <span className="min-w-0 flex-1 truncate">{it.label}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">{it.note}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
