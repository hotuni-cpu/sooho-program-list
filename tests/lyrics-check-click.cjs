const s=require('fs').readFileSync('viewer.html','utf8'),assert=require('node:assert/strict');
function part(a,b){const start=s.indexOf(a);return s.slice(start,s.indexOf(b,start));}
let click,shown,saved;
const ta={value:'[02:26.71] a b c\n\n[02:37.43] d\n\nuntimed'},
button={addEventListener:(_,cb)=>click=cb},detail={firstChild:{},lastChild:{}},
p={dataset:{},querySelector:q=>({'.lycheck':button,'#lySyncText':ta,'.webReviewDetails':detail}[q]||{after(){}})},
status={style:{},setAttribute(){}},document={createElement:()=>status},
S={},STT={},AUX={bytes:null},lyricTasks=new Set(),lyricTask=(_,run)=>run(),
lyTimingCheck=async()=>({list:[]}),lySttReview=async()=>{throw Error('offline')},
lySttAudio=async()=>({mono:{length:240},sr:1,vocal:true}),lyDoneStop=()=>false,
recHash=x=>x,lyBarFinder=()=>null,lyDraftSave=()=>saved=ta.value,lyChips=()=>shown=ta.value,lyHistPush=()=>{},toast=()=>{},
window={AlignEngine:{align:async(_,sr,jobs)=>({lines:jobs.map(()=>[146.75,149.57,154.02].map((t,w)=>({t,w,conf:.4})))})}};
eval(part('  function lyWriteW(', '  /* 가사 칸 글 →')+part('  function lyReadW(', '  /*')+
part('  function lyricReviewTargets(', '  /* 이 곡 음원에서')+
part('      const checkStatus=', '      /* 「✏️'));
click().then(()=>{
  assert.equal(saved,shown);assert.match(shown,/<02:34.02>c/);
  assert.match(shown,/untimed$/);assert.match(status.textContent,/1줄 확인/);
  console.log('PASS click, offline fallback, stem-only, mixed times, save and redraw');
});
