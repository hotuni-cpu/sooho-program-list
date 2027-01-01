import sys, io, wave, time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'pc-helper'))
import bass_fx as fx
import numpy as np
x=(np.sin(np.arange(12800)*.113)*.31).astype('f')
cfg=dict(threshold=30,ratio=45,drive=29,gain=30,blend=70,tone=45,depth=80,speed=25,mix=40,decay=70,level=60)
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
allfx=cfg.copy()
for key in ['comp','od','dist','chorus','verb']:
    allfx[key]=100
    assert not np.allclose(run(dict(cfg,**{key:100})),dry),key
assert np.array_equal(run(allfx),run(allfx))
assert not run(dict(allfx,level=0)).any()
assert np.array_equal(run(dict(cfg,od=100,dist=100,blend=0)),dry)
print('5 effects, dry blend, mute, identical monitor/recording, pause and repeat OK')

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
