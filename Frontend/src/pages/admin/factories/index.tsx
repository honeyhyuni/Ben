import { ChevronRight, Search } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { FilterChips } from '@/components/filter-chips'
import { Pager } from '@/components/pager'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { day } from '@/lib/format'
import { useDebounced } from '@/lib/hooks'
import { cn } from '@/lib/utils'
import { panel, td, th } from '../styles'
import { PageHead } from '../ui'
import { PAGE_SIZE, useAdminFactories, type FactoryStatus } from './data'

const p = 'adminPages.factories'

/** 공급망관리: 전체 공장 목록 (검색·상태·페이지는 서버) */
export default function AdminFactories() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [status, setStatus] = useState<'ALL' | FactoryStatus>('ALL')
  const [query, setQuery] = useState('')
  const q = useDebounced(query.trim())
  const [page, setPage] = useState(1)
  const { data, isPending, isError } = useAdminFactories(q, status, page)
  const rows = data?.items ?? []

  const tabs = (['ALL', 'ACTIVE', 'INACTIVE'] as const).map((v) => ({ value: v, label: t(`${p}.statusTabs.${v}`) }))
  const cols = ['factory', 'code', 'category', 'grade', 'status', 'created'] as const

  return (
    <div>
      <PageHead
        title={t(`${p}.title`)}
        desc={t(`${p}.desc`)}
        actions={<Button className="h-10 px-4 font-bold" nativeButton={false} render={<Link to="/admin/factories/new" />}>{t(`${p}.register`)}</Button>}
      />

      <FilterChips
        options={tabs}
        value={status}
        onChange={(v) => {
          setStatus(v)
          setPage(1)
        }}
        className="mb-4"
      />

      <section className={cn(panel, 'overflow-hidden')}>
        <div className="flex flex-wrap items-center gap-2 p-4">
          <div className="relative w-full sm:w-72">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => {
                setQuery(e.target.value)
                setPage(1)
              }} placeholder={t(`${p}.searchPlaceholder`)} aria-label={t('adminPages.search')} className="h-10 pl-9" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px]">
            <thead>
              <tr className="border-y bg-muted/40">
                {cols.map((c) => (
                  <th key={c} className={th}>{t(`${p}.cols.${c}`)}</th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={cols.length + 1} className="py-14 text-center text-sm text-muted-foreground">
                    {t(isPending ? 'adminPages.deposit.loading' : isError ? 'adminPages.deposit.loadError' : `${p}.empty`)}
                  </td>
                </tr>
              )}
              {rows.map((f) => (
                <tr key={f.id} onClick={() => navigate(`/admin/factories/${f.id}`)} className={cn('cursor-pointer border-b border-divider hover:bg-muted/40', f.status === 'INACTIVE' && 'opacity-60')}>
                  <td className={td}>
                    <Link to={`/admin/factories/${f.id}`} onClick={(e) => e.stopPropagation()} className="flex items-center gap-3">
                      <span className="flex size-9 items-center justify-center rounded-lg bg-primary-soft text-sm font-bold text-primary">{f.name[0]}</span>
                      <span>
                        <span className="block font-semibold">{f.name}</span>
                        <span className="block text-xs text-muted-foreground">{[f.legalName, f.region].filter(Boolean).join(' · ')}</span>
                      </span>
                    </Link>
                  </td>
                  <td className={cn(td, 'text-muted-foreground')}>{f.code}</td>
                  <td className={td}>{f.primaryCategory}</td>
                  <td className={td}><Badge variant="info">{t(`${p}.grades.${f.grade}`)}</Badge></td>
                  <td className={td}><Badge variant={f.status === 'ACTIVE' ? 'success' : 'neutral'}>{t(`${p}.statusTabs.${f.status}`)}</Badge></td>
                  <td className={cn(td, 'tabular-nums')}>{day(f.createdAt)}</td>
                  <td className={cn(td, 'text-muted-foreground')}><ChevronRight className="size-4" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager page={page} total={data?.total ?? 0} pageSize={PAGE_SIZE} onChange={setPage} className="border-t p-3" />
        <div className="border-t px-4 py-3 text-xs text-muted-foreground">{t(`${p}.footer`, { count: data?.total ?? 0 })}</div>
      </section>
    </div>
  )
}
