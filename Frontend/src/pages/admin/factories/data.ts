import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { deleteJson, getJson, must, patchJson, postJson, putJson } from '@/lib/api'
import { useApiDone } from '@/lib/hooks'

// 관리자 공장 관리 (BE docs/operations-api.md "공장")

export type FactoryStatus = 'ACTIVE' | 'INACTIVE'
export type AdminFactory = {
  id: string
  code: string
  name: string
  legalName: string | null
  countryCode: string
  region: string
  address: string
  primaryCategory: string
  grade: 'GOOD' | 'EXCELLENT'
  status: FactoryStatus
  photoUrl: string | null
  createdAt: string
}
export type FactoryInternal = Record<'items' | 'capacity' | 'moq' | 'lead' | 'sample' | 'payment' | 'contactName' | 'contactTitle' | 'wechat' | 'phone' | 'email', string> & { managerUserId: string | null }
export type FactoryDetail = {
  factory: AdminFactory
  internal: FactoryInternal | null
  tags: string[]
  accounts: { accountId: string; name: string; status: 'ACTIVE' | 'ARCHIVED' }[]
  notes: { id: string; content: string; actorUserId: string; createdAt: string }[]
}
export type FactoryIssue = { id: string; accountId: string; type: 'DELAY' | 'DEFECT' | 'ETC'; title: string; orderCode: string | null; occurredAt: string; resolved: boolean }
export type FactoryFile = { id: string; name: string; visibility: 'INTERNAL' | 'CUSTOMERS'; contentType: string; sizeBytes: number; createdAt: string }
/** 저장 입력. PUT은 전체 저장이라 수정할 때도 모든 필드를 보낸다 */
export type FactoryInput = Omit<AdminFactory, 'id' | 'photoUrl' | 'createdAt'> & FactoryInternal & { tags: string[] }

type Page<T> = { items: T[]; total: number }
export const PAGE_SIZE = 20
const KEY = ['admin', 'factories']
const base = (id: string) => `/api/admin/factories/${id}`

const noRetryOnBadId = (count: number, error: Error) => ![400, 404].includes((error as Error & { status?: number }).status ?? 0) && count < 2

export const useAdminFactories = (q: string, status: 'ALL' | FactoryStatus, page: number) =>
  useQuery({
    queryKey: [...KEY, 'list', q, status, page],
    queryFn: () => must(getJson<Page<AdminFactory>>(`/api/admin/factories?${new URLSearchParams({ q, status, page: String(page), pageSize: String(PAGE_SIZE) })}`)),
    placeholderData: keepPreviousData,
  })

export const useAdminFactory = (id: string | undefined) =>
  useQuery({ queryKey: [...KEY, 'detail', id], queryFn: () => must(getJson<FactoryDetail>(base(id!))), enabled: !!id, retry: noRetryOnBadId })

// ponytail: 이슈·파일은 최근 100건까지. 넘으면 페이지를 붙인다
export const useAdminFactoryIssues = (id: string | undefined) =>
  useQuery({ queryKey: [...KEY, 'issues', id], queryFn: async () => (await must(getJson<Page<FactoryIssue>>(`${base(id!)}/issues?pageSize=100`))).items, enabled: !!id })

export const useAdminFactoryFiles = (id: string | undefined) =>
  useQuery({ queryKey: [...KEY, 'files', id], queryFn: async () => (await must(getJson<{ items: FactoryFile[] }>(`${base(id!)}/files`))).items, enabled: !!id })

export const fileUrl = (factoryId: string, fileId: string) => `${base(factoryId)}/files/${fileId}/download`

/** 등록·수정과 상세 화면의 각 동작. 실패면 문구를 띄우고 null/false */
export function useFactoryActions(id?: string) {
  const done = useApiDone('adminPages.factories.errors', KEY)
  return {
    /** 새로 만들면 만든 공장 id */
    save: async (input: FactoryInput) => {
      const saved = await done(id ? await putJson<AdminFactory>(base(id), input) : await postJson<AdminFactory>('/api/admin/factories', input))
      return saved && saved !== true ? saved.id : null
    },
    connect: async (accountId: string, status: 'ACTIVE' | 'ARCHIVED') => done(await putJson(`${base(id!)}/accounts/${accountId}`, { status })),
    addNote: async (factoryId: string, content: string) => done(await postJson(`${base(factoryId)}/notes`, { content })),
    addIssue: async (input: Omit<FactoryIssue, 'id' | 'resolved'>) => done(await postJson(`${base(id!)}/issues`, input)),
    resolveIssue: async (issueId: string, resolved: boolean) => done(await patchJson(`${base(id!)}/issues/${issueId}`, { resolved })),
    upload: async (file: File, visibility: FactoryFile['visibility']) => {
      const body = new FormData()
      body.append('file', file)
      body.append('visibility', visibility)
      return done(await postJson(`${base(id!)}/files`, body))
    },
    removeFile: async (fileId: string) => done(await deleteJson(`${base(id!)}/files/${fileId}`)),
  }
}

/** 상세 응답을 수정 폼 값으로. BE 입력이 strict라 받은 행을 그대로 펼치지 않고 필드를 골라 담는다 */
export const toInput = ({ factory: f, internal: i, tags }: FactoryDetail): FactoryInput => ({
  code: f.code,
  name: f.name,
  legalName: f.legalName,
  countryCode: f.countryCode,
  region: f.region,
  address: f.address,
  primaryCategory: f.primaryCategory,
  grade: f.grade,
  status: f.status,
  tags,
  managerUserId: i?.managerUserId ?? null,
  items: i?.items ?? '',
  capacity: i?.capacity ?? '',
  moq: i?.moq ?? '',
  lead: i?.lead ?? '',
  sample: i?.sample ?? '',
  payment: i?.payment ?? '',
  contactName: i?.contactName ?? '',
  contactTitle: i?.contactTitle ?? '',
  wechat: i?.wechat ?? '',
  phone: i?.phone ?? '',
  email: i?.email ?? '',
})

// ponytail: 공장 선택지는 앞 100곳만. 넘으면 검색형 선택으로 바꾼다
export const useFactoryChoices = () =>
  useQuery({
    queryKey: [...KEY, 'choices'],
    queryFn: async () => (await must(getJson<Page<AdminFactory>>('/api/admin/factories?status=ACTIVE&pageSize=100'))).items,
  }).data ?? []
