7번(유튜브 악보 캡처)의 「AI로 화질 높이기」가 쓰는 모델 가중치.
- 모델: Real-ESRGAN realesr-general-x4v3 (SRVGGNetCompact, 4배 확대)
- 출처: https://github.com/xinntao/Real-ESRGAN (releases v0.2.5.0) — BSD 3-Clause License, Copyright (c) 2021, Xintao Wang
- gen.txt = 가중치를 float16 으로 줄여 base64 로 적은 것, gen.json = 층 목록(이름·모양·자리). 합성곱 가중치는 tfjs 차례(HWIO)로 바꿔 둠.
- 돌리는 코드: c7-sr.js (tfjs 로 직접 계산)
