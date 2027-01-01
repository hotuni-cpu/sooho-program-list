window.createRigAudio=function({settings,list,bassTrim,timingMode,keys,names,host,status}){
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
 </style><div class="bar"><strong>FLOW 8 · 페달보드</strong><button id="done">돌아가기</button></div>
 <small>헤드폰 음량을 낮추고 직접 모니터와 USB 재입력을 꺼 주세요. 반주가 섞이지 않는 악기 전용 입력을 선택하세요.</small>
 <div id="pc"><div class="bar"><b>ASIO</b><select id="physical"><option value="3">3번</option><option value="6">6R · Hi-Z</option><option value="8">8R · Hi-Z</option></select><button class="go" id="asio">ASIO 시작</button></div></div>
 <label>USB 장치<select id="device"><option value="">FLOW 8 자동 선택</option></select></label>
 <label>USB 채널<select id="channel"></select></label>
 <label>듣기 음량<input type="range" id="volume" max="300" value="15"><output>15%</output></label>
 <div class="bar"><b>베이스 OUTPUT</b><button id="trimDown">−1 dB</button><output id="trimRead">꺼짐</output><button id="trimUp">+1 dB</button><button id="trimOff">해제</button></div>
 <small id="trimInfo">+1 dB를 처음 누르면 보드의 OUTPUT이 LEVEL 50으로 켜집니다. 반주 음량은 유지됩니다.</small>
 <div class="bar"><button id="choose">장치 찾기</button><button id="start" class="go">USB 시작</button><button id="noise">잡음 측정</button></div>
 <div class="bar">IN <meter max="1"></meter> OUT <meter max="1"></meter></div>
 <p role="status">입력 권한은 장치 검색 또는 시작할 때 요청합니다.</p>
 <output id="measured"></output><div id="controls"></div>`
 document.body.append(ui)
 const get=s=>ui.querySelector(s),msg=get('p'),start=get('#start'),ch=get('#channel'),dev=get('#device'),vol=get('#volume'),meters=ui.querySelectorAll('meter')
 const show=t=>msg.textContent=t,fail=e=>show(e.message||String(e))
 let ctx,node,stream,release,busy=false,parts=[],finish,mode='idle',queued=false
 const asio=get('#asio'),input=get('#physical')
 const windows=true
 get('#pc').hidden=!windows
 input.value=localStorage.getItem('rig20-asio-input')||'6'
 let owner='',session='',online=false,timer,updating=false,dirty=false,chain=Promise.resolve(),ms='',measuring=false,full=false,cmds=[],seq=0
 const quick=document.getElementById('quickASIO')||document.createElement('button')
 quick.id='quickASIO';quick.textContent='ASIO 시작';quick.hidden=!windows
 if(!quick.isConnected)document.getElementById('list').before(quick)
 quick.disabled=false;quick.onclick=()=>asio.click()
 const extra=[11,12,13,14,15,16,17,18,19]
 const db=x=>10**((x??-120)/20)
 function packet(){
  const {fx:f,bands}=settings(),on=i=>f[i].on?100:0
  const [c,o,d,h,w,p,,g,l,b,v]=f,m=f[20],a=f[21],n=f[22]
  const gain=(on(20)?2*m.OUTPUT*(m.DRY+m.WET)*10**(.6*m.BOOST):1)*(on(21)?2*a.LEVEL*10**(.6*a.BOOST):1)*(on(9)?10**(.6*b.LEVEL):1)*(on(8)?10**(1.2*l.INPUT-.6+.9*(1-l.LIMIT)):1)*vol.value/100
  // Complete snapshot for older helpers. Explicit zeros suppress all legacy defaults.
  gainLimit=gain>=10**.6-0.0001
  const cfg={linearOutput:1,amp:0,comp:on(0),touchPro:1,threshold:100*c.THRESH,ratio:100*c.RATIO,cpCurve:Array.from({length:49},(_,i)=>{
   const q=(12+i)*64/60,j=Math.min(63,q|0)
   return +((c.table[j]+(c.table[j+1]-c.table[j])*(q-j)-1)*60).toFixed(2)
  }),cpAttack:Math.min(50,Math.max(1,.1+50*c.ATTACK)),cpRelease:10+990*c.RELEASE,cpMix:100*c.MIX,cpGain:24*c.MAKEUP-12,cpKnee:c.KNEE*24,
  od:on(1),drive:100*o.DRIVE,tone:100*(on(1)?o.TONE:on(2)?d.TONE:.5),blend:on(1)?100*o.MIX:100,
  dist:on(2),gain:100*d.GAIN,dLevel:100*d.LEVEL,dTone:100*d.TONE,dBass:100*d.BASS,dMid:100*d.MID,dTreble:100*d.TREBLE,
  chorus:on(3),depth:100*h.DEPTH,speed:100*h.RATE,chDelay:100*h.DELAY,chMix:100*h.MIX,
  wah:on(4),wahAuto:w.repeat?0:100,wahRate:100*w.RATE,wahSense:100*w.SENS,wahQ:100*w.Q,wahMix:100*w.MIX,
  pitch:on(5)?p.pitch:0,eqOn:on(6),eqCuts:f[6].cuts,bands,gate2:on(7),gateFloor2:100*g.THRESH,gateRelease2:100*g.RELEASE,
  verb:on(10),mix:100*v.MIX,decay:100*v.DECAY,gate:on(22),floor:100*n.THRESH,release:100*n.RELEASE,hum:on(22)?(n.hum===60?100:n.hum===50?50:0):0,
  level:Math.min(100,gain*100),boost:gain>1?Math.min(100,Math.log10(gain)*100/.6):0,
  limiter:on(8)||on(20)&&m.auto?100:0,ceiling:100*(on(8)?l.CEILING:m.CEILING),recovery:100*(on(8)?l.RECOVERY:m.RECOVERY)}
  // 23 rows in the catalog's knob order, then graph, EQ, special switches and monitor.
  cfg.rig20=[f.map((x,i)=>[+x.on,...keys[i].filter(()=>i!==6).map(k=>i===0?x[k]*100:Math.round(x[k]*100))]),c.table.map(y=>Math.round(y*10000)),bands,c.limitDb,p.pitch,+w.repeat,+m.auto,n.hum,+vol.value]
  if(c.bands&&c.on){
   cfg.comp3=c.bands.map(b=>[b.a,b.r,b.g,b.mix,b.cap,...b.table.map(y=>Math.round(y*10000))])
   cfg.crossHz=c.cross
   cfg.comp=0;cfg.rig20[0][0][0]=0
  }
  return cfg
 }
 function call(op,settings={},ending=false){
  const body=JSON.stringify({op,owner,channel:+input.value,settings}),key=op==='connect'?'connect':session
  const run=async()=>{
   const res=await fetch('http://127.0.0.1:47863/bass-fx',{method:'POST',credentials:'omit',redirect:'error',headers:{'Content-Type':'application/json','X-Sooho-Drum':key},body,keepalive:op==='stop',signal:AbortSignal.timeout(op==='finish'?60000:16000)})
   if(res.ok&&op==='finish'&&res.headers.get('content-type')?.includes('audio/wav'))return res.blob()
   const j=await res.json()
   if(!res.ok||j.changeError)throw Error(j.changeError||j.error||'도우미 응답 오류')
   return j
  }
  if(ending)return run()
  const result=chain.then(run);chain=result.catch(()=>{});return result
 }
 function report(j){
  if(!online)return
  full=!!j.rig20
  timingMode(!full)
  ms=Number.isFinite(j.ms)?j.ms+' ms':''
  const label='ASIO '+input.value+' · '+ms+(!settings().fx.some(p=>p.on)?' · 생톤':'')
  button.textContent='● '+label
  const snap=settings()
  const limited=snap.fx[6].on&&snap.bands.some(x=>Math.abs(x)>12)&&j.eqMax!==24
  if(limited)button.textContent+=' · EQ ±12 제한'
  const missing=snap.fx[6].on&&snap.fx[6].cuts.some(Boolean)&&!j.eqCuts
  if(missing)button.textContent+=' · 컷 미지원'
  const oct=snap.fx[5],mixMissing=!full&&oct.on&&(oct.SUB||oct.UP||oct.DRY!==1)
  if(mixMissing)button.textContent+=' · 옥타브 믹스 미지원'
  const capped=full&&+vol.value>200&&j.monitorMax!==300
  if(capped)button.textContent+=' · 듣기 200% 제한'
  const unsupported=snap.fx[0].on&&snap.fx[0].bands&&!j.comp3
  if(unsupported)button.textContent+=' · 3밴드 미적용 · 도우미 업데이트'
  const note=unsupported?'3밴드 미적용 · PC 도우미 3밴드 버전 필요':capped?'PC 도우미 300% 업데이트 필요 · 현재 200% 제한':mixMissing?'기본 모드 · ±12 버튼 사용 가능 · SUB/UP 믹스는 PC 확장 필요':missing?'로우컷·하이컷 미적용 · PC 도우미 EQ Cut 설치 필요':limited?'EQ ±12 dB 제한 · PC 도우미 EQ24 설치 필요':full?'23종':"기본 모드 · 전체 기능은 PC 확장 필요"
  let noise=''
  if(measuring&&j.noise!=null){measuring=false;noise=' · 잡음 '+j.noise.toFixed(1)+' dBFS';get('#measured').textContent=noise}
  show(label+' · '+note+(j.drops?' · 끊김 '+j.drops+'회':''))
  receive({data:{input:db(j.inputDb),output:db(j.outputDb),ci:db(j.compIn),co:db(j.compOut),gr:j.gr,mode:j.mode||'idle',len:j.len||0}})
  if(j.full&&host?.REC?.fxTake)host.recStop()
 }
 async function disconnect(){
  clearTimeout(timer);online=false;dirty=false;cmds=[];measuring=false
  try{await call('stop')}finally{full=false;stop()}
 }
 async function issue(e){
  if(!online)return
  busy=true;refresh()
  try{await disconnect()}catch{}
  busy=false;refresh();show('ASIO 중지 · '+e.message)
  if(!ui.open)open()
 }
 function checkCompat(){
  const f=settings().fx
  const ids=extra.filter(i=>f[i].on)
  if(ids.length&&!full)throw Error('PC 확장이 필요한 페달 · '+ids.map(i=>names[i]).join(', ')+' — USB 모드에서 사용하거나 해당 발판을 꺼 주세요.')
 }
 async function pump(){
  if(!online||updating)return
  clearTimeout(timer);updating=true
  try{
   if(dirty||cmds.length){
    checkCompat();dirty=false
    const cfg=packet(),cmd=cmds.shift()
    if(cmd)cfg.loopCmd=[++seq,cmd]
    report(await call('set',cfg))
   }else report(await call('check'))
  }catch(e){await issue(e)}
  finally{updating=false;if(online)timer=setTimeout(pump,dirty||cmds.length?16:160)}
 }
 async function lockAudio(){
  if(navigator.locks)await new Promise((ok,no)=>navigator.locks.request('sooho-rig20',{ifAvailable:true},lock=>{
   if(!lock)return no(Error('다른 창의 20번이 연주 중입니다. 그 창에서 계속 사용하세요.'))
   return new Promise(done=>{release=done;ok()})
  }).catch(no))
 }
 asio.onclick=async()=>{
  if(busy||node)return
  const r=host?.REC
  if(r&&(r.on||r.arming||r.armed||r.closing||r.fxStarting))return show('녹음을 먼저 종료하세요.')
  if(online&&mode!=='idle'&&!confirm('루프가 삭제됩니다. ASIO를 종료할까요?'))return
  busy=true;refresh()
  try{
   if(online){await disconnect();show('ASIO 중지됨');return}
   await lockAudio()
   owner=crypto.randomUUID()
   session=(await call('connect')).session
   if(!session)throw Error('PC 도우미 세션을 확인하세요.')
   const cfg=packet()
   // Start silent until the helper confirms support. Then submit the latest board.
   cfg.level=0;cfg.rig20[8]=0
   let j=await call('start',cfg)
   if(!j.outputSupport||!j.liveSwitch)j={...j,...await call('check')}
   online=true;full=!!j.rig20
   if(!full&&!j.outputSupport)throw Error('PC 확장 설치 필요 · 출력 제어 미지원')
   if(!full&&!j.liveSwitch)throw Error('PC 확장 설치 필요 · 실시간 전환 미지원')
   checkCompat()
   localStorage.setItem('rig20-power','asio')
   localStorage.setItem('rig20-asio-input',input.value)
   dirty=true;report(j);await pump();if(online)button.textContent='● ASIO '+input.value+' · '+ms
  }catch(e){
   if(online)await disconnect().catch(()=>{})
   else {if(session)await call('stop').catch(()=>{});stop()}
   if(!ui.open)open();show(e instanceof TypeError?'PC 도우미 연결과 로컬 네트워크 권한을 확인하세요.':e.message)
  }finally{busy=false;refresh()}
 }

 const button=document.querySelector('#list')
 const saved=localStorage.getItem('rig20-channel')||'6'
 for(let i=1;i<=10;i++)ch.add(new Option(i+'번',i,false,i==saved))
 function refresh(){
  for(const el of [input,ch,dev,get('#choose')])el.disabled=busy||!!node||online
  quick.disabled=busy||!!node;quick.hidden=false;quick.textContent=online?'ASIO 중지':node?'USB 사용 중':'ASIO 시작'
  asio.disabled=busy||!!node;asio.textContent=busy?'처리 중':online?'ASIO 중지':'ASIO 시작';asio.className=online?'stop':'go'
  start.disabled=busy||online;start.textContent=busy?'처리 중':node?'USB 중지':'USB 시작';start.className=node?'stop':'go'
  button.textContent=online?'● ASIO '+input.value+' · '+ms:node?'● USB '+ch.value+' · 목록':'목록 · 음향'
  host?.status(!!node||online)
 }
 function open(){
  list(get('#controls'));ui.showModal();refresh();trimRead()
 }
 get('#done').onclick=()=>ui.close()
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
  if(online){if(!dirty&&!updating){clearTimeout(timer);timer=setTimeout(pump,16)}dirty=true;return}
  if(!node||queued)return
  queued=true;queueMicrotask(()=>{queued=false;node?.port.postMessage({...settings(),level:vol.value/100})})
 }
 let gainLimit=false,hotUntil=0
 function trimRead(){
  const o=settings().fx[21]
  get('#trimRead').textContent=o.on?'+'+(12*o.BOOST).toFixed(1):'꺼짐'
  const hot=performance.now()<hotUntil,cap=online&&!full&&gainLimit
  get('#trimUp').disabled=hot||cap
  get('#trimInfo').textContent=hot?'출력이 한계에 가깝습니다. 듣기 음량을 낮춰 주세요.':cap?'기본 모드 출력 한계 · 반주 프로그램의 음량을 낮춰 주세요.':o.on?'OUTPUT 부스트 · 반주 음량은 유지됩니다.':'처음 +1 dB를 누르면 OUTPUT 발판이 LEVEL 50으로 켜집니다.'
 }
 for(const [id,step] of [['trimDown',-1],['trimUp',1],['trimOff',0]]){
  get('#'+id).onclick=()=>{
   const warning=bassTrim(step)
   trimRead()
   if(warning){get('#trimInfo').textContent=warning;return}
   const opened=[...get('#controls').querySelectorAll('details')].map(x=>x.open)
   list(get('#controls'))
   get('#controls').querySelectorAll('details').forEach((x,i)=>x.open=opened[i])
  }
 }
 const knob=document.getElementById('monitorKnob'),signal=document.getElementById('signal20')
 signal.textContent='연결 전'
 signal.title='모든 발판을 끄면 원음이 통과합니다. 듣기 음량은 독립적으로 작동합니다.'
 function adjust(value){
  vol.value=knob.value=value
  get('output').textContent=document.getElementById('monitorValue').textContent=vol.value+'%'
  sync()
 }
 vol.oninput=()=>adjust(vol.value)
 knob.oninput=()=>adjust(knob.value)
 const read=x=>x>.00001?Math.round(20*Math.log10(x)):'—'
 
 function stop(){
  timingMode(false)
  if(finish&&ctx){finish(wav(parts,ctx.sampleRate));finish=null}
  parts=[];if(node){node.port.onmessage=null;node.onprocessorerror=null;node.disconnect()}node=null
  stream?.getTracks().forEach(t=>{t.onended=null;t.stop()});stream=null
  ctx?.close().catch(()=>{});ctx=null;release?.();release=null
  signal.textContent='연결 전';mode='idle';status({input:0,output:0,mode,len:0});meters.forEach(m=>m.value=0)
  refresh()
 }
 function receive({data:d}){
  if(d.pcm)parts.push(d.pcm)
  else if(d.last){parts.push(d.last);finish?.(wav(parts,ctx.sampleRate));parts=[];finish=null}
  else if(d.noise!=null)show('잡음 '+d.noise.toFixed(1)+' dBFS · 권장 열림 기준 '+Math.max(-90,Math.min(-15,Math.round(d.noise+8)))+' dBFS')
  else{meters[0].value=d.input;meters[1].value=d.output;mode=d.mode;status(d)
  signal.title=!d.input||d.input<.00001?'입력 신호 없음 · FLOW 8 채널과 게인을 확인하세요':!d.output?'출력 없음 · 듣기 음량과 페달 설정을 확인하세요':'입력과 출력 신호 감지';signal.textContent='IN '+read(d.input)+' OUT '+read(d.output)+' dB'
  if(d.output>=.89)hotUntil=performance.now()+1800
  if(ui.open)trimRead()
  if(performance.now()<hotUntil)signal.textContent+=' · 출력 주의'
  signal.style.color=performance.now()<hotUntil?'#ff956e':'#8de3cc'}
 }
 start.onclick=async()=>{
  if(busy||online)return
  const r=host?.REC
  if(r&&(r.armed||r.on||r.arming||r.closing||r.fxStarting))return show('녹음을 먼저 종료하세요.')
  if(node){if(mode!=='idle'&&!confirm('루프가 삭제됩니다. USB를 종료할까요?'))return;stop();show('USB 중지됨');return}
  busy=true;refresh()
  try{
   ctx=new AudioContext({latencyHint:'interactive'})
   await ctx.resume()
   await lockAudio()
   const devices=await find(),channel=Number(ch.value)
   stream=await navigator.mediaDevices.getUserMedia({audio:{deviceId:{exact:dev.value},channelCount:{ideal:10},echoCancellation:false,noiseSuppression:false,autoGainControl:false}})
   const track=stream.getAudioTracks()[0],count=track.getSettings().channelCount||0
   if(!flow(track)||channel>count)throw Error('브라우저에 입력 '+count+'개가 보입니다. 장치에 표시된 입력 쌍의 1번 또는 2번을 선택하거나 기존 ASIO 모드를 사용하세요.')
   const sink=devices.find(d=>d.kind==='audiooutput'&&flow(d)&&!['default','communications'].includes(d.deviceId))
   if(sink&&ctx.setSinkId)await ctx.setSinkId(sink.deviceId)
   else if(!confirm('시스템 출력을 FLOW 8 헤드폰으로 지정하셨나요?'))throw Error('출력 취소')
   await ctx.audioWorklet.addModule('rig20-worklet.js?v=270102bands')
   if(track.readyState!=='live'||ctx.state!=='running')throw Error('USB 연결을 다시 확인하세요.')
   const split=ctx.createChannelSplitter(count)
   node=new AudioWorkletNode(ctx,'rig20',{outputChannelCount:[1]})
   node.port.onmessage=receive
   node.onprocessorerror=track.onended=()=>{if(host?.REC?.fxTake)host.recStop();stop();show('오디오 연결이 끊겼습니다.');if(!ui.open)open()}
   sync();ctx.createMediaStreamSource(stream).connect(split);split.connect(node,channel-1);node.connect(ctx.destination)
   localStorage.setItem('rig20-power','usb')
   localStorage.setItem('rig20-channel',ch.value);localStorage.setItem('rig20-device',dev.value)
   show('입력 '+channel+' / '+count+' · '+ctx.sampleRate+' Hz · USB 듣기 중')
  }catch(e){stop();fail(e)}finally{busy=false;refresh()}
 }
 function command(cmd){
  if(online){
   if(cmd==='measure'){measuring=true;get('#measured').textContent='현을 막아 주세요 · 2초';call('measure').catch(issue);return true}
   if(!full){alert('루퍼는 PC 확장 또는 USB 모드에서 사용하세요.');return false}
   cmds.push(cmd);sync();return true
  }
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
 window.addEventListener('pagehide',()=>{if(online||busy&&session)call('stop',{},true).catch(()=>{});online=false;stop()})
 return {sync,open,command,togglePower(){
  const usb=node||(!online&&(localStorage.getItem('rig20-power')||(/Windows/i.test(navigator.userAgent)?'asio':'usb'))==='usb')
  return usb?start.onclick():asio.onclick()
 },fail:e=>{fail(e);host?.toast?.(e.message)},get active(){return !!node||online},get pending(){return busy},
 async send(op){
  if(online)return call(op)
  if(!node)throw Error('페달보드를 다시 연결하세요.')
  if(op==='record')parts=[]
  if(op==='finish')return new Promise(resolve=>{finish=resolve;command(op)})
  command(op)
 }}
}
