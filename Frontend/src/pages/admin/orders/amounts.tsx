import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { FieldError } from '@/components/form/field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { num } from '@/lib/format'
import { useOrderActions, type OrderDetail } from '@/lib/orders'
import { amountsSchema } from '../schema'

const p = 'adminPages.orderDetail'
const PARTS = ['sampleFee', 'deposit', 'balance'] as const

/** 생산 오더의 발주 금액: 샘플비·계약금·잔금. 고객에게는 안 보인다 (BE가 관리자에게만 준다) */
export function Amounts({ order }: { order: OrderDetail }) {
  const { t } = useTranslation()
  const { manage } = useOrderActions()
  const { register, control, handleSubmit, formState: { errors, isDirty, isSubmitting } } = useForm({
    resolver: zodResolver(amountsSchema),
    defaultValues: order.management?.amounts ?? { sampleFee: '', deposit: '', balance: '' },
  })
  const values = useWatch({ control })
  const total = PARTS.reduce((sum, k) => sum + (Number(values[k]?.replaceAll(',', '')) || 0), 0)
  return (
    <form
      noValidate
      onSubmit={handleSubmit(async (amounts) => {
        if (await manage(order, { amounts })) toast.success(t(`${p}.amounts.saved`))
      })}
    >
      <div className="divide-y divide-divider">
        {PARTS.map((k) => (
          <div key={k} className="py-3 first:pt-0">
            <label className="flex items-center justify-between gap-3 text-sm font-semibold">
              {t(`${p}.amounts.${k}`)}
              <span className="flex items-center gap-2 font-normal">
                <Input inputMode="decimal" placeholder="0" className="h-10 w-40 text-right font-bold tabular-nums" {...register(k)} aria-invalid={!!errors[k]} />
                {t('adminPages.yuanUnit')}
              </span>
            </label>
            <FieldError error={errors[k]?.message} className="mt-1.5 text-right" />
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between border-t-2 border-foreground pt-4">
        <b>{t(`${p}.amounts.total`)}</b>
        <span className="text-2xl font-extrabold tabular-nums">
          {num(Math.round(total * 100) / 100)} {t('adminPages.yuanUnit')}
        </span>
      </div>
      {order.quoteCny && <p className="mt-1 text-right text-xs text-muted-foreground">{t(`${p}.amounts.quote`, { amount: num(Number(order.quoteCny)) })}</p>}
      {isDirty && <Button type="submit" disabled={isSubmitting} className="mt-3 w-full">{t('adminPages.save')}</Button>}
    </form>
  )
}
