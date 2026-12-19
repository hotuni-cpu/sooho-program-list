/* 수호 공유악보 예비 서버. Supabase 프로젝트 연결 뒤 이 주소만 입력한다.
   공개 프로젝트 URL만 허용한다. 암호, GH_TOKEN, service_role 키는 절대 여기에 넣지 않는다. */
globalThis.SOOHO_SUPABASE_BACKUP = {
  storage: '', // R2 직접 연결과 두 서버의 저장소 검증을 마친 뒤에만 r2로 설정한다.
  generation: '', // 이전·양쪽 서버 확인 뒤 동일한 공개 저장소 세대 ID를 넣는다. 빈 값은 기존 읽기·합주 전환만 사용.
  projectUrl: 'https://tcnfbqlrgfzjtlefjnsq.supabase.co'
};
