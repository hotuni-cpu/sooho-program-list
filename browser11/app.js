import {Input,BufferSource,Output,BufferTarget,Mp4OutputFormat,Conversion,MP4,WEBM,AudioBufferSink} from './mediabunny.js';
const $=id=>document.getElementById(id),maxBytes=150*1024*1024;
let kind='mp4',objectURL;
function show(title,status,bad=false){
 $('title').textContent=title;$('status').textContent=status;$('status').classList.toggle('bad',bad);
}
$('sample').onclick=()=>{$('url').value='https://mdn.github.io/learning-area/html/multimedia-and-embedding/video-and-audio-content/rabbit320.mp4';$('url').focus()};
$('watch').onclick=()=>{$('url').value='https://youtu.be/jNQXAC9IVRw';$('url').focus()};
const buttons=document.querySelectorAll('[data-kind]');
buttons.forEach(b=>b.onclick=()=>{kind=b.dataset.kind;buttons.forEach(x=>x.setAttribute('aria-pressed',String(x===b)))});
$('paste').onclick=async()=>{try{$('url').value=(await navigator.clipboard.readText()).trim()}catch{show('붙여넣기','주소 칸을 눌러 직접 붙여넣으세요.')} $('url').focus()};
const options=()=>({credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(90000)});
async function youtube(url){
 const [,part,second]=url.pathname.split('/');
 const id=url.hostname==='youtu.be'?part:['shorts','live','embed'].includes(part)?second:url.searchParams.get('v');
 if(!id||!/^[A-Za-z0-9_-]{11}$/.test(id))throw Error('유튜브 영상 한 개의 주소를 입력하세요.');
 const watch='https://www.youtube.com/watch?v='+id;
 try{
  const r=await fetch('https://www.youtube.com/oembed?format=json&url='+encodeURIComponent(watch),options());
  if(r.ok){
   const data=await r.json();
   $('cover').src='https://i.ytimg.com/vi/'+id+'/mqdefault.jpg';
   $('label').textContent=data.title;$('info').hidden=false;
  }
 }catch{}
 try{
  const r=await fetch(watch,options());
  await r.body?.cancel();
 }catch{
  show('유튜브 원본을 읽을 수 없습니다','이 브라우저에서 영상 페이지를 읽지 못했습니다. 제목이나 썸네일만으로는 파일을 만들 수 없습니다.',true);return;
 }
 show('영상 페이지 확인','재생 페이지 주소에서는 원본 영상 파일을 받을 수 없습니다.',true);
}
async function readMedia(url){
 let r;
 try{r=await fetch(url,options())}catch{throw Error('브라우저가 이 주소를 읽지 못했습니다. 원본 사이트의 외부 접근 허용 여부와 연결 상태를 확인하세요.')}
 const size=Number(r.headers.get('content-length'));
 if(!r.ok||!r.body||size>maxBytes||/^(text\/|application\/(json|xml))/i.test(r.headers.get('content-type')||'')){
  await r.body?.cancel();throw Error(!r.ok?'원본 서버에서 요청을 거절했습니다. HTTP '+r.status:size>maxBytes?'150MB 이하만 지원합니다.':'웹페이지 대신 MP4 또는 WebM 파일 주소를 입력하세요.');
 }
 const reader=r.body.getReader(),parts=[];let length=0;
 while(true){
  const {value,done}=await reader.read();if(done)break;
  length+=value.length;if(length>maxBytes){await reader.cancel();throw Error('원본이 150MB를 초과했습니다.')}
  parts.push(value);if(size)$('bar').value=length/size;
  $('status').textContent=(length/1048576).toFixed(1)+' MB 읽음';
 }
 return new Blob(parts).arrayBuffer();
}
async function mp3(track,duration){
 const worker=new Worker('audio.js');
 const send=(msg,transfer=[])=>new Promise((resolve,reject)=>{
  worker.onmessage=e=>e.data.error?reject(Error(e.data.error)):resolve(e.data);
  worker.onerror=()=>reject(Error('MP3 인코더를 시작할 수 없습니다.'));
  worker.postMessage(msg,transfer);
 });
 try{
  let blocks=[],samples=0;
  const flush=async()=>{
   if(!blocks.length)return;
   await send({blocks},blocks.flatMap(b=>[b.l.buffer,b.r.buffer]));blocks=[];samples=0;
  };
  for await(const {buffer,timestamp} of new AudioBufferSink(track).buffers()){
   blocks.push({l:buffer.getChannelData(0).slice(),r:buffer.getChannelData(buffer.numberOfChannels>1?1:0).slice(),sr:buffer.sampleRate});
   samples+=buffer.length;if(samples>=48000)await flush();
   $('bar').value=timestamp/duration;
  }
  await flush();return await send({finish:true});
 }finally{worker.terminate()}
}
async function convert(bytes){
 const input=new Input({formats:[MP4,WEBM],source:new BufferSource(bytes)});
 try{
  const audio=await input.getPrimaryAudioTrack(),video=await input.getPrimaryVideoTrack();
  if(kind==='mp4'&&!video)throw Error('영상 트랙이 없습니다.');
  if(kind!=='mp4'&&!audio)throw Error('음원 트랙이 없습니다.');
  const duration=await input.computeDuration();
  if(!(duration>0&&duration<=3600))throw Error('재생 시간이 1시간 이내인 파일만 지원합니다.');
  if(kind==='mp3')return await mp3(audio,duration);
  const output=new Output({format:new Mp4OutputFormat(),target:new BufferTarget()});
  const job=await Conversion.init({input,output,tracks:'primary',video:kind==='m4a'?{discard:true}:{codec:'avc'},audio:{codec:'aac'}});
  if(!job.isValid)throw Error('이 브라우저에 필요한 변환 코덱이 없습니다.');
  job.onProgress=n=>$('bar').value=n;
  await job.execute();
  const check=new Input({formats:[MP4],source:new BufferSource(output.target.buffer)});
  try{
   if((audio&&!await check.getPrimaryAudioTrack())||(kind==='mp4'&&!await check.getPrimaryVideoTrack()))throw Error('변환에 필요한 코덱이 없습니다.');
  }finally{check.dispose()}
  return new Blob([output.target.buffer],{type:kind==='mp4'?'video/mp4':'audio/mp4'});
 }finally{input.dispose()}
}
$('form').onsubmit=async e=>{
 e.preventDefault();
 if($('run').disabled)return;
 let url;try{url=new URL($('url').value.trim())}catch{return show('주소 확인','올바른 HTTPS 주소를 입력하세요.',true)}
 if(url.protocol!=='https:'||url.username||url.password)return show('주소 확인','로그인 정보가 없는 HTTPS 주소를 입력하세요.',true);
 if(objectURL)URL.revokeObjectURL(objectURL);
 $('save').hidden=$('info').hidden=true;
 const controls=document.querySelectorAll('#form button,#url,#watch,#sample');
 controls.forEach(b=>b.disabled=true);$('bar').hidden=false;$('bar').removeAttribute('value');
 try{
  show('주소 확인 중','원본 사이트에 연결하고 있습니다.');
  if(['youtube.com','www.youtube.com','music.youtube.com','m.youtube.com','youtu.be','www.youtube-nocookie.com'].includes(url.hostname)){await youtube(url);return}
  const bytes=await readMedia(url);
  show(kind.toUpperCase()+' 준비 중','이 기기에서 처리합니다.');$('bar').value=0;
  const blob=await convert(bytes);
  if(!blob.size)throw Error('변환된 파일이 비어 있습니다.');
  let name=url.pathname.split('/').pop();try{name=decodeURIComponent(name)}catch{}
  name=name.replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,100)||'sooho';
  const a=$('save');a.download=name+'.'+kind;a.href=objectURL=URL.createObjectURL(blob);
  a.hidden=false;a.click();show('변환 완료',a.download+' · '+(blob.size/1048576).toFixed(2)+' MB · 브라우저에 저장을 요청했습니다.');
 }catch(err){show('저장하지 못했습니다',/[가-힣]/.test(err.message)?err.message:'형식 또는 코덱을 처리할 수 없습니다. MP4·WebM 원본 주소를 확인하세요.',true)}
 finally{$('bar').hidden=true;controls.forEach(b=>b.disabled=false)}
};