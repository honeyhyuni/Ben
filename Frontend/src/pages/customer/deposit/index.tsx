import { download } from '@/lib/download'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { InfoRow } from '../my-info/info-parts'
import { AlertsCard } from './alerts-card'
import { BalanceCard } from './balance-card'
import { invoiceUrl, useDepositAlerts, useDepositOverview, type RemittanceAccount } from './data'
import { HistoryCard } from './history-card'

function TtGuideDialog({ account, open, onOpenChange }: { account: RemittanceAccount | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useTranslation()
  const rows = ['bank', 'swift', 'account', 'holder', 'address'] as const
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('deposit.tt.title')}</DialogTitle>
          <DialogDescription>{t('deposit.tt.description')}</DialogDescription>
        </DialogHeader>
        {account ? (
          <dl className="mt-2">
            {rows.map((key) => (
              <InfoRow key={key} label={t(`deposit.tt.${key}`)}>
                {account[key]}
              </InfoRow>
            ))}
          </dl>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">{t('deposit.tt.none')}</p>
        )}
        <p className="mt-3 rounded-lg bg-warning-subtle px-3 py-2.5 text-[13px]">{t('deposit.tt.note')}</p>
        <DialogFooter>
          <DialogClose render={<Button className="h-10 px-5" />}>{t('common.close')}</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function Deposit() {
  const { t } = useTranslation()
  const [ttOpen, setTtOpen] = useState(false)
  const { data, error } = useDepositOverview()
  const { data: alerts = [] } = useDepositAlerts()

  // 가장 최근 인보이스를 받는다
  const downloadInvoice = () => (data?.invoice ? download(invoiceUrl(data.invoice.id)) : toast(t('deposit.noInvoice')))

  if (!data) {
    if ((error as { status?: number } | null)?.status === 401) return <Navigate to="/login" replace />
    return <p className="py-20 text-center text-sm text-muted-foreground">{t(error ? 'deposit.loadError' : 'deposit.loading')}</p>
  }

  return (
    <div className="space-y-5">
      <h1 className="text-[22px] font-bold">{t('nav.deposit')}</h1>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
        <BalanceCard summary={data.summary} onInvoice={downloadInvoice} onTtGuide={() => setTtOpen(true)} />
        <AlertsCard
          alerts={alerts}
          onLink={(link) =>
            link === 'invoice'
              ? downloadInvoice()
              : document.getElementById('deposit-history')?.scrollIntoView({ behavior: 'smooth' })
          }
        />
      </div>

      <HistoryCard />

      <TtGuideDialog account={data.remittance} open={ttOpen} onOpenChange={setTtOpen} />
    </div>
  )
}
