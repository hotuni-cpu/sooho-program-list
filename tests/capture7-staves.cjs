// 1단/2단 자동 고르기: 앞 곡에서 고른 값이 다음 곡으로 넘어가지 않는다. 실제 파일 고르기 → 캡처 단추 흐름, 바깥 요청 없음.
const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'staves-'));
(async()=>{
  const b=await chromium.launch();
  try{
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:1200,height:900}}),errors=[];
    await ctx.route('**/*',r=>{
      const f=new URL(r.request().url()).pathname.slice(1);
      if(/^[\w.-]+\.(js|html)$/.test(f)&&fs.existsSync(f))return r.fulfill({path:f,contentType:f.endsWith('html')?'text/html; charset=utf-8':'text/javascript'});
      return r.abort();
    });
    const open=async()=>{const p=await ctx.newPage();await p.addInitScript(()=>{window.claude={};});   // 클로드 창과 같은 조건
      p.on('pageerror',e=>errors.push(e.message));await p.goto('https://test.invalid/capture7.html');await p.waitForTimeout(1200);return p;};
    // 악보 그림을 만들어 영상으로
    const draw=await b.newPage();
    const make=async(name,score,strings,seed)=>{
      const url=await draw.evaluate(({score,strings,seed})=>{
        const c=document.createElement('canvas');c.width=1280;c.height=720;const g=c.getContext('2d');
        g.fillStyle='#fff';g.fillRect(0,0,1280,720);g.fillStyle='#000';
        const top=score?230:160,gap=18,bot=top+gap*(strings-1);
        if(score)for(let i=0;i<5;i++)g.fillRect(40,90+i*14,1200,2);
        for(let i=0;i<strings;i++)g.fillRect(40,top+i*gap,1200,2);
        for(let x=40;x<=1240;x+=300){if(score)g.fillRect(x,90,2,58);g.fillRect(x,top,2,bot-top+2);}
        g.font='bold 17px sans-serif';g.textAlign='center';g.textBaseline='middle';
        for(let i=0;i<16;i++){const x=80+i*73,y=top+((i*seed)%strings)*gap;g.fillStyle='#fff';g.fillRect(x-7,y-8,14,17);g.fillStyle='#000';g.fillText(String((i*seed+3)%9),x,y+1);g.fillRect(x,bot+14,2,34);if(score){g.beginPath();g.arc(x,97+((i*seed)%7)*7,6,0,7);g.fill();}}
        return c.toDataURL('image/png');
      },{score,strings,seed});
      const png=path.join(dir,name+'.png'),out=path.join(dir,name+'.webm');
      fs.writeFileSync(png,Buffer.from(url.split(',')[1],'base64'));
      execFileSync('ffmpeg',['-v','error','-y','-loop','1','-i',png,'-t','4','-r','10','-pix_fmt','yuv420p','-c:v','libvpx','-b:v','4M',out]);
      return out;
    };
    const pair=await make('pair',true,6,5),tab=await make('tab',false,6,5),bass=await make('bass',false,4,3);
    const state=p=>p.evaluate(()=>[document.querySelector('input[name=staves]:checked').value,document.getElementById('stavesMsg').textContent,!!__cap7.manualStaves,__cap7.systems.length]);
    const cap=async(p,f,pick)=>{
      const old=await p.evaluate(()=>__cap7.capId||0);
      await p.setInputFiles('#vf',f);          // 새 영상을 넣으면 캡처는 저절로 시작된다
      if(pick)await choose(p,pick);
      await p.waitForFunction(o=>(__cap7.capId||0)!==o&&!__cap7.busy,old,{timeout:60000});
      return state(p);
    };
    const choose=(p,v)=>p.evaluate(v=>{const e=document.querySelector(`input[name=staves][value="${v}"]`);e.checked=true;e.dispatchEvent(new Event('change',{bubbles:true}));},v);
    let p=await open(),r;
    r=await cap(p,tab);console.log('타브만',r);assert.equal(r[0],'1');assert.ok(r[3]>0);
    r=await cap(p,pair);console.log('오선+타브',r);assert.equal(r[0],'2');
    await choose(p,'2');
    r=await cap(p,tab);console.log('2단 고른 뒤 타브 영상',r);assert.equal(r[0],'1');assert.match(r[1],/타브만/);
    await choose(p,'2');
    r=await cap(p,bass);console.log('2단 고른 뒤 베이스 영상',r);assert.equal(r[0],'1');
    // 이 곡에 직접 고른 값은 지킨다: 캡처 전에 고름, 같은 영상 다시 캡처, 다시 열기
    r=await cap(p,tab,'2');console.log('캡처 전에 2단 고름',r);assert.equal(r[0],'2');
    const id=await p.evaluate(()=>__cap7.capId);await p.evaluate(()=>document.getElementById('go').click());
    await p.waitForFunction(o=>__cap7.capId!==o&&!__cap7.busy,id,{timeout:60000});
    r=await state(p);console.log('같은 영상 다시 캡처',r);assert.equal(r[0],'2');
    await p.waitForTimeout(2500);await p.close();p=await open();await p.waitForFunction(()=>__cap7.systems.length>0,null,{timeout:20000});await p.waitForTimeout(500);
    r=await state(p);console.log('다시 열기',r);assert.equal(r[0],'2');assert.equal(r[2],true);
    // 예전 판이 남긴 기록(다른 곡에서 넘어온 2단)은 그림을 보고 다시 고른다
    await p.evaluate(()=>new Promise((ok,no)=>{
      indexedDB.databases().then(async l=>{for(const d of l)await new Promise(done=>{const q=indexedDB.open(d.name);q.onsuccess=()=>{const db=q.result;const ns=[...db.objectStoreNames];if(!ns.length){db.close();return done();}
        const t=db.transaction(ns,'readwrite');for(const n of ns){const s=t.objectStore(n),c=s.openCursor();c.onsuccess=()=>{const k=c.result;if(!k)return;const v=k.value;let hit=0;const dig=(m,n)=>{if(!m||typeof m!=='object'||n>6||m instanceof Blob||ArrayBuffer.isView(m))return;if(typeof m.metaText==='string'){const j=JSON.parse(m.metaText);if('stavesPick' in j){dig(j,n+1);m.metaText=JSON.stringify(j);}}if('stavesPick' in m){delete m.stavesPick;m.staves='2';m.manualStaves=true;hit++;}for(const z of Object.values(m))dig(z,n+1);};dig(v,0);window.__old=(window.__old||0)+hit;if(hit)k.update(v);k.continue();};}
        t.oncomplete=()=>{db.close();done();};t.onerror=no;};});ok();}).catch(no);
    }));
    assert.ok(await p.evaluate(()=>window.__old>0),'예전 기록 흉내');
    await p.close({runBeforeUnload:false});p=await open();await p.waitForFunction(()=>__cap7.systems.length>0,null,{timeout:20000});await p.waitForTimeout(500);
    r=await state(p);console.log('예전 기록 열기',r);assert.equal(r[0],'1');
    // 악보에 제목이 없는 영상: 제목 확인에 영상 앞부분 장면이 한 장의 그림으로 함께 간다 (가짜 도우미)
    const card=path.join(dir,'card.png'),mix=path.join(dir,'mix.webm');
    fs.writeFileSync(card,Buffer.from((await draw.evaluate(()=>{const c=document.createElement('canvas');c.width=1280;c.height=720;const g=c.getContext('2d');g.fillStyle='#c00';g.fillRect(0,0,1280,720);g.fillStyle='#fff';g.font='90px sans-serif';g.fillText('Song Title',300,380);return c.toDataURL();})).split(',')[1],'base64'));
    execFileSync('ffmpeg',['-v','error','-y','-loop','1','-t','3','-i',card,'-loop','1','-t','5','-i',path.join(dir,'tab.png'),'-filter_complex','concat=n=2:v=1','-r','10','-pix_fmt','yuv420p','-c:v','libvpx','-b:v','4M',mix]);
    const q=await ctx.newPage();q.on('pageerror',e=>errors.push(e.message));await q.goto('https://test.invalid/capture7.html');await q.waitForTimeout(1200);
    await q.evaluate(()=>{window.sent=[];window.fetch=async(u,o)=>{const ok={ok:true,model:'gpt-6.3-astra'};if(String(u).endsWith('/status'))return Response.json({...ok,songReview:true,session:'x'});if(String(u).endsWith('/song-review')){window.sent.push(JSON.parse(o.body));return Response.json({...ok,title:'Song Title',artist:'Singer',sure:true});}throw Error('막음');};document.getElementById('autoAstra').checked=false;});
    await q.setInputFiles('#vf',mix);await q.waitForFunction(()=>__cap7.systems.length>0&&!__cap7.busy,null,{timeout:60000});
    await q.evaluate(()=>document.getElementById('songReview').click());await q.waitForFunction(()=>/검토 ·|미완료/.test(document.getElementById('songStatus').textContent)||!document.getElementById('songApply').hidden,null,{timeout:30000});
    const sent=await q.evaluate(()=>sent);assert.equal(sent.length,1);assert.equal(sent[0].images.length,1,'도우미는 그림 한 장만 받는다');assert.ok(sent[0].images[0].length<1400000);
    if(process.env.SHOT)fs.writeFileSync(process.env.SHOT,Buffer.from(sent[0].images[0].split(',')[1],'base64'));
    const red=await q.evaluate(async u=>{const i=new Image();i.src=u;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const g=c.getContext('2d');g.drawImage(i,0,0);const d=g.getImageData(0,0,c.width,c.height).data;let n=0;for(let k=0;k<d.length;k+=4)if(d[k]>150&&d[k+1]<60)n++;return n/(c.width*c.height);},sent[0].images[0]);
    console.log('제목 장면이 차지한 넓이',red.toFixed(2),await q.evaluate(()=>[title.value,artist.value,songStatus.textContent].join(' | ')));assert.ok(red>.1);
    assert.deepEqual(errors,[]);
    console.log('PASS 1단·2단 자동 고르기, 제목 장면');
  }finally{await b.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
