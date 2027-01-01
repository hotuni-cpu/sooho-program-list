// Mono insert. The host splits the selected hardware input before this processor.
const sr=sampleRate, tau=2*Math.PI, db=x=>10**(x/20), pole=hz=>1-Math.exp(-tau*hz/sr)
class Rig extends AudioWorkletProcessor{
 constructor(){
  super()
  this.fx=[];this.volume=0;this.level=0;this.ci=this.co=this.gr=this.inPeak=this.outPeak=this.count=0
  this.loop=new Float32Array(sr*60);this.mode='idle';this.pos=this.len=0
  this.port.onmessage=({data:d})=>{
   if(d.fx){
    if(this.fx.length){
     for(const [id,k] of [[11,4],[15,1],[10,5]])if(this.fx[id].on&&!d.fx[id].on){
      for(let i=k;i<=(id===10?10:k);i++)this.buffers[i].fill(0)
     }
    }
    const comp=d.fx[0]
    if(comp.on&&comp.bands){
     if(!this.fx[0]?.on||!this.fx[0].bands){
      this.mem.fill(0,66,74);this.mem[69]=this.mem[71]=this.mem[73]=1
     }
     this.cross=comp.cross.map(hz=>{const g=Math.tan(Math.PI*Math.min(.47,hz/sr));return g/(1+g)})
     for(const b of comp.bands){
      b.rel=Math.exp(-1/(sr*(.01+.99*b.r)))
      b.atk=1-Math.exp(-1/(sr*(.0001+.05*b.a)))
     }
    }
    this.fx=d.fx;this.level=d.level
    this.filters=d.bands.map((g,i)=>this.filter(31.25*2**i,g,1.4))
    this.cuts=(d.fx[6].cuts||[0,0]).map((hz,i)=>{
     if(!hz||!d.fx[6].on){this.mem.fill(0,60+i*2,62+i*2);return null}
     const w=tau*Math.min(sr*.47,hz)/sr,a=Math.sin(w)*Math.SQRT1_2,c=Math.cos(w),z=1+a,b=(1+(i?-c:c))/(2*z)
     return [b,(i?2:-2)*b,b,(1-a)/z,-2*c/z]
    })
    this.hum=d.fx[22].hum?this.filter(d.fx[22].hum,0,18,true):null
    if(!d.fx[19].on)this.mode=this.len?'stop':'idle'
    for(const p of this.fx){
     p.release=Math.exp(-1/(sr*(.01+.99*(p.RELEASE??p.RECOVERY??.5))))
     p.tone=pole(400*40**(p.TONE??.5))
     p.ceil=db(-12+12*(p.CEILING??1))
    }
   }
   if(d.cmd==='measure'){this.measure=sr*2;this.sum=0}
   if(d.cmd==='rec'&&this.fx[19]?.on){
    this.mode=({idle:'record',record:this.len?'play':'idle',play:'dub',dub:'play',stop:'play'})[this.mode]
    if(this.mode==='play'&&this.pos>=this.len)this.pos=0
   }
   if(d.cmd==='stop'){this.pos=0;this.mode=this.len?'stop':'idle'}
   if(d.cmd==='clear'){this.pos=this.len=0;this.mode='idle'}
   if(d.cmd==='record'){this.take=new Float32Array(4096);this.n=0;this.paused=false}
   if(d.cmd==='pause'||d.cmd==='resume')this.paused=d.cmd==='pause'
   if(d.cmd==='finish'){this.port.postMessage({last:this.take?.slice(0,this.n)});this.take=null}
  }
  this.mem=new Float64Array(100)
  this.buffers=Array.from({length:11},()=>new Float32Array(sr*2))
  this.period=.052;this.since=0;this.last=0;this.index=0;this.phase=new Float64Array(24)
 }
 filter(hz,g,q,notch=false){
  const a=db(g/2),w=tau*Math.min(sr*.47,hz)/sr,t=Math.sin(w)/(2*q),c=-2*Math.cos(w),z=1+t/a
  return [(notch?1:1+t*a)/z,c/z,(notch?1:1-t*a)/z,(1-t/a)/z]
 }
 bi(x,f,k){
  const m=this.mem,y=x*f[0]+m[k]
  m[k]=f[1]*x-(f[4]??f[1])*y+m[k+1];m[k+1]=x*f[2]-y*f[3];return y
 }
 low(x,k,a){return this.mem[k]+=a*(x-this.mem[k])}
 osc(k,hz){return Math.sin(tau*(this.phase[k]=(this.phase[k]+hz/sr)%1))}
 delay(k,x,s,fb=0){
  const b=this.buffers[k],j=this.index,r=(j-s*sr+b.length)%b.length,i=r|0
  const y=b[i]+(b[(i+1)%b.length]-b[i])*(r-i)
  b[j]=x+fb*y;return y
 }
 pitch(x,semi,k){
  if(!semi)return x
  const a=this.phase[k]=(1+this.phase[k]+(1-2**(semi/12))/(sr*this.period))%1,b=(a+.5)%1,w=.5-.5*Math.cos(tau*a)
  return this.delay(0,x,.001+this.period*a)*w+this.delay(0,x,.001+this.period*b)*(1-w)
 }
 gate(x,p,i){
  let m=this.mem;m[i]=Math.abs(x)>db(-90+75*p.THRESH)?Math.min(1,m[i]+500/sr):m[i]*p.release
  return x*m[i]
 }
 limit(x,p,i){
  const peak=this.mem[i]=Math.max(Math.abs(x),this.mem[i]*p.release)
  return x*Math.min(1,p.ceil/(peak+1e-12))
 }
 eq(x,p,i){
  let b=this.low(x,i,pole(200)),t=x-this.low(x,i+1,pole(2400))
  return b*db(24*p.BASS-12)+(x-b-t)*db(24*p.MID-12)+t*db(24*p.TREBLE-12)
 }
 resonant(x,hz,q,i){
  const m=this.mem,g=Math.tan(Math.PI*Math.min(.4,hz/sr)),v=(m[i]+g*(x-m[i+1]))/(1+g*(g+q)),l=m[i+1]+g*v
  m[i]=2*v-m[i];m[i+1]=2*l-m[i+1];return v
 }
 band(x,b,k){
  const m=this.mem
  const a=m[k]=Math.max(Math.abs(x),m[k]*b.rel)
  const q=Math.max(0,Math.min(64,(1+Math.log10(a+1e-10)/3)*64))
  const i=Math.min(63,q|0),t=b.table[i]+(b.table[i+1]-b.table[i])*(q-i)
  const g=t<=0?0:db(Math.min(24,60*(t-q/64)+24*b.g-12))
  const mix=1+(this.low(g,k+1,b.atk)-1)*b.mix
  this.gr=Math.max(this.gr,-20*Math.log10(mix+1e-9))
  x*=mix
  return b.cap<0?Math.max(-db(b.cap),Math.min(db(b.cap),x)):x
 }
 sample(raw){
  let x=raw,p,y,a,b,m=this.mem,f=this.fx
  if((p=f[22]).on){if(this.hum)x=this.bi(x,this.hum,20);x=this.gate(x,p,22)}
  const dry=x;this.ci=Math.max(this.ci,Math.abs(x));if((p=f[0]).on&&p.bands){
   const lo=m[66]+this.cross[0]*(x-m[66]),lm=m[67]+this.cross[1]*(x-m[67])
   m[66]=2*lo-m[66];m[67]=2*lm-m[67]
   x=this.band(lo,p.bands[0],68)+this.band(lm-lo,p.bands[1],70)+this.band(x-lm,p.bands[2],72)
  }else if(p.on){
   a=m[23]=Math.max(Math.abs(x),m[23]*p.release)
   b=Math.max(0,Math.min(64,(1+Math.log10(a+1e-10)/3)*64))
   let i=Math.min(63,b|0),target=p.table[i]+(p.table[i+1]-p.table[i])*(b-i)
   let gain=target<=0?0:db(Math.min(24,60*(target-b/64)+24*p.MAKEUP-12))
   this.gr=Math.max(this.gr,-20*Math.log10(gain+1e-9));y=x*this.low(gain,24,1-Math.exp(-1/(sr*(.0001+.05*p.ATTACK))))
   x+=(y-x)*p.MIX
   if(p.limitDb!=null){a=db(p.limitDb);x=Math.max(-a,Math.min(a,x))}
  }
  this.co=Math.max(this.co,Math.abs(x));if((p=f[5]).on){
   // Align the crossfade to whole cycles for sustained bass notes.
   this.since++
   if(x<-.002)this.negative=true
   if(this.negative&&x>=0){
    const n=this.since
    if(n>sr/1500&&n<sr/25&&Math.abs(n-this.last)<n*.03){
     const cycle=n+m[65]-(m[64]<0?x/(x-m[64]):0)
     const period=2*cycle/sr*Math.max(1,Math.round(.026*sr/cycle))
     this.period=period
    }
    m[65]=m[64]<0?x/(x-m[64]):0;this.last=n;this.since=0;this.negative=false
   }
   this.buffers[0][this.index]=x
   m[64]=x; x=p.DRY*this.pitch(x,p.pitch,5)+p.SUB*this.pitch(x,-12,6)+p.UP*this.pitch(x,12,7)
  }
  if((p=f[18]).on){
   a=Math.max(-1,Math.min(1,x*15))
   y=(1-p.WAVE)*a+p.WAVE*(a>=0?1:-1)*Math.min(1,Math.abs(a)*10)
   x+=(this.resonant(y,80*80**p.FILTER,1.5-1.38*p.RES,25)*.32-x)*p.MIX
  }
  if((p=f[4]).on){
   a=m[27]=Math.max(Math.abs(x),m[27]*Math.exp(-1/(sr*(.015+.65*p.DECAY))))
   b=p.repeat?.5+.5*this.osc(4,.1+p.RATE*8):Math.min(1,a*(1+30*p.SENS))
   x+=(this.resonant(x,160*16**b,1.3-1.18*p.Q,28)*.65-x)*p.MIX
  }
  if((p=f[13]).on)x=this.eq(Math.tanh(x*(1+9*p.GAIN)),p,30)*p.VOL*2
  if((p=f[1]).on)x+=(this.low(Math.tanh(x*(1+35*p.DRIVE)),32,p.tone)*.6-x)*p.MIX
  if((p=f[2]).on)x=this.eq(this.low(Math.max(-1,Math.min(1,x*(1+120*p.GAIN))),33,p.tone),p,34)*p.LEVEL
  if((p=f[12]).on)x=this.low(Math.tanh((x+.25*x*x)*(3+250*p.FUZZ)),36,p.tone)*p.LEVEL
  if((p=f[7]).on)x=this.gate(x,p,37)
  if(f[6].on)for(let i=0;i<10;i++)x=this.bi(x,this.filters[i],i*2)
  if(f[6].on)for(let i=0;i<2;i++)if(this.cuts[i])x=this.bi(x,this.cuts[i],60+2*i)
  if((p=f[9]).on)x*=db(12*p.LEVEL)
  if((p=f[14]).on){
   a=Math.tan(Math.PI*(150*16**(.5+.5*this.osc(14,.05+5*p.SPEED)))/sr);a=(1-a)/(1+a);y=x
   for(let i=38;i<44;i++){b=m[i]-a*y;m[i]=y+a*b;y=b}
   x+=(y-x)*.5*p.DEPTH
  }
  if((p=f[15]).on)x+=(this.delay(1,x,.0006+.004*p.DEPTH*(1+this.osc(15,.05+5*p.RATE)),.88*p.REGEN)-x)*p.MIX
  if((p=f[3]).on)x+=(this.delay(2,x,.009+.03*p.DELAY+.006*p.DEPTH*this.osc(3,.05+5*p.RATE))-x)*p.MIX
  if((p=f[16]).on)x*=1-p.DEPTH*(.5+.5*this.osc(16,.3+12*p.RATE))
  if((p=f[17]).on)x=this.delay(3,x,.006+.005*p.DEPTH*this.osc(17,.25+9*p.RATE))
  if((p=f[11]).on)x+=(this.delay(4,x,.02+1.48*p.TIME,.93*p.REPEAT)-x)*p.MIX
  if((p=f[10]).on){
   a=.35+.61*p.DECAY;y=0
   for(let i=5;i<=10;i++)y+=this.delay(i,x,.021+.00043*i*i,a)
   x+=(this.low(y/7,44,p.tone)-x)*p.MIX
  }
  if((p=f[19]).on){
   if(this.mode==='record'){
    this.loop[this.len++]=x
    if(this.len===this.loop.length)this.mode='play'
   }else if(this.mode==='play'||this.mode==='dub'){
    y=this.loop[this.pos];if(this.mode==='dub')this.loop[this.pos]=Math.tanh(y+x)
    x+=y*p.LEVEL*2;this.pos=(this.pos+1)%this.len
   }
  }
  if((p=f[20]).on){
   x=this.low(dry*p.DRY+x*p.WET,45,p.tone)*2*p.OUTPUT*db(12*p.BOOST)
  }
  if((p=f[21]).on)x*=2*p.LEVEL*db(12*p.BOOST)
  if((p=f[8]).on)x=this.limit(x*db(24*p.INPUT-12+18*(1-p.LIMIT)),p,46)
  if(f[20].on&&f[20].auto)x=this.limit(x,f[20],47)
  this.index=(this.index+1)%this.buffers[0].length
  this.volume+=(this.level-this.volume)*.002
  return Math.max(-.98,Math.min(.98,x*this.volume))
 }
 process(inputs,outputs){
  const input=inputs[0][0],out=outputs[0][0]
  if(!this.fx.length)return true
  for(let i=0;i<out.length;i++){
   const x=input?.[i]||0,y=out[i]=this.sample(x)
   this.inPeak=Math.max(this.inPeak,Math.abs(x));this.outPeak=Math.max(this.outPeak,Math.abs(y))
   if(this.measure){this.sum+=x*x;if(!--this.measure)this.port.postMessage({noise:10*Math.log10(this.sum/(2*sr)+1e-12)})}
   if(this.take&&!this.paused){
    this.take[this.n++]=y
    if(this.n===4096){this.port.postMessage({pcm:this.take});this.n=0}
   }
  }
  if((this.count+=out.length)>sr/12){
   this.port.postMessage({ci:this.ci,co:this.co,gr:this.gr,input:this.inPeak,output:this.outPeak,mode:this.mode,len:this.len/sr})
   this.ci=this.co=this.gr=this.inPeak=this.outPeak=this.count=0
  }
  return true
 }
}
registerProcessor('rig20',Rig)
