# 관리자 고객사 관리 API

인증: `Authorization: Bearer <accessToken>` 또는 기존 로그인 쿠키. 모든 응답은 `Cache-Control: private, no-store`. MAIN/SUB는 접근 불가.

| Method | 경로 | 권한 | 기능 |
|---|---|---|---|
| GET | `/api/admin/customers` | ADMIN, SUPER_ADMIN | 고객사 목록 |
| GET | `/api/admin/customers/managers` | ADMIN, SUPER_ADMIN | 활성 운영 담당자 후보 |
| GET | `/api/admin/customers/{accountId}` | ADMIN, SUPER_ADMIN | 고객사 상세 |
| PUT | `/api/admin/customers/{accountId}/manager` | ADMIN, SUPER_ADMIN | 담당자 배정/해제 |
| PATCH | `/api/admin/customers/{accountId}/status` | SUPER_ADMIN | 이용 정지/재개 |

## 조회
목록 query: `q`(회사명·코드·메인 이름·이메일, 최대 100자), `status=ALL|ACTIVE|SUSPENDED`, `managerUserId`(UUID), `page=1`, `pageSize=20`(최대 100). 담당자 후보는 q(이름/이메일), page, pageSize만 사용한다.

목록 응답은 `{items,total,page,pageSize}`. 고객사 항목은 `id,code,name,customerNo,active,status,joinedAt,memberLimit,owner,manager,balance,memberCount`이다. `owner`에는 userId/name/email/phone, `manager`에는 userId/name/email/title이 들어간다. 담당자가 없으면 manager는 null. balance는 소수 정밀도를 보존한 문자열이며 활성 멤버 수만 memberCount에 포함한다.

상세는 목록 항목에 `company,contact,addresses,members,recentTransactions,recentPurchaseOrders,purchaseSummary,recentManagementEvents`를 추가한다. 연락처가 없으면 null, 목록이 없으면 빈 배열이다. 최근 예치금 10건·사입 주문 10건·관리 이력 20건을 반환한다. company.businessNumberLast4는 끝 4자리만 반환한다. 비밀번호 해시, 사업자번호 해시, 초대코드, 토큰은 반환하지 않는다.

`purchaseSummary={orderCount,totalAmount}`는 사입 주문만 집계한다. 전체 제작 주문 통계/수수료율/진행 주문 수/탈퇴 여부는 현재 계약에 없다. 화면의 목업 필드와 임의로 대응시키지 않는다.

## 변경 예시
담당자 배정:
```json
{"managerUserId":"운영자 users.id UUID","reason":"담당 부서 변경"}
```
해제는 managerUserId를 null로 전달한다. 활성 ADMIN/SUPER_ADMIN만 배정 가능하며 직원 프로필이 없어도 내 정보에서 담당자가 표시된다.

이용 정지:
```json
{"active":false,"reason":"고객 요청으로 이용 정지"}
```
재개는 active=true. reason은 공백 제외 1~500자 필수. boolean 문자열은 허용하지 않는다. 성공 응답은 `{accountId,managerUserId,changed}` 또는 `{accountId,active,status,changed}`. 같은 값으로 반복 요청하면 changed=false이다.

정지/재개 시 MAIN과 SUB의 Redis 세션을 모두 종료한다. 정지 중 새 로그인/토큰 갱신을 차단한다. 재개 후 과거 토큰이 살아나지 않는다. Redis 실패 시 DB 상태 변경은 롤백되지만 일부 세션은 이미 로그아웃될 수 있어 재시도해야 한다. 요청 시작 전에 인증을 마친 실행 중 작업까지 취소하는 기능은 아니다.

운영자 소유 계정은 목록/상세에서 제외하며 운영자가 소속된 계정은 이용 정지를 차단한다. 고객사 생성/탈퇴/데이터 삭제 API는 제공하지 않는다.

## 오류와 저장
기존 `{error:{code,message}}` 형태. 400 입력/담당자 오류, 401 미인증·세션 만료, 403 권한 부족·운영 계정 변경, 404 고객사 없음, 409 운영자가 소속된 고객사 상태 변경, 503 Redis 세션 종료 실패.

기존 accounts.active, account_manager_assignments를 사용한다. 신규 account_management_events는 accountId/actorUserId/action/reason/before/after/createdAt을 저장한다. 0012 마이그레이션 적용 후 배포한다. [OpenAPI](admin-customers-openapi.json) 참고.
