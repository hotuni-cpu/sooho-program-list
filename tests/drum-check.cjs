// node tests/drum-check.cjs · AT_DIST points to the alphaTab 1.8.4 dist folder.
// No user score, audio, network or stored account is needed.
const assert=require('node:assert/strict'),path=require('node:path');
const a=process.env.AT_DIST?require(path.resolve(process.env.AT_DIST,'alphaTab.js')):require('@coderline/alphatab');
require('../drum-score.js');
require('../capture7-core.js');
const D=globalThis.SoohoDrums;
{
  const mixed=a.importer.ScoreLoader.loadAlphaTex('\\tempo 73 . \\track "Drums" \\staff {score} \\instrument percussion :8 (36 49) 42 (38 42) :16 42 38 :8 (36 42) 42 (38 42) 42 | :8 36 36 36 36 36 36 36 36',new a.Settings());
  const [hands,feet]=mixed.tracks[0].staves[0].bars.map(b=>b.voices[0].beats);
  feet[0].preferredBeamDirection=0;
  const timing=()=>hands.map(b=>[b.playbackStart,b.playbackDuration,b.notes.length]);
  const before=timing();
  D.notation(mixed,a);
  assert(hands.every(b=>b.preferredBeamDirection===0));
  assert.equal(feet[0].preferredBeamDirection,0);
  assert(feet.slice(1).every(b=>b.preferredBeamDirection===1));
  assert.deepEqual(timing(),before);
}
// 첫 마디의 앞 쉼표와 스네어 괄호, 별도 꾸밈음이 GPIF에서 같은 ID를 공유하면 안 된다.
{
  const test=D.draft('pickup'),empty=()=>Array.from({length:16},()=>[]);
  test.bars=[empty(),empty(),empty()];
  [38,38,50,45,36].forEach((id,k)=>test.bars[0][11+k]=[id]);
  test.bars[1][0]=[38];test.bars[1][4]=[37,42];test.bars[1][8]=[92];
  test.bars[2][0]=[38];
  test.ghost=[[11]];test.grace=[[],[0],[0]];
  const t=a.importer.ScoreLoader.loadScoreFromBytes(D.toGP(test,a),new a.Settings()).tracks[0];
  const hits=t.staves[0].bars.map(bar=>bar.voices.flatMap(v=>v.beats.flatMap(b=>
    b.notes.map(n=>[b.displayStart/240,t.percussionArticulations[n.percussionArticulation].id,!!n.isGhost,!!b.graceType]))));
  assert.deepEqual(hits[0].map(h=>h[0]),[11,12,13,14,15]);
  assert.deepEqual(hits[0][0],[11,38,true,false]);
  assert.deepEqual(hits.map(row=>row.filter(h=>h[3]).length),[0,1,1]);
  assert.deepEqual(hits[1].map(h=>h[1]).sort(),[37,38,38,42,92]);
}
// 대표 판독 일치율만으로 적용하지 않는다. 보류 기록은 내보낸 GP에도 남는다.
{
  const m=D.draft('review');
  m.bars=[Array.from({length:16},(_,k)=>k===0?[36,42]:[])];
  m.audit=[{tries:4,valid:4,agree:4,ref:m.bars[0].map(s=>s.slice()),conflict:false}];
  assert.equal(D.partHold(m),'');
  const saved=()=>a.importer.ScoreLoader.loadScoreFromBytes(D.toGP(m,a),new a.Settings());
  assert.equal(D.pendingDrums(saved()),false);
  m.audit[0].conflict=true;
  assert.equal(D.compareReadings(m).pct,100);
  assert(D.partHold(m));
  assert(D.pendingDrums(saved()));
  assert.equal(m.verification.partReady,false);
  m.audit[0].conflict=false;m.stopped=true;
  assert(D.partHold(m));assert(D.pendingDrums(saved()));
  m.stopped=false;m.bars[0][2]=[38];
  assert(D.partHold(m));
}
function picture(){
  const w=940,h=510,data=new Uint8ClampedArray(w*h*4);
  function paint(x,y,c){data.set(c? [12,18,30,255]:y<350?[60,75,85,255]:[213,224,240,255],(y*w+x)*4);}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)paint(x,y);
  for(let j=0;j<5;j++)for(let x=20;x<=920;x++)paint(x,410+8*j,1);
  for(let j=0;j<=4;j++)for(let y=410;y<=442;y++)paint(20+j*225,y,1);
  for(let j=0;j<4;j++)for(let k=0;k<8;k++){
    const x=50+j*225+25*k;
    for(let t=-3;t<=3;t++)for(let l=-1;l<=1;l++){
      paint(x+t,406+t+l,1);paint(x+t,406-t+l,1);
    }
    if(k%2===0)for(let t=-4;t<=4;t++)for(let u=-3;u<=3;u++)paint(x+t,(k%4?422:438)+u,1);
  }
  return {w,h,data};
}
// Independent geometry fixture: 4 full-width measures, 2 on a faint short final staff.
function faintBars(){
  const w=1000,h=450,data=new Uint8ClampedArray(w*h*4).fill(255);
  const set=(x,y,c)=>data.set([c,c,c,255],(y*w+x)*4);
  for(const [top,edges] of [[100,[40,260,480,700,920]],[320,[40,160,280]]]){
    for(let j=0;j<5;j++)for(let x=edges[0];x<=edges.at(-1);x++)set(x,top+j*10,80);
    for(const x of edges)for(let y=top;y<=top+40;y++)if(y%10!==0)set(x,y,184);
  }
  const rows=D.find({w,h,data});
  assert.equal(rows.length,2);
  assert.deepEqual(rows.map(r=>D.readRow(r).bars.length-1),[4,2]);
}
async function test(){
  faintBars();
  {
    const m=D.draft('pickup'),slot=()=>Array.from({length:16},()=>[]);
    m.shared=true;m.bars=[slot(),slot()];m.ghost=[[11],[]];
    m.bars[0].splice(11,5,[38],[38],[50],[45],[36]);
    m.bars[1][0]=[49,36];m.bars[1][2]=[42];m.bars[1][8]=[36];m.bars[1][9]=[50];m.bars[1][11]=[36];m.bars[1][12]=[51];m.bars[1][14]=[92];m.rolls=[[11],[]];
    const s=a.importer.ScoreLoader.loadScoreFromBytes(D.toGP(m,a),new a.Settings());
    const [pickup,joined]=s.tracks[0].staves[0].bars;
    assert.deepEqual(pickup.voices[0].beats.slice(0,3).map(b=>[b.duration,b.dots]),[[4,0],[4,0],[8,1]]);
    assert.equal(pickup.voices[0].beats[3].tremoloPicking?.marks,1);
    assert(s.stylesheet.hideDynamics);
    const kit=s.tracks[0].percussionArticulations;
    assert.equal(kit.find(a=>a.id===51).staffLine,-2);
    assert.equal(kit.find(a=>a.id===92).noteHeadDefault,kit.find(a=>a.id===42).noteHeadDefault);
    assert.equal(joined.voices.length,1);assert.equal(joined.voices[0].beats[0].notes.length,2);
    assert.equal(joined.voices[0].beats.find(b=>b.displayStart===9*240).duration,8);
    assert(D.pendingDrums(s),'unverified GP must be blocked');
  }
  // The last bar can be a hanging whole rest. Missing ink alone is never proof.
  for(const rest of [true,false]){
    const f=picture(),m=D.draft('rest');
    for(let y=370;y<=460;y++)for(let x=21;x<245;x++){
      const black=(y>=410&&y<=442&&(y-410)%8===0)||
        (rest&&x>=126&&x<=138&&y>=418&&y<=422);
      f.data.set(black?[12,18,30,255]:[213,224,240,255],4*(y*f.w+x));
    }
    D.append(m,f);
    assert.equal(!!m.rests?.[0],rest);
    assert.equal(m.audit[0].conflict,!rest);
    if(!rest)assert(D.partHold(m));
  }
  // Repeated cymbals form a partial sixth horizontal peak above five continuous lines.
  // This synthetic case contains no user sheet pixels or learned answers.
  {
    const f=picture(),layout={};
    for(let x=20;x<405;x++)f.data.fill(10,(402*f.w+x)*4,(402*f.w+x)*4+3);
    const detected=D.find(f,layout);
    assert.equal(detected.length,1);
    assert(!layout.strings);
    assert.equal(D.readRow(detected[0]).bars.length-1,4);
    assert.equal(Cap7.repeatRow(f,true).bars.length,4);
    for(let x=405;x<=920;x++)f.data.fill(10,(402*f.w+x)*4,(402*f.w+x)*4+3);
    const tab={};D.find(f,tab);assert.equal(tab.strings,6);
  }
  // A short horizontal beam inside the top space must not replace a true line.
  // Six hats on one line. Two small open circles above the beam, plus a solid dot.
  const grey=new Uint8Array(240*140).fill(255);
  const inkAt=(x,y)=>grey[y*240+x]=30;
  for(let y=70;y<=118;y+=12)for(let x=0;x<240;x++)inkAt(x,y);
  for(const x of [28,58,108,138,166,216]){
    for(let k=-5;k<=5;k++)for(let j=-1;j<=1;j++){
      inkAt(x+k,64+k+j);inkAt(x+k,64-k+j);
    }
    for(let y=36;y<=64;y++)inkAt(x+6,y);
    for(let j=-5;j<=5;j++)for(let k=-5;k<=5;k++){
      const r=Math.hypot(j,k);
      if((x===28||x===166)&&r>=2.8&&r<=4.4 || x===108 && r<=4.4)inkAt(x+2+k,21+j);
    }
  }
  const line=D.readRow({grey,w:240,h:140,top:70,gap:12,left:0,right:239});
  assert.deepEqual(line.groups.map(q=>q.ids),[[46],[42],[42],[42],[46],[42]]);
  // The circle around the X and the two signs above it must survive independent recognition.
  for(let x=-8;x<=8;x++)for(let y=-8;y<=8;y++){
    const d=Math.hypot(x/7,y/5.7);
    if(d>.83&&d<1.17)inkAt(58+x,64+y);
    if((!x||!y)&&Math.max(Math.abs(x),Math.abs(y))<=4)inkAt(138+x,21+y);
  }
  const marked=D.readRow({grey,w:240,h:140,top:70,gap:12,left:0,right:239});
  assert.deepEqual(marked.groups.map(q=>q.ids),[[46],[92],[42],[142],[46],[42]]);
  const hats=D.draft('single-bar hat articulations');
  hats.bars=[Array.from({length:16},(_,i)=>i%2?[]:[[42,36],[142],[92],[46],[142,38],[51],[49],[42]][i/2])];
  const score=a.importer.ScoreLoader.loadScoreFromBytes(D.toGP(hats,a),new a.Settings());
  D.notation(score,a);
  const track=score.tracks[0],bar=track.staves[0].bars[0];
  assert.equal(track.staves[0].bars.length,1);
  assert.equal(bar.voices.length,2);
  assert.deepEqual(JSON.parse(score.instructions.slice('SOOHO_DRUM_V1 '.length)).closeHats,[2,8]);
  assert.deepEqual(bar.voices[0].beats.map(b=>track.percussionArticulations[b.notes[0].percussionArticulation].id),[42,42,92,46,42,51,49,42]);
  for(const v of bar.voices)for(const beat of v.beats)for(const n of beat.notes){
    const id=track.percussionArticulations[n.percussionArticulation].id;
    const expected=({36:'#255BBD',38:'#C33E31',49:'#A45607',51:'#A45607'})[id]||'#000000';
    assert.equal(n.style.colors.get(a.model.NoteSubElement.StandardNotationNoteHead).rgba.toUpperCase(),expected);
  }
  const noisy=picture(), draft=D.draft('ink');
  for(let x=300;x<505;x++)noisy.data.set([20,20,20,255],(414*noisy.w+x)*4);
  D.append(draft,noisy,0,[20,245,470,695,920].map(x=>({x})));
  assert.equal(draft.bars.length,4);
  const f=picture(),r=D.region(f);
  assert(r && r.y>=340 && r.y<=400 && r.y+r.h>445);
  assert.equal(D.region({w:f.w,h:f.h,data:new Uint8ClampedArray(f.data.length)}),null);
  const src={width:f.w,height:f.h,duration:3,async grab(t,R,w,h){
    if(!R)return f;
    const data=new Uint8ClampedArray(w*h*4);
    for(let y=0;y<h;y++){const k=((R.y+y)*f.w+R.x)*4;data.set(f.data.subarray(k,k+w*4),y*w*4);}
    return {w,h,data};
  }};
  const result=await Cap7.run(src,{mode:'page'});
  assert.equal(result.systems.length,1);
  const m=D.draft('타격',18);
  D.append(m,result.systems[0],1.2);
  assert.equal(m.bars.length,4);
  assert.deepEqual(m.bars[0][0].sort(),[36,42]);
  assert.deepEqual(m.bars[0][4].sort(),[38,42]);
  m.bars[1][3]=[50,46];m.bars[1][5]=[48];m.bars[1][7]=[45,36];m.bars[2][8]=[];m.bars[3][12]=[49,36];
  const bytes=D.toGP(m,a),s=a.importer.ScoreLoader.loadScoreFromBytes(bytes,new a.Settings());
  assert.equal(s.tracks[0].playbackInfo.primaryChannel,9);
  assert(s.tracks[0].isPercussion);
  assert(s.instructions.includes('SOOHO_DRUM_V1'));
  const bars=s.tracks[0].staves[0].bars;
  const beams=i=>bars[i].voices[0].beats.map(b=>b.beamingMode);
  assert.deepEqual(beams(0),[2,2,2,1,2,2,2,1]);
  assert.notEqual(beams(1)[0],2); // a real sixteenth interrupts this group
  D.notation(s,a);
  const ink=v=>bars[0].voices[v].beats[0].notes[0].style.colors.get(a.model.NoteSubElement.StandardNotationNoteHead);
  assert(ink(0).rgba.toUpperCase()==='#000000' && ink(1).b>ink(1).r && ink(1).a===255);
  // GP stores articulation indices. Toms must also keep their own color in mixed hits.
  const colors=new Map([[50,'#07552E'],[48,'#9ACA24'],[45,'#14BE64'],[46,'#000000'],[36,'#255BBD']]);
  for(const v of bars[1].voices)for(const beat of v.beats)for(const n of beat.notes){
    const id=s.tracks[0].percussionArticulations[n.percussionArticulation].outputMidiNumber;
    if(!colors.has(id))continue;
    assert.equal(n.style.colors.get(a.model.NoteSubElement.StandardNotationNoteHead).rgba.toUpperCase(),colors.get(id));
    colors.delete(id);
  }
  assert.equal(colors.size,0);
  { // 위쪽 성부의 빔은 음 색과 상관없이 모두 갈색, 아래 성부는 파랑 그대로. 기둥은 음 색을 따른다.
    const E=a.model.BeatSubElement,col=(b,k)=>b.style.colors.get(E[k]).rgba.toUpperCase();let up=0,stems=new Set();
    for(const bar of bars.slice(0,2))for(const v of bar.voices)for(const b of v.beats){
      if(v.index%2===1){assert.equal(col(b,'StandardNotationBeams'),'#255BBD');continue;}
      if(bar.voices.length<2)continue;
      assert.equal(col(b,'StandardNotationBeams'),'#A45607');up++;stems.add(col(b,'StandardNotationStem'));
    }
    assert(up>4&&stems.size>1,'위 성부 빔 '+up+' 기둥 색 '+[...stems]);
  }
  const notes=[],back=m.bars.map(b=>b.map(()=>[]));
  for(const [i,b] of s.tracks[0].staves[0].bars.entries())for(const v of b.voices)for(const bt of v.beats)for(const n of bt.notes){
    assert.equal(b.clef,a.model.Clef.Neutral);
    const midi=s.tracks[0].percussionArticulations[n.percussionArticulation].outputMidiNumber;
    notes.push({p:midi,t:bt.absolutePlaybackStart/1920});
    back[i][bt.playbackStart/240].push(midi);
  }
  assert.equal(s.tracks[0].staves[0].bars[0].voices.length,2);
  const sorted=bars=>bars.map(b=>b.map(group=>[...group].sort()));
  assert.deepEqual(sorted(back),sorted(m.bars));
  const midiFile=new a.midi.MidiFile();
  new a.midi.MidiFileGenerator(s,new a.Settings(),new a.midi.AlphaSynthMidiFileHandler(midiFile)).generate();
  const sounds=midiFile.events.filter(e=>e instanceof a.midi.NoteOnEvent);
  assert(sounds.every(e=>e.channel===9));
  assert.deepEqual(sounds.map(e=>e.tick+'-'+e.noteKey).sort(),notes.map(n=>n.t*1920+'-'+n.p).sort());
  const T={bpm:120,barSec:[0,2,4,6],endSec:8,notes,instructions:s.instructions},sr=12000;
  assert.equal(await D.sync(new Float32Array(sr*10),sr,T),null);
  {
    // A pickup starting before audio zero has no missing attacks. Leading and trailing rests are intentional.
    const pickup={...T,instructions:'',barSec:[0,2,4,6,8,10],endSec:12,
      notes:notes.map(n=>({...n,t:n.t+2}))};
    const samples=new Float32Array(sr*12);
    for(const n of pickup.notes){
      const start=Math.round((n.t-1.73)*sr);
      for(let j=0;j<500;j++)samples[start+j]+=.6*Math.sin((n.p===36?.04:1.1)*j)*Math.exp(-j/130);
    }
    let round=0;
    const report=await D.verifySync(samples,sr,pickup,{alive:()=>round<5,progress:n=>round=n});
    assert(report?.ok&&report.active===4&&Math.abs(report.pts[0]+1.73)<.035);
    const late=report.pts.map(t=>t+.12);
    assert(!D.auditTiming(samples,sr,pickup,late,late).ok);
    const before=JSON.stringify(pickup);
    let trying=true;
    assert.equal(await D.verifySync(new Float32Array(sr*12),sr,pickup,{
      alive:()=>trying,progress:n=>{if(n===3)trying=false;}
    }),null);
    assert.equal(JSON.stringify(pickup),before);
  }
  for(const [off,rate] of [[1.2,1],[.43,1.12],[2.15,.89]]){
    const samples=new Float32Array(sr*18);
    for(const n of notes){
      const start=Math.round((off+n.t*rate)*sr);
      for(let j=0;j<500;j++)samples[start+j]+=.6*Math.sin((n.p===36?.04:1.1)*j)*Math.exp(-j/130);
    }
    const sync=await D.sync(samples,sr,T,'drums');
    assert(sync&&sync.method==='drum');
    assert(sync.pts.every((t,i)=>Math.abs(t-(off+i*rate*2))<.04),JSON.stringify(sync));
  }
  console.log('OK · drum capture, GP round trip, 16th hits, rests, video anchors, silence, three tempos/offsets');
}
const viewer=require('node:fs').readFileSync(path.join(__dirname,'..','viewer.html'),'utf8');
function testSounds(){
  const settings=new a.Settings(),M=a.midi;
  const ids=[36,38,42,46,49,51,50,48,45],kit=Buffer.from(viewer.match(/soundfont:"([^"]+)"/)[1],'base64'),O=new a.synth.AudioExportOptions();
  O.soundFonts=[new Uint8Array(kit)];O.sampleRate=44100;O.metronomeVolume=0;O.useSyncPoints=false;
  const seen=new Set();
  for(const id of ids){
   const m=SoohoDrums.draft('preview');m.bars.push(Array.from({length:16},(_,j)=>j?[]:[id]));
   const s=a.importer.ScoreLoader.loadScoreFromBytes(SoohoDrums.toGP(m,a),settings);
   const midi=new M.MidiFile(),g=new M.MidiFileGenerator(s,settings,new M.AlphaSynthMidiFileHandler(midi));g.generate();
   const e=a.synth.AlphaSynth.prototype.exportAudio.call({},O,midi,[],new Map());
   const chunk=e.render(400);
   const peak=chunk.samples.reduce((a,b)=>Math.max(a,Math.abs(b)),0);
   if(!(peak>0.0001))throw Error(id);
   seen.add(require('crypto').createHash('sha256').update(chunk.samples).digest('hex'));
  }
  assert.equal(seen.size,ids.length);
}
async function testUpload(){
  const src=viewer.slice(viewer.indexOf('  function instrumentLabel('),viewer.indexOf('  function partTrackOf('));
  const track=(name,program,isPercussion=false)=>({name,playbackInfo:{program},isPercussion,staves:[{isPercussion,bars:[{voices:[{beats:[{notes:[{}]}]}]}]}]});
  const active=track('베이스',33),drums=track('Track 1',0,true),unknown=track('Track 3',103);
  const replies=[],state={S:{score:{tracks:[active]}},busy(){},viewAsk(){assert(replies.length);return replies.shift();}};
  require('node:vm').runInNewContext(src,state);
  const choose=(...tracks)=>state.gpUploadChoice({tracks},'score.gp');
  assert.equal((await choose(drums)).part,'드럼');
  assert.equal((await choose(track('Electric Guitar 2',27))).part,'일렉기타 2');
  assert.equal((await choose(track('Track 4',25))).part,'통기타');
  assert.equal((await choose(track('Vocal',52))).part,'보컬');
  assert.equal(state.instrumentLabel('곡_멜로디싱크(베이스).pdf'),'베이스');
  replies.push(null,'건반','t1','일렉기타 2','드럼');
  assert.equal(await choose(unknown),null);
  assert.equal((await choose(unknown)).part,'건반');
  assert.equal((await choose(active,drums)).sourceIndex,1);
  state.S.score.tracks.push(track('일렉기타 1',27));
  assert.equal((await choose(track('Track 5',27))).part,'일렉기타 2');
  await assert.rejects(choose(track('드럼',27)),/타악기/);
  assert.equal(replies.length,0);
  testSounds();
  console.log('OK · upload detection, track picker, cancellation, false drum TAB, nine distinct drum sounds');
}
test().then(testUpload).catch(e=>{console.error(e);process.exitCode=1;});
