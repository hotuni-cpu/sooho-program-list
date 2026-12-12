영어 문장부호(문장 끝) 엔진 모델 (punct.js 가 씀)

출처: sherpa-onnx 의 sherpa-onnx-online-punct-en-2024-08-06 (model.int8.onnx, bpe.vocab)
  https://github.com/k2-fsa/sherpa-onnx/releases/tag/punctuation-models
  원래 모델: Edge-Punct-Casing (Jian You, Cisco Systems) — https://huggingface.co/frankyoujian/Edge-Punct-Casing
허락: Apache License 2.0 (모델·가중치·sherpa-onnx 모두)
만든 법: node tools/pack-bin.js model.int8.onnx punct-model punct-en 14 , bpe.vocab 는 그대로(조각\t점수).
앞뒤 계산은 sherpa-onnx csrc/online-punctuation-cnn-bilstm-impl.h 를 따름. 나오는 칸은 줄마다 낱말 수만큼 이어짐(시험으로 확인).
