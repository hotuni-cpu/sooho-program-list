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
- 목록 11번은 모든 기기에서 웹으로 열린다. 앱의 기존 직접 저장 화면은 유튜브 공유나 7번에서 열 수 있다. PC 연결과 전송은 제거했다.
- 앱에서 127.0.0.1 임시 포트로 저장한 영상 하나만 읽도록 한다. 공식 GitHub Pages 출처와 일회용 주소를 검사한다. 연결 대기는 2분이다. 절전·프로세스 종료·브라우저 권한에 따라 전달이 중단될 수 있다.
- 내려받기 허용 자료만 이용한다. 유튜브 쪽의 로그인 요구, 요청 제한, 형식 제한이 있으면 실패할 수 있다.
- 사용 도구는 [youtubedl-android 0.18.1](https://github.com/yausername/youtubedl-android), [yt-dlp 2026.12.12](https://github.com/yt-dlp/yt-dlp/releases/tag/2026.12.12), FFmpeg와 QuickJS다. APK 빌드 시 공식 yt-dlp 파일의 SHA-256을 비교한다.

- 2026-12-22: 노란 앱은 외부 크롬에 새 탭을 여는 대신 시스템 Android WebView 안에서 동일한 깃허브 화면을 직접 연다. 홈 아이콘을 다시 누르면 singleTask 활성 화면을 재사용하고, 뒤로 가기로 목록을 떠날 때도 task를 뒤로 보낸다. OS가 앱을 종료한 경우에는 마지막 방문 페이지 및 기존 웹 저장 데이터로 복원한다(살아 있는 JS/재생 상태 자체는 OS 종료 후 보장할 수 없음). 주황 앱의 브라우저 실행 경로는 유지한다.
- 최초 전환 시 Chrome의 쿠키·IndexedDB는 WebView와 별개라 Chrome에만 있던 로그인/로컬 악보는 자동 이전되지 않는다. 앱 데이터를 지우지 말고 공유 악보함 또는 기존 Chrome을 이용해 복원한다. 이후 내장 화면에서는 자체 저장소를 계속 사용한다.
- 앱 내부 마이크/플래시/폴더 연결은 기존 127.0.0.1 서비스 우선, 웹 재생 엔진 그대로. 외부 HTTPS 링크는 브라우저에서 열고(프로그램 내부는 내장 화면), 파일 선택과 다운로드를 지원한다. 실제 기기에서 마이크/블루투스 싱크 및 다운로드 검증 필요.
- 내장 화면이 살아 있을 때는 APK 자동 설치를 미뤄 작업을 중단하지 않는다. 새 판은 다음 실제 앱 시작 때 확인한다.

- 2026-12-22 16:41: 종료된 내장 WebView의 캐시/뒤로가기 기록 대신 마지막 정상 HTTPS 페이지를 새 GET으로 연다. 최상위 로딩 실패/12초 시간 초과는 공식 목록을 한 번 새로 요청하고, 그래도 실패하거나 WebView가 초기화/렌더링에 실패하면 기존 크롬으로 복구한다. 기존 쿠키·IndexedDB·악보 데이터는 지우지 않는다. 실행 중 화면 복귀는 그대로 유지한다. APK는 기존 앱 위에 업데이트하고 앱 데이터 삭제는 하지 않는다.

- 2026-12-22 16:53: 노란 앱 첫 실행과 목록 시작은 동일한 GitHub 소스에서 빌드 때 만든 APK 내장 웹 목록을 공식 HTTPS 출처로 연다. 내부 프로그램은 최신 웹으로 이동하고 실패하면 같은 페이지의 내장본을 시도한다. 내장 WebView도 실패하면 앱 내 재시도 화면(오류 이유와 앱 판 번호, 직접 크롬 열기)이 나온다. 자동 크롬 전환은 없앤다. 원격 모델/음원/일부 하위 폴더가 필요한 기능은 인터넷 필요. Android 34 오프라인 메뉴 실행과 기존 WebView 재사용을 GitHub Actions 가상 기기에서 별도 확인한다.
