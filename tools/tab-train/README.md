# 기타 타브 읽기 가르치기
- `tabgen.py` 무작위로 지은 연습 악보와 정답을 그린다(실제 곡 없음). `python tabgen.py` → `/tmp/gen.png`
- `train.py` 공개 모델 guitar-tab-omr 를 이어 가르친다. 끊기면 `last.pt` 에서 잇는다.
- `train.ipynb` 코랩에서 ▶ 하나로 돌린다.
- 빗금은 `N_S7_F12`, 꾸밈음은 `NTECH_HARMONIC_SEMI` 이름을 빌려 쓴다. 읽은 뒤 빗금은 앞 화음으로 푼다.
- 수호가 고친 악보와 시험 곡은 학습에 넣지 않는다.
- 바탕 모델은 이용 조건이 분명하지 않다. 만든 사람의 허락 전에는 앱에 넣지 않는다.
