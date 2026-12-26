// 제목과 가수 가려내기 시험: 인터넷 없이, 검색 답은 적어 둔 모양으로. 실행: node tests/songname.cjs
const fs = require('fs'), path = require('path'), assert = require('assert'), N = require('../songname.js'); N.load(fs.readFileSync(path.join(__dirname, '../artists5.txt'), 'utf8')); assert(N.count() > 20000);
const none = [async () => []], dead = [async () => { throw new Error('끊김'); }], hits = L => [async () => L.map(([title, artist, dur]) => ({ title, artist, dur: dur || 0 }))], is = async (raw, title, artist, seek = none, tag = '', dur = 0) => { const r = await N.find(raw, tag, dur, seek); assert.deepStrictEqual([r.title, r.artist], [title, artist], raw); return r; };
(async () => {
  await is('[MV] 한로로 (HANRORO) - 입춘 (Let Me Love My Youth)', '입춘', '한로로'); await is('소연 (SOYEON) - 퇴사할게여 (Narr. 기안84) [가사_Lyrics]', '퇴사할게여', '소연'); await is('Sixpence None The Richer - Kiss Me (Lyrics) 0', 'Kiss Me', 'Sixpence None the Richer');
  await is("oasis - Don't Look Back In Anger (한글 가사 해석)", "Don't Look Back In Anger", 'Oasis'); await is('오아시스 - Supersonic', 'Supersonic', 'Oasis'); await is('윤도현밴드 - 사랑했나봐', '사랑했나봐', '윤도현밴드'); await is('기대어 앉은 오후에는 - 김광석', '기대어 앉은 오후에는', '김광석'); await is('Yellow - Coldplay (Official Video)', 'Yellow', 'Coldplay');
  await is("아이유 'Love wins all' MV", 'Love wins all', '아이유'); await is('뭐라할까 - 브리즈', '뭐라할까', '브리즈', hits([['뭐라할까', '브리즈']])); await is('YB 나는 나비', '나는 나비', 'YB', hits([['A Flying Butterfly', 'YB']]));
  // 모르면 비워 두고 후보만, 인터넷이 끊겨도 멈추지 않는다
  let r = await is('뭐라할까 - 브리즈', '뭐라할까 - 브리즈', '', dead); assert(r.off && r.more.some(m => m.title === '뭐라할까' && m.artist === '브리즈')); await is('합주 녹음 3', '합주 녹음 3', ''); await is('비 오는 날', '비 오는 날', '');
  // 제목만 있으면 길이까지 맞는 가수가 하나뿐일 때만
  const L = [['Kiss Me', 'Sixpence None the Richer', 208], ['Kiss Me', 'Ed Sheeran', 280]]; await is('Kiss Me', 'Kiss Me', 'Ed Sheeran', hits(L), '', 281); r = await is('Kiss Me', 'Kiss Me', '', hits(L), '', 100); assert.strictEqual(r.more.length, 2);
  await is('밤편지', '밤편지', '아이유', none, 'IU'); await is('Creep', 'Creep', 'Radiohead', none, '라디오헤드'); assert(/오아시스/.test(N.also('Oasis'))); N.learn('민수네밴드'); await is('민수네밴드 - 여름', '여름', '민수네밴드');
  await is('그대 향한 그리움을 이젠 내게-Db major-72bpm-442hz', '그대 향한 그리움을 이젠 내게', ''); await is('Oasis - Wonderwall-F# minor-87bpm-440hz (1)', 'Wonderwall', 'Oasis'); assert.deepStrictEqual(N.mark('노래-Bb minor-120.5bpm-440hz'), { title: '노래', key: 'Bbm', bpm: 120.5, hz: 440 }); assert.strictEqual(N.mark('A minor 노래'), null);
  console.log('제목과 가수 시험 통과');
})().catch(e => { console.error(e); process.exit(1); });
