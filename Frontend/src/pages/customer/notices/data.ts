import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getJson, must, postJson } from '@/lib/api'

// 고객 공지 (BE docs/operations-api.md "공지·첨부"). 기간 밖·초안·보관 공지는 서버가 숨긴다

export type CustomerNotice = { id: string; title: string; pinned: boolean; popup: boolean; startsAt: string; endsAt: string | null; createdAt: string }
export type CustomerNoticeDetail = CustomerNotice & { body: string }
export type CustomerNoticeFile = { id: string; name: string; contentType: string; sizeBytes: number }
export const PAGE_SIZE = 20
const KEY = ['notices']
/** 상단 알림 목록 캐시. 공지를 읽으면 이 키를 다시 읽어 빨간 점을 끈다 */
export const NOTIFY_KEY = ['notifications']

export const useNotices = (page = 1, pageSize = PAGE_SIZE) =>
  useQuery({
    queryKey: [...KEY, page, pageSize],
    queryFn: () => must(getJson<{ items: CustomerNotice[]; total: number }>(`/api/notices?page=${page}&pageSize=${pageSize}`)),
    placeholderData: keepPreviousData,
  })

export const useNotice = (id: string | null) =>
  useQuery({ queryKey: [...KEY, 'detail', id], queryFn: () => must(getJson<CustomerNoticeDetail>(`/api/notices/${id}`)), enabled: !!id, retry: false })

export const useNoticeFiles = (id: string | null) =>
  useQuery({ queryKey: [...KEY, 'files', id], queryFn: async () => (await must(getJson<{ items: CustomerNoticeFile[] }>(`/api/notices/${id}/files`))).items, enabled: !!id })

/** 읽음 표시. BE가 조회수(notice_reads)와 상단 알림 읽음(notification_reads)을 따로 저장해서 둘 다 보낸다. 실패해도 화면엔 영향 없음 */
export const markRead = (id: string) => Promise.all([postJson(`/api/notices/${id}/read`, {}), postJson(`/api/notifications/${id}/read`, { source: 'NOTICE' })])
