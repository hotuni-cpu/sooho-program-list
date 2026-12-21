import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';

class MemoryStorage {
  constructor(){ this.map=new Map(); }
  get length(){ return this.map.size; }
  key(i){ return [...this.map.keys()][i] ?? null; }
  getItem(k){ return this.map.has(k)?this.map.get(k):null; }
  setItem(k,v){ this.map.set(k,String(v)); }
  removeItem(k){ this.map.delete(k); }
}

const owner=[
  {id:'1'.repeat(64),at:'2026-12-21T03:00:00Z'},
  {id:'2'.repeat(64),at:'2026-12-21T02:00:00Z'},
  {id:'3'.repeat(64),at:'2026-12-21T01:00:00Z'}
];
const review=[
  {id:'a'.repeat(64),at:'2026-12-21T03:00:00Z',parent:owner[2].id,parentKind:'owner'},
  {id:'b'.repeat(64),at:'2026-12-21T02:00:00Z',parent:owner[1].id,parentKind:'owner'}
];
const verdict=[
  {id:'c'.repeat(64),at:'2026-12-21T03:00:00Z',parent:owner[2].id,parentKind:'owner'}
];
const pages={owner,review,verdict};
const root={
  crypto:webcrypto,
  localStorage:new MemoryStorage(),
  navigator:{onLine:true},
  AbortSignal,
  TextEncoder,
  clearTimeout(){},
  setTimeout(){ return 1; },
  addEventListener(){},
  async fetch(url){
    const kind=new URL(url).pathname.split('/').filter(Boolean).at(-1);
    return {ok:true,async json(){return {items:pages[kind]||[],cursor:null};}};
  }
};
root.globalThis=root;
vm.createContext(root);
vm.runInContext(fs.readFileSync(new URL('../music-study.js',import.meta.url),'utf8'),root);
const client=root.SoohoStudy.client({key:()=> 'owner-key',owner:()=>true});
assert.equal(await client.start(),true);
const queue=await client.ownerQueue();
assert.equal(JSON.stringify(queue.map(x=>x.id)),JSON.stringify(owner.map(x=>x.id)),'미검수부터 정렬');
assert.equal(JSON.stringify([...queue[0].sourceKinds]),JSON.stringify(['owner-confirmed','ai-review-pending','private-lab-pending']));
assert.equal(JSON.stringify([...queue[1].sourceKinds]),JSON.stringify(['owner-confirmed','ai-review','private-lab-pending']));
assert.equal(JSON.stringify([...queue[2].sourceKinds]),JSON.stringify(['owner-confirmed','ai-review','private-lab-verdict']));
assert.equal(queue[0].reviewState,'pending');
assert.equal(queue[2].verdictState,'linked');

const html=fs.readFileSync(new URL('../admin/gpt-review.html',import.meta.url),'utf8');
const match=html.match(/function verdictText\(d\)\{[\s\S]*?\n\}/);
assert.ok(match,'연구실 판정 표시 함수');
const display={txt:x=>String(x||'')};
vm.createContext(display);
vm.runInContext(match[0],display);
assert.match(display.verdictText({category:'objective',confirmed:true,reason:'근거'}),/^반복 인식 오류 확정/);
assert.match(display.verdictText({category:'preference',confirmed:true,reason:'선택'}),/^개인 취향 확정/);
assert.match(display.verdictText({category:'uncertain',confirmed:false,reason:'원본 없음'}),/^판단 보류/);
for(const label of ['출처 수호 확정','출처 AI 검수','출처 비공개 연구실','출처 ChatGPT 자습 · 정답 학습 제외'])
  assert.ok(html.includes(label),label);
console.log('music-study-source-link-check PASS · owner 3 · AI 2 · lab 1 · study label 1');
