"""FLOW 8 monitor and take share one 48 kHz mono effects chain."""
import io, os, queue, threading, time, wave, sys
from pathlib import Path
import numpy as np

RATE = 48000

class Board:
    def __init__(self):
        self.env = self.phase = self.prev = self.level = 0.
        self.pos = 0
        self.chorus = np.zeros(4096, 'f')
        self.room = [np.zeros(n, 'f') for n in (1423, 1789, 2131, 2593)]
        self.filters = {}
        self.take = None
        self.paused = False
        self.drops = 0
        self.full = False
        self.settings = {}

    def configure(self, values):
        self.settings = {k:max(0,min(100,int(values.get(k,0))))/100
                         for k in 'comp ratio threshold od drive dist gain tone blend chorus depth speed verb mix decay level'.split()}

    def color(self,x,key,tone):
        # Short moving-average low pass on the driven signal only.
        h = self.filters.setdefault(key,np.zeros(32,'f'))
        z = np.concatenate((h,x))
        h[:] = z[-32:]
        total = np.cumsum(z,dtype='d')
        return tone*x+(1-tone)*(total[32:]-total[:-32])/32

    def process(self,x):
        s = self.settings
        n = len(x)
        if s['comp']:
            # Digital peak detector, 3 ms attack and 110 ms release.
            env = self.env
            curve = np.empty(n,'f')
            for i,a in enumerate(np.abs(x).tolist()):
                env += (a-env)*(.00692 if a>env else .0001894)
                curve[i] = env
            self.env = env
            threshold = 10**((-48+48*s['threshold'])/20)
            x = x*np.maximum(1,curve/threshold)**(1/(1+11*s['ratio'])-1)
        else:
            self.env = 0
        dry = x
        if s['od']:
            x = .55*np.tanh((2+36*s['drive'])*x)
        if s['dist']:
            x = np.clip(x*(2+90*s['gain']),-.52,.52)
        if s['od'] or s['dist']:
            x = dry if not s['blend'] else dry*(1-s['blend'])+self.color(x,'drive',s['tone'])*s['blend']
        else:
            self.filters.clear()
        if s['chorus'] or s['verb']:
            idx = np.arange(n)
            p = self.pos+idx
            if s['chorus']:
                step = 2*np.pi*(.15+2.85*s['speed'])/RATE
                delay = 720+300*np.sin(self.phase+step*idx)
                self.phase = (self.phase+step*n)%(2*np.pi)
                self.chorus[p%4096] = x
                t = p-delay
                j = np.floor(t).astype(int)
                wet = self.chorus[j%4096]*(1-(t-j))+self.chorus[(j+1)%4096]*(t-j)
                x = x+(wet-x)*(.5*s['depth'])
            if s['verb']:
                wet = np.zeros(n,'f')
                for line in self.room:
                    j = p%len(line)
                    a = line[j]
                    wet += a*.25
                    line[j] = .33*x+(.25+.59*s['decay'])*a
                x = x+(wet-x)*s['mix']
        if not s['chorus'] and self.prev_chorus:
            self.chorus.fill(0)
        if not s['verb'] and self.prev_verb:
            for line in self.room: line.fill(0)
        self.prev_chorus,self.prev_verb = s['chorus'],s['verb']
        self.pos += n
        gain = s['level']**2
        if self.level != gain:
            x = x*np.linspace(self.level,gain,n)
            self.level = gain
        else:
            x = x*gain
        return np.clip(x,-.85,.85).astype('f')

    prev_chorus = prev_verb = False

    def callback(self,indata,out,frames,timing,status):
        out.fill(0)
        if status: self.drops += 1
        for a in range(0,frames,512):
            sl = slice(a,a+512)
            y = self.process(indata[sl,0])
            out[sl,:] = y[:,None]
            buf = self.take
            if buf is not None and not self.paused:
                if len(buf)<RATE*2*3600:
                    buf.extend((y*32767).astype('<i2').tobytes())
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
        elif op=='set': self.board.configure(msg['settings'])
        elif op!='check':
            data = self.board.record(op)
            if data: return data
        if not self.stream.active:
            if self.board.take is None: self.close()
            raise ValueError('FLOW 8 입력이 중단됐어요.')
        return dict(ok=True,drops=self.board.drops,full=self.board.full,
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
