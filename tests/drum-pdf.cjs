// 오프라인 브라우저 검사. 실제 앱, 회원 자료, 저장 서버는 사용하지 않는다.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=path.resolve(__dirname,'..');
(async()=>{
 const b=await chromium.launch();
 try{
  const page=await b.newPage({serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.routeWebSocket('**/*',w=>w.close());
  await page.route('**/*',route=>{
    const u=new URL(route.request().url()),file=u.pathname.slice(1);
    if(u.hostname!=='test.invalid')return route.abort();
    if(file.startsWith('atfont/') && process.env.AT_DIST)return route.fulfill({path:path.join(process.env.AT_DIST,'font',path.basename(file))});
    if(file==='capture7.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:fs.readFileSync(path.join(base,file),'utf8')
      .replace('window.__cap7 = S;', 'window.__cap7 = S;window.testPDF={pdfName,setCaptureName,makePdf,playPlan,playTab,rebuild,makeDrumGP,playImages,reviewNumbers,setRadio};')});
    if(/^[\w.-]+\.js$/.test(file)&&fs.existsSync(path.join(base,file)))return route.fulfill({path:path.join(base,file)});
    return route.fulfill({status:404,body:''});
  });
  await page.goto('https://test.invalid/capture7.html');
  const warnings=await page.evaluate(()=>testPDF.reviewNumbers([{bars:[5,5,7,null,10].map(sourceNumber=>({sourceNumber}))}]));
  assert.match(warnings,/5 → 5 중복 확인/);
  assert.match(warnings,/5 → 7 건너뜀 확인/);
  assert.match(warnings,/4번째 번호 미확인/);
  assert.doesNotMatch(warnings,/7 → 10/);
  const results=await page.evaluate(async()=>{
    const D=SoohoDrums,S=window.__cap7,{pdfName,setCaptureName}=testPDF;
    const c=document.createElement('canvas');c.width=940;c.height=170;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='black';
    for(let j=0;j<5;j++)ctx.fillRect(20,86+10*j,900,1);
    for(let j=0;j<=4;j++)ctx.fillRect(20+j*225,86,1,41);
    for(let j=0;j<4;j++)for(let k=0;k<8;k++){
      const x=56+j*225+24*k;
      for(let t=-4;t<=4;t++){ctx.fillRect(x+t,80+t,1,3);ctx.fillRect(x+t,80-t,1,3);}
      if(k%2===0)ctx.fillRect(x-5,k%4?97:117,11,8);
    }
    S.requestedPart=+document.querySelector('input[name=guitar]:checked').value;S.systems=[{src:c,on:true,g:10}];S.guitar=0;S.pages=[c];S.longs=[c];
    const names=[];
    for(const name of ['연습곡-홍길동.mp4','연습곡 드럼커버 - 홍길동.mp4','연습곡(드럼).mp4','홍길동 - 연습곡.mp4']){
      setCaptureName(name);names.push(pdfName());
    }
    S.guitar=2;names.push(pdfName());S.guitar=0;
    const rows=[];
    for(const bpm of [null,92,126,136]){
      ctx.fillStyle='white';ctx.fillRect(0,0,940,65);
      ctx.fillStyle='#444';ctx.font='18px "Times New Roman"';ctx.fillText(bpm?'= '+bpm:'75',23,47);
      const m=D.draft('연습곡');
      D.append(m,{w:c.width,h:c.height,data:ctx.getImageData(0,0,c.width,c.height).data});
      if(bpm===92){
        const f={w:c.width,h:c.height,data:ctx.getImageData(0,0,c.width,c.height).data};
        const stopped=D.draft('중지');
        await D.inspectDraft(stopped,async add=>{
          const button=document.querySelector('dialog button');
          setTimeout(()=>button.click(),18);
          await add(f);
          await add(f);
        });
        if(!stopped.stopped||stopped.audit.at(-1).tries!==0||stopped.bars.length!==2*m.bars.length||
           D.compareReadings(stopped).checked||document.querySelector('dialog'))throw Error('재검사 중지 실패');
        const test=D.draft('영상'),row=Cap7.repeatRow(f,true);
        await D.inspectDraft(test,add=>add(f,null,row?.lines,row));
        if(JSON.stringify(test.bars)!==JSON.stringify(m.bars)||!test.audit[0].tries)throw Error('공통 판독 불일치');
        const fake=D.draft('검사');
        fake.bars=[m.bars[0]];fake.audit=[{ref:m.bars[0]}];
        const other=JSON.parse(JSON.stringify(fake.bars));other[0][0].push(999);
        if(!(D.compareReadings(fake,other).pct<100)||!D.compareReadings(fake,other).flags.length)throw Error('오류 미검출');
      }
      const result=D.suggestTempo(m);
      if(bpm===126){
        m.starts=[[0,0],[4,8],[8,16]];
        await D.recall(m);
        const finished=D.review(m);
        await Promise.resolve();
        const dialog=document.querySelector('dialog');
        rows.push([+dialog.querySelector('input').value,dialog.textContent.includes('악보에서 읽음')]);
        const shot=dialog.querySelector('.tempoShot');await shot.decode();
        // 빠르기 숫자 바로 둘레만 오린다. 줄 전체(940×170)가 아니어야 한다.
        if(!(shot.naturalWidth>40&&shot.naturalWidth<200&&shot.naturalHeight<70))throw Error('빠르기 그림 '+shot.naturalWidth+'×'+shot.naturalHeight);
        dialog.close();await finished;
      }
      rows.push(result.bpm);
    }
    document.querySelector('#pdf').disabled=false;
    return {names,rows,video:D.suggestTempo({starts:[[0,0],[4,10],[8,20]]}).bpm,text:D.textTempo('♩ = 126')};
  });
  await page.evaluate(async()=>{
    const D=SoohoDrums,c=__cap7.systems[0].src;
    const make=(title='same',alter=false)=>{
      const m=D.draft(title),data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      if(alter)data[(90*c.width+50)*4]^=1;
      D.append(m,{w:c.width,h:c.height,data});return m;
    };
    const open=async m=>{
      const done=D.review(m);
      while(!document.querySelector('dialog'))await new Promise(r=>setTimeout(r,10));
      const dialog=document.querySelector('dialog');
      return {done,click:label=>[...dialog.querySelectorAll('button')].find(b=>b.textContent===label).click(),
        hit:()=>dialog.querySelector('[aria-label="킥 1번째 16분음표"]').click(),
        approve:()=>dialog.querySelector('div label input[type=checkbox]').click()};
    };
    const check=(v,label)=>{if(!v)throw Error(label);};
    const fetch0=window.fetch;
    try{
      const m=make('astra'),before=JSON.stringify(m.bars),answer=m.bars[0][0].includes(49)?[38]:[49];
      window.fetch=async(url,req)=>{
        const body=JSON.parse(req.body);
        return Response.json({ok:true,model:'gpt-6.3-astra',session:'test',bars:body.bars?.map(({bar})=>({
          bar,sure:bar!==3,edits:[{slot:1,ids:bar===2?[999]:answer}]
        }))});
      };
      const done=D.review(m,{quick:true,current:()=>true,progress:()=>{}});
      while(!document.querySelector('dialog'))await new Promise(r=>setTimeout(r,10));
      const dlg=document.querySelector('dialog'),click=label=>[...dlg.querySelectorAll('button')].find(b=>b.textContent===label).click();
      check(JSON.stringify(m.bars)===before,'AI edited before approval');
      click('남은 수정안 모두 적용');
      check(m.bars[0][0][0]===answer[0],'proposal not applied');
      check(JSON.stringify(m.bars.slice(1,3))===JSON.stringify(JSON.parse(before).slice(1,3)),'uncertain or bad instrument applied');
      click('확인하고 드럼 파트에 적용');await done;
      check(!(await D.recall(make('astra'))).applied.size,'proposal learned automatically');
      const part=make('part'),saved=JSON.stringify(part.bars);
      const close=D.review(part,{forPart:true});
      while(!document.querySelector('dialog'))await new Promise(r=>setTimeout(r,10));
      const modal=document.querySelector('dialog');
      const byName=name=>[...modal.querySelectorAll('button')].find(b=>b.textContent===name);
      const ai=byName('AI 원본 재검수');
      ai.click();
      for(let wait=0;ai.disabled&&wait<300;wait++)await new Promise(r=>setTimeout(r,10));
      check(!ai.disabled&&part.uncertain.has(0)&&part.uncertain.has(1),'AI conflict lost');
      check(byName('파트 적용 보류').disabled&&JSON.stringify(part.bars)===saved,'unsafe part');
      byName('기존 악보 유지').click();check(!await close,'cancelled part');
    }finally{window.fetch=fetch0;}
    let t=await open(make());t.hit();t.approve();t.click('취소');await t.done;
    check(!(await D.recall(make())).applied.size,'cancel learned');
    t=await open(make());t.hit();t.click('GP 만들기');await t.done;
    check(!(await D.recall(make())).applied.size,'unconfirmed learned');
    t=await open(make());t.hit();t.approve();t.click('GP 만들기');await t.done;
    check((await D.recall(make())).applied.has(0),'confirmed missing');
    check(!(await D.recall(make('different'))).applied.size,'other song');
    check(!(await D.recall(make('same',true))).applied.size,'other pixels');
    t=await open(make());t.click('기억 지우기');t.click('GP 만들기');await t.done;
    check(!(await D.recall(make())).applied.size,'forget failed');
  });
  console.log('PASS confirmed local corrections, cancel, title, pixel change and removal');
  assert.deepEqual(results.names,[...Array(4).fill('연습곡(드럼).pdf'),'연습곡(기타2).pdf']);
  assert.deepEqual(results.rows,[120,92,[126,true],126,136]);
  assert.equal(results.video,96);assert.equal(results.text,126);
  const result=await page.evaluate(async()=>{
    const {playPlan,playTab,rebuild}=testPDF,c=__cap7.systems[0].src,x=c.getContext('2d');
    x.fillStyle='black';
    x.fillRect(238,86,4,41);x.fillRect(699,86,4,41);
    for(const y of [101,111])for(const px of [253,687])x.fillRect(px-2,y-2,4,4);
    const clean=document.createElement('canvas');clean.width=1880;clean.height=340;
    clean.getContext('2d').drawImage(c,0,0,1880,340);
    __cap7.lines=[{src:clean,rsrc:c,g:20}];__cap7.lines.direct=true;
    const tab={bars:[1,2,3,4].map(i=>({beats:[{notes:[{fret:i}]}]}))};
    const plan=playPlan(__cap7.lines,tab),expanded=playTab(tab,plan);
    const numbers=[],fill=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,...args){if(/^\d+$/.test(text))numbers.push(+text);return fill.call(this,text,...args);};
    const done=await rebuild(false);
    CanvasRenderingContext2D.prototype.fillText=fill;
    return [done,plan.order,expanded.bars.map(b=>b.beats[0].notes[0].fret),numbers,tab.bars.length];
  });
  assert.deepEqual(result,[true,[0,1,2,1,2,3],[1,2,3,2,3,4],[],4]);
  for(const id of ['pdf','capPdf','longPdf']){
    const downloading=page.waitForEvent('download',{timeout:6000});
    await page.evaluate(id=>{const btn=document.getElementById(id);btn.disabled=false;btn.click();},id);
    assert.equal((await downloading).suggestedFilename(),id==='pdf'?'연습곡(드럼)-한방향.pdf':'연습곡(드럼).pdf');
  }
  if(process.env.AT_DIST){
    await page.addScriptTag({path:path.join(process.env.AT_DIST,'alphaTab.min.js')});
    const gp=await page.evaluate(async()=>{
      let info;
      const review=SoohoDrums.review,save=TabGP.save;
      try{
        SoohoDrums.review=async m=>{info=[m.bars.length,m.preview.length];return true;};
        TabGP.save=async (bytes,name)=>{
          const s=alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes,new alphaTab.Settings());
          info.push(name,s.masterBars.length,s.tracks[0].isPercussion);
          return {};
        };
        await testPDF.makeDrumGP(true);
        return info||document.querySelector('#saveMsg').textContent;
      }finally{SoohoDrums.review=review;TabGP.save=save;}
    });
    assert.deepEqual(gp,[6,6,'연습곡(드럼)-한방향.gp',6,true]);
    const check=await page.evaluate(async()=>{
      const S=__cap7,T=testPDF,c=S.systems[0].src;
      const canvas=document.createElement('canvas');
      canvas.width=c.width;canvas.height=c.height;
      const x=canvas.getContext('2d');x.drawImage(c,0,0);
      x.fillStyle='black';x.font='11px Arial';x.fillText('5',24,69);
      const one={src:canvas,g:10,on:true};
      const plan=T.playPlan([one]),out=T.playImages([canvas],plan)[0],pad=out.height-plan.rows[0].lower-1;
      const dark=(im,y)=>im.getContext('2d').getImageData(23,y,9,13).data.some((v,i)=>i%4===0 && v<170);
      const cleaned=[dark(canvas,58),dark(out,58+pad),plan.rows[0].oldNumbers.length];
      const before=S.lines;S.lines=[one];T.setRadio('draw','new');
      document.getElementById('drumTempo').value=135;
      const done=await T.rebuild(true);
      if(!done)return document.getElementById('repeatInfo').textContent;
      const gp=S.drumGP.bytes,sc=alphaTab.importer.ScoreLoader.loadScoreFromBytes(gp,new alphaTab.Settings());
      let same=false;
      const save=TabGP.save;
      try{TabGP.save=async b=>{same=b===gp;return {};};await T.makeDrumGP(true);}
      finally{TabGP.save=save;S.lines=before;}
      return [cleaned,sc.masterBars.length,sc.tempo,sc.tracks[0].isPercussion,S.pages.length,same];
    });
    assert.deepEqual(check,[[true,true,1],6,135,true,1,true]);
    const gpDownload=page.waitForEvent('download',{timeout:6000});
    await page.evaluate(()=>document.querySelector('#gp').click());
    const file=await gpDownload;
    assert.match(file.suggestedFilename(),/\.gp$/);
    assert.equal(fs.readFileSync(await file.path()).subarray(0,2).toString(),'PK');
    const retry=page.waitForEvent('download',{timeout:6000});
    await page.locator('#saveMsg + span a').click();
    assert.equal((await retry).suggestedFilename(),file.suggestedFilename());
    const native=await page.evaluate(async()=>{
      const saved=[];
      window.SoohoNative={saveFile(name,mime,b64){
        saved.push([name.split('.').pop(),atob(b64).slice(0,2)]);
        return 'Download/'+name;
      }};
      try{
        for(const id of ['capPdf','pdf','gp']){
          const btn=document.getElementById(id);btn.disabled=false;btn.click();
          while(btn.disabled)await new Promise(r=>setTimeout(r,20));
        }
        window.SoohoNative.saveFile=()=>'';
        await testPDF.makeDrumGP(true);
        return [saved,document.getElementById('saveMsg').textContent];
      }finally{delete window.SoohoNative;}
    });
    assert.deepEqual(native[0],[['pdf','%P'],['pdf','%P'],['gp','PK']]);
    assert.match(native[1],/저장하지 못/);
    console.log('PASS PDF/GP browser download, retry and Android bridge success/failure');
    console.log('PASS original printed number retained without modifying source, drum engraving, same GP and manual tempo');

  }
  if(process.env.AT_DIST){
    const recovered=await page.evaluate(async()=>{
      const S=__cap7,T=testPDF,before=S.lines;
      const c=document.createElement('canvas'); c.width=940;c.height=340;
      const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,c.width,c.height);
      for(const top of [86,256]){
        x.fillStyle='black';
        for(let j=0;j<5;j++)x.fillRect(20,top+10*j,900,1);
        for(let j=0;j<5;j++){
          x.fillStyle=j===2?'#d1d1d1':'black';
          x.fillRect(20+225*j,top,1,41);
        }
        // 킥의 긴 기둥과 빔에 닿는 짧은 기둥은 마디선이 아니다.
        for(const [px,up] of [[112,26],[329,10],[616,18]]){
          x.fillRect(px,top-up,2,up+36);
          x.fillRect(px-9,top+32,10,7);
          x.fillRect(px,top-up,22,4);
        }
        x.fillStyle='white';x.fillRect(695,top+13,1,5);
      }
      T.setCaptureName('연주자 - 테스트!ㅣ드럼커버ㅣDRUM SHEET.mp4');
      S.lines=[{src:c,g:10,on:true}];T.setRadio('draw','new');
      try{
        const ok=await T.rebuild(true);
        if(!ok)return document.getElementById('repeatInfo').textContent;
        const score=alphaTab.importer.ScoreLoader.loadScoreFromBytes(S.drumGP.bytes,new alphaTab.Settings());
        return [T.pdfName(),S.playPlan.rows.map(r=>r.bars.length),S.playPlan.original,score.masterBars.length];
      }finally{S.lines=before;}
    });
    assert.deepEqual(recovered,['테스트!(드럼).pdf',[4,4],8,8]);
    console.log('PASS drum stems, faint and broken boundaries, two staves and GP bar count');
  }
  const endings=await page.evaluate(()=>{
    const c=__cap7.systems[0].src,x=c.getContext('2d');x.font='16px Arial';
    for(const [pos,n] of [[470,1],[695,2]]){
      x.fillRect(pos,32,215,1);x.fillRect(pos,32,1,14);x.fillText(n+'.',pos+7,50);
    }
    const plan=testPDF.playPlan(__cap7.lines);
    return [plan.rows[0].bars.map(b=>b.ending),plan.order];
  });
  assert.deepEqual(endings,[[0,0,1,2],[0,1,2,1,3]]);
  const straight=await page.evaluate(()=>{
    document.getElementById('playedOrder').checked=true;
    return testPDF.playPlan(__cap7.lines).order;
  });
  assert.deepEqual(straight,[0,1,2,3]);
  assert.deepEqual(errors,[]);
  console.log('PASS step 5 PDF without generated numbers, repeat playback, first/second endings and already played order');
  console.log('PASS PDF suggestion, drum review, printed tempo before video, video fallback and no marking');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
