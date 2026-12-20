// Run the viewer's lyrics review with no Claude bridge and no network.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('viewer.html','utf8');
const ctx={window:{},S:{score:{title:'실험곡',artist:'시험가수'},fileName:'test.gp'},AUX:{name:'test.mp3'},URLSearchParams,AbortSignal};
vm.createContext(ctx);
vm.runInContext(src.slice(src.indexOf('  function lyWebNorm'),src.indexOf('  function lyFreshWords')),ctx);
const input='2마디 [00:02.12]파란\n3마디 [00:04.21]바다가 빛난다\n\n초록 <00:05.24>들파을 달린다\n\n[00:08.10]수 <00:08.22>박 <00:08.53>조각을 나눈다';
const song={trackName:'실험곡',plainLyrics:'파란 바다가 빛난다\n초록 들판을 달린다\n수박 조각을 나눈다'};
const wrong={trackName:'실험곡',plainLyrics:'구름 사이로\n아주 멀리\n나는 새'};
async function check(get,expected,web){
  const ta={value:input};
  ctx.fetch=async(url,opts)=>{
    assert(!opts.body && !url.includes('test.mp3') && !decodeURIComponent(url).includes('들파을'));
    return {ok:true,json:()=>get(ta,new URL(url).searchParams)};
  };
  const r=await ctx.lySttReview(ta,'ko',null,{full:true});
  assert.equal(r.web,web);
  assert.equal(ta.value,expected);
}
(async()=>{
  await check(()=>[wrong,song],input.replace('들파을','들판을').replace('수 <00:08.22>박','수박'),true);
  const expected=input.replace('들파을','들판을').replace('수 <00:08.22>박','수박');
  ctx.S.score={title:'실험곡2 - 시험가수_1',artist:''};
  ctx.S.fileName='실험곡2 - 시험가수_1.gp';
  ctx.AUX.name='';
  const find=(_,params)=>params.get('q')==='실험곡'?[song]:[];
  await check(find,expected,true);
  ctx.S.score={title:'제목 없음'};ctx.S.fileName='다른 제목.gp';
  ctx.AUX.name='시험가수 - 실험곡 [가사 Lyrics] (3).m4a';
  await check(find,expected,true);
  const joined={value:input.replace('초록 <','초록<')};
  await ctx.lySttReview(joined,'ko');
  assert.equal(joined.value,expected);
  // Two erroneous splits in one repeated phrase across a bar line.
  const chorus='파도 반짝이는 푸른 바다야';
  const raw='48마디 [02:38.20]바 <02:38.62>토\n49마디 [02:39.04]반짝인 <02:40.32>한 <02:40.42>푸른 <02:41.36>바다야';
  const fixed='48마디 [02:38.20]파도\n49마디 [02:39.04]반짝이는 <02:40.42>푸른 <02:41.36>바다야';
  for(const [stamp,repeat,output] of [['02:38.25',true,fixed],['02:48.25',true,raw],['02:38.25',false,raw]]){
    const ref={...song,plainLyrics:song.plainLyrics+'\n'+chorus+'\n'+chorus,
      syncedLyrics:(repeat?'[00:53.07]'+chorus+'\n':'')+'['+stamp+']'+chorus};
    ctx.fetch=async()=>({ok:true,json:()=>[ref]});
    const ta={value:input+'\n\n'+raw};
    const result=await ctx.lySttReview(ta,'ko');
    assert(result.web);
    assert.equal(ta.value,expected+'\n\n'+output);
  }
  await check(()=>[wrong],input,false);
  await check(()=>[],input,false);
  await check(()=>{throw Error('offline')},input,false);
  await check(ta=>{ta.value='수정 중';return [song]},'수정 중',false);
  await check(()=>{ctx.S.score={};return [song]},input,false);
  console.log('PASS lyrics review, time tags, unrelated track, offline, concurrent edits and score changes');
})().catch(e=>{console.error(e);process.exitCode=1});
