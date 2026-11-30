stems-ort — 음원 분리 엔진(stems.js)이 쓰는 신경망 실행 부품

onnxruntime-web 1.23.0 (Microsoft, MIT License) 의 dist 폴더에서 가져온 파일입니다.
  ort.min.js                        = ort.webgpu.min.js (그래픽 가속 WebGPU 용 묶음)
  ort.wasm.min.js                   = CPU(WASM) 용 묶음
  ort-wasm-simd-threaded.mjs        = CPU 용 로더
  ort-wasm-simd-threaded.jsep.mjs   = 그래픽 가속 용 로더
  ort-wasm.json + ort-wasm.00.txt   = ort-wasm-simd-threaded.wasm      (gzip → base64 글 조각)
  ort-jsep.json + ort-jsep.00.txt   = ort-wasm-simd-threaded.jsep.wasm (gzip → base64 글 조각)

wasm 파일은 claude.ai 아티팩트가 그 형식을 받지 않아 `node tools/pack-bin.js <파일> stems-ort <이름>` 으로 싸 두었고,
stems.js 의 loadPacked 가 풀어서 일꾼(stems-worker.js)에 넘깁니다. 버전을 올릴 때는 여섯 가지를 같은 버전에서 함께 바꿉니다.

분리 모델(htdemucs.onnx)은 여기에 없습니다. Meta 의 HTDemucs 가중치는 개인·연구용으로만 쓸 수 있어 공개 저장소에 넣지 않고,
수호의 claude.ai 아티팩트의 stems-model/ 에만 같은 방식(조각)으로 올려 둡니다. 저장소(.gitignore)에서 stems-model 은 빠져 있습니다.
