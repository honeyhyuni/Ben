import { zodResolver } from '@hookform/resolvers/zod'
import { ChevronLeft, Plus } from 'lucide-react'
import { useState } from 'react'
import { FormProvider, useForm, type DefaultValues } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useOrderActions } from '@/lib/orders'
import { uuid } from '@/lib/utils'
import { useFactoryOptions } from '../factories/data'
import { useMyInfo } from '../my-info/data'
import type { ReorderState } from '../products/reorder'
import { BasicInfoSection } from './basic-info-section'
import { NextSteps, OrderSummary } from './order-summary'
import { QuantitySection } from './quantity-section'
import { newOrderSchema, type NewOrderForm } from './schema'
import { ScopeSection } from './scope-section'
import { ShippingSection } from './shipping-section'
import { SpecSection } from './spec-section'

// ponytail: 임시저장은 브라우저 localStorage. 첨부파일은 저장 불가. API가 생기면 서버 임시저장으로 교체
const draftKey = (kind: Kind) => (kind === 'production' ? 'ben:new-order-draft:v2' : `ben:new-order-draft:${kind}:v1`)
// 고객사 확인: 물류도 생산과 같은 항목으로 받는다
const KINDS = ['production', 'logistics'] as const
type Kind = (typeof KINDS)[number]

const EMPTY: DefaultValues<NewOrderForm> = {
  productName: '',
  category: '',
  dueDate: '',
  internalCode: '',
  files: [],
  memo: '',
  quantities: [{ color: '', size: '', qty: NaN }],
  inspection: '',
  factory: 'ben',
  destination: '',
}

/** 제작 제품의 "리오더 진행"으로 들어오면 임시저장 대신 그 제품으로 채운다 */
function fromReorder({ productName, category }: ReorderState): DefaultValues<NewOrderForm> {
  return { ...EMPTY, productName, category, process: 'reorder' }
}

function loadDraft(kind: Kind): DefaultValues<NewOrderForm> {
  try {
    const raw = localStorage.getItem(draftKey(kind))
    return raw ? { ...EMPTY, ...JSON.parse(raw), files: [] } : EMPTY
  } catch {
    return EMPTY
  }
}

export default function NewOrder() {
  const kind = useParams().kind as Kind
  // 종류를 바꿔 들어오면 폼을 새로 그려 임시저장도 그 종류 것으로 읽는다
  return KINDS.includes(kind) ? <OrderForm key={kind} kind={kind} /> : <Navigate to="/orders/new" replace />
}

function OrderForm({ kind }: { kind: Kind }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const reorder = (useLocation().state as { reorder?: ReorderState } | null)?.reorder
  const [defaultValues] = useState(() => (reorder ? fromReorder(reorder) : loadDraft(kind)))
  const form = useForm<NewOrderForm>({ resolver: zodResolver(newOrderSchema), defaultValues })
  const actions = useOrderActions()
  const { data: factories } = useFactoryOptions()
  const { data: info } = useMyInfo()
  // 같은 요청을 다시 보내도(더블클릭·재시도) BE가 한 건으로 처리하도록 화면마다 한 번 만든다
  const [requestKey] = useState(uuid)
  const [busy, setBusy] = useState(false)

  const onValid = async (values: NewOrderForm) => {
    const { files, factory, inspection, memo, internalCode, destination, ...rest } = values
    const dest = info?.addresses.find((a) => a.id === destination)
    setBusy(true)
    const order = await actions.create({
      ...rest,
      kind,
      requestKey,
      // 제작상품에서 리오더로 들어와 진행 방식을 그대로 두면 같은 상품 이력에 잇는다
      oemProductId: kind === 'production' && reorder && rest.process === 'reorder' ? reorder.oemProductId : undefined,
      // BE는 공장 이름(문자열)을 받는다. 물류는 이 칸이 발송처가 된다
      factory: factory === 'ben' ? t('newOrder.factoryBen.name') : (factories?.find((f) => f.value === factory)?.name ?? t('newOrder.factoryBen.name')),
      // 관리자도 읽을 수 있게 배송지 id 대신 이름·주소를 보낸다
      destination: dest ? `${dest.name} · ${dest.address}` : destination,
      inspection: inspection || undefined,
      memo: memo || undefined,
      internalCode: internalCode || undefined,
    })
    if (!order || order === true) return setBusy(false)
    // 첨부는 접수된 다음 한 개씩 올린다. 실패한 파일은 상세에서 다시 올릴 수 있다
    let failed = 0
    for (const f of files) if (!(await actions.upload(order.id, f))) failed++
    setBusy(false)
    try {
      localStorage.removeItem(draftKey(kind))
    } catch {
      // 저장소를 못 쓰는 환경이면 무시
    }
    if (failed) toast.warning(t('newOrder.toast.filesFailed', { count: failed }))
    else toast.success(t('newOrder.toast.submitted'))
    navigate(`/orders/${order.id}`)
  }

  const saveDraft = () => {
    try {
      localStorage.setItem(draftKey(kind), JSON.stringify({ ...form.getValues(), files: [] }))
      toast.success(t('newOrder.toast.draftSaved'), { description: t('newOrder.toast.draftSavedDescription') })
    } catch {
      toast.error(t('newOrder.toast.draftUnavailable'))
    }
  }

  const submit = form.handleSubmit(onValid, () => toast.error(t('newOrder.toast.checkRequired')))

  return (
    <FormProvider {...form}>
      <form onSubmit={submit} noValidate>
        <header className="mb-5">
          <Link to="/orders/new" className="mb-3 flex w-fit items-center gap-0.5 text-sm text-muted-foreground">
            <ChevronLeft className="size-4" />
            {t('newOrder.choose.title')}
          </Link>
          <h1 className="text-[22px] font-bold">
            {t('newOrder.title')} · {t(`newOrder.choose.${kind}.title`)}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            <Trans i18nKey="newOrder.subtitle" components={{ req: <span className="text-destructive" /> }} />
          </p>
        </header>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
          <div className="space-y-4">
            <BasicInfoSection />
            <SpecSection />
            <QuantitySection />
            <ScopeSection />
            <ShippingSection />
          </div>

          <aside className="space-y-3 lg:sticky lg:top-7">
            <OrderSummary />
            <NextSteps />
            {/* 데스크톱 버튼. 모바일은 아래 고정 바 사용 */}
            <div className="hidden space-y-2 lg:block">
              <Button type="submit" disabled={busy} className="h-12 w-full text-[15px] font-semibold">
                <Plus /> {t('newOrder.submit')}
              </Button>
              <Button type="button" variant="outline" className="h-12 w-full text-[15px] font-semibold" onClick={saveDraft}>
                {t('newOrder.saveDraft')}
              </Button>
            </div>
          </aside>
        </div>

        {/* 모바일 하단 고정 버튼 바 */}
        <div className="fixed inset-x-0 bottom-0 z-20 flex gap-2 border-t bg-card p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden">
          <Button type="button" variant="outline" className="h-11 flex-1 font-semibold" onClick={saveDraft}>
            {t('newOrder.saveDraft')}
          </Button>
          <Button type="submit" disabled={busy} className="h-11 flex-[2] font-semibold">
            <Plus /> {t('newOrder.submit')}
          </Button>
        </div>
      </form>
    </FormProvider>
  )
}
