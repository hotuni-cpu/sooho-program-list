import sys,os,json,re,base64,struct,math,subprocess
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import mk,sfx,sf2lib,numpy as np
OUT='out';os.makedirs(OUT,exist_ok=True)
def f0(data,hint=None):
    raw=mk.ff_pcm(data,12000);a=np.frombuffer(raw,dtype='<i2').astype(np.float64)
    if len(a)<3000: return None
    pk=np.abs(a).max();st=int(np.argmax(np.abs(a)>pk*0.2));seg=a[st+1500:st+1500+9000]
    if len(seg)<4000: seg=a[st:st+9000]
    seg=seg-seg.mean();n=len(seg);F=np.fft.rfft(seg*np.hanning(n),4*n);ac=np.fft.irfft(np.abs(F)**2)[:n];ac/=ac[0]+1e-9
    lo,hi=int(12000/700),int(12000/20);r=ac[lo:hi];m=r.max();cand=[i for i in range(1,len(r)-1) if r[i]>r[i-1] and r[i]>=r[i+1] and r[i]>=0.8*m]
    if not cand: return None
    i=cand[0]+lo;y0,y1,y2=ac[i-1],ac[i],ac[i+1];d=0.5*(y0-y2)/(y0-2*y1+y2+1e-12);f=12000/(i+d)
    return 69+12*math.log2(f/440)
def gleitz(font,name):
    s=open('gz/%s.%s.js'%(font,name)).read();d={}
    NN={'C':0,'Db':1,'D':2,'Eb':3,'E':4,'F':5,'Gb':6,'G':7,'Ab':8,'A':9,'Bb':10,'B':11}
    for m in re.finditer(r'"([A-G]b?)(\d)":\s*"data:audio/mp3;base64,([^"]+)"',s):
        d[12*(int(m.group(2))+1)+NN[m.group(1)]]=base64.b64decode(m.group(3))
    return d
def pick(d,lo=23,hi=68,step=3):
    ks=sorted(k for k in d if lo<=k<=hi);sel=[];last=-99
    for k in ks:
        if k-last>=step or k==ks[-1]: sel.append(k);last=k
    return {k:d[k] for k in sel}
def notes_set(name,d,log,off=None,nocorr=False,**kw):
    """음높이를 재서(자기 닮음) 파일 이름과 맞춘다. 묶음 전체가 옥타브째 다르게 적힌 것(이름이 한 옥타브 위)은 잰 값으로 옮기고, 한두 개만 옥타브가 다르게 재진 것(배음에 속음)은 이름을 믿는다. 센트 어긋남은 pitchCorrection 에"""
    ps={k:f0(v) for k,v in d.items()};diffs=sorted(12*round((p-k)/12) for k,p in ps.items() if p is not None)
    if off is None: off=diffs[len(diffs)//2] if diffs else 0
    fixed={};corr={}
    for k,v in d.items():
        p=ps[k];t=k+off
        if p is None: fixed[t]=v;continue
        q=p
        while q-t>6: q-=12
        while t-q>6: q+=12
        kk=t if abs(q-t)<=0.6 else int(round(q))
        log.append('%d→%.2f'%(k,p));fixed[kk]=v;corr[kk]=int(round((q-kk)*100))
    log.insert(0,'[옥타브 %+d]'%off)
    NP,smpl=mk.from_notes(name,fixed,**kw)
    for s in NP['shdr']:
        c=corr.get(s[6],0)
        if abs(c)>=4 and not nocorr: s[7]=max(-50,min(50,-c))&255     # 샘플이 높으면(+) 낮춰 틀게
    return NP,smpl
GU=None;MS=None
def sf(tag,bank,prog):
    global GU,MS
    if tag=='gu':
        GU=GU or sfx.load('gu/package/GeneralUser.sf2');return mk.extract(GU,bank,prog)
    MS=MS or sfx.load('ms/package/MuseScore_General_Lite.sf3.wasm');return mk.extract(MS,bank,prog)
man=json.load(open('sfz/manifest.json'))
def sfz(sid,name,**kw):
    d={k:open(p,'rb').read() for k,p in man[sid]};return ('notes',name,d,kw)
def gz(font,nm,name,**kw): return ('notes',name,pick(gleitz(font,nm)),kw)
def tj(name,**kw):
    N={'C':0,'Cs':1,'D':2,'Ds':3,'E':4,'F':5,'Fs':6,'G':7,'Gs':8,'A':9,'As':10,'B':11};d={}
    for f in os.listdir('tj/package'):
        m=re.match(r'([A-G]s?)(\d)\.mp3',f)
        if m: d[12*(int(m.group(2))+1)+N[m.group(1)]]=open('tj/package/'+f,'rb').read()
    return ('notes',name,d,kw)
E_=dict(sec=5.0,fade=1.2,release=0.25);PZ=dict(sec=4.0,fade=0.8,release=0.3);AR=dict(sec=6.0,fade=0.8,release=0.35,extra=((34,int(1200*math.log2(0.04))),));GZ=dict(sec=3.5,fade=0.4,release=0.25)
# (id, 묶음, 이름, 만드는 법, 변형, 원래 소리도 목록에 넣을지)
SETS=[
 # ---- 핑거
 ('pasta-fetu','핑거','핑거 · 베이스 VI 플랫와운드 (실제 녹음)',lambda:sfz('pasta-fetu','BassVI Finger',**E_),['warm','mute'],1),
 ('growl-sus','핑거','핑거 · 재즈 베이스 그로울 (실제 녹음)',lambda:sfz('growl-sus','JBass Growl',**E_),['warm','mute'],1),
 ('growl-stac','핑거','핑거 · 재즈 베이스 스타카토 (실제 녹음)',lambda:sfz('growl-stac','JBass Stac',off=-12,nocorr=True,**PZ),['warm'],1),
 ('ms-finger','핑거','핑거 · 플루이드',lambda:('sf','ms',0,33),['warm','mute'],1),
 ('mk-finger','핑거','핑거 · 무징',lambda:gz('MusyngKite','electric_bass_finger','MK Finger',**GZ),['warm','mute'],1),
 ('fb-finger','핑거','핑거 · 팻보이',lambda:gz('FatBoy','electric_bass_finger','FB Finger',**GZ),['warm','mute'],1),
 ('tj-finger','핑거','핑거 (실제 녹음 · 길게 울림)',lambda:tj('Electric Bass',sec=6.0,fade=1.0,release=0.25),['warm','mute'],0),
 ('gu-finger','핑거','핑거 2 (실제 녹음 · 짧고 단단한)',lambda:('sf','gu',0,33),['warm','mute'],0),
 # ---- 피크
 ('pasta-spag','피크','피크 · 베이스 VI 라운드와운드 (실제 녹음)',lambda:sfz('pasta-spag','BassVI Round',**E_),['warm','mute'],1),
 ('pasta-ling','피크','피크 · 베이스 VI 브리지 픽업 (실제 녹음)',lambda:sfz('pasta-ling','BassVI Pick',**E_),['warm','mute'],1),
 ('pasta-tagl','피크','피크 뮤트 · 베이스 VI (실제 녹음)',lambda:sfz('pasta-tagl','BassVI Muted',**PZ),['warm'],1),
 ('ms-pick','피크','피크 · 플루이드',lambda:('sf','ms',0,34),['warm','mute'],1),
 ('mk-pick','피크','피크 · 무징',lambda:gz('MusyngKite','electric_bass_pick','MK Pick',**GZ),['warm','mute'],1),
 ('fb-pick','피크','피크 · 팻보이',lambda:gz('FatBoy','electric_bass_pick','FB Pick',**GZ),['warm','mute'],1),
 ('gu-pick','피크','피크 (실제 녹음)',lambda:('sf','gu',0,34),['warm','mute'],0),
 # ---- 프렛리스
 ('ms-fretless','프렛리스','프렛리스 · 플루이드',lambda:('sf','ms',0,35),['warm'],1),
 ('mk-fretless','프렛리스','프렛리스 · 무징',lambda:gz('MusyngKite','fretless_bass','MK Fretless',**GZ),['warm','mute'],1),
 ('fb-fretless','프렛리스','프렛리스 · 팻보이',lambda:gz('FatBoy','fretless_bass','FB Fretless',**GZ),['warm','mute'],1),
 ('gu-fretless','프렛리스','프렛리스 (실제 녹음)',lambda:('sf','gu',0,35),['warm','mute'],0),
 # ---- 슬랩
 ('ms-slap','슬랩','슬랩 · 플루이드',lambda:('sf','ms',0,36),['mute'],1),
 ('ms-pop','슬랩','슬랩 팝 · 플루이드',lambda:('sf','ms',0,37),['mute'],1),
 ('mk-slap1','슬랩','슬랩 1 · 무징',lambda:gz('MusyngKite','slap_bass_1','MK Slap1',**GZ),['mute'],1),
 ('mk-slap2','슬랩','슬랩 2 · 무징',lambda:gz('MusyngKite','slap_bass_2','MK Slap2',**GZ),['mute'],1),
 ('fb-slap1','슬랩','슬랩 1 · 팻보이',lambda:gz('FatBoy','slap_bass_1','FB Slap1',**GZ),['mute'],1),
 ('fb-slap2','슬랩','슬랩 2 · 팻보이',lambda:gz('FatBoy','slap_bass_2','FB Slap2',**GZ),['mute'],1),
 # ---- 어쿠스틱(콘트라베이스 손가락)
 ('smol-pizz','어쿠스틱·콘트라베이스','콘트라베이스 손가락 · 루브너 1958 (실제 녹음)',lambda:sfz('smol-pizz','Rubner Pizz',**PZ),['warm','mute'],1),
 ('meat-pizz','어쿠스틱·콘트라베이스','콘트라베이스 손가락 · 미트베이스 (실제 녹음)',lambda:sfz('meat-pizz','Meatbass Pizz',**PZ),['warm','mute'],1),
 ('vsco-pizz','어쿠스틱·콘트라베이스','콘트라베이스 손가락 · VSCO (실제 녹음)',lambda:sfz('vsco-pizz','VSCO Pizz',**PZ),['warm'],1),
 ('ms-ac','어쿠스틱·콘트라베이스','어쿠스틱 베이스 · 플루이드',lambda:('sf','ms',0,32),['warm'],1),
 ('mk-ac','어쿠스틱·콘트라베이스','어쿠스틱 베이스 · 무징',lambda:gz('MusyngKite','acoustic_bass','MK Acoustic',**GZ),['warm','mute'],1),
 ('fb-ac','어쿠스틱·콘트라베이스','어쿠스틱 베이스 · 팻보이',lambda:gz('FatBoy','acoustic_bass','FB Acoustic',**GZ),['warm','mute'],1),
 ('smol-arco','어쿠스틱·콘트라베이스','콘트라베이스 활 · 루브너 1958 (실제 녹음)',lambda:sfz('smol-arco','Rubner Arco',**AR),[],1),
 ('meat-arco','어쿠스틱·콘트라베이스','콘트라베이스 활 · 미트베이스 (실제 녹음)',lambda:sfz('meat-arco','Meatbass Arco',**AR),[],1),
 ('vsco-arco','어쿠스틱·콘트라베이스','콘트라베이스 활 · VSCO (실제 녹음)',lambda:sfz('vsco-arco','VSCO Arco',**AR),[],1),
 ('ms-contra','어쿠스틱·콘트라베이스','콘트라베이스 활 · 플루이드',lambda:('sf','ms',0,43),[],1),
 # ---- 신스
 ('ms-syn1','신스','신스 베이스 1 · 플루이드',lambda:('sf','ms',0,38),[],1),
 ('ms-syn2','신스','신스 베이스 2 · 플루이드',lambda:('sf','ms',0,39),[],1),
 ('ms-syn3','신스','신스 베이스 3 · 플루이드',lambda:('sf','ms',8,38),[],1),
 ('ms-syn4','신스','신스 베이스 4 · 플루이드',lambda:('sf','ms',8,39),[],1),
 ('mk-syn1','신스','신스 베이스 1 · 무징',lambda:gz('MusyngKite','synth_bass_1','MK Synth1',**GZ),[],1),
 ('mk-syn2','신스','신스 베이스 2 · 무징',lambda:gz('MusyngKite','synth_bass_2','MK Synth2',**GZ),[],1),
 ('fb-syn1','신스','신스 베이스 1 · 팻보이',lambda:gz('FatBoy','synth_bass_1','FB Synth1',**GZ),[],1),
 ('fb-syn2','신스','신스 베이스 2 · 팻보이',lambda:gz('FatBoy','synth_bass_2','FB Synth2',**GZ),[],1),
 ('gu-syn1','신스','신스 베이스 1 · GU',lambda:('sf','gu',0,38),[],1),
 ('gu-101','신스','신스 베이스 101 · GU',lambda:('sf','gu',1,38),[],1),
 ('gu-syn3','신스','신스 베이스 3 · GU',lambda:('sf','gu',8,38),[],1),
 ('gu-techno','신스','테크노 베이스 · GU',lambda:('sf','gu',11,38),[],1),
 ('gu-saw','신스','톱니 베이스 · GU',lambda:('sf','gu',12,38),[],1),
 ('gu-syn2','신스','신스 베이스 2 · GU',lambda:('sf','gu',0,39),[],1),
 ('gu-syn4','신스','신스 베이스 4 · GU',lambda:('sf','gu',8,39),[],1),
 ('gu-pulse','신스','펄스 베이스 · GU',lambda:('sf','gu',11,39),[],1),
]
VN={'warm':'둥글게','mute':'뮤트'}
GAIN=json.load(open('gains.json')) if os.path.exists('gains.json') else {}
only=sys.argv[1:] ;items=[];total=0
for idx,(sid,grp,name,fn,vars_,base) in enumerate(SETS):
    bank=10+idx;path='%s/%s.sf3'%(OUT,sid)
    if (not only or sid in only) or not os.path.exists(path):
        spec=fn();log=[]
        if spec[0]=='sf': NP,smpl=sf(*spec[1:])
        else: NP,smpl=notes_set(spec[1],spec[2],log,**spec[3])
        for v in vars_: mk.add_variant(NP,v,v)
        for k in range(len(NP['phdr'])): mk.gain_preset(NP,k,GAIN.get(str(3000+idx*8+k),0))
        mk.set_numbers(NP,bank);sec=mk.seconds(NP)
        q=int(os.environ.get("Q","3"))
        n=mk.write(NP,smpl,path,q=q,title=('Sooho Bass '+sid).encode())
        print('%-12s bank %d 프리셋 %d 샘플 %d %.0f초 → %dKB %s'%(sid,bank,len(NP['phdr']),len(NP['shdr']),sec,n//1024,' '.join(log)[:400]),flush=True)
    total+=os.path.getsize(path)
    if base: items.append([3000+idx*8,name,grp,sid])
    for k,v in enumerate(vars_): items.append([3000+idx*8+1+k,name.replace(' (실제 녹음)','').replace(' (실제 녹음 · 길게 울림)','').replace(' (실제 녹음 · 짧고 단단한)',' 2')+' · '+VN[v],grp,sid])
json.dump(items,open(OUT+'/list.json','w'),ensure_ascii=False)
print('소리',len(items),'묶음',len(SETS),'모두 %.1fMB'%(total/1048576))
