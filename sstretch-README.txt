「음원을 음높이 그대로 길이만 바꾸기」 엔진(sstretch.js)이 쓰는 부품.
- 부품: Signalsmith Stretch — https://signalsmith-audio.co.uk/code/stretch/ (GitHub: https://github.com/Signalsmith-Audio/signalsmith-stretch)
- 가져온 것: npm signalsmith-stretch 1.3.2 의 SignalsmithStretch.js 앞부분(1~15줄 = WASM 모듈, 고치지 않음. 변수 이름만 SStretchModule 로).
  받은 꾸러미 signalsmith-stretch-1.3.2.tgz 의 sha256 345e774c8d5f680bc0156d788ff0f3f08d47bd307a8a262a7c0d5d887b230909
- 뒷부분(AudioWorklet 용 코드)은 쓰지 않고, 「음원 시각 → 결과 시각」 열쇠를 따라 128표본씩 돌리는 코드를 직접 적었다(원본 웹 판의 process 와 같은 순서: seek → process).
- 시험(2026-12-08): 고르지 않은 박(0.55~0.65초)의 딸깍 소리를 0.6초 간격으로 옮김 → 딸깍 자리 오차 3밀리초 안, 음높이 220Hz 그대로, 실시간의 50배 속도(PC).

MIT License

Copyright (c) 2022 Geraint Luff / Signalsmith Audio Ltd.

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
