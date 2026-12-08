import { Check } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { useManagers } from '../customers/data'
import { PageHead, Panel, Pick } from '../ui'
import { toInput, useAdminFactory, useFactoryActions, type FactoryInput } from './data'

const CATEGORIES = ['의류', '니트', '가방·잡화', '홈웨어', '원단·부자재']
const NONE = '__none__'
const EMPTY: FactoryInput = {
  code: '',
  name: '',
  legalName: null,
  countryCode: 'CN',
  region: '',
  address: '',
  primaryCategory: '',
  grade: 'GOOD',
  status: 'ACTIVE',
  tags: [],
  managerUserId: null,
  items: '',
  capacity: '',
  moq: '',
  lead: '',
  sample: '',
  payment: '계약금 30% 선입금, 잔금은 출고 전 지급',
  contactName: '',
  contactTitle: '',
  wechat: '',
  phone: '',
  email: '',
}
type TextKey = { [K in keyof FactoryInput]: FactoryInput[K] extends string ? K : never }[keyof FactoryInput]

function F({ label, required, children, className }: { label: string; required?: boolean; children: ReactNode; className?: string }) {
  return (
    <label className={cn('block space-y-1.5', className)}>
      <span className="text-[13px] font-semibold">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </span>
      {children}
    </label>
  )
}

/** 공장 등록·수정 폼. initial이 있으면 수정 (PUT은 전체 저장이라 받은 값을 모두 다시 보낸다) */
export default function FactoryForm({ id, initial }: { id?: string; initial?: FactoryInput }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const p = 'adminPages.factories.form'
  const { save, addNote } = useFactoryActions(id)
  const { data: managers = [] } = useManagers()
  const [form, setForm] = useState<FactoryInput>(initial ?? EMPTY)
  const [tags, setTags] = useState((initial?.tags ?? []).join(', '))
  const [memo, setMemo] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: TextKey) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const input = (k: TextKey, placeholder?: string, max = 500) => <Input className="h-11" maxLength={max} value={form[k]} onChange={set(k)} placeholder={placeholder} />

  const codeOk = /^[a-zA-Z0-9_-]+$/.test(form.code.trim())
  const emailOk = !form.email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())
  const checks = {
    basic: !!(codeOk && form.name.trim() && form.region.trim() && form.primaryCategory.trim()),
    terms: !!(form.capacity || form.moq || form.lead),
    contact: !!form.contactName.trim() && emailOk,
  }

  const submit = async () => {
    if (!checks.basic || !emailOk) return toast.error(t(`${p}.required`))
    setBusy(true)
    const body: FactoryInput = {
      ...form,
      code: form.code.trim(),
      name: form.name.trim(),
      legalName: form.legalName?.trim() || null,
      email: form.email.trim(),
      tags: [...new Set(tags.split(',').map((s) => s.trim()).filter(Boolean))].slice(0, 30),
    }
    const savedId = await save(body)
    if (savedId && !id && memo.trim()) await addNote(savedId, memo.trim())
    setBusy(false)
    if (!savedId) return
    toast.success(t(id ? `${p}.updated` : `${p}.submitted`))
    navigate(`/admin/factories/${savedId}`)
  }

  return (
    <div>
      <PageHead
        back={{ to: id ? `/admin/factories/${id}` : '/admin/factories', label: t('adminPages.factories.back') }}
        title={t(id ? `${p}.editTitle` : `${p}.title`)}
        desc={t(`${p}.desc`)}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          <Panel title={t(`${p}.basic`)}>
            <p className="-mt-3 mb-4 text-xs text-muted-foreground">{t(`${p}.basicDesc`)}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <F label={t(`${p}.name`)} required>{input('name', '화메이 니트', 160)}</F>
              <F label={t(`${p}.legalName`)}>
                <Input className="h-11" maxLength={500} value={form.legalName ?? ''} onChange={(e) => setForm((f) => ({ ...f, legalName: e.target.value }))} placeholder="杭州华美针织有限公司" />
              </F>
              <F label={t(`${p}.code`)} required>
                <Input className="h-11" maxLength={50} value={form.code} onChange={set('code')} placeholder="HZ-HUAMEI" aria-invalid={!!form.code && !codeOk} />
                <span className="text-xs font-normal text-muted-foreground">{t(`${p}.codeHint`)}</span>
              </F>
              <F label={t(`${p}.region`)} required>{input('region', '저장성 · 항저우')}</F>
              <F label={t(`${p}.address`)} className="sm:col-span-2">{input('address')}</F>
              <F label={t(`${p}.category`)} required className="sm:col-span-2">
                <div className="flex flex-wrap gap-2">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={form.primaryCategory === c}
                      onClick={() => setForm((f) => ({ ...f, primaryCategory: c }))}
                      className={cn('rounded-lg border px-3 py-2 text-[13px]', form.primaryCategory === c ? 'border-primary bg-primary-soft font-semibold text-primary' : 'hover:bg-muted')}
                    >
                      {c}
                    </button>
                  ))}
                  <Input
                    className="h-9 w-32"
                    maxLength={500}
                    placeholder={t(`${p}.customCategory`)}
                    aria-label={t(`${p}.customCategory`)}
                    value={CATEGORIES.includes(form.primaryCategory) ? '' : form.primaryCategory}
                    onChange={set('primaryCategory')}
                  />
                </div>
              </F>
              <F label={t(`${p}.grade`)}>
                <Pick label={t(`${p}.grade`)} value={form.grade} onChange={(v) => setForm((f) => ({ ...f, grade: v as FactoryInput['grade'] }))} options={(['EXCELLENT', 'GOOD'] as const).map((g) => ({ value: g, label: t(`adminPages.factories.grades.${g}`) }))} />
              </F>
              {id && (
                <F label={t(`${p}.status`)}>
                  <Pick label={t(`${p}.status`)} value={form.status} onChange={(v) => setForm((f) => ({ ...f, status: v as FactoryInput['status'] }))} options={(['ACTIVE', 'INACTIVE'] as const).map((s) => ({ value: s, label: t(`adminPages.factories.statusTabs.${s}`) }))} />
                </F>
              )}
              <F label={t(`${p}.tags`)} className="sm:col-span-2">
                <Input className="h-11" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="니트, 가디건, 니트 원피스" />
              </F>
              <F label={t(`${p}.items`)} className="sm:col-span-2">{input('items', '니트, 가디건, 니트 원피스')}</F>
            </div>
          </Panel>

          <Panel title={t(`${p}.terms`)}>
            <p className="-mt-3 mb-4 text-xs text-muted-foreground">{t(`${p}.termsDesc`)}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <F label={t(`${p}.capacity`)}>{input('capacity', '20,000 pcs')}</F>
              <F label={t(`${p}.moq`)}>{input('moq', '200 pcs / 컬러')}</F>
              <F label={t(`${p}.lead`)} className="sm:col-span-2">{input('lead', '35일')}</F>
              <F label={t(`${p}.sample`)} className="sm:col-span-2"><Textarea rows={2} maxLength={500} value={form.sample} onChange={set('sample')} /></F>
              <F label={t(`${p}.payment`)} className="sm:col-span-2"><Textarea rows={2} maxLength={500} value={form.payment} onChange={set('payment')} /></F>
            </div>
          </Panel>

          <Panel title={<>{t(`${p}.contact`)} <Badge variant="neutral">{t('adminPages.internal')}</Badge></>}>
            <p className="-mt-3 mb-4 text-xs text-muted-foreground">{t(`${p}.contactDesc`)}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <F label={t(`${p}.contactName`)}>{input('contactName')}</F>
              <F label={t(`${p}.contactTitle`)}>{input('contactTitle')}</F>
              <F label={t(`${p}.wechat`)}>{input('wechat')}</F>
              <F label={t(`${p}.phone`)}>{input('phone', '+86 ')}</F>
              <F label={t(`${p}.email`)} className="sm:col-span-2">
                <Input className="h-11" type="email" maxLength={254} value={form.email} onChange={set('email')} placeholder="sales@example.cn" aria-invalid={!emailOk} />
              </F>
            </div>
          </Panel>
          {!id && <p className="text-xs text-muted-foreground">{t(`${p}.filesLater`)}</p>}
        </div>

        <div className="space-y-4 lg:sticky lg:top-20">
          <Panel title={t('adminPages.factories.benManager')}>
            <Pick
              label={t('adminPages.factories.benManager')}
              value={form.managerUserId ?? NONE}
              onChange={(v) => setForm((f) => ({ ...f, managerUserId: v === NONE ? null : v }))}
              options={[{ value: NONE, label: t('adminPages.customers.none') }, ...managers.map((m) => ({ value: m.userId, label: m.title ? `${m.name} · ${m.title}` : m.name }))]}
            />
            {!id && (
              <F label={t(`${p}.memo`)} className="mt-4">
                <Textarea rows={3} maxLength={5000} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={t(`${p}.memoPlaceholder`)} />
              </F>
            )}
          </Panel>
          <Panel title={t(`${p}.check`)}>
            <ul className="space-y-2.5 text-sm">
              {(Object.keys(checks) as (keyof typeof checks)[]).map((k) => (
                <li key={k} className="flex items-center gap-2.5">
                  <span className={cn('flex size-5 items-center justify-center rounded-full', checks[k] ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground')}>
                    <Check className="size-3" />
                  </span>
                  {t(`${p}.checks.${k}`)}
                </li>
              ))}
            </ul>
            <Button className="mt-4 h-11 w-full font-bold" disabled={busy || !checks.basic || !emailOk} onClick={submit}>{t(id ? `${p}.save` : `${p}.submit`)}</Button>
          </Panel>
        </div>
      </div>
    </div>
  )
}

/** 공장 정보 수정: 상세를 읽은 뒤 같은 폼으로 */
export function EditFactory() {
  const { t } = useTranslation()
  const { id } = useParams()
  const { data, isError } = useAdminFactory(id)
  if (isError) return <p className="py-16 text-center text-sm text-muted-foreground">{t('factories.notFound')}</p>
  if (!data) return <p className="py-16 text-center text-sm text-muted-foreground">{t('adminPages.deposit.loading')}</p>
  return <FactoryForm key={id} id={id} initial={toInput(data)} />
}
