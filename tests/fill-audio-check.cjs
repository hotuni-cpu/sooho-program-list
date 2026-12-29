// Synthetic pulse only. A fill must move the recording and the first bass note together.
const assert=require('node:assert/strict');
const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  for(const speed of [1,1.02]){
   const page=await viewerPage(b,false,p=>p.addInitScript(v=>localStorage.setItem('gpv.speedCal',String(v)),speed));
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   const report=await page.evaluate(async speed=>{
    const {AT,S,AUX,fillPreview,fillReset}=viewerTest;
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const check=(ok,m)=>{if(!ok)throw Error(m)};
    const results=[];
    for(const [tempo,offset] of [[92,0],[120,.37]]){
     const d=240/tempo, sr=24000;
     const sc=AT.importer.ScoreLoader.loadAlphaTex('\\tempo '+tempo+' . '+['Bass','Drums'].map((n,i)=>'\\track "'+n+'" \\staff {tabs} \\tuning G2 D2 A1 E1 \\instrument '+(i?25:33)+' :4 1.3 r r r | :4 r r r r | :4 r r r r').join(' '),S.api.settings);
     sc.tracks[1].staves[0].isPercussion=true;
     const pts=[0,1,2,3].map(i=>offset+d*i);
     const sync={pts,off:offset,bpm:tempo,scoreBpm:tempo};
     sc.applyFlatSyncPoints(pts.map((t,i)=>({barIndex:Math.min(i,2),barOccurence:0,barPosition:i===3?1:0,millisecondOffset:Math.round(t*1000)})));
     const original=JSON.stringify(sc.exportFlatSyncPoints());
     const n=Math.ceil(sr*pts[3]),wav=new Uint8Array(44+n*2),dv=new DataView(wav.buffer);
     for(const [i,x] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])wav.set(new TextEncoder().encode(x),i);
     for(const [i,v] of [[4,wav.length-8],[16,16],[24,sr],[28,sr*2],[40,n*2]])dv.setUint32(i,v,true);
     for(const [i,v] of [[20,1],[22,1],[32,2],[34,16]])dv.setUint16(i,v,true);
     new Int16Array(wav.buffer,44).fill(18000,Math.round(offset*sr),Math.round((offset+.1)*sr));
     sc.backingTrack=new AT.model.BackingTrack();sc.backingTrack.rawAudioFile=wav;
     Object.assign(S,{score:sc,isSample:false,partSheet:null,sound:'mix',origAudio:wav,hasAudio:true});
     Object.assign(AUX,{sync,bytes:wav,mixBytes:null});
     const wait=async()=>{for(let i=0;i<300&&window.__gpvPrep.jobs().includes('warp');i++)await sleep(30);check(!window.__gpvPrep.jobs().includes('warp'),'audio conversion stuck')};
     fillPreview(true,1);fillReset();
     for(let pass=0;pass<2;pass++){
      fillPreview(true,1);
      await wait();
      const v=S.score;
      check(v!==sc&&v.backingTrack!==sc.backingTrack,'preview audio not isolated');
      const midi=new AT.midi.MidiFile(),h=new AT.midi.AlphaSynthMidiFileHandler(midi),g=new AT.midi.MidiFileGenerator(v,S.api.settings,h);
      g.generate();
      const notes=midi.events.filter(e=>e.track===0&&e.type===AT.midi.MidiEventType.NoteOn);
      check(notes.length===1&&notes[0].tick-h.tickShift===3840,'bass duplicated or misplaced '+JSON.stringify([notes.map(e=>e.tick),h.tickShift,g.syncPoints.map(p=>[p.synthTick,p.syncTime])]));
      check(v.tracks[1].staves[0].bars[0].voices[0].beats.filter(b=>b.notes.length).length===4,'drum count');
      const down=g.syncPoints.find(x=>x.synthTick===3840)?.syncTime;
      check(g.syncPoints[0].syncTime===0&&Math.abs(down-1000*d)<2,'bad sync '+down);
      const bytes=v.backingTrack.rawAudioFile, view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      const hz=view.getUint32(24,true), step=view.getUint16(32,true);
      let first=-1;
      for(let j=44;j<bytes.length;j+=step)if(Math.abs(view.getInt16(j,true))>1200){first=(j-44)/step/hz;break}
      check(first>0&&Math.abs(first*speed-d)<.04,'early audio '+JSON.stringify({tempo,offset,speed,first,d}));
      check(S.origAudio===bytes,'player uses another file');
      const {repairCountClock,stpMap,drumMixTiming}=viewerTest;
      check(stpMap(.1)[0]<0,'stems played in count');
      const stale={...AUX.sync,partClocks:{0:{name:v.tracks[0].name,pts:[-2*d,-d,0,d,2*d]}}};
      let note=-1;
      const probe={addNote:(_,tick)=>{note=tick}};
      drumMixTiming(probe,v,stale);probe.addNote(0,3840,960,40,100,0);
      check(note===3840,'early bass part clock '+note);
      fillReset();
      const prev={...sync,pts:pts.slice()};
      repairCountClock(v,prev);
      check(prev.pts.length===5&&Math.abs(prev.pts[0]+d-offset)<.002&&prev.pts[1]===offset,'missing count correction '+JSON.stringify(prev));
      const once=JSON.stringify(prev);
      repairCountClock(v,prev);
      check(once===JSON.stringify(prev),'double count');
      const full={...sync,pts:[...pts,offset+4*d]};
      const locked={...full,ok:true},manual={...full,nudge:.08};
      for(const untouched of [locked,manual]){
        const saved=JSON.stringify(untouched);repairCountClock(v,untouched);
        check(JSON.stringify(untouched)===saved,'manual or confirmed clock overwritten');
      }
      repairCountClock(v,full);
      check(Math.abs(full.pts[0]+d-offset)<.002&&Math.abs(full.pts[1]-offset)<.002,'full clock not shifted');
      const originalClock=JSON.stringify(sync);repairCountClock(sc,sync);
      check(JSON.stringify(sync)===originalClock,'normal song changed');

      check(S.score===sc&&AUX.sync===sync&&S.origAudio===wav&&sc.backingTrack.rawAudioFile===wav&&JSON.stringify(sc.exportFlatSyncPoints())===original,'restore');
      results.push({speed,tempo,offset,pass,down,firstMs:Math.round(first*speed*1000)});
     }
    }
    return results;
   },speed);
   console.log(report);assert.deepEqual(errors,[]);await page.close();
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
