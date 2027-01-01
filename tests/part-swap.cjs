// 파트 바꾸기: 음표·싱크·다른 파트는 그대로, 이름과 기본 악기 소리만. 공유에 따로 올라간 파트도 같이. (가짜 서버)
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser.js');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    const page=await viewerPage(browser);page.setDefaultTimeout(25000);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const store=new Map(),puts=[];
    await page.route('https://sooho-sound.hotuni.workers.dev/**',async r=>{
      const q=r.request(),p=new URL(q.url()).pathname,h={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
      if(q.method()==='OPTIONS')return r.fulfill({status:204,headers:h});
      if(p==='/check')return r.fulfill({json:{role:'member'},headers:h});
      if(p==='/list')return r.fulfill({headers:h,json:{items:[...store.keys()].filter(k=>/^[a-z0-9]{24}\.json$/.test(k)).map(k=>{const m=JSON.parse(store.get(k)),id=k.slice(0,-5);return {id,at:m.at,kind:'score',title:m.title,folder:m.folder,gpName:m.gpName,part:m.part,files:{gp:true}};})}});
      const n=p.replace('/s/','');
      if(q.method()==='PUT'){puts.push(n);store.set(n,q.postDataBuffer());return r.fulfill({body:'ok',headers:h});}
      return store.has(n)?r.fulfill({body:store.get(n),headers:h}):r.fulfill({status:404,headers:h});
    });
    const G='\\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument ',B=6;
    const bars=f=>Array.from({length:B},(_,i)=>':4 '+[0,1,2,3].map(k=>f(i,k)).join(' ')).join(' | ');
    const T={b:'\\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 '+bars((i,k)=>(i+k)+'.3'),
      g1:'\\track "일렉기타 1" '+G+'30 '+bars((i,k)=>(i+2*k)+'.2'),g2:'\\track "일렉기타 2" '+G+'30 '+bars((i,k)=>(3*k+i)+'.4')};
    await page.evaluate(()=>{const {S,AT}=viewerTest;window.gp=t=>new AT.exporter.Gp7Exporter().export(AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . '+t,S.api.settings),S.api.settings);
      window.read=b=>AT.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(b),S.api.settings);
      window.notes=t=>JSON.stringify(t.staves[0].bars.map(b=>b.voices[0].beats.map(x=>x.notes.map(n=>n.string+'/'+n.fret))));});
    const make=async t=>Buffer.from(await page.evaluate(t=>Array.from(gp(t)),t));
    const ids={all:'a'.repeat(24),g2:'b'.repeat(24),g1:'c'.repeat(24)};
    const put=async(id,part,t)=>{store.set(id+'.gp',await make(t));store.set(id+'.json',Buffer.from(JSON.stringify({v:2,kind:'score',title:'시험곡',part,at:Date.now()-1e6,created:Date.now()-1e6,folder:'',gp:true,gpName:'시험곡('+part+').gp',hasAudio:false,trackParts:part==='공용'?['베이스','일렉기타 1','일렉기타 2']:undefined,stems:[]})));};
    await put(ids.all,'공용',T.b+T.g1+T.g2);await put(ids.g2,'일렉기타 2',T.g2);await put(ids.g1,'일렉기타 1',T.g1);
    const st=()=>page.evaluate(()=>({n:viewerTest.S.score.tracks.map(t=>t.name),x:(viewerTest.playbackSource?.score||viewerTest.S.score).tracks.map(notes),o:viewerTest.S.tracks.map(t=>t.override),p:viewerTest.S.tracks.map(t=>t.origProgram),v:viewerTest.S.tracks.map(t=>t.volume),pts:(viewerTest.playbackSource?.sync||viewerTest.AUX.sync)?.pts,bpm:viewerTest.S.score.tempo,file:viewerTest.S.fileName,tr:viewerTest.S.trackIndex,mine:localStorage.getItem('gpv.myInst')}));
    const ready=()=>page.waitForFunction(()=>!viewerTest.S.isSample&&viewerTest.S.layoutReady&&!viewerTest.S.restoringSound);
    const open=async(t,name)=>{await page.evaluate(([t,n])=>{window.old=viewerTest.S.score;viewerTest.openFiles([new File([gp(t)],n)]);},[t,name]);await page.waitForFunction(()=>viewerTest.S.score!==old);await ready();await page.waitForTimeout(400);};
    const swap=async(i,to)=>{
      await page.evaluate(()=>{window.old=viewerTest.S.score;document.querySelector('.track-list .part-swap,.part-swap');});
      await page.evaluate(i=>document.querySelector('[aria-label="트랙 '+(i+1)+' 파트 바꾸기"]').click(),i);
      await page.locator('#viewAsk button',{hasText:to}).first().click();
      await page.waitForFunction(()=>viewerTest.S.score!==old);await ready();await page.waitForTimeout(300);
    };
    // 1. 일렉기타 2 → 통기타 (공유와 이어진 곡)
    await open(T.b+T.g1+T.g2,'시험곡(공용).gp');
    const pts=[1,3,5,7,9,11,13.2];
    await page.evaluate(([id,pts])=>{const {S,AUX}=viewerTest,w=new Uint8Array(44+22050*2*15),d=new DataView(w.buffer),s=(o,t)=>[...t].forEach((c,i)=>w[o+i]=c.charCodeAt(0));
      s(0,'RIFF');d.setUint32(4,w.length-8,true);s(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,22050,true);d.setUint32(28,44100,true);d.setUint16(32,2,true);d.setUint16(34,16,true);s(36,'data');d.setUint32(40,w.length-44,true);
      localStorage.setItem('gpv.shMine',JSON.stringify({'시험곡(공용)':{id,title:'시험곡'}}));S.tracks[2].volume=.6;S.tracks[2].eq[3]=9;
      Object.assign(AUX,{bytes:w,name:'t.wav',type:'audio/wav',stemKey:'',sync:{pts,off:1,bpm:120,scoreBpm:120,nudge:0,shifts:[],refined:1,keep:true,method:'dtw'}});},[ids.all,pts]);
    const a=await st();await swap(2,'통기타');let b=await st();
    assert.deepEqual(b.n,['베이스','일렉기타 1','통기타']);assert.deepEqual(b.x,a.x);assert.deepEqual(b.pts,pts);assert.equal(b.bpm,a.bpm);
    assert.equal(b.o[2],5008);assert.equal(b.p[2],25);assert.equal(b.o[0],a.o[0]);assert.equal(b.o[1],a.o[1]);assert.equal(b.v[2],.6);assert.equal(b.p[1],a.p[1]);
    console.log('일렉기타 2 → 통기타: 음표·싱크 그대로, 소리 마틴 스틸 OK');
    const meta=id=>JSON.parse(store.get(id+'.json')),names=async id=>page.evaluate(b=>read(b).tracks.map(t=>[t.name,notes(t)]),[...store.get(id+'.gp')]);
    for(let i=0;i<60&&!(puts.filter(p=>p===ids.all+'.json').length>=2);i++)await page.waitForTimeout(250);
    assert.equal(meta(ids.g2).part,'통기타');assert.equal(meta(ids.g2).gpName,'시험곡(통기타).gp');assert.deepEqual(await names(ids.g2),[['통기타',a.x[2]]]);
    assert.equal(meta(ids.g1).part,'일렉기타 1');assert.deepEqual((await names(ids.all)).map(x=>x[0]),b.n);assert.deepEqual(meta(ids.all).trackParts,b.n);
    assert.deepEqual([...store.keys()].filter(k=>/^[a-z0-9]{24}\.json$/.test(k)).sort(),Object.values(ids).map(x=>x+'.json').sort());console.log('공유: 따로 올라간 파트도 통기타, 새 파일 안 생김 OK');
    // 2. 이미 있는 파트와는 서로 바꾼다
    await swap(2,'일렉기타 1');b=await st();
    assert.deepEqual(b.n,['베이스','통기타','일렉기타 1']);assert.deepEqual(b.x,a.x);assert.equal(b.o[1],5008);assert.equal(b.o[2],5264);assert.deepEqual(b.pts,pts);
    for(let i=0;i<60&&meta(ids.g1).part!=='통기타';i++)await page.waitForTimeout(250);await page.waitForTimeout(1500);
    assert.equal(meta(ids.g1).part,'통기타');assert.equal(meta(ids.g2).part,'일렉기타 1');assert.deepEqual(await names(ids.g1),[['통기타',a.x[1]]]);
    console.log('서로 바꾸기 OK');
    // 3. 새로 열어도 유지 (이 기기에 저장된 파일)
    const re=await page.evaluate(async()=>{const s=read(await viewerTest.S.curFiles[0].arrayBuffer());return s.tracks.map(t=>t.name);});assert.deepEqual(re,b.n);
    // 4. 파트 하나인 파일은 파일 이름도, 조옮김은 두 번 걸리지 않게
    await page.evaluate(()=>localStorage.removeItem('gpv.shMine'));
    await open(T.g2,'혼자(일렉기타 2).gp');
    await page.evaluate(()=>{localStorage.setItem('gpv.myInst','일렉기타 2');window.__gpvTrn.semi(2);});await ready();await page.waitForTimeout(500);
    const c=await st();assert.notDeepEqual(c.x,[a.x[2]]);await swap(0,'통기타');const d=await st();
    assert.equal(d.file,'혼자(통기타).gp');assert.deepEqual(d.n,['통기타']);assert.deepEqual(d.x,c.x);assert.equal(d.mine,'통기타');
    assert.deepEqual(await page.evaluate(async()=>notes(read(await viewerTest.S.curFiles[0].arrayBuffer()).tracks[0])),a.x[2]);console.log('파트 하나인 파일·조옮김 OK');

    await open(T.b+T.g2.replace('일렉기타 2','일렉기타 3'),'줄.gp');
    await page.evaluate(()=>{localStorage.setItem('gpv.myInst','모든 파트');window.__gpvAllParts('일렉기타 3','모든 파트',true)});
    const before=await st();
    await page.locator('.part-hit[aria-label^="일렉기타 3"]').first().click({force:true});
    await page.locator('#partMix [data-do=part]',{hasText:'파트 교체'}).click();
    for(const label of ['일렉기타 1','일렉기타 2','통기타','베이스'])assert.equal(await page.locator('#viewAsk button',{hasText:label}).count(),1);
    await page.locator('#viewAsk button',{hasText:'베이스'}).click();
    await page.waitForFunction(()=>viewerTest.S.score.tracks[1].name==='베이스'&&!viewerTest.part.busy);
    await ready();
    const after=await st();
    assert.deepEqual(after.n,['일렉기타 3','베이스']);assert.deepEqual(after.x,before.x);assert.deepEqual(after.p,[30,33]);
    await swap(1,'일렉기타 2');assert.deepEqual((await st()).n,['일렉기타 3','일렉기타 2']);
    await swap(0,'통기타');assert.deepEqual((await st()).n,['통기타','일렉기타 2']);assert.deepEqual((await st()).x,before.x);
    assert.deepEqual(errors,[]);console.log('모두 통과');
    if(process.env.SHOT){await open(T.b+T.g1+T.g2,'그림.gp');await page.setViewportSize({width:435,height:900});await page.evaluate(()=>{const l=document.querySelector('.track');const d=l.closest('.drawer,.popover');d.hidden=false;l.scrollIntoView();});await page.waitForTimeout(600);await page.screenshot({path:process.env.SHOT+'1.png'});await page.locator('.part-swap').nth(1).click();await page.waitForTimeout(300);await page.screenshot({path:process.env.SHOT+'2.png'});}
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
