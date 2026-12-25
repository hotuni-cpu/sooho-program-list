// Offline real alphaTab renderer regression. Synthetic notation only.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const AT=process.env.AT_FILE?require(path.resolve(process.env.AT_FILE)):require('@coderline/alphatab');
const file=process.env.VIEWER_FILE||path.join(__dirname,'../viewer.html');
const src=fs.readFileSync(file,'utf8');
const code=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i+1);assert(i>=0&&j>i,a);return src.slice(i,j)};
const settings=new AT.Settings();settings.core.engine='svg';settings.core.useWorkers=false;
const raw=String.raw`\tempo 120 .
\track "보컬" \staff {score} \tuning piano \instrument 53 :4 C4 D4 E4 F4 |
\track "통기타" \staff {score tabs} \tuning E4 B3 G3 D3 A2 E2 \instrument 25 :4 3.4 5.3 2.4 0.3 |
\track "일렉기타 1" \staff {score tabs} \tuning E4 B3 G3 D3 A2 E2 \instrument 29 :4 2.4 4.3 2.4 0.3 |
\track "베이스" \staff {score tabs} \tuning G2 D2 A1 E1 \instrument 33 :4 3.4 5.3 2.4 0.3 |
\track "건반" \staff {score} \tuning piano \instrument 0 :4 C4 D4 E4 F4 | \staff {score} \tuning piano :4 C3 D3 E3 F3 |
\track "드럼" \staff {score} \instrument percussion :4 36 38 36 38 | \staff {score} \instrument percussion :4 42 42 42 42`;
const score=AT.importer.ScoreLoader.loadAlphaTex(raw,settings);
score.notices='[오선+타브] 통기타\n[오선+타브] 일렉기타 1';
// Other alternate notation flags must not produce extra rows either.
score.tracks[2].staves[0].showSlash=true;
score.tracks[2].staves[0].showNumbered=true;
const flags=()=>score.tracks.map(t=>t.staves.map(s=>[s.showTablature,s.showStandardNotation,s.showSlash,s.showNumbered]));
const notes=()=>score.tracks.map(t=>t.staves.map(s=>s.bars.map(b=>b.voices.map(v=>v.beats.map(bt=>bt.notes.map(n=>[n.fret,n.string,n.percussionArticulation,n.realValue]))))));
const originalFlags=flags(),originalNotes=notes();
const state={all:true,hz:false},S={score,trackIndex:1,api:{settings},fileName:'fixture.gp'},el={selProfile:{value:'default'}};
const ctx=vm.createContext({AT,S,el,NE:{on:false},PART_KIND:{'보컬':0},allPartsOn:()=>state.all,hzWant:()=>state.hz,gpInstrument:()=>'',assert});
vm.runInContext(code('  function partRank(t)','  function primaryVocal')+
 code('  const lyricRows = new WeakSet()','  function viewIdx(score)'),ctx);
const run=s=>vm.runInContext(s,ctx);
const expected=[['보컬',['score']],['통기타',['tab']],['일렉기타 1',['tab']],['베이스',['tab']],['건반',['score']],['드럼',['score']]];
function render(indices){
 const r=new AT.rendering.ScoreRenderer(settings);r.width=1400;
 let failure;r.error.on(e=>failure=e);r.renderScore(score,indices);
 if(failure)throw failure;
 const sy=r.layout._systems?.[0]||r.layout._system;
 assert(sy,'renderer created a staff system');
 const groups=sy.staves.map(g=>[g.track.name,g.staves.filter(st=>st.isVisible).map(st=>st.staffId).filter(id=>['score','tab','numbered','slash'].includes(id))]);
 r.destroy();return groups;
}
let match=0,total=0;
for(const hz of [false,true])for(const profile of ['default','scoretab','tab','score']){
 state.hz=hz;el.selProfile.value=profile;
 settings.display.layoutMode=hz?AT.LayoutMode.Horizontal:AT.LayoutMode.Page;
 run('profApply(S.score)');
 const rows=render(score.tracks.map((_,i)=>i));total++;
 if(JSON.stringify(rows)===JSON.stringify(expected))match++;
 else if(!process.env.BASELINE)assert.deepEqual(rows,expected,`all ${hz} ${profile}`);
}
console.log('all modes one staff:',match+'/'+total);
if(process.env.BASELINE)process.exit(0);
assert.equal(match,total);
assert.deepEqual(notes(),originalNotes,'view does not mutate notes or voices');
const allFlags=flags();
ctx.checkOriginal=()=>assert.deepEqual(flags(),originalFlags);
run('withOriginalStaffFlags(S.score,checkOriginal)');
assert.deepEqual(flags(),allFlags,'export temporary restoration does not affect display');
ctx.exportRoundTrip=()=>{assert.deepEqual(flags(),originalFlags);
 const bytes=new AT.exporter.Gp7Exporter().export(score,settings);
 const parsed=AT.importer.ScoreLoader.loadScoreFromBytes(bytes,settings);
 assert.deepEqual(parsed.tracks.map(t=>t.staves.length),score.tracks.map(t=>t.staves.length));
};
run('withOriginalStaffFlags(S.score,exportRoundTrip)');
assert.deepEqual(flags(),allFlags);
assert.throws(()=>run("withOriginalStaffFlags(S.score,()=>{throw Error('export failure')})"),/export failure/);
assert.deepEqual(flags(),allFlags,'failed export also restores display');
state.all=false;el.selProfile.value='default';settings.display.layoutMode=AT.LayoutMode.Page;
run('profApply(S.score)');
assert.deepEqual(flags(),originalFlags,'leaving all mode restores staff flags');
assert.deepEqual(render([1]),[['통기타',['score','tab']]],'paired standalone guitar still shows both');
assert.deepEqual(notes(),originalNotes);
// A single track can also be opened in all mode, even while the other parts download.
const one=AT.importer.ScoreLoader.loadAlphaTex(String.raw`\tempo 120 . \track "통기타" \staff {score tabs} \tuning E4 B3 G3 D3 A2 E2 \instrument 25 :4 3.4 5.3 2.4 0.3`,settings);
one.notices='[오선+타브] 통기타';S.score=one;S.trackIndex=0;state.all=true;state.hz=false;
el.selProfile.value='scoretab';run('profApply(S.score)');
assert.equal(one.tracks[0].staves[0].showStandardNotation,false);assert.equal(one.tracks[0].staves[0].showTablature,true);
console.log('PASS real renderer page/horizontal, four saved profiles, paired/alternate notation, multiple staves, single-track all mode, original GP flags and solo restoration');
