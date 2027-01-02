# Study4 비공개 전송

공유 Worker와 분리된 전용 서비스다. 이 폴더에서만 배포한다.
공개 도메인과 r2.dev가 꺼진 새 전용 버킷 sooho-study4-private을 사용한다.
공유 버킷, 기존 Worker 라우트, 기존 관리자 키를 사용하지 않는다.

1. 전용 계정에서 wrangler r2 bucket create sooho-study4-private 을 실행하고 공개 접근이 차단됐는지 확인한다.
2. wrangler deploy 후 wrangler secret put STUDY4_TOKEN 으로 32바이트 이상의 무작위 비밀을 대화형 입력한다. 설정 전에는 503만 반환한다.
3. PC와 승인된 예약 실행 환경에 SOOHO_STUDY4_ORIGIN과 SOOHO_STUDY4_TOKEN을 비밀 저장소를 통해 제공한다. 키를 프롬프트, 저장소, 실행 인수에 남기지 않는다.
4. 저장소 루트에서 python pc-helper/study4_bridge.py check 로 인증된 목록을 확인한다.
5. python pc-helper/study4_bridge.py inspect --archive A 로 score4.BASE 안의 적격 쌍을 확인한다. 수신 증빙 없는 과거 자료는 독립 검증된 --approved-legacy 파일이 필요하다. 자동 승인하지 않는다.
6. 승인된 전송 검증에만 python pc-helper/study4_bridge.py publish-one --archive A --id ID 를 사용한다. inspect 때 사용한 추가 증빙 인수도 동일하게 준다. 반환된 pair/ 뒤의 해시는 자료 ID와 다르다.
7. 예약 환경에서는 python pc-helper/study4_exchange.py list pair 로 목록을 얻고 python pc-helper/study4_bridge.py download --id HASH --dest D 로 검증한다. D는 공개 저장소 밖의 새 비공개 절대 경로다. 실패한 디렉터리는 사용하지 않는다. verified가 true인 경우에만 두 파일의 해시가 일치한다.
8. 정규 자습과 결과 전송은 기존 pc-helper/STUDY4.md 절차를 유지한다. 별도 예약이나 원격 실행 명령은 없다.
