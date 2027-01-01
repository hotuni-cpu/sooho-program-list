/* 최종 업그레이드 날짜 찍기 / 검사 — 두 버전이 생기지 않게 하는 규칙의 핵심.
 *   node tools/stamp.js viewer.html [mp3tab.html ...]   고친 프로그램의 날짜를 지금(한국 시각)으로 바꾸고, 목록(index.html) 날짜도 같이 바꾼다
 *   node tools/stamp.js --check                            각 프로그램 파일의 날짜와 목록 날짜가 같은지 검사 (다르면 실패)
 * 날짜는 프로그램 파일의 <meta name="sooho-upgrade" content="YYYY-MM-DD HH:MM"> 한 곳에만 있고, 화면 표시는 이것을 읽어 보여 준다. */
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const PROGRAMS = ['pedalboard.html', 'capture13.html', 'capture14.html', 'download11.html', 'viewer.html', 'mp3tab.html', 'score4.html', 'music5.html', 'capture7.html', 'tuner.html', 'solo9.html', 'bass12.html', 'drumpad.html'];
const META = /<meta name="sooho-upgrade" content="([^"]*)">/;
function now() {
  const d = new Date(Date.now() + 9 * 3600e3);
  const p = n => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const write = (f, s) => fs.writeFileSync(path.join(root, f), s);
function indexDate(idx, f) { const m = new RegExp("url: '" + f.replace('.', '\\.') + "'[^}]*?upgraded: '([^']*)'").exec(idx); return m && m[1]; }
const args = process.argv.slice(2);
// 공통 판독기와 지연 로딩 의존성의 캐시 키는 파일 내용으로 통일한다.
function syncReaders(check) {
  const version = file => require('crypto').createHash('sha256').update(read(file).replace(/\r\n/g,'\n')).digest('hex').slice(0,12);
  const pattern = /\b(capture13|pair-reader|capture14|capture7-core|capture7-tab|aihelp|score-v3|score-v4|tabscan|learn|notebeat|tabdraw|tabgp|upload-proof|astra-link|drum-score|score-recognition)\.js\?v=[\w.-]+/g;
  const changed=[];
  for(const file of ['index.html','tabscan.js','capture13.html','capture14.html','capture7.html','viewer.html']){
    const src=read(file);
    const updated=src.replace(pattern,(_,name)=>name+'.js?v='+version(name+'.js'));
    if(src===updated)continue;
    if(check)throw Error(file+' 공통 판독기 버전 불일치. node tools/stamp.js viewer.html capture7.html 실행 필요');
    write(file,updated);
    if(file.endsWith('.html')&&file!=='index.html')changed.push(file);
  }
  return changed;
}
if(args[0]!=='--check'&&args.some(f=>f==='capture7.html'||f==='capture13.html')){
  require('child_process').execFileSync('node',[path.join(root,'tools/make13.js')]);   // 13번 화면은 7번에서 만든다
  if(!args.includes('capture13.html'))args.push('capture13.html');
}
if(args[0]==='--check')syncReaders(true);
else if(args.some(f=>f==='capture13.html'||f==='capture14.html'||f==='viewer.html'||f==='capture7.html')){
  for(const f of syncReaders(false))if(!args.includes(f))args.push(f);
}
if (args[0] === '--check') {
  const idx = read('index.html'); let bad = 0;
  for (const f of PROGRAMS) {
    const m = META.exec(read(f)), a = m && m[1], b = indexDate(idx, f);
    const ok = a && a === b; if (!ok) bad++;
    console.log((ok ? '맞음 ' : '틀림 ') + f.padEnd(16) + ' 파일: ' + (a || '없음') + ' | 목록: ' + (b || '없음'));
  }
  process.exit(bad ? 1 : 0);
}
if (!args.length) { console.log('사용: node tools/stamp.js 프로그램.html ... | --check'); process.exit(1); }
const t = now(); let idx = read('index.html');
for (const f of args) {
  if (!PROGRAMS.includes(f)) { console.log('모르는 프로그램: ' + f); process.exit(1); }
  let s = read(f);
  if (!META.test(s)) { console.log(f + ' 에 날짜 칸(meta sooho-upgrade)이 없어요'); process.exit(1); }
  write(f, s.replace(META, `<meta name="sooho-upgrade" content="${t}">`));
  idx = idx.replace(new RegExp("(url: '" + f.replace('.', '\\.') + "'[^}]*?upgraded: ')[^']*(')"), '$1' + t + '$2');
  console.log(f + ' -> ' + t);
}
write('index.html', idx);
try { require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'helplog.js')], { stdio: 'inherit' }); } catch (e) { console.log('helplog 실패: ' + e.message); }
