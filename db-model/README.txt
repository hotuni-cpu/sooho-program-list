「첫 박자 찾기」 엔진(downbeat.js · downbeat-worker.js)이 쓰는 모델.
- 모델: Beat This! 의 작은 모델 small0 (약 210만 매개변수) — 음악을 듣고 0.02초마다 「박」·「마디 첫 박」 점수를 낸다.
  논문: F. Foscarin, J. Schlüter, G. Widmer, "Beat this! Accurate beat tracking without DBN postprocessing", ISMIR 2024.
- 출처: https://github.com/CPJKU/beat_this — 코드와 공개된 가중치 모두 MIT License.
  ONNX 로 바꾼 파일은 https://github.com/seutje/beatcutter 의 public/models/beatthis-small0.onnx (입력 log_mel [1, 시간, 128] → 출력 [1, 시간, 2]) 를 그대로 가져옴.
  sha256 a35cc4eb20e7e653b3eae7d7e873494bf3bbd60d2a8714936e9223f69d91dd92 (10,556,103 바이트)
- 크기를 줄이려고 큰 가중치(210만 개)만 float16 으로 적고 바로 뒤에 float32 로 되돌리는 Cast 를 넣었다(계산은 그대로 float32). 줄인 파일 sha256 098d86afbb832b6cbc8f446a94e3a72fa6d8ef857d48a128578690e2487af2ad (6,374,583 바이트).
  줄이기 전과 견줌(진짜 음원 2곡): 첫 박 시각은 모두 같고, 박 593개 중 1개가 0.02초 다름. (claude.ai 아티팩트는 한 판에 256MiB 까지라 줄여야 들어감)
- beat-small0.json + beat-small0.00.txt = 줄인 파일을 `node tools/pack-bin.js <파일> db-model beat-small0` 로 싼 것(gzip → base64 글 조각).
- 돌리는 부품: stems-ort/ (onnxruntime-web, CPU). 앞뒤 계산(로그 멜·30초 조각·봉우리 고르기)은 원본 코드와 같게 downbeat-worker.js 에 직접 적음.

[큰 모델 final0 — 2026-12-08 수호: 「큰 모델을 이식하자」]
- 모델: Beat This! 의 본 모델 final0 (약 2천만 매개변수, GTZAN 을 뺀 모든 자료로 학습, 씨앗 0). 같은 논문·같은 라이선스(MIT).
- ONNX 로 바꾼 파일은 https://github.com/b451c/ReaBeat 의 v2.0.0-model 배포본 beat_this_final0.onnx 를 그대로 가져옴
  (입력 input_spectrogram [1, 시간, 128] → 출력 beat, downbeat [1, 시간]). sha256 552dfc2b0d705e8eba77f75d8e4635de121d1884bf8bb6f1e4ad6c882ff5e384 (83,077,779 바이트)
- 작은 모델과 같은 방법으로 큰 가중치만 float16 으로 줄임(42,612,224 바이트). 줄이기 전과 견줌(진짜 음원 30초): 점수 차이 0.006 안, 박·첫 박 시각 모두 같음.
- beat-final0.json + beat-final0.00~03.txt = 줄인 파일을 pack-bin.js 로 싼 것.
- 견줌(진짜 음원 2곡, 2026-12-08): Kiss Me — 두 모델 모두 마디 2.40초로 고름(작은 모델은 곡 끝에 첫 박 하나를 더 냄). 범진–인사 — 둘레와 10% 넘게 다른 마디가 작은 모델 5개 → 큰 모델 2개.
  걸리는 시간(시험 PC, 일꾼 한 가닥): 3분 반 곡에 약 1분(작은 모델의 몇 배). downbeat.js 는 큰 모델을 먼저 쓰고, 못 받거나 못 돌리면 작은 모델로 한다.

MIT License

Copyright (c) 2024 Institute of Computational Perception, JKU Linz, Austria

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
