import { ChevronDown, Paperclip } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { Pager } from '@/components/pager'
import { Badge } from '@/components/ui/badge'
import { download } from '@/lib/download'
import { day } from '@/lib/format'
import { cn } from '@/lib/utils'
import { NOTIFY_KEY, PAGE_SIZE, markRead, useNotice, useNoticeFiles, useNotices } from './data'

/** 펼친 공지 본문 + 첨부. 처음 펼칠 때 읽음 처리 */
function Body({ id }: { id: string }) {
  const { t } = useTranslation()
  const { data, isError } = useNotice(id)
  const { data: files = [] } = useNoticeFiles(id)
  const qc = useQueryClient()
  useEffect(() => {
    // 상단 알림의 빨간 점도 같이 끈다
    markRead(id).then(() => qc.invalidateQueries({ queryKey: NOTIFY_KEY }))
  }, [id, qc])
  if (isError) return <p className="px-5 pb-5 text-sm text-muted-foreground">{t('home.notice.notFound')}</p>
  if (!data) return <p className="px-5 pb-5 text-sm text-muted-foreground">{t('home.notice.loading')}</p>
  return (
    <div className="space-y-3 px-5 pb-5">
      {/* body는 일반 텍스트. HTML로 넣지 않는다 */}
      <p className="text-sm leading-relaxed whitespace-pre-line text-foreground/90">{data.body}</p>
      {files.length > 0 && (
        <ul className="space-y-1.5">
          {files.map((f) => (
            <li key={f.id}>
              <button type="button" onClick={() => download(`/api/notices/${id}/files/${f.id}/download`)} className="flex items-center gap-1.5 text-[13px] text-primary hover:underline">
                <Paperclip className="size-3.5" />
                {f.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** 공지 목록. 누르면 그 자리에서 본문이 펼쳐진다 (?id=로 열린 상태 공유) */
export default function Notices() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const openId = params.get('id')
  const [page, setPage] = useState(1)
  const { data, isPending, isError } = useNotices(page)
  const rows = data?.items ?? []

  return (
    <div className="space-y-4">
      <h1 className="text-[22px] font-bold">{t('home.notice.title')}</h1>
      <ul className="divide-y divide-divider rounded-2xl bg-card ring-1 ring-border">
        {rows.length === 0 && (
          <li className="py-14 text-center text-sm text-muted-foreground">{t(isPending ? 'home.notice.loading' : isError ? 'home.notice.loadError' : 'home.notice.empty')}</li>
        )}
        {rows.map((n) => {
          const open = openId === n.id
          return (
            <li key={n.id}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setParams(open ? {} : { id: n.id }, { replace: true })}
                className="flex w-full items-center gap-2.5 px-5 py-4 text-left hover:bg-muted/50"
              >
                <Badge variant={n.pinned ? 'danger' : 'info'}>{n.pinned ? t('home.notice.important') : t('home.notice.normal')}</Badge>
                <span className="min-w-0 flex-1 text-sm font-semibold">{n.title}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{day(n.startsAt)}</span>
                <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
              </button>
              {open && <Body id={n.id} />}
            </li>
          )
        })}
      </ul>
      <Pager page={page} total={data?.total ?? 0} pageSize={PAGE_SIZE} onChange={setPage} />
    </div>
  )
}
