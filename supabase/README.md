# 공유 서버 전환 및 복구

현재 저장소의 기본값은 기존 읽기·합주 전환이다. 전체 모드 코드는 운영 서버에 자동으로 설치되지 않는다. 실제 자료 복사, 변경, 삭제, 배포에는 별도의 운영 작업이 필요하다. 활성 사용 여부를 모르면 GitHub 오프라인 시험만 수행한다.

## 전체 모드

Workers와 Supabase Edge Function이 같은 worker/full-server.js와 **하나의 비공개 저장소**를 사용한다. 공유 목록·폴더·악보·원본·음원·악기별 파일·옵션 저장 및 삭제, 교정 기록, 등록 기기와 일회용 QR, 개인 악보함, 학습·알림·작업·비밀 폴더, Whisper·MMS·HOMR 모델, MCP 도구와 관리자 GPT 검토를 지원한다. 합주는 Workers의 기존 방과 Supabase의 HTTP 대기·신호 전달을 사용한다. 예비 호스트에 직접 연결하는 MCP 클라이언트는 /functions/v1/sooho-backup/mcp 주소 및 도구의 auth 값을 따로 지정한다. 기존 Claude 아티팩트나 커넥터 설정은 바꾸지 않는다.

- SOOHO_STORAGE=supabase를 선택하면 Supabase 비공개 버킷과 Postgres에 옮긴 자료를 두 서버가 사용한다. 이전 후 Workers·R2·GitHub 릴리스가 중단되어도 해당 자료를 Supabase에서 읽을 수 있다. 이때 Supabase 저장소 자체의 장애는 두 서버 모두에 영향을 준다.
- SOOHO_STORAGE=r2를 선택하면 기존 비공개 R2 버킷을 사용한다. 예비 서버는 Workers를 거치지 않고 해당 버킷의 S3 API를 사용한다. R2 전체 장애는 이 구성으로 복구할 수 없다.
- 저장소 두 곳에 동시에 쓰거나 장애 중 다른 저장소로 임의 전환하지 않는다. 자료 위치를 바꿀 때는 별도의 정지·이전·검증 절차를 거친다. 이전 후 원본 GitHub 릴리스와 기존 파일은 그대로 보존한다. 전체 모드에서 새 공유 자료를 공개 릴리스에 쓰지 않는다.
- 공유 읽기·업로드와 학습 읽기·저장은 로그인 후 가능하다. 삭제·교정 기록·개인 폴더는 관리자 또는 등록 기기의 권한을 확인한다. 최초 기기 등록은 관리자만 가능하고 기기 키는 16자 이상이다. 기기 명부와 유효한 키 해시만 이전하고 기존 QR은 폐기한다. QR은 10분간 한 번만 쓴다. 인증 실패를 다른 서버로 우회하지 않는다.
- 클라이언트는 저장·삭제·QR·GPT 요청 전 서버 세대와 준비 상태를 확인한다. 408/429/5xx·네트워크 장애 시 예비 서버로 전환한다. 이미 보낸 변경 요청의 결과가 불명확할 때 자동 재전송하지 않는다. 목록과 상태를 다시 확인한 다음 재시도한다. 합주 세션은 예비 서버를 사용할 때 종료 전까지 연결을 유지한다. 합주 중에는 두 통로를 연결하는 추가 조회가 발생한다.
- 파일 삭제는 목록과 데이터 접근 경로에서 먼저 제거한다. 교체 이전 바이트·미완료 업로드 조각·이전 원본까지 영구 삭제하지 않는다. 임시 조각은 30분 뒤 재사용되지 않는다. 운영 전 저장 용량과 보존 기간을 정하고 참조를 확인한 뒤 별도 정리한다. 자동 물리 삭제는 꺼져 있다.

## 운영 전 확인 순서

1. 먼저 같은 커밋에서 node tools/stage-sooho-backup.mjs --supabase 또는 --r2를 실행한다. 출력한 임시 디렉터리에 함수와 선택한 구성의 SQL만 복사한다. 옵션을 생략하면 함수만 준비한다. 이 단계에서 서버에 연결하거나 SQL을 실행하지 않는다. 테스트 전용 Supabase 프로젝트에서 기존 supabase/migrations/20261217000000_sooho_backup.sql과 신규 20261218000000_private_store.sql을 차례로 적용한다. private 버킷 sooho-private의 공개 여부와 정책, 서비스 역할 외 접근 차단을 확인한다. R2 모드에는 합주용 첫 SQL만 필요하다. 원본과 대상 용량, 전송 및 저장 비용, 플랫폼 제한, 전체 백업과 복원 가능 여부를 먼저 검토한다.
2. 각 서버에 동일한 VIEW_KEY, ADMIN_KEY, SOOHO_STORAGE, STORE_GENERATION을 설정한다. 마지막 값은 전환별로 새로 만드는 영문·숫자·밑줄·하이픈 12~80자 공개 식별자다. 관리자·회원 암호는 서로 다르게 설정한다. Supabase 저장 모드는 Workers에도 SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY가 필요하다. 서비스 역할 키 권한이 넓으므로 전용 프로젝트와 서버 비밀 보관을 사용한다. R2 모드의 Edge Function은 R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY가 필요하다. 해당 비공개 버킷으로 권한을 제한한다. Workers의 MODELS 바인딩은 원래 버킷을 유지한다. 비밀·토큰·원본·회원 자료는 브라우저 설정, GitHub 코드, 일지에 넣지 않는다.
3. 두 서버에 같은 커밋의 코드를 먼저 준비한다. Edge Function은 위 임시 디렉터리의 sooho-backup과 공통 모듈을 함께 사용하며 verify_jwt=false로 두고 앱의 권한 검사를 사용한다. Workers는 worker/sound-worker.js와 그 모듈을 함께 사용한다. Node 22 이상과 @aws-sdk/client-s3가 설치된 관리자 환경에서 이전 도구에만 기존 sounds 릴리스 읽기용 GH_TOKEN, 원본 R2 환경 변수, 대상 저장소 변수와 세대 ID를 설정한다. R2를 유지할 때도 예비 서버 확인을 위해 SUPABASE_URL을 설정한다. 실제 운영 주소를 사용하는 이전·확인 명령은 운영 중단을 확인한 뒤에만 실행한다. node tools/prepare-private-store.mjs는 목록만 확인한다. 이 작업도 실제 자료 접근이므로 승인 후 실행한다. 기기 명부가 정말 없는 초기 설치만 SOOHO_EMPTY_REGISTRY=YES를 허용한다.
4. 모든 기기의 사용을 중지하고 두 서버에서 SOOHO_FULL=0, SOOHO_MAINTENANCE=1로 설정한다. 새 요청은 OPTIONS와 상태 확인을 제외하고 423으로 중단한다. 기존 웹소켓, 처리 중인 요청, R2와 GitHub에 직접 쓰는 작업은 이 설정으로 종료되지 않는다. 이들이 모두 멈춘 것을 따로 확인하고 원본 백업을 확보한다. 이전 환경에서 SOOHO_FROZEN=YES로 지정하고 node tools/prepare-private-store.mjs --apply를 실행한다. 시작 전과 완료 표시 직전에 두 서버의 /capabilities가 모두 423과 같은 저장 방식 및 전환 세대를 돌려줘야 한다. 중간에 잠금을 풀지 않는다. 도구는 기존 GitHub 첨부와 필요한 R2 경로를 읽고 대상에 없는 항목만 넣어 다시 읽은 SHA-256, 크기 및 이전 전후 목록을 확인한다. R2 유지 모드에서는 기존 R2 파일을 복사하지 않는다. 실패 시 ready.json이 없는지 확인한다. 기존 대상이 다른 경우 덮어쓰지 않으므로 원인을 확인하고 격리된 새 대상으로 재시도한다. 완료한 저장소를 재초기화하지 않는다.
5. 양쪽에 SOOHO_MAINTENANCE=1을 유지한 채 SOOHO_FULL=1을 설정한다. node tools/prepare-private-store.mjs --verify-staged로 양쪽이 점검 중이며 이전 때 생성한 저장소 식별자와 세대·저장 방식이 서로 일치하는지 확인한다. 실패하면 잠금을 유지한다. 외부 사용을 계속 중지한 상태에서만 양쪽 점검 모드를 해제하고 node tools/prepare-private-store.mjs --verify-active로 재확인한다. 실패하면 양쪽을 다시 잠근다. 두 확인 명령은 공개 상태 경로에 인증 없는 GET만 보낸다. 같은 완료 표시를 복제한 두 저장소까지 구별하지는 못하므로 실제 연결 대상도 대조한다. 회원용으로 게시하기 전 격리한 웹 클라이언트의 supabase-backup-config.js에 같은 generation 값을 설정하고 캐시를 비운 뒤 다시 로그인한다.
6. 실제 사용 전 격리된 기기에서 권한별 로그인, QR 재사용 거절, 대용량 파일과 부분 읽기, 한글 이름, 저장·교체·삭제, 합주 양방향 지연, 장애 재현과 복귀, 이전 전후 곡 수·해시를 대조한다. 서버 두 곳을 같은 시점에 변경할 수 없으면 쓰기를 계속 멈춘다. 복귀 때도 새 쓰기가 있으면 예전 릴리스로 바로 되돌리지 않는다. 현재 저장소를 보존하고 같은 세대에 연결하는 이전 호환판으로 복구한다.
7. GPT_REVIEW_ENABLED 기본값은 0이다. 호출 비용 승인·한도 확정 전 활성화하지 않는다. 별도 승인 후 두 서버의 GPT_MODEL, GPT_REVIEW_KEY, OPENAI_API_KEY, GPT_MAX_DAILY_CALLS를 동일하게 구성한다. 전체 모드는 한국 날짜별 공통 카운터를 쓴다. 이전 Worker 한도 기록이 초기화되지 않게 전환 당일은 GPT를 끄고 다음 날부터 시작한다. 구독과 별개인 유료 호출은 시험에 사용하지 않는다.

## 격리 시험

Node 24에서 node tests/full-backup-check.mjs, node tests/server-failover-bridge-check.js, node tests/sound-worker.js, node tests/gpt-review-check.mjs를 실행한다. DB·스토리지·합주·GPT 모두 가짜 응답을 사용한다. 실제 Postgres 마이그레이션, Deno 배포, S3 서명과 대용량 파일, 실기기 음원·합주 지연은 별도 검증 대상이다.
