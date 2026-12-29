/* 정답을 아는 연습 악보 채점기 (2026-11-30)
   악보 그리기 엔진(alphaTab, 1번 뷰어와 같은 것)으로 정답을 아는 타브 악보를 만들어 그림으로 찍고,
   인식 엔진(score-v3/v4 + tabscan)이 읽은 것과 정답을 자동으로 비교한다. 사람·Claude 없이 점수가 나온다.
   실행: node tests/gpbench.js [악보 수=6] [--save 폴더]   (playwright 필요. alphaTab 은 ALPHATAB_DIR 또는 npm 에서 자동으로 받음)
   종류(KINDS)를 늘려 가며 아직 못 읽는 기호(gp-symbols.md)를 하나씩 가르친다. */
const {chromium}=require('playwright');const fs=require('fs'),path=require('path'),os=require('os'),cp=require('child_process');
const root=path.resolve(__dirname,'..');const N=Math.max(1,parseInt(process.argv[2])||6);const si=process.argv.indexOf('--save'),SAVE=si>0?process.argv[si+1]:null;
function alphaTabDir(){if(process.env.ALPHATAB_DIR&&fs.existsSync(path.join(process.env.ALPHATAB_DIR,'alphaTab.js')))return process.env.ALPHATAB_DIR;
  const c=path.join(os.tmpdir(),'sooho-alphatab-1.8.4'),d=path.join(c,'package','dist');if(fs.existsSync(path.join(d,'alphaTab.js')))return d;
  fs.mkdirSync(c,{recursive:true});cp.execSync('npm pack @coderline/alphatab@1.8.4 --silent',{cwd:c,stdio:'pipe'});const t=fs.readdirSync(c).find(f=>/\.tgz$/.test(f));cp.execSync('tar xzf '+JSON.stringify(t),{cwd:c});return d;}
// 씨앗으로 정해지는 난수
function rng(seed){let s=seed>>>0||1;return()=>{s^=s<<13;s>>>=0;s^=s>>>17;s^=s<<5;s>>>=0;return s/4294967296;};}
/* 악보 종류. make(r) -> {tex, bars:[[{rest,notes:[{s,f,dead}],d}]] , strings} */
function melody(r,o){const strings=o.strings,bars=[],tex=[];let pos=2+Math.floor(r()*5);
  for(let b=0;b<o.bars;b++){let left=16,beats=[],t=[];while(left>0){let ds=o.durs.filter(d=>16/d<=left),d=ds[Math.floor(r()*ds.length)],u=16/d;
      if(r()<o.rest){beats.push({rest:true,d});t.push('r.'+d);}
      else{const n=r()<(o.chord||0)?2:1,used={},notes=[];for(let k=0;k<n;k++){let s;do{s=1+Math.floor(r()*strings);}while(used[s]);used[s]=1;let f=r()<.15?0:Math.max(0,Math.min(o.maxFret,pos+Math.floor(r()*5)-2));const dead=r()<(o.dead||0);notes.push({s,f,dead});}
        if(r()<.2)pos=Math.max(1,Math.min(o.maxFret-2,pos+Math.floor(r()*7)-3));beats.push({notes,d});const one=q=>(q.dead?'x':q.f)+'.'+q.s;t.push(notes.length>1?'('+notes.map(one).join(' ')+').'+d:one(notes[0])+'.'+d);}
      left-=u;}bars.push(beats);tex.push(t.join(' '));}
  return {tex:'\\track "" \\staff{tabs} '+(strings===4?'\\tuning (G2 D2 A1 E1) ':'')+tex.join(' | '),bars,strings};}
const KINDS=[
 {name:'베이스 4줄 (4·8분)',make:r=>melody(r,{strings:4,bars:8,durs:[4,8],rest:.12,maxFret:12}),scale:1.3},
 {name:'기타 6줄 (4·8분)',make:r=>melody(r,{strings:6,bars:8,durs:[4,8],rest:.1,maxFret:12}),scale:1.3},
 {name:'기타 6줄 (16분·화음)',make:r=>melody(r,{strings:6,bars:8,durs:[4,8,16],rest:.1,maxFret:15,chord:.25}),scale:1.3},
 {name:'높은 프렛 (두 자리)',make:r=>melody(r,{strings:6,bars:8,durs:[4,8],rest:.08,maxFret:22}),scale:1.3,high:true},
 {name:'작은 악보',make:r=>melody(r,{strings:6,bars:8,durs:[4,8],rest:.1,maxFret:12}),scale:.85},
 {name:'뮤트 X 섞임',make:r=>melody(r,{strings:4,bars:8,durs:[4,8],rest:.1,maxFret:9,dead:.2}),scale:1.3},
 // 기둥 없는 온음표 하나뿐인 마디가 통째로 사라지던 실수 (2026-12-29 자습). 2분음표는 이 그림에서 4분음표와 똑같이 그려져 정답을 가릴 수 없으므로 넣지 않는다
 {name:'온음표 섞임',make:r=>melody(r,{strings:6,bars:8,durs:[1,4,8],rest:.05,maxFret:12}),scale:1.3},
];
const PAGE=`<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff"><div id="at" style="width:1300px"></div><script src="/AT/alphaTab.js"></script><script>
window.draw=(tex,scale)=>new Promise((res,rej)=>{const el=document.getElementById('at');el.innerHTML='';const api=new alphaTab.AlphaTabApi(el,{core:{useWorkers:false,fontDirectory:'/AT/font/',enableLazyLoading:false},display:{scale:scale,layoutMode:'Page',resources:{barNumberColor:'#000000'}},notation:{rhythmMode:'ShowWithBars',elements:{scoreTitle:false,scoreSubTitle:false,scoreArtist:false,scoreAlbum:false,scoreWords:false,scoreMusic:false,guitarTuning:false,trackNames:false,effectDynamics:false}},player:{enablePlayer:false}});
 api.error.on(e=>rej(new Error(String(e&&e.message||e))));api.renderFinished.on(()=>setTimeout(res,80));api.tex(tex);setTimeout(()=>rej(new Error('timeout')),15000);});</script>`;
(async()=>{const AT=alphaTabDir();const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1300,height:900}});
 await ctx.route('http://gp.test/**',r=>{const u=new URL(r.request().url());if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:PAGE});const f=path.join(AT,decodeURIComponent(u.pathname.replace(/^\/AT\//,'')));return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404,body:''});});
 const draw=await ctx.newPage();await draw.goto('http://gp.test/');const eng=await ctx.newPage();await eng.goto('file://'+root+'/tests/engine-host.html'+(process.env.GPB_NOFIX?'#nofix':''));await eng.waitForTimeout(800);
 if(SAVE)fs.mkdirSync(SAVE,{recursive:true});let all={ok:0,tot:0};
 for(let k=0;k<KINDS.length;k++){const K=KINDS[k];let ok=0,tot=0,bars=0,barsOk=0,extra=0,rok=0,rtot=0,fail=0;
  for(let i=0;i<N;i++){const sc=K.make(rng((k+1)*1000+i*7919+1));let png;try{await draw.evaluate(([t,s])=>window.draw(t,s),[sc.tex,K.scale]);png=await (await draw.$('#at')).screenshot();}catch(e){fail++;continue;}
   if(SAVE)fs.writeFileSync(path.join(SAVE,'k'+k+'-'+i+'.png'),png);
   const got=await eng.evaluate(async(u)=>{const img=new Image();img.src=u;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;c.getContext('2d').drawImage(img,0,0);try{localStorage.removeItem('sooho.styleBook.v1');}catch(e){}
     const m=ScoreV4.analyze(c,{first:true});if(ScoreV4.repeatFix)ScoreV4.repeatFix([m]);const tab=TabScan.toTab([m],{});if(TabScan.rhythmFix&&!/nofix/.test(location.hash))TabScan.rhythmFix([m],[c],tab);return {strings:tab.strings||(m.staves[0]&&m.staves[0].lines.length),bars:tab.bars.map(b=>b.beats.map(t=>({n:t.notes.map(n=>n.string+':'+(n.dead?'X':n.fret)).sort().join('+'),u:t.units})))};},'data:image/png;base64,'+png.toString('base64'));
   // 정답: tabscan 의 줄 번호는 맨 아랫줄이 0, 위로 갈수록 커진다 (alphaTex 는 맨 윗줄이 1)
   const want=sc.bars.map(bar=>bar.map(t=>({n:t.rest?'':t.notes.map(n=>(sc.strings-n.s)+':'+(n.dead?'X':n.f)).sort().join('+'),u:16/t.d})));
   bars++;if(got.bars.length===want.length)barsOk++;
   want.forEach((bar,bi)=>{const g=(got.bars[bi]||[]).filter(t=>t.n),w=bar.filter(t=>t.n);w.forEach((t,j)=>{tot++;if(g[j]&&g[j].n===t.n)ok++;});extra+=Math.max(0,g.length-w.length);
     const gf=got.bars[bi]||[];bar.forEach((t,j)=>{rtot++;if(gf[j]&&gf[j].u===t.u&&(!!gf[j].n)===(!!t.n))rok++;});});}
  all.ok+=ok;all.tot+=tot;console.log(K.name.padEnd(18),JSON.stringify({음_정확도:tot?+(ok/tot*100).toFixed(1)+'%':'-',맞은음:ok+'/'+tot,헛음:extra,길이_맞음:rok+'/'+rtot,마디수_맞은악보:barsOk+'/'+bars,그리기실패:fail}));}
 console.log('전체'.padEnd(18),JSON.stringify({음_정확도:+(all.ok/all.tot*100).toFixed(1)+'%',맞은음:all.ok+'/'+all.tot}));await b.close();})();
