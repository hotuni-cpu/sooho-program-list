# 멜로디 인식과 모델 설치

뷰어에서 사진이나 PDF를 변환하면 연결된 PC 도우미의 HOMR 결과를 먼저 사용한다. PC에서 읽지 못한 오선만 브라우저에서 처리한다. 두 엔진 모두 읽지 못하면 내장 인식 결과를 유지한다. 이미 만든 GP를 열 때는 다시 인식하지 않는다. 원본이 있는 악보는 ‘악보 새로 변환’에서 ‘원본을 다시 읽어 새로 만들기’를 선택하면 된다. 새로 변환하기 전에 직접 편집한 내용이 있으면 따로 저장해 둔다.

## 기기에서 받는 파일

- 웹 엔진은 브라우저가 Wi-Fi 연결을 명시적으로 알려 주고 데이터 절약 모드가 꺼져 있을 때만 새 파일을 받는다. 화면이 보이는 상태에서 입력이 5분 없으면 시작한다. 앱을 조작하면 미리 받기를 멈춘다. 그 전에 변환을 시작하면 기존 진행 막대를 사용해 바로 받는다.
- 브라우저가 Wi-Fi 여부를 알려 주지 않으면 아직 받지 않은 큰 파일은 자동으로 받지 않는다. 이때 PC 도우미나 내장 인식을 사용할 수 있다. 이전에 저장한 모델은 연결 방식에 관계없이 쓸 수 있다.
- [설치 목록](../homr-web/v063/models.json)에 실행 파일과 ONNX 모델 7개의 크기, SHA-256이 들어 있다. 모델만 압축 해제 후 약 190 MB다. 브라우저의 Cache API 또는 OPFS에 보관한다. 설치 중 끊기면 다음에 완료된 파일을 재사용한다. 캐시 사용이 불가능하면 내장 인식으로 돌아간다.
- 브라우저용 모델 서버에는 악보를 보내지 않는다. 기존 관리자 학습 기록 설정과 PC 도우미 설치 동의는 그대로 적용된다.

## 서버와 원본

[공유 서버의 모델 경로](../worker/homr-models.js)는 공개 배포본 5개만 제공한다. 각각 처음 요청되면 공식 배포처에서 받아 SHA-256을 지정해 R2의 전용 폴더 `sooho-models/homr/0.6.3/`에 저장한다. 내려받은 원본은 압축 그대로이며, 기기에서 정해진 ONNX 파일만 풀고 각 파일의 크기와 해시를 다시 대조한다. 업로드용 암호나 악보 파일은 받지 않는다.

- [HOMR 0.7.0](https://github.com/liebharc/homr/tree/8b5dcf7d7bdd1a47911dc0c661c573b957271eab)에서 제공한 [인코더, 디코더, 오선 분할 모델](https://github.com/liebharc/homr/releases/tag/onnx_checkpoints)
- [RapidOCR 3.9.2](https://pypi.org/project/rapidocr/3.9.2/)의 PaddleOCR 감지, 분류, 문자 인식 모델 3개
- [homr-web 타브 숫자 모델](https://github.com/jymen/homr-web/releases/tag/models-homr0.7.0)은 원본 그대로이며 [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)을 따른다. 학습 자료의 저자와 출처는 [NOTICE](../homr-web/v063/NOTICE)에 있다.

## 소스와 배포본 만들기

[homr-web 0.6.3 원본 소스](https://github.com/jymen/homr-web/tree/e0793c0a261dadb40333c7461fb88c8bfd3b18ab)는 [AGPL 3.0](../homr-web/v063/LICENSE)을 따른다. [웹 연동 코드](../tools/homr-web-client.mjs), [설치 작업자](../tools/homr-install.mjs), [실행기 빌드](../tools/build-homr-web.mjs)에서 WASM 실행기, 로컬 모델 캐시와 진행률 표시를 연결했다. 배포에 쓴 의존성은 [잠금 파일](../tools/homr-build/package-lock.json)에 있다. [기여자와 모델](../homr-web/v063/NOTICE), [제3자 이용 조건](../homr-web/v063/THIRD-PARTY.txt)도 함께 제공한다.

Node 22.12 이상과 npm을 사용한다. 명령은 저장소 루트에서 시작한다. 출력 폴더는 미리 만들지 않는다.

```sh
cd tools/homr-build
npm ci --ignore-scripts
node ../build-homr-web.mjs --r2 ./out
```

출력 파일은 뷰어의 `homr-web/v063/` 경로에 배치한다. 별도 서버에서 R2 없이 운영할 때는 unzip을 준비한 뒤 아래 명령으로 원본을 함께 넣어 배치할 수 있다.

```sh
node ../fetch-homr-models.mjs ./models
node ../build-homr-web.mjs ./models ./local-out
```
