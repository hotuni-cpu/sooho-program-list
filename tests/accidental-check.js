// node tests/accidental-check.js — 마디선, 오선과 임시표가 겹친 상황을 합성한다.
const fs=require('node:fs'), assert=require('node:assert/strict');
const s=fs.readFileSync(require.resolve('../tabscan.js'),'utf8');
const read=new Function(s.slice(s.indexOf('  function melodyAccidental('),s.indexOf('  function partTabs('))+'return melodyAccidental')();
const staff={top:16,bot:80}, g=16;
let count=0;
function test(sharp,up,mask,expected) {
  const e={step:3,x:up?81:63,head:'fill'};
  const y=staff.bot-e.step*g/2, a=46, b=54;
  const canvas={
    width:120,height:128,getContext(){return this;},
    getImageData(x0,y0,w,h) {
      const data=new Uint8ClampedArray(w*h*4).fill(255);
      for(let i=0;i<w;i++)for(let j=0;j<h;j++){
        const x=x0+i,t=y0+j-y;
        let ink=x===14 || Math.abs(t)%g===g/2 ||
          Math.hypot((x-72)/9,t/7)<1 || x===e.x && t*(up?-1:1)>=0;
        const stem=(x===a && t>=-21 && t<=(sharp?21:10)) ||
          (x===b && t<=21 && t>=(sharp?-21:-10));
        const cross=x>=a-(sharp?4:0) && x<=b+(sharp?4:0) &&
          Math.abs(Math.abs(t+(x-50)*.4)-g/2)<3;
        if ((stem||cross) && !mask(x,t)) ink=true;
        if (ink) data[4*(j*w+i)+1]=0;
      }
      return {data};
    }
  };
  assert.equal(read(canvas,staff,g,e,14),expected);
  count++;
}
for (const up of [false,true]) for (const sharp of [false,true]) {
  test(sharp,up,()=>false,Number(sharp));
  for (const hide of [(x,y)=>x<=47,(x,y)=>x>=53,(x,y)=>y<0 && x>46 && x<54,
                       (x,y)=>y>0 && x>46 && x<54,()=>true]) test(sharp,up,hide,undefined);
}
console.log('임시표와 가림 검사',count,'건 통과');

// 실제 X는 기둥과 네 갈래 대각선이 모두 있어야 하며, 모양이 애매하면 보류한다.
const readX=new Function(s.slice(s.indexOf('  function printedVocalX('),s.indexOf('  function melodyXGrid('))+'return printedVocalX')();
const event={x:100,head:'x',units:4,step:null};
function checkX(step,mask) {
  const cy=180-step*10;
  const canvas={width:180,height:230,getContext(){return this;},
    getImageData(x0,y0,w,h) {
      const data=new Uint8ClampedArray(w*h*4).fill(255);
      for(let i=0;i<w;i++) for(let j=0;j<h;j++) {
        const x=x0+i-91,y=y0+j-cy;
        const stem=Math.abs(x-9)<=1 && y>=-70 && y<=-9;
        const arms=Math.abs(y)<=8 && Math.abs(Math.abs(x)-Math.abs(y))<=1.2;
        if ((stem || arms) && !mask(x,y)) data[4*(j*w+i)+1]=0;
      }
      return {data};
    }
  };
  return readX(canvas,{top:100,bot:180},20,event);
}
for (const step of [1,3,5,7]) {
  assert.deepEqual(checkX(step,()=>false),{...event,step,printedX:true});
  assert.equal(checkX(step,(x,y)=>y< -10),undefined);
  for (const a of [-1,1]) for (const b of [-1,1])
    assert.equal(checkX(step,(x,y)=>a*x>1 && b*y>1),undefined);
}
assert.equal(event.step,null);
console.log('보컬 X와 기둥·대각선 가림 검사 24건 통과');

// 아래쪽 꼬리와 위쪽 빔이 이어진 타브. 겹친 숫자가 실제 화음이면 건드리지 않는다.
const code=fs.readFileSync(require.resolve('../score-recognition.js'),'utf8');
const readTie=Function(code.slice(code.indexOf('  function tiedEighthRun('),code.indexOf('  function repeatChord('))+'return tiedEighthRun')();
function tieCase({gap=20, arc=true, flag=true, beam=true, stem=true, extra=false, reliable=false, different=false, taught=false}={}) {
  const g=gap, h=7*g;
  const staff={gap:g,lines:Array.from({length:6},(_,i)=>({y:h+(i-2)*g})),
    rhythm:{stems:[12,14.5].map(x=>({dir:-1,beam:true,x:x*g,far:h-3.6*g}))}};
  const xs=[2,7,9.5,12,14.5,17], units=[4,2,2,2,2,4];
  const digits=xs.map((x,i)=>({x:x*g,y:h,agree:true,score:.9,label:String([3,2,8,different?7:8,5,3][i]),taught}));
  const beats=digits.map((d,i)=>({src:{x:d.x},units:units[i],_u:units[i],notes:[{fret:+d.label,string:3}]}));
  if (extra) {
    digits.push({x:xs[2]*g,y:h+3*g,label:'5',score:reliable ? .93 : .66,agree:reliable});
    beats[2].notes.push({string:0,fret:5,slide:8});
    beats[2].units=4; beats[4].units=1; beats[5].units=2;
  }
  const bar={_x:[0,22*g],beats};
  const dark=(x,y)=>{
    const u=x/g-9.5,v=(y-h)/g,t=u/2.5;
    if (arc && t>.21 && t<.79 && Math.abs(v+1.35-2.55*(t-.5)**2)<.083) return true;
    if (stem && Math.abs(u)<.06 && v>1 && v<3.6) return true;
    if (flag && v>1 && v<3.03 && Math.abs(u-1.06+.49*(v-1.2)**2/1.6)<.15) return true;
    if ([2.5,5].some(p=>Math.abs(u-p)<.06) && v< -1 && v> -3.65) return true;
    return beam && u>=2.5 && u<=5 && v>= -3.6 && v<= -3.16;
  };
  const raw=JSON.stringify(bar);
  const result=readTie(bar,staff,dark,digits,beats,16);
  assert.equal(JSON.stringify(bar),raw);
  return result;
}
for(const gap of [16,20,24]) {
  for(const extra of [false,true]) {
    const fixed=tieCase({gap,extra});
    assert.deepEqual(fixed?.map(b=>b.units),[4,2,2,2,2,4]);
    assert.equal(fixed[2].notes.length,1);
    assert(fixed[2].notes[0]._start && fixed[3].notes[0]._stop);
    for(const missing of [{arc:false},{flag:false},{beam:false},{stem:false},{different:true},{taught:true}])
      assert.equal(tieCase({gap,extra,...missing}),undefined);
  }
  assert.equal(tieCase({gap,extra:true,reliable:true}),undefined);
}
console.log('타브의 꼬리·붙임줄·기둥·빔 및 실제 화음 보존 통과');
