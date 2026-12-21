// node tests/all-parts-mute-check.js — 샘플 악보와 소리가 없는 재생기만 사용한다.
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { chromium, viewerPage } = require('./viewer-browser');
const html = fs.readFileSync(path.join(__dirname,'..','viewer.html'),'utf8')
  .replace('  function loadSample() {', `
  window.viewerTest = { S,el,AUX,SYN,STP,stpTick,PM,renderMixer, calls:[] };
  function loadSample() {`)
  .replace('  async function stemRun(opt) {', '  async function stemRun(opt) { viewerTest.calls.push("stemRun"); return;');

async function check(browser) {
  const page = await viewerPage(browser,false,p=>p.route('http://127.0.0.1:47777/viewer.html',
    r=>r.fulfill({contentType:'text/html',body:html})));
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  const audio = page.locator('#btnBassMute'), synth = page.locator('#btnInstMute');
  const choose = async part=>{
    await page.click('#btnMyInst');
    await page.click('#myInstPop button[data-i="'+part+'"]');
    await page.waitForFunction(name=>localStorage.getItem('gpv.myInst')===name && viewerTest.S.layoutReady,part);
  };
  const volume = (a,s)=>page.evaluate(([a,s])=>{
    for (const [value,range] of [[a,viewerTest.el.rngAudio],[s,viewerTest.el.rngSynth]]) {
      if (value==null) continue;
      range.value=value;
      for (const ev of ['input','change']) range.dispatchEvent(new Event(ev,{bubbles:true}));
    }
  },[a,s]);
  const state = ()=>page.evaluate(()=>{
    const {S,el,SYN,AUX,calls}=viewerTest;
    const icons=['btnBassMute','btnInstMute'].map(id=>{
      const btn=document.getElementById(id);
      return [btn.ariaPressed,getComputedStyle(btn.querySelector('.im-x')).display!=='none'];
    });
    return { levels:[S.vol.audio,S.vol.synth], sliders:[+el.rngAudio.value,+el.rngSynth.value],
      output:[el.outAudio.textContent,el.outSynth.textContent], icons, mode:S.sound,
      tracks:S.tracks.map(t=>[t.volume,t.solo,t.mute]), mix:AUX.mix, calls,
      backing:S.api.masterVolume, synth:SYN.el?.volume, muted:SYN.el?.muted };
  });
  assert.equal(await audio.getAttribute('data-k'),'cassette');
  assert.equal(await audio.getAttribute('data-t'),'audio');
  assert.match(await audio.getAttribute('aria-label'),/음원 전체/);
  assert.match(await synth.getAttribute('aria-label'),/악기 전체/);
  assert.equal(await audio.evaluate(b=>b.nextElementSibling.id),'btnView');
  await page.evaluate(()=>{
    const {S,SYN,AUX,calls}=viewerTest;
    S.hasAudio=true; S.sound='mix';
    SYN.el=new Audio(); SYN.off=false;
    AUX.bytes=new Uint8Array(1); AUX.name='test.mp3';
    StemEngine.find=async()=>{ calls.push('find'); return null; };
    S.tracks[0].volume=.45; S.tracks[0].solo=true; S.tracks[1].mute=true;
  });
  await volume(65,125);
  const start=await state();
  assert(start.backing>0 && start.synth>0 && start.tracks.length>=2);
  async function verify(a,s) {
    const got=await state();
    assert.equal(got.mode,'mix');
    assert.deepEqual(got.levels,[a/100,s/100]);
    assert.deepEqual(got.sliders,[a,s]);
    assert.deepEqual(got.output,[a+'%',s+'%']);
    assert.deepEqual(got.icons,[a,s].map(v=>[String(!v),!v]));
    assert.deepEqual(got.tracks,start.tracks);
    assert.deepEqual(got.calls,[]);
    assert.equal(got.muted,!s);
    if(!a || a===65) assert.equal(got.backing,a ? start.backing : 0);
    if(!s || s===125) assert.equal(got.synth,s ? start.synth : 0);
  }
  await verify(65,125);
  await audio.click(); await verify(0,125);
  await synth.click(); await verify(0,0);
  await audio.click(); await verify(65,0);
  await synth.click(); await verify(65,125);
  await page.evaluate(()=>{ viewerTest.S.sound='audio'; });
  await audio.click(); assert.equal((await state()).backing,0);
  await audio.click(); assert.equal((await state()).backing,start.backing);
  await page.evaluate(()=>{ viewerTest.S.sound='mix'; });
  // 분리 음원의 개별 볼륨과 솔로를 유지한 채 재생기로 보내는 전체 음량만 바뀐다.
  const mix=await page.evaluate(()=>{
    const {S,AUX,STP,stpTick}=viewerTest;
    const speaker={src:'silent',paused:true,currentTime:0,get volume(){return S.api.masterVolume;}};
    Object.defineProperty(S.api.player.output,'audioElement',{value:speaker,configurable:true});
    AUX.stem={key:'unit'};
    AUX.mix={g:{bass:.7,drums:.2},s:{bass:true},m:{vocals:true}};
    Object.assign(STP,{key:'unit',ready:true,sticky:'unit',ctx:{currentTime:0},
      node:{port:{postMessage:msg=>{viewerTest.message=msg;}}}});
    stpTick();
    return AUX.mix;
  });
  for (const level of [0,65]) {
    await audio.click(); await verify(level,125);
    assert.deepEqual((await state()).mix,mix);
    const v=await page.evaluate(()=>{viewerTest.stpTick();return viewerTest.message.vol;});
    assert.equal(v,level ? start.backing : 0);
  }

  // 고장 시에만 원곡으로 돌아간다. 직접 끈 음원은 꺼진 상태를 유지한다.
  assert.deepEqual(await page.evaluate(()=>{
    const {S,STP,AUX,stpTick}=viewerTest;
    const player=S.api.player.output.audioElement, prev=AUX.mix;
    const status=()=>{stpTick();return [STP.mode,player.muted];};
    STP.ctx.state='suspended'; const stalled=status();
    STP.ctx.state='running'; const linked=status();
    AUX.mix={m:Object.fromEntries(StemEngine.SOURCES.map(k=>[k,true]))};
    const empty=status();
    STP.ready=false;const loading=status();STP.ready=true;
    AUX.mix=StemEngine.defMix();for(const n of StemEngine.SOURCES)AUX.mix.g[n]=0;
    const zero=status();STP.loaded=['drums','bass'];AUX.mix.g.guitar=1;
    const missing=status();AUX.mix.g.bass=1;
    const one=status();AUX.mix=prev; stpTick();
    return [stalled,linked,empty,loading,zero,missing,one];
  }),[['',false],['link',true],['silent',true],['silent',true],['silent',true],['silent',true],['link',true]]);
  // 실제 스피커를 쓰지 않고 전역 음소거와 악기만·음원만 모드에서 두 단추를 누른다.
  const routing=await page.evaluate(()=>{
    const {S,STP,PM,renderMixer}=viewerTest, original=S.api;
    const tap=id=>document.getElementById(id).click();
    const snapshot=()=>[S.sound,S.vol.audio,S.vol.synth,
      document.getElementById('btnBassMute').ariaPressed,document.getElementById('btnInstMute').ariaPressed];
    const api=S.api={ actualPlayerMode:PM.EnabledBackingTrack, masterVolume:0,
      settings:{player:{playerMode:PM.EnabledBackingTrack}},
      updateSettings(){this.actualPlayerMode=this.settings.player.playerMode;},
      player:original.player };
    const result=[];
    try {
      tap('btnBoost'); result.push(snapshot());
      tap('btnBassMute'); result.push(snapshot(),api.masterVolume>0);
      tap('btnInstMute'); result.push(snapshot());
      api.actualPlayerMode=api.settings.player.playerMode=PM.EnabledSynthesizer;
      S.sound='midi'; renderMixer(); result.push(snapshot());
      tap('btnBassMute'); result.push(snapshot(),api.actualPlayerMode===PM.EnabledBackingTrack);
      S.sound='audio'; renderMixer(); result.push(snapshot());
      tap('btnInstMute'); result.push(snapshot());
    } finally {
      clearTimeout(S.mixTimer); S.pendingSeek=null; S.api=original;
    }
    return result;
  });
  assert.deepEqual(routing,[
    ['mix',.65,1.25,'true','true'],['mix',.65,0,'false','true'],true,
    ['mix',.65,1.25,'false','false'],
    ['midi',.65,1.25,'true','false'],['mix',.65,1.25,'false','false'],true,
    ['audio',.65,1.25,'false','true'],['mix',.65,1.25,'false','false']
  ]);
  await volume(0,0); await verify(0,0);
  await volume(80,75); await verify(80,75);
  await page.evaluate(()=>{
    const {S,AUX,STP,SYN}=viewerTest;
    Object.assign(STP,{key:'',ready:false,node:null,ctx:null,sticky:''});
    delete S.api.player.output.audioElement;
    Object.assign(AUX,{name:'',bytes:null,stem:null,mix:null});
    SYN.el=null; SYN.off=true;
    S.sound='midi'; S.hasAudio=false;
    for(const t of S.tracks) t.solo=t.mute=false;
  });
  await volume(null,75);
  const midi=await state();
  await synth.click(); assert.equal((await state()).backing,0);
  await synth.click(); assert.equal((await state()).backing,midi.backing);
  await synth.click(); await audio.click();
  assert.deepEqual((await state()).sliders,[0,0]);
  await choose('베이스');
  assert.equal(await audio.getAttribute('data-k'),'bass');
  assert.deepEqual((await state()).sliders,[80,75]);
  await synth.click();
  const one=await state();
  assert.deepEqual(one.tracks.map(t=>t[2]),[true,false]);
  assert.deepEqual(one.sliders,[80,75]);
  await choose('모든 파트');
  assert.equal(await audio.getAttribute('data-k'),'cassette');
  assert.deepEqual((await state()).icons,[['false',false],['false',false]]);
  assert.deepEqual(errors,[]);
  console.log('모든 파트 카세트·악기, 분리 음원, 개별 볼륨·솔로 보존 및 한 파트 전환 통과');
}
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try { await check(b); } finally { await b.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
