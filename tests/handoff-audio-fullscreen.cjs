// Local-only regression. Real GP roundtrip, silent data, no servers or credentials.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const AT=require('../alphatab-sooho.js');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name+'.html'),'utf8');
const viewer=read('viewer'),index=read('index');
function section(a,b,src=viewer){
  const i=src.indexOf(a),j=src.indexOf(b,i+1);
  assert(i>=0&&j>i,a);return src.slice(i,j);
}
function build(src,deps,out){
  return new Function(...Object.keys(deps),src+'\nreturn {'+out+'};')(...Object.values(deps));
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function runAudio(){
  const settings=new AT.Settings();
  const score=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . :4 r | r | r',settings);
  const bytes=new AT.exporter.Gp7Exporter().export(score,settings);
  const name='시험(일렉기타 1).gp',key='aud:시험(일렉기타 1)|3|1';
  const doc={name,id:'g1',gpAt:4,done:4,at:10};
  const parts=['vocals','guitar','piano','other','drums','bass'],calls=[],errors=[],cache=new Map(),stems=new Map();
  const meta={gp:true,gpName:name,gpAt:4,at:6,key,hasAudio:true,audioId:'audio1',audioHash:'a'.repeat(64),
    name:'시험.wav',sync:{pts:[0,2,4,6],off:0},stems:parts,syncAt:5,title:'시험'};
  let switched=false;
  const E={SOURCES:parts,SR:100,find:async({key})=>stems.get(key),getMix:()=>({}),
    decode:async()=>({left:new Float32Array(600)}),save:async(info,getters)=>{
      const peaks={};for(const s of parts){await getters[s]();peaks[s]=[0];}
      const m={...info,peaks};stems.set(m.key,m);return m;
    }};
  let applies=0;const S={api:{settings},curFiles:[],layoutReady:false},AUX={},WORK={},noop=()=>{};
  const env={S,AUX,WORK,AT,NE:{},ENS:{on:false},STEM:()=>E,PCF:{song:d=>d.title,file:(_a,_b,_c,f)=>f()},
    whenScoreReady:(test,fn)=>setImmediate(()=>{S.layoutReady=true;fn(test())}),projectDrumBars:noop,auxApply:()=>applies++,auxRerender:noop,
    stemLook:noop,lyRedoIfStale:noop,workDev:()=>'here',scoreFp:async()=> 'matching',
    window:{__gpvShared:{}},BOX:{get:async()=>null},LAST:{getKey:async k=>cache.get(k),putKey:async(k,v)=>{cache.set(k,v);return true}},
    shGet:async p=>{calls.push(p);if(p.endsWith('.json'))return {...meta};if(p.endsWith('.gp'))return bytes;
      if(switched){S.curFiles=[];S.fileName='changed.gp';}return new Uint8Array(100)},
    SH_STEM:Object.fromEntries(parts.map(x=>[x,x])),STEM_KO:{},DLB:{on:false},SoohoBand:{name:x=>x,is:()=>false},
    partAudio:new WeakMap(),stemClear:noop,auxLabel:noop,auxLog:noop,stpTick:noop,lockIds:()=>[],syncCopy:structuredClone,
    workBase:()=>10,savePartView:noop,lastPutNow:noop,toast:m=>errors.push(m),console:{warn:(...x)=>errors.push(x.join(' '))},
    openFiles:async files=>{S.curFiles=files;S.fileName=files[0].name;S.score=AT.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(await files[0].arrayBuffer()),settings);
      T.auxRestore(S.score,S.fileName);return true;}
  };
  const T=build('let startMenu;'+section('  function partOf(title)','  function partNorm(')+section('  function songKey(name)','  const SOUND_HOST')+
    section('  const shSongs =','  async function shCatalog')+section('  const gpRev =','\n')+
    section('  const stemRefs=new WeakMap()', '  async function sharedSound')+
    section('  function deviceRecord','  // Only seed')+section('  async function reusableSix','  async function sharedOpen')+
    section('  const workScores=new WeakMap()', '  function workSnap(')+
    section('  function auxRestore(score, fileName)','  function auxDetach()'),env,'workApply,auxRestore,repairLastVisit,lastRestored');
  async function open(){
    await T.workApply(doc);
    for(let i=0;i<100&&S.restoringSound;i++)await tick();
    assert.equal(S.restoringSound,0);
  }
  const tracks=()=>calls.filter(x=>x.includes('.s-')).length;
  await open();
  console.log('cold: stems',tracks(),'linked',!!AUX.bytes,'warnings',errors);
  assert.equal(applies,1);assert.equal(AUX.name,meta.name);assert.equal(AUX.stemKey,'six-'+meta.audioHash);
  assert.deepEqual(AUX.sync.pts,meta.sync.pts);assert.equal(tracks(),6);
  await open();assert.equal(tracks(),6);assert(AUX.bytes);console.log('PASS cache, no repeat download');
  stems.clear();await open();assert.equal(tracks(),12);assert(AUX.bytes);console.log('PASS stale cache');
  cache.clear();const src={...meta};meta.hasAudio=false;meta.sync=null;
  env.window.__gpvShared.partGroup=async()=>({anchor:{id:'g1',_m:meta},group:{audio:{id:'b1',_m:src}}});
  await open();assert(AUX.bytes);assert.equal(S.shItem.audioId,src.audioId);assert.equal(tracks(),12);
  console.log('PASS linked recording via sibling part');
  Object.assign(meta,src);cache.clear();
  WORK.cloud=doc;S.shItem=null;AUX.name='';AUX.bytes=null;meta.contentFp='different';
  T.lastRestored.add(S.curFiles[0]);await T.repairLastVisit(doc);assert(!S.shItem);
  meta.contentFp='matching';T.lastRestored.add(S.curFiles[0]);await T.repairLastVisit(doc);
  for(let i=0;i<100&&S.restoringSound;i++)await tick();
  assert.equal(AUX.name,src.name);assert.equal(S.shItem.id,doc.id);
  console.log('PASS verified old handoff, rejects fingerprint mismatch');
  cache.clear();stems.clear();switched=true;
  await open();assert(!AUX.bytes);assert(!cache.has(key));assert.deepEqual(errors,[]);
  console.log('PASS switched file ignores delayed audio');
  meta.gpAt=1;await assert.rejects(T.workApply(doc),/새 판/);
}
function emitter(){
  const events={};
  return {addEventListener(k,f){(events[k]??=new Set()).add(f)},removeEventListener(k,f){events[k]?.delete(f)},
    fire(k,obj){for(const f of events[k]||[])f(obj)},setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]},
    appendChild(){},remove(){this.removed=true},before(){},classList:{contains:()=>false,toggle(){}}};
}
async function screens(){
  for(const success of [false,true]){
    let requests=0,frame;
    const list=emitter(),root=emitter(),window=emitter(),doc={...emitter(),documentElement:root,body:emitter(),createElement:n=>n==='iframe'?(frame={...emitter(),contentDocument:emitter(),style:{}}):{...emitter(),style:{}}};
    window.top=window.self=window;window.screen={};
    root.requestFullscreen=()=>{requests++;if(!success)return Promise.reject(Error('denied'));doc.fullscreenElement=root;return Promise.resolve()};
    build(section('(function () {\n  var topOk;', '\n(function () {\n  var mine =',index),
      {window,screen:window.screen,document:doc,list,navigator:{userAgent:'Android'},matchMedia:q=>({matches:q==='(pointer: coarse)'}),location:{hash:''}},'');
    const ev={isTrusted:true,preventDefault(){},target:{closest:s=>s==='a.item'?{getAttribute:()=> 'viewer.html?v=1'}:null}};
    list.fire('click',ev);await tick();
    assert.equal(frame.src,'viewer.html?v=1');frame.fire('load');
    for(let n=0;n<3;n++){frame.contentDocument.fire('click',ev);await new Promise(r=>setTimeout(r,4));}
    console.log('shell',success?'allowed':'denied','requests',requests);
    assert.equal(requests,1);
  }
  let requests=0;const nodes={},$=id=>nodes[id]??=emitter(),window=emitter(),document={...emitter(),documentElement:emitter(),createElement:()=>nodes.startFull=emitter()};
  document.documentElement.requestFullscreen=()=>{requests++;return Promise.reject(Error('denied'));};
  const env={window,document,$,S:{},pcMode:()=>false,matchMedia:()=>({matches:false}),navigator:{userAgent:'Android'},
    el:{stage:emitter(),app:emitter(),btnPlay:emitter()},toast:()=>{},MutationObserver:class{observe(){}}};
  build(section('  function fsElement()', '  let flipBusy ='),env,'setupFullscreen').setupFullscreen();
  for(let n=0;n<3;n++){document.fire('click',{isTrusted:true,target:$('btnShared')});await new Promise(r=>setTimeout(r,4));}
  console.log('direct share clicks',3,'requests',requests);
  assert.equal(requests,0);nodes.startFull.fire('click');assert.equal(requests,1);
}
(async()=>{await runAudio();await screens()})().catch(e=>{console.error(e);process.exitCode=1});
