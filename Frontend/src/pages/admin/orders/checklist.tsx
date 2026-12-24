import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { num } from '@/lib/format'
import { useOrderActions, type OrderDetail } from '@/lib/orders'
import { cn } from '@/lib/utils'
import { useCustomer } from '../customers/data'
import { checklistOf } from './revert'

const p = 'adminPages.orderDetail.checklist'

/** 출고 전 체크리스트. QC 이미지는 올리면 저절로 체크되고, 나머지는 직원이 체크한다 */
export function Checklist({ order }: { order: OrderDetail }) {
  const { t } = useTranslation()
  const { manage } = useOrderActions()
  const [busy, setBusy] = useState(false)
  const deposit = useCustomer(order.accountId).data?.balance
  const items = checklistOf(order)
  const done = items.filter((i) => i.done).length

  const toggle = async (key: string, checked: boolean) => {
    setBusy(true)
    const rest = (order.management?.checklist ?? []).filter((c) => c.label !== key)
    await manage(order, { checklist: [...rest, { label: key, checked }] })
    setBusy(false)
  }
  const balanceHint = () => {
    const amounts = order.management?.amounts
    if (!amounts) return t(`${p}.noBalance`)
    if (deposit === undefined) return ''
    const short = Number(amounts.balance) - Number(deposit)
    return short > 0 ? t(`${p}.short`, { amount: num(short) }) : t(`${p}.enough`)
  }

  return (
    <section className={cn('rounded-2xl border p-5', done < items.length ? 'border-warning/50 bg-warning-subtle' : 'bg-card')}>
      <h2 className="mb-3 text-base font-bold">
        {t(`${p}.title`)}{' '}
        <span className={cn('tabular-nums', done < items.length ? 'text-warning' : 'text-success')}>
          {done} / {items.length}
        </span>
      </h2>
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {items.map((i) => (
          <div key={i.key} className="flex items-center gap-3 rounded-xl border bg-card p-3.5">
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 has-disabled:cursor-default">
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-primary"
                checked={i.done}
                disabled={i.auto || busy || order.status !== 'active'}
                onChange={(e) => toggle(i.key, e.target.checked)}
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{t(`${p}.items.${i.key === 'REPORT' && order.kind === 'logistics' ? 'CHECK' : i.key}`)}</span>
                <span className="block text-xs text-muted-foreground">{i.key === 'BALANCE' ? balanceHint() : t(`${p}.hints.${i.key}`)}</span>
              </span>
            </label>
            {i.auto && !i.done && (
              <a href="#QC" className="shrink-0 text-[13px] font-semibold text-primary hover:underline">
                {t(`${p}.upload`)}
              </a>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
