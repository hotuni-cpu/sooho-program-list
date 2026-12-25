/* 카운트 단추 오래 누르기 = 카운트 모드 끄기 (2026-12-25 23:31 수호). 진짜 크롬의 마우스·손가락으로 */
const fs=require('fs'),path=require('path'),assert=require('assert');let pw;try{pw=require('playwright');}catch(e){pw=require('/opt/npm-tools/node_modules/playwright');}
const src=fs.readFileSync(path.join(__dirname,'../viewer.html'),'utf8');const i=src.indexOf("  const ciHold = {"),j=src.indexOf('/* ---------- ③ 끊김 기록기',i);assert(i>0&&j>i);
const setA=src.indexOf('  function ciSet(on) {'),setB=src.indexOf('  // 한 번 누르면',setA)>0?src.indexOf('  }\n',setA)+4:0;
(async()=>{const b=await pw.chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome'});
 for(const touch of [false,true]){const c=await b.newContext({hasTouch:touch,viewport:{width:400,height:300}}),p=await c.newPage();
  await p.setContent('<button id="btnCountGo" style="width:150px;height:60px;position:absolute;left:50px;top:50px">카운트</button><script>const $=x=>document.getElementById(x),S={},MET={},ENS={},BAND={},L=[];const ciCancel=()=>L.push("cancel"),metCancelCount=()=>{MET.counting=false;L.push("stop")},countClick=()=>{L.push("click");ciSet(true)};'+src.slice(setA,setB)+src.slice(i,j).replace(/\/\*[^]*$/,m=>m.startsWith('/* -')?'':m)+'<\/script>');
  const cdp=await c.newCDPSession(p);
  const hold=async(ms,dx=0)=>{if(touch){await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:120,y:80}]});if(dx)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:120+dx,y:80}]});await p.waitForTimeout(ms);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
    else{await p.mouse.move(120,80);await p.mouse.down();if(dx)await p.mouse.move(120+dx,80);await p.waitForTimeout(ms);await p.mouse.up();}await p.waitForTimeout(150);
    return p.evaluate(()=>{const r={on:!!S.ciMode,lit:$('btnCountGo').classList.contains('ci-on'),log:L.splice(0).join(),play:S.playing};return r;});};
  let r=await hold(60);assert(r.on&&r.lit&&r.log==='click','짧게 = 켜짐 '+JSON.stringify(r));
  await p.evaluate(()=>{MET.counting=true;});r=await hold(900);assert(!r.on&&!r.lit&&r.log==='cancel,stop','세는 중 오래 = 꺼짐 '+JSON.stringify(r));
  r=await hold(60);assert(r.on,'다시 켜짐');await p.evaluate(()=>{S.playing=true;});r=await hold(900);assert(!r.on&&r.play&&r.log==='cancel','재생 중 오래 = 모드만 꺼지고 음악은 계속 '+JSON.stringify(r));
  r=await hold(60);assert(r.on,'끈 뒤 짧게 누르면 켜짐');console.log(touch?'손가락':'마우스','통과');await c.close();}
 await b.close();})().catch(e=>{console.error(e);process.exit(1);});
