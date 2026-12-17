# 소리 공유 서버 설정 (1번 뷰어 「🌐 서버에 공유」용)

PC에서 연결한 소리를 폰·다른 기기·GitHub 버전에서도 듣게 해 준다. 소리 파일은 GitHub 저장소의 릴리스 「sounds」 첨부 파일로 저장된다.
웹페이지에는 토큰을 넣지 않고, 이 Worker 가 토큰을 대신 쓴다.

## 1. GitHub 토큰 만들기 (한 번)
1. GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token
2. Repository access: **Only select repositories** → `sooho-program-list` 하나만
3. Permissions → Repository permissions → **Contents: Read and write** (나머지는 없음)
4. 만든 토큰 문자열을 복사해 둔다 (다시 볼 수 없음)

## 2. 올리기 암호 정하기
수호만 아는 긴 문자열을 하나 정한다. 예: password 생성기로 20자 이상. 1번 뷰어에서 처음 소리를 연결할 때 이 암호를 입력하면 그 기기에만 저장된다.

## 3. Cloudflare Worker 배포 (한 번)
Cloudflare 계정(무료)을 만든 뒤, 이 폴더(`worker/`)에서:

```
npx wrangler login
npx wrangler secret put GH_TOKEN      # 1번에서 만든 토큰 붙여넣기
npx wrangler secret put UPLOAD_KEY    # 2번에서 정한 올리기 암호 붙여넣기
npx wrangler deploy
```

배포가 끝나면 `https://sooho-sound.<계정>.workers.dev` 같은 주소가 나온다.

대시보드로 하고 싶으면: Workers & Pages → Create → 이름 `sooho-sound` → 코드에 `sound-worker.js` 내용을 붙여넣고 → Settings → Variables 에 REPO·TAG, Secrets 에 GH_TOKEN·UPLOAD_KEY 를 넣는다.

## 4. 뷰어에 주소 넣기
`viewer.html` 의 `const SOUND_HOST = '';` 를 배포 주소로 바꾼 뒤 파일을 올린다. (`node tools/stamp.js viewer.html` 로 날짜도 찍는다.)
비어 있으면 공유 기능은 꺼져 있다.

## 5. 확인
- 1번 뷰어에서 소리를 연결하면 「소리를 서버에 올렸어요」가 뜨고, GitHub 저장소 릴리스 `sounds` 에 `<이름>.audio`, `<이름>.json` 이 생긴다.
- 폰이나 다른 기기에서 같은 파일 이름의 악보를 열면 소리가 자동으로 붙는다.

## 주의
- 공개 저장소의 릴리스에 올라가므로 누구나 받을 수 있다. **저작권 있는 음원(유튜브에서 받은 노래 등)은 올리지 말고 「🌐 서버에 공유」를 끄는 것을 권한다.** 직접 녹음·연주한 소리만 올린다.
- 파일은 95MB 까지만 올라간다. 긴 동영상에서 뽑은 wav 는 넘을 수 있다.
- 연결을 끊어도 서버 파일은 지워지지 않는다.
- 악보 열쇠는 파일 이름·마디 수·트랙 수로 만들어지므로, 기기마다 파일 이름이 다르면 공유되지 않는다.
- 줄기(보컬·베이스 등) 분리 결과는 올리지 않고, 연결한 원본 소리만 올린다.

## GPT 악보 검토 (2026-12-17, 기본 OFF)
이 기능은 수호 관리자 전용으로 TAB 프렛 숫자와 읽지 못한 가사의 원본 조각을 GPT에 보내 후보를 받는다. 사용자의 일반 공유 암호 대신 별도의 32바이트 이상 무작위 검토 키를 쓴다. 실제 사람이 확정하기 전 학습 데이터에 넣지 않는다.

- `OPENAI_API_KEY`: OpenAI 플랫폼 프로젝트에서 생성한 비밀 키(서버만).
- `GPT_REVIEW_KEY`: 관리자에게 전달할 별도 강한 무작위 키(서버 비밀). 브라우저 입력 시 메모리에만 존재하며 OpenAI API 키와 절대 같지 않아야 한다.
- `GPT_MODEL`: 해당 API 프로젝트에서 사용 가능한 이미지 입력 Responses 모델 ID.
- `GPT_MAX_DAILY_CALLS`: 1~200 가운데 운영자가 승인한 하루 요청 수. 한국 날짜 기준 Durable Object에서 호출 전 원자적으로 예약한다. 서버/모델 오류도 호출 수에 포함된다.
- `GPT_REVIEW_ENABLED`: 구성과 비용을 확인한 후에만 운영자가 wrangler.toml 의 기본값 "0"을 "1"로 바꾸고 배포한다. 모델·한도는 운영 변수 또는 비밀로 만든다.

절대로 GitHub 코드나 채팅에 실제 비밀 키를 넣지 않는다. OpenAI 프로젝트의 결제/크레딧·모델별 가격과 예산을 먼저 확인한다. 요청 건수는 금액 상한과 동일하지 않으므로 플랫폼 한도도 별도 확인한다. API 호출의 응답 토큰 및 원본 조각 수/크기는 제한한다. GPT 요청은 Responses API에 `store:false`를 명시하지만 서비스의 별도 데이터 보존 정책도 확인해야 한다.

서버 활성화 후, GitHub 관리자 기기의 AI 도우미에 검토 전용 키를 넣고 연결한다. 일반 회원에게 키를 공유하지 않는다. 실패하면 기존 전문 엔진을 유지하고 미확정 이력을 기록한다. 관리자 로그를 내보내 `admin/gpt-review.html`에서 수호가 직접 객관 오류/개인 취향/판단 보류로 분류할 수 있다. 확정 이력을 다시 AI 도우미에서 가져오면 개인 참고 데이터와 journal로 보존되며 자동 공용 정답 반영은 하지 않는다.
