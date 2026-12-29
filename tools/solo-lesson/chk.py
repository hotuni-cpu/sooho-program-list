# 대본만 빠르게 검사: 음 길이, 코드 밖에서 오래 머무는 음
import sys,traceback,numpy as np,eng
eng.voice=lambda s:(np.ones(44100*3)*.1,44100)
try: eng.load('e'+sys.argv[1])
except Exception: traceback.print_exc(limit=-2); sys.exit()
P=dict(zip(range(12),'C C# D Eb E F F# G Ab A Bb B'.split()))
cs=[c for c in eng.PH]; bad=[]
for p in cs:
    for i in range(p['n']):
        n=[z for z in p['notes'] if z['i']==i]; L=p['me']*p['bt']; e=max([z['t']+z['d'] for z in n] or [0])-p['beg']-i*L
        s=sum(x.get('adv',x['b']) for x in n)
        if e>L*1.02: bad.append(('넘침',p['labels'][i],round(e/p['bt'],2)))
        c=(p.get('ch') or [None]*99)[i] if i<len(p.get('ch') or []) else None
        if c and n:
            z=n[-1]; m=(z['m']+z['bend']-z['pre']*0)%12; q={k%12 for k in eng.CH[c]}
            if m not in q and z['d']>1.3*p['bt']: bad.append(('밖',c,P[m],p['labels'][i],i+1))
print(sys.argv[1],'ok',round(eng.St.t),*bad)
