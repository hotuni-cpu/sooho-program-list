# FLOW 8 드라이브 엔진

기존 도우미의 bass_fx.Service가 같은 스레드에서 플러그인을 열고 닫는다. 듣기와 녹음 중에도 엔진과 NAM 음색을 변경할 수 있다. 새 엔진을 준비한 뒤 50ms 동안 두 출력을 교차 전환한다. 입력 채널 변경 시에는 듣기를 먼저 끈다. 선택과 세부 값은 해당 브라우저에 저장한다. 기본 페달은 별도 플러그인 없이 사용할 수 있다. 외부 엔진을 선택하면 기존 오버드라이브와 디스토션은 우회한다. 헤드폰과 녹음은 같은 처리 결과를 받는다.

## Windows x64 재현

도우미 폴더에 bass_fx.py, bass_dsp.dll과 아래 두 하위 폴더를 둔다. 기본 DSP는 build-pedal.ps1로 빌드한다. 새 모듈은 PC에 로컬로 설치하며 웹 서버에 모델 파일이나 사용자 소리는 전송하지 않는다.

- flow-libs 폴더에 Python 3.12용 [Pedalboard 0.9.26](https://github.com/spotify/pedalboard) 호스트를 설치한다. 예시 명령은 `python -m pip install --target flow-libs --no-deps pedalboard==0.9.26`이다. 도우미 Python에 NumPy와 sounddevice ASIO가 필요하다.
- flow-models 폴더에 [Obsidian B7000 v1.0.4](https://github.com/tehguitarist/Obsidian-B7000/releases/tag/v1.0.4)의 Windows ZIP을 풀어 Obsidian-B7000.vst3 폴더를 유지한다. ZIP의 SHA256은 32AC7CC433A1329126A6324A4E5B5B2BD1CA3F7C37D0F945701A6D0A7F4CC50C이다. B7000은 AGPLv3, Pedalboard는 GPLv3이며 별도 설치한다.
- [NeuralAmpModelerCore v0.6.2](https://github.com/sdatkinson/NeuralAmpModelerCore/tree/v0.6.2) 소스와 고정된 Dependencies/eigen 서브모듈을 준비한다. 소스 폴더에서 아래 PowerShell 명령으로 Zig 0.14.1을 사용해 빌드한다. flow_nam.cpp는 상위 폴더에 둔다.

```powershell
$files=(Get-ChildItem NAM -Recurse -Filter '*.cpp').FullName
zig c++ -std=c++17 -O2 -DNDEBUG -DNAM_SAMPLE_FLOAT -DNOMINMAX -DWIN32_LEAN_AND_MEAN -I./NAM -I./Dependencies/eigen -I./Dependencies/nlohmann -shared -s ../flow_nam.cpp $files -o ../flow_nam.dll
```

flow_nam.dll과 NAM의 MIT LICENSE를 flow-models에 두고 example_models/lstm.nam을 Microtubes.nam으로 복사한다. 이 모델은 Steve가 만든 베이스 클린 예제다.

## 음색 출처

[Sean Snaider, BellyDSP 모델 및 사용 조건](https://raw.githubusercontent.com/SeanSnaider/BellyDSP/6100f85509d9cb4f4e352b0f6551c9857bd09c85/content/README.md) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). 실제 앰프를 직접 녹음한 캡처가 아닌 앰프 시뮬레이션을 학습한 모델이다. 아래 파일은 수정 없이 content/models/각 앰프명 폴더에서 flow-models로 복사한다.

- Glass, gain 5.nam
- Lantern, gain 5.nam
- Ember, gain 5.nam
- Ember, gain 7.5.nam
- Forge, gain 5.nam
- Monolith, gain 7.5.nam

Vintage 4×12 캐비닛 IR은 같은 배포본의 content/irs/Vintage 4x12/Vintage 4x12, dynamic, lower.wav이다. Bastian Karschewski (Jester Dyne Productions), CC0. vintage.wav로 복사하며 처리 시 앞 1024샘플에 페이드와 정규화를 적용한다. 베이스 클린에서는 캐비닛을 우회한다.

`python -B tests/flow_engines.py "D:/AI/AI helper/flow-models"`는 오디오 장치를 열지 않고 설치된 엔진의 출력과 녹음, 전환을 검증한다.
