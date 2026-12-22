// 프로그램이 읽은 대로 두는 마디와 AI 마디가 섞인 악보를 저장했다 다시 열어도 서로의 음표가 바뀌지 않는지 확인한다.
// 2026-12-23: 번호(id)가 겹쳐 쉬는 마디에 다른 마디의 화음이 들어가던 것.
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{const b=await chromium.launch(),p=await viewerPage(b);
await p.addScriptTag({path:require('node:path').join(__dirname,'../upload-proof.js')});
const r=await p.evaluate(()=>{
 const {AT:a}=viewerTest,cfg=new a.Settings(),n=6;
 let seed=7;const R=k=>{seed=(seed*1103515245+12345)&0x7fffffff;return (seed>>8)%k;},P=x=>x[R(x.length)];
 const N=(o={})=>({string:3,fret:5,pitch:60,...o});
 // 유지 마디 종류: 쉬는 마디, 앞 음과 이어진 음, 해머, 온쉼표 2박 등
 const keepKinds={rest:[{units:16,notes:[],rest:true}],tie:[{units:16,notes:[N({tied:true,tieDest:true,fromStem:true})],rest:false}],two:[{units:8,notes:[N()],rest:false},{units:8,notes:[],rest:true}],short:[{units:8,notes:[N()],rest:false}],shortrest:[{units:8,notes:[],rest:true}],dead:[{units:16,notes:[N({dead:true})],rest:false}]};
 const nfx=['','','','{h}','{sl}','{pm}','{b (0 4)}','{b (4 0)}','{v}','{nh}','{lr}','{st}','{tr 7 16}'],bfx=['','','','{bd}','{bu}','{fermata medium}','{bd fermata medium}','{ad}'];
 const beat=()=>':4 '+(R(5)?P(['5','7','-','x','0'])+'.'+(1+R(6))+P(nfx):'r')+P(bfx);
 const full=()=>R(3)?[0,0,0,0].map(beat).join(' '):P([':1 5.3',':1 5.3{fermata medium}',':1 r{fermata medium}',':1 r',':1 (5.3 7.2){bd fermata medium}']);
 const res={};
 for(const [k,beats] of Object.entries(keepKinds)){
  const bytes=TabGP.writeGp({title:'x',timeSig:[4,4],tuning:[40,45,50,55,59,64],instrument:'electric',bars:Array.from({length:n},(_,i)=>({beats:JSON.parse(JSON.stringify(i===2||i===3?beats:[{units:16,notes:[N()],rest:false}]))}))});
  const st={ok:0,keptIssue:0,aiIssue:0,err:{},ex:null,aiEx:null};
  for(let t=0;t<150;t++){const v=Array.from({length:n},full);v[2]=v[3]=null;
   try{const o=UploadProof.wholeGp(a,bytes,v,false,null,null,new Map([[2,':1 r'],[3,':1 r']]));
    if(o.issues.some(x=>x[0]===3||x[0]===4)){st.keptIssue++;st.ex??=JSON.stringify([v,o.issues]);}else if(o.issues.length){st.aiIssue++;st.aiEx??=JSON.stringify([v,o.issues]);}else st.ok++;
   }catch(e){st.err[e.message]=(st.err[e.message]||0)+1}}
  res[k]=st;}
 return res;});for(const [k,x] of Object.entries(r)){console.log(k,JSON.stringify({ok:x.ok,ai:x.aiIssue}));assert.deepEqual([x.keptIssue,x.err],[0,{}],k+' '+x.ex);assert.ok(x.ok>140);}
console.log('유지 마디와 AI 마디 섞어 저장 시험 통과');await b.close()})().catch(e=>{console.error(e);process.exit(1);});
