# Supabase 예비 공유 서버

Cloudflare Workers가 정상일 때 기존 동작을 그대로 유지한다. 408/429/5xx 또는 네트워크 오류에서만 공유악보 읽기와 합주 요청을 예비 서버로 보낸다. 먼저 60초간 Workers 호출을 쉬고 그 뒤 정상 여부를 다시 확인한다. 합주 세션이 예비 서버로 바뀌면 합주를 끌 때까지 유지한다. WebSocket이 실패하면 HTTP 대기 방식으로 신호와 절대 시간 동기화를 이어간다. 예비 서버 주소가 비어 있으면 기존 동작만 한다.

## 처음 한 번 설치

1. Supabase 프로젝트를 만든다. 프로젝트 URL을 확인한다.
2. SQL Editor에서 `supabase/migrations/20261217000000_sooho_backup.sql`을 실행한다.
3. Edge Function 이름을 `sooho-backup`으로 만들고 `supabase/functions/sooho-backup/index.ts`를 배포한다. 프로젝트에 연결한 CLI를 사용한다면 `supabase functions deploy sooho-backup --no-verify-jwt`. 플랫폼 JWT 대신 기존 공유악보 암호를 함수 내부에서 확인한다.
4. Edge Functions Secrets에서 `VIEW_KEY`, `ADMIN_KEY`를 기존 공유 폴더 암호와 동일하게 설정하고 `GH_TOKEN`에는 해당 GitHub 저장소의 Contents 읽기 전용으로 발급한 토큰을 넣는다. 서비스 역할 키는 Supabase의 기본 서버 환경변수를 사용한다. 키를 코드·GitHub·채팅에 공개하지 않는다.
5. GitHub의 `supabase-backup-config.js`에서 projectUrl에 프로젝트의 실제 `https://<project-ref>.supabase.co` 주소만 넣는다. 이 파일에 비밀 키는 절대 넣지 않는다.
6. 실제 폰/PC에서 정상 Workers 접속, 예비 서버 암호 확인, 공유 목록·악보·음원 재생, 합주 두 기기 테스트를 실시한다. 예비 경로가 확인된 뒤 설정을 적용한다.

## 범위 및 제한

- 기존 GitHub Releases의 sounds에 있는 공유악보와 음원은 이동하지 않는다. 예비 서버는 동일한 파일을 읽는다.
- 예비 서버에서는 업로드, 삭제, 등록 기기 QR, 개인 R2 보관함·작업 상태·AI 모델은 지원하지 않는다. 삭제나 쓰기를 두 서버에 중복 실행하지 않는다.
- 예비 합주 사용 전에 공유악보 암호로 로그인해야 한다. 기존 서버와 예비 서버는 서로 다른 합주 메시지 저장소이므로, 일부 기기만 장애를 겪는 경우 같은 서버로 연결돼야 한다. 모든 기기에서 합주 모드를 껐다가 다시 켜서 연결을 다시 잡을 수 있다. 전체 Workers 장애 시 모두 예비 서버를 사용한다.
- Supabase 예비 신호는 HTTP 장기 대기(약 11초, 새 신호는 550ms 간격 확인)로 처리하며, 평소 사용량은 발생시키지 않는다. 합주 모드가 꺼지면 대기도 끝난다. 실제 지연·요금제 사용량은 설치 후 확인해야 한다.
- 프로젝트 설정 전에는 이 기능이 작동하지 않는다. 로그인 제한은 IP 해시별로 관리하며, 짧은 암호는 강한 암호로 교체할 것을 권장한다.
