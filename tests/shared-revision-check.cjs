// Offline shared choices with stale list dates and separate audio/score revisions.
const fs=require('fs'),assert=require('node:assert/strict');
const src=fs.readFileSync(require('path').join(__dirname,'../viewer.html'),'utf8');
const section=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)+1));
const code=section('  function partOf(title)','  function partNorm(')+section('  function songKey(name)','  function auxKeyOld(')+
  section('  const shSongs =','  async function shCatalog')+section('  async function checkSharedChoice','  async function sharedOpen(');
const old={title:'Test',gp:true,part:'Drums',id:'old',at:90,gpAt:5,hasAudio:true,audioHash:'song'};
const next={title:'Test',gp:true,part:'Drums',id:'new',at:6,gpAt:6};
const bass={title:'Test',gp:true,part:'Bass',id:'bass',at:3};
const check=new Function('shGet',code+';return checkSharedChoice')(async name=>name==='new.json'?{...next,at:30,gpAt:30}:null);
(async()=>{
 const checkTracks=[old,next,bass];
 const a=await check({...old,allParts:true,checkTracks});
 assert.equal(a.id,'new');assert.equal(a.at,30);assert.equal(a.songSource.id,'old');
 const b=await check({...old,allParts:false,checkTracks});
 assert.equal(b.id,'old');
 console.log('PASS newest GP wins over older audio-bearing copy, explicit older file preserved');
})().catch(e=>{console.error(e);process.exit(1)});
