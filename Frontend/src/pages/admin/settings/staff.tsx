import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { day } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useAdminUser } from '../me'
import { td, th } from '../styles'
import { DarkBadge, Initial, Panel, Pick, Switch } from '../ui'
import { useSettingsActions, useStaff, type Staff, type StaffRole } from './data'

const p = 'adminPages.settings.roles'
const ROLES: StaffRole[] = ['SUPER_ADMIN', 'BEN_ADMIN']
// BE 권한표 (operations-api.md "확정 권한")
const MENUS = ['customers', 'factories', 'notices', 'depositRequest', 'depositApprove', 'staff', 'finance'] as const
const MATRIX: Record<StaffRole, boolean[]> = {
  SUPER_ADMIN: [true, true, true, true, true, true, true],
  BEN_ADMIN: [true, true, true, true, false, false, false],
}

function RoleBadge({ role }: { role: StaffRole }) {
  const { t } = useTranslation()
  return role === 'SUPER_ADMIN' ? <DarkBadge>{t(`${p}.roleNames.${role}`)}</DarkBadge> : <Badge variant="info">{t(`${p}.roleNames.${role}`)}</Badge>
}

/** 운영자 추가: 초대 메일이 아니라 바로 로그인할 수 있는 내부 계정을 만든다 */
function CreateDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t } = useTranslation()
  const { createStaff } = useSettingsActions()
  const [form, setForm] = useState({ email: '', name: '', password: '', title: '', systemRole: 'BEN_ADMIN' as StaffRole })
  const [busy, setBusy] = useState(false)
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) && !!form.name.trim() && form.password.length >= 10 && form.password.length <= 128
  const submit = async () => {
    setBusy(true)
    const ok = await createStaff({ ...form, email: form.email.trim(), name: form.name.trim(), title: form.title.trim() })
    setBusy(false)
    if (!ok) return
    toast.success(t(`${p}.created`, { name: form.name.trim() }))
    setForm({ email: '', name: '', password: '', title: '', systemRole: 'BEN_ADMIN' })
    onOpenChange(false)
  }
  const field = (k: 'email' | 'name' | 'password' | 'title', type = 'text', max = 100) => (
    <label className="block space-y-1.5 text-[13px] font-semibold">
      {t(`${p}.fields.${k}`)}
      <Input
        className="h-10"
        type={type}
        maxLength={max}
        autoComplete={k === 'password' ? 'new-password' : 'off'}
        value={form[k]}
        onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
      />
    </label>
  )
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t(`${p}.invite`)}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          {field('email', 'email', 254)}
          {field('name', 'text', 80)}
          {field('title')}
          {field('password', 'password', 128)}
          <p className="text-xs text-muted-foreground">{t(`${p}.passwordHint`)}</p>
          <Pick label={t(`${p}.cols.role`)} value={form.systemRole} onChange={(v) => setForm((f) => ({ ...f, systemRole: v as StaffRole }))} options={ROLES.map((r) => ({ value: r, label: t(`${p}.roleNames.${r}`) }))} />
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" className="h-10 px-4" />}>{t('adminPages.cancel')}</DialogClose>
          <Button className="h-10 px-5 font-semibold" disabled={!valid || busy} onClick={submit}>{t(`${p}.create`)}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** 권한·상태 변경은 사유가 필요하다 (활동 기록에 남는다) */
function EditDialog({ target, onClose }: { target: (Staff & { next: { systemRole?: StaffRole; active?: boolean } }) | null; onClose: () => void }) {
  const { t } = useTranslation()
  const { updateStaff } = useSettingsActions()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  if (!target) return null
  const submit = async () => {
    setBusy(true)
    const ok = await updateStaff(target.id, { ...target.next, reason: reason.trim() })
    setBusy(false)
    if (!ok) return
    toast.success(t(`${p}.updated`, { name: target.name }))
    setReason('')
    onClose()
  }
  const change =
    target.next.active !== undefined
      ? t(`${p}.${target.next.active ? 'on' : 'off'}`)
      : t(`${p}.roleNames.${target.next.systemRole ?? target.systemRole}`)
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t(`${p}.changeTitle`, { name: target.name, change })}</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">{t(`${p}.changeHint`)}</p>
        <Input className="h-10" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t(`${p}.reasonPlaceholder`)} aria-label={t(`${p}.reasonPlaceholder`)} />
        <DialogFooter>
          <DialogClose render={<Button variant="outline" className="h-10 px-4" />}>{t('adminPages.cancel')}</DialogClose>
          <Button className="h-10 px-5 font-semibold" disabled={!reason.trim() || busy} onClick={submit}>{t('common.save')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** 운영자 계정·권한. 계정 관리는 수퍼관리자만, 권한표는 모두 본다 */
export function Roles() {
  const { t } = useTranslation()
  const me = useAdminUser()
  const isSuper = me.role === 'SUPER'
  const { data: staff = [], isPending } = useStaff(isSuper)
  const [creating, setCreating] = useState(false)
  const [target, setTarget] = useState<(Staff & { next: { systemRole?: StaffRole; active?: boolean } }) | null>(null)

  return (
    <div className="space-y-4">
      {isSuper && (
        <Panel title={t(`${p}.title`)} action={<Button className="font-bold" onClick={() => setCreating(true)}>{t(`${p}.invite`)}</Button>}>
          <p className="-mt-3 mb-4 text-xs text-muted-foreground">{t(`${p}.desc`)}</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr className="bg-muted/40">
                  {(['name', 'role', 'lastSeen', 'active'] as const).map((c) => (
                    <th key={c} className={th}>{t(`${p}.cols.${c}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {staff.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-sm text-muted-foreground">{t(isPending ? 'adminPages.deposit.loading' : 'adminPages.none')}</td>
                  </tr>
                )}
                {staff.map((a) => {
                  const active = a.status === 'ACTIVE'
                  return (
                    <tr key={a.id} className={cn('border-b border-divider', !active && 'opacity-60')}>
                      <td className={td}>
                        <div className="flex items-center gap-3">
                          <Initial name={a.name} />
                          <div>
                            <div className="font-semibold">{a.name}{a.title && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{a.title}</span>}</div>
                            <div className="text-xs text-muted-foreground">{a.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className={td}>
                        <Pick
                          className="w-36"
                          label={`${a.name} ${t(`${p}.cols.role`)}`}
                          value={a.systemRole}
                          onChange={(v) => v !== a.systemRole && setTarget({ ...a, next: { systemRole: v as StaffRole } })}
                          options={ROLES.map((r) => ({ value: r, label: t(`${p}.roleNames.${r}`) }))}
                        />
                      </td>
                      <td className={cn(td, 'tabular-nums')}>{a.lastLoginAt ? day(a.lastLoginAt) : '-'}</td>
                      <td className={td}>
                        <Switch checked={active} onChange={(v) => setTarget({ ...a, next: { active: v } })} label={`${a.name} ${t(`${p}.cols.active`)}`} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{t(`${p}.selfHint`)}</p>
        </Panel>
      )}

      <Panel title={t(`${p}.matrix`)}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead>
              <tr className="bg-muted/40">
                <th className={th}>{t(`${p}.cols.role`)}</th>
                {MENUS.map((m) => (
                  <th key={m} className={cn(th, 'text-center')}>{t(`${p}.menus.${m}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROLES.map((role) => (
                <tr key={role} className="border-b border-divider">
                  <td className={td}><RoleBadge role={role} /></td>
                  {MATRIX[role].map((allowed, i) => (
                    <td key={MENUS[i]} className={cn(td, 'text-center')}>
                      <Badge variant={allowed ? 'success' : 'neutral'}>{t(`${p}.levels.${allowed ? 'edit' : 'none'}`)}</Badge>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">{t(`${p}.matrixNote`)}</p>
      </Panel>

      <CreateDialog open={creating} onOpenChange={setCreating} />
      <EditDialog key={target ? `${target.id}-${JSON.stringify(target.next)}` : 'none'} target={target} onClose={() => setTarget(null)} />
    </div>
  )
}
