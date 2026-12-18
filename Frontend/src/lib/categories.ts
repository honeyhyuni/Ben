// 품목 분류. 새 오더 접수와 제작상품(OEM)이 같은 값을 쓴다 (BE는 자유 문자열로 저장)
export const categories = [
  { value: 'apparel-outer', label: '의류 · 아우터' },
  { value: 'apparel-top', label: '의류 · 상의' },
  { value: 'apparel-bottom', label: '의류 · 하의' },
  { value: 'bag', label: '가방' },
  { value: 'goods', label: '잡화' },
  { value: 'etc', label: '기타' },
]

/** 목록에 없는 값(직접 입력·예전 값)은 그대로 보여준다 */
export const categoryLabel = (value: string) => categories.find((c) => c.value === value)?.label ?? value
