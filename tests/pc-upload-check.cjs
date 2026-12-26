const assert=require('node:assert/strict'),fs=require('node:fs');
const html=fs.readFileSync(require('node:path').join(__dirname,'../viewer.html'),'utf8');
function section(a,b){const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i);return html.slice(i,j);}
const h='a'.repeat(64), dir='D:/AI/수호의 프로그램/수호 악보함', storage=new Map();
let encoded=0, downloaded=0;
const R={dir,fs:{mkdir:async()=>{},readFile:async p=>{if(!storage.has(p))throw Error(p);return storage.get(p);},
exists:async p=>storage.has(p),writeFile:async(p,b)=>{assert(p.startsWith(dir+'/곡/')||p===dir+'/목록.json',p);storage.set(p,b);}}};
const meta={title:'곡',gp:true,gpName:'곡.gp',at:12,gpAt:11,hasAudio:true,audioId:h.slice(0,24),audioHash:h,stems:['bass','vocals']};
const env={navigator:{userAgent:'Windows'},window:{},SH_STEM:{bass:'bass',vocals:'vocal'},STEM_KO:{bass:'베이스',vocals:'보컬'},
shHash:async()=>h,stemMp3Blob:async()=>{encoded++;return new Blob(['music']);},gpRev:d=>d.gpAt||d.at,
shSongs:{parse:t=>({base:'곡'})},L:{uid:'user'},waitDeviceIdle:async()=>{},BOX:{get:async()=>null},
shGet:async name=>{if(name.endsWith('.json'))return meta;downloaded++;return Uint8Array.of(3);},toast(){},fetchItemSource:async()=>{throw Error('network');}};
const {PCF,fetchItem,pcLibSave}=Function(...Object.keys(env),section('  const PCF = {',"  document.addEventListener('click', () => PCF.tap()")+section('    function pcLibKey','    async function fetchItemSource')+';return {PCF,fetchItem,pcLibSave}')( ...Object.values(env));
PCF.root=async()=>R;PCF.note=()=>{};
(async()=>{
 const button={showModal(){},hidden:true,style:{},addEventListener:(ev,fn)=>button.click=fn};
 const buttons={shDirBtn:button,songStorage:button};let opened;
 const win={SoohoPC:{desktop:async()=>({fs:R.fs,childProcess:{spawn:(exe,args)=>{opened=[exe,...args];}}})}};
 Function('window','navigator','$','SH',section('  var pcDir = (function ()','  function show(on)'))(win,env.navigator,k=>buttons[k]??={},()=>({songDir:PCF}));
 assert.equal(button.hidden,false);assert.match(button.textContent,/보관장소 열기/);
 await button.click();await buttons.storeOpen.onclick();assert.deepEqual(opened,['explorer.exe',dir.replaceAll('/','\\')]);
 const bytes=Uint8Array.of(1,2);
 await PCF.separated('곡',bytes,'원곡.mp3',{key:'key'});
 assert.equal(storage.size,4);
 for(const id of ['one','two'])assert(await PCF.uploaded(id,{...meta,gpName:id+'.gp'},bytes,{bytes,stem:'key'},h));
 assert.equal(encoded,2);assert.equal(storage.size,6);
 await PCF.mirror([{id:'one'},{id:'two'}]);assert.equal(downloaded,0);
 storage.delete(dir+'/곡/one.gp');await PCF.mirror([{id:'one'}]);assert.equal(downloaded,1);
 assert.deepEqual(await PCF.get('gp:one|11'),Uint8Array.of(3));
 const it={name:'개인.gp',parts:[{id:'part'}],size:2,kind:'score'};
 await pcLibSave(it,[new File([bytes],it.name)]);
 assert.deepEqual(new Uint8Array(await (await fetchItem(it))[0].arrayBuffer()),bytes);
 assert(await PCF.uploaded('one',{...meta,gpAt:13,gpName:'one.gp'},bytes));
 assert.equal(await PCF.get('gp:one|11'),null);
 assert.deepEqual(await PCF.get('gp:one|13'),bytes);
 R.fs.rm=async (p,opt)=>{assert.equal(opt.recursive,false);assert(storage.delete(p));};
 storage.set(dir+'/곡/unlisted.mp3',bytes);
 const count=storage.size;
 env.window.confirm=()=>false;
 await PCF.clearCopies();assert.equal(storage.size,count);
 global.localStorage={getItem(){return this.val},setItem(k,v){this.val=v}};
 env.window.confirm=()=>true;
 await PCF.clearCopies();assert.deepEqual([...storage.keys()],[dir+'/곡/unlisted.mp3']);
 await PCF.put('audio:foo','곡','다시.mp3',bytes,true);assert.equal(storage.size,1);
 console.log('PASS cancel, clear only indexed files, pause refill');
 console.log('PASS separation, upload, missing file repair, private library reuse and revisions');
})().catch(e=>{console.error(e);process.exitCode=1;});
