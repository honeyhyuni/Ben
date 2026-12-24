# 주문 API
Bearer JWT. 고객 MAIN/SUB는 본인 회사만, 관리자 ADMIN/SUPER_ADMIN은 전체 조회.
- GET /api/orders, /api/admin/orders 목록 (page, pageSize, q, kind, stage, status, managerId, accountId). GET 같은 경로/{id} 상세 및 이력.
- POST /api/orders 생산·물류 접수. 사입은 기존 POST /api/purchase/orders 결제 시 자동 접수.
- POST /api/admin/orders/{id}/actions 담당자 배정, 보완 요청, 반려, 승인, 견적 입력 및 단계 진행.
- POST /api/orders/{id}/reply 고객 보완 답변. 변경 요청에는 최신 version 필수. 충돌 시 409 후 상세 재조회.

## 접수 예시
POST /api/orders JSON. 새 주문마다 requestKey UUID를 생성한다. 같은 회사·종류·키로 같은 사용자가 동일 본문을 재시도하면 기존 주문을 반환한다. 성공은 200이다.

```json
{"kind":"production","requestKey":"749d4767-9259-4b9b-bdc2-f1a6598f3a08","productName":"코트","category":"outer","dueDate":"2027-02-01","process":"sample","quantities":[{"color":"검정","size":"M","qty":20}],"shipping":"sea","destination":"서울 물류센터"}
```
```json
{"kind":"logistics","requestKey":"46d3f853-364d-45b5-a8d3-59836e225a42","productName":"셔츠","supplier":"온라인 도매몰","trackingNumber":"CN123","boxes":3,"shipping":"air","destination":"서울 물류센터"}
```

물류 발송처는 supplier 또는 기존 factory 문자열로 전달한다. shipping은 sea, air, express, recommend. files는 JSON에서 제외하고 접수 후 POST /api/orders/{id}/files에 multipart file 한 개씩 보낸다. pending, needs_info 상태에서 PDF/JPEG/PNG/WebP 각 10MiB, 주문당 10개까지 지원한다. GET /api/orders/{id}/files/{fileId} 또는 /api/admin/orders/{id}/files/{fileId}로 조회한다.

## 단계와 상태
|종류|순서|접수 후 처리|
|---|---|---|
|production|sample → mass → inbound → inspection → outbound → customs → delivery|샘플 검토 후 승인하면 mass. 이때 quoteStatus=pending, 견적 입력 후 quoted|
|logistics|inbound → check → outbound → customs → delivery|고객 직접 발주 후 공급자가 창고로 발송. 승인 시 inbound 유지, 실물 입고 후 advance|
|purchase|order → inbound → inspection → outbound → customs → delivery|기존 장바구니 주문 결제 시 active. 중복 결제·별도 승인 없음|

목록은 items, total, page, pageSize. 상세에는 history, files, purchase(사입 원본 또는 null)가 추가된다. step은 0부터 시작하고 progress는 완료한 단계 수 기준 %다. 신규 검토는 pending 및 needs_info, 진행 보드는 active, 종료는 completed 또는 rejected로 필터링한다. 고객은 본인 회사만 조회한다.

관리자 POST /api/admin/orders/{id}/actions 예시. 각 요청은 직전 응답의 version을 사용한다.
- 보완 요청 `{"version":0,"action":"request_info","message":"색상 확인 요청"}` → needs_info. 고객 POST /api/orders/{id}/reply `{"version":1,"message":"검정"}` → pending.
- reject와 restore는 사유와 최신 버전이 필요하다. 아래 반려·원복 예시 참고.
- 승인 `{"version":2,"action":"approve","managerId":"운영자 UUID"}` → active. assistantId와 생산 factoryId는 선택이다. assign은 담당자만 재배정한다.
- 양산 견적 `{"version":3,"action":"quote","quoteCny":"1500.00"}`. 금액은 수기 입력하며 자동 차감하지 않는다.
- `{"version":4,"action":"advance"}`로 다음 단계 이동. 배송 단계에서 complete로 종료한다. 단계 건너뛰기와 취소·환불은 지원하지 않는다. 생산 advance는 샘플·양산에서 출고 예정일이 필요하며 양산에서는 견적도 필요하다. 누락 시 409 SHIP_DATE_REQUIRED 또는 QUOTE_REQUIRED. 최초 approve는 기존처럼 양산에 진입한다.

## 이전 단계로 이동 및 목록 확장
- 기존 POST /api/admin/orders/{id}/actions 요청에 `{"action":"revert","version":4,"message":"단계 선택 정정"}` 사용. message는 선택이다. 관리자만 active에서 한 단계씩 이동한다. 첫 단계·진행 외 상태·버전 충돌은 409. 양산 → 샘플도 active를 유지해 advance로 다시 진행한다. 이전 단계에서 QC를 다시 요청할 수 있도록 대기 플래그는 해제한다. 견적·담당자·제작상품·결제·출고 예정일은 유지한다. 이력과 알림에 기록된다.
- 신규 orderCode는 BEN-한국연도-최소 네 자리 일련번호(예: BEN-2026-0001)다. 종류·연도 공통 증가값이며 결번 가능. 기존 번호와 URL의 UUID는 바뀌지 않는다.
- 고객 및 관리자 주문 목록·상세에 managerName, assistantName, factoryId, factoryName, purchaseItemCount, productNumbers 추가. 미배정은 null. 품목 수는 옵션을 합친 고유 상품 ID 수이며 품번 배열은 중복 제거한다. 비사입은 0과 빈 배열이다.
- 고객은 자사에 활성 연결된 활성 공장만 ID와 이름을 받는다. 연결되지 않았거나 비활성인 경우 두 값 모두 null이다. 담당자 이메일·연락처·내부 ID는 고객에게 제공하지 않는다.

## 단계별 반려와 원복
URL은 기존 `POST /api/admin/orders/{id}/actions`를 사용한다. ADMIN/SUPER_ADMIN 전용이며 단계명은 서버에서 확인한다. 생산 7단계, 사입 6단계, 물류 5단계에 동일한 액션을 사용한다.

|액션|허용 상태|결과|
|---|---|---|
|reject|pending, needs_info, active|단계 유지, rejected로 정지|
|restore|rejected|반려 직전 상태와 동일한 단계로 복귀|

예를 들어 양산 중인 주문의 version이 3이면 다음 두 요청을 순서대로 보낸다. 실제 요청에는 직전 응답의 version을 사용한다.

```json
{"action":"reject","version":3,"message":"양산 진행 중단 요청"}
```
```json
{"action":"restore","version":4,"message":"고객과 양산 재개 합의"}
```

- mass/active → mass/rejected → mass/active. 샘플에서 반려하면 직전의 pending, needs_info 또는 active 상태로 원복한다. 배송 진행 중에는 반려가 가능하나 completed는 잠긴다.
- 공백 제외 1~500자 사유를 고객 이력과 알림에서도 볼 수 있다. 원복은 임의 단계 이동이 아니다. 반려 중에는 restore만 허용한다.
- 담당자, 견적, 출고 예정일, QC 확인 요청, OEM 연결, 주문 품목과 결제는 유지한다. 반려·원복만으로 환불이나 재차감은 발생하지 않는다.
- 사유 누락은 400, 잘못된 상태·버전 또는 직전 이력 누락은 409. 충돌 시 상세를 다시 조회한다.
- API URL, 접수 본문 및 details 응답 구조는 유지한다. 주문 공통 정보는 work_orders에, 생산·사입·물류 상세는 production_orders, purchase_orders, logistics_orders에 저장한다.

## 제작상품
- 관리자 GET/POST /api/admin/oem/products, GET/PATCH /api/admin/oem/products/{id}. 필수 accountId, name, category. factoryId, unitPrice(CNY 문자열), moq, moqUnit(pcs/ea), avgLeadDays(수기), quality(A/B/C), qualityMemo, visible 지원. 등록 후 화주 변경 불가.
- 첫 양산 승인 시 연결된 상품이 없으면 비공개로 자동 생성한다. POST /api/admin/oem/products/{id}/photos는 multipart file 이미지 1장, 최대 10장. GET/DELETE 같은 경로/{fileId}.
- 고객 GET /api/oem/products, /api/oem/products/{id}, /api/oem/products/{id}/photos/{fileId}. 자사 공개 상품만 허용. 내부 품질·메모 제외. factoryId·factoryName은 주문과 동일한 공개 범위 적용. history는 연결 주문, runs와 lastMadeAt은 배송 완료 기준 집계다.
- 생산 재주문은 process=reorder 및 oemProductId를 전달해 기존 상품 이력을 이어간다. 상품 ID가 없으면 신규 상품으로 처리한다.
- 전체 계약은 orders-openapi.json, 비로그인 차단 점검은 orders-auth.postman_collection.json 참고.

## 홈 연동용 관리자 액션
기존 POST /api/admin/orders/{id}/actions에서 아래 본문을 사용한다. 성공 시 version이 1 증가한다.
- `{"action":"schedule","version":2,"shipDate":"2027-01-10"}`로 진행 중인 주문에 출고 예정일을 지정한다. 한국 날짜 기준 과거는 400 PAST_SHIP_DATE. null로 해제하며 통관·배송 이후는 변경할 수 없다.
- `{"action":"request_qc","version":3,"message":"검품 결과 확인 부탁드립니다."}`는 inspection/check에서만 가능하다. 중복 요청은 409다. 고객은 기존 reply API로 답변한다. qcRequested는 답변 또는 다음 단계로 이동할 때 false로 바뀐다.
- 대시보드·검색·알림 응답은 operations-api.md 및 operations-openapi.json 참조.

## 고객·관리자 목록 페이지

- GET /api/admin/orders?status=active,needs_info&filter=delayed&page=1&pageSize=20. 고객은 /api/orders 사용. status 반복도 가능하다. factoryId는 UUID.
- total은 선택한 조건의 전체 건수다. counts는 filter만 제외하고 같은 검색·권한·상태 조건에서 계산한다. 한 주문이 여러 조건에 해당할 수 있다.
- all 전체, delayed 한국 날짜 기준 납기 경과 진행 건, ship_today 오늘 출고 예정 진행 건(통관·배송 제외), needs_check 보완 요청 또는 QC 확인 요청(고객은 지연 포함), waiting 미견적 양산 또는 물류 입고 대기, quote_pending 미견적 양산, inbound_pending 입고 단계.
- normal은 확인 요청·지연·미견적·배송 단계를 제외한 진행 건이다. in_progress는 여기서 입고도 제외한다. shipping은 출고·통관·배송 진행 건이며 관리자 목록에서는 확인 요청·지연을 제외한다.
- GET /api/oem/products 및 /api/admin/oem/products에서 factoryId, origin=manual|first, q(상품명·조회 가능한 공장명·오더번호), sort=created|recent|runs|priceLow|priceHigh 지원. recent는 완료 주문 최종 수정일(없으면 상품 생성일), runs는 완료 횟수 내림차순.

## 승인 전후 요청 내용 수정

| 경로 | 권한 및 상태 |
|---|---|
| PATCH /api/orders/{id} | 자사 MAIN·SUB, pending 또는 needs_info |
| PATCH /api/admin/orders/{id} | ADMIN·SUPER_ADMIN, active. 출고·통관·배송 진행 중 포함 |
| DELETE /api/orders/{id}/files/{fileId}?version=3 | 자사 MAIN·SUB, pending 또는 needs_info |

관리자 화면을 열거나 담당자를 지정해도 수정 권한은 바뀌지 않는다. approve 성공이 기준이다. 보완 중에는 고객이 수정 후 최신 version으로 별도 reply를 보낸다. 완료·반려 및 결제된 사입은 제외한다.

두 PATCH 모두 GET 상세의 version과 변경할 항목만 전달한다.

```json
{"version":8,"productName":"진기 점퍼","details":{"category":"의류·상의","process":"reorder","dueDate":"2027-01-31","shipping":"sea","destination":"부산","supplier":"도매몰","internalCode":"SAM-572","memo":null,"quantities":[{"color":"블루","size":"XL","qty":50}]}}
```

위 예시는 물류다. 생산은 supplier를 보내지 않는다. 기존 접수와 동일한 유형별 검증을 사용하고 선택 항목은 null로 제거한다. quantities는 배열 전체를 교체한다. 주문번호·유형·제작상품 연결·담당자·견적·단계는 변경할 수 없다. 첨부 삭제와 수정 성공 시 200으로 `{"id":"주문 UUID","version":9}`를 반환한다. 다음 작업 전에 상세를 갱신한다. 409 STALE_ORDER는 새로 조회 후 확인, ORDER_LOCKED는 현재 수정 불가. 타사 주문은 404. 이력은 customer_edit, admin_edit, delete_attachment로 기록한다.

## 고객사 정렬과 제작상품 카테고리 집계

- GET /api/admin/orders?sort=customer&page=1&pageSize=20 및 GET /api/admin/oem/products?sort=customer 지원. 고객사명 오름차순, 동일 이름은 계정 ID, 같은 고객사에서는 생성일과 ID 내림차순으로 정렬한다. 건수 기준 페이지를 유지하므로 한 고객사가 두 페이지에 걸칠 수 있다. 오더별 보기와 최신 한 건 조회는 기존 생략 또는 sort=created를 사용한다.
- GET /api/oem/products 및 관리자 목록의 categoryCounts는 category만 제외한 동일 조건(고객사·공개·검색어·공장·등록 경로)의 카테고리별 개수다. total은 선택한 카테고리를 포함한다. 예를 들어 category=상의일 때 total=2, categoryCounts={"상의":2,"하의":5}. 결과에 없는 키는 0으로 표시한다.
- 제작상품 images[].thumbnailUrl 또는 기존 사진 URL에 ?size=thumb 사용. 최대 360px WebP이며 원본 URL은 유지한다. 권한을 재검사한 뒤 ETag 일치 시 304, 변환할 수 없으면 422를 반환한다.

## 고객 자체 양식 접수 (#36)
고객 홈에서 파일과 메모를 전달하면 신규오더확인에서 운영자가 확인하고 수기로 오더를 만든다. 접수 자체는 주문·예치금 거래를 생성하지 않는다. 접수와 주문 집계는 분리된다.
- MAIN/SUB POST /api/order-submissions (multipart/form-data). files를 1~10회 반복, 합계 10 MiB 이하. xlsx, xls, csv, pdf, jpg/jpeg, png, webp. memo는 선택, 2,000자 이하. 201을 받은 뒤 접수 성공을 표시한다. 형식 오류는 400, 요청 크기 초과는 413도 가능하다.
- 고객 GET /api/order-submissions는 같은 회사 접수만 조회. ADMIN/SUPER_ADMIN GET /api/admin/order-submissions는 모든 회사 조회. page, pageSize, q(메모·고객사명), status=PENDING 또는 COMPLETED, 관리자용 accountId. 목록은 items, total, page, pageSize를 반환한다.
- 접수 응답 필드 id, accountId, createdBy, createdAt, memo, status, handledBy, handledAt, files[]. 각 파일은 id, submissionId, name, contentType, sizeBytes. 목록에 customerName, createdByName 추가.
- 고객 GET /api/order-submissions/{id}/files/{fileId}, 운영자 GET /api/admin/order-submissions/{id}/files/{fileId}로 다운로드한다. 타사 또는 다른 접수의 파일은 404.
- 운영자 POST /api/admin/order-submissions/{id}/complete로 처리 완료한다. 재호출해도 최초 처리자와 시각이 유지된다.
- 주문 목록과 상세의 productNameCode가 PURCHASE_ORDER이면 번역된 사입 주문 기본 제목을 표시한다. null이면 productName을 유지한다.

## 관리자 자료와 진행 관리 (#39)
- POST /api/admin/orders/{id}/files (active, multipart) file 1개(PDF/PNG/JPEG/WebP, 10MiB), category SAMPLE / QC(사입 검품 포함) / CUSTOMS_INVOICE / CLOSING. 교체 시 같은 종류 최신 파일의 replacesId 지정. 종류별 최신 100개. 신규와 교체본은 비공개, 이전 버전은 관리자 다운로드만 가능. 201 응답 id, name, type, category, revision, visible.
- PATCH 같은 경로 {"category":"QC","visible":true}로 현재 버전을 종류별 일괄 공개. false로 숨김. 공개 뒤 추가한 자료는 다시 공개해야 함. 목록 publicFileKinds, 상세 files[].uploadedBy(CUSTOMER/ADMIN), category(고객은 REQUEST), revision/current/visible. 고객 첨부는 visible과 관계없이 소속 고객과 운영자가 조회. 기존 다운로드 경로 유지.
- 관리자 상세 management.revision(초기 0)을 PATCH /api/admin/orders/{id}/management 의 expectedRevision에 사용. 동시 수정 409면 재조회. 아래 필드는 필요한 것만 전송하고 배열과 amounts는 전체 교체. 성공 시 새 revision 반환. 사입 납기는 주문의 dueDate로 조회.
```json
{"expectedRevision":0,"memo":"내부 메모","checklist":[{"label":"포장 확인","checked":true}],"amounts":{"sampleFee":"10","deposit":"30","balance":"60"},"issue":{"action":"open","text":"포장 확인 필요"},"dueDate":"2027-02-01"}
```
- 해결은 issue에 {"action":"resolve","id":"이슈 UUID","resolution":"완료 사유"} 사용. dueDate는 사입만 가능하며 null로 해제. 금액은 CNY 기록 전용이며 결제·예치금·진행 단계에 영향 없음. 고객 응답에 management 미포함. 고객 홈 productNameCode 추가.

### 관리자 자료 삭제 (#41)
DELETE /api/admin/orders/{id}/files/{fileId} — 본문 없음. ADMIN/SUPER_ADMIN이 해당 오더의 uploadedBy=ADMIN, current=true 파일만 삭제. 공개 중인 자료도 삭제 가능. 공개 해제와 동일하게 주문 상태 제한 없음. 고객 원본·다른 주문 파일·과거 버전·재삭제는 404. 이전 버전은 자동 복구하지 않음.
200 응답 예시 `{"id":"파일 UUID","category":"QC","deleted":true}`. 성공 후 상세와 목록 재조회. 마지막 공개 파일 삭제 시 publicFileKinds에서 해당 종류 제외. 활동 기록에 삭제자, 주문, 파일 ID, 종류, 버전, 공개 여부 저장.
