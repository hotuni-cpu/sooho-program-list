# 기타 소리 묶음 만들기 (guitar-more) — tools/bass-more/build.py 와 같은 방식. 번호 5000 + 묶음 순서×8 + 변형, 뱅크 62 + 묶음 순서, 프로그램 24 + 변형
import sys,os,json,re,base64,struct,math,subprocess,io,wave
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import mk,sfx,sf2lib,numpy as np
OUT='gout';os.makedirs(OUT,exist_ok=True)
def f0(data):
    raw=mk.ff_pcm(data,12000);a=np.frombuffer(raw,dtype='<i2').astype(np.float64)
    if len(a)<3000: return None
    pk=np.abs(a).max();st=int(np.argmax(np.abs(a)>pk*0.2));seg=a[st+1500:st+1500+9000]
    if len(seg)<4000: seg=a[st:st+9000]
    seg=seg-seg.mean();n=len(seg);F=np.fft.rfft(seg*np.hanning(n),4*n);ac=np.fft.irfft(np.abs(F)**2)[:n];ac/=ac[0]+1e-9
    lo,hi=int(12000/700),int(12000/20);r=ac[lo:hi];m=r.max();cand=[i for i in range(1,len(r)-1) if r[i]>r[i-1] and r[i]>=r[i+1] and r[i]>=0.8*m]
    if not cand: return None
    i=cand[0]+lo;y0,y1,y2=ac[i-1],ac[i],ac[i+1];d=0.5*(y0-y2)/(y0-2*y1+y2+1e-12);return 69+12*math.log2(12000/(i+d)/440)
def gleitz(font,name):
    s=open('gz/%s.%s.js'%(font,name)).read();d={}
    NN={'C':0,'Db':1,'D':2,'Eb':3,'E':4,'F':5,'Gb':6,'G':7,'Ab':8,'A':9,'Bb':10,'B':11}
    for m in re.finditer(r'"([A-G]b?)(\d)":\s*"data:audio/mp3;base64,([^"]+)"',s): d[12*(int(m.group(2))+1)+NN[m.group(1)]]=base64.b64decode(m.group(3))
    return d
def pick(d,lo=38,hi=90,step=3):
    ks=sorted(k for k in d if lo<=k<=hi);sel=[];last=-99
    for k in ks:
        if k-last>=step or k==ks[-1]: sel.append(k);last=k
    return {k:d[k] for k in sel}
def notes_set(name,d,log,off=None,**kw):
    """이름을 믿되, 묶음 전체가 옥타브째 다르게 적힌 것만 잰 값으로 옮긴다(낮은 음들로 잼 — 높은 음은 재기가 부정확)"""
    if off is None:
        diffs=sorted(12*round((p-k)/12) for k,p in ((k,f0(v)) for k,v in d.items() if k<=66) if p is not None);off=diffs[len(diffs)//2] if diffs else 0
    log.append('[옥타브 %+d]'%off)
    return mk.from_notes(name,{k+off:v for k,v in d.items()},**kw)
GU=None;MS=None
def sf(tag,bank,prog):
    global GU,MS
    if tag=='gu':
        GU=GU or sfx.load('gu/package/GeneralUser.sf2');return mk.extract(GU,bank,prog)
    MS=MS or sfx.load('ms/package/MuseScore_General_Lite.sf3.wasm');return mk.extract(MS,bank,prog)
man=json.load(open('sfz/manifest.json'))
def sfz(sid,name,**kw): return ('notes',name,{k:open(p,'rb').read() for k,p in man[sid]},kw)
def mix(a,b,name,**kw):
    d={}
    A=dict(man[a]);B=dict(man[b])
    for k in A:
        if k not in B: continue
        x=np.frombuffer(mk.ff_pcm(open(A[k],'rb').read(),44100),dtype='<i2').astype(np.float64);y=np.frombuffer(mk.ff_pcm(open(B[k],'rb').read(),44100),dtype='<i2').astype(np.float64)
        n=min(len(x),len(y));z=(x[:n]/max(1,np.abs(x).max())+y[:n]/max(1,np.abs(y).max()))*0.5;z=(z/max(1e-9,np.abs(z).max())*29000).astype('<i2')
        bio=io.BytesIO();w=wave.open(bio,'wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(44100);w.writeframes(z.tobytes());w.close();d[k]=bio.getvalue()
    return ('notes',name,d,kw)
def gz(font,nm,name,**kw): return ('notes',name,pick(gleitz(font,nm)),dict(kw,off=0))
def tj(dir_,name,**kw):
    N={'C':0,'Cs':1,'D':2,'Ds':3,'E':4,'F':5,'Fs':6,'G':7,'Gs':8,'A':9,'As':10,'B':11};d={}
    for f in os.listdir(dir_+'/package'):
        m=re.match(r'([A-G]s?)(\d)\.mp3',f)
        if m: d[12*(int(m.group(2))+1)+N[m.group(1)]]=open(dir_+'/package/'+f,'rb').read()
    return ('notes',name,pick(d,0,127,3),dict(kw,off=0))
R=dict(sr=32000,sec=5.0,fade=1.2,release=0.3);ST=dict(sr=32000,sec=1.6,fade=0.3,release=0.12);GZ=dict(sr=32000,sec=3.5,fade=0.4,release=0.25)
SETS=[
 # ---- 통기타
 ('shiny-ac','통기타','통기타 · 아치톱 마이크 녹음 (실제 녹음)',lambda:sfz('shiny-ac','Shiny Acoustic',**R),[]),
 ('disc-steel','통기타','통기타 · 마틴 스틸 (실제 녹음)',lambda:sfz('disc-steel','Martin Steel',off=0,**R),[]),
 ('tj-ac','통기타','통기타 · 스틸 2 (실제 녹음)',lambda:tj('tja','Acoustic Gtr',**R),[]),
 ('ms-steel','통기타','통기타 · 스틸 · 플루이드',lambda:('sf','ms',0,25),[]),
 ('mk-steel','통기타','통기타 · 스틸 · 무징',lambda:gz('MusyngKite','acoustic_guitar_steel','MK Steel',**GZ),[]),
 ('fb-steel','통기타','통기타 · 스틸 · 팻보이',lambda:gz('FatBoy','acoustic_guitar_steel','FB Steel',**GZ),[]),
 ('gu-steel','통기타','통기타 · 스틸 · GU',lambda:('sf','gu',0,25),[]),
 ('gu-12','통기타','통기타 · 12줄 · GU',lambda:('sf','gu',8,25),[]),
 # ---- 나일론
 ('tj-nylon','나일론','나일론 기타 (실제 녹음)',lambda:tj('tjn','Nylon Gtr',**R),[]),
 ('ms-nylon','나일론','나일론 · 플루이드',lambda:('sf','ms',0,24),[]),
 ('mk-nylon','나일론','나일론 · 무징',lambda:gz('MusyngKite','acoustic_guitar_nylon','MK Nylon',**GZ),[]),
 ('fb-nylon','나일론','나일론 · 팻보이',lambda:gz('FatBoy','acoustic_guitar_nylon','FB Nylon',**GZ),[]),
 # ---- 일렉 클린
 ('shiny-el','일렉 클린','클린 · 아치톱 픽업 (실제 녹음)',lambda:sfz('shiny-el','Shiny Electric',**R),['mute']),
 ('shiny-mix','일렉 클린','클린 · 아치톱 마이크+픽업 (실제 녹음)',lambda:mix('shiny-ac','shiny-el','Shiny Mix',**R),[]),
 ('emily','일렉 클린','클린 · 플랫와운드 에밀리 (실제 녹음)',lambda:sfz('emily','Emily',**R),['mute']),
 ('green-tw','일렉 클린','클린 · 초록 기타 (실제 녹음)',lambda:sfz('green-tw','Green Gtr',**R),['mute']),
 ('black-tw','일렉 클린','클린 · 검정 기타 (실제 녹음)',lambda:sfz('black-tw','Black Gtr',**R),['mute']),
 ('tj-el','일렉 클린','클린 · 일렉 3 (실제 녹음)',lambda:tj('tje','Electric Gtr',**R),['mute']),
 ('ms-clean','일렉 클린','클린 · 플루이드',lambda:('sf','ms',0,27),[]),
 ('mk-clean','일렉 클린','클린 · 무징',lambda:gz('MusyngKite','electric_guitar_clean','MK Clean',**GZ),[]),
 ('gu-clean','일렉 클린','클린 · GU',lambda:('sf','gu',0,27),[]),
 ('gu-chorus','일렉 클린','클린 코러스 · GU',lambda:('sf','gu',8,27),[]),
 # ---- 재즈
 ('ms-jazz','재즈','재즈 기타 · 플루이드',lambda:('sf','ms',0,26),[]),
 ('mk-jazz','재즈','재즈 기타 · 무징',lambda:gz('MusyngKite','electric_guitar_jazz','MK Jazz',**GZ),[]),
 ('gu-jazz','재즈','재즈 기타 · GU',lambda:('sf','gu',0,26),[]),
 # ---- 뮤트
 ('green-st','뮤트','스타카토 · 초록 기타 (실제 녹음)',lambda:sfz('green-st','Green Stac',**ST),[]),
 ('black-st','뮤트','스타카토 · 검정 기타 (실제 녹음)',lambda:sfz('black-st','Black Stac',**ST),[]),
 ('ms-mute','뮤트','팜뮤트 · 플루이드',lambda:('sf','ms',0,28),[]),
 ('mk-mute','뮤트','뮤트 · 무징',lambda:gz('MusyngKite','electric_guitar_muted','MK Muted',**GZ),[]),
 ('fb-mute','뮤트','뮤트 · 팻보이',lambda:gz('FatBoy','electric_guitar_muted','FB Muted',**GZ),[]),
 ('gu-funk','뮤트','펑크 기타 · GU',lambda:('sf','gu',8,28),[]),
 # ---- 메탈·드라이브
 ('ms-dist','메탈·드라이브','디스토션 · 플루이드',lambda:('sf','ms',0,30),['mute']),
 ('mk-dist','메탈·드라이브','디스토션 · 무징',lambda:gz('MusyngKite','distortion_guitar','MK Dist',**GZ),['mute']),
 ('fb-dist','메탈·드라이브','디스토션 · 팻보이',lambda:gz('FatBoy','distortion_guitar','FB Dist',**GZ),['mute']),
 ('gu-dist','메탈·드라이브','디스토션 · GU',lambda:('sf','gu',0,30),['mute']),
 ('ms-over','메탈·드라이브','오버드라이브 · 플루이드',lambda:('sf','ms',0,29),[]),
 ('mk-over','메탈·드라이브','오버드라이브 · 무징',lambda:gz('MusyngKite','overdriven_guitar','MK Over',**GZ),[]),
 ('fb-over','메탈·드라이브','오버드라이브 · 팻보이',lambda:gz('FatBoy','overdriven_guitar','FB Over',**GZ),[]),
 ('gu-over','메탈·드라이브','오버드라이브 · GU',lambda:('sf','gu',0,29),[]),
 ('gu-feed','메탈·드라이브','피드백 기타 · GU',lambda:('sf','gu',8,30),[]),
 ('ms-feed','메탈·드라이브','피드백 기타 · 플루이드',lambda:('sf','ms',8,30),[]),
]
only=sys.argv[1:];items=[];total=0
for idx,(sid,grp,name,fn,vars_) in enumerate(SETS):
    bank=62+idx;path='%s/%s.sf3'%(OUT,sid)
    if (not only or sid in only) or not os.path.exists(path):
        spec=fn();log=[]
        if spec[0]=='sf': NP,smpl=sf(*spec[1:])
        else: NP,smpl=notes_set(spec[1],spec[2],log,**spec[3])
        for v in vars_: mk.add_variant(NP,v,v)
        for k,r in enumerate(NP['phdr']): NP['phdr'][k]=r[:20]+struct.pack('<HH',24+k,bank)+r[24:]
        sec=mk.seconds(NP);n=mk.write(NP,smpl,path,q=int(os.environ.get('Q','4')),title=('Sooho Guitar '+sid).encode())
        print('%-11s bank %d 프리셋 %d 샘플 %d %.0f초 → %dKB %s'%(sid,bank,len(NP['phdr']),len(NP['shdr']),sec,n//1024,' '.join(log)[:80]),flush=True)
    total+=os.path.getsize(path)
    items.append([5000+idx*8,name,grp,sid])
    for k,v in enumerate(vars_): items.append([5000+idx*8+1+k,name.replace(' (실제 녹음)','')+(' · 팜뮤트' if grp=='메탈·드라이브' else ' · 뮤트'),'뮤트' if grp!='메탈·드라이브' else grp,sid])
json.dump(items,open(OUT+'/list.json','w'),ensure_ascii=False)
print('소리',len(items),'묶음',len(SETS),'모두 %.1fMB'%(total/1048576))
