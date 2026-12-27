// No network or commercial lyrics required. Simulate the GitHub viewer without Claude.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('viewer.html','utf8');
const ctx={window:{},URLSearchParams,AbortSignal,S:{score:{title:'Field Map'},fileName:'Field Map.gp'},AUX:{name:'Garden_-_Field_Map_Lyrics [abc] 256K.mp3',dur:80}};
vm.createContext(ctx);
vm.runInContext(src.slice(src.indexOf('  function lyWebNorm'),src.indexOf('  function lyFreshWords')),ctx);
const raw=['North markers recorded','West markers checked','Follow the marked path','Record all sightings','Label the green boxes','South markers checked','East markers recorded'];
const timed=raw.map((s,i)=>'[00:'+String(i*8).padStart(2,'0')+'.00] '+s);
const song={id:1,trackName:'Field Map',artistName:'Garden',duration:80,plainLyrics:raw.join('\n'),syncedLyrics:timed.join('\n')};
const partial=timed.filter((_,i)=>i!==3&&i!==4).join('\n\n');
let providers=new Set(),fail='',ref=song;
ctx.fetch=async url=>{
  const host=new URL(url).hostname;providers.add(host);
  assert(!decodeURIComponent(url).includes('markers'));
  if(host===fail)throw Error('offline');
  return {ok:true,json:async()=>host==='api.lyrics.ovh'?{lyrics:song.plainLyrics}:[ref]};
};
const check=ta=>ctx.lySttReview(ta,'en',null,{full:true});
(async()=>{
  const ta={value:partial};
  assert.equal((await check(ta)).added,2);
  assert.equal(providers.size,2);
  assert(ta.value.includes(timed[3])&&ta.value.includes(timed[4]));
  const once=ta.value;assert.equal((await check(ta)).added,0);assert.equal(ta.value,once);
  ta.value='';assert.equal((await check(ta)).added,7);
  ref={...song,artistName:'different'};ta.value=partial;await check(ta);assert.equal(ta.value,partial);
  ref=song;fail='api.lyrics.ovh';await check(ta);assert.equal(ta.value,partial);
  fail='lrclib.net';assert((await check(ta)).web);assert.equal(ta.value,partial);
  console.log('PASS source comparison, gap insertion, repeat checks, empty editor, wrong artist and outages');
})().catch(e=>{console.error(e);process.exitCode=1});
