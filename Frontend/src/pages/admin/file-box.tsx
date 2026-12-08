import { FileText, Trash2 } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { download } from '@/lib/download'
import { fileSize } from '@/pages/customer/factories/data'

const p = 'adminPages.factories'
const MAX_BYTES = 10 * 1024 * 1024 // BE 첨부 한도

/** 첨부 목록과 올리기·받기·지우기 (공장 파일, 공지 첨부). children은 올리기 버튼 앞에 둔다 (공개 범위 선택 등) */
export function FileBox({
  files,
  urlOf,
  upload,
  remove,
  hint,
  children,
}: {
  files: { id: string; name: string; sizeBytes: number; tag?: ReactNode }[]
  urlOf: (fileId: string) => string
  upload: (file: File) => Promise<unknown>
  remove: (fileId: string) => Promise<unknown>
  hint: string
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const run = async (fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(true)
    if (await fn()) toast.success(okMsg)
    setBusy(false)
  }
  const pick = async (file: File | undefined) => {
    if (input.current) input.current.value = ''
    if (!file) return
    if (file.size > MAX_BYTES) return toast.error(t(`${p}.errors.FILE_TOO_LARGE`))
    await run(() => upload(file), t(`${p}.uploaded`))
  }

  return (
    <div>
      <div className="mb-3 flex justify-end gap-2">
        {children}
        <Button className="h-10" disabled={busy} onClick={() => input.current?.click()}>{t(`${p}.upload`)}</Button>
        <input ref={input} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
      </div>
      <p className="mb-2 text-xs text-muted-foreground">{hint}</p>
      {files.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">{t('adminPages.none')}</p>
      ) : (
        <ul className="divide-y divide-divider">
          {files.map((file) => (
            <li key={file.id} className="flex items-center gap-2 py-2.5 text-sm">
              <button type="button" onClick={() => download(urlOf(file.id))} className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-primary">
                <FileText className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{file.name}</span>
              </button>
              {file.tag}
              <span className="text-xs text-muted-foreground tabular-nums">{fileSize(file.sizeBytes)}</span>
              <button
                type="button"
                aria-label={t(`${p}.deleteFile`, { name: file.name })}
                disabled={busy}
                onClick={() => window.confirm(t(`${p}.deleteConfirm`, { name: file.name })) && run(() => remove(file.id), t(`${p}.deleted`))}
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
