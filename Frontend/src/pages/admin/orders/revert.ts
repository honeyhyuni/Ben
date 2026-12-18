import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { shortCode, useOrderActions, type ApiOrder } from '@/lib/orders'

/**
 * 이전 단계로 한 칸 되돌리기 (진행 중 오더만, 완료된 오더는 불가).
 * BE 요청: POST /api/admin/orders/{id}/actions { version, action: 'revert', message? }
 * 사유 필수 여부는 정책 미정이라 비워도 보낸다. 창에서 취소하면 아무것도 안 한다
 */
export function useRevert() {
  const { t } = useTranslation()
  const { command } = useOrderActions()
  return async (o: ApiOrder) => {
    const id = shortCode(o.orderCode)
    const step = t(`adminPages.steps.${o.steps[o.step - 1]}`)
    const reason = prompt(t('adminPages.orders.revertPrompt', { id, step }))
    if (reason === null) return
    if (await command(o, { action: 'revert', message: reason.trim() || undefined })) toast.success(t('adminPages.orders.reverted', { id, step }))
  }
}

/** 되돌릴 수 있는 오더: 진행 중이고 첫 단계가 아님 */
export const canRevert = (o: ApiOrder) => o.status === 'active' && o.step > 0

/**
 * 반려(진행 멈춤)와 원복(반려 직전 상태로). 단계는 그대로다.
 * 사유는 필수이고 고객 이력·알림에도 보인다 (BE 정책)
 */
export function useRejectRestore() {
  const { t } = useTranslation()
  const { command } = useOrderActions()
  return async (o: ApiOrder) => {
    const action = o.status === 'rejected' ? 'restore' : 'reject'
    const id = shortCode(o.orderCode)
    const reason = prompt(t(`adminPages.orders.${action}Prompt`, { id }))?.trim()
    if (reason === undefined) return
    if (!reason) return void toast.error(t('adminPages.orders.reasonRequired'))
    if (await command(o, { action, message: reason.slice(0, 500) })) toast.success(t(`adminPages.orders.${action === 'reject' ? 'rejected' : 'restored'}`, { id }))
  }
}
