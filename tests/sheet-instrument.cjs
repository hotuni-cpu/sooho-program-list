// node tests/sheet-instrument.cjs
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
require('../drum-score.js');
const viewer=fs.readFileSync(path.join(__dirname,'../viewer.html'),'utf8');
const state={};vm.runInNewContext(viewer.slice(viewer.indexOf('  function instrumentLabel('),viewer.indexOf('  function gpInstrument(')),state);
const route=state.sheetInstrument;
function sheet(count){
  const w=800,h=280,data=new Uint8ClampedArray(w*h*4).fill(255);
  for(let y=70;y<70+count*18;y+=18)for(let x=24;x<776;x++)data.fill(0,(y*w+x)*4,(y*w+x)*4+3);
  const hint={};hint.staffCount=SoohoDrums.find({w,h,data},hint).length;return hint;
}
const tab=sheet(6),bass=sheet(4),drums=sheet(5);
assert.equal(tab.strings,6);assert.equal(tab.staffCount,0);
assert.equal(drums.staffCount,1);assert(!drums.strings);assert.equal(bass.strings,4);
for(const prefer of [false,true]){
 assert.equal(route('곡_일렉기타1.pdf',tab,prefer).part,'일렉기타 1');
 assert.equal(route('기타2.png',{...tab,drum:true},prefer).part,'일렉기타 2');
 assert.equal(route('악보.pdf',{...tab,label:'곡    일렉기타   1   Intro'},prefer).part,'일렉기타 1');
 assert.equal(route('드럼.pdf',bass,prefer).part,'베이스');
 assert.equal(route('드럼.pdf',drums,prefer).part,'드럼');
 assert.equal(route('곡.png',{...drums,drum:true},prefer).part,'드럼');
 assert.equal(route('곡_일렉기타1.pdf',{...drums,drum:true},prefer).conflict,true);
 assert(!route('드럼.pdf',tab,prefer).choices.includes('드럼'));
}
assert(!viewer.includes('opt?.forceDrum'));
assert(!viewer.includes('drumConvert(e.target.files)'));
const scan=fs.readFileSync(path.join(__dirname,'../tabscan.js'),'utf8');
vm.runInNewContext(scan.slice(scan.indexOf('  function numberedTabEdges('),scan.indexOf('  function pdfPages(')),state);
function edges(nums,ink){
 const s={x0:10,x1:800,top:140,bot:240,lines:Array(6),gap:20,bars:[10,275,800]};
 const c={_printedBars:nums.map((n,i)=>({x:[120,276,550][i],y:90,n})),
 getContext(){return {getImageData(x,y,w,h){const data=new Uint8ClampedArray(w*h*4).fill(255);
 if(ink)for(let k=0;k<h;k++)data[(k*w+20)*4+1]=0;
 return {data};}};}};
 state.numberedTabEdges(c,{staves:[s]});return s.partEdges?.join(',');
}
assert.equal(edges([51,52,53],true),'10,275,550,800');
assert(!edges([51,52,54],true));assert(!edges([51,52,53],false));
console.log('OK · tab and drum input routes, instrument names, ambiguous files and numbered measures');
