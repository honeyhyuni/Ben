import { ContextMenu } from '@base-ui/react/context-menu'
import { Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { FilePicker } from '@/components/file-picker'
import { FilePreview } from '@/components/file-preview'
import { buttonVariants } from '@/components/ui/button'
import { download } from '@/lib/download'
import { day } from '@/lib/format'
import { benFileGroups, fileUrl, useOrderActions, type OrderDetail } from '@/lib/orders'
import { cn } from '@/lib/utils'
import { Panel, Switch } from '../ui'
import { beforeOutbound } from './revert'

const p = 'adminPages.orderDetail.ben'
const ACCEPT = 'application/pdf,image/png,image/jpeg,image/webp'
type Group = ReturnType<typeof benFileGroups>[number]
const item = 'cursor-default rounded-md px-2.5 py-1.5 outline-none data-disabled:opacity-50 data-highlighted:bg-accent data-highlighted:text-accent-foreground'

/** BEN이 보낸 첨부파일: 종류별 칸마다 올리기와 고객 공개. 공개한 칸에 더 올리거나 교체한 파일은 바로 공개한다 */
export function BenFiles({ order }: { order: OrderDetail }) {
  const { t } = useTranslation()
  const { uploadBen, publishBen } = useOrderActions()
  const [busy, setBusy] = useState(false)
  // 우클릭 메뉴의 교체: 숨긴 파일 선택 창을 열고, 고른 파일로 이 파일을 바꾼다
  const picker = useRef<HTMLInputElement>(null)
  const target = useRef<{ g: Group; id: string }>(null)
  const active = order.status === 'active' // 올리기·교체는 진행 중에만 (BE 규칙)
  const isPublic = (g: Group) => g.files.length > 0 && g.files.every((f) => f.visible)

  const add = async (g: Group, picked: File[], replacesId?: string) => {
    setBusy(true)
    let ok = 0
    for (const f of picked) if (await uploadBen(order.id, g.kind, f, replacesId)) ok++
    // BE는 새 파일을 늘 비공개로 넣는다
    if (ok && isPublic(g)) await publishBen(order.id, g.kind, true)
    setBusy(false)
    if (ok) toast.success(t(`${p}.${replacesId ? 'replaced' : 'uploaded'}`, { count: ok }))
  }
  const publish = async (g: Group, visible: boolean) => {
    if (busy) return
    setBusy(true)
    if (await publishBen(order.id, g.kind, visible)) toast.success(t(`${p}.${visible ? 'published' : 'unpublished'}`))
    setBusy(false)
  }

  return (
    <Panel title={t(`${p}.title`)} action={<span className="text-xs text-muted-foreground">{t(`${p}.menuHint`)}</span>}>
      <FilePicker
        accept={ACCEPT}
        multiple={false}
        disabled={busy}
        inputRef={picker}
        onFiles={(picked) => target.current && add(target.current.g, picked, target.current.id)}
        className="hidden"
      >
        {null}
      </FilePicker>
      <div className="divide-y divide-divider">
        {benFileGroups(order).map((g) => {
          const name = t(`orderDetail.fileKinds.${g.label}`)
          // 마감서류는 배송 단계부터
          const canUpload = active && (g.kind !== 'CLOSING' || order.stage === 'delivery')
          const needed = g.kind === 'QC' && g.files.length === 0 && beforeOutbound(order)
          return (
            <section key={g.kind} id={g.kind} aria-label={name} className="scroll-mt-24 space-y-3 py-4 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold">{name}</h3>
                  <p className={cn('text-xs', needed ? 'text-destructive' : 'text-muted-foreground')}>
                    {g.files.length > 0
                      ? t(`${p}.summary`, { count: g.files.length, date: day(g.files[0].createdAt) })
                      : t(`${p}.${needed ? 'needed' : g.kind === 'CLOSING' && active && !canUpload ? 'later' : 'empty'}`)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {g.files.length > 0 && (
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      {t(`${p}.public`)}
                      <Switch checked={isPublic(g)} onChange={(v) => publish(g, v)} label={`${name} ${t(`${p}.public`)}`} />
                    </span>
                  )}
                  {canUpload && (
                    <FilePicker
                      accept={ACCEPT}
                      disabled={busy}
                      label={`${name} ${t(`${p}.upload`)}`}
                      onFiles={(picked) => add(g, picked)}
                      className={buttonVariants({ variant: needed ? 'default' : 'outline', size: 'sm' })}
                    >
                      <Upload /> {t(`${p}.upload`)}
                    </FilePicker>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(110px,1fr))] gap-3 empty:hidden">
                {g.files.map((f) => {
                  const url = fileUrl(order.id, f.id, true)
                  return (
                    <ContextMenu.Root key={f.id}>
                      {/* 크게 보기 창 안의 우클릭은 브라우저 기본 메뉴로 둔다 */}
                      <ContextMenu.Trigger className="min-w-0" onContextMenu={(e) => !e.currentTarget.contains(e.target as Node) && e.preventBaseUIHandler()}>
                        <FilePreview name={f.name} type={f.type} url={url} />
                      </ContextMenu.Trigger>
                      <ContextMenu.Portal>
                        <ContextMenu.Positioner className="z-50">
                          <ContextMenu.Popup className="min-w-32 rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md outline-none">
                            <ContextMenu.Item
                              className={item}
                              disabled={!canUpload || busy}
                              onClick={() => {
                                target.current = { g, id: f.id }
                                picker.current?.click()
                              }}
                            >
                              {t(`${p}.replace`)}
                            </ContextMenu.Item>
                            <ContextMenu.Item className={item} onClick={() => download(url)}>
                              {t('common.file.download')}
                            </ContextMenu.Item>
                            <ContextMenu.Separator className="my-1 h-px bg-border" />
                            {/* ponytail: BE에 관리자 삭제 API가 없어 막아 둔다. 생기면 disabled를 떼고 연결한다 */}
                            <ContextMenu.Item className={cn(item, 'text-destructive')} disabled>
                              {t('common.delete')}
                            </ContextMenu.Item>
                          </ContextMenu.Popup>
                        </ContextMenu.Positioner>
                      </ContextMenu.Portal>
                    </ContextMenu.Root>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </Panel>
  )
}
