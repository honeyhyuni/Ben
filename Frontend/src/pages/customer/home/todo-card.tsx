import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { shortCode } from '@/lib/orders'
import { cn } from '@/lib/utils'
import type { HomeTodo } from './data'
import { CardLink } from './card-link'

/** 할 일 버튼이 여는 곳: 예치금은 충전 화면, 나머지는 그 오더 상세 (답변 칸이 단계 카드에 있다) */
const target = (item: HomeTodo) => (item.orderId ? `/orders/${item.orderId}` : '/deposit')

const types = {
  info: { badge: 'warning', bg: 'bg-warning-subtle' },
  qc: { badge: 'warning', bg: 'bg-warning-subtle' },
  deposit: { badge: 'warning', bg: 'bg-warning-subtle' },
  delay: { badge: 'danger', bg: 'bg-danger-subtle' },
} as const

export function TodoCard({ items }: { items: HomeTodo[] }) {
  const { t } = useTranslation()
  const navigate = useNavigate()

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('home.todo.title')}</CardTitle>
        <CardAction>
          <CardLink onClick={() => navigate('/tasks')}>{t('common.viewAll')}</CardLink>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-2">
        {items.map((item) => {
          const style = types[item.type]
          return (
            <div key={item.id} className={cn('flex items-center gap-3 rounded-xl px-3.5 py-2.5', style.bg)}>
              <Badge variant={style.badge}>{t(`home.todo.types.${item.type}`)}</Badge>
              {/* 제목, 설명은 서버 데이터 (번역하지 않음) */}
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">{item.title}</div>
                <div className="truncate text-xs text-muted-foreground">{item.meta.replace(/^[A-Z]+-\S+/, shortCode)}</div>
              </div>
              <Button
                variant="outline"
                className="border-primary/60 text-primary hover:text-primary"
                onClick={() => navigate(target(item))}
              >
                {t(`home.todo.actions.${item.type}`)}
              </Button>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
