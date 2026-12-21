/* 공유 곡을 두 번째 열 때 이 기기 것만 쓰는지 (2026-12-19 수호: 「두 번째 여는데 자기 기기에서 꺼내는 건데 왜 이렇게 오래 걸려? 왜 매번 다운을 받냐?」)
   가짜 공유 서버. 바깥 통신 없음. node tests/open-from-device-check.cjs [viewer.html]  · DATA=<폴더> 면 그 폴더의 진짜 곡으로 시간만 잰다 */
process.chdir(require('path').resolve(__dirname,'..'));
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict'),{chromium}=require('playwright');
const dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab')),A=require(dist+'/alphaTab.js'),st=new A.Settings(),DATA=process.env.DATA;
const primary='https://sooho-sound.hotuni.workers.dev',iso=s=>s.replaceAll(primary,'https://primary.invalid');
const html=iso(fs.readFileSync((process.argv[2]==='--score-only'?null:process.argv[2])||'viewer.html','utf8').replace('    createApi();','    createApi();\n    window.syncScans=0; const scan=auxFixOverlong; auxFixOverlong=(...args)=>{window.syncScans++;return scan(...args);}; window.T={S,SYN,stemAct,stpAe,stemInstState,STP,togglePlay,setSound,writeMaster,get AUX(){return AUX;},mix(){setSound("mix");}};').replace('restoreLast().then(ok =>','if(0) restoreLast().then(ok =>'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),H={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'};
const wav=(sec,f)=>{const n=44100*sec,b=Buffer.alloc(44+n*4);b.write('RIFF',0);b.writeUInt32LE(36+n*4,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(44100,24);b.writeUInt32LE(176400,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*4,40);for(let i=0;i<n;i++){const v=Math.round(Math.sin(i*f*6.28318/44100)*6000*(i%22050<9000?1:.2));b.writeInt16LE(v,44+i*4);b.writeInt16LE(v,46+i*4);}return b;};
const files={},folder='f'.repeat(24);let rows=[{id:folder,title:'시험곡',kind:'folder',folder:'',files:{}}],ids=[];
if(DATA){const a=fs.readFileSync(DATA+'/a.mp3');for(const f of fs.readdirSync(DATA))if(/^[a-f0-9]{24}\.(gp|json)$/.test(f))files[f]=fs.readFileSync(DATA+'/'+f);
  rows=JSON.parse(fs.readFileSync(DATA+'/list.json')).items.filter(x=>files[x.id+'.json']);
  for(const k of Object.keys(files))if(k.endsWith('.json')){const d=JSON.parse(files[k]);if(d.hasAudio){d.audioHash=sha(a);d.type='audio/mpeg';d.name='시험.mp3';files[d.audioId+'.audio']=a;files[k]=Buffer.from(JSON.stringify(d));}}
  ids=['87a07ebd20cf192b96f59ba4','5ea3a069bfb84464690ffb26'];
}else{const a=wav(40,220),h=sha(a),aid='e'.repeat(24);files[aid+'.audio']=a;files['stm1-'+h.slice(0,24)+'.json']=Buffer.from(JSON.stringify({v:1,stems:['vocals','bass','drums','other'],at:1}));
  for(const [k,f] of [['vocal',110],['bass',55],['drums',330],['other',220]])files['stm1-'+h.slice(0,24)+'.s-'+k+'.mp3']=wav(40,f);
  [['베이스','\\tuning G2 D2 A1 E1 \\instrument 33'],['일렉기타 1','\\instrument 30'],['일렉기타 2','\\instrument 29']].forEach(([part,tu],i)=>{const id=String(i+1).repeat(24),name='시험곡('+part+').gp';
    const sc=A.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . \\track "'+part+'" \\staff {tabs} '+tu+' '+Array(20).fill(':4 3.4 2.3 0.3 1.2').join(' | '),st);sc.title='시험곡';files[id+'.gp']=Buffer.from(new A.exporter.Gp7Exporter().export(sc,st));
    const d={v:2,title:'시험곡('+part+')',folder,gpName:name,gp:true,hasAudio:true,audioId:aid,audioHash:h,key:'aud:시험곡('+part+')|20|1',name:'시험곡.wav',type:'audio/wav',sync:{bpm:120,off:0,keep:true},stems:[],at:1000+i};files[id+'.json']=Buffer.from(JSON.stringify(d));ids.push(id);
    rows.push({id,title:d.title,at:d.at,kind:'score',folder,gpName:name,sound:false,files:{gp:true,stems:[]}});});}
(async()=>{const b=await chromium.launch({args:['--no-sandbox','--mute-audio','--autoplay-policy=no-user-gesture-required']}),c=await b.newContext({viewport:{width:1160,height:900},serviceWorkers:'block'});let log=[];
 await c.addInitScript(()=>{window.__gpvNtfyBase='https://test.invalid/x';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';Object.assign(localStorage,{'sooho.shKey':'fixture','gpv.phoneHere':'1','gpv.phone':'pc'});if(!localStorage.getItem('gpv.myInst'))localStorage.setItem('gpv.myInst','베이스');});
 await c.routeWebSocket('**/*',w=>w.close());
 await c.route('**/*',r=>{const q=r.request(),u=new URL(q.url()),p=decodeURIComponent(u.pathname),srv=u.hostname==='primary.invalid',json=o=>r.fulfill({json:o,headers:H});
  if(p.endsWith('/alphaTab.min.js'))return r.fulfill({path:dist+'/alphaTab.min.js',headers:H});
  if(srv){if(q.method()==='OPTIONS')return r.fulfill({status:204,headers:H});if(p.startsWith('/s/')&&q.method()==='GET'&&!/fix-/.test(p)){const n=p.slice(3);log.push(n);return files[n]?r.fulfill({body:files[n],headers:H}):r.fulfill({status:404,headers:H});}
   if(p==='/list')return json({items:rows});if(p==='/check')return json({role:'member'});if(p==='/band/time')return json({now:Date.now()});if(/^\/r2\/[\w-]+$/.test(p))return json({items:[],cursor:null});if(q.method()==='PUT')return json({ok:true});return r.fulfill({status:404,headers:H});}
  if(u.hostname!=='test.invalid')return r.abort();if(p==='/viewer.html')return r.fulfill({contentType:'text/html; charset=utf-8',body:html,headers:H});
  if(p==='/server-failover.js')return r.fulfill({contentType:'application/javascript',body:iso(fs.readFileSync('server-failover.js','utf8'))});
  if(/^\/[\w./-]+$/.test(p)&&!p.includes('..')&&fs.existsSync('.'+p)&&fs.statSync('.'+p).isFile())return r.fulfill({path:'.'+p,headers:H});return r.fulfill({status:404,headers:H});});
 const errs=[],cpu=+(process.env.CPU||1);
 const open=async(name,id,all)=>{const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));log=[];
  if(cpu>1)await(await c.newCDPSession(p)).send('Emulation.setCPUThrottlingRate',{rate:cpu});
  await p.addInitScript(a=>localStorage.setItem('gpv.myInst',a),all?'모든 파트':'베이스');
  await p.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.T?.S.api&&window.__gpvShared,null,{timeout:60000});await p.waitForTimeout(2500);
  const row=rows.find(x=>x.id===id),t0=Date.now();await p.evaluate(x=>{window.j0=__gpvJank.evs.length;__gpvJank.evs.length=0;__gpvShared.open({...x});},{...row,allParts:!!all});
  await p.waitForFunction(()=>T.S.score&&T.S.layoutReady&&T.AUX.name&&T.AUX.bytes,null,{timeout:90000});const tA=Date.now()-t0;
  if(!DATA && process.argv.includes('--score-only')){
    await p.waitForFunction(()=>T.AUX.stem&&T.AUX.mix);
    await p.evaluate(()=>T.setSound('audio'));await p.waitForTimeout(600);
    await p.evaluate(()=>{
      const {S,AUX,stemAct,stemInstState,writeMaster}=T;
      for(const n of StemEngine.SOURCES)if(!AUX.mix.m[n])stemAct('mute-'+n);
      writeMaster('synth',true); stemAct('inst-bass');
    });
    await p.waitForFunction(()=>T.S.mixReady&&T.SYN.el?.readyState>=2,null,{timeout:16000});
    const result=await p.evaluate(async()=>{
      const {S,SYN,togglePlay,stpAe}=T;
      if(!SYN.el)return false;
      const ctx=new AudioContext();await ctx.resume();
      const node=ctx.createMediaElementSource(SYN.el),an=ctx.createAnalyser();
      node.connect(an);an.connect(ctx.destination);
      togglePlay();
      let peak=0;const buf=new Float32Array(1024);
      for(let j=0;j<80;j++){
        await new Promise(r=>setTimeout(r,50));an.getFloatTimeDomainData(buf);
        peak=Math.max(peak,...buf); if(peak>.002)break;
      }
      return {peak,paused:SYN.el.paused,master:stpAe()?.muted,playing:S.playing};
    });
    console.log('signal',result);assert(result.peak>.002&&result.master);
    await p.close();return;
  }
  await p.evaluate(()=>T.mix());await p.waitForTimeout(400);
  const tB=await p.waitForFunction(()=>T.S.mixReady&&performance.now(),null,{timeout:120000}).then(()=>Date.now()-t0,()=>-1);
  await p.waitForTimeout(6000);
  if(!DATA){
    const same=await p.evaluate(async item=>{
      const {S,AUX}=T,score=S.score,file=S.curFiles[0],audio=AUX.bytes,sync=AUX.sync,rev=S.mediaRev;
      const start=performance.now();
      await __gpvShared.open(item);
      return {kept:score===S.score&&file===S.curFiles[0]&&audio===AUX.bytes&&sync===AUX.sync&&rev===S.mediaRev,scans:window.syncScans,ms:performance.now()-start};
    },{...row,allParts:!!all});
    console.log('열린 곡 재선택',same);
    assert(same.kept,'이미 연 곡을 다시 로딩함');assert.equal(same.scans,0);
  }
  const ev=await p.evaluate(()=>__gpvJank.evs.map(x=>x.t.toFixed(1)+':'+x.ev)),stem=await p.evaluate(()=>!!T.AUX.stem);
  const big=log.filter(n=>/\.(audio|gp|mp3|pdf)$/.test(n));console.log('\n## '+name+' 악보 '+tA+'ms · 소리 준비 '+tB+'ms · 받은 파일 '+big.length+' '+big.join(' ').replace(/[a-f0-9]{18}\./g,'….')+' · 나눈 음원 '+stem);
  if(process.env.V)console.log(ev.filter(e=>!/오래|멈춤/.test(e)).join(' | '));await p.close();return {big,stem,ev};};
 if(!DATA && process.argv.includes('--score-only')){await open('악보 단독',ids[0]);await b.close();return;}
 const r1=await open('처음',ids[0]),r2=await open('다시(새로 켬)',ids[0]),r3=await open('같은 곡의 다른 파트',ids[1]),r4=await open('모든 파트',ids[0],true),r5=await open('모든 파트 다시',ids[0],true);
 if(!DATA){assert(r1.big.some(n=>n.endsWith('.audio'))&&r1.big.filter(n=>n.endsWith('.mp3')).length===4&&r1.stem,'처음에는 음원·나눈 음원까지 받음');
  assert.equal(r2.big.length,0,'다시 열 때 받은 파일');assert(r2.stem);assert.deepEqual(r3.big.filter(n=>!n.endsWith('.gp')),[],'다른 파트: 음원은 이 기기 것');assert(r3.stem);assert.deepEqual(r4.big,['3'.repeat(24)+'.gp'],'모든 파트: 처음 보는 파트만');assert.equal(r5.big.length,0,'모든 파트 다시');console.log('통과');}
 if(errs.length)console.log('오류',[...new Set(errs)]);await b.close();
})().catch(e=>{console.error(e.message);process.exit(1);});
