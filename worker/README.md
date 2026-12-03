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
