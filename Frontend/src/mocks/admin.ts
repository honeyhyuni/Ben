// 관리자 화면 임시 데이터. 제작상품(OEM) API 연동 때 고객사 목록을 교체한다

/** SUPER 최고관리자 / MANAGER 매니저 / FINANCE 재무 담당 / VIEWER 보기 전용 */
export type AdminRole = 'SUPER' | 'MANAGER' | 'FINANCE' | 'VIEWER'

export type Customer = {
  id: string
  name: string
  owner: string
  loginId: string
  manager: string
  balance: number
  feeRate: number
  activeOrders: number
  totalAmount: number
  joinedAt: string
  /** 탈퇴 회원 */
  left?: boolean
}

export const customers: Customer[] = [
  { id: 'c1', name: '태람컴퍼니', owner: '이태람 대표', loginId: 'taeram01', manager: '정효은', balance: 30000, feeRate: 4.5, activeOrders: 5, totalAmount: 1_200_000, joinedAt: '2026.03.04' },
  { id: 'c2', name: '유유코퍼레이션', owner: '박유유 팀장', loginId: 'yuyu_corp', manager: '이하늘', balance: 52000, feeRate: 5, activeOrders: 2, totalAmount: 1_800_000, joinedAt: '2025.11.20' },
  { id: 'c3', name: '라이프앤콜렉트', owner: '최라이 실장', loginId: 'lifencollect', manager: '박서준', balance: 18500, feeRate: 5, activeOrders: 2, totalAmount: 1_400_000, joinedAt: '2025.09.02' },
  { id: 'c4', name: '승준컴퍼니', owner: '김승준 대표', loginId: 'seungjun', manager: '정효은', balance: -86067.7, feeRate: 5, activeOrders: 1, totalAmount: 900_000, joinedAt: '2026.01.15' },
  { id: 'c5', name: '필인더블랭크', owner: '오필인 대표', loginId: 'feelblank', manager: '박서준', balance: 26359.8, feeRate: 5, activeOrders: 1, totalAmount: 600_000, joinedAt: '2026.05.08' },
  { id: 'c6', name: '모먼트스튜디오', owner: '윤모먼 대표', loginId: 'moment_st', manager: '이하늘', balance: 12000, feeRate: 5, activeOrders: 0, totalAmount: 210_000, joinedAt: '2026.02.11', left: true },
]
export const findCustomer = (id: string | undefined) => customers.find((c) => c.id === id)
