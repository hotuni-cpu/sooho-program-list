const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab'));
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:960,height:1200},serviceWorkers:'block'});
  await page.addInitScript(()=>{window.__gpvNtfyBase='https://test.invalid/blocked';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';});
  await page.routeWebSocket('**/*',ws=>ws.close());
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const html=fs.readFileSync(path.join(root,'viewer.html'),'utf8')
   .replace('    createApi();','    createApi();\n    window.testPart={S,AT,applySolfa,orderedPartIndices,drawScoreHeaders,loadScore,viewIdx,openFiles,LAST};')
   .replace('    S.partVocal = (redo)', '    S.testAdd=partAdd; S.partVocal = (redo)')
   .replace('restoreLast().then(ok =>','if(sessionStorage.testRestore) restoreLast().then(ok =>')
   .replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
  await page.route('**/*',r=>{
   const u=new URL(r.request().url()),p=u.pathname,headers={'Access-Control-Allow-Origin':'*'};
   if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:path.join(dist,'alphaTab.min.js'),headers});
   if(p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
   if(u.hostname==='test.invalid'&&/^\/[\w.-]+\.js$/.test(p)&&fs.existsSync(root+p))return r.fulfill({path:root+p});
   return r.fulfill({status:404,headers});
  });
  await page.route('https://ntfy.sh/**',r=>r.abort());
  await page.addInitScript(()=>Object.assign(localStorage,{'gpv.myInst':sessionStorage.mobileRestart?'드럼':'모든 파트','gpv.hzAll':'0','gpv.hzOne':'0','gpv.phoneHere':'1','gpv.phone':sessionStorage.mobileRestart?'phone':'pc'}));
  await page.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.testPart?.S.api);
  if(process.argv.includes('--paired')){
    await page.evaluate(()=>{document.querySelector('#selProfile').value='tab';localStorage.setItem('gpv.staves','tab');});
    // --paired <bass.gp> <paired-guitar.gp> exercises the real part import and rendering paths.
    const files=process.argv.slice(process.argv.indexOf('--paired')+1);
    const load=async (file,add)=>page.evaluate(async ({name,encoded,add})=>{
      const {S,AT,loadScore}=testPart;
      const data=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
      if(add)return !!await S.testAdd(data,name,'통기타','',{selectedPart:'통기타'});
      const score=AT.importer.ScoreLoader.loadScoreFromBytes(data,S.api.settings);
      loadScore(score,name,false);
    },{name:path.basename(file),encoded:fs.readFileSync(file).toString('base64'),add});
    await load(files[0],false);
    await page.waitForFunction(()=>testPart.S.layoutReady);
    assert(await load(files[1],true),'part addition');
    await page.waitForFunction(()=>testPart.S.layoutReady && testPart.S.score.tracks.length>=2);
    await page.evaluate(()=>{document.querySelector('#selProfile').value='tab';localStorage.setItem('gpv.myInst','모든 파트'); window.__gpvAllParts('모든 파트','베이스');});
    await page.waitForFunction(()=>testPart.S.layoutReady && testPart.S.api.tracks.some(t=>t.name==='통기타'));
    const info=await page.evaluate(()=>{
      const {S}=testPart;
      const guitar=S.score.tracks.find(t=>t.name==='통기타')?.staves[0];
      if(!guitar)return {names:S.score.tracks.map(t=>t.name), api:S.api.tracks.map(t=>t.name), mode:localStorage['gpv.myInst']};
      return {profile:document.querySelector('#selProfile').value,tracks:(S.partSheet?.score||S.score).tracks.map(t=>[t.name,t.staves[0].showStandardNotation,t.staves[0].showTablature]),
        bars:guitar.bars.length,rows:S.systems[0].staffs.length,
        numbers:guitar.bars.slice(22,27).map(b=>b.voices[0].beats.map(bt=>bt.notes.map(x=>x.fret).sort((a,b)=>a-b).join('.')).filter(Boolean).join('/'))};
    });
    console.log(info);
    assert.deepEqual(info.tracks.find(t=>t[0]==='통기타'),['통기타',false,true]);
    assert(info.rows>=3);
    assert.deepEqual(info.tracks.find(t=>/베이스/.test(t[0])).slice(1),[false,true]);
    if(process.env.PAIR_CHECK_INSA){
      assert.equal(info.bars,64);
      assert.deepEqual(info.numbers.slice(0,3),['7.8.9/7/9/8','3.5.5.5/3.4.5.5','3.4.5/5/7/5']);
    }
    assert.deepEqual(errors,[]);
    return;
  }
  if(process.argv.includes('--one-staff')){
    await page.evaluate(()=>{
      const {S,AT,loadScore}=testPart;
      const raw='\\tempo 120 . \\track "일렉기타 1" \\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 29 :4 3.4 5.3 2.4 0.3 | 0.4.1 '+
        '\\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 :4 3.4 5.3 2.4 0.3 | 0.4.1';
      const score=AT.importer.ScoreLoader.loadAlphaTex(raw,S.api.settings);
      const d=SoohoDrums.draft('fixture',2);d.bars=Array.from({length:2},()=>Array.from({length:16},(_,i)=>i%4?[]:[36,42]));
      score.addTrack(AT.importer.ScoreLoader.loadScoreFromBytes(SoohoDrums.toGP(d,AT),S.api.settings).tracks[0]);
      score.finish(S.api.settings);localStorage.setItem('gpv.myInstPrev','베이스');
      score.tracks[1].staves[0].bars[0].voices[0].beats[1].lyrics=['함께'];
      score.tracks[0].staves[0].bars[1].voices[0].beats[0].lyrics=['원래'];
      localStorage.setItem('gpv.lyricOn','1');
      loadScore(score,'three.gp',false);
    });
    const ready=async name=>page.waitForFunction(n=>{
      const {S}=testPart,ts=S.api.tracks;
      return S.layoutReady && (n?ts.length===1&&ts[0].name===n&&S.systems[0].staffs.length===1:ts.length>=3);
    },name,{timeout:6000});
    const checkElectric=async()=>{
      const data=await page.evaluate(()=>{
        const t=testPart.S.score.tracks[0], beats=t.staves[0].bars.flatMap(b=>b.voices[0].beats);
        return [beats.flatMap(b=>b.lyrics||[]).join(' '),beats.flatMap(b=>b.__ly||[]).join(' ')];
      });
      assert.match(data[0],/함께/);assert.match(data[0],/원래/);assert.doesNotMatch(data[1],/함께/);
    };
    async function checkTop(){
      const rows=await page.evaluate(()=>{const sc=testPart.S.partSheet?.score||testPart.S.score;return testPart.orderedPartIndices(sc).map(i=>sc.tracks[i]).map(t=>[t.name,t.staves.flatMap(s=>s.bars.flatMap(b=>b.voices.flatMap(v=>v.beats.flatMap(bt=>bt.lyrics||[])))).join(' ')])});
      console.log('top',rows.map(([n,w])=>[n,w.slice(0,55)]));
      assert.equal(rows[0][0],'보컬');
      assert.match(rows[0][1],/함께/);
      assert.doesNotMatch(rows.slice(1).map(r=>r[1]).join(''),/함께|원래/);
    }
    await ready('');
    await checkTop();
    await page.locator('#btnHz').click();
    await page.waitForFunction(()=>testPart.S.hz && testPart.S.layoutReady);
    for(const part of ['베이스','일렉기타 1','드럼']){
      await page.evaluate(p=>localStorage.setItem('gpv.myInstPrev',p),part);
      assert.equal(await page.locator('#btnStavesText').textContent(),'1단으로');
      await page.locator('#btnStaves').click();
      await ready(part);
      if(part==='일렉기타 1')await checkElectric();
      const lines=await page.evaluate(()=>testPart.S.api.tracks[0].staves[0].bars.flatMap(b=>b.voices.flatMap(v=>v.beats.map(x=>x.lyrics||[]))));
      assert(lines.some(line=>line[1]?.includes('함께')),part+JSON.stringify(lines));
      assert.equal(await page.evaluate(()=>localStorage.getItem('gpv.myInst')),part);
      assert.deepEqual(await page.evaluate(()=>testPart.S.score.tracks.filter(t=>t.name!=='보컬').map(t=>t.name)),['일렉기타 1','베이스','드럼']);
      await page.locator('#btnMyInst').click();await page.locator('#myInstPop [data-i="모든 파트"]').click();
      await ready('');
      assert.equal(await page.evaluate(()=>testPart.S.score.tracks.length),3);
    }
    await page.evaluate(()=>localStorage.setItem('gpv.myInstPrev','건반'));
    await page.locator('#btnStaves').click();
    await page.waitForFunction(()=>testPart.S.layoutReady && testPart.S.api.tracks.length===1 && !document.querySelector('#paper.no-part'),null,{timeout:6000});
    assert.deepEqual(errors,[]);
    const lyrics=await page.evaluate(()=>{
      const {AT,S,applySolfa}=testPart;
      localStorage.setItem('gpv.myInst','모든 파트');
      const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 90 . \\track "보컬" \\staff {score} \\tuning piano \\instrument 53 :4 a4 b4 c5 d5 | a4 b4 c5 d5 \\track "베이스" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument 33 :4 3.4 5.3 2.4 0.3 | 3.4 5.3 2.4 0.3',S.api.settings);
      const beats=(i,j)=>sc.tracks[i].staves[0].bars[j].voices[0].beats;
      beats(0,0)[0].lyrics=['멜로디'];
      beats(1,0)[0].lyrics=['중복'];
      beats(1,1)[0].lyrics=['베이스가사'];
      applySolfa(sc);
      const words=i=>[0,1].map(j=>beats(i,j).flatMap(b=>(b.lyrics||[]).slice(1)).join('').replace(/[^가-힣]/g,''));
      return [words(0),words(1),beats(1,0)[0].__ly[0]];
    });
    assert.match(lyrics[0][0],/멜로디/);assert.match(lyrics[0][1],/베이스가사/);
    assert.doesNotMatch(lyrics[1].join(''),/중복|베이스가사/);assert.equal(lyrics[2],'중복');
    console.log('PASS three instruments to one, restore all, unavailable previous part');
    return;
  }
  await page.evaluate(()=>{
    const {S,AT,loadScore}=testPart;
    const D=globalThis.SoohoDrums,m=D.draft('Drum test',4);
    m.bars=Array.from({length:4},()=>Array.from({length:16},(_,i)=>i%8===0?[36,42]:i%8===4?[38,42]:i%2===0?[42]:[]));
    testPart.openFiles([new File([D.toGP(m,AT)],'fixture(드럼).gp')]);
  });
  await page.waitForFunction(()=>testPart.S.layoutReady,{},{timeout:10000});
  assert.deepEqual(await page.evaluate(()=>({mode:localStorage.getItem('gpv.myInst'),label:document.querySelector('#btnMyInst .btn-text').textContent,percussion:testPart.S.api.tracks[0].isPercussion,indices:testPart.viewIdx()})),{mode:'드럼',label:'드럼',percussion:true,indices:[0]});
  console.log('PASS new drum GP selects drum, button matches, drum staff renders');
  const selectPart=async name=>{await page.locator('#btnMyInst').click();await page.locator('#myInstPop [data-i="'+name+'"]').click();};
  for(const name of ['모든 파트','드럼','모든 파트']){
    await selectPart(name);
    const want=name==='드럼'?['드럼']:['보컬','드럼'];
    await page.waitForFunction(want=>testPart.S.layoutReady && testPart.S.api.tracks.map(t=>t.name).join()===want.join(),want,{timeout:6000});
    const state=await page.evaluate(()=>({n:testPart.S.score.tracks.length, label:document.querySelector('#btnMyInst .btn-text').textContent,
      notes:testPart.S.api.boundsLookup.staffSystems[0].bars[0].bars.map(b=>b.beats[0].beat.voice.bar.staff.track.name)}));
    assert.deepEqual(state,{n:2,label:name,notes:want});
    const colors=await page.evaluate(()=>({
      hands:document.querySelectorAll('#at svg [fill="#C33E31" i]').length,
      feet:document.querySelectorAll('#at svg [fill="#255BBD" i]').length
    }));
    assert(colors.hands>0 && colors.feet>0,name+' drum colors '+JSON.stringify(colors));
  }
  console.log('PASS drum to all twice, only one automatic vocal and drum last');
  await page.evaluate(()=>{
    const {S,AT,loadScore}=testPart;
    const names=['드럼','베이스','일렉기타 2','보컬','통기타','건반','일렉기타 1','보컬','보컬 2'];
    const parts=names.map((n,i)=>'\\track "'+n+'" \\staff {score} \\tuning piano \\instrument 53 '+(i===7?'r.1':':4 C4 D4 E4 F4'));
    const score=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . '+parts.join(' '),S.api.settings);
    score.tracks[0].staves[0].isPercussion=true;
    localStorage.setItem('gpv.myInst','모든 파트');window.__gpvMyInstLabel();
    loadScore(score,'all.gp',false);
  });
  await page.waitForFunction(()=>testPart.S.layoutReady,{},{timeout:10000});
  const result=await page.evaluate(()=>{
    const {S,viewIdx}=testPart, first=S.api.boundsLookup.staffSystems[0].bars[0];
    return {all:S.score.tracks.length,indices:viewIdx(),api:S.api.tracks.map(t=>t.name),visual:first.bars.map(b=>b.beats[0]?.beat.voice.bar.staff.track.name),mode:localStorage.getItem('gpv.myInst')};
  });
  const expected=['보컬','보컬 2','건반','통기타','일렉기타 1','일렉기타 2','베이스','드럼'];
  assert.equal(result.all,9);assert.equal(result.mode,'모든 파트');assert.deepEqual(result.api,expected);assert.deepEqual(result.visual,expected);
  assert.deepEqual(errors,[]);console.log('PASS all parts actual visual order, duplicate blank vocal hidden; original 9 tracks kept');

  // Exercise the buttons, then inspect the actual drawn staves rather than just the saved preference.
  const rowNames=()=>page.locator('#myInstPop .mi-row').evaluateAll(rows=>rows.map(r=>r.dataset.part));
  const arrow=(name,d)=>page.locator('#myInstPop [data-part="'+name+'"] [data-move="'+d+'"]');
  const waitOrder=async order=>page.waitForFunction(want=>{
    const {S}=testPart;
    const bars=S.api.boundsLookup?.staffSystems?.[0]?.bars?.[0]?.bars;
    return S.layoutReady && bars && bars.map(b=>b.beats[0]?.beat.voice.bar.staff.track.name).join()===want.join()
      && S.api.tracks.map(t=>t.name).join()===want.join();
  },order,{timeout:6500});
  const original=()=>page.evaluate(()=>testPart.S.score.tracks.map(t=>[t.name,t.index,t.playbackInfo.primaryChannel]));
  const raw=await original();
  await page.locator('#btnMyInst').click();
  assert.deepEqual(await rowNames(),expected);
  assert.equal(await page.locator('#myInstPop [data-move]').count(),16);
  assert.equal(await page.locator('#myInstPop .mi-vocal [data-i]').count(),2);
  assert(await arrow('보컬',-1).isDisabled());assert(await arrow('드럼',1).isDisabled());
  assert.equal(await page.locator('#myInstPop .mi-all [data-move]').count(),0);
  await arrow('드럼',-1).click();
  const changed=expected.slice(0,-2).concat('드럼','베이스');
  assert.deepEqual(await rowNames(),changed);await waitOrder(changed);
  await arrow('보컬',1).click();
  changed.splice(0,2,'보컬 2','보컬');
  assert.deepEqual(await rowNames(),changed);await waitOrder(changed);
  assert.deepEqual(await original(),raw);
  assert.equal(await page.locator('#btnMyInst .btn-text').textContent(),'모든 파트');
  await page.locator('#myInstPop [data-a="x"]').click();
  await page.locator('#btnHz').click();
  await page.waitForFunction(()=>testPart.S.hz && testPart.S.layoutReady);
  await page.locator('#btnMyInst').click();
  await arrow('베이스',-1).click();
  changed.splice(-2,2,'베이스','드럼');
  await waitOrder(changed);
  await page.locator('#myInstPop [data-i="드럼"]').click();
  await waitOrder(['드럼']);
  await page.locator('#btnMyInst').click();
  await arrow('드럼',-1).click();
  changed.splice(-2,2,'드럼','베이스');
  assert.equal(await page.locator('#btnMyInst .btn-text').textContent(),'드럼');
  assert.deepEqual(await rowNames(),changed);await waitOrder(['드럼']);
  await page.locator('#myInstPop [data-i="모든 파트"]').click();
  await waitOrder(changed);assert.deepEqual(await original(),raw);
  assert.deepEqual(errors,[]);console.log('PASS up/down, voice pair, page and single-line staff order, single-part selection, original tracks and channels');
  await page.setViewportSize({width:360,height:780});
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.testPart?.S.api);
  await page.evaluate(()=>{
    const {S,AT,loadScore}=testPart;
    const tex=['드럼','건반','베이스','보컬'].map(n=>'\\\\track "'+n+'" \\\\staff {score} \\\\tuning piano \\\\instrument 53 :4 C4 D4 E4 F4').join(' ');
    loadScore(AT.importer.ScoreLoader.loadAlphaTex('\\\\tempo 120 . '+tex,S.api.settings),'second.gp',false);
  });
  await waitOrder(['보컬','건반','드럼','베이스']);
  await page.locator('#btnMyInst').click({timeout:4000});
  assert.deepEqual(await rowNames(),changed);
  assert(await page.locator('#myInstPop .drawer-body').evaluate(b=>b.scrollWidth<=b.clientWidth+1));
  await arrow('건반',-1).click();
  await waitOrder(['건반','보컬','드럼','베이스']);
  assert.deepEqual(errors,[]);console.log('PASS reopen, second song with missing parts, narrow screen and live order');

  await page.locator('#myInstPop [data-a=x]').click();
  await page.setViewportSize({width:900,height:1180});
  const files=await page.evaluate(()=>{
    const {AT,S}=testPart;
    const make=(name,n)=>{
      const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "'+name+'" \\staff {score} \\tuning piano \\instrument 53 '+Array(n).fill(':4 C4 D4 E4 F4').join(' | '),S.api.settings);
      sc.tracks[0].staves[0].bars[0].voices[0].beats[0].text=name==='보컬'?'Em':name==='베이스'?'G7':'D7';
      // 실제 기타프로 파일처럼 성부 4개 — 마디 수가 모자란 파트를 채울 때 합치기가 실패하던 경우 (12-19 「뭐라할까」 78·81마디)
      if(name==='베이스')for(const bar of sc.tracks[0].staves[0].bars)while(bar.voices.length<4){
        const v=new AT.model.Voice(),b=new AT.model.Beat();b.isEmpty=true;bar.addVoice(v);v.addBeat(b);
      }
      return Array.from(new AT.exporter.Gp7Exporter().export(sc,S.api.settings));
    };
    // 구형 드럼 GP에는 같은 이름의 임시 보컬이 여럿 있고 일부는 타악기 설정을 물려받았다.
    const drums=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . '+
      '\\track "드럼" \\staff {score} \\instrument percussion '+Array(4).fill(':4 36 38 36 38').join(' | ')+
      ' \\track "보컬" \\staff {score} \\instrument percussion r.1 | r.1 | r.1 | r.1'+
      ' \\track "보컬" \\staff {score} \\instrument percussion r.1 | r.1 | r.1 | r.1'+
      ' \\track "보컬" \\staff {score} \\tuning piano \\instrument 53 r.1 | r.1 | r.1 | r.1',S.api.settings);
    const drumBytes=new AT.exporter.Gp7Exporter().export(drums,S.api.settings);
    return [Array.from(drumBytes),make('보컬',4),make('베이스',3),make('건반',5),make('일렉기타 1',4)];
  });
  const id=i=>i.toString(16).padStart(24,'0'), folder=id(100), sound=id(200);
  const row=(i,part,extra={})=>({id:id(i),at:100+i,kind:'score',folder,title:'별빛',part,gpName:'별빛('+part+').gp',gp:true,files:{gp:true},hasAudio:true,audioId:sound,...extra});
  const rows=[{id:folder,kind:'folder',title:'연습',folder:''},row(0,'드럼'),row(1,'보컬'),row(2,'베이스'),row(3,'건반'),row(4,'일렉기타 1'),
    row(5,'베이스',{at:50}),row(6,'일렉기타 2',{audioId:id(201),title:'별빛 - 음원 2'}),
    row(7,'통기타',{folder:id(101)}),row(8,'보컬 2',{title:'다른 곡',audioId:id(202)}),
    row(9,'보컬 2',{gp:false,files:{gp:false,pdf:true}})];
  const reads=[],writes=[];
  let retry=true,hold=false,release;
  await page.route('**/*',async r=>{
    const p=new URL(r.request().url()).pathname,headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
    const send=o=>r.fulfill({json:o,headers});
    if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
    if(p.endsWith('/check'))return send({role:'member'});
    if(p.endsWith('/list'))return send({items:rows});
    const match=p.match(/\/s\/([0-9a-f]{24})\.(.+)$/);
    if(!match)return r.fallback();
    const i=parseInt(match[1],16);
    if(r.request().method()!=='GET'){writes.push(p);return r.fulfill({status:403,headers});}
    if(match[2]==='json')return send(rows.find(x=>x.id===match[1]));
    reads.push([i,match[2]]);
    if(i===4&&hold)await new Promise(res=>release=res);
    if((i===4&&retry)||!files[i])return r.fulfill({status:503,headers});
    return r.fulfill({body:Buffer.from(files[i]),headers});
  });
  page.setDefaultTimeout(6500);
  await page.locator('#btnShared').click();
  await page.locator('#shPw').fill('fixture');
  await page.locator('#shPw').press('Enter');
  await page.locator('#sharedList .sh-open').filter({hasText:'연습'}).click();
  await page.getByRole('button',{name:'드럼 열기',exact:true}).first().click();
  await page.waitForFunction(()=>testPart.S.shItem && testPart.S.layoutReady && testPart.S.fileName==='별빛(드럼).gp');
  assert.deepEqual(reads,[[0,'gp']]);
  const visible=async names=>page.waitForFunction(names=>{
    const {S}=testPart, bars=S.api.boundsLookup?.staffSystems?.[0]?.bars?.[0]?.bars;
    return S.layoutReady && bars?.map(b=>b.beats[0]?.beat.voice.bar.staff.track.name).join()===names.join();
  },names,{timeout:7500});
  await selectPart('모든 파트');
  await visible(['건반','보컬','드럼','베이스']);
  // 503 응답은 자동 재시도될 수 있다. 다른 파트를 중복 요청하지 않았는지 따로 확인한다.
  assert.deepEqual(reads.slice(1).filter(x=>x[0]!==4).map(x=>x[0]).sort(),[1,2,3]);
  assert(reads.some(x=>x[0]===4));
  const firstReadCount=reads.length;
  assert.equal(await page.evaluate(()=>testPart.S.partSheet.score.masterBars.length),5);
  assert.deepEqual(await page.evaluate(()=>testPart.S.score.tracks.map(t=>t.name)),['드럼','보컬','보컬','보컬']);
  console.log('PASS shared folder, same recording, newest parts, short/long scores, failed part isolated');
  retry=false; await selectPart('모든 파트');
  const combined=['건반','보컬','일렉기타 1','드럼','베이스'];
  await visible(combined);
  const sharedLabels=async()=>page.evaluate(()=>{
    const sc=testPart.S.partSheet.score,bass=sc.tracks.find(t=>t.name==='베이스');
    const marks=[...document.querySelectorAll('#at svg text,#scoreHeaders span')].filter(x=>x.getBoundingClientRect().height && getComputedStyle(x).visibility!=='hidden');
    return {bass:bass.staves[0].bars[0].voices[0].beats.map(b=>b.lyrics?.[0]?.slice(1)),
      codes:marks.filter(t=>/^(Em|G7|D7)$/.test(t.textContent)).map(t=>t.textContent),
      sol:marks.filter(t=>/^\u2060[도레미파]/.test(t.textContent)).length};
  });
  const checkLabels=async()=>{
    const data=await sharedLabels();
    assert.deepEqual(data.bass,['도','레','미','파']);
    assert.deepEqual(data.codes.sort(),['Em','G7']);
    assert(data.sol>=12);
  };
  await checkLabels();
  assert.deepEqual(reads.slice(firstReadCount),[[4,'gp']]);
  assert.match(await page.locator('#btnMyInst').getAttribute('title'),/추가 악보 4개 .*공유폴더에서 받음 1개, 기기에서 열기 3개/);
  await page.evaluate(()=>{localStorage.setItem('gpv.hzAll','1');testPart.S.api.render();});
  await visible(combined);
  await checkLabels();
  console.log('PASS 드럼에서 연 공유 악보 일반·한 줄 화면의 보컬·베이스 코드와 베이스 계이름');
  await page.locator('#btnMyInst').click();
  await arrow('드럼',1).click();
  await visible(['건반','보컬','일렉기타 1','베이스','드럼']);
  await page.locator('#myInstPop [data-i="드럼"]').click();
  await visible(['드럼']);
  console.log('PASS retry only missing GP, single-line, order arrows, original drum preserved');
  rows.find(x=>x.id===id(4)).at++; hold=true;
  await selectPart('모든 파트');
  for(let i=0;i<60&&!release;i++)await page.waitForTimeout(50);
  assert(release);await selectPart('드럼');release();await page.waitForTimeout(300);
  await visible(['드럼']);
  assert.deepEqual(writes,[]);
  assert(reads.every(x=>x[1]==='gp'));
  assert.deepEqual(errors,[]);
  console.log('PASS slow response after switch ignored, no uploads or extra audio');

  hold=false;
  // 공유 악보의 「모든 파트 열기」: 한 번 누르면 내 악기 악보를 바탕으로 모든 파트가 펼쳐진다.
  const everyPart=['건반','보컬','일렉기타 1','베이스','드럼'];
  for(const [mine,file] of [['베이스','별빛(베이스).gp'],['드럼','별빛(드럼).gp']]){
    await page.evaluate(m=>localStorage.setItem('gpv.myInst',m),mine);
    await page.locator('#btnShared').click();
    await page.getByRole('button',{name:'모든 파트 열기',exact:true}).first().click();
    await page.waitForFunction(f=>testPart.S.fileName===f,file);
    await visible(everyPart);
    assert(await page.locator('#sharedPanel').isHidden());
    assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('gpv.myInst'),localStorage.getItem('gpv.myInstPrev'),
      document.querySelector('#btnMyInst .btn-text').textContent]),['모든 파트',mine,'모든 파트']);
  }
  // 파트 하나만 여는 단추는 그대로 그 파트만 연다.
  await page.locator('#btnShared').click();
  await page.getByRole('button',{name:'드럼 열기',exact:true}).first().click();
  await visible(['드럼']);
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
  console.log('PASS 모든 파트 열기 one tap, my part as base, single-part buttons unchanged');
  await selectPart('모든 파트');
  const full=['건반','보컬','일렉기타 1','베이스','드럼'];
  await visible(full);
  await page.evaluate(()=>{
    sessionStorage.testRestore='1';
    sessionStorage.mobileRestart='1';
    localStorage.setItem('sooho.shKey','fixture');
    localStorage.removeItem('gpv.myInstPrev');
    localStorage.setItem('gpv.myInst','드럼');
  });
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.testPart?.S.layoutReady);
  await visible(full);
  assert.deepEqual(await page.evaluate(()=>[document.querySelector('#btnMyInst .btn-text').textContent,
    localStorage.getItem('gpv.myInstPrev'),testPart.S.hzSmooth]),['모든 파트','드럼',true]);
  await page.setViewportSize({width:850,height:330});
  await page.waitForFunction(()=>testPart.S.immersive);
  await page.waitForFunction(()=>testPart.S.hzFocus && document.querySelector('#paper').scrollTop>0);
  await page.waitForTimeout(650);
  const focus=await page.evaluate(()=>{
    const {S}=testPart, P=document.querySelector('#paper'), row=S.systems[0], drum=row.staffs.at(-1);
    const top=document.querySelector('#at').getBoundingClientRect().top+row.y+drum.y;
    const vocal=S.hzPin.band.getBoundingClientRect();
    return {vocal:vocal.bottom,top,bottom:top+drum.h,limit:P.getBoundingClientRect().bottom,scroll:P.scrollTop};
  });
  assert(focus.top>=focus.vocal-1 && focus.bottom<=focus.limit+1,JSON.stringify(focus));
  const manual=await page.evaluate(()=>{
    const P=document.querySelector('#paper');
    P.scrollTop=Math.floor(P.scrollTop/2);
    window.dispatchEvent(new Event('resize'));
    return P.scrollTop;
  });
  await page.waitForTimeout(400);
  assert(manual<focus.scroll);
  assert.equal(await page.locator('#paper').evaluate(p=>p.scrollTop),manual);
  assert.deepEqual(writes,[]);
  console.log('PASS shared GP restart, all five staffs, pinned vocal, previous drum and manual scrolling');
  await page.setViewportSize({width:960,height:1200});
  await page.waitForFunction(()=>!testPart.S.immersive);
  await page.evaluate(()=>{delete sessionStorage.mobileRestart;});
  // A different song with only guitar + bass still gets a temporary vocal line.
  files[10]=files[2];files[11]=files[4];
  rows.splice(1,rows.length-1,
    row(10,'베이스',{title:'연습곡',gpName:'연습곡(베이스).gp',at:205,hasAudio:false,audioId:''}),
    row(11,'일렉기타 1',{title:'연습곡',gpName:'연습곡(일렉기타 1).gp',at:206,hasAudio:false,audioId:''}),
    {id:id(103),title:'🔒 숨김',kind:'folder',folder:''},
    row(8,'보컬 2',{title:'연습곡',folder:id(103),hasAudio:false,audioId:''}));
  await page.evaluate(row=>window.__gpvShared.open(row),rows[1]);
  await page.waitForFunction(()=>testPart.S.fileName==='연습곡(베이스).gp' && testPart.S.layoutReady);
  await page.setViewportSize({width:360,height:820});
  await selectPart('모든 파트');
  await visible(['보컬','일렉기타 1','베이스']);
  assert(!reads.some(([i])=>i===8));
  assert.deepEqual(await page.evaluate(()=>testPart.S.score.tracks.map(t=>t.name)),['베이스']);
  await selectPart('일렉기타 1');
  await visible(['일렉기타 1']);
  assert.deepEqual(writes,[]);
  assert.deepEqual(errors,[]);
  console.log('PASS 360px, no-audio song, temporary vocal, private folder excluded and individual GP opens');
  // Restart with an actual IndexedDB record and a stale all-parts setting.
  const restart=async (part,bytes)=>{
    const name='별빛('+part+').gp';
    await page.evaluate(async ({name,bytes})=>{
      sessionStorage.testRestore='1';
      localStorage.setItem('gpv.lastName',name);
      await testPart.LAST.put({at:Date.now(),files:[{name,blob:new Blob([new Uint8Array(bytes)])}]});
    },{name,bytes});
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(name=>window.testPart?.S.fileName===name && testPart.S.layoutReady,name,{timeout:10000});
    assert.deepEqual(await page.evaluate(()=>{
      const {S}=testPart;
      return [localStorage.getItem('gpv.myInst'),document.querySelector('#btnMyInst .btn-text').textContent,
        S.score.tracks[S.trackIndex].name,S.api.tracks.map(t=>t.name)];
    }),[part,part,part,[part]]);
    await visible([part]);
  };
  await restart('드럼',files[0]);
  await restart('베이스',files[2]);
  const duet=await page.evaluate(()=>{
    const {S,AT}=testPart;
    const score=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . '+['보컬','일렉기타 2'].map(n=>
      '\\track "'+n+'" \\staff {score} \\tuning piano \\instrument 53 :4 C4 D4 E4 F4').join(' '),S.api.settings);
    return Array.from(new AT.exporter.Gp7Exporter().export(score,S.api.settings));
  });
  await restart('일렉기타 2',duet);
  assert.deepEqual(errors,[]);
  await page.setViewportSize({width:960,height:1200});
  // 원본의 2단 설정이 남은 기타와 가사만 있는 보컬.
  await page.evaluate(()=>{
    const {AT,S,loadScore}=testPart;
    localStorage.setItem('gpv.myInst','모든 파트');
    localStorage.setItem('gpv.hzAll','0');
    document.querySelector('#selProfile').value='scoretab';
    const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo 136 . '+
      '\\track "보컬" \\staff {score} \\tuning piano \\instrument 53 r.1 | r.1 '+
      '\\track "일렉기타 1" \\staff {score tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27 7.3.1 | 6.2.1',S.api.settings);
    sc.tracks[0].staves[0].bars[0].voices[0].beats[0].lyrics=['노래'];
    sc.tracks[0].staves[0].bars[0].voices[0].beats[0].text='Dm';
    loadScore(sc,'combined.gp',false);
  });
  await visible(["일렉기타 1"]);
  assert.equal(await page.evaluate(()=>testPart.S.systems[0].staffs.length),1);
  await selectPart("모든 파트");
  await visible(['보컬','일렉기타 1']);
  assert.deepEqual(await page.evaluate(()=>{
    const {S}=testPart, st=S.score.tracks[1].staves[0], rows=S.systems[0].staffs;
    return [st.showTablature,st.showStandardNotation,rows.length,rows[0].h<=3,rows[1].h>20,
      st.bars[0].voices[0].beats[0].notes[0].realValue];
  }),[true,false,2,true,true,62]);
  assert.deepEqual(errors,[]);
  // 첫 박에 가사가 있어도 빠르기와 같은 높이를 쓰고 편집 단추와 겹치지 않는다.
  const checkHeader=async()=>{
    const header=await page.evaluate(()=>{
      const {S}=testPart, sy=S.systems[0], root=document.querySelector('#ovl').getBoundingClientRect().top;
      const marks=[...document.querySelectorAll('#at svg text,#scoreHeaders span')].filter(x=>x.getBoundingClientRect().height && getComputedStyle(x).visibility!=='hidden');
      const box=x=>x.getBoundingClientRect().toJSON();
      return {tab:sy.y+sy.staffs[1].y, lyric:box(marks.find(x=>x.textContent==='노래')),
        tempos:marks.filter(x=>/=\s*136/.test(x.textContent)).map(box),
        hit:box(document.querySelector('#tempoHitOv .tempo-hit')),
        numbers:[...document.querySelectorAll('#scoreHeaders [data-bar] > span:first-child')].map(x=>box(x).bottom-root),
        extra:marks.some(x=>/보컬|Dm/.test(x.textContent))};
    });
    assert(!header.extra);
    assert.equal(header.tempos.length,1);
    const {lyric,tempos:[tempo],hit}=header;
    const center=r=>r.y+r.height/2;
    assert(Math.abs(center(lyric)-center(tempo))<5,JSON.stringify(header));
    assert(tempo.right<lyric.left && hit.right<lyric.left,JSON.stringify(header));
    assert(hit.left<tempo.left && hit.right>=tempo.right && hit.top<center(tempo) && hit.bottom>center(tempo),JSON.stringify(header));
    assert.equal(header.numbers.length,2);
    assert(header.numbers.every(y=>Math.abs(y-header.tab+2)<1));
  };
  await checkHeader();
  assert.deepEqual(await page.evaluate(()=>{
    const {drawScoreHeaders,S}=testPart,beats=S.score.tracks[1].staves[0].bars.map(b=>b.voices[0].beats[0]);
    const notes=beats.map(b=>b.notes),read=()=>{drawScoreHeaders();return +document.querySelector('#partEndBars [data-last-note]').dataset.lastNote;};
    try{
      const full=read();beats[0].notes=[];const rest=read();beats[1].notes=[];const empty=read();
      beats[0].notes=notes[0];return [full,rest,empty,read()];
    }finally{beats.forEach((b,i)=>b.notes=notes[i]);drawScoreHeaders();}
  }),[2,2,0,1]);
  await page.evaluate(()=>{localStorage.setItem('gpv.hzAll','1');testPart.S.api.render();});
  await visible(['보컬','일렉기타 1']);
  await checkHeader();
  // Paired notation remains available on pages, even after switching back from horizontal.
  for(const hz of ['0','1','0','1']){
    await page.evaluate(hz=>{
      const {S}=testPart;
      S.score.notices='[오선+타브] 일렉기타 1';
      localStorage.setItem('gpv.hzAll',hz);
      S.api.render();
    },hz);
    await visible(hz==='1'?['보컬','일렉기타 1']:['보컬','일렉기타 1','일렉기타 1']);
    assert.deepEqual(await page.evaluate(()=>{
      const st=testPart.S.score.tracks[1].staves[0];
      return [st.showTablature,st.showStandardNotation];
    }),[true,hz==='0']);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS tempo and first lyric share a line above TAB without overlapping, page and single-line');
  console.log('PASS lyrics without empty staff and one six-line guitar TAB with unchanged pitch');
  console.log('PASS real reload with stale all-parts setting, legacy drum, bass and named guitar duet');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
