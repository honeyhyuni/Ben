import { ChevronRight, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { FilterChips } from '@/components/filter-chips'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cny, day } from '@/lib/format'
import { cn } from '@/lib/utils'
import { panel, td, th } from '../styles'
import { PageHead } from '../ui'
import { PAGE_SIZE, useCustomers, type CustomerStatus } from './data'

const STATUSES = ['ALL', 'ACTIVE', 'SUSPENDED'] as const

/** 고객사 목록 (시안 없음). 검색·상태·페이지는 서버에서 거른다 */
export default function AdminCustomers() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const p = 'adminPages.customers'
  const [status, setStatus] = useState<'ALL' | CustomerStatus>('ALL')
  const [query, setQuery] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  // 글자마다 요청하지 않게 입력이 멈추면 검색
  useEffect(() => {
    const id = setTimeout(() => { setQ(query.trim()); setPage(1) }, 300)
    return () => clearTimeout(id)
  }, [query])
  const { data, isPending, isError } = useCustomers(q, status, page)
  const rows = data?.items ?? []
  const lastPage = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE))
  const cols = ['customer', 'owner', 'manager', 'balance', 'members', 'status', 'joined'] as const

  return (
    <div>
      <PageHead title={t(`${p}.title`)} desc={t(`${p}.desc`)} />
      <FilterChips
        options={STATUSES.map((v) => ({ value: v, label: t(`${p}.tabs.${v}`), count: v === status ? data?.total : undefined }))}
        value={status}
        onChange={(v) => { setStatus(v); setPage(1) }}
        className="mb-4"
      />
      <section className={cn(panel, 'overflow-hidden')}>
        <div className="p-4">
          <div className="relative w-full sm:w-72">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} maxLength={100} placeholder={t(`${p}.searchPlaceholder`)} aria-label={t('adminPages.search')} className="h-10 pl-9" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px]">
            <thead>
              <tr className="border-y bg-muted/40">
                {cols.map((c) => (
                  <th key={c} className={cn(th, ['balance', 'members'].includes(c) && 'text-right')}>{t(`${p}.cols.${c}`)}</th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {(isPending || isError || rows.length === 0) && (
                <tr>
                  <td colSpan={cols.length + 1} className="py-14 text-center text-sm text-muted-foreground">
                    {t(isPending ? `${p}.loading` : isError ? `${p}.loadError` : `${p}.empty`)}
                  </td>
                </tr>
              )}
              {rows.map((c) => {
                const balance = Number(c.balance)
                return (
                  <tr key={c.id} onClick={() => navigate(`/admin/customers/${c.id}`)} className="cursor-pointer border-b border-divider hover:bg-muted/40">
                    <td className={td}>
                      <div className="font-semibold">{c.name}</div>
                      <div className="text-xs text-muted-foreground">{c.customerNo ?? c.code}</div>
                    </td>
                    <td className={td}>
                      <div>{c.owner.name}</div>
                      <div className="text-xs text-muted-foreground">{c.owner.email}</div>
                    </td>
                    <td className={cn(td, !c.manager && 'text-muted-foreground')}>{c.manager?.name ?? t(`${p}.noManager`)}</td>
                    <td className={cn(td, 'text-right font-bold tabular-nums', balance < 0 && 'text-destructive')}>{cny(balance)}</td>
                    <td className={cn(td, 'text-right tabular-nums')}>{c.memberCount} / {c.memberLimit}</td>
                    <td className={td}>
                      <Badge variant={c.active ? 'success' : 'danger'}>{t(`${p}.tabs.${c.status}`)}</Badge>
                    </td>
                    <td className={cn(td, 'tabular-nums')}>{day(c.joinedAt)}</td>
                    <td className={cn(td, 'text-muted-foreground')}><ChevronRight className="size-4" /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {lastPage > 1 && (
          <div className="flex items-center justify-center gap-3 p-3 text-sm">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t(`${p}.prev`)}</Button>
            <span className="tabular-nums">{page} / {lastPage}</span>
            <Button size="sm" variant="outline" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>{t(`${p}.next`)}</Button>
          </div>
        )}
      </section>
    </div>
  )
}
