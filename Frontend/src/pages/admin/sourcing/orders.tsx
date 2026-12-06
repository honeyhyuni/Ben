import { useTranslation } from 'react-i18next'
import { OrderList } from '@/pages/customer/sourcing/orders'
import { useCustomerNames } from '../customers/data'
import { PageHead } from '../ui'

/** 운영자: 전체 고객사 사입 주문 */
export default function AdminSourcingOrders() {
  const { t } = useTranslation()
  const customerName = useCustomerNames()
  return (
    <div>
      <PageHead title={t('sourcing.orders.adminTitle')} desc={t('sourcing.orders.adminDesc')} />
      <OrderList admin customerName={customerName} />
    </div>
  )
}
