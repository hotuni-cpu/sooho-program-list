베이스 소리 더 넣기 (2026-12-07) — 1번 뷰어의 「악기 고르기」에 나오는 베이스 소리 98가지 (묶음 51개)

파일: <이름>.txt = 작은 SoundFont(SF3) 하나를 base64 로 적은 글 파일. 뷰어는 고른 소리의 파일만 받아 연주기에 덧붙인다(viewer.html 의 BASS_MORE·bmFetch·bmEnsure).
번호: 고르는 번호 3000 + 묶음 순서×8 + 변형(0 원래 소리, 1·2 = 둥글게·뮤트). 뱅크 = 10 + 묶음 순서, 프로그램 = 32 + 변형.
변형: 같은 녹음에 값만 바꾼 것 — 둥글게(저역 통과 약 630Hz), 뮤트(빨리 사그라들게 + 조금 어둡게). 녹음은 같이 쓴다.
크기: 소리마다 같은 악보를 만들어 크기를 재서(gains.json) 비슷하게 맞췄다.

출처와 사용 허락 (묶음 이름 앞글자)
- pasta-*  Karoryfer Samples 「Pastabass」 (Squier Bass VI, 녹음 spacecoyote · 편집 D. Smolken) — CC0. github.com/sfzinstruments/karoryfer.pastabass
- growl-*  Karoryfer Samples 「Growlybass」 (Squier Jazz Bass) — CC0. github.com/sfzinstruments/karoryfer.growlybass
- meat-*   Karoryfer Samples 「Meatbass」 (콘트라베이스) — CC0. github.com/sfzinstruments/karoryfer.meatbass
- smol-*   D. Smolken 「1958 Otto Rubner double bass」 — CC0. github.com/sfzinstruments/dsmolken.double-bass
- vsco-*   Versilian Studios 「VSCO 2 Community Edition」 (Solo Contrabass) — CC0. github.com/sgossner/VSCO-2-CE
- ms-*     MuseScore_General (FluidR3Mono 를 바탕으로 한 것, npm @librescore/sf3) — MIT
- gu-*     GeneralUser GS 1.471 (S. Christian Collins, npm generaluser) — 자유 사용 허락(GeneralUser GS License v2.0)
- tj-*     tonejs-instruments 일렉 베이스 (npm tonejs-instrument-bass-electric-mp3) — MIT
- mk-*     Musyng Kite SoundFont 를 음마다 녹음한 것 (github.com/gleitz/midi-js-soundfonts) — CC BY-SA 3.0
- fb-*     FatBoy SoundFont 를 음마다 녹음한 것 (github.com/gleitz/midi-js-soundfonts) — CC BY-SA 3.0
  ※ mk-*, fb-* 파일은 CC BY-SA 3.0 을 따른다(출처 표시, 고친 것도 같은 조건으로). 음을 골라 자르고 크기를 맞춰 SF3 로 다시 싼 것이다.

다시 만드는 법 (tools/bass-more/)
1) 재료 받기: npm pack generaluser @librescore/sf3 tonejs-instrument-bass-electric-mp3 → gu/ ms/ tj/ 에 풀기. gleitz 의 <글꼴>/<악기>-mp3.js → gz/<글꼴>.<악기>.js.
   sfz 묶음은 git clone --filter=blob:none --no-checkout 로 이름만 받은 뒤 python3 fetch.py (필요한 음만 raw 로 받음 → sfz/)
2) python3 build.py  → out/<이름>.sf3, out/list.json(뷰어의 BASS_MORE 표)
3) node vchk.mjs out/*.sf3  → alphaTab 이 프리셋을 읽는지(프리셋 수가 -1 이면 못 읽음)
4) base64 -w0 out/<이름>.sf3 > bass-more/<이름>.txt

배운 것 (꼭 지킬 것)
- SF2 의 샘플 조각(smpl) 길이가 홀수면 alphaTab 이 그 뒤를 못 읽어 프리셋이 하나도 안 생긴다(소리 안 남) → 짝수로 맞춘다(mk.write).
- alphaTab 은 미디에 나오는 프로그램 번호의 프리셋만 읽는다 → 소리 묶음을 덧붙인 뒤에는 미디를 다시 만들어야 그 소리로 난다(bmEnsureSoon).
- 음마다 녹음 파일의 이름이 실제보다 한 옥타브 높게 적힌 묶음이 있다(pasta, growl) → 음높이를 재서(자기 닮음) 묶음 전체를 옮긴다(build.py notes_set).
- 한 주기를 되풀이하는 짧은 신스 파형은 Vorbis 로 줄이지 않는다(파형과 이음매가 망가짐) → 12000표본보다 짧으면 그대로 넣는다.
- 크기를 키울 때는 initialAttenuation 을 음수로(alphaTab 은 받아 준다).
