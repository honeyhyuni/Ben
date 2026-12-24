import type { ParseKeys } from 'i18next'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { ask } from '@/components/ui/ask'
import { getJson } from '@/lib/api'
import { shortCode, useOrderActions, type ApiOrder, type OrderDetail } from '@/lib/orders'
import { STAGE_RULES } from '../schema'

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
    const reason = await ask({
      title: t('adminPages.orders.revertPrompt', { id, step }),
      ok: t('adminPages.orders.revertOk'),
      reason: { label: t('adminPages.orders.revertReason') },
    })
    if (reason === null) return
    if (await command(o, { action: 'revert', message: reason || undefined })) toast.success(t('adminPages.orders.reverted', { id, step }))
  }
}

/** 출고 바로 앞 단계 (생산·사입은 검품, 물류는 확인) */
export const beforeOutbound = (o: ApiOrder) => o.status === 'active' && o.steps[o.step + 1] === 'outbound'

const CHECKLIST = {
  production: ['REPORT', 'QC', 'ISSUE', 'BALANCE'],
  purchase: ['REPORT', 'QC', 'ISSUE'], // 사입은 접수 때 결제가 끝나 잔금이 없다
  logistics: ['REPORT', 'ISSUE'],
} as const

/** 출고 전 체크리스트. QC만 파일로 판단하고 나머지는 management.checklist에 키로 저장한 체크 */
export const checklistOf = (o: OrderDetail) =>
  CHECKLIST[o.kind].map((key) => ({
    key,
    auto: key === 'QC',
    done:
      key === 'QC'
        ? o.files.some((f) => f.category === 'QC' && f.current)
        : !!o.management?.checklist.some((c) => c.label === key && c.checked),
  }))

/**
 * 다음 단계로 한 칸 넘기기. 마지막 단계에서는 완료 (완료하면 되돌릴 수 없다).
 * 출고로 넘길 때는 체크리스트를 새로 읽어 모두 끝났는지 본다. 단계 규칙(STAGE_RULES)에 맞지 않으면 넘기지 않고, 알림을 띄운다. 칸이 있는 상세 화면은 onMissing으로
 * 빠진 칸별 문구(번역 키)를 받아 칸 아래에 보여 주고, 목록에서는 알림의 버튼으로 오더를 연다
 */
export function useAdvance(onMissing?: (o: ApiOrder, errors: Record<string, string>) => void) {
  const { t } = useTranslation()
  const { command } = useOrderActions()
  const navigate = useNavigate()
  return async (o: ApiOrder) => {
    const id = shortCode(o.orderCode)
    const bad = STAGE_RULES[o.steps[o.step]]?.safeParse(o).error
    if (bad) {
      const [first, ...rest] = bad.issues.map((i) => t(i.message as ParseKeys))
      toast.error(first, {
        description: rest.join('\n'),
        action: onMissing ? undefined : { label: t('adminPages.orders.openOrder'), onClick: () => navigate(`/admin/orders/${o.id}`) },
      })
      return onMissing?.(o, Object.fromEntries(bad.issues.map((i) => [i.path.join('.'), i.message])))
    }
    if (beforeOutbound(o)) {
      // 목록에는 체크리스트가 없고, 상세 화면의 값은 오래됐을 수 있다
      const res = await getJson<OrderDetail>(`/api/admin/orders/${o.id}`)
      if (!res.ok || !res.data) return void toast.error(t('order.errors.default'))
      const left = checklistOf(res.data).filter((i) => !i.done)
      if (left.length)
        return void toast.error(t('adminPages.orderDetail.checklist.left', { count: left.length }), {
          action: onMissing ? undefined : { label: t('adminPages.orders.openOrder'), onClick: () => navigate(`/admin/orders/${o.id}`) },
        })
    }
    const last = o.step === o.steps.length - 1
    const step = last ? t('adminPages.orders.completeStep') : t(`adminPages.steps.${o.steps[o.step + 1]}`)
    const ok = await ask(
      last
        ? { title: t('adminPages.orders.completeConfirm', { id }), desc: t('adminPages.orders.completeDesc'), ok: step }
        : { title: t('adminPages.orders.advanceConfirm', { id, step }), ok: t('adminPages.orders.advanceOk') },
    )
    if (ok === null) return
    if (await command(o, { action: last ? 'complete' : 'advance' })) toast.success(t(`adminPages.orders.${last ? 'completed' : 'stepChanged'}`, { id, step }))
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
    const reason = await ask({
      title: t(`adminPages.orders.${action}Prompt`, { id }),
      desc: action === 'reject' ? t('adminPages.orders.rejectDesc') : undefined,
      ok: t(`adminPages.orders.${action}`),
      danger: action === 'reject',
      reason: { label: t('adminPages.orders.reasonLabel'), required: true },
    })
    if (reason === null) return
    if (await command(o, { action, message: reason })) toast.success(t(`adminPages.orders.${action === 'reject' ? 'rejected' : 'restored'}`, { id }))
  }
}
