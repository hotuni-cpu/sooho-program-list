# Optional real local models / VST3, synthetic input only. Never opens an ASIO stream.
import sys, time
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'pc-helper'))
import bass_fx as fx
root=Path(sys.argv[1])
# The first VST3 load binds JUCE to the owning service thread.
class Stream:
    active=False
    latency=(.003,.004)
    def start(self):self.active=True
    def close(self):self.active=False
fx.open_flow=lambda board,ch: Stream()
old_prepare=fx.Board.prepare
fx.Board.prepare=lambda self,v:old_prepare(self,v,root)
def send(op):
    return fx.service.request(dict(owner='1'*36,op=op,settings=cfg,channel=3))
outputs=[]
for mode,index in [(1,k) for k in range(7)]+[(2,0)]:
    cfg=settings=dict(amp=mode,model=index,gate=0,level=60,od=100,dist=100,cabinet=0 if index==6 else 75)
    send('start')
    b=fx.service.board
    assert b.settings[3]==b.settings[5]==0
    t=np.arange(128*320)/48000
    x=(np.sin(2*np.pi*220*t)*np.where(t<.4,.008,.12)).astype('f')
    y=np.zeros((len(x),2),'f')
    times=[]
    b.record('record')
    for i in range(0,len(x),128):
        start=time.perf_counter()
        b.callback(x[i:i+128,None],y[i:i+128],128,None,False)
        times.append((time.perf_counter()-start)*1000)
        assert not b.error,b.error
    assert np.array_equal(np.frombuffer(b.record('finish')[44:],'<i2'),(y[:,0]*32767).astype('<i2'))
    assert np.isfinite(y).all() and np.max(abs(y))<.851
    soft,loud=np.std(y[5000:15000]),np.std(y[-10000:])
    print(mode,index,'rms',round(float(soft),5),round(float(loud),5),'p99 ms',round(float(np.percentile(times,99)),3),flush=True)
    assert soft>0 and loud>soft
    assert all(not np.array_equal(y,other) for other in outputs)
    outputs.append(y)
    cfg=dict(settings,chorus=100,chMix=40,chDelay=35,depth=55,speed=20,bDrive=85)
    send('set')
    b.callback(x[:128,None],np.zeros((128,2),'f'),128,None,False)
    assert not b.error,b.error
    del b
    send('stop')

for mode in (2,1,2,1):
    cfg=dict(amp=mode,model=2,gate=0,level=60)
    send('start')
    try:
        send('record')
        for i in (64,128,512,256,1024):
            cfg.update(ampInput=51,bDrive=65)
            send('set')
            out=np.zeros((i,2),'f')
            fx.service.board.callback(x[:i,None],out,i,None,False)
            assert send('check')['ampSupport']==1 and np.isfinite(out).all()
        assert len(send('finish'))==44+2*(64+128+512+256+1024)
    finally:send('stop')
    print('worker cycle',mode,'OK',flush=True)
import threading
cfg=dict(amp=0,gate=0,level=50)
assert send('start')['liveSwitch']
board=fx.service.board
stream=fx.service.stream
send('record')
done=threading.Event()
def audio():
    while not done.is_set():
        board.callback(x[:128,None],np.empty((128,2),'f'),128,None,False)
        time.sleep(.002)
worker=threading.Thread(target=audio)
worker.start()
try:
    for mode,index in [(1,0),(1,4),(2,0),(99,0),(0,0)]:
        cfg.update(amp=mode,model=index,gate2=100 if mode else 0)
        reply=send('set')
        assert ('changeError' in reply)==(mode==99),reply
        assert (board.processor.mode if board.processor else 0)==(2 if mode==99 else mode)
        assert stream is fx.service.stream and stream.active and not board.error
finally:
    done.set()
    worker.join()
    wav=send('finish')
    send('stop')
assert len(wav)==44+2*board.samples and board.samples>=9600 and not board.drops
print('live recording, rollback and crossfades OK')
cfg=dict(amp=0,gate=0,level=70,gate2=100,gateFloor2=50)
assert send('start')['gate2Support']
try:
    board=fx.service.board
    rng=np.random.default_rng(43)
    out=np.empty((128,2),'f')
    for scale in (.00005,.05,.00005):
        for i in range(400):
            board.callback(rng.normal(0,scale,(128,1)).astype('f'),out,128,None,False)
        assert not board.error and np.array_equal(out[:,0],out[:,1])
        print('gate',scale,np.max(abs(out)))
        assert np.max(abs(out))<1e-6 if scale<.001 else np.max(abs(out))>.001
finally:send('stop')
