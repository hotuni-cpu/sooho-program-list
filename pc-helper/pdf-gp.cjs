// Only structured notation from the PDF agent is accepted. No code, file paths or text scores.
'use strict';
const fs=require('node:fs'),path=require('node:path');
const A=require(fs.existsSync(path.join(__dirname,'alphatab-sooho.js'))?'./alphatab-sooho.js':'../alphatab-sooho.js');
const m=A.model,settings=new A.Settings();
const {title,part,bpm,tuning,bars,artist}=JSON.parse(fs.readFileSync(0,'utf8'));
function check(ok){if(!ok)throw Error('Invalid GP data');}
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
let sounding=0;
for(const [num,den,...beats] of bars){
  check(integer(num,64,1)&&[1,2,4,8,16,32].includes(den)&&beats.length&&beats.length<=256);
  const mb=new m.MasterBar();mb.timeSignatureNumerator=num;mb.timeSignatureDenominator=den;
  if(!sc.masterBars.length)mb.tempoAutomations.push(m.Automation.buildTempoAutomation(false,0,bpm,2));
  sc.addMasterBar(mb);
  const bar=new m.Bar(),v=new m.Voice();st.addBar(bar);bar.addVoice(v);
  if(part==='베이스')bar.clef=m.Clef.F4;
  if(drum)bar.clef=m.Clef.Neutral;
  for(const [duration,dots,...notes] of beats){
    check([1,2,4,8,16,32,64,128].includes(duration)&&integer(dots,2)&&notes.length<=24);
    const bt=new m.Beat();bt.duration=duration;bt.dots=dots;bt.isEmpty=false;v.addBeat(bt);
    for(const val of notes){
      const n=new m.Note();
      if(strings){
        const [line,fret,tie]=val;
        check(integer(line,tuning.length,1)&&integer(fret,36,-1));
        n.string=tuning.length+1-line;n.fret=Math.max(0,fret);n.isDead=fret===-1;n.isTieDestination=tie===1;
      }else{
        check(integer(val,127));
        if(drum)n.percussionArticulation=val;
        else{n.octave=Math.floor(val/12);n.tone=val%12;}
      }
      bt.addNote(n);sounding++;
    }
  }
}
check(sounding);
sc.finish(settings);
const bytes=new A.exporter.Gp7Exporter().export(sc,settings);
const saved=A.importer.ScoreLoader.loadScoreFromBytes(bytes,settings);
check(saved.masterBars.length===bars.length&&saved.tracks.length===1&&saved.title===title);
check(saved.tracks[0].staves[0].bars.some(b=>b.voices.some(v=>v.beats.some(bt=>bt.notes.length))));
process.stdout.write(Buffer.from(bytes));
