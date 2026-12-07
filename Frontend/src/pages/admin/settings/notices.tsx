import { Pin } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { Pager } from '@/components/pager'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { day, kstDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useCustomerList } from '../customers/data'
import { FileBox } from '../file-box'
import { td, th } from '../styles'
import { Panel, Switch } from '../ui'
import { noticeState, PAGE_SIZE, useNotice, useNoticeFiles, useNotices, useSettingsActions, type NoticeDetail, type NoticeInput } from './data'

const p = 'adminPages.settings.notices'
const STATE_BADGE = { draft: 'neutral', scheduled: 'info', live: 'success', ended: 'neutral', archived: 'neutral' } as const

/** 첨부: 저장된 공지에만 올릴 수 있다 */
function Attachments({ id }: { id: string }) {
  const { t } = useTranslation()
  const { data: files = [] } = useNoticeFiles(id)
  const { uploadNoticeFile, removeNoticeFile } = useSettingsActions()
  return (
    <div className="space-y-2">
      <div className="text-[13px] font-semibold">{t(`${p}.fields.files`)}</div>
      <FileBox
        files={files}
        urlOf={(fileId) => `/api/admin/notices/${id}/files/${fileId}/download`}
        upload={(file) => uploadNoticeFile(id, file)}
        remove={(fileId) => removeNoticeFile(id, fileId)}
        hint={t(`${p}.filesHint`)}
      />
    </div>
  )
}

/** 공지 작성·수정. initial이 있으면 수정 (PUT은 전체 저장) */
function Composer({ initial, onClose }: { initial?: NoticeDetail; onClose: (savedId?: string) => void }) {
  const { t } = useTranslation()
  const customers = useCustomerList()
  const { saveNotice, archiveNotice } = useSettingsActions()
  const [title, setTitle] = useState(initial?.title ?? '')
  const [body, setBody] = useState(initial?.body ?? '')
  const [audience, setAudience] = useState<NoticeInput['audience']>(initial?.audience ?? 'ALL')
  const [accountIds, setAccountIds] = useState<string[]>(initial?.accountIds ?? [])
  const [from, setFrom] = useState(() => kstDate(initial?.startsAt))
  const [to, setTo] = useState(initial?.endsAt ? kstDate(initial.endsAt) : '')
  const [pinned, setPinned] = useState(initial?.pinned ?? false)
  const [popup, setPopup] = useState(initial?.popup ?? false)
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)

  const valid = !!title.trim() && !!body.trim() && !!from && (!to || to >= from) && (audience === 'ALL' || accountIds.length > 0)
  const save = async (status: NoticeInput['status']) => {
    if (!valid) return toast.error(t(`${p}.required`))
    setBusy(true)
    // 날짜만 고르므로 시작은 한국시간 0시, 종료는 그날 끝까지
    const saved = await saveNotice(
      {
        title: title.trim(),
        body: body.trim(),
        audience,
        accountIds: audience === 'ALL' ? [] : accountIds,
        status,
        pinned,
        popup,
        startsAt: `${from}T00:00:00+09:00`,
        endsAt: to ? `${to}T23:59:59+09:00` : null,
      },
      initial?.id,
    )
    setBusy(false)
    if (!saved) return
    toast.success(t(status === 'PUBLISHED' ? `${p}.published` : 'adminPages.draftSaved'))
    onClose(saved === true ? undefined : saved.id)
  }
  const archive = async () => {
    if (!initial || !window.confirm(t(`${p}.archiveConfirm`))) return
    setBusy(true)
    const ok = await archiveNotice(initial.id)
    setBusy(false)
    if (ok) {
      toast.success(t(`${p}.archived`))
      onClose()
    }
  }

  return (
    <Panel
      title={t(initial ? `${p}.edit` : `${p}.compose`)}
      action={
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setPreview((v) => !v)}>{t(`${p}.preview`)}</Button>
          {initial && initial.status !== 'ARCHIVED' && <Button variant="outline" className="text-destructive" disabled={busy} onClick={archive}>{t(`${p}.archive`)}</Button>}
          <Button variant="outline" disabled={busy || !valid} onClick={() => save('DRAFT')}>{t('adminPages.saveDraft')}</Button>
          <Button className="font-bold" disabled={busy || !valid} onClick={() => save('PUBLISHED')}>{t(`${p}.publish`)}</Button>
        </div>
      }
    >
      <div className="space-y-4">
        <label className="block space-y-1.5 text-[13px] font-semibold">
          {t(`${p}.fields.title`)}
          <Input className="h-11" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 text-[13px] font-semibold">
            {t(`${p}.fields.target`)}
            <div className="flex flex-wrap gap-2">
              {(['ALL', 'SELECTED'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={audience === v}
                  onClick={() => setAudience(v)}
                  className={cn('rounded-lg border px-3 py-2 text-[13px]', audience === v ? 'border-primary bg-primary-soft font-semibold text-primary' : 'font-normal hover:bg-muted')}
                >
                  {t(`${p}.targets.${v}`)}
                </button>
              ))}
            </div>
            {audience === 'SELECTED' && (
              <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg border p-2 font-normal">
                {customers.map((c) => (
                  <li key={c.id}>
                    <label className="flex items-center gap-2 text-[13px]">
                      <input
                        type="checkbox"
                        className="accent-primary"
                        checked={accountIds.includes(c.id)}
                        onChange={(e) => setAccountIds((l) => (e.target.checked ? [...l, c.id] : l.filter((x) => x !== c.id)))}
                      />
                      {c.name}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="space-y-1.5 text-[13px] font-semibold">
            {t(`${p}.fields.period`)}
            <div className="flex items-center gap-2">
              <Input type="date" className="h-10" value={from} onChange={(e) => setFrom(e.target.value)} aria-label={t(`${p}.fields.from`)} />
              ~
              <Input type="date" className="h-10" value={to} min={from} onChange={(e) => setTo(e.target.value)} aria-label={t(`${p}.fields.to`)} />
            </div>
            <p className="text-xs font-normal text-muted-foreground">{t(`${p}.periodHint`)}</p>
          </div>
        </div>
        {/* ponytail: 서식 편집기는 없이 일반 텍스트. BE도 본문을 HTML로 넣지 않는 일반 텍스트로 다룬다 */}
        <label className="block space-y-1.5 text-[13px] font-semibold">
          {t(`${p}.fields.body`)}
          <Textarea rows={8} maxLength={20000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t(`${p}.bodyPlaceholder`)} />
        </label>
        {preview && (
          <div className="rounded-xl border bg-muted/40 p-4">
            <div className="mb-2 flex items-center gap-2">
              <Badge variant={pinned ? 'danger' : 'info'}>{t(pinned ? 'home.notice.important' : 'home.notice.normal')}</Badge>
              <b className="text-sm">{title || '-'}</b>
            </div>
            <p className="text-sm leading-relaxed whitespace-pre-line">{body || '-'}</p>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {initial ? <Attachments id={initial.id} /> : <p className="text-xs text-muted-foreground">{t(`${p}.filesAfterSave`)}</p>}
          <div className="space-y-2.5 text-[13px]">
            <div className="font-semibold">{t(`${p}.fields.display`)}</div>
            <div className="flex items-center justify-between">
              {t(`${p}.pin`)}
              <Switch checked={pinned} onChange={setPinned} label={t(`${p}.pin`)} />
            </div>
            <div className="flex items-center justify-between">
              {t(`${p}.popup`)}
              <Switch checked={popup} onChange={setPopup} label={t(`${p}.popup`)} />
            </div>
          </div>
        </div>
      </div>
    </Panel>
  )
}

/** 공지사항: 목록 + 작성(?compose=1) / 수정(?id=) */
export function Notices() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const [page, setPage] = useState(1)
  const { data, isPending } = useNotices(page)
  const editId = params.get('id') ?? undefined
  const { data: editing, isError } = useNotice(editId)
  const composing = params.get('compose') === '1'
  const rows = data?.items ?? []
  const close = (savedId?: string) => setParams(savedId ? { id: savedId } : {}, { replace: true })

  return (
    <div className="space-y-4">
      <Panel title={t(`${p}.title`)} action={<Button className="font-bold" onClick={() => setParams({ compose: '1' }, { replace: true })}>{t(`${p}.write`)}</Button>}>
        <p className="-mt-3 mb-4 text-xs text-muted-foreground">{t(`${p}.desc`)}</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead>
              <tr className="bg-muted/40">
                {(['pinned', 'title', 'target', 'period', 'state', 'views'] as const).map((c) => (
                  <th key={c} className={cn(th, c === 'views' && 'text-right')}>{t(`${p}.cols.${c}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-muted-foreground">{t(isPending ? 'adminPages.deposit.loading' : `${p}.empty`)}</td>
                </tr>
              )}
              {rows.map((n) => {
                const state = noticeState(n)
                return (
                  <tr
                    key={n.id}
                    onClick={() => setParams({ id: n.id }, { replace: true })}
                    className={cn('cursor-pointer border-b border-divider hover:bg-muted/40', editId === n.id && 'bg-primary-soft/40')}
                  >
                    <td className={td}>{n.pinned && <Pin className="size-4 text-destructive" />}</td>
                    <td className={cn(td, 'font-semibold whitespace-normal')}>{n.title}</td>
                    <td className={td}>{t(`${p}.targets.${n.audience}`)}</td>
                    <td className={cn(td, 'tabular-nums')}>{`${day(n.startsAt)} ~ ${n.endsAt ? day(n.endsAt) : ''}`}</td>
                    <td className={td}><Badge variant={STATE_BADGE[state]}>{t(`${p}.states.${state}`)}</Badge></td>
                    <td className={cn(td, 'text-right tabular-nums')}>{n.views}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <Pager page={page} total={data?.total ?? 0} pageSize={PAGE_SIZE} onChange={setPage} className="mt-3" />
      </Panel>

      {composing && <Composer key="new" onClose={close} />}
      {editId && editing && <Composer key={editing.id} initial={editing} onClose={close} />}
      {editId && isError && <p className="py-6 text-center text-sm text-muted-foreground">{t(`${p}.notFound`)}</p>}
    </div>
  )
}
