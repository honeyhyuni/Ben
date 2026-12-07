import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** 이전 · 쪽/전체 · 다음. 한 쪽뿐이면 그리지 않는다 */
export function Pager({ page, total, pageSize, onChange, className }: { page: number; total: number; pageSize: number; onChange: (page: number) => void; className?: string }) {
  const { t } = useTranslation()
  const last = Math.max(1, Math.ceil(total / pageSize))
  if (last <= 1) return null
  return (
    <div className={cn('flex items-center justify-center gap-3 text-sm', className)}>
      <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onChange(page - 1)}>{t('common.prev')}</Button>
      <span className="tabular-nums">{page} / {last}</span>
      <Button size="sm" variant="outline" disabled={page >= last} onClick={() => onChange(page + 1)}>{t('common.next')}</Button>
    </div>
  )
}
