import { Settings, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink } from 'react-router'
import logoDark from '@/assets/logo-dark.svg'
import logo from '@/assets/logo.svg'
import { cn } from '@/lib/utils'
import { SettingsDialog } from './settings-dialog'

export type NavItem = {
  to: string
  label: string
  /** 사이드바·모바일 하단 탭 아이콘 */
  icon: LucideIcon
  /** 사이드바 오른쪽 숫자 (0이면 숨김) */
  badge?: number
}

type User = {
  name: string
  company: string
}

/** 라이트/다크에 맞는 로고 (다크는 글자만 밝게 바꾼 버전) */
export function Logo({ className }: { className?: string }) {
  return (
    <>
      <img src={logo} alt="BEN Logistics" className={cn('w-auto dark:hidden', className)} />
      <img src={logoDark} alt="BEN Logistics" className={cn('hidden w-auto dark:block', className)} />
    </>
  )
}

function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <div className={cn('flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground', className)}>
      {name[0]}
    </div>
  )
}

/** 데스크톱(lg 이상): 왼쪽 고정 사이드바 (시안: 로고 · 사용자 카드 · 아이콘 메뉴). 사용자 카드를 누르면 설정 모달 */
export function Sidebar({ items, user }: { items: NavItem[]; user: User }) {
  const { t } = useTranslation()
  const [settingsOpen, setSettingsOpen] = useState(false)

  return (
    <aside className="sticky top-0 hidden h-svh w-62 shrink-0 flex-col overflow-y-auto border-r bg-sidebar px-4 py-6 lg:flex">
      <div className="mb-6 px-2">
        <Logo className="h-9" />
      </div>
      <button
        type="button"
        onClick={() => setSettingsOpen(true)}
        aria-label={t('nav.openSettings')}
        title={t('nav.openSettings')}
        className="mb-6 flex items-center gap-3 rounded-xl bg-muted/60 p-3 text-left transition-colors hover:bg-accent"
      >
        <Avatar name={user.name} className="size-10 text-base" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-bold">{t('common.customerName', { name: user.name })}</div>
          <div className="truncate text-xs text-muted-foreground">{user.company}</div>
        </div>
      </button>
      <nav className="flex flex-col gap-1.5">
        {items.map(({ to, label, icon: Icon, badge }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'} // 홈만 정확히, 나머지는 하위 화면(장바구니 등)에서도 선택 표시
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-lg px-3.5 py-3 text-[15px] font-medium transition-colors',
                isActive
                  ? 'bg-primary font-semibold text-primary-foreground'
                  : 'text-sidebar-foreground hover:bg-accent hover:text-accent-foreground',
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon className="size-5 shrink-0" />
                {label}
                {!!badge && (
                  <span
                    className={cn(
                      'ml-auto min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-bold tabular-nums',
                      isActive ? 'bg-primary-foreground text-primary' : 'bg-destructive text-white',
                    )}
                  >
                    {badge}
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} showLogout />
    </aside>
  )
}

/** 모바일(lg 미만): 상단 로고 + 설정 + 내 정보 */
export function MobileHeader({ user, profileTo, extra }: { user: User; profileTo: string; extra?: ReactNode }) {
  const { t } = useTranslation()
  const [settingsOpen, setSettingsOpen] = useState(false)

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b bg-sidebar px-4 lg:hidden">
      <Logo className="h-7 sm:h-9" />
      <div className="flex items-center gap-0.5 sm:gap-1">
        {extra}
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label={t('nav.openSettings')}
          className="rounded-full p-1.5 text-muted-foreground hover:bg-muted sm:p-2"
        >
          <Settings className="size-5" />
        </button>
        <NavLink to={profileTo} aria-label={t('nav.myInfo')}>
          <Avatar name={user.name} />
        </NavLink>
      </div>
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} showLogout />
    </header>
  )
}

/** 모바일(lg 미만): 하단 고정 탭 바. 아이폰 홈 바 영역만큼 아래 여백을 둔다 */
export function BottomTabBar({ items }: { items: NavItem[] }) {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-20 grid border-t bg-sidebar pb-[env(safe-area-inset-bottom)] lg:hidden"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'} // 홈만 정확히, 나머지는 하위 화면(장바구니 등)에서도 선택 표시
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center gap-1 py-2 text-[11px]',
              isActive ? 'font-semibold text-primary' : 'text-muted-foreground',
            )
          }
        >
          <Icon className="size-5" />
          <span className="truncate">{label}</span>
        </NavLink>
      ))}
    </nav>
  )
}
