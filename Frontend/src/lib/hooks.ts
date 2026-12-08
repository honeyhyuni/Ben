import { useQueryClient, type QueryKey } from '@tanstack/react-query'
import type { ParseKeys } from 'i18next'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { ApiResult } from './api'

/** BE 에러 코드를 `${prefix}.${code}` 문구로 띄운다. 문구가 없으면 `${prefix}.default` */
export function useErrorToast(prefix: string) {
  const { t, i18n } = useTranslation()
  return (code: string) => {
    const key = `${prefix}.${code}`
    toast.error(t((i18n.exists(key) ? key : `${prefix}.default`) as ParseKeys))
  }
}

/** 쓰기 결과: 실패면 문구를 띄우고 null, 성공이면 queryKey 캐시를 다시 읽고 응답 (본문이 없으면 true) */
export function useApiDone(prefix: string, queryKey: QueryKey) {
  const qc = useQueryClient()
  const toastError = useErrorToast(prefix)
  return async <T>(res: ApiResult<T>): Promise<NonNullable<T> | true | null> => {
    if (!res.ok) {
      toastError(res.code)
      return null
    }
    await qc.invalidateQueries({ queryKey })
    return res.data ?? true
  }
}

/** 입력을 멈추고 ms 뒤의 값 (검색어를 서버로 보낼 때) */
export function useDebounced<T>(value: T, ms = 300) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return debounced
}
