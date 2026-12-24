import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { ask } from '@/components/ui/ask'
import { Button } from '@/components/ui/button'
import { useMe } from '@/lib/me'
import { benFactoryName, useOrderActions } from '@/lib/orders'
import { uuid } from '@/lib/utils'
import type { ReorderState } from '../products/reorder'
import { BasicInfoSection } from './basic-info-section'
import { deleteDraft, loadDraft, saveDraft, type Draft } from './draft'
import { NextSteps, OrderSummary } from './order-summary'
import { QuantitySection } from './quantity-section'
import { newOrderSchema, type NewOrderForm } from './schema'
import { ScopeSection } from './scope-section'
import { ShippingSection } from './shipping-section'
import { SpecSection } from './spec-section'

// 고객사 확인: 물류도 생산과 같은 항목으로 받는다
const KINDS = ['production', 'logistics'] as const
type Kind = (typeof KINDS)[number]

const EMPTY: Draft = {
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
function fromReorder({ productName, category }: ReorderState): Draft {
  return { ...EMPTY, productName, category, process: 'reorder' }
}

export default function NewOrder() {
  const kind = useParams().kind as Kind
  // 종류를 바꿔 들어오면 폼을 새로 그려 임시저장도 그 종류 것으로 읽는다
  return KINDS.includes(kind) ? <DraftForm key={kind} kind={kind} /> : <Navigate to="/orders/new" replace />
}

/** 임시저장한 내용이 있으면 읽어서 폼을 연다. "새로 작성"을 누르면 지우고 빈 폼을 새로 그린다 */
function DraftForm({ kind }: { kind: Kind }) {
  const { t } = useTranslation()
  const userId = useMe().data?.userId
  const reorder = (useLocation().state as { reorder?: ReorderState } | null)?.reorder
  const [fresh, setFresh] = useState(false)
  const { data, isPending } = useQuery({
    queryKey: ['order-draft', userId, kind],
    // 저장소를 못 쓰는 환경이면 빈 폼으로 연다
    queryFn: () => loadDraft(userId!, kind).catch(() => null),
    enabled: !!userId,
    // 들어올 때마다 한 번만 읽는다
    staleTime: Infinity,
    gcTime: 0,
  })
  if (!userId || isPending) return null
  const draft = fresh || reorder ? null : data

  const discard = async () => {
    if ((await ask({ title: t('newOrder.draft.confirm'), desc: t('newOrder.draft.confirmDesc'), ok: t('common.delete'), danger: true })) === null) return
    await deleteDraft(userId, kind).catch(() => undefined)
    setFresh(true)
  }

  return (
    <OrderForm key={String(fresh)} kind={kind} userId={userId} draft={draft} reorder={reorder}>
      {draft && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-accent px-4 py-3 text-sm">
          <span className="font-semibold">{t('newOrder.draft.loaded')}</span>
          <Button type="button" variant="outline" className="h-9 bg-card" onClick={discard}>
            {t('newOrder.draft.fresh')}
          </Button>
        </div>
      )}
    </OrderForm>
  )
}

type FormProps = { kind: Kind; userId: string; draft: Draft | null | undefined; reorder?: ReorderState; children?: ReactNode }

/** children: 제목 아래 안내 줄 */
function OrderForm({ kind, userId, draft, reorder, children }: FormProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [defaultValues] = useState(() => (reorder ? fromReorder(reorder) : { ...EMPTY, ...draft }))
  const form = useForm<NewOrderForm>({ resolver: zodResolver(newOrderSchema), defaultValues })
  const actions = useOrderActions()
  // 같은 요청을 다시 보내도(더블클릭·재시도) BE가 한 건으로 처리하도록 화면마다 한 번 만든다
  const [requestKey] = useState(uuid)
  const [busy, setBusy] = useState(false)

  const onValid = async (values: NewOrderForm) => {
    const { files, factory, inspection, memo, internalCode, ...rest } = values
    setBusy(true)
    const order = await actions.create({
      ...rest,
      kind,
      requestKey,
      // 제작상품에서 리오더로 들어와 진행 방식을 그대로 두면 같은 상품 이력에 잇는다
      oemProductId: kind === 'production' && reorder && rest.process === 'reorder' ? reorder.oemProductId : undefined,
      // BE는 공장 이름(문자열)을 받는다. 물류는 이 칸이 발송처가 된다
      factory: factory === 'ben' ? benFactoryName() : factory,
      inspection: inspection || undefined,
      memo: memo || undefined,
      internalCode: internalCode || undefined,
    })
    if (!order || order === true) return setBusy(false)
    // 첨부는 접수된 다음 한 개씩 올린다. 실패한 파일은 상세에서 다시 올릴 수 있다
    let failed = 0
    for (const f of files) if (!(await actions.upload(order.id, f))) failed++
    setBusy(false)
    await deleteDraft(userId, kind).catch(() => undefined)
    if (failed) toast.warning(t('newOrder.toast.filesFailed', { count: failed }))
    else toast.success(t('newOrder.toast.submitted'))
    navigate(`/orders/${order.id}`)
  }

  const store = async () => {
    try {
      await saveDraft(userId, kind, form.getValues())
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
        {children}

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
              <Button type="button" variant="outline" className="h-12 w-full text-[15px] font-semibold" onClick={store}>
                {t('newOrder.saveDraft')}
              </Button>
            </div>
          </aside>
        </div>

        {/* 모바일 하단 고정 버튼 바 */}
        <div className="fixed inset-x-0 bottom-0 z-20 flex gap-2 border-t bg-card p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden">
          <Button type="button" variant="outline" className="h-11 flex-1 font-semibold" onClick={store}>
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
