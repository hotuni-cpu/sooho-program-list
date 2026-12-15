기타 소리 더 넣기 (2026-12-15) — 1번 뷰어의 「악기 고르기」 기타 묶음에 나오는 소리 50가지 (묶음 41개)

파일: <이름>.txt = 작은 SoundFont(SF3) 하나를 base64 로 적은 글 파일. 뷰어는 고른 소리의 파일만 받아 연주기에 덧붙인다(viewer.html 의 GTR_MORE·bmFetch·bmEnsure — 베이스와 같은 길).
번호: 고르는 번호 5000 + 묶음 순서×8 + 변형(0 원래 소리, 1 = 뮤트·팜뮤트). 뱅크 = 62 + 묶음 순서, 프로그램 = 24 + 변형(기타 자리 24~31).
변형: 같은 녹음에 값만 바꾼 것 — 뮤트(빨리 사그라들게 + 조금 어둡게). 녹음은 같이 쓴다.

출처와 사용 허락 (묶음 이름 앞글자)
- shiny-*  Karoryfer Samples 「Shinyguitar」 (아치톱 기타: 마이크 녹음·픽업 녹음, shiny-mix 는 둘을 반씩 섞음) — CC0. github.com/sfzinstruments/karoryfer.shinyguitar
- emily    Karoryfer Samples 「Emilyguitar」 (Epiphone, 플랫와운드 줄) — CC0. github.com/sfzinstruments/karoryfer.emilyguitar
- green-*, black-*  Karoryfer Samples 「Black And Green Guitars」 (tw = 보통 주법, st = 스타카토) — CC0. github.com/sfzinstruments/karoryfer.black-and-green-guitars
- disc-steel  Discord SFZ GM Bank 「026 Acoustic Guitar (steel)」 (Martin) — CC0. github.com/sfzinstruments/Discord-SFZ-GM-Bank
- tj-*     tonejs-instruments 기타 (npm tonejs-instrument-guitar-acoustic-mp3 · -electric-mp3 · -nylon-mp3) — MIT
- ms-*     MuseScore_General (FluidR3Mono 를 바탕으로 한 것, npm @librescore/sf3) — MIT
- gu-*     GeneralUser GS 1.471 (S. Christian Collins, npm generaluser) — 자유 사용 허락(GeneralUser GS License v2.0)
- mk-*     Musyng Kite SoundFont 를 음마다 녹음한 것 (github.com/gleitz/midi-js-soundfonts) — CC BY-SA 3.0
- fb-*     FatBoy SoundFont 를 음마다 녹음한 것 (github.com/gleitz/midi-js-soundfonts) — CC BY-SA 3.0
  ※ mk-*, fb-* 파일은 CC BY-SA 3.0 을 따른다(출처 표시, 고친 것도 같은 조건으로). 음을 골라 자르고 SF3 로 다시 싼 것이다.

못 넣은 것 (작업 환경에서 그 사이트에 닿지 못함 — 파일을 주면 같은 방법으로 넣을 수 있다):
  Unreal Instruments Standard Guitar · METAL-GTX, Carbonthief Seven String Guitar, Ax_Grinder Power Chords, SampleOddity Thrash DI, Freen in Green Distorted Guitar

다시 만드는 법 (tools/guitar-more/, tools/bass-more/ 의 mk.py·sfx.py·fetch.py 와 tools/sf2lib.py 를 같이 쓴다)
1) 재료: npm pack generaluser @librescore/sf3 tonejs-instrument-guitar-{acoustic,electric,nylon}-mp3 → gu/ ms/ tja/ tje/ tjn/ 에 풀기. gleitz 의 <글꼴>/<악기>-mp3.js → gz/<글꼴>.<악기>.js.
   sfz 묶음은 git clone --filter=blob:none --no-checkout (src_<저장소>) 뒤 python3 gfetch.py (세 음마다 하나, 가장 센 세기 한 가지만 raw 로 받음 → sfz/)
2) python3 gbuild.py → gout/<이름>.sf3, gout/list.json(뷰어의 GTR_MORE 표). 음마다 녹음은 32kHz, Vorbis 품질 4
3) base64 -w0 gout/<이름>.sf3 > guitar-more/<이름>.txt
4) 크기 맞춤(INST_GAIN): 뷰어 시험 손잡이 __gpvTest.inst.try(번호, 20000, 12) 의 lufs → 10^((-30 - lufs)/20)
