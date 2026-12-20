/* Offline tests: no real app, audio device, shared server or ensemble signal. */
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const root=path.join(__dirname,'..');
const src=fs.readFileSync(path.join(root,'viewer.html'),'utf8');
const java=fs.readFileSync(path.join(root,'android/app/src/main/java/kr/sooho/app/MainActivity.java'),'utf8');
const take=(start,end)=>{const a=src.indexOf(start),b=src.indexOf(end,a+1);assert(a>=0&&b>a,start);return src.slice(a,b);};
const fns=[
 take('  function mediaHold() {','  function mediaBlocked() {'),
 take('  function shPlayHold() {','  // 같은 공유 판'),
 take('  const sharedViews = new WeakMap();','  /* lib = 내 악보함'),
 take('  function playerRestart(tick) {','  setInterval(() => {\n    if (!playerStalled())'),
 take('    async function openItem(it) {','    // 다시 켰을 때: 마지막에 보던 악보'),
].join('\n');
(async()=>{
 let calls=[],timers=[],pendingFetch;
 const S={mediaRev:4,playing:true,api:{playerState:1,pause(){calls.push('midi.pause');this.playerState=0;S.playing=false;},play(){calls.push('midi.play');}},pendingSeek:{play:true},swapNext:{pause(){calls.push('swap.pause');}},mode:'score'};
 const ae={paused:false,pause(){calls.push('audio.pause');this.paused=true;}};
 const c={S,NE:{playAfter:true},MET:{counting:true},BAND:{timer:4},CLK:{silent:true},FL:{playing:false,counting:false},
 AT:{synth:{PlayerState:{Playing:1}}},AUX:{},el:{paper:{classList:{contains:()=>false}}},
 SYN:{stop:()=>calls.push('syn.stop'),cancelNext:()=>calls.push('syn.cancel')},stpPost:x=>calls.push(x.play?'stem.play':'stem.stop'),
 stpAe:()=>ae,clearTimeout:()=>{},setTimeout:fn=>{timers.push(fn);return timers.length;},
 ciCancel:()=>calls.push('count.cancel'),cancelPlayWait:()=>calls.push('wait.cancel'),cancelReturnToStart:()=>calls.push('return.cancel'),
 metCancelCount:()=>{c.MET.counting=false;calls.push('met.cancel');},silentStop:()=>{c.CLK.silent=false;calls.push('silent.stop');},
 flPause:()=>{calls.push('doc.pause');c.FL.playing=false;}, 
 S_dummy:null, allPartsOn:()=>false,mediaBlocked:()=>false,performance:{now:()=>0},
 loadSharedItem:async()=>{c.songSelectionHold();calls.push('shared.fetch');return true;},
 L:{busy:false},busy:()=>{},fetchItem:()=>{calls.push('library.fetch');return new Promise(r=>{pendingFetch=r;});},close:()=>{},window:{},openFiles:()=>calls.push('openFiles'),col:()=>({doc:()=>({update:async()=>{}})}),say:()=>{},console};
 S.stopRecListen=()=>calls.push('rec.stop');
 vm.createContext(c);vm.runInContext(fns,c);
 assert.equal(c.songSelectionHold(),5);
 for(const x of ['wait.cancel','count.cancel','return.cancel','rec.stop','met.cancel','silent.stop','midi.pause','swap.pause','audio.pause','syn.stop','syn.cancel','stem.stop'])assert(calls.includes(x),x);
 assert.equal(S.pendingSeek.play,false);assert.equal(c.NE.playAfter,false);
 S.mode='doc';c.FL.playing=true;calls=[];c.songSelectionHold();assert(calls.includes('doc.pause'));
 S.mode='score';S.playing=true;S.api.playerState=1;calls=[];
 const load=c.openItem({name:'other',docId:'another'});
 assert(calls.indexOf('midi.pause')>=0 && calls.indexOf('midi.pause')<calls.indexOf('library.fetch'));
 pendingFetch([]);await load;
 S.curFiles=[{}];S.shItem={id:'current',fileName:'test.gp'};S.fileName='test.gp';S.score={};S.layoutReady=true;S.trackIndex=0;
 const same={id:'current',at:123,allParts:false};c.same=same;
 vm.runInContext('sharedViews.set(S.curFiles[0], {key:sharedViewKey(same), track:0, audio:false})',c);
 calls=[];assert.equal(await c.sharedOpen(same),true);assert.deepEqual(calls,[]);
 S.playing=true;S.api.playerState=1;calls=[];assert.equal(await c.sharedOpen({id:'different',at:124}),true);
 assert(calls.indexOf('midi.pause')>=0 && calls.indexOf('midi.pause')<calls.indexOf('shared.fetch'));
 calls=[];timers=[];c.playerRestart(0);c.repeatKick();c.songSelectionHold();for(const fn of timers)fn();assert(!calls.includes('midi.play'));
 // Verify all file-entry hooks precede any download or decode, and shared fast path stays ahead of the actual load.
 const direct=take('  function openFiles(list,','  function loadPdfJs()');
 assert(direct.indexOf('songSelectionHold()')<direct.indexOf('S.curFiles = files'));
 const drive=take('    async function openFromDrive(files) {','    function markTabs()');
 assert(drive.indexOf('songSelectionHold()')<drive.indexOf("await call('download_file_content'"));
 const shared=take('  async function loadSharedItem(it, lib) {','  /* 내 악보함 새로고침');
 assert(shared.indexOf('songSelectionHold()')<shared.indexOf('await BOX.get'));
 const doc=take('  async function sharedOpenDoc(it) {','  async function sharedNewFolder');
 assert(doc.indexOf('songSelectionHold()')<doc.indexOf('await shGet'));
 // Native launcher intent contract, not a device/Chrome integration test.
 const launch=java.slice(java.indexOf('    void openInBrowser() {'),java.indexOf('    static final int REQ_WEBMIC'));
 assert.match(launch,/if \(!BuildConfig\.CLAUDE\) \{[\s\S]*?Browser\.EXTRA_APPLICATION_ID, getPackageName\(\)[\s\S]*?Browser\.EXTRA_CREATE_NEW_TAB, false[\s\S]*?\} else \{[\s\S]*?customtabs\.extra\.SESSION/);
 assert.match(launch,/new Intent\(it\); ch\.setPackage\("com\.android\.chrome"\)/);
 assert.match(launch,/finish\(\);/);
 console.log('PASS: media stop, count/wait cancellation, document stop, library before fetch, same shared view, different shared view, stale restart, entry hooks, yellow launcher intent');
})().catch(e=>{console.error(e);process.exitCode=1;});
