한국어 띄어쓰기 엔진 모델 (spacer.js 가 씀)

출처: quickspacer 1.0.4 — https://github.com/cosmoquester/quickspacer
허락: MIT License, Copyright (c) 2022 ParkSangJun (아래 전문)

만든 법 (2026-12-12, Claude):
 1. 저장소의 tfjs_models/model1~3 (TensorFlow.js 그래프 모델) 에서 가중치만 꺼냄
    — 글자 사전 표(4250×64/128) 다음에 합성곱(판, 치우침) 차례로 float32 한 줄 (spacer.js 의 ARCH 순서)
 2. node tools/pack-bin.js spacerN.f32 spacer-model spacerN 14  (gzip → base64 글 조각)
 3. vocab.txt = 패키지의 quickspacer/resources/vocab.txt (줄 번호 = 글자 번호, 1 = 모르는 글자)
 뷰어는 model3(가장 정확, 약 9MB)을 쓴다. 1·2 는 가벼운 대신 덜 맞음(시험: 「그래 이 팔청춘 어 때 요」).

MIT License

Copyright (c) 2022 ParkSangJun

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
