# 1번 뷰어 옵션 표 (고정 규칙)

2026-12-25 16:18 수호가 정함. **옵션을 새로 만들거나 옮길 때는 이 표부터 보고, 바꾸면 이 표도 같이 고친다. 표에 없는 옵션은 마음대로 정하지 말고 수호에게 묻는다.**

## 악보 옵션 — 악보에 담겨 같이 올라간다
「✅ 수정 완료」 때 악보와 같이 올라간다. 하나라도 바뀌면 새 버전(`optAt`)이고, 버전이 다르면 받는 기기는 무조건 새 값을 받는다(받는 기기에서 바꿔 둔 값도 덮는다).

| 옵션 | 저장 이름 |
|---|---|
| 음표 크기, 음표 머리 크기 | gpv.noteSize, gpv.headScale |
| 타브 숫자 크기·굵기·간격, 타브 줄 폭 | gpv.tabSize, gpv.tabWeight, gpv.tabW, gpv.tabGap |
| 가사 글꼴·크기·굵기·색 | gpv.lyricFont, gpv.lyricSize, gpv.lyricWeight, gpv.lyricW, gpv.lyScale, gpv.lyColor |
| 계이름 크기·굵기 | gpv.solfaSize, gpv.solfaWeight |
| 코드 글꼴·크기·굵기·가로 길이·색 | gpv.chordFont, gpv.chordSize, gpv.chordWeight, gpv.chordWidth, gpv.chordColor |
| 음표 꼬리 길이·방향, 날개 크기, 점 자리 | gpv.stemLen, gpv.tabStemDir, gpv.flagSize, gpv.dotAt |
| 음표 기둥 침범, 숫자와 음표 사이 거리 | gpv.stemIn, gpv.stemGap, gpv.stemNone |
| 2단 악보의 타브 꼬리 | gpv.tab2Rhythm |
| 악보 보기 (2단·1단 타브·1단 오선) | gpv.staves |
| 마디 길이, 한 줄에 마디 수 | gpv.barLengthPct, gpv.barsMode |
| 계이름·가사·숫자 자리 미세 조정 | gpv.saveSolfaDy2, gpv.saveLyDy, gpv.saveDigitDy |
| 박자 위치 지키기 | gpv.beatKeep |
| 트랙 악기 음원(드럼 세트 포함), 트랙 EQ·FX | opts.sound.tracks, opts.sound.tones |
| └ 일렉기타별 클린(아치톱 픽업 실제 녹음)·디스토션(팻보이) 기본값과 마디별 세부 음색. 악보 지시어는 다음 지시까지 유지 | opts.sound.tracks[].guitarTones, GP FreeText |
| └ 새 곡의 기본 소리: 일렉기타 디스토션 · 팻보이, 통기타 마틴 스틸, 보컬 오보에, 베이스 일렉 베이스 피크(실제 녹음), 드럼 09 · 네이키드 록 — 수호 18:43 | instDefault, savedKit |
| └ 드럼 세트: 처음은 09 · 네이키드 록, 곡마다 하나를 기억(같은 곡의 드럼·베이스 파일, 모든 파트가 같은 드럼) — 수호 18:41 | gpv.songDrum.v1 |
| 조옮김·카포·옥타버 | opts.sound.trn |

## 개인 옵션 (모든 악보 공통) — 올리지도 받지도 않는다

| 옵션 | 정한 사람 |
|---|---|
| 좌우 여백 | 수호 16:18 |
| 악보 크기 (한 줄 켬 gpv.scoreZoomHz, 끔 gpv.scoreZoomPage). 기기 화면 종류별로 각각 기억하며, 처음은 기존 gpv.scoreZoom 값 또는 100% | 수호 2026-12-26 |
| 트랙 볼륨, 트랙 M(끄기)·S(혼자 듣기) | 수호 16:18 |
| 계이름 켜기/끄기 | 수호 16:18 |
| 내 악기, 모든 파트 보기, 악보 한 줄로 | 수호 16:18 |
| 가사 켜기/끄기, 글자 선명하게, 커서 모양, 보기(흐르기·페이지) | 제안대로 — 수호 확인 전 |
| 코드 보기(악보대로·계이름대로), 이은 음의 숫자 | 전부터 개인 — 수호 확인 전 |
| 화면 버전, 핸드폰 크기, 가볍게 그리기·실행 | 기기 설정 |
| 전체 볼륨, 소리 키우기, 들을 소리 | 기기 설정 |
| 메트로놈, 카운트인, 반복, 블루투스 싱크, 녹음·마이크 | 기기 설정 |

## 개인 옵션 (악보마다)
지금은 없음.

## 고정

| 옵션 | 값 | 바꿀 수 있는 사람 |
|---|---|---|
| 빠르기 | 악보대로 | 관리자만 (클로드 버전, 또는 공유악보에 관리자 암호를 넣은 기기) |

녹음·합주 때 잠깐 음원대로 재생하는 동작은 그대로다.

## 싱크
옵션이 아니다. 「✅ 싱크 완료」를 눌러야만 저장되고 따로 올라간다. 「수정 완료」에는 싱크를 담지 않는다.

- 기기별 gpv.cleanPicks.v1은 직접 선택한 클린 음색의 횟수만 집계한다. 곡 설정이 없으면 최다 선택 음색, 기록이 없으면 아치톱 픽업 실제 녹음을 사용한다. 공유할 때는 결정된 음색을 담는다.
