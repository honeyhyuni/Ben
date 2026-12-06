import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { yuan } from '@/lib/format'
import { useDepositOverview } from '../deposit/data'
import { CardLink } from './card-link'

export function DepositCard() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data } = useDepositOverview()
  // ponytail: BE는 가장 가까운 차감 예정 1건만 준다. 예정 합계가 필요해지면 BE에 합계를 요청한다
  const deposit = { balance: data?.summary.balance ?? 0, scheduled: data?.summary.next?.amount ?? 0 }
  const shortage = Math.max(deposit.scheduled - deposit.balance, 0)
  const ratio = deposit.scheduled > 0 ? Math.min(Math.max(deposit.balance, 0) / deposit.scheduled, 1) * 100 : 100

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('home.deposit.title')}</CardTitle>
        <CardAction>
          <CardLink onClick={() => navigate('/deposit')}>{t('common.history')}</CardLink>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        <div className="text-[28px] font-extrabold tabular-nums">{yuan(deposit.balance)}</div>

        <div className="mt-4 flex justify-between text-xs">
          <span className="text-muted-foreground">{t('home.deposit.scheduled')}</span>
          <span className="font-semibold tabular-nums">{yuan(deposit.scheduled)}</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-danger-soft">
          <div className="h-full rounded-full bg-primary" style={{ width: `${ratio}%` }} />
        </div>
        <div className="mt-2 flex justify-between text-xs">
          {shortage > 0 ? (
            <span className="font-semibold text-destructive tabular-nums">
              {t('home.deposit.shortage', { amount: yuan(shortage) })}
            </span>
          ) : (
            <span className="font-semibold text-success">{t('home.deposit.enough')}</span>
          )}
          <span className="text-muted-foreground">{t('home.deposit.due')}</span>
        </div>

        <Button
          className="mt-auto h-10 w-full bg-ink font-semibold text-white hover:bg-ink/90 max-lg:mt-6"
          onClick={() => navigate('/deposit')}
        >
          {t('home.deposit.charge')}
        </Button>
      </CardContent>
    </Card>
  )
}
