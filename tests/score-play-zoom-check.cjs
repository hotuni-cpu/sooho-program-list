/* Offline playback zoom test: actual viewer helpers, mocked renderer and buttons, no server calls. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'..','viewer.html'),'utf8');
const take=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i+1);assert(i>=0&&j>i,a);return src.slice(i,j);};
let calls=[],stops=0;
const element=extra=>({...extra,handlers:{},addEventListener(n,fn){this.handlers[n]=fn;},fire(n){this.handlers[n]({preventDefault(){},stopPropagation(){stops++;}});}});
const nodes={scoreZoomValue:element({}),rngZoom:element({value:'100',step:'5'}),outZoom:element({}),btnScoreZoomOut:element({}),btnScoreZoomIn:element({})};
const $=id=>nodes[id], el={rngZoom:$('rngZoom'),outZoom:$('outZoom')};
const S={mode:'score',score:{},scale:1,userScale:1,hz:false,playing:true,fit:true,fitPasses:2,layoutReady:true,lastTick:4321,speed:1.2,
 api:{settings:{display:{scale:1}},updateSettings(){calls.push('settings');},render(){calls.push(S.playing&&!S.forceRender?'deferred':'render');}}};
const saved=new Map();
const ctx=vm.createContext({S,$,el,bigK:()=>1,localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)},clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),lyricSize:()=>1,applyLyricSize:()=>calls.push('lyrics'),console});
vm.runInContext(take('  function viewNow(fn) {','  /* 따라가기')+take('  function setScale(scale) {','  /* 위아래로 흐르기')+
 take("    el.rngZoom.addEventListener('input', () => { el.outZoom.textContent = el.rngZoom.value + '%'; });","    el.selBars.addEventListener('change'"),ctx);
const plus=nodes.btnScoreZoomIn,minus=nodes.btnScoreZoomOut;
plus.fire('click');
assert.equal(saved.get('gpv.scoreZoomPage'),'1.05');
assert.equal(ctx.scoreZoomSaved(true),1);
assert.equal(S.scale,1.05);assert.equal(S.api.settings.display.scale,1.05);assert.equal(el.outZoom.textContent,'105%');assert.equal(nodes.scoreZoomValue.textContent,'105%');
assert.deepEqual(calls,['lyrics','settings','render']);assert.equal(S.forceRender,false);
assert.equal(S.playing,true);assert.equal(S.lastTick,4321);assert.equal(S.speed,1.2);
assert.equal(S.fit,false);assert.equal(S.fitPasses,0);assert.equal(stops,1);
minus.fire('click');assert.equal(S.scale,1);
el.rngZoom.value='200';el.rngZoom.fire('change');assert.equal(S.scale,2);assert.equal(nodes.scoreZoomValue.textContent,'200%');assert.equal(plus.disabled,true);
const n=calls.length;plus.fire('click');assert.equal(calls.length,n);
el.rngZoom.value='40';el.rngZoom.fire('change');assert.equal(S.scale,.4);assert.equal(minus.disabled,true);
S.mode='doc';plus.fire('click');assert.equal(S.scale,.4);
S.mode='score';S.playing=false;plus.fire('click');assert.equal(S.scale,.45);
S.playing=true;S.api.render();assert.equal(calls.at(-1),'deferred','background deferred behavior preserved');
// Static layout inspection; no geometry/rendering claim.
const css=take('.fs-exit {','.app.doc-mode.immersive .stage {'),html=take('  <div class="score-zoom-float"','  <div class="drop" id="drop"');
assert.match(css,/\.fs-exit\s*\{[\s\S]*?background: rgb\(28 31 29 \/ 55%\); color: #fff; opacity: 0\.6/);
assert.match(css,/\.score-zoom-float\s*\{[\s\S]*?grid-row: 2; grid-column: 1; align-self: end; justify-self: end/);
assert.match(css,/\.app\.is-playing:not\(\.doc-mode\) \.score-zoom-float, \.app\.immersive:not\(\.doc-mode\) \.score-zoom-float \{ display: flex; \}/);
assert.match(css,/\.app\.immersive \.score-zoom-float \{\s*grid-row: 1; margin: 0 max\(12px, env\(safe-area-inset-right, 0px\)\) max\(12px, env\(safe-area-inset-bottom, 0px\)\)/);
assert.match(html,/class="fs-exit" id="btnScoreZoomOut"[\s\S]*?class="fs-exit" id="btnScoreZoomIn"/);
assert.equal((src.match(/id="btnScoreZoomOut"/g)||[]).length,1);assert.equal((src.match(/id="btnScoreZoomIn"/g)||[]).length,1);
console.log('PASS: immediate mock redraw during playback, steps, limits, slider sync, playback position/speed retained, background deferred, static matching icon placement');
