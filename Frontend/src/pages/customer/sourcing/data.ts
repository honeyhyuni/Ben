import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { deleteJson, getJson, must, putJson, type ApiResult } from '@/lib/api'
import { useErrorToast } from '@/lib/hooks'

// 사입 API (BE docs/purchase-api.md). 금액은 CNY 소수 둘째 자리 문자열로 오간다

/** 시장은 BE에 한글 이름 그대로 저장한다. 화면은 key로 번역 */
export const MARKETS = ['wanjia', 'baima', 'sishanhang', 'shahe'] as const
export type Market = (typeof MARKETS)[number]
export const MARKET_NAMES: Record<Market, string> = { wanjia: '완지아', baima: '바이마', sishanhang: '스싼항', shahe: '사허' }
export const marketKey = (name: string) => MARKETS.find((m) => MARKET_NAMES[m] === name)
export const marketLabel = (t: TFunction, name: string) => {
  const key = marketKey(name)
  return key ? t(`sourcing.markets.${key}`) : name
}

/** options: 사이즈·컬러 외 옵션 값 (예: { 재질: '면' }) */
type ApiVariant = { id: string; color: string; colorHex: string | null; size: string; options: Record<string, string>; active: boolean }
export type PurchaseSource = 'market' | '1688' | 'taobao'
export type OptionGroup = { name: string; values: string[] }
type ApiProduct = {
  id: string
  /** null: 모든 화주에 공개 */
  accountId: string | null
  category: string | null
  productName: string | null
  source: PurchaseSource
  productUrl: string | null
  saleUnit: string
  boxQuantity: number | null
  /** 손님 화면에 보이지만 담기·주문은 막힌다 (active=false는 아예 숨김) */
  soldOut: boolean
  /** 운영자에게만 온다 */
  shopMemo?: string | null
  optionGroups: OptionGroup[] | null
  market: string | null
  shopNumber: string | null
  productNumber: string
  unitPrice: string
  moq: number
  leadTime: string | null
  memo: string | null
  active: boolean
  createdAt: string
  variants: ApiVariant[]
  images: { id: string; url: string }[]
}
type Page<T> = { items: T[]; total: number; page: number; pageSize: number }

export type SourcingColor = { name: string; hex: string }
export type SourcingItem = {
  id: string
  /** 품번 (예: 22001#) */
  code: string
  /** 시장 이름 (예: 완지아) */
  market: string
  /** 가게번호 (예: 3F221) */
  shop: string
  sizes: string[]
  colors: SourcingColor[]
  /** 단가 (위안, 수수료 포함). price는 화면 계산용, unitPrice는 BE 원문 */
  price: number
  unitPrice: string
  moq: number
  lead?: string
  memo?: string
  /** 사진. 1번이 대표 */
  photos: { id: string; url: string }[]
  active: boolean
  soldOut: boolean
  accountId: string | null
  category?: string
  name?: string
  source: PurchaseSource
  url?: string
  saleUnit: string
  boxQuantity?: number
  shopMemo?: string
  optionGroups: OptionGroup[]
  createdAt: string
  variants: ApiVariant[]
}

const SIZE_ORDER = ['F', 'XS', 'S', 'M', 'L', 'XL', 'XXL']
const sizeRank = (s: string) => (SIZE_ORDER.includes(s) ? SIZE_ORDER.indexOf(s) : SIZE_ORDER.length)

function toItem(p: ApiProduct): SourcingItem {
  const colors = new Map<string, string>()
  for (const v of p.variants) if (!colors.has(v.color)) colors.set(v.color, v.colorHex ?? '#cccccc')
  return {
    id: p.id,
    code: p.productNumber,
    market: p.market ?? '',
    shop: p.shopNumber ?? '',
    sizes: [...new Set(p.variants.map((v) => v.size))].sort((a, b) => sizeRank(a) - sizeRank(b) || a.localeCompare(b)),
    colors: [...colors].map(([name, hex]) => ({ name, hex })),
    price: Number(p.unitPrice),
    unitPrice: p.unitPrice,
    moq: p.moq,
    lead: p.leadTime ?? undefined,
    memo: p.memo ?? undefined,
    photos: p.images,
    active: p.active,
    soldOut: p.soldOut,
    accountId: p.accountId,
    category: p.category ?? undefined,
    name: p.productName ?? undefined,
    source: p.source,
    url: p.productUrl ?? undefined,
    saleUnit: p.saleUnit,
    boxQuantity: p.boxQuantity ?? undefined,
    shopMemo: p.shopMemo ?? undefined,
    optionGroups: p.optionGroups ?? [],
    createdAt: p.createdAt,
    variants: p.variants,
  }
}

/** 컬러·사이즈·추가 옵션이 모두 같은 조합 */
export const variantOf = (item: SourcingItem, color: string, size: string, options: Record<string, string> = {}) =>
  item.variants.find((v) => v.color === color && v.size === size && item.optionGroups.every((g) => (v.options ?? {})[g.name] === options[g.name]))
/** 추가 옵션 값을 화면용 한 줄로 (예: 면 / 500ml) */
export const optionText = (options: Record<string, string> = {}) => Object.values(options).join(' / ')

export const ITEMS_KEY = ['sourcing', 'items']
export const CART_KEY = ['sourcing', 'cart']

/**
 * 사입 상품 목록. admin이면 판매 중지 상품까지 (운영자 API).
 * ponytail: 한 번에 100개까지만 받아 화면에서 거른다. 상품이 100개를 넘으면 서버 검색·페이지로 바꾼다
 */
export const useSourcingItems = (admin = false) =>
  useQuery({
    queryKey: [...ITEMS_KEY, admin ? 'admin' : 'customer'],
    queryFn: async () => {
      const data = await must(getJson<Page<ApiProduct>>(`/api/${admin ? 'admin/' : ''}purchase/products?pageSize=100`))
      return data.items.map(toItem)
    },
  })

// 장바구니: BE는 컬러·사이즈 조합(variant)별 한 줄. 화면은 상품별로 묶는다
type ApiCartItem = { id: string; quantity: number; note: string; available: boolean; amount: string; variant: ApiVariant; product: ApiProduct }
export type CartLine = { id: string; variantId: string; color: string; size: string; options: Record<string, string>; qty: number; available: boolean }
/** product: 판매 중지돼 목록에 없는 상품도 장바구니에서 보여주고 지울 수 있게 기본 정보를 같이 둔다 */
export type CartEntry = { itemId: string; note: string; lines: CartLine[]; product: { code: string; market: string; shop: string; active: boolean } }

export const useCart = () =>
  useQuery({
    queryKey: CART_KEY,
    queryFn: async () => {
      const data = await must(getJson<{ items: ApiCartItem[] }>('/api/purchase/cart'))
      const entries = new Map<string, CartEntry>()
      for (const row of data.items) {
        const p = row.product
        const entry = entries.get(p.id) ?? { itemId: p.id, note: row.note, lines: [], product: { code: p.productNumber, market: p.market ?? '', shop: p.shopNumber ?? '', active: p.active } }
        entry.lines.push({ id: row.id, variantId: row.variant.id, color: row.variant.color, size: row.variant.size, options: row.variant.options ?? {}, qty: row.quantity, available: row.available })
        entries.set(row.product.id, entry)
      }
      // BE는 줄을 무작위 id 순으로 준다. 다시 읽어도 자리가 바뀌지 않게 품번, 컬러, 사이즈 순으로 고정
      const list = [...entries.values()].sort((a, b) => a.product.code.localeCompare(b.product.code))
      for (const e of list) e.lines.sort((a, b) => a.color.localeCompare(b.color) || sizeRank(a.size) - sizeRank(b.size) || a.size.localeCompare(b.size))
      return list
    },
  })

/** BE 에러 코드를 화면 문구로 */
export function useSourcingError() {
  const toastError = useErrorToast('sourcing.errors')
  return (error: unknown) => toastError((error as Error).message)
}

/** 장바구니 쓰기. 끝나면 장바구니를 다시 읽는다. 실패하면 문구를 띄우고 false */
export function useCartActions() {
  const queryClient = useQueryClient()
  const onError = useSourcingError()
  /** 요청을 순서대로 보낸다 (컬러 바꾸기 = 새 조합 저장 후 이전 줄 삭제) */
  const run = async (...calls: (() => Promise<ApiResult<unknown>>)[]) => {
    try {
      for (const call of calls) await must(call())
      return true
    } catch (e) {
      onError(e)
      return false
    } finally {
      await queryClient.invalidateQueries({ queryKey: CART_KEY })
    }
  }
  return {
    /** 수량은 더하기가 아니라 그 값으로 설정 */
    put: (variantId: string, quantity: number, note = '') => () => putJson('/api/purchase/cart/items', { variantId, quantity, note }),
    remove: (id: string) => () => deleteJson(`/api/purchase/cart/items/${id}`),
    run,
  }
}

/** 금액 문자열(소수 둘째 자리)을 정수 1/100 위안으로. 합계를 BE와 똑같이 맞추려고 정수로 계산 */
export const cents = (v: string) => Math.round(Number(v) * 100)
export const fromCents = (c: number) => (c / 100).toFixed(2)

// 사입 주문 내역. admin이면 운영자 API (전체 고객사)
export type PurchaseOrder = { id: string; orderCode: string; accountId: string; total: string; shippingMethod: 'SEA' | 'AIR'; status: string; createdAt: string }
export type PurchaseOrderItem = {
  id: string
  quantity: number
  amount: string
  note: string
  snapshot: { market: string; shopNumber: string; productNumber: string; color: string; size: string; options?: Record<string, string>; colorHex: string | null; unitPrice: string }
}
export const ORDERS_PAGE_SIZE = 20

export const usePurchaseOrders = (page: number, admin = false) =>
  useQuery({
    queryKey: ['sourcing', 'orders', admin ? 'admin' : 'customer', page],
    queryFn: () => must(getJson<Page<PurchaseOrder>>(`/api/${admin ? 'admin/' : ''}purchase/orders?page=${page}&pageSize=${ORDERS_PAGE_SIZE}`)),
    placeholderData: keepPreviousData,
  })

export const usePurchaseOrder = (id: string | null, admin = false) =>
  useQuery({
    queryKey: ['sourcing', 'order', id],
    queryFn: () => must(getJson<PurchaseOrder & { items: PurchaseOrderItem[] }>(`/api/${admin ? 'admin/' : ''}purchase/orders/${id}`)),
    enabled: !!id,
  })
