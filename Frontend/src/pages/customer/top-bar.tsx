import { Popover } from '@base-ui/react/popover'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, Search, ShoppingCart } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, useNavigate } from 'react-router'
import { getJson, must, postJson } from '@/lib/api'
import { day } from '@/lib/format'
import { cn } from '@/lib/utils'
import { NOTIFY_KEY } from './notices/data'

// 고객 상단 바 (시안: 화면 제목 · 장바구니 · 검색 · 알림 · 프로필)

const iconButton = 'relative rounded-full p-1.5 text-muted-foreground hover:bg-muted lg:p-2'
const popup = 'w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl bg-popover text-popover-foreground shadow-lg ring-1 ring-foreground/10'

type Source = 'NOTICE' | 'DEPOSIT'
type Note = { id: string; source: Source; text: string; at: string; read: boolean; to: string }

// BE GET /api/notifications: 공지와 예치금 알림을 따로 준다 (안 읽은 개수는 없음)
// ponytail: 두 목록의 최근 20건씩을 합쳐 최신순 20건만. 전체는 공지·예치금 화면에서 본다. 1분마다 다시 읽고, 실시간이 필요하면 SSE로 바꾼다
const useNotifications = () =>
  useQuery({
    queryKey: NOTIFY_KEY,
    queryFn: async () => {
      const d = await must(
        getJson<{
          notices: { id: string; title: string; startsAt: string; read: boolean }[]
          alerts: { id: string; message: string; createdAt: string; read: boolean }[]
        }>('/api/notifications?pageSize=20'),
      )
      const list: Note[] = [
        ...d.notices.map((n) => ({ id: n.id, source: 'NOTICE' as const, text: n.title, at: n.startsAt, read: n.read, to: `/notices?id=${n.id}` })),
        ...d.alerts.map((a) => ({ id: a.id, source: 'DEPOSIT' as const, text: a.message, at: a.createdAt, read: a.read, to: '/deposit' })),
      ]
      return list.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20)
    },
    refetchInterval: 60_000,
  })

/** 알림: 안 읽은 게 있으면 빨간 점. 공지는 공지 화면에서 열 때 읽음 처리되고, 예치금 알림은 누를 때 읽음 처리 */
export function NotificationBell() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const { data: items = [] } = useNotifications()

  const go = async (n: Note) => {
    setOpen(false)
    navigate(n.to)
    if (n.source === 'DEPOSIT' && !n.read) {
      await postJson(`/api/notifications/${n.id}/read`, { source: n.source })
      await qc.invalidateQueries({ queryKey: NOTIFY_KEY })
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger aria-label={t('topBar.notifications')} className={iconButton}>
        <Bell className="size-5" />
        {items.some((n) => !n.read) && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-destructive ring-2 ring-background" />}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={6} align="end" className="isolate z-50">
          <Popover.Popup className={popup}>
            <Popover.Title className="border-b px-4 py-3 text-sm font-bold">{t('topBar.notifications')}</Popover.Title>
            {items.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-muted-foreground">{t('topBar.empty')}</p>
            ) : (
              <ul className="max-h-96 divide-y divide-divider overflow-y-auto">
                {items.map((n) => (
                  <li key={`${n.source}:${n.id}`}>
                    <button type="button" onClick={() => go(n)} className={cn('flex w-full items-start gap-2.5 px-4 py-3 text-left hover:bg-muted/60', !n.read && 'bg-primary-soft/30')}>
                      <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-primary')} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-semibold text-muted-foreground">{t(`topBar.sources.${n.source}`)}</span>
                        <span className="block text-[13px] break-words">{n.text}</span>
                      </span>
                      <span className="text-[11px] text-subtle-foreground tabular-nums">{day(n.at)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** 검색: 누르면 입력칸이 뜨고, 결과는 /search?q= 화면에서 본다 */
export function SearchButton() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const q = String(new FormData(e.currentTarget).get('q') ?? '').trim()
    if (!q) return
    setOpen(false)
    navigate(`/search?${new URLSearchParams({ q })}`)
  }
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger aria-label={t('topBar.search')} className={iconButton}>
        <Search className="size-5" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={6} align="end" className="isolate z-50">
          <Popover.Popup className={cn(popup, 'p-2')}>
            <form onSubmit={submit} className="relative">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                name="q"
                maxLength={100}
                autoFocus
                aria-label={t('topBar.search')}
                placeholder={t('topBar.searchPlaceholder')}
                className="h-10 w-full rounded-lg border bg-muted/40 pr-3 pl-9 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
              />
            </form>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** 장바구니 아이콘 + 담은 상품 수 */
export function CartLink({ count }: { count: number }) {
  const { t } = useTranslation()
  return (
    <NavLink to="/sourcing/cart" aria-label={t('sourcing.cart')} className={iconButton}>
      <ShoppingCart className="size-5" />
      {count > 0 && (
        <span className="absolute top-0.5 right-0.5 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground tabular-nums">
          {count}
        </span>
      )}
    </NavLink>
  )
}

/** 데스크톱(lg 이상) 상단 바: 왼쪽 화면 제목, 오른쪽 장바구니·검색·알림·프로필 */
export function TopBar({ title, cartCount, userName }: { title: string; cartCount: number; userName: string }) {
  const { t } = useTranslation()
  return (
    <header className="sticky top-0 z-20 hidden h-[72px] items-center justify-between border-b bg-sidebar px-8 lg:flex">
      <h2 className="truncate text-[22px] font-bold">{title}</h2>
      <div className="flex items-center gap-2">
        <CartLink count={cartCount} />
        <SearchButton />
        <NotificationBell />
        <NavLink to="/me" aria-label={t('topBar.profile')} className="ml-2 flex size-10 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary">
          {userName[0]}
        </NavLink>
      </div>
    </header>
  )
}
