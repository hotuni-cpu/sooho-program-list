"""발표 영상 제작 도구. 편마다 ep/eNN.py 대본만 쓴다. python3 eng.py eNN audio | shot t.. | part i n | info"""
import sys,os,math,re,hashlib,subprocess,difflib,json
import numpy as np
SR=44100; W,H,FPS=1920,1080,30; ROOT='/home/claude/vid/'
KON=['도','도♯','레','레♯','미','파','파♯','솔','솔♯','라','라♯','시']; OPEN=[0,64,59,55,50,45,40]
ko=lambda m:KON[m%12]
class St: t=0.0
V=[];M=[];BG=[];CAP=[];BIG=[];PH=[];BRD=[];CHR=[];LST=[];GRF=[]; END=0; META={}
def gap(d): St.t+=d
def now(): return St.t
def bg(n,dark=.42,off=0): BG.append((St.t,n,dark,off))
SUB=[(r'Am7','에이 마이너 세븐'),(r'Am','에이 마이너'),(r'Em','이 마이너'),(r'Dm','디 마이너'),(r'A7','에이 세븐'),(r'D7','디 세븐'),(r'E7','이 세븐'),(r'\bA\b(?=[ ,.가-힣]|$)','에이'),(r'\bF\b','에프'),(r'\bC\b','씨'),(r'\bG\b','지'),(r'\bD\b','디'),(r'\bE\b','이'),
 (r'14플랫','열네 번째 플랫'),(r'15플랫','열다섯 번째 플랫'),(r'17플랫','열일곱 번째 플랫'),(r'5플랫','다섯 번째 플랫'),(r'6플랫','여섯 번째 플랫'),(r'7플랫','일곱 번째 플랫'),(r'8플랫','여덟 번째 플랫'),(r'9플랫','아홉 번째 플랫'),(r'10플랫','열 번째 플랫'),(r'3플랫','세 번째 플랫'),(r'4플랫','네 번째 플랫'),(r'12플랫','열두 번째 플랫'),(r'1번 줄','일번 줄'),(r'2번 줄','이번 줄'),(r'3번 줄','삼번 줄'),(r'4번 줄','사번 줄'),(r'6번 줄','육번 줄')]
NF={1:'첫 번째',2:'두 번째',11:'열한 번째',13:'열세 번째',16:'열여섯 번째',18:'열여덟 번째',19:'열아홉 번째',20:'스무 번째'}
def spoken(s):
    s=re.sub(r'(?<!\d)(1|2|11|13|16|18|19|20)플랫',lambda m:NF[int(m[1])]+' 플랫',s)
    def nm(m):
        r={'A':'에이','B':'비','C':'씨','D':'디','E':'이','F':'에프','G':'지'}[m[1]]+{'♯':' 샵','♭':' 플랫','':''}[m[2]]
        return r+{'m':' 마이너','m7':' 마이너 세븐','7':' 세븐','maj7':' 메이저 세븐','dim':' 디미니시','':''}[m[3]]
    s=re.sub(r'(?<![A-Za-z])([A-G])([♯♭]?)(maj7|m7|dim|m|7|)(?![A-Za-z0-9])',nm,s)
    s=re.sub(r'(?<![A-Za-z])(Am7|Am|Em|Dm|A7|D7|E7)(?![A-Za-z0-9])',lambda m:dict((a,b) for a,b in SUB[:7])[m[1]],s)
    s=re.sub(r'(?<![A-Za-z])([ACDEFG])(?![A-Za-z0-9])',lambda m:{'A':'에이','C':'씨','D':'디','E':'이','F':'에프','G':'지'}[m[1]],s)
    for a,b in SUB[13:]: s=s.replace(a,b)
    return re.sub(r'마이너(은|과|으로|을|이)(?![가-힣])',lambda m:'마이너'+{'은':'는','과':'와','으로':'로','을':'를','이':'가'}[m[1]],s)
VC=ROOT+'cache/best.json'; best=json.load(open(VC)) if os.path.exists(VC) else {}
def voice(s):
    """세 번까지 다르게 읽혀 보고, 받아 적은 글이 대본과 가장 가까운 것을 쓴다"""
    import tts
    w=re.sub(r'\W','',s)
    if s in best: sp,st,_=best[s]; return tts.say(s,9,sp,st)
    top=None
    for sp,st in ((.98,12),(.95,14),(1.01,16),(.93,10)):
        x,r=tts.say(s,9,sp,st); q=difflib.SequenceMatcher(None,re.sub(r'\W','',tts.hear(x,r)),w).ratio()
        if top is None or q>top[0]: top=(q,sp,st)
        if q>.92: break
    best.update({k:v for k,v in (json.load(open(VC)) if os.path.exists(VC) else {}).items() if k not in best}); best[s]=(top[1],top[2],round(top[0],3)); open(VC+str(os.getpid()),'w').write(json.dumps(best,ensure_ascii=False)); os.replace(VC+str(os.getpid()),VC); return tts.say(s,9,top[1],top[2])
def say(s,v=None,after=.36):
    x,r=voice(spoken(v or s)); on=np.flatnonzero(np.abs(x)>.012); x=x[max(0,on[0]-900):on[-1]+2500]
    V.append((St.t,x)); d=len(x)/r; CAP.append((St.t,St.t+d+.15,s)); t=St.t; St.t+=d+after; return t
def big(txt,t0,t1,size=150,pos='c'): BIG.append((t0,t1,txt,pos,size))
def point(n,head,line,s,after=1.0,size=128):
    t=St.t; big(f'{n}. {head}\n{line}',t-.4,0,size); say(s,after=after); BIG[-1]=(t-.4,St.t-.1)+BIG[-1][2:]
CH={'Am':[45,52,57,60],'F':[41,48,53,57],'C':[48,52,55,60],'G':[43,50,55,59],'Em':[40,47,52,55],'Dm':[50,53,57,62],'D':[50,54,57,62],'A7':[45,52,55,61],'D7':[50,54,57,60],'E7':[40,47,50,56],'G3':[43,50,55,59],'C3':[48,52,55,60],'D3':[50,54,57,62],'Bm':[47,54,59,62],'A':[45,52,57,61],'Dm7':[50,57,60,65],'G7':[43,53,59,62],'Cmaj7':[48,55,59,64],'Am7':[45,52,55,60],'F♯7':[42,52,58,61],'E':[40,47,52,56],'F♯m':[42,49,54,57],'B7':[47,51,57,59],'Fmaj7':[41,48,52,57],'Em7':[40,47,50,55],'Gm':[43,50,55,58],'Cm':[48,51,55,60],'Fm':[41,48,53,56],'B♭':[46,53,58,62],'E♭':[51,55,58,63],'A♭':[44,51,56,60],'C♯m':[49,52,56,61],'B':[47,54,59,63],'Gm7':[43,53,58,62],'C7':[48,52,58,60],'F7':[41,51,57,60],'Bm7':[47,54,57,62],'Gmaj7':[43,50,54,59],'Dmaj7':[50,57,61,66],'Cm7':[48,55,58,63],'F♯m7':[42,52,57,61],'G♯dim':[44,50,53,59]}
MUTE=set()
BPM={'ballad':72,'blues':84,'waltz':84,'rock':92,'jazz':112,'bossa':120,'funk':96,'country':100,'six8':63,'reggae':76}; MET={'waltz':3}
def back(t0,bt,style,chords,vol=1):
    mu=set(MUTE); P=lambda k,*a:None if k in mu else M.append((k,*a,None))
    D=lambda n,t,v:P('drum',n,t,.2,int(v*vol)); B=lambda n,t,d,v:P('bass',n,t,d,int(v*vol)); K=lambda n,t,d,v:P('comp',n,t,d,int(v*vol)); me=MET.get(style,4)
    for i,c in enumerate(chords):
        if not c: continue
        n=CH[c]; t=t0+i*me*bt; r=n[0]-12 if n[0]-12>=28 else n[0]
        if style=='blues':
            for k in range(4):
                D([36,38][k%2],t+k*bt,50 if k%2 else 62); D(42,t+k*bt,46); D(42,t+(k+2/3)*bt,34); B(r,t+k*bt,bt*.6,74); B(r+(7 if k<2 else 9),t+(k+2/3)*bt,bt*.3,58)
                if k%2: [K(m,t+k*bt+j*.008,bt*.35,46) for j,m in enumerate(n[1:])]
        elif style=='waltz':
            B(r,t,bt*2.8,70); D(36,t,46); [ (D(37,t+k*bt,28),D(42,t+k*bt,34)) for k in (1,2)]; [K(m,t+k*bt+j*.03,bt*1.6,46) for k in (0,1,2) for j,m in enumerate(n[1:] if k else n)]
        elif style=='jazz':
            nx=CH[chords[i+1]][0] if i+1<len(chords) and chords[i+1] else n[0]; nx=nx-12 if nx-12>=28 else nx; th=3 if 'm' in c and 'maj' not in c else 4
            for k,m in enumerate((r,r+th,r+7,nx-1 if nx!=r else r+9)): B(m,t+k*bt,bt*.85,70)
            for k in (0,1,5/3,2,3,11/3): D(51,t+k*bt,40 if k%1==0 else 30)
            for k in (1,3): D(44,t+k*bt,34)
            for k,d in ((0,1.2),(5/3,.5)): [K(m,t+k*bt+j*.006,bt*d,44) for j,m in enumerate(n[1:])]
        elif style=='bossa':
            for k,m,d in ((0,r,1.4),(1.5,r+7,.45),(2,r+7,1.4),(3.5,r,.45)): B(m,t+k*bt,bt*d,68)
            for k in range(8): D(42,t+k*bt/2,32 if k%2==0 else 24)
            for k in ((0,1.5,3) if i%2==0 else (1,2.5)): D(37,t+k*bt,44)
            for k in (0,2): D(36,t+k*bt,42)
            for k in ((0,1.5,3) if i%2==0 else (.5,2,3.5)): [K(m,t+k*bt+j*.005,bt*.8,44) for j,m in enumerate(n[1:])]
        elif style=='funk':
            for k in range(16): D(42,t+k*bt/4,44 if k%4==0 else 26 if k%2 else 34)
            for k in (0,.75,2.5): D(36,t+k*bt,62)
            for k in (1,3): D(38,t+k*bt,60)
            for k,m,d in ((0,r,.4),(.75,r,.2),(1.5,r+12,.2),(2.5,r,.35),(3.5,r+10,.2),(3.75,r+12,.2)): B(m,t+k*bt,bt*d,74)
            for k in (1.5,1.75,3.25): [K(m,t+k*bt+j*.003,.09,46) for j,m in enumerate(n[1:])]
        elif style=='country':
            B(r,t,bt*.8,72); B(r+7 if r<36 else r-5,t+2*bt,bt*.8,66); D(36,t,48); D(36,t+2*bt,44)
            for k in range(8): D(38,t+k*bt/2,34 if k%4==2 else 17)
            for k in (1,1.5,3,3.5): [K(m,t+k*bt+j*.007,bt*.42,48 if k%1==0 else 38) for j,m in enumerate(n[1:])]
        elif style=='six8':
            for k in range(4):
                for q in range(3): K(n[[0,1,2,3,2,1][(k*3+q)%6]],t+(k+q/3)*bt,bt*1.1,50 if q==0 else 42); D(42,t+(k+q/3)*bt,40 if q==0 else 26)
                D([36,38][k%2],t+k*bt,54 if k%2==0 else 46)
            D(36,t+(1+2/3)*bt,40); B(r,t,bt*1.6,74); B(r+7 if r<34 else r-5,t+(1+2/3)*bt,bt*.3,54); B(r,t+2*bt,bt*1.8,66)
        elif style=='reggae':
            for k in range(8): D(42,t+k*bt/2,40 if k%2 else 28)
            D(36,t+2*bt,66); D(37,t+2*bt,50)
            for k in (.5,1.5,2.5,3.5): [K(m,t+k*bt+j*.004,bt*.16,54) for j,m in enumerate(n[1:])]
            for k,m,d in ((0,r,.8),(1.5,r+7 if r<36 else r-5,.4),(2,r,.8),(3,r,.35),(3.5,r+7 if r<36 else r-5,.4)): B(m,t+k*bt,bt*d,78)
        elif style=='rock':
            for k in range(8): D(42,t+k*bt/2,44 if k%2==0 else 34); B(r,t+k*bt/2,bt*.45,68 if k%4==0 else 58)
            for k in (0,2.5): D(36,t+k*bt,64)
            for k in (1,3): D(38,t+k*bt,58)
            for k in (0,1.5,2.5): [K(m,t+k*bt+j*.01,bt*1.0,44) for j,m in enumerate(n)]
        else:
            D(36,t,55); D(37,t+2*bt,40); B(r,t,bt*1.9,72); B(r,t+2*bt,bt*1.9,60)
            for k in range(8): K(n[[0,1,2,3,2,1,2,3][k]],t+k*bt/2,bt*1.6,50 if k else 58); D(42,t+k*bt/2,34 if k%2 else 40)
def bar(s,syl='',hot=()):
    """'1.5/1 -/.5 3.7/2b2v' : 줄.프렛/박+주법. b2 벤딩(반음 둘) r2 벤딩했다 내리기 p2 미리 올렸다 내리기 v 비브라토 <2 아래서 미끄러져 들어오기 *  강조색"""
    o=[]; j=0
    for w in s.split():
        p,q=w.split('/'); mm=re.match(r'([\d.]+)(.*)',q); b=float(mm[1]); f=mm[2]
        if p=='-': o.append(None if False else dict(b=b)); continue
        ps=p.split('+')
        for q in ps[:-1]: a,z=map(int,q.split('.')); o.append(dict(b=b,adv=0,s=a,f=z,m=OPEN[a]+z,bend=0,rel=0,pre=0,sl=2 if '<' in f else 0,vib=('V' if 'V' in f else 'q' if 'q' in f else 'v' if 'v' in f else ''),rep=2 if 'R' in f else 0,loud=1.3 if '!' in f else .5 if '_' in f else 1,ham='h' in f,tap='T' in f,pm='m' in f,alt='@' in f,hot='*' in f or '@' in f,syl=''))
        st,fr=map(int,ps[-1].split('.')); g=lambda k:(int(re.search(re.escape(k)+r'(\d+)',f)[1]) if re.search(re.escape(k)+r'(\d+)',f) else 0)
        o.append(dict(b=b,s=st,f=fr,m=OPEN[st]+fr,bend=g('b'),rel=g('r'),pre=g('p'),sl=g('<'),vib=('V' if 'V' in f else 'q' if 'q' in f else 'v' if 'v' in f else ''),rep=2 if 'R' in f else 0,loud=1.3 if '!' in f else .5 if '_' in f else 1,ham='h' in f,tap='T' in f,pm='m' in f,alt='@' in f,hot='*' in f or '@' in f or j in hot,syl=syl[j] if j<len(syl) else '')); j+=1
    return o
def curve(n,u,d):
    """음이 시작하고 u초 뒤의 높이(반음)"""
    k=0.0; ss=lambda a,b:np.clip((u-a)/(b-a),0,1)**2*(3-2*np.clip((u-a)/(b-a),0,1))
    if n['bend']: k=k+n['bend']*ss(.07,.07+n.get('slow',min(.3,d*.4)))
    if n['rel']: k=k+n['rel']*(ss(.06,.06+min(.26,d*.28))-ss(d*.52,d*.52+min(.26,d*.28)))
    if n['pre']: k=k+n['pre']*(1-ss(min(.3,d*.3),min(.3,d*.3)+min(.32,d*.35)))
    if n['sl']: k=k-n['sl']*(1-ss(.0,.13))
    if n['rep']: k=k+2*np.sin(np.pi*np.clip(u/d,0,1)*3)**2
    if n['vib']: a=.22 if not n['bend'] else .5; w,hz={'V':(.8,3.8),'q':(.22,7.8)}.get(n['vib'],(.38,5.3)); k=k+w*np.clip((u-a)/.35,0,1)*np.sin(2*np.pi*hz*(u-a))*(u>a)
    return k
def play(bars,style='ballad',chords=None,labels=None,title='',keep=1.0,view='phrase',marks=(),lo=3,hi=10,bpm=None,tone='lead',vol=1.0,nums=False,bv=1,lead=True,pre=.3,dyn=None,fx=None):
    if isinstance(bars[0],dict): bars=[bars]
    bt=60/(bpm or BPM[style]); me=MET.get(style,4); t0=St.t+pre; n=len(bars); one=n==1; L=max(me,math.ceil(sum(x.get('adv',x['b']) for x in bars[0])/me-.02)*me) if one else me; tot=L if one else n*me
    if chords: back(t0,bt,style,chords,bv)
    out=[]
    for i,bb in enumerate(bars):
        t=t0+i*me*bt
        for x in bb:
            if 'm' in x:
                y=dict(x,t=t,d=x['b']*bt,i=i,fx=fx); out.append(y)
                if lead: M.append(('over' if x['alt'] else tone,x['m'],t,x['b']*bt*.97,min(127,int(92*vol*x['loud']*(dyn[i] if dyn else 1))),y))
            t+=x.get('adv',x['b'])*bt
    if not marks and view!='phrase': marks=[(q[0],q[1],ko(OPEN[q[0]]+q[1]),'d') for q in dict.fromkeys((x['s'],x['f']) for x in out)]
    PH.append(dict(ch=chords,t0=t0-pre,t1=t0+tot*bt+keep,beg=t0,bt=bt,me=L if one else me,n=n,notes=out,labels=labels or (['']*n),title=title,view=view,marks=list(marks),lo=lo,hi=hi,nums=nums)); St.t=t0+tot*bt+.3; return t0
def board(t0,t1,marks,lo=3,hi=10,barre=None,title=''): BRD.append(dict(t0=t0,t1=t1,marks=list(marks),lo=lo,hi=hi,barre=barre,title=title))
def strum(notes,d=2.2,vel=74,gapd=.035,tone='comp'):
    for j,m in enumerate(notes): M.append((tone,m,St.t+j*gapd,d,vel,None))
    St.t+=d
def chairs(t0,t1,ch,ns,who=None): CHR.append((t0,t1,ch,ns,who))
def lst(items,t1,title=''): LST.append((items,t1,title))
def graph(t0,t1,pts,labs,title='',run=None): GRF.append((t0,t1,pts,labs,title,run))
def intro(b,dark,nth,line,title,size=170):
    bg(b,dark); gap(.8); t=now(); say(f'안녕하세요. {nth} 번째 시간입니다.'); say(line); big(title,t-.5,now(),size)
def recap(b,items,dark=.35):
    bg(b,dark); say('정리하겠습니다.',after=.25); q=[]
    for i,x in enumerate(items): q.append((now(),x)); say(x+'.',after=.7 if i==len(items)-1 else .36)
    lst(q,now(),'오늘의 이야기')
def S(txt,b=None,dark=.42):
    if b: bg(b,dark)
    for x in txt.split('|'): say(x.strip())
def pt(b,n,head,line,s,size=126,dark=.47): bg(b,dark); point(n,head,line,s,size=size)
def pl(b,bars,chords,labels=None,keep=1.9,style='ballad',**k):
    if b: bg(b,.42)
    B=[bar(x) for x in bars.split(';')]; C=chords.split(); C=[None if c=='-' else c for c in C]; f=[x['f'] for q in B for x in q if 'm' in x] or [5,8]; lo,hi=min(f)-1,max(f)+1; lo=max(0,lo)
    while hi-lo<7: lo,hi=max(0,lo-1),hi+1
    L=labels.split('|') if labels is not None else [c or '' for c in C]; L=[x.strip() for x in L]+['']*(len(B)-len(L)); k={'view':'both','lo':lo,'hi':hi,'tone':'over','vol':.85,**k}
    return play(B,style=style,chords=C,labels=L,keep=keep,**k)
def end(b,txt,nxt,dark=.42): bg(b,dark); S(txt); say(nxt,after=.8)
def finish(extra=1.6): global END; gap(extra); END=St.t
def load(name):
    global END
    src=open(ROOT+f'ep/{name}.py',encoding='utf8').read(); g=dict(globals()); exec(compile(src,name,'exec'),g); END=St.t+1.4
    if 'META' in g: META.update(g['META'])
# ---------- 소리 ----------
FONT={'lead':('mk-clean.sf3',.55),'over':('mk-over.sf3',.42),'comp':('gu-steel.sf3',.40*.75),'bass':('fb-finger.sf3',.5*.75),'drum':('09.sf3',.42*.75)}
def audio(name):
    import soundfile as sf,tinysoundfont as tsf
    syn={};cache={};N=int(END*SR)+10; mix=np.zeros((N,2),np.float32); ref={}
    if any(x[0]=='over' for x in M) and not os.path.exists(ROOT+'mk-over.sf3'): import base64; open(ROOT+'mk-over.sf3','wb').write(base64.b64decode(open('/home/claude/sooho-program-list/guitar-more/mk-over.txt').read()))
    def note(k,m,v,d):
        if k not in syn:
            s=tsf.Synth(samplerate=SR,gain=-6); i=s.sfload(ROOT+FONT[k][0]); b,p=next((b,p) for b in range(129) for p in range(128) if s.sfpreset_name(i,b,p)); s.program_select(9 if k=='drum' else 0,i,33-32+p if k=='bass' else p and p,p,k=='drum') if False else s.program_select(9 if k=='drum' else 0,i,b,p+(1 if k=='bass' else 0),k=='drum'); syn[k]=s
        q=(k,m,v,round(d,2)); s=syn[k]; ch=9 if k=='drum' else 0
        if q not in cache:
            s.noteon(ch,m,v); a=np.frombuffer(bytes(s.generate(int((1.2 if k=='drum' else d)*SR))),np.float32).reshape(-1,2).copy(); s.noteoff(ch,m); r=np.frombuffer(bytes(s.generate(int(.35*SR))),np.float32).reshape(-1,2).copy(); r*=np.linspace(1,0,len(r))[:,None]; s.sounds_off(ch) if hasattr(s,'sounds_off') else None; s.generate(4096); cache[q]=np.vstack([a,r])
        return cache[q]
    ren=[]
    for k,m,t,d,v,n in M:
        if n and any(n[z] for z in ('bend','rel','pre','sl','vib','rep')):
            a=note(k,m,v,d*1.35+.5); u=np.arange(int((d+.18)*SR))/SR; pos=np.cumsum(2**(curve(n,u,d)/12)); pos=pos[pos<len(a)-2]; i=pos.astype(int); f=(pos-i)[:,None]; x=a[i]*(1-f)+a[i+1]*f; e=np.clip((d+.16-u[:len(x)])/.14,0,1)[:,None]; x=x*e
        else:
            x=note(k,m,v,d)
            if n and n['ham']: x=x[int(.07*SR):].copy(); x[:600]*=np.linspace(0,1,600)[:,None]; x*=.85
        if n and n.get('fx'):
            from scipy.signal import butter,sosfilt,fftconvolve
            if n['fx']=='dark': x=sosfilt(butter(2,650,'low',fs=SR,output='sos'),x,axis=0).astype(np.float32)
            else:
                z=np.zeros((len(x)+int(1.9*SR),2),np.float32); z[:len(x)]=x
                if n['fx']=='echo':
                    for q,a in ((1,.42),(2,.2),(3,.09)): i=int(q*.417*SR); z[i:i+len(x)]+=x*a
                else:
                    e=np.random.default_rng(3).normal(size=(int(1.7*SR),2))*np.exp(-np.arange(int(1.7*SR))/SR*3.6)[:,None]; e/=np.sqrt((e**2).sum(0)); z+=.42*fftconvolve(z,e,axes=0)[:len(z)].astype(np.float32)
                x=z
        ren.append((k,t,x))
    for k,_,x in ren: ref[k]=max(ref.get(k,0),float(np.abs(x).max()))
    for k,t,x in ren: i=int(t*SR); x=x[:N-i]*(FONT[k][1]/ref[k]*.8); mix[i:i+len(x)]+=x
    for t,x in V: i=int(t*SR); x=x/np.abs(x).max()*.6; x=x[:N-i]; mix[i:i+len(x)]+=x[:,None]
    p=float(np.abs(mix).max()); mix*=min(1,.89/p); sf.write(ROOT+f'ep/{name}.wav',mix,SR); print(name,'길이',round(END,1),'소리 최대',round(p,2)); 
    for s,(a,b,q) in sorted(best.items(),key=lambda z:z[1][2]):
        if q<.82 and any(spoken(c[2])==s for c in CAP): print('  발음 확인',q,s)
# ---------- 그림 ----------
def draw_setup():
    global cairo,cv2,WHITE,INK,LIME,HOT,grad,fcache; import cairocffi as cairo,cv2; cv2.setNumThreads(1)
    c=lambda h:tuple(int(h[i:i+2],16)/255 for i in(1,3,5)); WHITE,INK,LIME,HOT=map(c,('#ffffff','#10140a','#b9e04b','#ff6a3d'))
    yy=np.linspace(0,1,H)[:,None]; grad=np.ones((H,W),np.float32)*(1-.55*np.clip((yy-.68)/.32,0,1)-.25*np.clip((.2-yy)/.2,0,1))
def font(c,sz,w='Black'): c.select_font_face('Noto Sans CJK KR'+(' Black' if w=='Black' else ''),cairo.FONT_SLANT_NORMAL,cairo.FONT_WEIGHT_BOLD); c.set_font_size(sz)
def text(c,s,x,y,sz,col,al='c',w='Black',a=1): font(c,sz,w); e=c.text_extents(s); c.move_to(x-{'c':e[4]/2,'l':0,'r':e[4]}[al],y); c.set_source_rgba(*col,a); c.show_text(s); return e[4]
def rr(c,x,y,w,h,r): c.new_path(); r=min(r,w/2,h/2); [c.arc(X,Y,r,a*math.pi/2,(a+1)*math.pi/2) for X,Y,a in ((x+w-r,y+r,-1),(x+w-r,y+h-r,0),(x+r,y+h-r,1),(x+r,y+r,2))]; c.close_path()
def dot(c,x,y,r,col,a=1): c.set_source_rgba(*col,a); c.new_path(); c.arc(x,y,r,0,7); c.fill()
class Clip:
    def __init__(s,nm,dk,off):
        s.nm=nm; s.lut=(grad*min(1,1.06-dk)*255).astype(np.uint8)[:,:,None].repeat(3,2); s.i=-1
        if nm[0]=='p': a=cv2.imread(ROOT+f'src/{nm}.jpg'); h,w=a.shape[:2]; k=max(2150/w,1210/h); s.img=cv2.resize(a,None,fx=k,fy=k,interpolation=cv2.INTER_AREA if k<1 else cv2.INTER_CUBIC)
        else: s.cap=cv2.VideoCapture(ROOT+f'src/{nm[1:]}-1080.mp4'); s.fps=s.cap.get(5); s.off=int(off*s.fps); s.last=None
    def get(s,t,d):
        if s.nm[0]=='p':
            h,w=s.img.shape[:2]; q=min(1,t/max(d,1)); cw=2150*(1-.10*q)*.985; ch=cw*9/16; y0=(h-ch)*(.45 if h>w*.9 else .5); x0=(w-cw)*(.35+.3*q); f=cv2.warpAffine(s.img,np.float32([[W/cw,0,-x0*W/cw],[0,H/ch,-y0*H/ch]]),(W,H))
        else:
            want=int(t*s.fps*.62)
            if s.last is None: s.cap.set(1,(s.off+want)%max(1,int(s.cap.get(7)))) ; s.i=want-1
            while s.i<want:
                ok=s.cap.grab(); s.i+=1
                if not ok: s.cap.set(1,0); s.cap.grab()
                if s.i>=want: _,z=s.cap.retrieve(); s.last=z if z.shape[:2]==(H,W) else cv2.resize(z,(W,H))
            f=s.last
        return cv2.multiply(f,s.lut,scale=1/255)
fade=lambda t,a,b,i=.3,o=.3:max(0,min(1,(t-a)/i,(b-t)/o))
def drawphrase(c,p,t,R):
    if p['n']>4:
        g=max(0,min(p['n']-1,int((t-p['beg'])/(p['me']*p['bt']))))//4*4; q=dict(p,n=min(4,p['n']-g),labels=p['labels'][g:g+4],beg=p['beg']+g*p['me']*p['bt'],rng=p['notes'],notes=[dict(x,i=x['i']-g) for x in p['notes'] if g<=x['i']<g+4]); return drawphrase(c,q,t,R)
    x0,y0,w0,h0=R; n=p['n']; a=fade(t,p['t0'],p['t1']); g=20 if n>4 else 24; w=(w0-(n-1)*g)/n; bt=p['bt']; L=p['me']*bt; ns=p['notes']; ms=[x['m']+max(x['bend'],x['rel'],x['pre'],x['rep']) for x in p.get('rng',ns)]+[x['m'] for x in p.get('rng',ns)] or [60]; lo,hi=min(ms),max(ms); 
    if hi-lo<9: q=(9-(hi-lo))/2; lo-=q; hi+=q
    small=n>1; has=any(p['labels']); top=y0+(100 if has else 62)*(h0/440)+(30 if any(x['syl'] for x in ns) else 0); bot=y0+h0-(66 if p['nums'] else 52)*(h0/440)-10; hh=min(66 if n==1 else 52,h0*.15); Y=lambda m:bot-hh/2-(m-lo)/(hi-lo)*max(20,bot-top-hh)
    if p['title']: text(c,p['title'],W/2,y0-46,50,LIME,'c','Black',a)
    for i in range(n):
        x=x0+i*(w+g); beg=p['beg']+i*L; on=beg<=t<beg+L; c.set_source_rgba(*INK,(.66 if on else .5)*a); rr(c,x,y0,w,h0,30); c.fill(); pad=min(24,w*.06); X=lambda s:x+pad+(s-beg)/L*(w-2*pad)
        for k in range(p['me']+1): c.set_source_rgba(1,1,1,.09*a); c.rectangle(X(beg+k*bt)-1,y0+26,2,h0-52); c.fill()
        if p['nums']: [text(c,str(k%4+1) if p['me']!=3 else str(k+1),X(beg+(k+.0)*bt)+12,y0+h0-16,30,LIME if beg+k*bt<=t<beg+(k+1)*bt else WHITE,'c','Bold',a*.9) for k in range(p['me'])]
        if on and small: c.set_source_rgba(*LIME,a); c.set_line_width(5); rr(c,x,y0,w,h0,30); c.stroke()
        if p['labels'][i]: text(c,p['labels'][i],x+24,y0+56*(h0/440)**.5,44 if n<=4 else 34,LIME if on else WHITE,'l','Black',a)
    for i in range(n):
        x=x0+i*(w+g); beg=p['beg']+i*L; on=beg<=t<beg+L; pad=min(24,w*.06); X=lambda s:x+pad+(s-beg)/L*(w-2*pad)
        for z in ns:
            if z['i']!=i or t<z['t']: continue
            d=z['d']; e=min(t-z['t'],d); xa=X(z['t'])+3; xb=X(z['t']+d)-4; xe=xa+(xb-xa)*e/d; r=min(hh/2,(xb-xa)/2); c.set_source_rgba(*(HOT if z['hot'] else LIME),a*(1 if t<z['t']+d else .86)); mv=z['bend'] or z['rel'] or z['pre'] or z['sl'] or z['vib'] or z['rep']
            if not mv: rr(c,xa,Y(z['m'])-hh/2,max(xe-xa,2*r*.9),hh,r); c.fill()
            else:
                u=np.linspace(0,max(e,.02),max(3,int(e/.02))); va=.5 if z['bend'] else .22; vz={'V':1.3,'q':.5}.get(z['vib'],.75)*np.clip((u-va)/.35,0,1)*np.sin(2*np.pi*(2.6 if n<3 else 1.9)*{'V':.75,'q':1.7}.get(z['vib'],1)*(u-va))*(u>va) if z['vib'] else 0*u; ys=[Y(z['m']+q) for q in curve(dict(z,vib=0),u,d)+vz]; xs=xa+r+(xb-xa-2*r)*u/d; c.set_line_width(2*r*(.46 if z['vib'] else .8)); ys=[Y(z['m'])+(v-Y(z['m'])) for v in ys]; c.set_line_cap(cairo.LINE_CAP_ROUND); c.set_line_join(cairo.LINE_JOIN_ROUND); c.new_path(); c.move_to(xs[0],ys[0]); [c.line_to(q,v) for q,v in zip(xs[1:],ys[1:])]; c.stroke()
            if z['syl']:
                fw=xb-xa
                if fw>=64 and not mv:
                    if xe-xa>46: text(c,z['syl'],xa+(fw/2 if fw<180 else 40),Y(z['m'])+15,44 if n==1 else 38,INK,'c','Black',a)
                else: text(c,z['syl'],(xa+min(xb,xa+60))/2,Y(z['m'])-hh/2-12,40,WHITE,'c','Black',a)
        if on: q=X(t); c.set_source_rgba(1,1,1,.5*a); c.rectangle(q-1.5,y0+20,3,h0-40); c.fill()
MK={'l':None,'h':None,'w':None,'d':None}
def drawboard(c,R,lo,hi,marks,t,a,notes=(),barre=None,title=''):
    x0,y0,w0,h0=R; n=hi-lo+1; lx=x0+78; fw=(x0+w0-22-lx)/n; sp=(h0-82)/5; X=lambda f:lx+(f-lo+.5)*fw; Y=lambda s:y0+34+(s-1)*sp
    if title: text(c,title,W/2,y0-34,50,LIME,'c','Black',a)
    c.set_source_rgba(.13,.075,.045,.9*a); rr(c,x0,y0,w0,h0,28); c.fill()
    for f in range(lo,hi+2): c.set_source_rgba(.72,.69,.62,a); c.rectangle(lx+(f-lo)*fw-2.5,y0+20,5,h0-64); c.fill()
    for f in (3,5,7,9,15,17): 
        if lo<=f<=hi: dot(c,X(f),Y(3.5),11,(.85,.81,.72),.4*a)
    if lo<=12<=hi: [dot(c,X(12),Y(q),11,(.85,.81,.72),.4*a) for q in (2.5,4.5)]
    act=[z for z in notes if z['t']<=t<z['t']+z['d']]; bent={}
    for z in act:
        k=float(curve(z,np.array([t-z['t']]),z['d'])[0]) if (z['bend'] or z['rel'] or z['pre'] or z['vib'] or z['rep']) else 0; bent[z['s']]=(z['f'],k*sp*.36)
    for s in range(1,7):
        c.set_source_rgba(.9,.87,.8,a); c.set_line_width(2+s*.7); c.new_path(); c.move_to(lx,Y(s))
        if s in bent: c.line_to(X(bent[s][0]),Y(s)+bent[s][1])
        c.line_to(x0+w0,Y(s)); c.stroke(); text(c,str(s),x0+40,Y(s)+11,30,WHITE,'c','Bold',.8*a)
    for f in range(lo,hi+1): text(c,str(f),X(f),y0+h0-14,28,WHITE,'c','Bold',.75*a)
    if barre: c.set_source_rgba(*LIME,.28*a); rr(c,X(barre)-36,Y(1)-32,72,sp*5+64,36); c.fill()
    r=min(34,sp*.43)
    for q in marks:
        s,f,l,k=q[:4]; ta=q[4] if len(q)>4 else -1e9; aa=a*max(0,min(1,(t-ta)/.25)); 
        if aa<=0: continue
        if k=='h': c.set_source_rgba(*LIME,aa); c.set_line_width(4); c.new_path(); c.arc(X(f),Y(s),r-2,0,7); c.stroke(); text(c,l,X(f),Y(s)+r*.38,r*1.05,LIME,'c','Black',aa)
        else: dot(c,X(f),Y(s),r,{'l':LIME,'o':HOT,'d':(.36,.4,.24),'w':WHITE}[k],aa*(.8 if k=='d' else 1)); text(c,l,X(f),Y(s)+r*.34,r*(1.05 if len(l)<2 else .72),WHITE if k=='d' else INK,'c','Black',aa)
    for z in act:
        dx=0
        if z['sl']: dx=-z['sl']*fw*(1-min(1,(t-z['t'])/.13))
        x,y=X(z['f'])+dx,Y(z['s'])+bent.get(z['s'],(0,0))[1]; dot(c,x,y,r*1.5,HOT,.3*a); dot(c,x,y,r*1.08,HOT,a); text(c,ko(z['m']),x,y+r*.36,r*(1.1 if len(ko(z['m']))<2 else .76),INK,'c','Black',a)
def chair(c,x,y,k,col,a):
    c.save(); c.translate(x,y); c.scale(k,k); c.set_source_rgba(*col,a); c.set_line_width(13); c.set_line_cap(cairo.LINE_CAP_ROUND); c.set_line_join(cairo.LINE_JOIN_ROUND)
    for p in ([(-52,-150),(-46,0),(52,0)],[(-46,0),(-56,112)],[(52,0),(60,112)]): c.new_path(); c.move_to(*p[0]); [c.line_to(*q) for q in p[1:]]; c.stroke()
    c.set_line_width(24); c.new_path(); c.move_to(-44,2); c.line_to(54,2); c.stroke(); c.restore()
def drawchairs(c,q,t):
    t0,t1,ch,ns,who=q; a=fade(t,t0,t1,.35); c.set_source_rgba(*INK,.6*a); rr(c,210,190,1500,600,44); c.fill(); text(c,ch+' 코드',W/2,282,76,LIME,'c','Black',a)
    for i,n in enumerate(ns):
        x=W/2+(i-(len(ns)-1)/2)*(400 if len(ns)<4 else 330); hit=who==n; g=max(0,min(1,(t-t0-.2-i*.12)/.3)); chair(c,x,600+(1-g)*26,1.12,HOT if hit else WHITE,a*g); text(c,n,x,764,58,HOT if hit else WHITE,'c','Black',a*g)
        if hit: dot(c,x+6,535-8*max(0,1-(t-t0-.5)/.5),50,HOT,a); text(c,n,x+6,552,48,INK,'c','Black',a)
    if who and who not in ns: y=430+12*math.sin(t*3.2); x=W/2-200; dot(c,x,y,50,HOT,a); text(c,who,x,y+17,48,INK,'c','Black',a)
def drawlst(c,q,t):
    items,t1,title=q; t0=items[0][0]-.3; a=fade(t,t0,t1); n=len(items); h=min(118,560/n); y=H/2-60-h*n/2+(40 if title else 0); c.set_source_rgba(*INK,.6*a); rr(c,330,y-50-(80 if title else 0),1260,h*n+60+(80 if title else 0),40); c.fill()
    if title: text(c,title,W/2,y-46,54,LIME,'c','Black',a)
    for i,(ti,tx) in enumerate(items):
        g=max(0,min(1,(t-ti)/.35))*a; 
        if g>0: dot(c,420,y+i*h+h*.42,14,LIME,g); text(c,tx,470+(1-g)*30,y+i*h+h*.42+20,min(60,h*.56),WHITE,'l','Black',g)
def drawgraph(c,q,t):
    t0,t1,pts,labs,title,run=q; a=fade(t,t0,t1); x0,y0,w,h=230,230,1460,500; c.set_source_rgba(*INK,.62*a); rr(c,x0-50,y0-40,w+100,h+110,40); c.fill(); X=lambda u:x0+u*w; Y=lambda v:y0+h-40-v*(h-120)
    if title: text(c,title,W/2,y0-74,50,LIME,'c','Black',a)
    us=np.linspace(0,1,200); vs=np.interp(us,[p[0] for p in pts],[p[1] for p in pts]); vs=np.convolve(np.pad(vs,12,'edge'),np.ones(25)/25,'valid'); r0,r1=run or (t0+.3,t0+2.6); u=max(0,min(1,(t-r0)/(r1-r0))); k=max(2,int(u*199)+1)
    c.set_line_cap(cairo.LINE_CAP_ROUND); c.set_line_join(cairo.LINE_JOIN_ROUND)
    for lim,col,aa in ((200,WHITE,.18),(k,LIME,1)): c.set_line_width(14); c.set_source_rgba(*col,aa*a); c.new_path(); c.move_to(X(us[0]),Y(vs[0])); [c.line_to(X(us[i]),Y(vs[i])) for i in range(1,lim)]; c.stroke()
    dot(c,X(us[k-1]),Y(vs[k-1]),24,HOT,a); [text(c,l,X(p),y0+h+34,44,LIME if u>=p-.13 else WHITE,'c','Black',a) for p,l in labs]
def wrap(c,s,sz,mx):
    font(c,sz,'Bold'); o=['']
    for w in s.split(' '):
        q=(o[-1]+' '+w).strip()
        if c.text_extents(q)[4]>mx and o[-1]: o.append(w)
        else: o[-1]=q
    return o
clips={}
def frame(t):
    k=max(i for i,b in enumerate(BG) if b[0]<=t+1e-6); t0,nm,dk,off=BG[k]; t1=BG[k+1][0] if k+1<len(BG) else END+1
    for j in list(clips):
        if j<k-1: del clips[j]
    if k not in clips: clips[k]=Clip(nm,dk,off)
    f=clips[k].get(t-t0,t1-t0)
    if k and t-t0<.5:
        p0,pn,pd,po=BG[k-1]
        if k-1 not in clips: clips[k-1]=Clip(pn,pd,po)
        f=cv2.addWeighted(f,(t-t0)/.5,clips[k-1].get(t-p0,t0-p0),1-(t-t0)/.5,0)
    im=cv2.cvtColor(f,cv2.COLOR_BGR2BGRA); s=cairo.ImageSurface.create_for_data(memoryview(im).cast('B'),cairo.FORMAT_RGB24,W,H); c=cairo.Context(s); bigs=[b for b in BIG if b[0]<=t<b[1]]
    if not bigs:
        ps=[p for p in PH if p['t0']<=t<p['t1']]
        if ps:
            p=max(ps,key=lambda p:p['t0']); a=fade(t,p['t0'],p['t1'])
            if p['view']=='phrase': drawphrase(c,p,t,(150,300,1620,440))
            elif p['view']=='board': drawboard(c,(150,230,1620,560),p['lo'],p['hi'],p['marks'],t,a,p['notes'],title=p['title'])
            else: drawphrase(c,p,t,(150,150,1620,310)); drawboard(c,(150,492,1620,410),p['lo'],p['hi'],p['marks'],t,a,p['notes'])
        for q in CHR:
            if q[0]<=t<q[1]: drawchairs(c,q,t)
        for q in BRD:
            if q['t0']<=t<q['t1']: drawboard(c,(150,230,1620,560),q['lo'],q['hi'],q['marks'],t,fade(t,q['t0'],q['t1']),barre=q['barre'],title=q['title'])
        for q in LST:
            if q[0][0][0]-.3<=t<q[1]: drawlst(c,q,t)
        for q in GRF:
            if q[0]<=t<q[1]: drawgraph(c,q,t)
    for a0,a1,tx,pos,sz in bigs[-1:]:
        a=fade(t,a0,a1,.45); L=tx.split('\n'); num=len(L)>1 and tx[0].isdigit(); y=H/2-40-(len(L)-1)*sz*.62+sz*.35; c.set_source_rgba(0,0,0,.34*a); c.paint()
        for i,l in enumerate(L):
            z=sz if i==0 or not num else sz*.72; font(c,z); mw=c.text_extents(l)[4]; z=z*min(1,1720/mw); text(c,l,W/2 if pos=='c' else 140,y+i*sz*1.22+(1-min(1,(t-a0)/.45))*24,z,LIME if num and i==0 else WHITE,pos,'Black',a)
    cap=[q for q in CAP if q[0]<=t<q[1]]
    if cap:
        font(c,46,'Bold'); z=46*min(1,1800/c.text_extents(cap[-1][2])[4]); L=[cap[-1][2]] if z>=36 else wrap(c,cap[-1][2],46,1660); z=z if z>=36 else 46; n=len(L)
        for i,l in enumerate(L): y=1006+(i-(n-1))*62; font(c,z,'Bold'); w=c.text_extents(l)[4]; c.set_source_rgba(0,0,0,.55); rr(c,W/2-w/2-26,y-48,w+52,66,14); c.fill(); text(c,l,W/2,y,z,WHITE,'c','Bold')
    if t>END-5: text(c,'영상 Mixkit · 사진 Pexels · 목소리 Supertonic 3 · 악기 Musyng Kite, FatBoy (CC BY-SA 3.0), GeneralUser GS',W/2,1058,20,WHITE,'c','Bold',.8)
    s.flush(); fd=min(1,t/.8,(END-t)/1.2); return im if fd>=1 else cv2.convertScaleAbs(im,alpha=max(0,fd))
if __name__=='__main__':
    name,cmd=sys.argv[1:3]; load(name)
    if cmd=='info': print(name,round(END,1),META)
    elif cmd=='audio': audio(name)
    elif cmd=='times': print([(round(c[0],1),c[2][:14]) for c in CAP])
    elif cmd=='shot':
        draw_setup(); from PIL import Image
        ts=[float(x) for x in sys.argv[3:]] or list(np.linspace(3,END-4,24)); S=Image.new('RGB',(4*480,(len(ts)+3)//4*270))
        for i,t in enumerate(ts): clips.clear(); S.paste(Image.fromarray(frame(t)[:,:,[2,1,0]]).resize((480,270)),(i%4*480,i//4*270))
        S.save(ROOT+'sheet.png')
    elif cmd=='part':
        draw_setup(); i,n=int(sys.argv[3]),int(sys.argv[4]); N=int(END*FPS); a,b=N*i//n,N*(i+1)//n; o=ROOT+f'ep/{name}.{i}'
        ff=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','bgr0','-s',f'{W}x{H}','-r','30','-i','-','-vf','hqdn3d=2:1.5:4:4','-c:v','libx264','-crf','25','-maxrate','2500k','-bufsize','5000k','-preset','veryfast','-pix_fmt','yuv420p','-g','60','-threads','1',o+'.tmp.mp4'],stdin=subprocess.PIPE)
        for k in range(a,b): ff.stdin.write(frame(k/FPS).tobytes())
        ff.stdin.close(); assert ff.wait()==0; os.rename(o+'.tmp.mp4',o+'.mp4')
