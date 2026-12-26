// Only structured notation from the PDF agent is accepted. No code, file paths or text scores.
'use strict';
const fs=require('node:fs'),path=require('node:path');
const A=require(fs.existsSync(path.join(__dirname,'alphatab-sooho.js'))?'./alphatab-sooho.js':'../alphatab-sooho.js');
const m=A.model,settings=new A.Settings();
process.on('uncaughtException',e=>{fs.writeSync(2,'ERROR '+e.message);process.exit(1);});
const {title,part,bpm,tuning,bars,artist}=JSON.parse(fs.readFileSync(0,'utf8'));
let at=0;const wrong=[];
function check(ok){if(!ok)throw Error(at?'measure '+at+' has an invalid beat or note':'Invalid GP data');}
const integer=(n,max,min=0)=>Number.isInteger(n)&&n>=min&&n<=max;
const sc=new m.Score(),tr=new m.Track();
sc.title=title; sc.artist=artist||'';
sc.addTrack(tr);tr.name=part;tr.ensureStaveCount(1);
const st=tr.staves[0],drum=part==='드럼',strings=/기타|베이스/.test(part);
tr.playbackInfo.program=part==='베이스'?33:part==='통기타'?25:strings?27:/보컬/.test(part)?53:0;
if(strings){
  check(Array.isArray(tuning)&&integer(tuning.length,8,4)&&tuning.every(p=>integer(p,127)));
  st.stringTuning=new m.Tuning('',tuning,false);st.showTablature=true;
}else st.showTablature=false;
if(drum){st.isPercussion=true;tr.playbackInfo.primaryChannel=9;tr.playbackInfo.secondaryChannel=9;}
check(integer(bpm,400,1)&&Array.isArray(bars)&&integer(bars.length,2000,1));
let sounding=0,open=false,kit=null;
if(drum){   // GPIF 는 악기 번호가 아니라 트랙 악기 목록의 순번을 쓴다 (drum-score.js toGP 와 같은 방법)
  const empty=A.importer.ScoreLoader.loadAlphaTex('\\tempo 120 .\n\\track "Drum"\n\\staff {score} \\instrument percussion\nr.1',settings);
  const list=A.importer.ScoreLoader.loadScoreFromBytes(new A.exporter.Gp7Exporter().export(empty,settings),settings).tracks[0].percussionArticulations;
  tr.percussionArticulations=list;kit=new Map(list.map((v,i)=>[v.id,i]));
  const by=n=>list[kit.get(n)];by(51).staffLine=-2;
  for(const k of ['noteHeadDefault','noteHeadHalf','noteHeadWhole'])by(92)[k]=by(42)[k];
  sc.stylesheet.hideDynamics=true;
}
for(const [num,den,...beats] of bars){
  at++;let ticks=0,half=false,crash=drum&&beats[0].slice(2).flat().includes(49);
  check(integer(num,64,1)&&[1,2,4,8,16,32].includes(den)&&beats.length&&beats.length<=256);
  const mb=new m.MasterBar();mb.timeSignatureNumerator=num;mb.timeSignatureDenominator=den;
  if(!sc.masterBars.length)mb.tempoAutomations.push(m.Automation.buildTempoAutomation(false,0,bpm,2));
  sc.addMasterBar(mb);
  const bar=new m.Bar(),v=new m.Voice();st.addBar(bar);bar.addVoice(v);
  if(part==='베이스')bar.clef=m.Clef.F4;
  if(drum)bar.clef=m.Clef.Neutral;
  for(const [duration,dots,...notes] of beats){
    const more=notes.length&&notes.at(-1)&&typeof notes.at(-1)==='object'&&!Array.isArray(notes.at(-1))?notes.pop():{};
    check([1,2,4,8,16,32,64,128].includes(duration)&&integer(dots,2)&&notes.length<=24);
    const bt=new m.Beat();bt.duration=duration;bt.dots=dots;bt.isEmpty=false;
    if(more.tuplet){check(Array.isArray(more.tuplet)&&integer(more.tuplet[0],64,2)&&integer(more.tuplet[1],64,1));[bt.tupletNumerator,bt.tupletDenominator]=more.tuplet;}
    if(more.grace)bt.graceType=m.GraceType.BeforeBeat;
    else ticks+=3840/duration*(2-2**-dots)*(more.tuplet?more.tuplet[1]/more.tuplet[0]:1);
    if(part==='보컬' && typeof more.lyric==='string' && more.lyric.trim())bt.lyrics=[more.lyric.slice(0,120)];
    if(integer(more.key,7,-7))bar.keySignature=more.key;
    else if(at>1 && beats[0][0]===duration && !v.beats.length)bar.keySignature=st.bars[at-2].keySignature;
    if(more.text)bt.text=String(more.text).slice(0,60);
    v.addBeat(bt);
    for(const val of notes){
      const n=new m.Note();
      if(strings){
        const [line,fret,tie,marks='']=val,has=k=>String(marks).split(/\s+/).includes(k);
        check(integer(line,tuning.length,1)&&integer(fret,36,-1));
        n.string=tuning.length+1-line;n.fret=Math.max(0,fret);n.isDead=fret===-1;n.isTieDestination=tie===1;
        n.isHammerPullOrigin=has('h');n.isPalmMute=has('pm');n.isLetRing=has('lr');n.isGhost=has('g');
        if(has('v'))n.vibrato=m.VibratoType.Slight;
        if(has('s'))n.slideOutType=m.SlideOutType.Shift;
        if(has('b')||has('hb')){n.bendType=m.BendType.Bend;n.addBendPoint(new m.BendPoint(0,0));n.addBendPoint(new m.BendPoint(60,has('b')?4:2));}
      }else{
        const [num,tie,marks]=Array.isArray(val)?val:[val];
        check(integer(num,127));
        if(drum){check(kit.has(num));n.percussionArticulation=kit.get(num);if(num===92&&!half&&(!open||crash))bt.text||='HALF OPEN →';if(num===92)half=true;}
        else{n.octave=Math.floor(num/12);n.tone=num%12;n.isTieDestination=tie===1;}
        n.isGhost=marks==='g';
      }
      bt.addNote(n);sounding++;
    }
  }
  open=half;
  if(!(beats.length===1&&beats[0].length===2)&&Math.abs(ticks-3840*num/den)>1)wrong.push('measure '+at+' is '+(+(ticks/3840*den).toFixed(3))+'/'+den+' instead of '+num+'/'+den);
}
at=0;
check(sounding);
sc.finish(settings);
const bytes=new A.exporter.Gp7Exporter().export(sc,settings);
const saved=A.importer.ScoreLoader.loadScoreFromBytes(bytes,settings);
check(saved.masterBars.length===bars.length&&saved.tracks.length===1&&saved.title===title);
check(saved.tracks[0].staves[0].bars.some(b=>b.voices.some(v=>v.beats.some(bt=>bt.notes.length))));
process.stdout.write(Buffer.from(bytes));
if(wrong.length)fs.writeSync(2,'LENGTH '+wrong.slice(0,40).join('; '));
