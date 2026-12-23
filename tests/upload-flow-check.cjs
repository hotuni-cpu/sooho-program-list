// Offline regression for upload routing. No browser, network, score images or member data.
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const html = fs.readFileSync(require('node:path').join(__dirname,'../viewer.html'),'utf8');
function section(a,b){
  const i=html.indexOf(a),j=html.indexOf(b,i+1);
  assert(i>=0&&j>i,a);return html.slice(i,j);
}
const c=vm.createContext({console,Promise,Uint8Array}); 
const score={title:'인사',masterBars:Array(64),tracks:[{kind:'베이스'}]};
const S=c.S={score,mode:'score',fileName:'fixture.gp',trackIndex:0,api:{settings:{}}};
let calls=[], asks=[], choices=[], blank=true;
const PART=c.PART={}; const paper={classList:{contains:()=>blank}};
const elements={btnSheetUp:{listeners:{},addEventListener(k,f){this.listeners[k]=f;}}};
const inputs=[];
Object.assign(c,{
  $:id=>elements[id],document:{body:{appendChild(){}},createElement(){const x={listeners:{},addEventListener(k,f){x.listeners[k]=f},setAttribute(){},click(){calls.push(['input',x.accept]);}};inputs.push(x);return x;}},
  loadScriptOnce:async()=>{},busy(){},loadPdfJs(){},SoohoDrums:{probe:async()=>({})},recTitle:()=>score.title,
  PART_ORDER:['보컬','보컬 2','건반','통기타','일렉기타 1','일렉기타 2','베이스','드럼'],
  myPart:()=> '일렉기타 1',allPartsOn:()=>false,el:{paper},hasPartNotes:()=>true,gpInstrument:t=>t.kind,
  localStorage:{setItem(k,v){calls.push(['view',v]);}},window:{UploadProof:{choosePart:async()=>"fast"},__gpvAllParts(a,b){blank=false;}},
  partBlank(v){blank=v},allPartsRedraw(){},toast(msg){calls.push(['toast',msg]);},
  viewAsk:async (t,o)=>{asks.push({t,o});return choices.shift();},fileKind:f=>f.kind,
  AT:{importer:{ScoreLoader:{loadScoreFromBytes:()=>({tracks:[]})}}},
  gpUploadChoice:async (sc,f,p)=>({part:p,sourceIndex:0}),
  partAdd:async(b,n,p,s,o)=>{calls.push(['add',p,o.selectedPart]);return {m:1,arr:[0]};}
});
vm.runInContext(section('  function instrumentLabel(value)', '  function sheetInstrument('),c);
vm.runInContext(html.match(/    const partBase = .*;/)[0],c);
vm.runInContext(section('    function uploadTitle(', '    async function partAdd('),c);
S.convertToGp=async (files,save,opt)=>{calls.push(['convert',opt.uploadPart,opt.forceDrum]);await opt.part(new Uint8Array([1]),'fixture',opt.uploadPart)};
vm.runInContext(section("    { const ub = $('btnSheetUp');", "\n    $('auxInput').addEventListener"),c);
const click=()=>elements.btnSheetUp.listeners.click();
async function upload(part,source,kind,name='인사.pdf'){
  choices.push(part,source); await click();
  const x=inputs.find(x=>source==='file'?x.accept.startsWith('.pdf'):source==='gp'?x.accept.startsWith('.gp'):source==='photo'?x.multiple&&x.accept==='image/*':!x.multiple&&x.accept==='image/*');
  x.files=[{name,kind,arrayBuffer:async()=>new ArrayBuffer(1)}];
  await x.listeners.change();
  assert.equal(PART.reading,false);
}
(async()=>{
  await upload('일렉기타 1','file','pdf');
  assert(asks[0].t.includes('어느 파트'));assert(asks[1].t.includes('일렉기타 1'));
  assert.deepEqual(calls.filter(x=>x[0]==='convert'),[['convert','일렉기타 1',false]]);
  assert.deepEqual(calls.filter(x=>x[0]==='add'),[['add','일렉기타 1','일렉기타 1']]);
  calls=[];
  c.window.UploadProof.choosePart=async()=>'once';
  c.window.UploadProof.pdfOnce=async(a,file,part)=>{calls.push(['pdf',file.name,part]);return {bytes:new Uint8Array([1]),name:'인사.gp',count:64};};
  await upload('일렉기타 1','file','pdf');
  assert.deepEqual(calls.filter(x=>['pdf','convert','add'].includes(x[0])),[['pdf','인사.pdf','일렉기타 1'],['add','일렉기타 1','일렉기타 1']]);
  c.window.UploadProof.choosePart=async()=>'fast';
  calls=[];await upload('드럼','photo','image');assert.deepEqual(calls.filter(x=>x[0]==='convert'),[['convert','드럼',true]]);
  calls=[];await upload('베이스','gp','score');assert.deepEqual(calls.filter(x=>x[0]==='add'),[['add','베이스','베이스']]);
  blank=true;calls=[];choices.push('일렉기타 2',null);await click();assert(!PART.target&&!PART.choosing);assert(!blank);assert(calls.some(x=>x[0]==='view'&&x[1]==='베이스'));
  calls=[];choices.push('일렉기타 1','file');await click(); S.score={tracks:[]}; const file=inputs[0];file.files=[{name:'test.pdf',kind:'pdf'}];await file.listeners.change();assert(!calls.some(x=>x[0]==='convert'));S.score=score;
  calls=[];
  await upload('일렉기타 1','file','pdf','흔들리는 시간 속에(기타).pdf');
  assert.match(asks.at(-1).t,/맞지 않는 곡입니다/);
  await upload('일렉기타 1','file','pdf','인사(일렉기타 2).pdf');
  assert.match(asks.at(-1).t,/다른 파트를 선택/);
  assert(!calls.some(x=>['add','convert'].includes(x[0])));
  assert(await c.checkUpload('인사(기타)-한방향 (1) - 64마디.gp','일렉기타 1',{title:'인사 - 범진',masterBars:Array(64)},{kind:'일렉기타'}));
  assert(!await c.checkUpload('다른노래.gp','베이스',{title:'다른노래',masterBars:Array(64)},{kind:'베이스'}));
  assert.match(asks.at(-1).t,/맞지 않는 곡입니다/);
  assert(!await c.checkUpload('인사.gp','일렉기타 1',{title:'인사',masterBars:Array(64)},{kind:'베이스'}));
  assert.match(asks.at(-1).t,/다른 파트를 선택/);
  // Real conversion dispatch and concrete non-drum/automatic routes.
  const dispatch=[];
  Object.assign(c,{cacheGuitarFiles:async()=> 'fixture-original',instrumentLabel:()=> '드럼',SoohoDrums:{probe:async()=>{dispatch.push('probe');return {drum:true};}},
    scoreProgress:()=>({show(){},end(){}}),
    drumConvert:async()=>dispatch.push('drums'),busy(){},loadPdfJs(){},solfaOn:()=>false,resolvePart:async()=> '드럼',
    viewerRecognition:{load:async()=>({recognize:async()=>{dispatch.push('notation');return null;}})}});
  vm.runInContext(section('  function sheetInstrument(', '  function gpInstrument('),c);
  vm.runInContext(section('    async function convertToGp(files, save, opt) {',"    $('scanInput').addEventListener"),c);
  const files=[{name:'drum-misleading.pdf'}],part=()=>{};
  await c.convertToGp(files,false,{part,uploadPart:'일렉기타 1'});assert.deepEqual(dispatch.splice(0),['notation']);
  await c.convertToGp(files,false,{part,uploadPart:'베이스',forceDrum:true});assert.deepEqual(dispatch.splice(0),['notation']);
  await c.convertToGp(files,false,{part,uploadPart:'드럼'});assert.deepEqual(dispatch.splice(0),['drums']);
  await c.convertToGp(files,false,{part});assert.deepEqual(dispatch.splice(0),['probe','drums']);
  // A selected non-drum track can never import percussion, regardless of the GP filename.
  const track=(kind,perc)=>({kind,name:kind,isPercussion:perc,staves:[{isPercussion:perc,bars:[{voices:[{beats:[{notes:[{}]}]}]}]}]});
  vm.runInContext(section('  async function gpUploadChoice(ns,file,selected){','  function partTrackOf'),c);
  await assert.rejects(c.gpUploadChoice({tracks:[track('드럼',true)]},'x.gp','일렉기타 1'),/맞는 연주 트랙/);
  await assert.rejects(c.gpUploadChoice({tracks:[track('베이스',false)]},'x.gp','드럼'),/맞는 연주 트랙/);
  let pick=await c.gpUploadChoice({tracks:[track('드럼',true),track('일렉기타 1',false)]},'x.gp','일렉기타 1');assert.equal(pick.sourceIndex,1);
  // A six-string capture GP can carry the acoustic default even for electric parts.
  const guitar=track('통기타',false);
  guitar.staves[0].tuning=[64,59,55,50,45,40];
  const gp={tracks:[guitar],title:'+ TAB',masterBars:Array(168)};
  pick=await c.gpUploadChoice(gp,'인사(기타).gp','일렉기타 1');
  assert.equal(pick.part,'일렉기타 1');
  const apply=()=>c.checkUpload('인사(기타).gp','일렉기타 1',gp,guitar,null,false,90,true);
  choices.push('cancel','same');
  assert.equal(await apply(),false);
  assert.match(asks.at(-1).t,/104마디가 추가/);
  assert.equal(await apply(),true);
  guitar.name='통기타 2';
  assert.equal(await c.gpUploadChoice(gp,'인사.gp','일렉기타 1'),null);
  guitar.name='통기타';guitar.staves[0].tuning=[43,38,33,28];
  assert.equal(await apply(),false);
  assert.match(asks.at(-1).t,/다른 파트를 선택/);
  assert(html.includes('if(!validated && rollbackFile && openedFile && S.curFiles?.[0]===openedFile)'));
  console.log('PASS: part first, source second, non-drum/explicit drum routes, cancel recovery, stale score, GP percussion safeguards; rollback guard present (render not executed)');
})().catch(e=>{console.error(e);process.exitCode=1;});
