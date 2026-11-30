import { useTranslation } from 'react-i18next'
import { useMe } from '@/lib/me'
import { cn } from '@/lib/utils'
import { AccountCard } from '../customer/my-info/account-card'
import { useMyInfo } from '../customer/my-info/data'
import { InfoRow } from '../customer/my-info/info-parts'
import { panel } from './styles'
import { DarkBadge, PageHead } from './ui'

/** 관리자 내 정보: 수퍼관리자·관리자계정 공용. 내 계정 정보와 비밀번호 변경 */
export default function AdminMyInfo() {
  const { t } = useTranslation()
  const p = 'adminPages.me'
  const { data: me } = useMe()
  // 로그인 아이디·비밀번호 변경 가능 여부는 고객과 같은 내 정보 API에서 받는다
  const { data: info } = useMyInfo()
  if (!me) return null
  const role = me.accountRole === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'ADMIN'

  return (
    <div>
      <PageHead title={t(`${p}.title`)} desc={t(`${p}.desc`)} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className={cn(panel, 'p-5')}>
          <div className="mb-4 flex items-center gap-4">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-foreground text-xl font-bold text-background">{me.name[0]}</span>
            <div className="min-w-0">
              <div className="text-lg font-bold">{me.name}</div>
              <DarkBadge>{t(`adminPages.accountRoles.${role}`)}</DarkBadge>
            </div>
          </div>
          <dl>
            <InfoRow label={t(`${p}.name`)}>{me.name}</InfoRow>
            <InfoRow label={t(`${p}.email`)}>{info?.profile.email ?? '-'}</InfoRow>
            <InfoRow label={t(`${p}.role`)}>{t(`adminPages.accountRoles.${role}`)}</InfoRow>
            <InfoRow label={t(`${p}.permission`)}>{t(`${p}.permissions.${role}`)}</InfoRow>
          </dl>
        </section>
        {info && <AccountCard account={info.account} reloginTo="/login?as=admin" />}
      </div>
    </div>
  )
}
