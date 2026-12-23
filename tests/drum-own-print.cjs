// 우리 프로그램이 그린 색 드럼 PDF(그림)를 다시 읽으면 원래 GP와 같아야 한다. 악보는 이 시험에서 만든 것이고 AI·서버는 쓰지 않는다.
const assert=require('node:assert/strict'),{chromium,viewerPage}=require('./viewer-browser');
(async()=>{const b=await chromium.launch();try{
  const p=await viewerPage(b),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(120000);
  await p.addScriptTag({path:require('node:path').join(__dirname,'../upload-proof.js')});
  // 악기 색과 자리만 같은 그림을 직접 그린다: 마디마다 다른 리듬, 전체가 넷 박
  const r=await p.evaluate(async()=>{
    const C={36:'#225abe',38:'#c63c30',50:'#065430',48:'#98ce24',45:'#14c064'},Y={36:3.5,38:1.5,50:.5,48:1,45:2.5,42:-.5,51:-1},g=17;
    const A=[[0,2,[36,42]],[2,2,[42]],[4,2,[38,42]],[6,1,[42]],[7,1,[38]],[8,1,[36,42]],[9,1,[38]],[10,2,[36,42]],[12,2,[38,42]],[14,1,[42]],[15,1,[38]]],
      B=[[0,2,[36,51]],[2,2,[51]],[4,2,[38,51]],[6,1,[51]],[7,1,[36]],[8,2,[38,51]],[10,2,[36,51]],[12,1,[38]],[13,1,[50]],[14,1,[48]],[15,1,[38]]],
      D=[[0,2,[36,45]],[2,2,[45]],[4,2,[38,45]],[6,1,[45]],[7,1,[50]],[8,1,[36,45]],[9,1,[48]],[10,2,[36,45]],[12,2,[38,45]],[14,2,[45]]];
    const rows=[[A,B,D,A],[D,A,B,B],[B,D,A,D]],c=document.createElement('canvas');c.width=2360;c.height=1100;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,2360,1100);
    const want=[];rows.forEach((row,ri)=>{const top=220+ri*320;x.fillStyle='#262830';for(let i=0;i<5;i++)x.fillRect(50,top+i*g-1,2240,2);
      x.fillRect(75,top+g,9,2*g);x.fillRect(90,top+g,9,2*g);
      for(let i=0;i<=4;i++)x.fillRect(50+i*560-(i===4?2:0),top-1,3,4*g+2);
      row.forEach((bar,bi)=>{const slots=Array.from({length:16},()=>[]);want.push(slots);const L=50+bi*560+(bi?0:55),W=560-(bi?0:55);
        x.fillStyle='#34495e';x.font='16px sans-serif';if(bi||ri)x.fillText(String(ri*4+bi+1),50+bi*560+8,top-8);
        const at=s=>L+34+s*(W-50)/16;
        for(const [s,d,ids] of bar){const px=at(s),sx=px+.55*g;slots[s]=[...ids].sort((a,b)=>a-b);
          x.fillStyle='#a85808';x.fillRect(sx-1,top-4.4*g,2.4,(4.4+Math.max(...ids.map(i=>Y[i])))*g);
          for(const id of ids){const y=top+Y[id]*g;if(id===42||id===51){if(id===51){x.fillStyle='#000';x.fillRect(px-.8*g,y-1.5,1.6*g,3);}x.strokeStyle=id===42?'#000':'#a85808';x.lineWidth=2.6;x.beginPath();for(const q of [1,-1]){x.moveTo(px-.48*g,y-q*.4*g);x.lineTo(px+.48*g,y+q*.4*g);}x.stroke();}
            else{x.fillStyle=C[id];x.beginPath();x.ellipse(px,y,.62*g,.44*g,-.35,0,7);x.fill();}}}
        x.fillStyle='#a85808';for(let q=0;q<16;q+=4){const n=bar.filter(e=>e[0]>=q&&e[0]<q+4);if(n.length<2)continue;const X=e=>at(e[0])+.55*g;x.fillRect(X(n[0]),top-4.4*g,X(n.at(-1))-X(n[0])+2,.5*g);
          n.forEach((e,i)=>{if(e[1]!==1)return;const o=n[i+1]?.[1]===1?n[i+1]:n[i-1];const a=Math.min(X(e),X(o)),b=Math.max(X(e),X(o));x.fillRect(a,top-3.65*g,b-a+2,.5*g);});}});});
    const read=async(blob,mode)=>{const m=await SoohoDrums.files([new File([blob],'시험 드럼.png',{type:'image/png'})],null,false,mode);return m;};
    const blob=await new Promise(r=>c.toBlob(r)),m=await read(blob,'device');
    // 창에서 고르기: 다섯 번째 방식이 보이고 AI 를 부르지 않는다
    window.calls=0;const f0=window.fetch;window.fetch=(...a)=>{if(String(a[0]).includes('47863')||String(a[0]).includes('/astra/'))calls++;return f0(...a);};
    const pick=SoohoDrums.chooseMode(),d=document.querySelector('dialog.gpBrief'),btn=d.querySelector('[data-mode=device]'),seen=btn.offsetWidth>0;btn.click();const mode=await pick;
    const wait=SoohoDrums.review(m,{forPart:true,current:()=>true});let yes;for(let i=0;i<100&&!(yes=[...document.querySelectorAll('dialog button')].find(b=>b.textContent==='검수한 드럼 파트 적용'));i++)await new Promise(r=>setTimeout(r,50));yes.click();const ok=await wait;
    return {want,got:m.bars.map(b=>b.map(s=>[...s].sort((a,b)=>a-b))),seen,mode,ok,calls,hold:SoohoDrums.partHold(m),kept:m.once?.kept};
  });
  assert.equal(r.got.length,12,'가짜 마디선이 생기지 않는다');r.want.forEach((b,i)=>assert.deepEqual(r.got[i],b,(i+1)+'마디 '+JSON.stringify([b,r.got[i]])));
  assert.deepEqual([r.seen,r.mode,r.ok,r.calls,r.hold,r.kept],[true,'device',true,0,'',[]]);assert.deepEqual(errors,[]);
  console.log('PASS 우리 색 악보 다시 읽기 12마디 모두 같음 · 드럼 전용 엔진은 AI 를 부르지 않음');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
