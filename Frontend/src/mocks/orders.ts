// 제품 상세의 제작 이력 임시 데이터. 제작상품 API(GET /api/oem/products/{id}) 연동 때 교체한다
import { factories } from './factories'

/** 공장 거래이력에서 같은 제품명을 모은다 */
export const ordersOfProduct = (productName: string) =>
  factories.flatMap((f) => f.history.filter((h) => h.product === productName).map((h) => ({ ...h, factoryId: f.id })))
