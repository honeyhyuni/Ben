import { useNavigate } from 'react-router'
import type { OemProduct } from '@/lib/oem'

/** 리오더 버튼이 새 오더 화면에 넘기는 값 (router state). oemProductId를 같이 보내야 BE가 같은 상품 이력에 잇는다 */
export type ReorderState = { productName: string; category: string; oemProductId?: string }

/** 제작상품으로 생산 새 오더 화면을 연다. 제품명, 카테고리, 진행 방식(리오더)이 채워진다 */
export function useReorder() {
  const navigate = useNavigate()
  return (p: OemProduct) =>
    navigate('/orders/new/production', { state: { reorder: { productName: p.name, category: p.category, oemProductId: p.id } satisfies ReorderState } })
}
