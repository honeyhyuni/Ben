import { useTranslation } from 'react-i18next'
import { NavLink, useLocation } from 'react-router'
import { cn } from '@/lib/utils'
import { useOemProducts } from '@/lib/oem'
import { useSourcingItems } from '../sourcing/data'

/** 내 상품 상단 탭: 제작상품(OEM) / 사입상품 */
export function ProductTabs() {
  const { t } = useTranslation()
  const { data: items = [] } = useSourcingItems()
  const { data: products = [] } = useOemProducts()
  const oem = useLocation().pathname === '/products'
  const tabs = [
    { to: '/products', label: t('nav.oem'), count: products.length, hint: t('products.tabHint.oem') },
    { to: '/products/sourcing', label: t('products.tabs.sourcing'), count: items.length, hint: t('products.tabHint.sourcing') },
  ]
  return (
    <div className="flex flex-wrap items-end justify-between gap-2 border-b">
      <nav className="flex">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end
            className={({ isActive }) =>
              cn(
                '-mb-px flex items-center gap-2 border-b-2 px-4 pb-3 text-[15px] font-semibold',
                isActive ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
              )
            }
          >
            {({ isActive }) => (
              <>
                {tab.label}
                <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums', isActive ? 'bg-primary-soft text-primary' : 'bg-muted text-muted-foreground')}>{tab.count}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <span className="hidden pb-3 text-xs text-muted-foreground sm:block">{tabs[oem ? 0 : 1].hint}</span>
    </div>
  )
}
