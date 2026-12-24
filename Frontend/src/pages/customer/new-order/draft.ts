import type { DefaultValues } from 'react-hook-form'
import type { NewOrderForm } from './schema'

// ponytail: 임시저장은 이 브라우저의 IndexedDB에 계정·종류마다 1건. localStorage와 달리 첨부파일(File)도 담긴다.
// 다른 PC에서도 이어 쓰게 하려면 서버 임시저장으로 교체
export type Draft = DefaultValues<NewOrderForm>
export type DraftKind = 'production' | 'logistics'

const STORE = 'drafts'
const keyOf = (userId: string, kind: DraftKind) => `${userId}:${kind}`
/** 첨부 없이 localStorage에 저장하던 예전 임시저장. 한 번 읽어 주고, 새로 저장하거나 지울 때 같이 없앤다 */
const oldKey = (kind: DraftKind) => (kind === 'production' ? 'ben:new-order-draft:v2' : `ben:new-order-draft:${kind}:v1`)

const openDb = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('ben-new-order', 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })

/** 저장이 끝까지 된 다음(트랜잭션 완료)에 끝난다. 공간 부족도 여기서 실패로 나온다 */
async function run<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const req = act(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(req.result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

/** 없으면 null */
export async function loadDraft(userId: string, kind: DraftKind): Promise<Draft | null> {
  const saved = await run<Draft | undefined>('readonly', (s) => s.get(keyOf(userId, kind)))
  return saved ?? (JSON.parse(localStorage.getItem(oldKey(kind)) ?? 'null') as Draft | null)
}
export async function saveDraft(userId: string, kind: DraftKind, values: Draft) {
  await run('readwrite', (s) => s.put(values, keyOf(userId, kind)))
  localStorage.removeItem(oldKey(kind))
}
export async function deleteDraft(userId: string, kind: DraftKind) {
  await run('readwrite', (s) => s.delete(keyOf(userId, kind)))
  localStorage.removeItem(oldKey(kind))
}
