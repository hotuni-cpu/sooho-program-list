import sys, io, wave, time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'pc-helper'))
import bass_fx as fx
import numpy as np
x=(np.sin(np.arange(12800)*.113)*.31).astype('f')
cfg=dict(gate=0,threshold=30,ratio=45,drive=29,gain=30,blend=70,tone=45,depth=80,speed=25,mix=40,decay=70,level=60)
def run(settings):
    board=fx.Board()
    board.configure(settings)
    board.record('record')
    y=np.zeros((len(x),2),'f')
    for i in range(0,len(x),128):
        board.callback(x[i:i+128,None],y[i:i+128],128,None,False)
    board.record('pause')
    board.callback(x[:128,None],np.zeros((128,2),'f'),128,None,False)
    board.record('resume')
    with wave.open(io.BytesIO(board.record('finish'))) as f:
        assert f.getframerate()==48000 and f.getnframes()==len(x)
        assert np.array_equal(np.frombuffer(f.readframes(len(x)),'<i2'),(y[:,0]*32767).astype('<i2'))
    assert np.array_equal(y[:,0],y[:,1]) and np.max(abs(y))<.851
    return y[:,0]
dry=run(cfg)
assert np.allclose(dry[128:],x[128:]*.36)
sweep=run(dict(cfg,wah=100))
follow=run(dict(cfg,wah=100,wahAuto=100))
assert not np.allclose(sweep,dry) and not np.allclose(follow,sweep)
assert not np.allclose(sweep,run(dict(cfg,wah=100,wahRate=90)))
assert not np.allclose(follow,run(dict(cfg,wah=100,wahAuto=100,wahSense=0)))
assert np.array_equal(dry,run(dict(cfg,wah=100,wahMix=0)))
print('Wah sweep, envelope, sensitivity, speed, bypass and WAV OK')
allfx=cfg.copy()
for key in ['comp','od','dist','chorus','verb']:
    allfx[key]=100
    assert not np.allclose(run(dict(cfg,**{key:100})),dry),key
assert np.array_equal(run(allfx),run(allfx))
assert not run(dict(allfx,level=0)).any()
assert np.array_equal(run(dict(cfg,od=100,dist=100,blend=0)),dry)
print('5 effects, dry blend, mute, identical monitor/recording, pause and repeat OK')

def simulate(data,config,size=128):
    board=fx.Board()
    board.configure(config)
    board.measure()
    data=np.ascontiguousarray(data,dtype='f')
    y=np.empty((len(data),2),'f')
    durations=[]
    for i in range(0,len(data),size):
        block=data[i:i+size,None]
        t=time.perf_counter()
        board.callback(block,y[i:i+size],len(block),None,False)
        durations.append((time.perf_counter()-t)*1000)
    return y[:,0],board.report(),np.percentile(durations,99)

t=np.arange(48000*3)/48000
# Master output is shared by headphones and WAV. Older clients retain their curve.
linear=dict(cfg,linearOutput=1,level=50)
assert np.allclose(run(linear)[128:],x[128:]*.5)
assert not run(dict(linear,level=0,boost=100)).any()
assert np.allclose(run(dict(linear,boost=100))[128:],x[128:]*.5*10**.6,atol=1e-6)
burst=np.full(48000,.02);burst[5000:5300]=1
def limited(**opts):
    return simulate(burst,{**linear,'level':100,'boost':100,'ceiling':0,**opts})[0]
fast=limited(recovery=0);slow=limited(recovery=100)
assert abs(max(fast)-10**(-18/20))<1e-6 and fast[9000]>slow[9000]
assert abs(max(limited(ceiling=100))-10**(-1/20))<1e-6
assert abs(max(limited(limiter=0))-.99)<1e-6
print('Linear level, boost, mute, ceilings and release OK')
noise=np.random.default_rng(7).normal(0,.00012,len(t))
loud=dict(cfg,od=100,dist=100,gain=100,drive=100,level=76,blend=100,tone=100)
muted,stats,_=simulate(noise,dict(loud,gate=100))
assert not muted.any() and stats['closed'] and stats['recommended']>0,stats
print('Idle noise',stats)
test=.005*np.sin(2*np.pi*100*t)
y,_,_=simulate(test,loud)
assert np.max(abs(y))<.2
print('100 Hz, max gain, peak',np.max(abs(y)))
for freq in [50,60]:
    hum=.01*np.sin(2*np.pi*freq*t)
    y,_,_=simulate(hum,dict(cfg,hum=50 if freq==50 else 100))
    print('hum',freq,'attenuation dB',fx.db(np.std(y[-48000:])/np.std(hum[-48000:])/.36))
    assert np.max(abs(y[-48000:]))<.0001
signal=.05*np.sin(2*np.pi*41.2*t)
y,_,p99=simulate(signal,dict(allfx,gate=100))
assert np.std(y[-48000:])>.002
assert np.array_equal(y,simulate(signal,dict(allfx,gate=100),512)[0])
print('128 frames p99 ms',round(p99,3),'budget',128/48)

# Attack, hold and release in a single stream with a steady idle noise floor.
note=noise.copy()
note[24000:48000]+=signal[24000:48000]
result,info,_=simulate(note,dict(loud,gate=100,release=10))
assert not result[:24000].any() and np.std(result[25000:47000])>.01
assert not result[-10000:].any() and info['closed']
for level in (0,.2):
    _,measure,_=simulate(np.full(len(t),level) if not level else signal*4,dict(cfg,gate=100))
    assert 'recommended' not in measure
print('Gate idle, note, decay, unplugged and noisy measurement guards OK')

# Sustained idle pickup after one pluck should not latch the gate open.
def probe():
    settings=dict(loud,gate=100,floor=87,release=30,level=100)
    quiet=.0087*np.sin(2*np.pi*180*t)
    quiet[:9600]+=signal[:9600]
    tail,stat,_=simulate(quiet,settings)
    burst=np.zeros_like(t)
    burst[4800:5400]=signal[4800:5400]
    direct=simulate(burst,settings)[0]
    withverb=simulate(burst,dict(settings,verb=100,mix=100,decay=100))[0]
    print('idle last second',np.max(abs(tail[-48000:])),stat['closed'],'attack dry and verb',np.max(abs(direct[4800:5400])),np.max(abs(withverb[4800:5400])))
    assert stat['closed'] and not tail[-48000:].any()
    assert np.max(abs(withverb[4800:5400]))>=.8*np.max(abs(direct[4800:5400]))
    assert np.max(abs(withverb[7200:12000]))>.001
probe()

class MockStream:
    active=False
    latency=(.003,.004)
    def start(self): self.active=True
    def close(self): self.active=False
fx.open_flow=lambda board,ch: MockStream()
def command(op,owner='a'*36):
    return fx.service.request(dict(op=op,owner=owner,settings=allfx,channel=3))
for _ in range(2):
    assert command('start')['ms']==7
    try:
        command('record','b'*36)
        raise AssertionError('foreign tab accepted')
    except ValueError: pass
    command('set')
    command('record')
    command('pause')
    command('resume')
    fx.service.board.callback(x[:512,None],np.zeros((512,2),'f'),512,None,False)
    assert command('finish')[:4]==b'RIFF'
    command('stop')
print('Mock ASIO lifecycle and session isolation OK')
