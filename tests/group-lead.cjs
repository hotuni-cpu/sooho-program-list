// 악기마다 따로 저장된 곡: 먼저 시작하는 악기가 있으면 어느 파일에서 열어도 열린 악보와 음원이 같이 뒤로 가고, 원래 마디는 하나도 없어지지 않는다.
const assert=require('node:assert/strict'),{chromium,viewerPage}=require('./viewer-browser');
(async()=>{const b=await chromium.launch();try{
  for(const [lead,same] of [[1,false],[2,false],[1,true]]){
    const p=await viewerPage(b),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(40000);await p.waitForTimeout(600);
    await p.evaluate(([lead,same])=>{
      const {S,AT}=viewerTest,N=12,L=x=>AT.importer.ScoreLoader.loadAlphaTex('\\title "곡" \\tempo 120 . '+x,S.api.settings);
      const pts=(n,at)=>Array.from({length:n+1},(_,i)=>+(at+i*2).toFixed(3)),sync=(n,at)=>({pts:pts(n,at),off:at,bpm:120,scoreBpm:120,nudge:0,shifts:[],refined:1,meas:1,meas2:1,keep:true,method:'dtw'});
      const gp=(name,rows,at,part)=>{const sc=L('\\track "'+name+'" \\staff {tabs} \\tuning '+(name==='베이스'?'G2 D2 A1 E1':'E4 B3 G3 D3 A2 E2')+' '+rows.map(v=>v===null?'r.1':v+'.2.4 5.2 5.2 5.2').join(' | '));
        const bytes=viewerTest.partGrid(new AT.exporter.Gp7Exporter().export(sc,S.api.settings),rows.length);return {bytes,id:'0'.repeat(23)+name.length,d:{title:'곡',gpName:'곡('+part+').gp',part,at:1,audioHash:'h',hasAudio:true,sync:sync(rows.length,at)}};};
      const body=Array.from({length:N},(_,i)=>i+1),at=.5+lead*2;
      window.F={베이스:gp('베이스',same?[...body,...Array(lead).fill(null)]:body,at,'베이스'),'일렉기타 1':gp('일렉기타 1',[...Array.from({length:lead},(_,i)=>15+i),...body],.5,'일렉기타 1')};
      const n=8000*(2*N+8);window.WAV=new Uint8Array(44+n*2);const d=new DataView(WAV.buffer),t=(o,s)=>[...s].forEach((c,i)=>WAV[o+i]=c.charCodeAt(0));t(0,'RIFF');d.setUint32(4,36+n*2,true);t(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,8000,true);d.setUint32(28,16000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);t(36,'data');d.setUint32(40,n*2,true);
      const f0=window.fetch;window.fetch=async(u,o)=>{const m=/\/s\/(\d+)\.gp/.exec(String(u));return m?new Response(Object.values(F).find(x=>x.id===m[1]).bytes):f0(u,o);};
      window.openIt=async(k,o)=>{__gpvShared.partGroup=async()=>({anchor:{_m:F[k].d},group:{tracks:[]},others:[{id:F[o].id,at:1,_m:F[o].d,title:'곡'}],missing:0});
        const old=S.score;viewerTest.openFiles([new File([F[k].bytes],F[k].d.gpName)]);for(let i=0;i<300&&(S.score===old||!S.layoutReady);i++)await new Promise(r=>setTimeout(r,50));await new Promise(r=>setTimeout(r,700));
        localStorage.setItem('gpv.myInst','모든 파트');Object.assign(viewerTest.AUX,{sync:structuredClone(F[k].d.sync),name:'a.wav',type:'audio/wav',bytes:WAV,stemKey:''});S.partSheet=null;await S.readParts(true);};
      window.look=()=>{const s=S.partSheet?.score;return s&&{t:Object.fromEntries(s.tracks.map(t=>[t.name,t.staves[0].bars.map(b=>b.voices[0].beats[0].notes[0]?.fret??null)])),pts:viewerTest.AUX.sync.pts,n:S.score.masterBars.length};};
    },[lead,same]);
    for(const [k,o] of [['베이스','일렉기타 1'],['일렉기타 1','베이스']]){
      await p.evaluate(([k,o])=>openIt(k,o),[k,o]);
      await p.waitForFunction(lead=>{const r=look(),g=r?.t['일렉기타 1'],b=r?.t['베이스'];return g&&b&&g[0]===15&&b.indexOf(1)===lead;},lead).catch(async e=>{console.log(k,JSON.stringify(await p.evaluate(()=>look())));throw e;});await p.waitForTimeout(500);
      const r=await p.evaluate(()=>look());console.log(lead,same?'같은 마디 수':'',k,'열기',JSON.stringify(r.t),r.pts.slice(0,4));
      assert.deepEqual(r.t['베이스'].filter(x=>x!==null),Array.from({length:12},(_,i)=>i+1));assert.equal(r.t['일렉기타 1'].filter(x=>x!==null).length,12+lead);
      assert.deepEqual(r.pts.slice(0,3),[.5,2.5,4.5]);
    }
    assert.deepEqual(errors,[]);await p.close();
  }
  console.log('PASS 따로 저장된 악기끼리 앞자리 맞춤');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
