"""FLOW 8 monitor and take share one 48 kHz mono effects chain."""
import io, os, queue, threading, time, wave, sys
from pathlib import Path
import numpy as np
import ctypes as ct
import math
from collections import deque

RATE = 48000
PARAMS = 'comp ratio threshold od drive dist gain tone blend chorus depth speed verb mix decay level gate floor release hum'.split()
lib = ct.CDLL(str(Path(__file__).with_name('bass_dsp.dll')))
lib.fx_process.restype = None
lib.fx_process.argtypes = [ct.c_void_p,ct.c_void_p,ct.c_void_p,ct.c_int,ct.c_void_p,ct.c_void_p]
if lib.fx_params()!=len(PARAMS):
    raise RuntimeError('페달보드 엔진 버전이 맞지 않습니다.')

def db(value):
    return round(20*math.log10(max(1e-6,value)),1)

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
        self.configure({})

    def configure(self, values):
        defaults = dict(gate=100,floor=50,release=30)
        self.settings = (ct.c_double*len(PARAMS))(*(
            max(0,min(100,int(values.get(k,defaults.get(k,0)))))/100 for k in PARAMS))

    def measure(self):
        self.measuring = [self.samples+RATE*2, []]

    def report(self):
        now = self.samples
        recent = [v for v in self.recent.copy() if v[0]>now-RATE//2]
        result = dict(engine=2, inputDb=db(max((v[1] for v in recent),default=0)),
                      outputDb=db(max((v[2] for v in recent),default=0)),
                      closed=bool(self.settings[PARAMS.index('gate')] and self.meter[2]<.1))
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

    def callback(self,indata,out,frames,timing,status):
        if (indata.shape!=(frames,1) or out.shape!=(frames,2) or indata.dtype!=np.float32 or out.dtype!=np.float32
                or not indata.flags.c_contiguous or not out.flags.c_contiguous):
            out.fill(0); self.drops+=1; return
        if status: self.drops += 1
        lib.fx_process(self.state,indata.ctypes.data,out.ctypes.data,frames,self.settings,self.meter)
        m = self.measuring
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
            return sd.Stream(device=i,samplerate=RATE,channels=(1,2),dtype='float32',latency='low',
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
        self.owner = self.board = None
        if st is not None: st.close()

    def command(self,msg):
        owner,op = msg['owner'],msg['op']
        if not isinstance(owner,str) or len(owner)!=36: raise ValueError('세션 오류')
        if op=='start':
            if self.owner: raise ValueError('다른 창의 페달보드를 먼저 꺼 주세요.')
            b = Board()
            b.configure(msg['settings'])
            st = open_flow(b,msg['channel'])
            try: st.start()
            except Exception:
                st.close()
                raise
            self.owner,self.stream,self.board = owner,st,b
        elif owner!=self.owner:
            raise ValueError('페달보드 연결이 종료됐어요.')
        elif op=='stop':
            self.close()
            return {'ok':True}
        elif op=='set':
            self.board.configure(msg['settings'])
            self.board.measuring=None
        elif op=='measure': self.board.measure()
        elif op!='check':
            data = self.board.record(op)
            if data: return data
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
