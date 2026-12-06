# 운영 API 검증 기록 — 2026-12-06

## 실행 환경과 결과

- 로컬 PostgreSQL/Redis, migration0013/0014. 운영 AWS/실제 외부 SMS 미사용.
- `npm run build`: Next.js standalone 운영 빌드 성공. `npx tsc --noEmit`, `npm run lint` 통과.
- Vitest: 16파일, **59 passed / 0 failed / 0 skipped**. 아래 전체 옵션으로 실행.
- 신규 운영 API·기존 고객사 HTTP는 standalone 로컬3002에서도 검증. 기존 사입 HTTP의 고정3000을 BEN_TEST_BASE_URL로 수정하여3002 재검증.
- Postman CLI1.90: `collection lint` 13요청 오류0/경고0, 실제 로컬3000 실행13요청/26assertions 모두 통과. 무인증 차단 및 구조화된 오류만 검증하는 컬렉션이다.
- OpenAPI 내부 참조588개 해결, 명세59개 메서드와 실제 핸들러 존재 대조. 입력 스키마는 실제 Zod 검증기로 생성.
- 프론트 diff 없음. 파일 업로드는 로컬 저장소 검증이며 운영 S3/CloudFront 재검증은 이번에 하지 않았다.

## 검증한 보장

- MAIN/SUB 쓰기 차단, ADMIN 승인 차단, SUPER_ADMIN 본인 수기 등록/취소도 대기.
- 대기 시 고객 잔액0, 승인 후만 원장 생성. 요청키 내용 불일치409.
- 동시에 두 번 승인해도 거래 하나. 존재하지 않는 요청이 섞인 배치 전체 실패.
- 반려 사유 필수, 반려→승인 불가, 반려 취소 요청 재등록 가능, 승인 취소와 음수 잔액.
- 알림 본인만 읽음. 수신자 조회 후 동시 삭제에 대한 참조 보호.
- 공장 타사/해제 연결 차단, 내부 연락처/파일 격리, 공개 첨부 다운로드, 이슈 해결.
- 초안/타 고객사 공지 비공개, 사용자별 중복 읽음 방지, 보관 공지 차단.
- 재무 정확한 CNY 합산, 동시 수정 revision 충돌, 확정 후 수정 차단, 사유 재개방, CSV.
- 운영자 생성/비활성 및 세션 폐기, 본인 강등·비활성 방지.
- SMS 목적 불일치/재사용 차단, 동시 verify 단일 성공, 비밀번호 복구 후 기존 세션/비밀번호 차단.
- 기존 고객사 담당자/정지·재개 및 초대코드·예치금 원장·사입 회귀.

## 재현

Backend에서 로컬 DB/Redis와 백엔드 실행 후:
```powershell
$env:BEN_OPERATIONS_HTTP_TEST='1'
$env:BEN_ADMIN_CUSTOMERS_HTTP_TEST='1'
$env:BEN_INVITATION_DB_TEST='1'
$env:BEN_DEPOSIT_DB_TEST='1'
$env:BEN_PURCHASE_DB_TEST='1'
$env:BEN_PURCHASE_HTTP_TEST='1'
$env:BEN_TEST_BASE_URL='http://localhost:3000'
npm test
postman.cmd collection lint postman/collections/operations-auth-smoke
postman.cmd collection run postman/collections/operations-auth-smoke --no-report-events
```

Postman은 로컬 파일로 저장했고 클라우드 workspace에 게시하지 않았다. 통합 테스트는 UUID 임시 사용자·고객사·데이터를 생성하고 정리한다.

## 배포 경계

현재 작업은 feat/be-operations-api의 변경이다. 운영 배포는 하지 않았으며 원격 반영 여부는 Git 이력을 확인한다.
배포 전 DB 백업 후0013/0014 migration, 새 백엔드 배포가 필요하다.
기존 원장 데이터를 승인 대기로 옮기지 않는다. 프론트의 기존 수기 등록 성공201 처리를202/PENDING에 맞추고 승인·반려·알림 API를 연결해야 한다.
웹 푸시, 제조·사입 신규 업무, ComingSoon 운송정산·공급사DB·사이트관리는 이번 구현에 포함되지 않는다.
