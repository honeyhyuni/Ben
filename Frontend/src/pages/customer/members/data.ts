import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getJson, must, postJson } from '@/lib/api'
import { useErrorToast } from '@/lib/hooks'
import { useMe } from '@/lib/me'
import { useMyInfo } from '../my-info/data'

// 직원 관리 API (BE src/lib/auth/service.ts). 메인 계정 대표(OWNER)만 부를 수 있다

export type MembershipRequest = { id: string; userId: string; name: string; email: string | null; status: string; requestedAt: string }
export type MemberRole = 'OWNER' | 'ADMIN' | 'MEMBER'
export type Member = {
  id: string
  name: string
  email: string | null
  role: MemberRole
  authMethod: 'LOCAL_ONLY' | 'SSO_ONLY' | 'BOTH'
  ssoProvider: 'GOOGLE' | 'KAKAO' | 'NAVER' | null
  status: 'ACTIVE' | 'INVITED' | 'DISABLED'
  createdAt: string
}

const REQUESTS_KEY = ['members', 'requests']
const MEMBERS_KEY = ['members', 'list']

/** 합류 요청 (대기 중만). 사이드바 숫자도 이걸 본다. 대표가 아니면 부르지 않는다 (403) */
export const useMembershipRequests = () => {
  const { data: me } = useMe()
  return useQuery({
    queryKey: REQUESTS_KEY,
    queryFn: () => must(getJson<MembershipRequest[]>('/api/account/membership-requests')),
    enabled: !!me?.isOwner,
  })
}

/** 직원 목록. BE는 서브만 주므로 대표 본인(내 정보)을 맨 앞에 붙인다 */
export const useMembers = () => {
  const { data: me } = useMe()
  const { data: info } = useMyInfo()
  const subs = useQuery({
    queryKey: MEMBERS_KEY,
    queryFn: async () => (await must(getJson<{ items: Member[] }>('/api/accounts/sub-users'))).items,
    enabled: !!me?.isOwner,
  })
  const owner: Member | undefined = info && {
    id: info.profile.userId,
    name: info.profile.name,
    email: info.profile.email,
    role: 'OWNER',
    authMethod: info.account.authMethod as Member['authMethod'],
    ssoProvider: (info.account.linkedProviders[0]?.provider ?? null) as Member['ssoProvider'],
    status: 'ACTIVE',
    createdAt: info.profile.joinedAt,
  }
  const list = [...(owner ? [owner] : []), ...[...(subs.data ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt))]
  return { ...subs, data: list }
}

/** 수락·거절. 성공하면 요청과 직원 목록을 다시 읽는다. 실패하면 문구를 띄우고 false */
export function useDecideRequest() {
  const qc = useQueryClient()
  const toastError = useErrorToast('members.errors')
  return async (r: MembershipRequest, approve: boolean) => {
    const res = await postJson(`/api/account/membership-requests/${r.id}/${approve ? 'approve' : 'reject'}`, {})
    await qc.invalidateQueries({ queryKey: ['members'] })
    if (!res.ok) toastError(res.code)
    return res.ok
  }
}
