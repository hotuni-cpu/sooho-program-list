# 수호 PC 도우미 (sooho-helper.py)

깃허브 버전 1번 뷰어가 클로드 데스크톱 앱 없이 이 PC 에서 homr(멜로디 읽기)·ffmpeg 녹음·녹음 파일 저장을 하게 해 주는 작은 프로그램 (2026-12-16, 할 일 ⑤).

- 켜기: `sooho-helper.py` 를 두 번 누름(파이썬 기본 부품만 씀). 켜지면 뷰어가 열리며 열쇠를 넘겨받는다. 검은 창을 닫으면 꺼진다.
- 처음 한 번 크롬(브레이브)이 「이 기기의 다른 앱에 접근」 허락을 묻는다 → 허용.
- 지키는 것: 127.0.0.1 에서만 · 수호 깃허브 사이트(Origin)에서만 · 열쇠(~/.sooho/helper-token)가 맞을 때만.
- 뷰어 쪽: `pchelper.js` 의 `SoohoPC.desktop()` 이 클로드 desktop 기능과 같은 모양(fs·os·childProcess·shell·permissions)을 돌려준다. viewer 의 HOMR·녹음 desk() 가 클로드 밖에서 이것을 쓴다.
- 시험(이 작업 환경): `HOME=/tmp/hh python3 sooho-helper.py --quiet` + 크롬은 `--disable-features=LocalNetworkAccessChecks`(시험에서만).
- 저절로 켜기(12-16 수호 2번 「주소 연결」): 한 번 켜면 윈도에 `sooho-helper:` 주소를 등록(HKCU\Software\Classes\sooho-helper → pythonw 로 창 없이 --quiet). 열쇠가 있는 윈도 브라우저에서 목록·뷰어를 열 때 도우미가 꺼져 있으면 pchelper.js 가 그 주소를 부른다(안 되면 화면을 처음 누를 때 한 번 더). 파일을 옮기면 옮긴 곳에서 한 번 두 번 누르면 다시 등록.
