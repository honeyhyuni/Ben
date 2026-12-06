import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { Badge } from '@/components/ui/badge'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useFactories } from '../factories/data'
import { CardLink } from './card-link'

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="w-20 text-right">
      <div className="text-[15px] font-bold tabular-nums">{value}</div>
      <div className="text-[11px] text-muted-foreground">{label}</div>
    </div>
  )
}

/** 거래 공장 상위 3곳 (목록 API 순서 그대로) */
export function FactoryCard() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data, isPending } = useFactories()
  const factories = (data ?? []).slice(0, 3)

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('home.factory.title')}</CardTitle>
        <CardAction>
          <CardLink onClick={() => navigate('/factories')}>{t('common.viewAll')}</CardLink>
        </CardAction>
      </CardHeader>
      <CardContent>
        {factories.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">{t(isPending ? 'factories.loading' : 'home.factory.empty')}</p>
        )}
        <ul className="divide-y divide-divider">
          {factories.map((f) => (
            <li key={f.id} className="py-3 first:pt-0">
              <Link to={`/factories/${f.id}`} className="flex items-center gap-3 rounded-lg hover:bg-muted/60">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-bold">{f.name}</span>
                  <Badge variant="info">{t(`home.factory.grades.${f.grade}`)}</Badge>
                </div>
                <div className="text-xs text-muted-foreground">{[f.category, f.region].filter(Boolean).join(' · ')}</div>
              </div>
              <Stat value={`${f.onTimeRate}%`} label={t('home.factory.onTime')} />
              <Stat value={t('units.cases', { count: f.deals })} label={t('home.factory.deals')} />
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
