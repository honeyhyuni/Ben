# 파일 저장 API

## 현재 계약
- 사입 사진 업로드/조회/삭제 URL과 JSON 응답은 변경 없음. 관리자만 업로드·삭제. 인증된 고객은 활성 상품 사진만 조회. 최대 10장, 각 5MiB JPEG/PNG/WebP.
- 인보이스 업로드는 기존 관리자 API, 다운로드는 해당 고객사 인증 후 PDF 응답. 최대 2MiB. SUB 읽기 전용 정책 유지.
- 공장 파일은 기존 목록 API만 제공한다. 이번 변경에 새로운 업로드 API는 포함하지 않는다.
- 사진 GET은 인증·상품 권한 확인 후 S3 객체에 대해 302 CloudFront 서명 URL을 반환한다(60초, private/no-store). 로컬·기존 DB 파일은 기존 바이트 응답. PDF는 고객사 권한 확인 후 CloudFront에서 읽어 기존 파일명 attachment 응답을 유지한다.
- 저장소 오류는 HTTP 503, `STORAGE_UNAVAILABLE`. 업로드 실패 시 DB 행을 생성하지 않으며, DB 반영 실패 시 이미 저장한 파일 삭제를 시도한다.

## 저장소
- `STORAGE_DRIVER=local`(기본): `.data/uploads`에 저장. public 디렉터리 외부이며 Git/Docker 빌드에서 제외. `STORAGE_LOCAL_DIR`로 위치 변경 가능.
- `STORAGE_DRIVER=s3`: AWS SDK 기본 자격증명 체인으로 EC2 instanceRole 사용. `AWS_REGION`, `S3_BUCKET` 필요. 액세스 키 하드코딩 없음.
- 키: `ben/purchase/YYYY/MM/<UUID>`, `ben/invoices/YYYY/MM/<UUID>`. 사용자 파일명은 경로 생성에 사용하지 않는다.
- DB `object_key`에는 local:/s3: 구분을 포함한다. 기존 `content_base64`는 nullable로 바꾸지만 기존 내용은 삭제하지 않는다. object_key가 없으면 기존 DB 파일을 읽는다. 기존 파일의 일괄 이관은 이번 배포에 포함하지 않는다.
- 삭제는 DB 커밋 후 저장소 삭제. 저장소 삭제가 실패하면 `STORAGE_CLEANUP_REQUIRED <reference>` 로그를 남긴다. 자동 재처리 큐는 없으므로 운영자가 해당 키가 더 이상 DB에서 참조되지 않는지 확인하고 재삭제해야 한다. 프로세스 강제 종료 시 생길 수 있는 고아 객체도 정기 정리 대상이다.
- 로컬 파일을 사용하는 컨테이너는 STORAGE_LOCAL_DIR 경로에 영구 볼륨 필요. 현재 운영 컨테이너는 S3 모드여서 로컬 볼륨 불필요.

## CloudFront
배포 EERHGCMCVF299의 ben/purchase/*, ben/invoices/*에 신뢰 키 그룹을 연결했다. CLOUDFRONT_ENABLED=true, CLOUDFRONT_URL, CLOUDFRONT_PUBLIC_KEY_ID, CLOUDFRONT_PRIVATE_KEY_FILE 필요. private key는 서버 파일 읽기 전용 마운트. 파일 URL에 서명이 없거나 잘못되면403. URL은 60초 만료 전까지 공유 가능하며 권한 철회가 기존 URL에 즉시 반영되지는 않는다. 파일 삭제 직후에는 CDN에 잠깐 남을 수 있다.

## 배포
0011 마이그레이션 적용 → app.env STORAGE_DRIVER=s3 설정 → 새 백엔드 이미지 실행. 이전 앱은 nullable content_base64를 이해하지 못하므로 새 파일이 생긴 뒤 이전 이미지로 단순 롤백하지 않는다.

공식 AWS SDK 참고: https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/javascript_s3_code_examples.html

신규 키의 연월은 Asia/Seoul 기준이다. 날짜가 없는 기존 키도 조회·삭제할 수 있으며 기존 객체는 이동하지 않는다.
