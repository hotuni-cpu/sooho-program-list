# 9번 일렉 솔로 레슨: 교재와 동영상 만들기 (2026-12-27 수호)
- 신호: 수호가 「교재 만들어」라고 하면 다음 장의 레슨 동영상과 교재 PDF 를 만든다. 순서는 교재·동영상 먼저, 프로그램은 그다음(23:17 수호).
- script.py = 대본·시간표(영상의 원본), audio.py = 목소리와 반주, draw.py = 화면, book.py = 교재 PDF. 핵심 그림은 「말풍선 악보」(길이·높낮이·속으로 할 말).
- 준비: sherpa-onnx 의 supertonic-3(목소리 9번), tinysoundfont, cairocffi. 악기는 guitar-more/·bass-more/·drum-sets/ 의 sf3. 영상 끝에 출처를 적는다.
- 순서: python3 audio.py → python3 draw.py 0 2 와 1 2 → ffmpeg concat → python3 book.py

## 2026-12-27 23:37 수호가 바꾼 방식 (위의 교재 방식보다 우선)
- 「기업에서 프레젠테이션 하듯이 동영상이랑 사진」. 스크롤하는 문서가 아니다. 말로 끝까지 발표하고, 보는 사람은 가만히 앉아 듣기만 하면 이해된다. 따라 치라고 멈추는 부분을 넣지 않는다.
- pscript.py(대본) → paudio.py → pdraw.py 0 2 · 1 2 → ffmpeg concat. 영상은 Mixkit(Stock Video Free License), 사진은 Pexels. 원본은 저장소에 넣지 않고 번호로 다시 받는다.

## 영상 올리는 법 (2026-12-28 수호 허락: 새 편은 알아서 만들고 올린다)
- 자리(2026-12-30 수호): 기타(solo-)와 베이스(bass-)는 서로 다른 Backblaze 계정의 video/. 9번·12번 화면의 「영상 저장소 연결」(film-store.js)에서 연결한다. **R2 에는 다시 올리지 않는다**(수호: 「다시 r2에 올리는 일이 없어야해」): 연결하지 않았거나 9.5GB 가 차면 서버가 올리기를 거절한다. 그때는 다른 곳에 넣지 말고 수호에게 알린다. 올리는 방법은 그대로다. 한 편은 95MB 아래로(crf 24, preset medium 이면 6분에 40MB 안팎).
- 1) 무작위 열쇠를 만들고 그 SHA-256 을 Cloudflare API 로 sooho-models 의 guest/v1/video-pass 에 적는다: {hash, until(밀리초), id:'solo-2', title, desc, dur(초), size(바이트)}
- 2) curl -X PUT -H "Authorization: Bearer 열쇠" -H 'Content-Type: video/mp4' --data-binary @파일 https://sooho-guest.hotuni.workers.dev/g/v/solo-2.mp4 → 답에 used·left(남은 공간)가 온다. 표는 한 번 쓰면 사라진다.
- 3) 대표 그림 solo9/solo-2.jpg(640px)를 저장소에 넣는다. solo9.html 은 고치지 않는다.

## 2편부터 쓰는 도구 (2026-12-28)
- eng.py 하나로 만든다. 편마다 ep/eNN.py 대본만 새로 쓴다. python3 eng.py e02 audio → python3 eng.py e02 shot(24칸 미리보기) → ./render.sh e02(두 갈래로 그려 바로 올릴 크기로) → ./key.sh e02 2(열쇠 지문·크기) → 표 적기 → ./up.sh e02 2(올리고 다시 받아 똑같은지 확인).
- 음 적기: '3.7/2b2v' = 3번 줄 7플랫 2박, b2 벤딩 온음, r2 올렸다 내리기, v 비브라토, <2 두 칸 아래서 미끄러지기, h 해머링·풀링, * 강조색. 마지막 음의 박을 마디보다 길게 적으면 다음 마디로 이어진다.
- posters.py 2 = 대표 그림. 목소리는 네 가지로 읽혀 보고 받아쓰기가 대본과 가장 가까운 것을 고른다.

## 타브 연습 영상 (2026-12-29)
- mkp.py 에 악보와 말을 적고 돌리면 ep/pNN.py 가 생긴다. python3 prac.py NN check(박자·코드 검사) → ./paud.sh NN → ./pren.sh NN → 올리기. 악보 PDF 는 python3 prac.py 파일.pdf pdf.
- 올리는 표(video-pass)는 하나뿐이다. 12번 베이스 작업과 같은 때에 올리면 서로 덮어쓴다.
- 타브 연습 31~90(91~150편)은 mkq.py 와 q1~q6.py 에 짧은 표기로 적는다. 줄이 ? 로 시작하는 마디는 배우는 사람이 채우는 빈 마디(처음 들을 때만 예가 나온다). 줄 끝의 (마디, 말)은 그 마디만 떼어 되풀이하는 구간. 주법 표시에 T(태핑)와 m(손바닥으로 막기)이 늘었다.
- 타브 연습 91~140(151~200편)은 r1~r5.py. sh(표기, 칸) 으로 Am 자리의 모양을 다른 키로 옮긴다. 영상은 2026-12-30 부터 Backblaze 에 올라간다(올리는 방법은 같다: 한 번 쓰는 표 + PUT).
