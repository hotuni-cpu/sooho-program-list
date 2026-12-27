const s=require('fs').readFileSync('viewer.html','utf8'),assert=require('node:assert/strict');
function part(a,b){const start=s.indexOf(a);return s.slice(start,s.indexOf(b,start));}
let click,shown,saved,calls=0;
const snapshots=[],progress=[];
const ta={value:'[02:26.71] a b c\n\n[02:37.43] d e f\n\n[02:45.00] g\n\nuntimed'},
button={addEventListener:(_,cb)=>click=cb},detail={firstChild:{},lastChild:{}},
p={dataset:{},querySelector:q=>({'.lycheck':button,'#lySyncText':ta,'.webReviewDetails':detail}[q]||{after(){}})},
status={style:{},setAttribute(){}},document={createElement:()=>status},
S={},STT={},AUX={bytes:null},lyricTasks=new Set(),lyricTask=(_,run)=>run(),
lyTimingCheck=async()=>({list:[]}),lySttReview=async()=>{throw Error('offline')},
lySttAudio=async()=>({mono:{length:240},sr:1,vocal:true}),lyDoneStop=()=>false,
recHash=x=>x,lyBarFinder=()=>null,lyDraftSave=()=>snapshots.push(saved=ta.value),lyChips=()=>shown=ta.value,lyHistPush=()=>{},toast=()=>{},
window={AlignEngine:{align:async(_,sr,jobs,opt)=>{
  const times=calls++?[157.2,160.1,162.1]:[146.75,149.57,154.02];
  return {lines:jobs.map((_,i)=>{opt.onProgress({i:i+1,n:jobs.length});return times.map((t,w)=>({t,w,conf:.4}));})};
}}};
eval(part('  function lyWriteW(', '  /* 가사 칸 글 →')+part('  function lyReadW(', '  /*')+
part('  function lyricReviewTargets(', '  /* 이 곡 음원에서')+
part('      const checkStatus=', '      /* 「✏️'));
const update=p.__lyProgress;
p.__lyProgress=(i,total,...rest)=>{progress.push(i);assert.equal(total,4);update(i,total,...rest);};
click().then(()=>{
  assert.deepEqual([...new Set(progress)],[0,1,2,3,4]);
  assert.equal(snapshots.length,2);
  assert.doesNotMatch(snapshots[0],/<02:40.10>/);
  assert.match(snapshots[1],/<02:40.10>/);
  assert.equal(saved,shown);assert.match(shown,/<02:34.02>c/);
  assert.match(shown,/untimed$/);assert.match(status.textContent,/2줄 확인/);
  console.log('PASS click, offline fallback, stem-only, mixed times, save and redraw');
});
