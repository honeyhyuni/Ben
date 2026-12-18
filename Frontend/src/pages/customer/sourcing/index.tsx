import { ChevronRight, ImageIcon, Search, ShoppingCart } from 'lucide-react'
import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { FilterChips } from '@/components/filter-chips'
import { Stepper } from '@/components/stepper'
import { Swatch } from '@/components/swatch'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { yuan } from '@/lib/format'
import { cn } from '@/lib/utils'
import { ProductTabs } from '../products/tabs'
import { Choose } from './choose'
import { MARKET_NAMES, MARKETS, marketLabel, optionText, useCart, useCartActions, useSourcingItems, variantOf, type CartEntry, type Market, type SourcingItem } from './data'

const NEW_DAYS = 7
const isNew = (i: SourcingItem) => Date.now() - new Date(i.createdAt).getTime() < NEW_DAYS * 86_400_000
const SORTS = ['recent', 'priceLow', 'priceHigh'] as const
type Sort = (typeof SORTS)[number]
const COMPARE: Record<Sort, (a: SourcingItem, b: SourcingItem) => number> = {
  recent: (a, b) => b.createdAt.localeCompare(a.createdAt),
  priceLow: (a, b) => a.price - b.price,
  priceHigh: (a, b) => b.price - a.price,
}

/** 품목 한 줄: 사진 3장 · 정보 · 오른쪽에서 바로 컬러·사이즈·수량을 골라 담는다 */
function ItemRow({ item, entry }: { item: SourcingItem; entry?: CartEntry }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const cartActions = useCartActions()
  const [color, setColor] = useState(item.colors.length === 1 ? item.colors[0].name : '')
  const [size, setSize] = useState(item.sizes.length === 1 ? item.sizes[0] : '')
  // 추가 옵션(재질·용량 등). 값이 하나뿐이면 미리 고른다
  const [options, setOptions] = useState<Record<string, string>>(() => Object.fromEntries(item.optionGroups.filter((g) => g.values.length === 1).map((g) => [g.name, g.values[0]])))
  const [qty, setQty] = useState(0)
  const [busy, setBusy] = useState(false)
  const picked = !!color && !!size && item.optionGroups.every((g) => options[g.name])
  const variant = picked ? variantOf(item, color, size, options) : undefined
  // 시안: 담긴 상품이거나 고를 걸 다 고르면 채운 버튼, 아니면 흰 버튼
  const filled = !!entry || (!!variant && qty > 0)

  // 같은 컬러·사이즈가 이미 담겨 있으면 수량을 더한다 (BE는 수량을 덮어쓰므로 합친 값을 보낸다)
  const add = async () => {
    if (item.soldOut) return toast.error(t('sourcing.errors.PRODUCT_UNAVAILABLE'))
    if (!variant || qty <= 0) return toast.error(t('sourcing.pick'))
    const prior = entry?.lines.find((l) => l.variantId === variant.id)
    setBusy(true)
    const ok = await cartActions.run(cartActions.put(variant.id, (prior?.qty ?? 0) + qty, entry?.note))
    setBusy(false)
    if (!ok) return
    toast.success(t('sourcing.added', { code: item.code }), { action: { label: t('sourcing.viewCart'), onClick: () => navigate('/products/sourcing/cart') } })
    setQty(0)
  }

  return (
    <article className={cn('grid overflow-hidden rounded-2xl bg-card ring-1 lg:grid-cols-[minmax(0,1fr)_400px]', entry ? 'ring-primary' : 'ring-border')}>
      <div className="flex flex-col gap-4 p-4 sm:flex-row">
        <div className="grid shrink-0 grid-cols-3 gap-2 sm:w-[420px]">
          {[0, 1, 2].map((n) =>
            item.photos[n] ? (
              <img key={n} src={item.photos[n].url} alt={`${item.code} ${n + 1}`} loading="lazy" className="aspect-square w-full rounded-xl bg-muted object-cover" />
            ) : (
              <div key={n} className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl bg-muted text-[11px] text-subtle-foreground">
                <ImageIcon className="size-4" />
              </div>
            ),
          )}
        </div>
        <div className="min-w-0 space-y-2">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold">{item.code}</h2>
            {item.name && <span className="truncate text-sm text-muted-foreground">{item.name}</span>}
            {isNew(item) && <Badge variant="danger">{t('sourcing.newBadge')}</Badge>}
            {item.soldOut && <Badge variant="secondary">{t('sourcing.soldOut')}</Badge>}
          </div>
          <div className="text-xl font-extrabold text-primary tabular-nums">{yuan(item.price)}</div>
          <dl className="grid grid-cols-[56px_1fr] gap-x-3 gap-y-1.5 text-[13px]">
            <dt className="text-muted-foreground">{t('sourcing.market')}</dt>
            <dd className="font-semibold">{item.source === 'market' ? `${marketLabel(t, item.market)} · ${item.shop}` : t(`sourcing.sources.${item.source}`)}</dd>
            <dt className="text-muted-foreground">{t('sourcing.size')}</dt>
            <dd>{item.sizes.join(' · ')}</dd>
            <dt className="text-muted-foreground">{t('sourcing.color')}</dt>
            <dd className="flex flex-wrap gap-x-3 gap-y-1">
              {item.colors.map((c) => (
                <span key={c.name} className="flex items-center gap-1 text-muted-foreground"><Swatch hex={c.hex} />{c.name}</span>
              ))}
            </dd>
            {item.optionGroups.map((g) => (
              <Fragment key={g.name}>
                <dt className="truncate text-muted-foreground">{g.name}</dt>
                <dd>{g.values.join(' · ')}</dd>
              </Fragment>
            ))}
          </dl>
          {(item.moq > 1 || item.lead || item.memo || item.boxQuantity) && (
            <p className="text-xs text-muted-foreground">
              {[item.boxQuantity && t('sourcing.perBox', { count: item.boxQuantity }), item.moq > 1 && `MOQ ${item.moq}`, item.lead && t('sourcing.lead', { lead: item.lead }), item.memo].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-col justify-center gap-3 border-t p-4 lg:border-t-0 lg:border-l">
        <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
          <Choose label={t('sourcing.color')} value={color} options={item.colors.map((c) => c.name)} onChange={setColor} swatch={(n) => item.colors.find((c) => c.name === n)?.hex ?? '#ccc'} />
          <Choose label={t('sourcing.size')} value={size} options={item.sizes} onChange={setSize} />
          <Stepper value={qty} onChange={setQty} label={t('sourcing.qty')} min={0} />
        </div>
        {item.optionGroups.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {item.optionGroups.map((g) => (
              <Choose key={g.name} label={g.name} value={options[g.name] ?? ''} options={g.values} onChange={(v) => setOptions((o) => ({ ...o, [g.name]: v }))} />
            ))}
          </div>
        )}
        <Button variant={filled ? 'default' : 'outline'} className={cn('h-11 w-full font-bold', !filled && 'text-primary')} disabled={busy || item.soldOut} onClick={add}>
          {t(item.soldOut ? 'sourcing.soldOut' : 'sourcing.addToCart')}
        </Button>
        {!!entry?.lines.length && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-muted-foreground">{t('sourcing.inCart')}</span>
            {entry.lines.map((l) => (
              <span key={l.id} className="rounded-md bg-primary-soft px-2 py-1 font-semibold text-primary tabular-nums">
                {[l.color, l.size, optionText(l.options)].filter(Boolean).join('/')} {l.qty}
              </span>
            ))}
          </div>
        )}
      </div>
    </article>
  )
}

/** 내 상품 · 사입상품: BEN이 올린 시장 상품을 골라 장바구니에 담는다 */
export default function Sourcing() {
  const { t } = useTranslation()
  const { data: items = [] } = useSourcingItems()
  const { data: cart = [] } = useCart()
  const [chip, setChip] = useState<Market | 'all' | 'new'>('all')
  const [sort, setSort] = useState<Sort>('recent')
  const [query, setQuery] = useState('')

  const q = query.trim().toLowerCase()
  const inChip = (i: SourcingItem, c: typeof chip) => c === 'all' || (c === 'new' ? isNew(i) : i.market === MARKET_NAMES[c])
  const rows = items
    .filter((i) => inChip(i, chip) && (!q || [i.code, i.shop, i.market, marketLabel(t, i.market)].some((v) => v.toLowerCase().includes(q))))
    .sort(COMPARE[sort])
  const chips = (['all', 'new', ...MARKETS] as const).map((c) => ({
    value: c,
    label: c === 'all' ? t('sourcing.all') : c === 'new' ? t('sourcing.newChip') : t(`sourcing.markets.${c}`),
    count: c === 'all' || c === 'new' ? items.filter((i) => inChip(i, c)).length : undefined, // 시안: 시장 칩은 이름만
  }))
  const sortItems = SORTS.map((s) => ({ value: s, label: t(`sourcing.sorts.${s}`) }))

  // 하단 장바구니 요약
  const priceOf = (id: string) => items.find((i) => i.id === id)?.price ?? 0
  const cartQty = cart.reduce((s, e) => s + e.lines.reduce((n, l) => n + l.qty, 0), 0)
  const cartAmount = cart.reduce((s, e) => s + e.lines.reduce((n, l) => n + l.qty * priceOf(e.itemId), 0), 0)

  return (
    <div className="space-y-5">
      <ProductTabs />

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold">{t('sourcing.browseTitle')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('sourcing.desc')}</p>
        </div>
        <Link to="/products/sourcing/orders" className="flex items-center text-[13px] font-semibold text-primary hover:underline">
          {t('sourcing.orders.title')} <ChevronRight className="size-4" />
        </Link>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-[420px]">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('sourcing.searchPlaceholder')} aria-label={t('sourcing.searchPlaceholder')} className="h-10 pl-9" />
        </div>
        <FilterChips options={chips} value={chip} onChange={setChip} />
        <Select items={sortItems} value={sort} onValueChange={(v) => setSort((v as Sort) ?? 'recent')}>
          <SelectTrigger aria-label={t('sourcing.sorts.recent')} className="ml-auto h-10 bg-card data-[size=default]:h-10">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {sortItems.map((s) => (
              <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-2xl bg-card py-16 text-center text-sm text-muted-foreground ring-1 ring-border">{t('sourcing.empty')}</p>
      ) : (
        <div className="space-y-3">
          {rows.map((i) => (
            <ItemRow key={i.id} item={i} entry={cart.find((e) => e.itemId === i.id)} />
          ))}
        </div>
      )}

      {cart.length > 0 && (
        <div className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] flex items-center gap-x-4 rounded-2xl bg-navy px-4 py-3 text-white shadow-lg sm:gap-x-8 sm:px-6 sm:py-4 lg:bottom-4">
          <ShoppingCart className="hidden size-6 sm:block" />
          <div>
            <div className="text-xs text-white/70">{t('sourcing.bar.cart')}</div>
            <b className="sm:text-lg">{t('sourcing.bar.items', { count: cart.length })}</b>
          </div>
          <div className="hidden sm:block">
            <div className="text-xs text-white/70">{t('sourcing.bar.qty')}</div>
            <b className="text-lg tabular-nums">{t('sourcing.bar.qtyValue', { qty: cartQty.toLocaleString('ko-KR') })}</b>
          </div>
          <div>
            <div className="text-xs text-white/70">{t('sourcing.bar.amount')}</div>
            <b className="tabular-nums sm:text-lg">{yuan(cartAmount)}</b>
          </div>
          <Button variant="outline" className="ml-auto h-10 shrink-0 border-0 bg-white px-3 font-bold text-navy hover:bg-white/90 dark:bg-white dark:hover:bg-white/90 sm:h-11 sm:px-5" nativeButton={false} render={<Link to="/products/sourcing/cart" />}>
            {t('sourcing.bar.go')} <ChevronRight />
          </Button>
        </div>
      )}
    </div>
  )
}
