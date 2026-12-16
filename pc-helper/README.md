# 수호 PC 도우미 (sooho-helper.py)

깃허브 버전 1번 뷰어가 클로드 데스크톱 앱 없이 이 PC 에서 homr(멜로디 읽기)·ffmpeg 녹음·녹음 파일 저장을 하게 해 주는 작은 프로그램 (2026-12-16, 할 일 ⑤).

- 켜기: `sooho-helper.py` 를 두 번 누름(파이썬 기본 부품만 씀). 켜지면 뷰어가 열리며 열쇠를 넘겨받는다. 검은 창을 닫으면 꺼진다.
- 처음 한 번 크롬(브레이브)이 「이 기기의 다른 앱에 접근」 허락을 묻는다 → 허용.
- 지키는 것: 127.0.0.1 에서만 · 수호 깃허브 사이트(Origin)에서만 · 열쇠(~/.sooho/helper-token)가 맞을 때만.
- 뷰어 쪽: `pchelper.js` 의 `SoohoPC.desktop()` 이 클로드 desktop 기능과 같은 모양(fs·os·childProcess·shell·permissions)을 돌려준다. viewer 의 HOMR·녹음 desk() 가 클로드 밖에서 이것을 쓴다.
- 시험(이 작업 환경): `HOME=/tmp/hh python3 sooho-helper.py --quiet` + 크롬은 `--disable-features=LocalNetworkAccessChecks`(시험에서만).
