/* 홈 화면 앱(1번 뷰어를 GitHub 웹사이트에서 「홈 화면에 추가」)용 최소 서비스 워커 — 2026-12-02.
   아무것도 저장(캐시)하지 않고 늘 인터넷에서 새로 받는다: 예전 버전이 휴대폰에 남지 않게(단일 원본 규칙).
   브라우저가 「앱으로 설치할 수 있는 페이지」로 알아보게 하는 가져오기 처리기만 둔다(페이지 이동만 그대로 넘김). */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => { if (e.request.mode === 'navigate') e.respondWith(fetch(e.request)); });
