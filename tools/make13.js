/* 13번 화면(capture13.html)은 7번(capture7.html)에서 만든다: node tools/make13.js
 * 7번을 고치면 이것을 다시 돌려 13번에도 같은 것이 들어간다(두 벌을 따로 고치지 않는다). 13번에만 있는 일은 capture13.js · pair-reader.js 에 있다. */
const fs=require('fs'),path=require('path'),root=path.resolve(__dirname,'..'),out=path.join(root,'capture13.html');
let s=fs.readFileSync(path.join(root,'capture7.html'),'utf8').replace(/\r\n/g,'\n');
const keep=fs.existsSync(out)&&/<meta name="sooho-upgrade" content="([^"]*)">/.exec(fs.readFileSync(out,'utf8'));
function put(a,b,n=1){const k=s.split(a).length-1;if(k!==n)throw Error('7번이 바뀌어 13번을 만들 수 없습니다('+k+'곳): '+a.slice(0,80));s=s.split(a).join(b);}
if(keep)s=s.replace(/(<meta name="sooho-upgrade" content=")[^"]*/,'$1'+keep[1]);
put('<title>유튜브 악보 캡처 7</title>','<title>유튜브 악보 캡처 13 · 기타 1·2 한 번에</title>');
put('<h1>🎼 유튜브 악보 캡처 7</h1>','<h1>🎼 유튜브 악보 캡처 13 · 기타 1·2 한 번에</h1>');
put('영상에 표시된 악보를 읽어 PDF와 기타프로 파일로 만듭니다.','영상 하나로 기타 1과 기타 2를 한 번에 읽어 PDF 2개와 GP 2개를 따로 만듭니다.');
put('<label><input type="radio" name="guitar" value="1" checked> 기타 1</label>','<label><input type="radio" name="guitar" value="3" checked> 기타 1·2 한 번에</label>\n        <label><input type="radio" name="guitar" value="1"> 기타 1</label>');
put('11번 앱으로 받아서 7번에 열기','11번 앱으로 받아서 13번에 열기');
// 7번의 작업·설정과 섞이지 않게 13번 저장 칸을 따로 쓴다
put("indexedDB.open('capture7', 1)","indexedDB.open('capture13', 1)");
put("SoohoResume.save('capture7'","SoohoResume.save('capture13'");
put("SoohoResume.load('capture7')","SoohoResume.load('capture13')");
put("SoohoResume.settings('capture7', ['cap7.'])","SoohoResume.settings('capture13', ['cap13.'])");
s=s.replace(/localStorage\.(get|set)Item\('cap7\./g,"localStorage.$1Item('cap13.").replace(/'cap7\/taLearn'/g,"'cap7/taLearn'");
put("if(!cover&&!incoming11)initialRestore.then(()=>window.UploadProof.offerReview('capture7'","if(false)initialRestore.then(()=>window.UploadProof.offerReview('capture7'");
// 캡처는 한 번: 두 기타를 함께 고르면 원본 전체를 모으고 capture13.js 가 나눈다
s=s.replace(/guitar:( ?)\+radio\('guitar'\)/g,"guitar:$1+radio('guitar')%3");
put("  $('guitarHint').textContent = msg;\n","  if(part===3)msg='영상 하나로 기타 1과 기타 2를 함께 읽습니다. 차례로 나오는 영상과 위아래로 같이 나오는 영상을 저절로 구분합니다.'+(S.systems.length&&S.requestedPart!==3?' [악보 캡처하기]를 다시 눌러 주세요.':'');\n  $('guitarHint').textContent = msg;\n");
put("const auto=standaloneAstra && $('autoAstra').checked;","const auto=standaloneAstra && $('autoAstra').checked && radio('guitar')!=='3';");
put("if(!standaloneAstra || (!manual&&!$('autoAstra').checked))return;","if(!standaloneAstra || (!manual&&(!$('autoAstra').checked||radio('guitar')==='3')))return;");
put("  $('sysMoreBox').hidden = S.systems.length <= 2;","  hook13.rendered?.();\n  $('sysMoreBox').hidden = S.systems.length <= 2;");
put("function acceptSystems(r, duration, fromUrl, sameSong){\n","function acceptSystems(r, duration, fromUrl, sameSong){\n  hook13.captured?.();\n");
put("async function finishCapture(keepVideo){\n","async function finishCapture(keepVideo){\n  if(!cover&&radio('guitar')==='3'){await hook13.make?.();return;}\n");
put("    if(!cover && source===activeVideo && source?.astraPair","    if(!cover && source===activeVideo && prior!==S.systems && S.systems.length && radio('guitar')==='3')await hook13.make?.();\n    if(!cover && source===activeVideo && source?.astraPair");
put("var title = o.showTitle ? $('title').value.trim() : ''","var title = o.showTitle ? o.title||$('title').value.trim() : ''");
put("var S = { vw:0,","const hook13={};\nvar S = { vw:0,");
put("window.__cap7 = S;\n","window.__cap7 = S;\nif(!cover)window.Cap13?.attach({S,$,mk,setSt,setGo,radio,setRadio,layout,fullPage,makePdf,saveFile,pdfName,drawNew,canvasToFrame,renderSysList,kvGet,kvPut,guitarHint,hook:hook13,restored:initialRestore});\n");
s=s.replace(/(<script src="aihelp\.js[^\n]*\n)/,'$1<script src="pair-reader.js?v=0"></script>\n<script src="capture13.js?v=0"></script>\n').replace(/soohoDownloadRecord\?\.\(7,/g,'soohoDownloadRecord?.(13,');
s=s.replace('<!doctype html>\n','<!doctype html>\n<!-- tools/make13.js 가 capture7.html 에서 만든 파일. 직접 고치지 않는다 -->\n');
const crypto=require('crypto');
s=s.replace(/\b(capture13|pair-reader)\.js\?v=[\w.-]+/g,(_,n)=>n+'.js?v='+crypto.createHash('sha256').update(fs.readFileSync(path.join(root,n+'.js'),'utf8').replace(/\r\n/g,'\n')).digest('hex').slice(0,12));
fs.writeFileSync(out,s);console.log('capture13.html 만듦');
