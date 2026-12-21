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


## 11번 · 휴대폰에서 다운로드하고 7번으로 전달

- 최신 노란 앱이나 주황 앱에서 7번을 연다. 유튜브 주소를 붙이고 ‘11번 앱으로 받아서 7번에 열기’를 누른다. 11번에서 MP4와 ‘저장 후 7번에서 영상 열기’가 선택돼 있다. 화질을 확인한 뒤 다운로드를 누른다.
- 11번을 직접 열거나 유튜브 공유 목록에서 11번을 선택할 수도 있다. 영상은 MP4, 음원은 MP3 또는 M4A다. 음원만 있는 파일은 영상 악보 캡처에 사용할 수 없다.
- 유튜브 MP4 영상과 MP3·M4A 음원은 모두 Download/sooho-program/youtube에 둔다. 저장이 끝날 때까지 앱을 열어 둔다. Chrome에서 기기 네트워크 권한을 요청할 수 있다. 7번 연결에 실패하면 11번에서 최근 영상을 다시 보내거나 7번에서 직접 MP4를 고른다.
- 7번의 기존 악보 캡처는 영상을 열면 시작한다. 구독 한도를 쓰는 아스트라 자동 검토는 11번에서 별도로 선택한다. 휴대폰에 직접 저장하거나 7번으로 전달할 때는 원본을 서버에 보내지 않는다.
- PC 전송은 선택 사항이다. 웹 11번에서 주소와 형식을 고르고 ‘휴대폰으로 받아 PC에 저장’을 누른다. 5분 안에 앱 11번의 ‘PC 연결 번호 입력’에 내 번호 10자리를 입력하고 주소를 확인한 뒤 승인한다. 이 경우에만 이번에 받은 파일을 수호 Render 서버에 올린다. 300MB까지 전송하며 PC의 해당 브라우저에서 기기에 저장한다. 서버에서 30분 뒤 또는 절전 시 삭제된다. 번호와 브라우저를 타인과 공유하지 않는다.
- 앱에서 127.0.0.1 임시 포트로 저장한 영상 하나만 읽도록 한다. 공식 GitHub Pages 출처와 일회용 주소를 검사한다. 연결 대기는 2분이다. 절전·프로세스 종료·브라우저 권한에 따라 전달이 중단될 수 있다.
- 내려받기 허용 자료만 이용한다. 유튜브 쪽의 로그인 요구, 요청 제한, 형식 제한이 있으면 실패할 수 있다.
- 사용 도구는 [youtubedl-android 0.18.1](https://github.com/yausername/youtubedl-android), [yt-dlp 2026.12.12](https://github.com/yt-dlp/yt-dlp/releases/tag/2026.12.12), FFmpeg와 QuickJS다. APK 빌드 시 공식 yt-dlp 파일의 SHA-256을 비교한다.
