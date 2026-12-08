import { Popover } from '@base-ui/react/popover'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { getJson, must, postJson } from '@/lib/api'
import { day } from '@/lib/format'
import { cn } from '@/lib/utils'

// 운영자 알림 (BE GET /api/admin/notifications). 예치금 승인 요청·승인·반려
type Note = { id: string; type: 'DEPOSIT_PENDING' | 'DEPOSIT_APPROVED' | 'DEPOSIT_REJECTED' | string; message: string; readAt: string | null; createdAt: string }
const KEY = ['admin', 'notifications']

// ponytail: 1분마다 다시 읽는다. 실시간이 필요하면 SSE·웹소켓으로 바꾼다
const useNotifications = () =>
  useQuery({
    queryKey: KEY,
    queryFn: () => must(getJson<{ items: Note[]; unread: number }>('/api/admin/notifications?pageSize=20')),
    refetchInterval: 60_000,
  })

/** 상단 알림 버튼. 누르면 최근 20건, 항목을 누르면 읽음 처리하고 해당 화면으로 */
export function NotificationBell() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const { data } = useNotifications()
  const items = data?.items ?? []
  const unread = data?.unread ?? 0

  const go = async (n: Note) => {
    setOpen(false)
    navigate(n.type === 'DEPOSIT_PENDING' ? '/admin/deposit/approvals' : n.type === 'DEPOSIT_REJECTED' ? '/admin/deposit?tab=rejected' : '/admin/deposit')
    if (!n.readAt) {
      await postJson(`/api/admin/notifications/${n.id}/read`, {})
      await qc.invalidateQueries({ queryKey: KEY })
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger aria-label={t('admin.notifications')} className="relative rounded-full p-2 text-muted-foreground hover:bg-muted">
        <Bell className="size-5" />
        {unread > 0 && (
          <span className="absolute top-0.5 right-0.5 flex size-4 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-white tabular-nums">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={6} align="end" className="isolate z-50">
          <Popover.Popup className="w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl bg-popover text-popover-foreground shadow-lg ring-1 ring-foreground/10">
            <Popover.Title className="border-b px-4 py-3 text-sm font-bold">{t('admin.notifications')}</Popover.Title>
            {items.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-muted-foreground">{t('adminPages.notifications.empty')}</p>
            ) : (
              <ul className="max-h-96 divide-y divide-divider overflow-y-auto">
                {items.map((n) => (
                  <li key={n.id}>
                    <button type="button" onClick={() => go(n)} className={cn('flex w-full items-start gap-2.5 px-4 py-3 text-left hover:bg-muted/60', !n.readAt && 'bg-primary-soft/30')}>
                      <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-primary')} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-semibold">{t(`adminPages.notifications.types.${n.type as 'DEPOSIT_PENDING'}`, { defaultValue: n.type })}</span>
                        <span className="block text-xs break-words text-muted-foreground">{n.message}</span>
                      </span>
                      <span className="text-[11px] text-subtle-foreground tabular-nums">{day(n.createdAt)}</span>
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
