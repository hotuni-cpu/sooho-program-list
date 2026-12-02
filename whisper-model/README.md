# 보컬 받아적기 모델

뷰어의 「🎤 가사 자동 맞추기 → 🎧 보컬 받아적기」가 쓰는 음성 받아적기 신경망입니다. 버튼을 누른 사람의 브라우저만 받아 갑니다(악보만 보는 사람은 받지 않음).

- 모델: OpenAI Whisper large-v3-turbo (MIT 라이선스, https://huggingface.co/openai/whisper-large-v3-turbo)
- ONNX 변환·4비트(q4) 양자화: onnx-community/whisper-large-v3-turbo (https://huggingface.co/onnx-community/whisper-large-v3-turbo)
- `wt-enc.*.bin`, `wt-dec.*.bin`: encoder_model_q4.onnx / decoder_model_merged_q4.onnx 를 gzip 한 뒤 45MB 씩 자른 조각 (`tools/pack-bin.js --bin`). `*.json` 에 조각 목록·원래 크기·SHA-256.
- `tokenizer.json`, `config.json`, `generation_config.json`, `preprocessor_config.json`: 위 저장소의 원본 그대로.
