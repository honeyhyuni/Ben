# BEN Backend Agent Notes

## 운영 API 확장 및 정책 정정 (2026-12-06)
- 이 항목과 docs/current-context.md가 최신 기준이다. 이전 즉시 반영 정책은 폐기.
- 예치금: 모든 수기 등록·취소는 PENDING, SUPER_ADMIN 승인 시에만 원장 반영. 본인 등록도 대기 후 본인 승인 가능. 반려 사유 필수, 음수 잔액 허용. 고객은 승인 내역만 조회.
- deposit_requests와 deposit_transactions 분리. 요청키 멱등성, 원자적 배치 승인/반려, 중복 취소 방지, 동시 승인 한 번 반영. 기존 고객사 상세 POST도202 승인 요청으로 변경.
- operator_notifications: 최고관리자 승인 요청 및 등록자 결과 알림, 본인 읽음. 웹 푸시는 미구현/추후.
- 공장 운영 프로필·연결·메모·이슈·공개 범위 첨부, 공지 초안/기간/대상/읽음/첨부, 운영자 생성/권한/정지, 활동 이력 추가. 운영자 생성은 메일 초대가 아닌 직접 발급.
- 재무 CNY 수기 CAPITAL/SALES, SUPER_ADMIN 전용. revision 기반 편집 충돌 방지, 확정 후 잠금/사유 재개방, 합계·차액, CSV.
- 범위 내 실제 통계 대시보드/검색/알림, my-info memberLimit 추가. 제외 영역을 더미 값으로 반환하지 않는다.
- ACCOUNT_RECOVERY/PASSWORD_RESET SMS 목적, 일회용 증명·원자적 verify 및 복구 API. 재설정 시 사용자 전체 세션 폐기, 로그인에서 비밀번호 해시 재확인.
- src/lib/operations에 영역별 분리. 프론트 변경 없음. 제조·사입 신규 업무, ComingSoon 운송정산/사이트관리/공급사DB는 제외.
- migration0013(운영9테이블 및 factory_files.visibility),0014(승인/알림2테이블) 로컬 적용. 기존 원장 보존, 소급 승인 없음.
- 파일은 보호된 invoices 객체 저장 범위 재사용, 논리 소유권은 각 첨부 테이블. 고객 내부 파일 차단, 기존 목업 파일은 실제 객체 없으면409.
- 명세 operations-api.md/operations-openapi.json, 기존 deposit-api.md/deposit-openapi.json/openapi.yaml 갱신. 생성기 scripts/generate-operations-spec.mjs.
- 검증 완료: 16파일 59테스트 통과, 타입/린트/운영 빌드 통과, Postman13요청·26assertions 통과. 운영 빌드 로컬3002에서 신규 운영/고객사 검증. 외부 SMS/운영데이터 사용 없음. 상세 docs/operations-validation.md 참조.
- 현재 브랜치 feat/be-operations-api. 운영 배포하지 않음. 원격 반영 여부는 Git 이력 참조. 다음 배포에0013/0014 migration 필요.


## 현재 기준과 이번 변경 (2026-12-02)
- 운영 배포 검증: 관리자/MAIN 로그인, 목록·상세·담당자 후보 200, 고객 접근403·미인증401, 담당자/상태 동일 값 변경 changed=false, my-info200, 폐기 가입410. 검증 세션 로그아웃 완료. 실제 고객 상태 변경 없음. DB 백업 /opt/ben/backups/before-customers-20261202.dump (DB 서버), 이전 compose /opt/ben/compose.before-customers.yml (앱 서버). Docker 빌드·타입·린트 통과.
- 최신 정책·남은 과제는 [docs/current-context.md](docs/current-context.md)를 먼저 확인한다. 아래 날짜별 내용은 당시 변경 이력이다.
- 관리자 고객사 관리 API 5개 추가: 목록/상세/담당자 후보/담당자 배정·해제/이용 정지·재개. ADMIN은 조회·담당자 배정, SUPER_ADMIN은 상태 변경까지 가능.
- 구현은 src/lib/admin-customers/{auth,schemas,repository,service}.ts로 분리. docs/admin-customers-api.md 및 OpenAPI에 계약 기록.
- 0012: account_management_events 변경 이력 테이블 추가. 담당자 배정은 기존 account_manager_assignments, 이용 상태는 accounts.active 사용. 정지/재개 모두 멤버 세션 폐기, 로그인 시 계정 잠금으로 정지와 신규 세션 발급 경쟁 방지, refresh에서도 실시간 상태 확인.
- 구 관리자 키 기반 SSO 가입 API는 410으로 종료. ben-admin.ts/BEN_ADMIN_API_KEY/가입 생성 로직 삭제. membership_requests.business_number_hash는 과거 데이터 보존용으로만 남김.
- my-info 담당자 조회는 프로필이 없어도 담당자를 반환하도록 LEFT JOIN 적용.
- 프론트 업무 코드 수정 없음. 2026-12-02 운영 DB 0012 적용 및 ben-backend:customers-v1 배포 완료. ben-migration:customers-v1 사용. 기존 프론트 컨테이너 유지.
- 검증: 로컬 0012 적용, 실제 HTTP로 고객 권한 차단/담당자 배정·해제/my-info 반영/필터·페이지/이용 정지·재개/로그인·refresh 차단/변경 이력 확인. BEN_ADMIN_CUSTOMERS_HTTP_TEST=1 및 BEN_PURCHASE_DB_TEST=1 실행 결과 48 passed, 3 skipped(별도 invitation/deposit DB 및 purchase HTTP 옵션 미실행). 타입·린트 통과. 테스트 fixture는 실행 후 정리한다.


## CloudFront 연동 완료 (2026-12-02)
- storage/cloudfront.ts: 권한 확인 후 60초 서명 URL 발급. 사진 API는 302/no-store, PDF는 CloudFront에서 받아 기존 attachment 파일명을 유지. local/기존 DB 파일은 기존 전달 유지.
- CLOUDFRONT_ENABLED=true + URL/PUBLIC_KEY_ID/PRIVATE_KEY_FILE 필요. compose.app.yml에서 서버 전용 키를 읽기 전용 마운트. 키 본문은 저장소/이미지에 포함하지 않는다.
- 서버 /opt/ben/secrets/cloudfront-private.pem 생성 완료. 공개 키 /opt/ben/cloudfront-public.pem. 개인키는 UID1000,0400.
- 사용자가 설정 권한을 추가한 후 배포 EERHGCMCVF299에 ben/purchase/*, ben/invoices/* 전용 동작과 신뢰 키 그룹을 연결했다. 기본 동작은 보존. 공개 키 K3E0D4T01PVVDT, 키 그룹 2a3c67d0-c266-4674-9b45-980df5b66e8d. 배포 Deployed 확인.
- 운영 이미지 cf-v1 활성화. 사진302/no-store → CloudFront200, 비서명403, 잘못된서명403, PDF200 및 타 고객사404 검증 완료. 로컬 저장소/서명 테스트 7개, 타입·린트·빌드 통과. 임시 DB/Redis/S3 테스트 데이터 정리 완료. 서명 URL은 60초 동안 공유 사용이 가능한 bearer URL이며 권한 변경 시 이미 발급된 URL은 즉시 무효화되지 않는다.

## 2026-12-02 연월별 파일 경로
- 신규 사진/PDF는 ben/{purchase|invoices}/YYYY/MM/UUID. 연월은 Asia/Seoul 기준으로 생성하며 로컬/S3 공통 적용.
- 기존 날짜 없는 object_key 및 DB base64 조회 호환 유지. 기존 객체 이동이나 DB 마이그레이션 없음.
- 연도 경계(UTC 12/31 15시 → 한국 1/1) 및 이전 경로 조회·삭제 회귀 검증 추가. 백엔드 이미지 s3-v2, 마이그레이션 이미지는 s3-v1 유지.

## 2026-12-02 운영 테스트 계정
- 사용자 요청으로 admin@ben-logistics.com(SUPER_ADMIN, ben-internal), owner@demo-ben.com(MAIN, demo) 운영 DB 생성. 비밀번호는 사용자 지정값을 Argon2 해시로 저장하며 이 문서에는 기록하지 않는다.
- 실제 /api/auth/main/login과 /api/auth/me 모두 200, SUPER_ADMIN/MAIN 역할 확인 후 검증 세션 로그아웃 완료. 전화번호는 제공되지 않아 SMS 인증 이력을 임의로 만들지 않았다.
- seed-option3.mjs는 production에서 SEED_ALLOW_PRODUCTION=true 명시 필요. 비밀번호는 환경변수로만 입력하고 기존 타인 소유 account code를 덮어쓰지 않는다.

## 2026-12-02 S3 최초 적용 이력 (이후 CloudFront 적용)
- 신규 사입 사진과 예치금 PDF 인보이스는 운영 STORAGE_DRIVER=s3, 로컬 STORAGE_DRIVER=local로 저장. 공통 구현 src/lib/storage/objects.ts, 인보이스 DB 처리 lib/deposits/invoice-files.ts. 프론트 업무 코드 변경 없음.
- AWS SDK v3 + EC2 instanceRole 사용. 버킷 ben-483461801944-ap-northeast-2-an의 ben/purchase/<UUID>, ben/invoices/<UUID>. 별도 AWS 액세스 키 없음. IAM 및 Docker IMDSv2 실제 접근 확인.
- 0011_thankful_ogun: 두 테이블 content_base64 nullable + object_key 추가. 새 파일 본문은 DB에 넣지 않는다. object_key에 local:/s3: 구분, 기존 DB 본문 읽기 호환 유지. 기존 데이터 일괄 이관은 하지 않았다.
- API URL/JSON 형태/권한 유지. 사진 10장, 5MiB; PDF 2MiB. 비인증 차단, 인보이스 고객사 격리. 파일은 권한 검사 후 서버가 전달하며 공개 CDN URL로 바꾸지 않는다.
- 최초 S3 적용 때 CloudFront는 미사용이었으며, 이후 위 CloudFront 연동 작업으로 전환했다. 공장 파일은 목록 조회만 존재, 신규 업로드 API 추가 안 함.
- 업로드 실패/DB 실패 시 외부 파일 삭제 시도. DB 커밋 후 외부 파일 삭제 실패 시 STORAGE_CLEANUP_REQUIRED 로그를 남긴다. 자동 재처리 큐는 없으므로 로그의 참조 키를 확인해 재삭제 필요. 프로세스 강제 종료 시 고아 객체 정리도 후속 운영 작업.
- 운영 이미지 ben-backend:s3-v1, ben-migration:s3-v1. 기존 프론트 유지. DB 서버 /opt/ben/backups/before-storage-20261202.dump 백업 후 마이그레이션 적용. 새 파일 발생 뒤 이전 backend 이미지로 단순 롤백 금지.
- 검증: 타입/린트/Linux 빌드 통과, 로컬 테스트 39 passed/3 skipped. scripts/smoke-storage.mjs(BEN_STORAGE_SMOKE=1 명시)로 운영 API 사진 업로드·조회·삭제, PDF 업로드·조회, 비인증 401/고객 업로드403/타사 PDF404, S3 object_key 저장 및 본문 DB 미저장 확인. 임시 DB/Redis/S3 데이터 정리 완료.
- 문서: docs/storage.md, purchase-api.md, deposit-api.md, deploy/README.md. 운영 최초 계정/HTTPS/정기 백업은 이전과 같이 별도 필요.

## 2026-12-02 EC2 Docker 배포
- 앱 서버 13.209.173.56(사설 172.31.39.161): Next standalone 백엔드, Vite 정적 프론트 Nginx 컨테이너. 호스트 Nginx가 /api/를 127.0.0.1:3000, 나머지를 127.0.0.1:8080으로 전달한다. 프론트 업무 코드 변경 없음.
- DB 서버 15.165.205.27(사설 172.31.38.25): PostgreSQL 16, Redis 7(AOF), 영구 Docker 볼륨 및 별도 운영 비밀번호. 사설 IP로만 포트 바인딩. 보안 그룹도 앱 SG만 허용해야 한다.
- 저장소 deploy/compose.app.yml, compose.db.yml, nginx-app.conf, README.md에 재배포 절차. 양쪽 서버 /opt/ben 배치. 로컬 Linux Docker 빌드 후 전송하여 운영 서버 빌드 메모리 부담 제거.
- 새 운영 DB 마이그레이션 적용. 로컬 테스트 사용자/seed 이관하지 않음. OAuth/SMS 환경값만 복사, JWT/DB/Redis 비밀은 운영용 새 난수. 실제 env 파일과 이미지 tar는 Git 제외.
- 검증: 양쪽 이미지 빌드 통과, 사설 DB/Redis 포트 통신, DB 마이그레이션, 공인 IP 화면 200, /login 200, /api/auth/me 미인증 401, 미존재 사용자 로그인 401. SMS 발송/SSO 실제 로그인은 미검증.
- 현재 운영 접속은 HTTP IP, AUTH_COOKIE_SECURE=false. 실제 고객 사용 전 HTTPS/Secure 쿠키 및 공급자 callback URL 등록 필요.
- S3 버킷 ben-483461801944-ap-northeast-2-an, CF d3gfn2gr5w7h89.cloudfront.net 값을 배포 env에 준비했지만 파일 저장 API 전환은 아직 안 됨. EC2 IAM 역할 미연결(메타데이터 404), CloudFront 배포 ID/OAC 확인 필요. 사진/인보이스는 기존 DB 저장 유지.
- 최초 배포 당시 초기 관리자와 정기 백업은 미구성이었다. 이후 테스트 운영자를 생성했고 정기 백업은 여전히 후속 과제다. deploy/README.md의 후속 조건을 확인한다.

## 2026-11-25 사입 상품·장바구니·주문
- 운영자(SUPER_ADMIN/ADMIN)만 사입 상품 등록·수정·판매 중지·Excel 일괄 등록 가능. 고객 MAIN/SUB는 공용 카탈로그 조회와 본인 장바구니/주문 가능.
- 테이블 7개 추가: purchase_products, purchase_product_variants, purchase_product_images, purchase_carts, purchase_cart_items, purchase_orders, purchase_order_items. 스키마는 src/db/purchase-schema.ts, schema.ts에서 export. 마이그레이션 0010.
- 기능은 src/lib/purchase의 auth/schemas/products/images/import/cart/orders/money/http로 분리한다. API 경로는 /api/purchase 및 /api/admin/purchase.
- 사진은 최대 10장, JPEG/PNG/WebP 파일당 5MiB. 순서 첫 장 대표. 최초 구현은 DB 본문 저장이었으며 현재 신규 파일은 local/S3 객체 저장으로 전환했다. 목록에는 이미지 바이너리를 포함하지 않는다.
- 자유 입력 컬러/사이즈 각 최대 50개, 조합 최대 500개. 옵션 교체 시 동일 이름 조합 ID 유지, 제외 조합 비활성화. 기존 주문은 상품/옵션/가격 스냅샷 보존.
- 장바구니는 고객사+사용자별, 최대 500행. PUT은 수량 절대값 설정. 주문은 고객사 공유 조회, 주문자 기록. 타 고객사 주문과 타인의 장바구니 접근 금지.
- 주문 시 account 행 잠금(기존 예치금 수기 등록과 동일), 상품 잠금 후 최신 옵션/가격/MOQ/잔액 검사. 주문 생성·예치금 차감·선택 장바구니 행 삭제를 단일 트랜잭션으로 처리. 금액은 bigint 소수단위 계산 및 문자열 응답.
- requestKey UUID + 정규화 요청 해시로 중복 차감 방지. expectedTotal 불일치 409. MOQ는 선택한 상품별 옵션 수량 합계.
- SUB는 예치금 직접 쓰기 API 접근 불가하나 주문에 따른 회사 예치금 차감 가능(이번 정책). 운영자가 고객 대신 주문하는 API는 제공하지 않는다.
- 배송은 SEA/AIR 저장, 상품대금만 차감. 배송비 정책 미정이므로 shippingFeeStatus=NOT_CALCULATED. 주문 이후 진행상태 변경·취소/환불 API는 별도 정책 확정 후 구현 대상.
- Excel은 2MiB 이하 .xlsx 첫 시트, 최대 100상품. 헤더/옵션 구분자/JSON 일괄 등록 계약은 docs/purchase-api.md. 전체 검증·일괄 트랜잭션.
- 명세: docs/purchase-openapi.json을 docs/openapi.yaml에서 참조. 프론트 수정 없이 연동 계약만 제공.
- 검증: BEN_PURCHASE_DB_TEST=1로 실제 DB 회귀, BEN_PURCHASE_HTTP_TEST=1 추가 시 localhost:3000 HTTP+Redis JWT 권한/주문 테스트. 테스트용 데이터/세션은 정리한다.



## 2026-11-23 초대코드 및 권한 변경 (현재 정책)

- SUB 가입/SSO 소속 신청은 `invitationCode`로 고객사를 선택한다. 사업자번호나 `accountCode`로 신청하지 않는다. SMS 및 MAIN의 승인/거절 흐름은 유지한다.
- `accounts.invitation_code`는 UNIQUE인 12자리 영문 대문자/숫자 난수. 기존 고객사는 데이터 이관 시 생성, 신규 고객사는 MAIN의 첫 조회에서 생성한다.
- `GET /api/account/invitation-code` 조회, `POST /api/account/invitation-code` 재발급. 해당 고객사 MAIN OWNER만 가능하며 운영자와 SUB는 불가. 이전 코드는 즉시 무효, 접수된 요청과 소속은 유지한다.
- 공개 권한은 `SUPER_ADMIN`(최고관리자), `ADMIN`(운영자), `MAIN`, `SUB`. `/api/auth/me`의 `accountRole`을 프론트 권한 표시에 사용한다. `systemRole`도 반환한다.
- 내부 DB/JWT 호환성: users.system_role은 USER/BEN_ADMIN/SUPER_ADMIN, membership type은 MAIN/SUB, 기존 role은 OWNER/MEMBER. BEN_ADMIN은 공개 ADMIN에 대응하며 기존 membership ADMIN은 신규 부여 금지 및 MEMBER로 이관한다.
- `PATCH /api/admin/users/{userId}/role`은 SUPER_ADMIN만 가능. 마지막 활성 최고관리자는 해제할 수 없다. 인증 API는 DB의 현재 권한을 확인하여 오래된 JWT로 권한을 유지할 수 없다.
- 배포 순서: `npm run db:migrate` → `node scripts/migrate-invitation-roles.mjs`. 활성 최고관리자가 없을 때 기존 활성 BEN_ADMIN이 정확히 1명인 경우에만 자동 승격한다. 여러 명이면 명시적으로 초기 최고관리자를 정해야 한다.
- 로컬 기존 `admin@ben-logistics.com`을 SUPER_ADMIN으로 승격했다. seed 재실행은 SUPER_ADMIN을 유지한다.
- 프론트는 별도 개발자 담당이므로 수정하지 않는다. 이번에 작성했던 프론트 변경은 전부 되돌렸다. 프론트 개발자가 SUB 가입/SSO 소속신청 입력을 invitationCode로 변경하고 MAIN 전용 초대코드 조회/재발급 API 및 accountRole을 연동해야 한다. 기존 프론트의 mainAccountCode 요청은 새 백엔드 계약과 호환되지 않는다.
- 테스트: `BEN_INVITATION_DB_TEST=1`로 실제 DB에서 MAIN/SUB 권한, 코드 교체, 이전 코드 차단, 대기 신청 보존 검증. `BEN_DEPOSIT_DB_TEST=1`로 예치금 회귀 테스트 포함.

## 예치금 API

- `src/lib/deposits` 아래 인증, 스키마, 저장소, CSV를 분리한다. 명세는 `docs/deposit-api.md`.
- MAIN/SUB 고객은 조회와 다운로드만 가능하다. 운영자 수기 입력은 DB의 BEN_ADMIN 또는 SUPER_ADMIN 역할 검증을 거친다.
- 금액은 numeric(18,2), 응답은 문자열. 원본을 보존하고 취소 거래로 정정한다.
- 요청키 중복 방지 및 고객사별 잠금으로 중복 등록/취소를 방지한다.
- 일정은 자동 차감하지 않는다. 송금 방법은 remittance_accounts 사전 데이터.
- PDF는 최대 2MB로 DB 저장하며 private object storage로 이전 가능하다.

## 2026-11-18 휴대폰 기반 가입 정책

- BEN 관리자가 고객사 메인계정을 발급하던 정책을 폐기하고, 사용자가 SMS 인증 후 직접 MAIN/OWNER와 고객사를 생성한다.
- `users.phone`은 전역 UNIQUE이며 인증 완료 시각은 `phone_verified_at`에 기록한다.
- SMS 코드는 Redis에 3분, 인증 성공 후 발급되는 1회용 검증 토큰은 10분 저장한다. 재발송은 60초, 검증 실패는 최대 5회다.
- SSO 신규 사용자는 공급자가 휴대폰번호를 제공하면 그대로 온보딩하고, 번호가 없으면 `SSO_SIGNUP` SMS 인증을 추가로 진행한다.
- SUB 자체가입은 사업자번호가 아니라 `invitationCode`로 대상 고객사를 선택해 가입 요청한다. MAIN/OWNER 승인 후 멤버십과 로컬 로그인 자격이 생성된다.
- Solapi 비밀값은 `.env.local`에만 두며 실제 발송 전 승인된 `SOLAPI_SENDER_NUMBER`가 필요하다.

## 이전 회원 정책 (폐기된 이력 — 신규 구현에 사용 금지)

- BEN 관리자가 고객사와 고객사당 1개의 MAIN/OWNER 계정을 먼저 등록한다.
- 신규 SSO 사용자는 고객사를 직접 생성하지 않고 `users`와 `oauth_identities`만 가진 소속 없는 계정으로 시작한다.
- 신규 사용자는 사업자등록번호로 소속 요청을 제출하고 고객사 MAIN/OWNER가 승인한다.
- 승인 시 SUB 멤버십을 생성하며 다음 SSO 로그인부터 정상 JWT를 발급한다.
- 가입 API는 고객사 존재 여부와 타 고객사명을 노출하지 않는다.

## 로컬 개발 시드

- `npm run db:seed:option3`은 재실행 가능한 로컬 개발 시드다.
- `admin@ben-logistics.com`은 `system_role=BEN_ADMIN`, `ben-internal`의 MAIN/OWNER다.
- `owner@demo-ben.com`은 `demo` 고객사의 MAIN/OWNER다.
- 개발 비밀번호는 소스나 문서에 저장하지 않고 시드 실행 결과를 전달받아 사용한다.

## Postman

- Postman CLI가 전역 설치되어 있으며 `postman --version`으로 확인한다.
- API 계약은 `docs/openapi.yaml`이다. 예치금 경로는 `deposit-openapi.json`을 상대 참조하므로 문서 공유 시 두 파일을 함께 제공한다. 상세 설명은 `docs/deposit-api.md`를 참조한다.

## 사용자 도메인 결정사항

- `User`는 사람의 신원이다. 고객사 데이터 경계는 `Account`다.
- 메인/서브계정은 `AccountMember.type`의 `MAIN`/`SUB`로 구분한다.
- `OWNER`는 메인계정, `ADMIN`과 `MEMBER`는 권한이 다른 멤버 역할이다.
- 고객사마다 메인계정은 DB 제약으로 최대 1개다. 신규 SUB는 가입 요청 후 MAIN/OWNER 승인을 받는다. 기존 직접 생성·초대 API는 호환용으로 남아 있다.
- 고객사 코드는 메인계정이 가입할 때 `ben`, `kcvg`처럼 직접 정하며 전체 시스템에서 유일하고 소문자로 정규화한다.
- 메인계정 자체 로그인은 이메일과 비밀번호만 받고 고객사 코드를 요구하지 않는다.
- 서브계정 로그인 ID는 고객사 안에서만 유일하므로 자체 로그인은 `accountCode + loginId + password`를 받는다.
- 주문, 예치금, 공급사 등 모든 업무 데이터 접근에는 JWT의 `accountId`를 사용한다.

## 인증 결정사항

- 비밀번호는 Argon2id로 해시한다.
- Access JWT 기본 수명은 15분이다.
- Refresh JWT와 Redis 세션의 최대 수명은 7일이며 갱신으로 연장하지 않는다.
- Redis에는 Refresh Token 원문을 저장하지 않는다. SHA-256 해시만 저장한다.
- Access JWT만 검증하지 말고 Redis 세션 존재 여부도 확인한다.
- Refresh Token은 매번 회전한다. 동시 재사용이 감지되면 갱신을 거절한다.
- 브라우저 토큰은 HttpOnly, SameSite=Lax 쿠키로 전달한다.

## OAuth 결정사항

- 지원 제공자는 Google, Kakao, Naver다.
- OAuth `state`는 Redis에 10분 저장하고 콜백에서 한 번만 소비한다.
- OAuth 제공자의 고유 subject를 계정 연결 키로 사용한다.
- 메인 SSO 로그인은 고객사 코드를 받지 않는다. 한 사용자는 메인계정 하나만 가질 수 있다는 DB 제약으로 소속이 결정된다.
- 서브 SSO 로그인은 같은 사람이 여러 고객사에 속할 수 있으므로 `accountCode`를 반드시 받는다.
- 기존 SSO 초대 API는 이메일 일치 기반의 호환 경로이며 신규 가입 요청 화면에서는 사용하지 않는다.
- 자체 로그인 사용자가 SSO를 추가하면 해당 멤버십의 인증 방식은 `BOTH`가 된다.
- 이메일이 기존 사용자와 같다는 이유만으로 OAuth를 자동 연결하지 않는다. 계정 탈취를 막기 위해 로그인된 상태에서 명시적으로 연결하는 API가 필요하다.
- OAuth 콜백 URL에는 JWT를 붙이지 않는다. 쿠키를 설정한 뒤 `FRONTEND_URL/auth/callback`으로 이동한다.

## 개발 규칙

- 서버 비밀값은 `.env.local`에만 두고 `.env.example`에는 값 없이 이름만 유지한다.
- DB 변경 후 `npm run db:generate`로 SQL 마이그레이션을 커밋한다.
- Route Handler는 Zod로 입력을 검증하고 `jsonError` 형식을 유지한다.
- 인증이 필요한 API는 `requireAuth`를 사용한다.
- 고객사 데이터 쿼리에는 항상 `accountId` 조건을 넣는다.
- 작업 완료 전 `npm run lint`, `npm test`, `npm run build`를 실행한다.

## 현재 남은 작업

- 공장·예치금 프론트 목업을 실제 API에 연결한다. 금액 문자열, next=null, 송금 계좌 빈 배열을 처리한다.
- SMS에 번호/IP별 일일 발송 제한과 동시 검증의 원자성 보강이 필요하다. 현재는 번호별 60초 제한과 5회 검증 제한이다.
- 기존 사용자 phone=null은 보존된다. phone UNIQUE는 값이 있는 사용자에만 적용되며 실명 기준 1인 1계정을 보장하지 않는다.
- 기존 직접 SUB 생성·초대 경로의 휴대폰 검증 정책 통합, LOCAL 승인 대기 사용자의 상태 조회/거절 후 재신청 흐름은 추가 작업이다.
- 예치금 PDF 실업무 데이터·스토리지 연결과 송금 계좌 사전 등록이 필요하다. 자동 입금 확인은 없다.
- 2026-11-18 검증: 린트/빌드 통과, 테스트 24개(DB 테스트 포함). SMS 실제 수신 확인. 예치금 고객사 분리·동시 중복·정정·권한 테스트 포함.

- 이메일 인증과 비밀번호 재설정
- 로그인 실패 횟수 증가 및 잠금 해제 정책
- OAuth 연결 해제 API와 인증 수단이 0개가 되지 않도록 하는 보호 규칙
- SSO 초대 재발송·취소 API와 실제 이메일 발송
- 권한 문자열의 중앙 카탈로그와 Route별 권한 검사
- 운영자(Admin) 인증 도메인 분리

## 2026-11-17 내 정보 API

- `GET /api/my-info` 한 번으로 프로필, 회사, 고객사 대표 연락처, 배송지, BEN 담당자, 로그인 수단과 화면 수정 권한을 반환한다.
- 회사 공용 정보 수정은 고객사 `MAIN/OWNER`만 가능하고, `SUB` 계정은 조회만 가능하다.
- 사업자등록번호는 회사 정보와 중복 확인용으로 유지되며 내 정보 API에서는 수정하지 않는다. 신규 소속 요청 기준은 invitationCode다.
- 대표 연락처는 `account_contacts`, 배송지는 `account_addresses`, BEN 담당자 프로필과 배정은 `ben_staff_profiles`, `account_manager_assignments`에 저장한다.
- 배송지는 고객사당 최대 20개이며 첫 배송지는 자동으로 기본 배송지가 된다. 기본 배송지는 다른 배송지를 기본으로 지정하기 전에는 삭제할 수 없다.
- 비밀번호 변경 성공 시 해당 회원의 Redis 세션을 모두 폐기하고 재로그인을 요구한다.
- 사업자등록증은 Object Storage 연동 전까지 응답의 `certificate`가 `null`이다.
- 계약과 요청/응답 형식은 `docs/openapi.yaml`의 `My Info` 태그를 기준으로 한다.

## 2026-11-18 공장 API

- 공장 공통 원장은 `factories`, 고객사별 거래 관계와 메모는 `account_factories`에 분리한다.
- 공장 목록·상세·이슈·파일은 JWT의 `accountId`와 `account_factories`를 함께 검사해 다른 고객사 데이터를 차단한다.
- 고객사별 지표와 차트 데이터는 `factory_metrics`, 이슈는 `factory_issues`, 파일 메타데이터는 `factory_files`에 저장한다.
- 공장 메모는 고객사 전용 정보이며 `OWNER` 또는 `ADMIN`만 수정한다.
- 주문·제품 이력은 향후 각 도메인의 원본 테이블에서 조회하고 공장 테이블에 중복 저장하지 않는다.
- API 코드는 `src/lib/factories` 아래 `schemas`, `repository`, `service`, `types`로 역할을 분리한다.
