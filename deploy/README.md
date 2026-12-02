# BEN 운영 Docker 구성

- 앱 EC2: 13.209.173.56 / 사설 172.31.39.161. 호스트 Nginx :80 → frontend 127.0.0.1:8080, /api/ → backend 127.0.0.1:3000.
- DB EC2: 15.165.205.27 / 사설 172.31.38.25. PostgreSQL 16 :5432, Redis 7 :6379. DB 공인 IP는 고정되지 않았으므로 SSH 주소 변경 가능.
- 두 서버 배포 위치 /opt/ben. DB 볼륨은 ben-db_postgres-data, ben-db_redis-data. Redis AOF 활성화. `down -v`는 데이터를 삭제하므로 사용하지 않는다.
- 기존 정적 화면 /var/www/ben은 보존. Nginx 원본은 /etc/nginx/ben.before-docker.conf에 백업한다.
- 프론트 업무 코드는 변경하지 않았다. Dockerfile, docker/nginx.conf만 추가했다. 로컬 개발은 기존 npm run dev와 Backend/docker-compose.yml을 유지한다.

## 이미지 빌드 (저사양 운영 서버 대신 로컬 Docker)

저장소 루트에서 실행한다. 배포마다 latest 대신 고유 BACKEND_IMAGE_TAG / FRONTEND_IMAGE_TAG / MIGRATION_IMAGE_TAG 사용을 권장한다.

```sh
docker build --platform linux/amd64 -t ben-backend:customers-v1 Backend
docker build --platform linux/amd64 -t ben-frontend:latest Frontend
docker build --platform linux/amd64 --target migration -t ben-migration:customers-v1 Backend
docker save -o deploy/app-images.tar ben-backend:customers-v1 ben-frontend:latest ben-migration:customers-v1
```

이미지와 compose.app.yml, app.env를 앱 서버 /opt/ben에 복사 후:

```sh
cd /opt/ben
sudo docker load -i app-images.tar
sudo docker compose -f compose.app.yml run --rm migrate
sudo docker compose -f compose.app.yml up -d backend frontend
sudo docker compose -f compose.app.yml ps
```

DB 서버에서는 최초에 db.env와 compose.db.yml을 배치하고 실행:

```sh
cd /opt/ben
sudo docker compose --env-file db.env -f compose.db.yml up -d
```

마이그레이션은 기존 데이터가 있으면 백업 후 진행한다. 운영 DB에는 로컬 전체 seed/회귀 테스트를 실행하지 않는다. 2026-12-02 사용자 요청으로 관리자와 데모 MAIN 계정을 명시적으로 생성했고 로그인 검증을 마쳤다. 테스트 계정 재생성은 seed-option3.mjs에 SEED_ALLOW_PRODUCTION=true와 두 비밀번호 환경변수를 명시해야 한다.

## Git과 환경 분리

| 항목 | 로컬 | 운영 |
|---|---|---|
| 코드 | 같은 Git 코드 | 같은 Git 코드로 빌드한 이미지 |
| 환경파일 | Backend/.env.local | /opt/ben/app.env (Git 제외) |
| DB/Redis | 로컬 Docker | DB EC2 사설 IP |
| STORAGE_DRIVER | local (기본) | s3 |
| 파일 | Backend/.data/uploads | 비공개 S3 |
| CloudFront | 미사용 | 사진 서명 URL / PDF 서버 경유 전달 |

Git push/pull과 운영 배포는 별개다. CI 자동 배포는 설정하지 않았다. 코드 반영 후 위 빌드·전송·마이그레이션·컨테이너 교체를 수행해야 운영에 적용된다. 실제 env, PEM, 업로드 파일, 이미지 tar는 커밋하지 않는다.

## 환경·접근

- 실제 *.env는 Git 및 Docker 이미지에서 제외. 서버 권한 600, 배포 디렉터리 700. 비밀번호/JWT 키는 운영 전용 난수로 생성.
- DB 보안 그룹 5432/6379의 소스는 앱 서버 보안 그룹으로 제한해야 한다. 사설 IP 바인딩은 보안 그룹을 대체하지 않는다.
- app.env의 OAuth/SOLAPI 값은 기존 설정에서 필요한 항목만 복사한다. 실제 SMS 발송 비용이 발생하므로 배포 점검에서 문자를 발송하지 않는다.
- 현재 IP HTTP 접속용 AUTH_COOKIE_SECURE=false. 실제 고객 이용 전 도메인/HTTPS와 Secure 쿠키 설정이 필요. OAuth 공급자 콘솔에도 새 callback URL 등록 필요. 기존 localhost 등록만으로 운영 SSO가 완성되지 않는다.
- 일일 DB 백업/보관 정책은 아직 적용하지 않았다. 볼륨 영속성은 백업이 아니다.

## S3 / CloudFront

버킷 ben-483461801944-ap-northeast-2-an, 리전 ap-northeast-2, CDN https://d3gfn2gr5w7h89.cloudfront.net.
STORAGE_DRIVER=s3 운영 모드에서 신규 사입 사진/인보이스는 S3에 저장한다. 기존 DB 파일은 계속 읽을 수 있다. 로컬은 STORAGE_DRIVER=local이며 .data/uploads를 사용한다. 자세한 계약은 Backend/docs/storage.md 참조.

1. IAM → 역할 생성 → AWS 서비스 EC2 신뢰 정책. s3-app-role-policy.json을 인라인 정책으로 추가하고 ben-app EC2에 연결한다. 액세스 키 발급 불필요.
2. Docker에서 IMDSv2 역할을 읽을 수 있도록 EC2 메타데이터 응답 hop limit을 2로 설정하고 IMDSv2 필수는 유지한다.
3. CloudFront 배포 ID와 OAC 설정 확인 필요. S3는 비공개 유지. CloudFront 서비스 주체에 해당 배포 ARN 조건으로 GetObject만 허용한다.
4. 인증이 필요한 파일은 OAC만으로 최종 사용자 접근이 제한되지 않으므로 서명 URL 또는 인증된 백엔드 전달 경로로 설계한다. 0011 object_key 마이그레이션을 적용한다. 이번 배포는 인증된 백엔드 전달 경로를 사용하며 CDN 서명 URL은 아직 사용하지 않는다.

AWS OAC 공식 문서: https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html

## CloudFront 운영 활성화 완료
- 배포 EERHGCMCVF299, 공개 키 K3E0D4T01PVVDT, 키 그룹 2a3c67d0-c266-4674-9b45-980df5b66e8d.
- ben/purchase/*, ben/invoices/*만 서명 URL 필수. 기본 동작은 변경하지 않았다.
- app.env: CLOUDFRONT_ENABLED=true, CLOUDFRONT_PUBLIC_KEY_ID=K3E0D4T01PVVDT, CLOUDFRONT_PRIVATE_KEY_FILE=/run/secrets/cloudfront-private.pem.
- 서버 /opt/ben/secrets/cloudfront-private.pem은 UID1000:1000,0400으로 보관하고 compose.app.yml이 읽기 전용 마운트한다. 이 파일은 이미지나 Git에 넣지 않는다. 새 앱 서버로 옮길 때 별도 안전한 키 이전 필요.
- 기존 CloudFront 설정 백업: /opt/ben/cloudfront-before-signing.json. 임시 설정 권한(CreatePublicKey/CreateKeyGroup/UpdateDistribution 등)은 작업 완료 후 IAM에서 제거 가능. 평상시 URL 서명에는 해당 관리 권한이 불필요하다.

## 2026-12-02 고객사 관리 배포
- 기본 백엔드/마이그레이션 태그 customers-v1. 0012는 account_management_events 추가만 수행한다. 프론트 이미지 유지.
- DB 백업: DB 서버 /opt/ben/backups/before-customers-20261202.dump (pg_restore --list 확인). 이전 compose: 앱 서버 /opt/ben/compose.before-customers.yml.
- 롤백 시 백엔드 태그 cf-v1로 실행 가능하며 추가 이력 테이블은 보존한다. 롤백 동안 고객사 관리 API와 정지 시 세션 처리 보강은 제공되지 않는다.
- 운영 조회·권한·변경 no-op·내 정보·로그인·로그아웃 확인 완료. 실제 고객사 상태는 변경하지 않았다.
