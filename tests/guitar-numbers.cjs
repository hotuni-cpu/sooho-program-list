// node tests/guitar-numbers.cjs — 찍힌 마디 번호가 건너뛰면 그 자리를 비운다
const assert=require('node:assert/strict');
require('../tabscan.js');
const row=(n,bars=4)=>({bars:Array(bars-1).fill(0),number:n==null?null:[...String(n)].map(c=>Array.from({length:10},(_,k)=>k===+c?.95:.6))});
const run=list=>TabScan.numberRows(list).map(r=>[r.first,r.missing||0]);
assert.deepEqual(run([row(null,5),row(6),row(10),row(18),row(22),row(26)]),[[1,0],[6,0],[10,0],[18,4],[22,0],[26,0]]);
assert.deepEqual(run([row(null,5),row(6),row(null),row(14),row(18)]),[[1,0],[6,0],[10,0],[14,0],[18,0]]);
// 한 줄만 잘못 읽은 것으로는 비우지 않는다
assert.deepEqual(run([row(null,5),row(6),row(40),row(14),row(18)]).map(x=>x[1]),[0,0,0,0,0]);
// 번호가 없는 악보는 전과 같다
assert.deepEqual(run([row(null),row(null),row(null)]),[[1,0],[5,0],[9,0]]);
// 흐려서 번호가 서로 안 맞으면 비우지 않는다
const vague=n=>({...row(n),number:[7,3].map(c=>Array.from({length:10},(_,k)=>k===c?.8:.78))});
assert.ok(run([row(null,5),vague(6),vague(10),vague(18),vague(22)]).every(x=>!x[1]));
// 쉬는 오선 줄은 두 번째 타브가 아니다(두 마디가 한 마디로 합쳐지던 원인)
const tab={top:200,bot:300},rest={top:400,bot:450,restOnly:true},nb=(top,bot)=>({top,bot});
assert.equal(TabScan.partLayout([{staves:[tab,rest],noteBeat:{systems:[nb(100,140)]}}]).multi,false);
assert.match(require('node:fs').readFileSync(require.resolve('../viewer.html'),'utf8'),/onParts: !input\[0\]\?\._guitarRows && /);
console.log('PASS 찍힌 마디 번호와 빈자리');

const bass={top:260,bot:320,lines:[260,280,300,320]};
const staff=[nb(80,120),nb(170,210)];
const pair=TabScan.partLayout([{staves:[bass],noteBeat:{systems:staff}}]);
assert.equal(pair.bassMelody,true);
assert.equal(pair.systems[0].nb,staff[0]);
assert.equal(pair.tabParts,1);
assert(!TabScan.partLayout([{staves:[bass],noteBeat:{systems:staff.slice(1)}}]).multi);
assert(!TabScan.partLayout([{staves:[{...bass,lines:Array(6)}],noteBeat:{systems:staff}}]).bassMelody);
