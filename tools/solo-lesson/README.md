# 9번 일렉 솔로 레슨: 교재와 동영상 만들기 (2026-12-27 수호)
- 신호: 수호가 「교재 만들어」라고 하면 다음 장의 레슨 동영상과 교재 PDF 를 만든다. 순서는 교재·동영상 먼저, 프로그램은 그다음(23:17 수호).
- script.py = 대본·시간표(영상의 원본), audio.py = 목소리와 반주, draw.py = 화면, book.py = 교재 PDF. 핵심 그림은 「말풍선 악보」(길이·높낮이·속으로 할 말).
- 준비: sherpa-onnx 의 supertonic-3(목소리 9번), tinysoundfont, cairocffi. 악기는 guitar-more/·bass-more/·drum-sets/ 의 sf3. 영상 끝에 출처를 적는다.
- 순서: python3 audio.py → python3 draw.py 0 2 와 1 2 → ffmpeg concat → python3 book.py
