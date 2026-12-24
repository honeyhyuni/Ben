import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { KIND_STEPS, type OrderKind } from './steps'

type Props = {
  /** 현재 단계 인덱스 */
  current: number
  /** 지연 시 빨간색으로 표시 */
  delayed?: boolean
  /** 오더 종류. 종류마다 단계가 다르다 */
  kind?: OrderKind
  /** sm: 홈 표처럼 좁은 곳 / lg: 업무 카드처럼 넓은 곳 (완료 단계에 체크 표시) */
  size?: 'sm' | 'lg'
}

/** lg는 sm부터 종류(단계 수)와 상관없이 처음과 끝 점의 자리가 같다 (최종 시안 7번) */
export function OrderProgress({ current, kind = 'production', delayed = false, size = 'sm' }: Props) {
  const steps = KIND_STEPS[kind]
  const { t } = useTranslation()
  const lg = size === 'lg'
  const line = delayed ? 'bg-destructive' : 'bg-primary'
  const filled = delayed ? 'border-destructive bg-destructive' : 'border-primary bg-primary'
  const ring = delayed ? 'border-destructive' : 'border-primary'
  const activeText = delayed ? 'text-destructive' : 'text-primary'

  return (
    <ol className={cn('flex w-full', lg ? 'min-w-[280px] sm:min-w-[448px] xl:pr-18 xl:pl-7' : 'min-w-80')}>
      {steps.map((step, i) => {
        const done = i < current
        const active = i === current

        return (
          <li key={step} className={cn('relative flex flex-1 flex-col items-center', lg ? 'gap-2 sm:items-start sm:last:flex-none' : 'gap-1.5')}>
            {/* 다음 단계로 이어지는 선 */}
            {i < steps.length - 1 && (
              <span
                aria-hidden
                className={cn('absolute left-1/2 h-0.5 w-full', lg ? 'top-[11px] sm:left-8' : 'top-[5px]', done ? line : 'bg-border')}
              />
            )}
            <span
              className={cn(
                'relative flex items-center justify-center rounded-full border-2',
                lg ? 'size-6 sm:ml-5' : 'size-3',
                done && filled,
                active && cn(ring, 'bg-card'),
                !done && !active && 'border-border bg-card',
              )}
            >
              {lg && done && <Check className="size-3.5 text-white" strokeWidth={3} />}
              {lg && active && <span className={cn('size-2.5 rounded-full', delayed ? 'bg-destructive' : 'bg-primary')} />}
            </span>
            <span
              className={cn(
                lg ? 'text-[10px] sm:w-16 sm:text-center sm:text-xs' : 'text-[11px]',
                done && (lg ? 'text-foreground' : 'text-muted-foreground'),
                active && cn('font-bold', activeText),
                !done && !active && 'text-subtle-foreground',
              )}
            >
              {t(`order.steps.${step}`)}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
