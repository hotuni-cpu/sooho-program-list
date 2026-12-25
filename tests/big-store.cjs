// 작은 저장 칸(localStorage 5MB)이 꽉 차도 싱크 완료·직전 싱크가 남는지 (2026-12-25 15:00 수호: 「완료 기록을 저장하지 못했어요」)
const {chromium,viewerPage}=require('./viewer-browser'),assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch();try{
 const p=await viewerPage(b,false,async p=>{await p.addInitScript(()=>{if(!localStorage.getItem('t.once')){localStorage.setItem('t.once','1');localStorage.setItem('gpv.syncDone.v2.old','[1]');localStorage.setItem('gpv.syncPrev.old','[2]');}});});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.waitForTimeout(1200);
 const one=await p.evaluate(async()=>{const raw=k=>Object.prototype.hasOwnProperty.call(localStorage,k);
  const moved=!raw('gpv.syncDone.v2.old')&&!raw('gpv.syncPrev.old')&&localStorage.getItem('gpv.syncDone.v2.old')==='[1]'&&localStorage.getItem('gpv.syncPrev.old')==='[2]';
  localStorage.setItem('gpv.vsync.a','v'.repeat(400000));localStorage.setItem('keep.mine','고친 악보');
  let n=0;for(const size of [200000,1000,10])for(;;){try{const k='fill.'+n;Storage.prototype.setItem.call(localStorage,k,'x'.repeat(size));n++;if(localStorage.getItem('gpv.vsync.a')==null){break;}}catch(e){break;}}
  let full=false;for(let i=0;i<4000;i++)try{localStorage.setItem('more.'+i,'x'.repeat(5000));}catch(e){full=e.name;break;}
  const big='y'.repeat(300000);let ok=true;try{localStorage.setItem('gpv.syncDone.v2.new',big);localStorage.setItem('gpv.syncPrev.gone','1');localStorage.removeItem('gpv.syncPrev.gone');}catch(e){ok=e.name;}
  await new Promise(r=>setTimeout(r,500));
  return {moved,full,ok,mine:localStorage.getItem('keep.mine'),cacheGone:localStorage.getItem('gpv.vsync.a')==null,gone:localStorage.getItem('gpv.syncPrev.gone')};});
 console.log(one);assert.deepEqual(one,{moved:true,full:'QuotaExceededError',ok:true,mine:'고친 악보',cacheGone:true,gone:null});
 await p.reload();await p.waitForFunction(()=>window.viewerTest?.S.layoutReady);await p.waitForTimeout(800);
 assert.deepEqual(await p.evaluate(()=>[localStorage.getItem('gpv.syncDone.v2.new')?.length,localStorage.getItem('gpv.syncDone.v2.old'),localStorage.getItem('gpv.syncPrev.old'),localStorage.getItem('gpv.syncPrev.gone')]),[300000,'[1]','[2]',null]);
 assert.deepEqual(errs,[]);console.log('PASS 저장 칸이 꽉 차도 싱크 기록이 남음');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1});
