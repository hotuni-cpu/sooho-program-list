# 수호의 프로그램 — 안드로이드 앱 (2026-12-09)

왜: 크롬·삼성 인터넷은 마이크를 열면 핸드폰을 「통화 모드」로 바꿔, 블루투스 이어폰 음악이 먹먹·작아진다.
이 앱은 화면은 깃허브 버전(https://hotuni-cpu.github.io/sooho-program-list/)을 그대로 띄우고, 마이크만 앱이 직접 연다
(AudioRecord, MediaRecorder.AudioSource.MIC, 핸드폰 마이크(TYPE_BUILTIN_MIC), 통화 모드 아님).

- 화면 쪽 연결: `window.SoohoNative`(micStart·micStop·saveFile·version) — 화면 코드는 tuner.js 의 `soohoNativeMic`·`soohoPhoneMic` 이 쓴다.
  웹 마이크(getUserMedia) 요청은 앱이 거절한다(그 길은 통화 모드).
- 내려받기: tuner.js 가 blob:/data: 다운로드 링크를 가로채 `saveFile` 로 보냄 → 다운로드/수호, 소리는 음악/수호 녹음.
- 만들기: 깃허브 Actions(.github/workflows/android.yml)가 android/ 가 바뀔 때마다 APK 를 만들어 릴리스 「android-app」에 올린다.
  받는 주소: https://github.com/hotuni-cpu/sooho-program-list/releases/download/android-app/sooho-claude.apk
- 서명 열쇠는 저장소에 두지 않는다(공개 저장소). 깃허브 Settings → Secrets and variables → Actions 의 `SOOHO_KEYSTORE`(열쇠 파일 base64)와 `SOOHO_KS_PASS`(암호)를 빌드가 쓴다. 없으면 임시 열쇠(새 판을 덮어 설치하지 못할 수 있음).
- 화면(프로그램)을 고치면 앱은 다시 설치할 필요가 없다. 앱 자체(이 폴더)를 고쳤을 때만 새 APK 를 다시 설치한다.

- 앱 두 개(같이 설치됨): github 종류 = 「수호의 프로그램」 kr.sooho.app 노란 아이콘 → sooho-github.apk, claude 종류 = 「수호 프로그램 (클로드)」 kr.sooho.claude 주황 아이콘·Claude 아티팩트 → sooho-claude.apk (app/build.gradle productFlavors, 종류별 이름·아이콘은 app/src/claude/res).

- 2026-12-12: 고정 서명 열쇠(SOOHO_KEYSTORE·SOOHO_KS_PASS)를 Secrets 에 등록 — 이 판부터 덮어 설치가 되어 다시 깔아도 로그인이 유지된다(이 판 한 번만 지우고 새로 깔아야 함).
