window.createRigAudio=function({settings,list,legacy,host,status}){
 const ui=document.createElement('dialog')
 ui.id='rigIO'
 ui.innerHTML=`<style>
 #rigIO{width:min(480px,90vw);box-sizing:border-box;background:#192129;color:#fff;border:1px solid #626b74;border-radius:12px;font:15px system-ui;max-height:90dvh}
 #rigIO::backdrop{background:#0009}#rigIO button,#rigIO select{border:1px solid #ffffff46;background:#354451;color:white;padding:9px;border-radius:7px;font-weight:600}
 #rigIO .bar,#rigIO label{display:flex;justify-content:space-between;align-items:center;gap:6px;margin:8px 0}
 #rigIO select{max-width:70%}#rigIO input{min-width:0;flex:1;accent-color:#6febbc}
 #rigIO summary{cursor:pointer;padding:12px 0}#rigIO details{border-top:1px solid #ffffff30}
 #rigIO small{color:#bbc9d3}#rigIO output{color:#81ffd3}#rigIO meter{width:34%}
 #rigIO .go{background:#107452}#rigIO .stop{background:#993932}
 </style><div class="bar"><strong>FLOW 8 · USB</strong><button id="done">돌아가기</button></div>
 <small>헤드폰 음량을 낮추고 직접 모니터와 USB 재입력을 꺼 주세요. 반주가 섞이지 않는 악기 전용 입력을 선택하세요.</small>
 <label>입력 장치<select id="device"><option value="">FLOW 8 자동 선택</option></select></label>
 <label>입력 채널<select id="channel"></select></label>
 <label>듣기 음량<input type="range" id="volume" value="15"><output>15%</output></label>
 <div class="bar"><button id="choose">장치 찾기</button><button id="start" class="go">USB 시작</button><button id="noise">잡음 측정</button></div>
 <div class="bar">IN <meter max="1"></meter> OUT <meter max="1"></meter></div>
 <p role="status">입력 권한은 장치 검색 또는 시작할 때 요청합니다.</p>
 <div id="controls"></div><button id="old">기존 PC 도우미 · 구형 페달 전용 ASIO</button>`
 document.body.append(ui)
 const get=s=>ui.querySelector(s),msg=get('p'),start=get('#start'),ch=get('#channel'),dev=get('#device'),vol=get('#volume'),meters=ui.querySelectorAll('meter')
 const show=t=>msg.textContent=t,fail=e=>show(e.message||String(e))
 let ctx,node,stream,release,busy=false,parts=[],finish,mode='idle',queued=false
 if(/Android|iPhone|iPad/i.test(navigator.userAgent))get('#old').hidden=true
 const button=document.querySelector('#list')
 const saved=localStorage.getItem('rig20-channel')||'6'
 for(let i=1;i<=10;i++)ch.add(new Option(i+'번',i,false,i==saved))
 function refresh(){
  for(const el of [ch,dev,get('#choose'),get('#old')])el.disabled=busy||!!node
  start.disabled=busy;start.textContent=busy?'처리 중':node?'USB 중지':'USB 시작';start.className=node?'stop':'go'
  button.textContent=node?'● USB '+ch.value+' · 목록':'목록 · 음향'
  host?.status(!!node||legacy.active)
 }
 function open(){
  if(legacy.active||legacy.pending){document.getElementById('btnPedal').click();return}
  list(get('#controls'));ui.showModal();refresh()
 }
 get('#done').onclick=()=>ui.close()
 get('#old').onclick=()=>{ui.close();document.querySelector('.pbModes button:nth-child(2)').click();document.getElementById('btnPedal').click()}
 const flow=d=>/flow[ _-]*8/i.test(d.label)
 async function find(){
  const md=navigator.mediaDevices
  if(!md?.getUserMedia)throw Error('브라우저의 마이크 권한을 확인하세요.')
  const tmp=await md.getUserMedia({audio:true})
  tmp.getTracks().forEach(t=>t.stop())
  const devices=await md.enumerateDevices(),inputs=devices.filter(d=>d.kind==='audioinput'&&flow(d)&&!['default','communications'].includes(d.deviceId))
  const id=dev.value||localStorage.getItem('rig20-device')
  dev.replaceChildren(...inputs.map(d=>new Option(d.label,d.deviceId,false,d.deviceId===id)))
  if(!inputs.length)throw Error('FLOW 8 USB 입력을 찾지 못했습니다. 내장 마이크는 사용하지 않습니다.')
  show('입력 장치와 채널을 선택하세요.')
  return devices
 }
 get('#choose').onclick=async()=>{busy=true;refresh();try{await find()}catch(e){fail(e)}finally{busy=false;refresh()}}
 function sync(){
  if(!node||queued)return
  queued=true;queueMicrotask(()=>{queued=false;node?.port.postMessage({...settings(),level:vol.value/100})})
 }
 vol.oninput=()=>{get('output').textContent=vol.value+'%';sync()}
 function stop(){
  if(finish&&ctx){finish(wav(parts,ctx.sampleRate));finish=null}
  parts=[];if(node){node.port.onmessage=null;node.onprocessorerror=null;node.disconnect()}node=null
  stream?.getTracks().forEach(t=>{t.onended=null;t.stop()});stream=null
  ctx?.close().catch(()=>{});ctx=null;release?.();release=null
  mode='idle';status({input:0,output:0,mode,len:0});meters.forEach(m=>m.value=0)
  refresh()
 }
 function receive({data:d}){
  if(d.pcm)parts.push(d.pcm)
  else if(d.last){parts.push(d.last);finish?.(wav(parts,ctx.sampleRate));parts=[];finish=null}
  else if(d.noise!=null)show('잡음 '+d.noise.toFixed(1)+' dBFS · 권장 열림 기준 '+Math.max(-90,Math.min(-15,Math.round(d.noise+8)))+' dBFS')
  else{meters[0].value=d.input;meters[1].value=d.output;mode=d.mode;status(d)}
 }
 start.onclick=async()=>{
  if(busy)return
  const r=host?.REC
  if(r&&(r.armed||r.on||r.arming||r.closing||r.fxStarting))return show('녹음을 먼저 종료하세요.')
  if(node){if(mode!=='idle'&&!confirm('루프가 삭제됩니다. USB를 종료할까요?'))return;stop();show('USB 중지됨');return}
  busy=true;refresh()
  try{
   ctx=new AudioContext({latencyHint:'interactive'})
   await ctx.resume()
   if(navigator.locks)await new Promise((ok,no)=>navigator.locks.request('sooho-rig20',{ifAvailable:true},lock=>{
    if(!lock)return no(Error('다른 창에서 사용 중입니다. 그 창의 USB를 먼저 중지하세요.'))
    return new Promise(done=>{release=done;ok()})
   }).catch(no))
   const devices=await find(),channel=Number(ch.value)
   stream=await navigator.mediaDevices.getUserMedia({audio:{deviceId:{exact:dev.value},channelCount:{ideal:10},echoCancellation:false,noiseSuppression:false,autoGainControl:false}})
   const track=stream.getAudioTracks()[0],count=track.getSettings().channelCount||0
   if(!flow(track)||channel>count)throw Error('브라우저에 입력 '+count+'개가 보입니다. 장치에 표시된 입력 쌍의 1번 또는 2번을 선택하거나 기존 ASIO 모드를 사용하세요.')
   const sink=devices.find(d=>d.kind==='audiooutput'&&flow(d)&&!['default','communications'].includes(d.deviceId))
   if(sink&&ctx.setSinkId)await ctx.setSinkId(sink.deviceId)
   else if(!confirm('시스템 출력을 FLOW 8 헤드폰으로 지정하셨나요?'))throw Error('출력 취소')
   await ctx.audioWorklet.addModule('rig20-worklet.js?v=270102audio1')
   if(track.readyState!=='live'||ctx.state!=='running')throw Error('USB 연결을 다시 확인하세요.')
   const split=ctx.createChannelSplitter(count)
   node=new AudioWorkletNode(ctx,'rig20',{outputChannelCount:[1]})
   node.port.onmessage=receive
   node.onprocessorerror=track.onended=()=>{if(host?.REC?.fxTake)host.recStop();stop();show('오디오 연결이 끊겼습니다.');if(!ui.open)open()}
   sync();ctx.createMediaStreamSource(stream).connect(split);split.connect(node,channel-1);node.connect(ctx.destination)
   localStorage.setItem('rig20-channel',ch.value);localStorage.setItem('rig20-device',dev.value)
   show('입력 '+channel+' / '+count+' · '+ctx.sampleRate+' Hz · USB 듣기 중')
  }catch(e){stop();fail(e)}finally{busy=false;refresh()}
 }
 function command(cmd){
  if(!node){if(!ui.open)open();show('먼저 USB를 시작하세요.');return false}
  if(cmd==='measure')show('2초 동안 현을 손으로 막아 주세요.')
  sync();queueMicrotask(()=>node?.port.postMessage({cmd}));return true
 }
 get('#noise').onclick=()=>command('measure')
 function wav(parts,rate){
  const n=parts.reduce((a,b)=>a+b.length,0),v=new DataView(new ArrayBuffer(44+n*2))
  const str=(i,s)=>[...s].forEach((c,k)=>v.setUint8(i+k,c.charCodeAt(0)))
  str(0,'RIFF');str(8,'WAVEfmt ');str(36,'data')
  for(const [i,a] of [[4,36+n*2],[16,16],[24,rate],[28,rate*2],[40,n*2]])v.setUint32(i,a,true)
  for(const [i,a] of [[20,1],[22,1],[32,2],[34,16]])v.setUint16(i,a,true)
  let i=44;for(const part of parts)for(const x of part){v.setInt16(i,x*32767,true);i+=2}
  return new Blob([v.buffer],{type:'audio/wav'})
 }
 window.addEventListener('pagehide',stop)
 return {sync,open,command,fail:e=>legacy.active?legacy.fail(e):fail(e),get active(){return !!node||legacy.active},get pending(){return busy||legacy.pending},
 async send(op){
  if(!node)return legacy.send(op)
  if(op==='record')parts=[]
  if(op==='finish')return new Promise(resolve=>{finish=resolve;command(op)})
  command(op)
 }}
}
