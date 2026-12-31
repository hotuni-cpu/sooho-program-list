const {chromium,viewerPage}=require('./viewer-browser');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  const page=await viewerPage(browser);
  console.log(await page.evaluate(async()=>{
    const {sixReadyOnDisk,sixRecord,sharedSound,shHash,S,BOX,mockUpload}=viewerTest;
    const E=window.StemEngine,check=(ok,msg)=>{if(!ok)throw Error(msg)};
    const data=new Uint8Array(44+16000),v=new DataView(data.buffer);
    for(const [k,x] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])data.set(new TextEncoder().encode(x),k);
    for(const [k,x] of [[4,data.length-8],[16,16],[24,8000],[28,16000],[40,data.length-44]])v.setUint32(k,x,true);
    for(const [k,x] of [[20,1],[22,1],[32,2],[34,16]])v.setUint16(k,x,true);
    for(let i=44;i<data.length;i+=2)v.setInt16(i,4000*Math.sin(i*.1),true);
    const h=await shHash(data),id='a'.repeat(24),key='six-'+h;
    const d={name:'Song.wav',title:'Song',audioId:id,audioHash:h,hasAudio:true,at:1,stems:E.SOURCES,sync:{pts:[0,.5,1],off:0,bpm:120,ok:1}};
    let calls=0,reads=0;
    mockUpload(null,async path=>{if(path===id+'.audio'){reads++;return data.slice()}throw Error('missing')},()=>{throw Error('upload')});
    E.separate=async audio=>{
      calls++;check(audio.left.some(v=>v>.01),'original source');
      return {backend:'test',stems:Object.fromEntries(E.SOURCES.map(n=>[n,[audio.left,audio.right]]))};
    };
    const one=await sixRecord(id,d),meta=await E.find({key});
    check(calls===1&&reads===1&&await sixReadyOnDisk(meta),'first repair');
    const blob=E.stemBlob;
    E.stemBlob=(k,n)=>n==='bass'?null:blob(k,n);
    check(!await sixReadyOnDisk(meta),'missing PCM');
    E.stemBlob=blob;
    await E.remove(key);
    const partial=Object.fromEntries(E.SOURCES.slice(1).map(n=>[n,[new Float32Array(E.SR),new Float32Array(E.SR)]]));
    await E.save({key,name:d.name,dur:1},partial);
    await Promise.all([sixRecord(id,d),sixRecord(id,d)]);
    check(calls===2&&reads===2&&await sixReadyOnDisk(await E.find({key})),'one repair for simultaneous opens');
    await sixRecord(id,d);check(calls===2,'cache');
    const anchor={id:'test',title:'Song(드럼)',gp:true};
    S.shItem={id:anchor.id,fileName:'Song(드럼).gp'};
    BOX.get=async()=>({meta:anchor});
    window.__gpvShared.partGroup=async()=>({group:{audio:{...d,id},tracks:[anchor,d]}});
    const rec=await sharedSound('aud:song|3|1',S.shItem.fileName,null,()=>true);
    check(rec?.stemKey===key&&rec.sync.pts[1]===.5,'other part');
    check(JSON.stringify(d.sync.pts)==='[0,0.5,1]','preserve clock');
    const local=await E.save({key:'local-test',name:d.name,dur:1,size:data.length},partial);
    Object.assign(viewerTest.AUX,{name:d.name,bytes:data,stemKey:local.key,sync:d.sync});
    await viewerTest.stemLook(false);
    check(calls===3&&reads===2&&await sixReadyOnDisk(viewerTest.AUX.stem),'local repair');
    return 'shared and local six recovery OK';
  }));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
