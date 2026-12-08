import { toast } from 'sonner'
import i18n from '@/i18n'
import { refreshOnce } from './api'

/**
 * 파일 받기 (첨부·CSV·인보이스). 로그인 쿠키로 받아 브라우저 저장으로 넘긴다.
 * 링크 이동과 달리 401이면 토큰을 갱신하고, 실패하면 화면을 떠나지 않고 이유를 토스트로 알린다
 */
export async function download(url: string) {
  const send = () => fetch(url).catch(() => null)
  let res = await send()
  if (res?.status === 401 && (await refreshOnce())) res = await send()
  if (!res?.ok) {
    const code = ((await res?.json().catch(() => null)) as { error?: { code?: string } } | null)?.error?.code
    // 예전 목업 파일이라 실제 파일이 없는 경우
    return toast.error(i18n.t(code === 'LEGACY_FILE_UNAVAILABLE' ? 'common.fileUnavailable' : 'common.downloadFailed'))
  }
  // Content-Disposition: attachment; filename*=UTF-8''<이름>
  const header = res.headers.get('content-disposition') ?? ''
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header)?.[1]
  const plain = /filename="?([^";]+)"?/i.exec(header)?.[1]
  let name = plain ?? url.split('/').pop() ?? 'download'
  try {
    if (encoded) name = decodeURIComponent(encoded)
  } catch {
    // 이름이 깨졌으면 기본 이름
  }
  const href = URL.createObjectURL(await res.blob())
  const a = Object.assign(document.createElement('a'), { href, download: name })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 60_000)
}
