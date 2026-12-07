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
