import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { deleteJson, getJson, must, patchJson, postJson, putJson, qs } from '@/lib/api'
import { useApiDone } from '@/lib/hooks'

// 관리자 설정: 공지·첨부, 운영자, 활동 기록 (BE docs/operations-api.md)

type Page<T> = { items: T[]; total: number }
export const PAGE_SIZE = 20
const KEY = ['admin', 'settings']

export type NoticeStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'
export type NoticeRow = { id: string; title: string; status: NoticeStatus; audience: 'ALL' | 'SELECTED'; pinned: boolean; popup: boolean; startsAt: string; endsAt: string | null; createdAt: string; views: number }
export type NoticeDetail = NoticeRow & { body: string; accountIds: string[] }
export type NoticeInput = Pick<NoticeDetail, 'title' | 'body' | 'audience' | 'accountIds' | 'status' | 'pinned' | 'popup' | 'startsAt' | 'endsAt'>
export type NoticeFile = { id: string; name: string; contentType: string; sizeBytes: number; createdAt: string }

export type StaffRole = 'SUPER_ADMIN' | 'BEN_ADMIN'
export type Staff = { id: string; name: string; email: string; systemRole: StaffRole; status: 'ACTIVE' | 'SUSPENDED' | string; lastLoginAt: string | null; title: string | null }
export type ActivityArea = 'FACTORY' | 'NOTICE' | 'STAFF' | 'FINANCE' | 'AUTH' | 'DEPOSIT' | 'CUSTOMER'
export type Activity = { id: string; actorUserId: string | null; area: ActivityArea; action: string; resourceId: string | null; accountId: string | null; reason: string | null; detail: Record<string, unknown>; createdAt: string }

/** 공지 상태를 화면 표시로: 초안·예약·게시 중·종료·보관 */
export function noticeState(n: Pick<NoticeRow, 'status' | 'startsAt' | 'endsAt'>, now = Date.now()) {
  if (n.status !== 'PUBLISHED') return n.status === 'DRAFT' ? 'draft' : 'archived'
  if (Date.parse(n.startsAt) > now) return 'scheduled'
  if (n.endsAt && Date.parse(n.endsAt) <= now) return 'ended'
  return 'live'
}

export const useNotices = (page: number) =>
  useQuery({
    queryKey: [...KEY, 'notices', page],
    queryFn: () => must(getJson<Page<NoticeRow>>(`/api/admin/notices?${qs({ page, pageSize: PAGE_SIZE })}`)),
    placeholderData: keepPreviousData,
  })
export const useNotice = (id: string | undefined) =>
  useQuery({ queryKey: [...KEY, 'notice', id], queryFn: () => must(getJson<NoticeDetail>(`/api/admin/notices/${id}`)), enabled: !!id, retry: false })
export const useNoticeFiles = (id: string | undefined) =>
  useQuery({ queryKey: [...KEY, 'notice-files', id], queryFn: async () => (await must(getJson<{ items: NoticeFile[] }>(`/api/admin/notices/${id}/files`))).items, enabled: !!id })

/** 운영자 목록 (수퍼관리자만 부를 수 있다) */
export const useStaff = (enabled = true) =>
  useQuery({ queryKey: [...KEY, 'staff'], queryFn: async () => (await must(getJson<Page<Staff>>('/api/admin/staff?pageSize=100'))).items, enabled })

export const useActivities = (f: { area?: string; actorUserId?: string; from?: string; to?: string; page: number }) =>
  useQuery({
    queryKey: [...KEY, 'activities', f],
    queryFn: () => must(getJson<Page<Activity>>(`/api/admin/activities?${qs({ ...f, pageSize: PAGE_SIZE })}`)),
    placeholderData: keepPreviousData,
  })

/** 저장·삭제 동작. 실패하면 문구를 띄우고 null, 성공하면 설정 캐시를 다시 읽는다 */
export function useSettingsActions() {
  const done = useApiDone('adminPages.settings.errors', KEY)
  return {
    saveNotice: async (input: NoticeInput, id?: string) =>
      done(id ? await putJson<NoticeRow>(`/api/admin/notices/${id}`, input) : await postJson<NoticeRow>('/api/admin/notices', input)),
    archiveNotice: async (id: string) => done(await deleteJson(`/api/admin/notices/${id}`)),
    uploadNoticeFile: async (id: string, file: File) => {
      const body = new FormData()
      body.append('file', file)
      return done(await postJson(`/api/admin/notices/${id}/files`, body))
    },
    removeNoticeFile: async (id: string, fileId: string) => done(await deleteJson(`/api/admin/notices/${id}/files/${fileId}`)),
    createStaff: async (input: { email: string; name: string; password: string; systemRole: StaffRole; title: string }) => done(await postJson('/api/admin/staff', input)),
    updateStaff: async (id: string, input: { systemRole?: StaffRole; active?: boolean; name?: string; title?: string; reason: string }) =>
      done(await patchJson(`/api/admin/staff/${id}`, input)),
  }
}
