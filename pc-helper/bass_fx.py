"""FLOW 8 monitor and take share one 48 kHz mono effects chain."""
import io, os, queue, threading, time, wave, sys
from pathlib import Path
import numpy as np
import ctypes as ct
import math
from collections import deque

RATE = 48000
PARAMS = 'comp ratio threshold od drive dist gain tone blend chorus depth speed verb mix decay level gate floor release hum chMix chDelay wah wahAuto wahRate wahSense wahQ wahMix boost limiter ceiling recovery'.split()
lib = ct.CDLL(str(Path(__file__).with_name('bass_dsp.dll')))
lib.fx_pre.restype = lib.fx_post.restype = None
lib.fx_pre.argtypes = lib.fx_post.argtypes = [ct.c_void_p,ct.c_void_p,ct.c_void_p,ct.c_int,ct.c_void_p,ct.c_void_p]
if lib.fx_params()!=len(PARAMS):
    raise RuntimeError('페달보드 엔진 버전이 맞지 않습니다.')

def db(value):
    return round(20*math.log10(max(1e-6,value)),1)

# Only local, allow-listed processors. Device input never goes to a remote model.
MODELS = ('Glass, gain 5','Lantern, gain 5','Ember, gain 5','Ember, gain 7.5',
          'Forge, gain 5','Monolith, gain 7.5','Microtubes')

def controls(v):
    def pct(name,default):
        return max(0,min(100,int(v.get(name,default))))*.01
    return (10**((pct('ampInput',50)-.5)*1.8),10**((pct('ampOutput',50)-.5)*1.2),
            pct('cabinet',75),tuple(pct(k,d) for k,d in
            [('bDrive',32),('bBlend',60),('bass',50),('loMid',50),('hiMid',50),('treble',50)]))

class Processor:
    handle = None
    def __init__(self,mode,model,root):
        self.mode,self.model=mode,model
        self.last=None
        self.samples=np.empty(8192,'f')
        self.out=np.empty(8192,'f')
        self.hist=np.zeros(1023,'f')
        self.params=None
        if mode==1:
            if not 0<=model<len(MODELS): raise ValueError('지원하지 않는 NAM 모델입니다.')
            self.dll=ct.CDLL(str(root/'flow_nam.dll'))
            self.dll.model_create.argtypes=[ct.c_wchar_p]
            self.dll.model_create.restype=ct.c_void_p
            self.dll.model_process.argtypes=[ct.c_void_p,ct.c_void_p,ct.c_void_p,ct.c_int]
            self.dll.model_free.argtypes=[ct.c_void_p]
            self.dll.model_free.restype=None
            self.handle=self.dll.model_create(str(root/(MODELS[model]+'.nam')))
            if not self.handle: raise ValueError('48 kHz NAM 모델을 열 수 없습니다.')
            self.trim=(1.3,1.2,.56,.5,.48,.46,9.)[model]
            with wave.open(str(root/'vintage.wav'),'rb') as f:
                if (f.getnchannels(),f.getsampwidth(),f.getframerate())!=(1,3,RATE):
                    raise ValueError('캐비닛 형식 오류')
                data=np.frombuffer(f.readframes(1024),'u1').reshape(-1,3).astype('i4')
            self.ir=(((data[:,2]<<24)|(data[:,1]<<16)|(data[:,0]<<8))/2147483648.).astype('f')
            self.ir[-128:]*=np.linspace(1,0,128)
            self.ir/=max(.0001,np.max(abs(np.fft.rfft(self.ir,4096)))/1.7)
        elif mode==2:
            libs=str(root.parent/'flow-libs')
            if libs not in sys.path: sys.path.insert(0,libs)
            from pedalboard import load_plugin
            self.plugin=load_plugin(str(root/'Obsidian-B7000.vst3'/'Contents'/'x86_64-win'/'Obsidian-B7000.vst3'))
            self.plugin.dist_engage=True
            self.plugin.bypass=False
        else: raise ValueError('알 수 없는 엔진입니다.')

    def close(self):
        if self.handle:
            self.dll.model_free(self.handle)
            self.handle=None

    def run(self,x,params):
        n=len(x)
        if self.mode==1 and self.model==6: params=(*params[:2],0,params[3])
        ingain,output,cab,knobs=params
        prev=self.last or params
        def ramp(a,b):
            return np.linspace(a,b,n,dtype='f') if a!=b else b
        src=self.samples[:n]
        np.multiply(x,ramp(prev[0],ingain),out=src)
        y=self.out[:n]
        if self.mode==1:
            if not self.dll.model_process(self.handle,src.ctypes.data,y.ctypes.data,n):
                raise RuntimeError('NAM 처리 실패')
            y*=self.trim
            z=np.concatenate((self.hist,y))
            self.hist[:]=z[-1023:]
            if cab or prev[2]:
                y+=(np.convolve(z,self.ir,'valid')-y)*ramp(prev[2],cab)
        else:
            if knobs!=self.params:
                for key,val in zip(('drive','blend','lo','lo_mid','hi_mid','hi'),knobs):
                    setattr(self.plugin,key,val)
                self.params=knobs
            y[:]=self.plugin.process(src,RATE,buffer_size=n,reset=False)
        y*=ramp(prev[1],output)
        self.last=params
        return y

class TouchCompressor:
    """Block detector and continuous sample gain ramp, before the drive chain."""
    def __init__(self):
        self.gr=0.
        self.buffer=np.empty((8192,1),dtype=np.float32)
        self.ramp=np.arange(1,8193,dtype=np.float32)
        self.in_db=self.out_db=-120.
        self.rms=0.

    def apply(self,source,c):
        n=len(source)
        x=source[:,0]
        peak=float(np.max(np.abs(x)))
        self.in_db=20*math.log10(max(1e-6,peak))
        self.rms+=(float(np.dot(x,x))/n-self.rms)*(1-math.exp(-n/(.01*RATE)))
        det=10*math.log10(max(1e-12,self.rms)) if c[7] else self.in_db
        threshold,ratio,attack,release,knee,makeup,wet,_=c[:8]
        over=det-threshold
        reduction=(over+knee*.5)**2/(2*knee) if knee and abs(over)<knee*.5 else max(0,over)
        target=reduction*(1-1/ratio)
        if len(c)>8 and c[8]:
            u=min(48,max(0,det+48))
            i=min(47,int(u))
            a=c[8]
            target=u-48-a[i]-(u-i)*(a[i+1]-a[i])
        ms=attack if target>self.gr else release
        prev=self.gr
        self.gr+=(target-self.gr)*(1-math.exp(-1000*n/(RATE*ms)))
        g0=1+wet*(10**((makeup-prev)/20)-1)
        g1=1+wet*(10**((makeup-self.gr)/20)-1)
        y=self.buffer[:n,0]
        np.multiply(self.ramp[:n],(g1-g0)/n,out=y)
        y+=g0
        y*=x
        self.out_db=20*math.log10(max(1e-6,float(np.max(np.abs(y)))))
        return self.buffer[:n]

def d6_enabled(values):
    return bool(values.get('dist')) and not values.get('amp') and any(float(values.get(k,50))!=50 for k in ('dBass','dMid','dTreble','dTone'))

class Board:
    def __init__(self):
        self.state = ct.create_string_buffer(lib.fx_size())
        self.meter = (ct.c_float*4)()
        self.recent = deque(maxlen=2048)
        self.samples = 0
        self.measuring = None
        self.take = None
        self.paused = False
        self.drops = 0
        self.full = False
        self.processor=None
        self.error=None
        self.pre=np.empty(8192,'f')
        self.transition=None
        self.touch=TouchCompressor()
        self.output_gate=None
        self.pitch_fx=self.eq_fx=None
        self.eq_filters=[]
        self.configure({})

    def prepare(self,values,root=None):
        mode=int(values.get('amp',0))
        if values.get('pitch') or values.get('eqOn') or d6_enabled(values):
            libs=str((root or Path(__file__).with_name('flow-models')).parent/'flow-libs')
            if libs not in sys.path: sys.path.insert(0,libs)
            from pedalboard import PitchShift, Pedalboard, PeakFilter
            if values.get('pitch'):
                self.pitch_fx=PitchShift(semitones=max(-12,min(12,int(values['pitch']))))
                self.pitch_fx(np.zeros(128,'f'),RATE,reset=False)
            if values.get('eqOn') or d6_enabled(values):
                self.eq_filters=[PeakFilter(cutoff_frequency_hz=f,gain_db=0,q=1.4142) for f in (31.25,62.5,125,250,500,1000,2000,4000,8000,16000)]
                self.eq_filters.extend(PeakFilter(cutoff_frequency_hz=f,gain_db=0,q=q) for f,q in ((100,.8),(800,.8),(4800,.8),(2400,.5)))
                self.eq_fx=Pedalboard(self.eq_filters)
                self.eq_fx(np.zeros(128,'f'),RATE,reset=False)
        if values.get('gate2'):
            libs=str((root or Path(__file__).with_name('flow-models')).parent/'flow-libs')
            if libs not in sys.path: sys.path.insert(0,libs)
            from pedalboard import NoiseGate
            self.output_gate=NoiseGate(ratio=10,attack_ms=1,release_ms=150)
            self.output_gate(np.zeros(128,'f'),RATE,reset=False)
        if mode:
            self.processor=Processor(mode,int(values.get('model',0)),root or Path(__file__).with_name('flow-models'))
        self.configure(values)
        if self.processor:
            self.processor.run(np.zeros(128,'f'),self.amp_params)

    def update(self,values):
        mode=int(values.get('amp',0))
        model=int(values.get('model',0)) if mode==1 else 0
        proc=self.processor
        if (bool(values.get('eqOn')) or d6_enabled(values))==(self.eq_fx is not None) and int(values.get('pitch',0))==self.key_shift and bool(values.get('gate2'))==(self.output_gate is not None) and mode==(proc.mode if proc else 0) and (mode!=1 or model==proc.model):
            self.configure(values)
            return
        # Load and dispose plugins on the service thread only.
        target=Board()
        try:
            target.prepare(values)
            target.buf=np.empty((8192,2),'f')
            target.fade=(.5-.5*np.cos(np.linspace(0,np.pi,RATE//20))).astype('f')[:,None]
            target.inverse=1-target.fade
            target.pos=0
            target.done=threading.Event()
        except Exception:
            target.close()
            raise
        self.transition=target
        if not target.done.wait(3):
            self.error='오디오 장치가 전환 요청에 응답하지 않습니다.'
            return
        self.transition=None
        target.close()
        target.processor=None
        if target.error: raise ValueError(target.error)

    def close(self):
        if self.transition: self.transition.close()
        if self.processor: self.processor.close()

    def configure(self, values):
        defaults = dict(gate=100,floor=50,release=30,chMix=30,chDelay=30,wahRate=20,wahSense=45,wahQ=50,wahMix=65,boost=0,limiter=100,ceiling=88,recovery=25)
        if self.processor:
            values=dict(values,od=0,dist=0)
        self.gate_params=(-90+.6*max(0,min(100,int(values.get('gateFloor2',50)))),
                          50+5*max(0,min(100,int(values.get('gateRelease2',20)))))
        self.key_shift=max(-12,min(12,int(values.get('pitch',0))))
        vals=(values.get('bands') or []) if values.get('eqOn') else []
        self.band_levels=tuple(max(-24,min(24,float(vals[i]))) if i<len(vals) else 0 for i in range(10))
        def bound(name,init,lo,hi):
            return max(lo,min(hi,float(values.get(name,init))))
        d6=bool(values.get('dist')) and not values.get('amp')
        self.band_levels+=tuple((bound(k,50,0,100)-50)*(.18 if k=='dTone' else .24) if d6 else 0 for k in ('dBass','dMid','dTreble','dTone'))
        level=bound('dLevel',50,0,100)-50 if d6 else 0
        self.d6_level=10**(level*(.48 if level<0 else .12)/20)
        self.tc=None
        if values.get('comp') and values.get('touchPro'):
            a=values.get('cpCurve')
            curve=tuple(max(-48,min(0,i-36,v)) for i,v in enumerate(a)) if isinstance(a,list) and len(a)==49 and all(isinstance(v,(float,int)) and math.isfinite(v) for v in a) else None
            self.tc=(-48+.48*bound('threshold',50,0,100), 1+.11*bound('ratio',27,0,100),
                     bound('cpAttack',10,1,100),bound('cpRelease',150,20,1000),
                     bound('cpKnee',6,0,24),bound('cpGain',0,-12,12),
                     bound('cpMix',100,0,100)/100,bool(values.get('cpRms')),curve)
            values=dict(values,comp=0)
        self.amp_params=controls(values)
        if not values.get('linearOutput'):
            # An older viewer uses a squared master fader.
            values=dict(values,level=max(0,min(100,int(values.get('level',0))))**2/100)
        self.settings = (ct.c_double*len(PARAMS))(*(
            max(0,min(100,float(values.get(k,defaults.get(k,0)))))/100 for k in PARAMS))

    def measure(self):
        self.measuring = [self.samples+RATE*2, []]

    def report(self):
        now = self.samples
        recent = [v for v in self.recent.copy() if v[0]>now-RATE//2]
        result = dict(eqMax=24,d6Support=True,curveSupport=True,touchPro=True,gr=self.touch.gr if self.tc else 0,compIn=self.touch.in_db if self.tc else -120,compOut=self.touch.out_db if self.tc else -120,engine=2,extraSupport=True,ampSupport=1,liveSwitch=True,gate2Support=True,wahSupport=True,outputSupport=True, inputDb=db(max((v[1] for v in recent),default=0)),
                      outputDb=db(max((v[2] for v in recent),default=0)),
                      closed=bool(self.settings[PARAMS.index('gate')] and self.meter[2]==0))
        m = self.measuring
        if m is not None:
            if now<m[0]: result['measuring']=True
            elif m[1]:
                values = sorted(m[1])
                noise = db(values[int(len(values)*.95)])
                result['noise']=noise
                if -110<noise<=-36:
                    result['recommended']=max(0,min(100,math.ceil((noise+6+90)/.6)))
        return result

    def render(self,indata,out,frames):
        params=self.settings
        pre=self.pre[:frames]
        tc=self.tc
        if tc: indata=self.touch.apply(indata,tc)
        else: self.touch.gr=0.
        lib.fx_pre(self.state,indata.ctypes.data,pre.ctypes.data,frames,params,self.meter)
        if self.pitch_fx is not None:
            pitched=self.pitch_fx(pre,RATE,reset=False).reshape(-1)
            pre.fill(0)
            pre[:min(frames,len(pitched))]=pitched[:frames]
        signal=self.processor.run(pre,self.amp_params) if self.processor else pre
        if self.d6_level!=1: signal*=self.d6_level
        if self.eq_fx is not None:
            for band,level in zip(self.eq_filters,self.band_levels):
                if band.gain_db!=level: band.gain_db=level
            signal=self.eq_fx(signal,RATE,reset=False).reshape(-1)
            if len(signal)!=frames: raise RuntimeError('EQ frame mismatch')
        lib.fx_post(self.state,signal.ctypes.data,out.ctypes.data,frames,params,self.meter)
        if self.output_gate is not None:
            gate=self.output_gate
            threshold,release=self.gate_params
            if gate.threshold_db!=threshold: gate.threshold_db=threshold
            if gate.release_ms!=release: gate.release_ms=release
            pre[:]=out[:,0]
            y=gate(pre,RATE,reset=False)
            out[:,0]=out[:,1]=y
            self.meter[1]=float(np.max(np.abs(y)))

    def callback(self,indata,out,frames,timing,status):
        if (frames<1 or frames>8192 or indata.shape!=(frames,1) or out.shape!=(frames,2) or indata.dtype!=np.float32 or out.dtype!=np.float32
                or not indata.flags.c_contiguous or not out.flags.c_contiguous):
            out.fill(0); self.drops+=1; return
        if status: self.drops += 1
        if self.error:
            out.fill(0)
            return
        target=self.transition
        if target and target.done.is_set(): target=None
        if target and not target.pos:
            ct.memmove(target.state,self.state,ct.sizeof(self.state))
        try:
            self.render(indata,out,frames)
        except Exception as exc:
            self.error=str(exc) or '페달 처리 실패'
            out.fill(0)
            return
        m = self.measuring
        if target:
            buf=target.buf[:frames]
            try:
                target.render(indata,buf,frames)
            except Exception as exc:
                target.error=str(exc) or '새 엔진 처리 실패'
                target.done.set()
            else:
                start=target.pos
                end=min(start+frames,len(target.fade))
                n=end-start
                out[:n]*=target.inverse[start:end]
                buf[:n]*=target.fade[start:end]
                out[:n]+=buf[:n]
                target.pos=end
                if end==len(target.fade):
                    out[n:]=buf[n:]
                    for key in ('processor','state','meter','pre','settings','amp_params','output_gate','gate_params','eq_fx','eq_filters','band_levels','d6_level','pitch_fx','key_shift','tc','touch'):
                        old=getattr(self,key)
                        setattr(self,key,getattr(target,key))
                        setattr(target,key,old)
                    target.done.set()
        if m is not None and self.samples<m[0]:
            m[1].append(self.meter[3])
        self.samples += frames
        self.recent.append((self.samples,self.meter[0],self.meter[1]))
        buf = self.take
        if buf is not None and not self.paused:
            if len(buf)<RATE*2*3600:
                buf.extend((out[:,0]*32767).astype('<i2').tobytes())
            else: self.full = True

    def record(self,op):
        if op=='record':
            if self.take is not None: raise ValueError('이미 녹음 중입니다.')
            self.paused = self.full = False
            self.take = bytearray()
        elif self.take is None:
            raise ValueError('진행 중인 녹음이 없습니다.')
        elif op=='finish':
            data,self.take = self.take,None
            if not data: raise ValueError('녹음된 소리가 없습니다.')
            b = io.BytesIO()
            with wave.open(b,'wb') as f:
                f.setparams((1,2,RATE,0,'NONE','NONE'))
                f.writeframes(data)
            return b.getvalue()
        elif op in ('pause','resume'):
            self.paused = op=='pause'
        else: raise ValueError('지원하지 않는 명령입니다.')

def open_flow(board,ch):
    if ch not in (3,6,8): raise ValueError('입력은 3, 6R, 8R 중에서 선택하세요.')
    os.environ['SD_ENABLE_ASIO']='1'
    path = str(Path(__file__).with_name('bass-libs'))
    if path not in sys.path: sys.path.insert(0,path)
    import sounddevice as sd
    for i,d in enumerate(sd.query_devices()):
        if 'flow' in d['name'].lower() and sd.query_hostapis(d['hostapi'])['name']=='ASIO':
            if d['max_input_channels']<8 or d['max_output_channels']<2:
                raise ValueError('FLOW 8 USB 모드를 Recording으로 바꿔 주세요.')
            return sd.Stream(device=i,samplerate=RATE,channels=(1,2),dtype='float32',latency=128/RATE,
                extra_settings=(sd.AsioSettings(channel_selectors=[ch-1]),sd.AsioSettings(channel_selectors=[0,1])),
                callback=board.callback)
    raise ValueError('FLOW ASIO 장치를 찾지 못했어요. USB 연결과 드라이버를 확인하세요.')

# PortAudio initialization and all ASIO control operations stay on one thread.
class Service:
    def __init__(self):
        self.q = queue.Queue()
        self.owner = self.stream = self.board = None
        threading.Thread(target=self.run,daemon=True).start()

    def close(self):
        st,self.stream = self.stream,None
        board=self.board
        self.owner = self.board = None
        if st is not None: st.close()
        if board: board.close()

    def command(self,msg):
        owner,op = msg['owner'],msg['op']
        if not isinstance(owner,str) or len(owner)!=36: raise ValueError('세션 오류')
        if op=='start':
            if self.owner: raise ValueError('다른 창의 페달보드를 먼저 꺼 주세요.')
            b = Board()
            st=None
            try:
                b.prepare(msg['settings'])
                st=open_flow(b,msg['channel'])
                st.start()
            except Exception:
                if st is not None: st.close()
                b.close()
                raise
            self.owner,self.stream,self.board = owner,st,b
        elif owner!=self.owner:
            raise ValueError('페달보드 연결이 종료됐어요.')
        elif op=='stop':
            self.close()
            return {'ok':True}
        elif op=='set':
            try: self.board.update(msg['settings'])
            except Exception as exc:
                return dict(ok=True,changeError=str(exc) or '엔진 변경 실패')
            self.board.measuring=None
        elif op=='measure': self.board.measure()
        elif op!='check':
            data = self.board.record(op)
            if data: return data
        if self.board.error: raise ValueError(self.board.error)
        if not self.stream.active:
            if self.board.take is None: self.close()
            raise ValueError('FLOW 8 입력이 중단됐어요.')
        return dict(**self.board.report(),ok=True,drops=self.board.drops,full=self.board.full,
                    ms=round(sum(self.stream.latency)*1000,1))

    def run(self):
        deadline = 0
        while True:
            try:
                msg,reply = self.q.get(timeout=max(0,deadline-time.monotonic()) if self.owner else None)
            except queue.Empty:
                try: self.close()
                except Exception: pass
                continue
            try:
                result = self.command(msg)
                deadline = time.monotonic()+ (180 if self.board and self.board.take is not None else 25)
                reply.put(result)
            except Exception as e: reply.put(e)

    def request(self,msg):
        reply = queue.Queue()
        self.q.put((msg,reply))
        answer = reply.get(timeout=15)
        if isinstance(answer,Exception): raise answer
        return answer

service = Service()

