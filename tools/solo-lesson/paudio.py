import numpy as np,soundfile as sf,tinysoundfont as tsf,sys
import pscript as P
from script import SR,V,M,E
END=P.END
E['cap'][:]=P.CAP
spoken=P.spoken
fonts={'lead':('mk-clean.sf3',81,24),'comp':('gu-steel.sf3',68,24),'bass':('fb-finger.sf3',15,33),'drum':('09.sf3',128,89)}
vol={'lead':.55,'comp':.4,'bass':.5,'drum':.42}
syn={}
for k,(f,b,p) in fonts.items(): s=tsf.Synth(samplerate=SR,gain=-6); i=s.sfload(f); s.program_select(9 if k=='drum' else 0,i,b,p,k=='drum'); syn[k]=s
cache={}
def note(k,m,v,d):
    q=(k,m,v,round(d,2))
    if q in cache: return cache[q]
    s=syn[k]; ch=9 if k=='drum' else 0; s.noteon(ch,m,v); n=int((1.2 if k=='drum' else d)*SR)
    a=np.frombuffer(bytes(s.generate(n)),dtype=np.float32).reshape(-1,2).copy(); s.noteoff(ch,m); r=np.frombuffer(bytes(s.generate(int(.35*SR))),dtype=np.float32).reshape(-1,2).copy(); r*=np.linspace(1,0,len(r))[:,None]
    s.sounds_off(ch) if hasattr(s,'sounds_off') else None; s.generate(4096); cache[q]=np.vstack([a,r]); return cache[q]
def build():
    N=int((END+.5)*SR); mus=np.zeros((N,2),np.float32); vo=np.zeros((N,2),np.float32); pk={}
    ref={}
    for k in fonts:
        xs=[note(kk,m,v,d) for kk,m,t,d,v in M if kk==k]; ref[k]=max(float(np.abs(x).max()) for x in xs)
    for k,m,t,d,v in M:
        x=note(k,m,v,d)*vol[k]/ref[k]*(1 if k=='lead' else .75); i=int(t*SR); x=x[:N-i]; mus[i:i+len(x)]+=x
    for t,x in V: i=int(t*SR); x=x/np.abs(x).max()*.6; x=x[:N-i]; vo[i:i+len(x)]+=x[:,None]
    mix=mus*.8+vo; p=float(np.abs(mix).max()); print('peak',p, 'refs',ref)
    mix*=min(1,.89/p); sf.write('pmix.wav',mix,SR); return mix
if __name__=='__main__':
    build()
    from tts import hear
    import re
    seen=set()
    for (t,x),(a,b,s) in zip(V,[c for c in E['cap'] if any(abs(c[0]-v[0])<1e-6 for v in V)]):
        if s in seen: continue
        seen.add(s); h=re.sub(r'\W','',hear(x,SR)); w=re.sub(r'\W','',spoken(s))
        import difflib; r=difflib.SequenceMatcher(None,h,w).ratio()
        if r<.93: print(round(r,2),s,'→',h)
