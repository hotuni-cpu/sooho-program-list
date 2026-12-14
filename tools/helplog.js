/* 도움말 기록 만들기 (12-14 20:05 수호: 「(도움말) 버튼 만들어서 지나간 채팅창 순서대로 기록해둬」)
 *   node tools/helplog.js   → ai-journal/*.md 의 제목 줄(## 날짜 … 제목)을 오래된 것부터 모아 helplog.js 로 쓴다. stamp.js 가 저절로 부른다. */
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..'), dir = path.join(root, 'ai-journal');
const out = [];
for (const f of fs.readdirSync(dir).filter(f => /^\d{4}-\d{2}\.md$/.test(f)).sort()) {
  for (const l of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) {
    const m = /^## (\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))?\s*(.*)$/.exec(l); if (!m) continue;
    out.push({ d: m[1], h: m[2] || '', t: m[3].replace(/^\[[^\]]*\]\s*/, '').trim() });
  }
}
out.sort((a, b) => (a.d + ' ' + (a.h || '00:00')) < (b.d + ' ' + (b.h || '00:00')) ? -1 : (a.d + ' ' + (a.h || '00:00')) > (b.d + ' ' + (b.h || '00:00')) ? 1 : 0);
fs.writeFileSync(path.join(root, 'helplog.js'), '/* tools/helplog.js 가 만든 파일 — 손으로 고치지 않는다 */\nwindow.SOOHO_HELPLOG = ' + JSON.stringify(out) + ';\n');
console.log('helplog.js: ' + out.length + '줄');
