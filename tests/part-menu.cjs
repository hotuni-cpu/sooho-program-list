/* 한 파일만 연 채로도 「내 악기」 창에서 같은 곡의 다른 파일 악기에 색이 들어오고, 누르면 그 악보가 열린다 (2026-12-25 18:09 수호 「일렉 드럼 어디갔지?」). 준비(가짜 공유 서버)는 part-reuse 와 같다 */
const fs=require('fs'),path=require('path'),Module=require('module');
const file=path.join(__dirname,'part-reuse.cjs');let s=fs.readFileSync(file,'utf8');const cut=s.indexOf(' const open=async()=>');if(cut<0)throw Error('part-reuse 모양이 바뀜');
s=s.slice(0,cut)+`
 part('6'.repeat(24),'드럼',5,1000);
 const has=()=>p.evaluate(()=>[...document.querySelectorAll('[data-i]')].filter(x=>x.dataset.has&&x.closest('.mi-pick')).map(x=>x.dataset.i).sort());
 const menu=()=>p.evaluate(()=>document.querySelector('#btnMyInst').click());
 const pick=n=>p.evaluate(n=>document.querySelector('.mi-pick [data-i="'+n+'"]').click(),n);
 const at=async n=>{await p.waitForFunction(n=>T.S.fileName===n&&T.S.layoutReady&&!T.AUX.busy&&!document.querySelector('#paper.no-part'),n,{timeout:40000});await p.waitForTimeout(400);};
 await p.evaluate(()=>localStorage.setItem('gpv.myInst','베이스'));await p.evaluate(x=>{__gpvShared.open(x);},X.row);await at(X.d.gpName);
 await p.evaluate(()=>localStorage.removeItem('gpv.songParts.v1'));await p.waitForTimeout(1500);gets.length=0;
 await menu();const tops=await p.evaluate(()=>[...document.querySelectorAll('.mi-pick')].map(x=>x.getBoundingClientRect().top));
 await p.waitForFunction(()=>document.querySelectorAll('.mi-pick [data-has]').length===4,null,{timeout:15000}).catch(()=>{});
 console.log('색',JSON.stringify(await has()),gets.join(' '));
 assert.deepEqual(await has(),['드럼','일렉기타 1','일렉기타 2','통기타'].sort());
 assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('.mi-pick')].map(x=>x.getBoundingClientRect().top)),tops,'단추 자리는 그대로');
 assert.deepEqual(gets.filter(x=>/^[3456]\\.gp$/.test(x)),[],'창만 열 때는 악보를 받지 않는다');
 await pick('드럼');await at('첫곡(드럼).gp');console.log('드럼 열림');
 await menu();await p.waitForTimeout(1500);assert.deepEqual(await has(),['베이스','일렉기타 1','일렉기타 2','통기타'].sort());
 await pick('일렉기타 1');await at('첫곡(일렉기타 1).gp');await menu();await p.waitForTimeout(1500);await pick('베이스');await at(X.d.gpName);
 // 없는 악기는 전처럼 빈 화면, 다른 파일로 바뀌지 않는다
 await menu();await p.waitForTimeout(1500);await pick('건반');await p.waitForTimeout(1500);assert.equal(await p.evaluate(()=>T.S.fileName),X.d.gpName);assert(await p.evaluate(()=>!!document.querySelector('#paper.no-part')));
 await menu();await pick('베이스');await at(X.d.gpName);
 // 목록을 다 읽기 전에 눌러도 열린다
 await p.reload({waitUntil:'domcontentloaded'});await ready();await p.waitForTimeout(1200);await p.evaluate(x=>{__gpvShared.open(x);},X.row);await at(X.d.gpName);await p.evaluate(()=>{T.S.songSheet=null;});
 await p.evaluate(()=>{document.querySelector('#btnMyInst').click();document.querySelector('.mi-pick [data-i="통기타"]').click();});await at('첫곡(통기타).gp');
 assert.deepEqual(errs,[]);console.log('통과');await b.close();
})().catch(e=>{console.error(e);process.exit(1);});`;
const m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(__dirname);m._compile(s,file);
