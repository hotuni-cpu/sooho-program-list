/* 시험용 TAB 악보 생성기 (정답 포함). 브라우저에서 실행: makeTab(seed, opt) -> {canvas, truth} */
(function(root){
function rng(seed){let s=seed>>>0||1;return ()=>{s^=s<<13;s>>>=0;s^=s>>17;s^=s<<5;s>>>=0;return s/4294967296;};}
function makeTab(seed,opt){
  opt=opt||{};const R=rng(seed),G=opt.gap||14,meas=opt.measures||4,W=opt.width||1280,font=opt.font||'bold '+Math.round(G*1.05)+'px Arial';
  const top=opt.top||G*5,bot=top+5*G,H=bot+G*(opt.lyrics?8:6),c=document.createElement('canvas');c.width=W;c.height=H;
  const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,W,H);x.fillStyle='#111';x.strokeStyle='#111';
  const x0=20,x1=W-20,lw=Math.max(1,Math.round(G/12));
  for(let i=0;i<6;i++)x.fillRect(x0,top+i*G-lw/2,x1-x0,lw);
  const head=G*3.2,mw=(x1-x0-head)/meas,truth={digits:[],bars:[],stems:[],chords:[],lyrics:[],gap:G,top,bot};const TUN=[64,59,55,50,45,40],MAJ=[0,2,4,5,7,9,11],inKey=p=>opt.keyPc==null||MAJ.includes(((p-opt.keyPc)%12+12)%12);let syl=0;
  // TAB 머리
  x.font='bold '+Math.round(G*1.3)+'px Arial';x.textAlign='center';x.textBaseline='middle';
  ['T','A','B'].forEach((t,i)=>{const yy=top+G*(1+i*1.5);x.fillStyle='#fff';x.fillRect(x0+G*1.2-G*.5,yy-G*.6,G,G*1.2);x.fillStyle='#111';x.fillText(t,x0+G*1.2,yy);});
  const bars=[x0];for(let m=0;m<=meas;m++)bars.push(x0+head+m*mw);
  bars.forEach((bx,i)=>{x.fillRect(bx-lw/2,top,lw,bot-top);if(i>0)truth.bars.push(bx);});
  const CH=['Am','C','G','F','Dm','E7','Bb','F#m','G/B','Cmaj7'];
  for(let m=0;m<meas;m++){
    const mx=x0+head+m*mw,n=opt.notes||8,step=mw/(n+1);
    if(!opt.noChords){const ch=CH[Math.floor(R()*CH.length)];x.font=(opt.chordFont||'bold '+Math.round(G*1.2)+'px Arial');x.textAlign='left';x.textBaseline='alphabetic';x.fillStyle='#111';x.fillText(ch,mx+step*.6,top-G*1.3);truth.chords.push({v:ch,x:mx+step*.6,y:top-G*1.3});}
    for(let k=0;k<n;k++){
      const nx=mx+step*(k+1),cnt=1+Math.floor(R()*(opt.maxChord||3)),used={};
      let lowest=0;
      for(let j=0;j<cnt;j++){let s=Math.floor(R()*6);if(used[s])continue;used[s]=1;lowest=Math.max(lowest,s);
        let v=R()<(opt.twoDigit||.15)?String(10+Math.floor(R()*(opt.maxFret?opt.maxFret-9:8))):String(Math.floor(R()*10));
        for(let tries=0;tries<30&&!inKey(TUN[s]+(+v));tries++)v=String(Math.floor(R()*13));
        const yy=top+s*G;x.font=font;x.textAlign='center';x.textBaseline='middle';const tw=x.measureText(v).width;
        x.fillStyle='#fff';x.fillRect(nx-tw/2-1,yy-G*.5,tw+2,G);x.fillStyle='#111';x.fillText(v,nx,yy+G*.04);
        truth.digits.push({v,x:nx,y:yy,string:s,pitch:TUN[s]+(+v)});}
      if(opt.lyrics){const ch=opt.lyrics[syl++%opt.lyrics.length];x.font=Math.round(G*1.05)+'px sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillStyle='#111';x.fillText(ch,nx,bot+G*4.4);
        const col=truth.digits.filter(d=>Math.abs(d.x-nx)<1);truth.lyrics.push({ch,x:nx,melody:Math.max(...col.map(d=>d.pitch))});}
      // 기둥(아래로) + 8분 빔 두 개씩
      const sy=bot+G*.6,ey=bot+G*3;x.fillRect(nx-lw/2,sy,lw,ey-sy);truth.stems.push(nx);
      if(k%2===1){const px=mx+step*k;x.fillRect(px-lw/2,ey-Math.max(2,G*.22),nx-px+lw,Math.max(2,G*.22));}
    }
  }
  return {canvas:c,truth};
}
function score(model,truth){
  const G=truth.gap,ds=(model.digits||[]).filter(d=>!d.ignored&&!d.reject),used=new Set();let ok=0,wrong=[],miss=[];
  truth.digits.forEach(t=>{let best=null,bd=1e9;ds.forEach((d,i)=>{if(used.has(i))return;const dd=Math.abs(d.x-t.x)+Math.abs(d.y-t.y)*2;if(dd<bd&&Math.abs(d.x-t.x)<G*.8&&Math.abs(d.y-t.y)<G*.45){bd=dd;best=i;}});
    if(best==null){miss.push(t);return;}used.add(best);const d=ds[best];if(String(d.label)===t.v)ok++;else wrong.push({want:t.v,got:d.label,score:d.score&&+d.score.toFixed(2)});});
  const extra=ds.filter((d,i)=>!used.has(i)).map(d=>({label:d.label,x:Math.round(d.x),y:Math.round(d.y)}));
  const bars=(model.staves||[]).reduce((a,s)=>a+(s.bars||[]).length,0);
  return {truth:truth.digits.length,ok,wrong:wrong.length,miss:miss.length,extra:extra.length,acc:+(ok/truth.digits.length).toFixed(3),bars,barsTruth:truth.bars.length,staves:(model.staves||[]).length,wrongEx:wrong.slice(0,8),missEx:miss.slice(0,5).map(t=>t.v+'@s'+t.string),extraEx:extra.slice(0,5)};
}
root.SynthTab={makeTab,score};
})(typeof window!=='undefined'?window:globalThis);
