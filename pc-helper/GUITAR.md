# 기타 전용 분리 시험

Windows에서 수호 PC 도우미를 연결하고 일반 모드에서 기존 분리본을 연다. 원곡을 연결하고 재생을 멈춘 뒤 「기타 전용 분리 (PC)」를 누른다. 기본 기타가 없는 곡은 먼저 6악기 재분리를 해야 두 기타를 비교할 수 있다. 선택은 이 브라우저의 이 곡에만 저장된다. 공유와 합주는 기본 분리본을 사용한다.

- D:/AI/sooho-program-list/pc-helper/guitar_roformer.py 및 사용자별 Python312, NumPy, PyTorch CPU 필요
- https://huggingface.co/becruily/mel-band-roformer-guitar 에서 받은 가중치는 저장소에 포함하지 않는다. D:/AI/sooho-models/becruily_guitar.ckpt에 설치한다. SHA256은 83472bbf125774af5282d2e0b86df89eaf2dd45e8a4ec8d68e820ebf3e42a83c
- 최대 30분, 44.1kHz 스테레오 PCM을 jobs 폴더에서 처리한다. 정상 종료 시 임시 파일을 지우며 강제 종료 시 남을 수 있다. CPU로 곡 길이 이상 걸릴 수 있다.
- node tests/guitar-lab-check.cjs 는 모의 PC와 브라우저 저장·선택·복원을 검사한다.
