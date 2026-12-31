// 네트워크를 사용하지 않고 실제 공유 업로드 코드와 브라우저 목록을 시험한다.
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../viewer.html'),'utf8');
function section(a,b) {
  const start=html.indexOf(a), end=html.indexOf(b,start+1);
  assert(start>=0 && end>start,a);
  return html.slice(start,end);
}
const common=section('  function partOf(title)','  function partNorm(')+section('  function songKey(name)','  function auxKeyOld(');
const songs=section('  const shSongs =','  async function shCatalog');
const gp=section('  const ZCRC =','  window.__gpvGpSrc =');
const logic=common+gp+section('  function auxKey(fileName','\n  }')+'\n  }'.trim()+'\n'+
  section('  const shSongs =','  /* 공유 올리기 단계마다')+section('  async function sharedUpload0(','  async function sharedUploadDoc(')+
  section('  function shUpName() {','\n  }\n')+'\n  }\n'+section('  function shTrackPart(','  async function shRenName(');
const records=new Map(), files=new Map(), writes=[];
let bad=0, partial=false;
const env={
  partChanges:new EventTarget(),stemRefs:new WeakMap(),STEM:()=>null,SoohoBand:{name:id=>id,is:()=>false},
  PCF:{uploaded:async(id,d,gp)=>{assert.equal(records.get(id).at,d.at);assert.deepEqual(files.get(id+'.gp'),gp);}},
  window:{}, S:{fileName:'퇴사할게여_멜로디싱크(베이스).gp',score:{masterBars:[1,2],tracks:[{name:'베이스'}]},api:{}},
  AUX:{bytes:Uint8Array.of(2,7),name:'원곡(베이스).mp3',sync:{off:2}}, SOUND_MAX:1e6,SOUND_HOST:'https://mock.invalid',
  UPB:{batch:{}},UPB_MB:1048576,upbLen:b=>b.length,upbShow(){},shtMark(){},BOX:{get:async()=>null},LAST:{getKey:async()=>null},
  shNewId:()=>crypto.randomUUID().replaceAll('-','').slice(0,24),scoreFp:async()=> 'fixed',syncCopy:y=>y?JSON.parse(JSON.stringify(y)):null,syncSaved:()=>env.AUX.sync,scoreSound:()=>({tracks:[]}),dbPeek:()=>null,
  gpExportBytes:()=>({bytes:Uint8Array.of(1)}),shSoundSnap:()=>({tracks:[]}),dailyMusic:{upload(){}},shMineSet(){},uploadFinish(){},
  shGet:async name=>{if (name.endsWith('.json')) return structuredClone(records.get(name.split('.')[0]));return files.get(name);},
  fetch:async url=>{
    if(url.endsWith('/list')) return {ok:true,json:async()=>({more:partial,items:[...records.keys()].map(id=>({id}))})};
    return {status:bad || (files.has(url.split('/').pop())?200:404)};
  },
  soundPut:async(name,data)=>{
    writes.push(name);
    if(name.endsWith('.json')) records.set(name.split('.')[0],JSON.parse(data)); else files.set(name,data);
  },
  AT:{importer:{ScoreLoader:{loadScoreFromBytes:b=>structuredClone(b.tracks?b:env.S.score)}},exporter:{Gp7Exporter:class{export(score){return score}}}},
  writeWordClock:b=>b,writeNarrations:b=>b,shGpName:()=>env.S.fileName
};
const api=Function(...Object.keys(env),logic+'\nreturn {shSongs,sharedUpload0,sharedParts0}').apply(null,Object.values(env));
env.sharedUpload=api.sharedUpload0;
const parts=Function(...Object.keys(env),logic+'\nreturn sharedParts0').apply(null,Object.values(env));
const upload=(name,part,id='')=>api.sharedUpload0('',id,null,'',{name,part});
const count=()=>writes.filter(x=>x.endsWith('.audio')).length;
const rows=()=>[...records].map(([id,m])=>({...m,id}));
const groups=()=>api.shSongs.groups(rows());
const title='퇴사할게요';
async function test(){
  const first=await upload('퇴사할게여_멜로디싱크(베이스)');
  assert.equal(first.title,title); assert.equal(records.get(first.id).name,title+'.mp3');
  const oldFile=records.get(first.id).gpName;
  env.AUX.name='different.mp3';
  assert.equal((await upload('다른 이름','베이스')).id,first.id);
  assert.equal(records.get(first.id).gpName,oldFile);
  const vocal=await upload(title,'보컬');
  assert.notEqual(vocal.id,first.id);assert.equal(vocal.audioId,first.audioId);
  env.S.score.tracks=['베이스','보컬','일렉기타 1','일렉기타 2'].map(name=>({name}));
  assert.match(await parts('',()=>{}),/^4개 파트 업로드 완료$/);
  assert.equal(records.size,4);assert.equal(count(),1);
  const original=structuredClone(rows());
  env.AUX.bytes=Uint8Array.of(2,4);env.AUX.sync={off:9};
  const live=await upload(title+' (라이브)','베이스',first.id);
  assert.equal(live.title,title+' - 음원 2');assert.notEqual(live.id,first.id);
  assert.match(await parts('',()=>{}),/^4개 파트 업로드 완료$/);
  assert.equal(records.size,8);assert.deepEqual(rows().slice(0,4),original);
  assert.equal(count(),2);assert.deepEqual(groups().map(g=>g.tracks.length),[4,4]);
  assert.equal((await upload('다른 제목','보컬')).title,live.title);
  assert.equal(count(),2);
  const old=records.get(vocal.id);
  delete old.audioHash;
  env.AUX.bytes=Uint8Array.of(2,7);
  assert.equal((await upload('이름을 바꾼 파일','보컬')).id,vocal.id);
  assert.equal(count(),2);
  const prev=writes.length;env.AUX.bytes=Uint8Array.of(4,4);
  await assert.rejects(upload(title,'보컬'),/두 개/);assert.equal(writes.length,prev);
  env.AUX.bytes=Uint8Array.of(2,4);bad=503;
  await assert.rejects(upload(title,'보컬'),/503/);bad=0;partial=true;
  await assert.rejects(upload(title,'보컬'),/목록/);partial=false;assert.equal(writes.length,prev);
  env.AUX.bytes=null;env.AUX.name='';
  await assert.rejects(upload(title,'드럼'),/선택/);
  const drum=await api.sharedUpload0('','',null,'',{name:'다른 파일',part:'드럼',selected:live.id});
  assert.equal(drum.audioId,live.audioId);assert.equal(records.get(drum.id).sync.off,9);
  assert.equal(count(),2);
  const noAudio={id:'no',title:'퇴사할게여_멜로디싱크(보컬)',gp:true,hasAudio:false,at:123};
  const legacy=api.shSongs.groups([...original,noAudio]);
  assert.equal(legacy.length,1);assert.equal(legacy[0].tracks.length,5);
  assert.equal(api.shSongs.groups([...rows(),noAudio]).length,3);
  assert.equal(api.shSongs.withAudio({...noAudio,key:'aud:x|9|1'},original[0]).sync,undefined);
  assert.equal(api.shSongs.parse('제목 (봄날)').base,'제목 (봄날)');
  const before=records.size;
  await api.sharedUpload0('secret','',null,'',{name:title,part:'보컬'});
  assert.equal(records.size,before+1);
  console.log('PASS uploads, two recordings, distinct parts, overwrite, legacy grouping, failure safety, folders');
  const {zipMake,zcrc,gpExtractSrc}=Function('window','partChanges',gp+';return {zipMake,zcrc,gpExtractSrc}')(env.window,env.partChanges);
  const d=Buffer.from('<GPIF/>'),raw=zipMake([{nameB:Buffer.from('Content/score.gpif'),method:0,cs:d.length,us:d.length,data:d,crc:zcrc(d)}]);
  env.S.gpOriginal={name:env.S.fileName,rec:{files:[{name:'테스트.pdf',type:'application/pdf',blob:new Blob(['%PDF-test'])}]}};
  const sharePart=()=>api.sharedUpload0('test-pdf','',null,'',{name:'원본 테스트',part:'보컬',split:{bytes:raw,index:0,score:env.S.score}});
  const pdf=await sharePart();
  assert.equal(records.get(pdf.id).src.embedded,true);
  env.S.gpOriginal=null;
  const updated=await sharePart();assert.equal(pdf.id,updated.id);
  const originals=await gpExtractSrc(files.get(pdf.id+'.gp'));
  assert.equal(await originals[0].blob.text(),'%PDF-test');
  console.log('PASS split GP carries original PDF across shared update');
  if (!process.argv.includes('--ui')) return;
  const {chromium}=require('playwright'), browser=await chromium.launch();
  try {
    let page=await browser.newPage({viewport:{width:414,height:900}}), errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>r.abort());
    await page.route('https://ntfy.sh/**',r=>r.abort());
    await page.setContent('<button id="btnShared">공유</button>'+section('<aside class="drawer" id="sharedPanel"','</aside>')+'</aside>');
    await page.evaluate(data=>{
      window.__gpvNtfyBase='https://mock.invalid';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';
      window.fetch=async url=>({ok:true,json:async()=>url.endsWith('/check')?{role:'member'}:url.endsWith('/list')?{items:data.map(({id,title,at})=>({id,title,at}))}:data.find(x=>url.endsWith(x.id+'.json'))});
    },rows().filter(x=>!x.folder));
    await page.addScriptTag({content:common+songs+'window.__gpvShared={songs:shSongs,host:()=>"https://mock.invalid",open:x=>window.opened=x};\n'+section('/* ---------- 공유 악보 (오른쪽 패널)','</script>')});
    await page.click('#btnShared');await page.fill('#shPw','test');await page.evaluate(()=>document.querySelector('#shLock').requestSubmit());
    await page.waitForSelector('#sharedList .sh-card',{timeout:3000}).catch(()=>{throw Error(JSON.stringify(errors))});
    assert.equal(await page.locator('#sharedList audio').count(),2);
    assert.deepEqual((await page.locator('#sharedList .gd-name').allTextContents()).sort(),[title,title+' - 음원 2']);
    await page.locator('#sharedList .sh-card').filter({hasText:'음원 2'}).getByText('베이스 열기',{exact:true}).click();
    assert.equal(await page.evaluate(()=>window.opened.id),live.id);
    assert.deepEqual(errors,[]); console.log('PASS browser shared panel, one player per recording, correct live score');
    const oldList=original.concat(original.map((x,i)=>({...x,id:'other'+i,hasAudio:false,audioHash:'',audioId:'',title:'퇴사할게여_멜로디싱크('+x.part+')',gpName:'퇴사할게여_멜로디싱크('+x.part+').gp'})));
    await page.close(); page=await browser.newPage({viewport:{width:414,height:900}});
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>r.abort());
    await page.route('https://ntfy.sh/**',r=>r.abort()); page.setDefaultTimeout(3000);
    await page.setContent('<button id="btnShared">공유</button>'+section('<aside class="drawer" id="sharedPanel"','</aside>')+'</aside>');
    await page.evaluate(data=>{
      window.__gpvNtfyBase='https://mock.invalid';window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';
      window.fetch=async url=>({ok:true,json:async()=>url.endsWith('/check')?{role:'admin'}:url.endsWith('/list')?{items:data.map(({id,title,at})=>({id,title,at}))}:data.find(x=>url.endsWith(x.id+'.json'))});
    },oldList);
    await page.addScriptTag({content:common+songs+'window.__gpvShared={songs:shSongs,host:()=>"https://mock.invalid",open:x=>window.opened=x,canUpload:()=>true,hasAudio:()=>false,upName:()=>"퇴사할게요"};\n'+section('/* ---------- 공유 악보 (오른쪽 패널)','</script>')});
    assert.deepEqual(errors,[]);
    await page.click('#btnShared');await page.fill('#shPw','test');await page.evaluate(()=>document.querySelector('#shLock').requestSubmit());
    await page.waitForSelector('#sharedList .sh-card',{timeout:3000});
    assert.deepEqual(await page.locator('#sharedList .gd-name').allTextContents(),[title]);
    assert.equal(await page.locator('#sharedList audio').count(),1);
    assert.equal(await page.locator('#sharedList details .sh-row').count(),4);
    await page.click('#shUpload');
    assert.equal(await page.locator('#shSongSource option').count(),2);
    assert.deepEqual(errors,[]);console.log('PASS legacy eight scores, duplicate parts still accessible, administrator selector');
  } finally {await browser.close();}
}
test().catch(e=>{console.error(e);process.exitCode=1;});
