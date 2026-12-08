import { CheckCircle2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Field } from '@/components/form/field'
import { PasswordInput } from '@/components/form/password-input'
import { Button } from '@/components/ui/button'
import { postJson } from '@/lib/api'
import { newPassword } from '@/lib/validators'
import { AuthShell } from './auth-shell'
import { useErrorText } from './error-text'
import { PhoneVerify, type VerifiedPhone } from './phone-verify'

type Found = { memberId: string; email: string; loginId: string | null; accountCode: string; memberType: 'MAIN' | 'SUB'; authMethod: 'LOCAL' | 'SSO_ONLY' | string }
const p = 'auth.recovery'

/** 비밀번호 재설정: 인증 토큰은 목적별 1회용이라 PASSWORD_RESET으로 한 번 더 인증한다 */
function Reset({ member, onBack }: { member: Found; onBack: () => void }) {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const [phone, setPhone] = useState<VerifiedPhone | null>(null)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string>()
  const [confirmError, setConfirmError] = useState<string>()
  const [apiError, setApiError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  // BE는 토큰을 먼저 써 버리므로 실패하면 인증 칸을 새로 띄워 다시 인증받는다
  const [verifyKey, setVerifyKey] = useState(0)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setApiError(null)
    const check = newPassword.safeParse(password)
    setError(check.success ? undefined : check.error.issues[0].message)
    setConfirmError(check.success && password !== confirm ? 'validation.passwordConfirm' : undefined)
    if (!check.success || password !== confirm) return
    if (!phone) return setApiError('PHONE_VERIFICATION_REQUIRED')
    setBusy(true)
    const res = await postJson('/api/auth/recovery/password', { phone: phone.phone, verificationToken: phone.token, memberId: member.memberId, newPassword: password })
    setBusy(false)
    if (!res.ok) {
      setPhone(null)
      setVerifyKey((k) => k + 1)
      return setApiError(res.code)
    }
    setDone(true)
  }

  if (done)
    return (
      <div className="space-y-4 text-center">
        <CheckCircle2 className="mx-auto size-10 text-success" />
        <p className="text-sm">{t(`${p}.resetDone`)}</p>
        <Button className="h-12 w-full rounded-lg" nativeButton={false} render={<Link to="/login" />}>{t(`${p}.toLogin`)}</Button>
      </div>
    )

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <p className="text-sm text-muted-foreground">{t(`${p}.resetFor`, { id: member.loginId ?? member.email })}</p>
      <PhoneVerify key={verifyKey} purpose="PASSWORD_RESET" onChange={setPhone} />
      <Field label={t(`${p}.newPassword`)} htmlFor="new-password" required error={error}>
        <PasswordInput id="new-password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-12 rounded-lg px-4" />
      </Field>
      <Field label={t(`${p}.confirm`)} htmlFor="confirm-password" required error={confirmError}>
        <PasswordInput id="confirm-password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="h-12 rounded-lg px-4" />
      </Field>
      {apiError && <p role="alert" className="text-xs text-destructive">{errorText(apiError)}</p>}
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="h-12 rounded-lg px-4" onClick={onBack}>{t(`${p}.back`)}</Button>
        <Button type="submit" className="h-12 flex-1 rounded-lg" disabled={busy || !phone}>{t(`${p}.resetSubmit`)}</Button>
      </div>
    </form>
  )
}

/** 아이디·비밀번호 찾기: 휴대폰 인증 → 내 계정 목록 → (자체 로그인 계정이면) 비밀번호 재설정 */
export default function FindAccount() {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const [found, setFound] = useState<Found[] | null>(null)
  const [apiError, setApiError] = useState<string | null>(null)
  const [resetting, setResetting] = useState<Found | null>(null)
  const [verifyKey, setVerifyKey] = useState(0)

  const lookup = async (v: VerifiedPhone | null) => {
    setApiError(null)
    if (!v) return setFound(null)
    const res = await postJson<{ items: Found[] }>('/api/auth/recovery/account', { phone: v.phone, verificationToken: v.token })
    if (!res.ok) {
      // 토큰은 이미 써 버렸으므로 인증 칸을 새로 띄운다
      setVerifyKey((k) => k + 1)
      return setApiError(res.code)
    }
    setFound(res.data.items)
  }

  return (
    <AuthShell title={t('auth.findAccount')} compact>
      {resetting ? (
        <Reset member={resetting} onBack={() => setResetting(null)} />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{t(`${p}.desc`)}</p>
          {/* 토큰은 1회용이라 조회가 끝나면 인증 칸을 다시 쓰지 않는다 */}
          {!found && <PhoneVerify key={verifyKey} purpose="ACCOUNT_RECOVERY" onChange={lookup} />}
          {apiError && <p role="alert" className="text-xs text-destructive">{errorText(apiError)}</p>}
          {found && found.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{t(`${p}.none`)}</p>}
          {found && found.length > 0 && (
            <ul className="divide-y divide-divider rounded-xl ring-1 ring-border">
              {found.map((m) => (
                <li key={m.memberId} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{m.loginId ?? m.email}</div>
                    <div className="text-xs text-muted-foreground">
                      {t(`${p}.memberType.${m.memberType}`)} · {m.accountCode}
                      {m.authMethod === 'SSO_ONLY' && ` · ${t(`${p}.ssoOnly`)}`}
                    </div>
                  </div>
                  {m.authMethod !== 'SSO_ONLY' && (
                    <Button size="sm" variant="outline" onClick={() => setResetting(m)}>{t(`${p}.reset`)}</Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <Button variant="outline" className="h-12 w-full rounded-lg" nativeButton={false} render={<Link to="/login" />}>{t(`${p}.toLogin`)}</Button>
        </div>
      )}
    </AuthShell>
  )
}
