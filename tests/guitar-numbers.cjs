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
console.log('PASS 찍힌 마디 번호와 빈자리');
