import sherpa_onnx as S,numpy as np,hashlib,os,glob
D=glob.glob('/home/claude/vid/sherpa-onnx-supertonic-3*')[0]+'/'
_t=None
def eng():
    global _t
    if _t is None:
        c=S.OfflineTtsConfig(model=S.OfflineTtsModelConfig(supertonic=S.OfflineTtsSupertonicModelConfig(
          duration_predictor=D+'duration_predictor.int8.onnx',text_encoder=D+'text_encoder.int8.onnx',vector_estimator=D+'vector_estimator.int8.onnx',
          vocoder=D+'vocoder.int8.onnx',tts_json=D+'tts.json',unicode_indexer=D+'unicode_indexer.bin',voice_style=D+'voice.bin'),num_threads=2))
        _t=S.OfflineTts(c)
    return _t
def say(text,sid=6,speed=1.0,steps=12):
    k='/home/claude/vid/cache/'+hashlib.md5(f'{text}|{sid}|{speed}|{steps}'.encode()).hexdigest()+'.npz'
    if os.path.exists(k): z=np.load(k); return z['a'],int(z['r'])
    g=S.GenerationConfig(); g.sid=sid; g.speed=speed; g.num_steps=steps; g.extra={'lang':'ko'}
    a=eng().generate(text,g); x=np.array(a.samples,dtype=np.float32); os.makedirs('/home/claude/vid/cache',exist_ok=True); np.savez(k,a=x,r=a.sample_rate); return x,a.sample_rate
_r=None
def hear(x,sr):
    global _r
    if _r is None:
        A=glob.glob('/home/claude/vid/sherpa-onnx-sense*')[0]+'/'
        _r=S.OfflineRecognizer.from_sense_voice(model=A+'model.int8.onnx',tokens=A+'tokens.txt',language='ko',use_itn=False)
    s=_r.create_stream(); s.accept_waveform(sr,x); _r.decode_stream(s); return s.result.text
