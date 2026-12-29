"""12번 베이스 레슨 제작 도구. 9번(solo-lesson/eng.py)의 목소리·글자 그리기를 그대로 쓰고, 4줄 베이스 지판과 「따라 치기」 화면만 새로 그린다.
python3 beng.py 1 check | audio | shot [초..] | part i n | poster     편마다 ep/bNN.py 대본만 쓴다. 쓰는 법: README.md"""
import sys,os,re,math,json,subprocess
import numpy as np
sys.path.insert(0,'/home/claude/vid'); import eng as E
HERE=os.path.dirname(os.path.abspath(__file__))+'/'; ROOT=E.ROOT; SR=44100; W,H,FPS=1920,1080,30
OPEN=[0,43,38,33,28]      # 1번 줄(솔) 2번(레) 3번(라) 4번(미)
KON=list(E.KON); KON[10]='시♭'; ko=lambda m:KON[m%12]      # 말은 시 플랫이라 하므로 글자도 맞춘다
# 자리: 2~5플랫 네 칸이 집. 낮은 음은 ',' 높은 음은 "'"
POS={'E,':(4,0),'F,':(4,1),'F#,':(4,2),'G,':(4,3),'G#,':(4,4),'A,':(4,5),'Bb,':(3,1),'B,':(3,2),'C':(3,3),'C#':(3,4),'D':(3,5),'Eb':(2,1),'E':(2,2),'F':(2,3),'F#':(2,4),'G':(2,5),'G#':(1,1),'A':(1,2),'Bb':(1,3),'B':(1,4),"C'":(1,5),"D'":(1,7),"E'":(1,9),
     'Ao':(3,0),'Do':(2,0),'Go':(1,0),'Eo':(4,0),
     # 두 번째 집(7~10플랫, 42편부터). '^' 가 붙는다. 첫 집과 모양이 같고 한 줄 아래에서 시작한다
     'B^,':(4,7),'C^':(4,8),'C#^':(4,9),'D^':(4,10),'Eb^':(3,6),'E^':(3,7),'F^':(3,8),'F#^':(3,9),'G^':(3,10),'G#^':(2,6),'A^':(2,7),'Bb^':(2,8),'B^':(2,9),"C^'":(2,10),"C#^'":(1,6),"D^'":(1,7),"Eb^'":(1,8),"E^'":(1,9),"F^'":(1,10),"F#^'":(1,11),"G^'":(1,12)}
FING={0:0,1:1,2:1,3:2,4:3,5:4,6:4,7:4,9:4}
CHN={'C':(0,4,7),'F':(5,9,0),'G':(7,11,2),'Am':(9,0,4),'Em':(4,7,11),'Dm':(2,5,9),'CM7':(0,4,7,11),'FM7':(5,9,0,4),'G7':(7,11,2,5),'Am7':(9,0,4,7),'Em7':(4,7,11,2),'Dm7':(2,5,9,0),'C6':(0,4,7,9),'E7':(4,8,11,2)}
DEG={'C':'1도','F':'4도','G':'5도','Am':'6도 마이너','Em':'3도 마이너','Dm':'2도 마이너','CM7':'1도','FM7':'4도','G7':'5도','Am7':'6도 마이너','Em7':'3도 마이너','Dm7':'2도 마이너','C6':'1도','E7':'Am로 가는 문'}
VO={'C':[52,55,60],'F':[53,57,60],'G':[50,55,59],'Am':[52,57,60],'Em':[52,55,59],'Dm':[50,57,62],'CM7':[52,55,59],'FM7':[52,57,60],'G7':[53,55,59],'Am7':[52,55,60],'Em7':[50,55,59],'Dm7':[53,57,60],'C6':[52,57,60],'E7':[50,56,59]}
for k in ('C/E','C/G','G/B','F/A','F/C','Am/G','Am/E','G/C','F/G','Dm/G','Dm/C','C/B'): a_=k.split('/')[0]; CHN[k],DEG[k],VO[k]=CHN[a_],DEG[a_],VO[a_]      # 빗금 코드: 위의 화음은 그대로, 베이스만 다르다
ME='제 소리를 줄이겠습니다. 직접 채워 보세요'
T=0.0; END=0; META={}; V=[];CAP=[];SC=[];M=[];ACT=[];BGS=[]
HOT,LIME,WALK=(1,.45,.26),(.725,.878,.294),(.55,.80,1); INK=(.063,.078,.04); WHITE=(1,1,1)
def gap(d): global T; T+=d
def scene(kind,**k): SC.append(dict(k,kind=kind,t0=T))
PHOTO=json.load(open(HERE+'photos.json')) if os.path.exists(HERE+'photos.json') else {}
def bg(n,dark=.45):
    k=PHOTO.get(n,[]); BGS.append((T,(k[(NUM*2+sum(1 for x in BGS if x[1] in k))%len(k)] if k else n),dark))
def spoken(s):
    for a,b in (('1도','일 도'),('2도','이 도'),('3도','삼 도'),('4도','사 도'),('5도','오 도'),('6도','육 도'),('1플랫','첫 번째 플랫'),('2플랫','두 번째 플랫'),('1절','일 절'),('2절','이 절'),('8비트','팔비트'),('작은 m을','작은 엠을'),('CM7','씨 메이저 세븐'),('FM7','에프 메이저 세븐'),('Em7','이 마이너 세븐'),('C6','씨 식스'),('16비트','십육비트'),('2 5 1','이 오 일'),('1 2 3 4로','일 이 삼 사로'),('1 3 4 3','일 삼 사 삼'),('1 3 2 3','일 삼 이 삼'),('1번부터 4번','일 번부터 사 번'),('숫자 7','숫자 칠'),('그 7의','그 칠의'),('붙은 7이','붙은 칠이'),('G/B','지 빗금 비'),('C/E','씨 빗금 이'),('F/A','에프 빗금 에이')): s=re.sub(r'(?<!\d)'+a,b,s)
    return re.sub(r'(?<![A-Za-z])B(?![A-Za-z0-9])','비',E.spoken(s))
def say(s,after=.38):
    global T
    x,r=E.voice(spoken(s)); on=np.flatnonzero(np.abs(x)>.012); x=x[max(0,on[0]-900):on[-1]+2500]; d=len(x)/r
    V.append((T,x)); CAP.append((T,T+d+.18,s)); T+=d+after
def S(t):
    for x in t.split('|'): say(x.strip())
def tok(w):
    m=re.fullmatch(r"([A-Ga-gRrXx~])(#|b(?=[,'/oh<!_s^.]|$))?(\^[,']?|[,'o])?([h<!_s]*)(?:/([\d.]+)|(\.))?([h<!_s]*)",w)
    if not m: raise ValueError('음 이름 '+w)
    n,a,o,f0,l,q,f=m.groups(); f=f0+f; b=float(l) if l else .25 if q else (.5 if n.islower() else 1); N=n.upper()+(a or '')+(o or ''); return N,b,f or ''      # 점 = 16분음표, ~ = 앞 음을 이어서
def bars(s):
    return [[tok(w) for w in b.split()] for b in s.split('|')]
def marks(s):
    """'C D E' 또는 'C:집' """
    o=[]
    for w in s.split():
        n,_,l=w.partition(':'); st,f=POS[n]; o.append((st,f,l or ko(OPEN[st]+f)))
    return o
def B(s,ch=None,title='',lo=0,hi=5,fing=True): scene('board',marks=marks(s),ch=ch,title=title,lo=lo,hi=hi,fing=fing)
def BIG(txt,size=150): scene('big',txt=txt,size=size)
def ST(ch=None,title='',num=False): scene('stairs',ch=ch,title=title,num=num)
def TL(hot=(),show='C F G Am Em Dm',title=''): scene('tiles',hot=hot.split() if isinstance(hot,str) else hot,show=show.split(),title=title)
def bass(m,t,d,v): M.append(('bass',m,t,d,v))
def tap(s,bt=.75,comp=None,after=.5):
    """지금 화면(지판·계단) 위에서 한 음씩 들려준다"""
    global T
    n=0
    for w in s.split():
        N,b,f=tok(w); d=b*bt
        if N!='R': st,fr=POS[N]; m=OPEN[st]+fr; bass(m,T,d*.96,100); ACT.append((T,T+d,st,fr,m))
        T+=d; n+=d
    if comp: [M.append(('comp',m,T-n+.0,n,70)) for m in VO[comp]]
    T+=after
def chord(c,d=2.0):
    global T
    for j,m in enumerate(VO[c]): M.append(('comp',m,T+j*.04,d,84))
    T+=d
STY={'ballad':72,'pop':84,'folk':92,'waltz':84,'shuffle':84,'disco':104,'slow':60,'swing':96,'click':70,'bossa':104,'rock':96,'funk':84,'reggae':76,'soul':96}
SWING={'shuffle','swing','slow'}
def back(t,bt,sty,at,me,fill=False,k0=0):
    """한 마디 반주(드럼+기타). at(박) = 그 박의 코드"""
    D=lambda n,b,v:M.append(('drum',n,t+b*bt,.2,v)); sw=2/3 if sty in SWING else .5
    K=lambda b,d,v,g=.008:[M.append(('comp',m,t+b*bt+j*g,d*bt,v)) for j,m in enumerate(VO[at(b)])]
    if sty=='click': [D(37,b,70 if b==0 else 48) for b in range(me)]; return
    if sty=='ballad':
        for b in range(8): m=VO[at(b/2)]; M.append(('comp',m[[0,1,2,1][b%4]],t+b/2*bt,bt*1.4,54)); D(42,b/2,34 if b%2==0 else 24)
        D(36,0,60); D(36,1.5,42); D(36,2,52); D(37,1,46); D(37,3,46)
    elif sty in('pop','rock'):
        for b in range(8): D(42,b/2,44 if b%2==0 else 32)
        for b in (0,2,2.5): D(36,b,66 if b!=2.5 else 50)
        for b in (1,3): D(38,b,62)
        for b in (0,1.5,2.5) if sty=='pop' else (0,1,2,3): K(b,.9,48)
    elif sty=='folk':
        for b in (0,2): D(36,b,58)
        for b in (1,3): D(38,b,40); K(b,.5,56)
        for b in range(8): D(42,b/2,30 if b%2 else 22)
        for b in (1.5,3.5): K(b,.35,40)
    elif sty=='waltz':
        D(36,0,58); [ (D(37,b,34),D(42,b,34),K(b,.8,48)) for b in (1,2)]
    elif sty=='disco':
        for b in range(4): D(36,b,66); D(46 if b%1 else 42,b+.5,40); K(b+.5,.3,50)
        for b in (1,3): D(38,b,60)
    elif sty in('shuffle','swing'):
        for b in range(4): D(42 if sty=='shuffle' else 51,b,44); D(42 if sty=='shuffle' else 51,b+sw,30); K(b,.45,44) if sty=='shuffle' else None
        for b in (1,3): D(38 if sty=='shuffle' else 44,b,58 if sty=='shuffle' else 44); 
        if sty=='shuffle': D(36,0,62); D(36,2,58)
        else: K(0,1.2,44); K(1+sw,.6,40)
    elif sty=='slow':
        for b in range(4):
            for q in range(3): M.append(('comp',VO[at(b)][(0,1,2)[q]],t+(b+q/3)*bt,bt*1.1,50 if q==0 else 40)); D(42,b+q/3,38 if q==0 else 24)
        D(36,0,60); D(36,2,56); D(38,1,50); D(38,3,50)
    elif sty=='funk':
        for b in range(16): D(42,b/4,46 if b%4==0 else 28 if b%2 else 36)
        for b in (0,1.75,2.5): D(36,b,66 if b==0 else 52)
        for b in (1,3): D(38,b,64)
        for b in (.5,1.5,2.75): K(b,.2,46,.004)
    elif sty=='reggae':      # 첫 박이 비어 있다. 큰북은 셋에 한 번
        for b in range(8): D(42,b/2,38 if b%2 else 26)
        D(36,2,66); D(37,2,54)
        for b in range(4): K(b+.5,.28,52,.004)
    elif sty=='soul':
        for b in range(8): D(42,b/2,34)
        for b in (0,2,2.5): D(36,b,64)
        for b in range(4): D(38,b,40 if b%2==0 else 58)
        for b in (1,3): K(b,.4,46)
    elif sty=='bossa':
        for b in range(8): D(42,b/2,30 if b%2==0 else 22)
        for b in (0,1.5,2,3.5): D(36,b,44)
        for b in (0,1.5,3): D(37,b,40)
        for b in (0,1.5,2.5): K(b,.7,46)
    if fill:
        for i,(b,n) in enumerate(((2+sw,38),(3,48),(3+sw,45))): D(n,b,60+i*4)
    if k0==0: D(49,0,40)
def P(s,ch,sty='pop',reps=((None,''),),title='',lead=None,rh=False,fing=True,me=None,keep=.7,leadfrom=0,nob=False,wide=False,fill4=True,blank=False,once=False):
    """따라 치기. s='C C G, G, | ...' ch='C Am F:G G' reps=((빠르기,자막[,베이스 크기]),..) 대문자 한 박, 소문자 반 박. h 해머링 < 슬라이드 ! 세게 _ 여리게 s 짧게 X 고스트"""
    global T
    BB=bars(s); me=me or (3 if sty=='waltz' else 4); cs=ch.split(); n=len(BB)
    if len(cs)!=n: raise ValueError(f'코드 {len(cs)}개, 마디 {n}개: {s[:40]}')
    for i,b in enumerate(BB):
        z=sum(x[1] for x in b)
        if abs(z-me)>.02: raise ValueError(f'{i+1}번째 마디 {z}박: '+s.split('|')[i])
    LB=bars(lead) if lead else None
    if LB:
        if len(LB)!=n: raise ValueError(f'노래 {len(LB)}마디, 베이스 {n}마디')
        for i,b in enumerate(LB):
            if abs(sum(x[1] for x in b)-me)>.02: raise ValueError(f'노래 {i+1}번째 마디 {sum(x[1] for x in b)}박: '+lead.split('|')[i])
    at=[(lambda b,c=c.split(':'):c[min(len(c)-1,int(b*len(c)/me))]) for c in cs]; pb=None
    for ri,r in enumerate(reps):
        bpm,cap=r[0] or STY[sty],r[1]; bv=r[2] if len(r)>2 else 1; bt=60/bpm; t00=T
        cnt=bpm!=pb; pb=bpm
        if cnt: [M.append(('drum',37,T+b*bt,.2,90 if b==0 else 66)) for b in range(me)]; T+=me*bt
        t0=T; ns=[]
        sw=lambda b:b if sty not in SWING or abs(b%1-.5)>.01 else int(b)+2/3
        for i,b in enumerate(BB):
            p=0
            for N,l,f in b:
                a,z=sw(p),sw(p+l)
                if N=='X': st,fr=ns[-1]['s'] if ns else 3,None; ns.append(dict(i=i,p=a,q=z,t=t0+(i*me+a)*bt,d=(z-a)*bt,x=1,s=st,f=None,m=None)); M.append(('ghost',OPEN[st]+5,t0+(i*me+a)*bt,.05,52*bv))
                elif N=='~':      # 새로 치지 않고 앞 음을 끈다(당김음)
                    k=ns[-1]; d=(z-a)*bt*.97; ns.append(dict(i=i,p=a,q=z,t=t0+(i*me+a)*bt,d=d,s=k['s'],f=k['f'],m=k['m'],fx='',tie=1)); j=max(j for j,x in enumerate(M) if x[0].rstrip('h<')=='bass'); x=M[j]; M[j]=(x[0],x[1],x[2],t0+(i*me+z)*bt-x[2]-.03*bt,x[4])
                elif N!='R':
                    st,fr=POS[N]; m=OPEN[st]+fr; d=(z-a)*bt*(.42 if 's' in f else .97); ns.append(dict(i=i,p=a,q=z if 's' not in f else a+(z-a)*.5,t=t0+(i*me+a)*bt,d=d,s=st,f=fr,m=m,fx=f)); M.append(('bass'+('h' if 'h' in f else '<' if '<' in f else ''),m,t0+(i*me+a)*bt,d,int(min(120,98*(1.18 if '!' in f else .72 if '_' in f else 1))*bv)))
                p+=l
            if LB and ri>=leadfrom:
                p=0
                for N,l,f in LB[i]:
                    a,z=sw(p),sw(p+l)
                    if N!='R': st,fr=POS[N]; M.append(('lead',OPEN[st]+fr+24,t0+(i*me+a)*bt,(z-a)*bt*.97,84))
                    p+=l
            back(t0+i*me*bt,bt,sty,at[i],me,fill=fill4 and me==4 and sty not in('click','ballad','reggae','funk') and i%4==3 and n>=4,k0=i%8 if n>=4 and sty!='waltz' else 1)
        T=t0+n*me*bt; last=ri==len(reps)-1 or (reps[ri+1][0] or STY[sty])!=bpm
        if last and sty!='click':
            c=at[-1](me-.1); c0=at[0](0)
            if ri==len(reps)-1 and c0 in('C','Am','CM7','Am7','C6'):      # 마지막은 집으로 돌아와 끝낸다
                m=(33 if c0[0]=='A' else 36); bass(m,T,bt*2.6,96*bv); [M.append(('comp',x,T+j*.03,bt*3,56)) for j,x in enumerate(VO[c0])]; M.append(('drum',49,T,.2,44)); M.append(('drum',36,T,.2,60))
                T+=bt*2.6
        SC.append(dict(kind='play',t0=t00,cnt=t0-t00,beg=t0,bt=bt,me=me,n=n,ns=ns,cs=cs,title=title,cap=cap,rh=rh,fing=fing,end=t0+n*me*bt,hi=max([5]+[x['f'] or 0 for x in ns]),lead=bool(LB and ri>=leadfrom),bpm=bpm,sw=sty in SWING,soft=bv<.8,mute=(nob or blank) and bv==0,blank=blank and bv==0))      # blank: 악보 없이 코드 이름과 지금 코드의 식구 자리만 보여 준다(61편부터)
        if last: T+=keep
NTH=['첫','두','세','네','다섯','여섯','일곱','여덟','아홉','열','열한','열두','열세','열네','열다섯','열여섯','열일곱','열여덟','열아홉','스무','스물한','스물두','스물세','스물네','스물다섯','스물여섯','스물일곱','스물여덟','스물아홉','서른','서른한','서른두','서른세','서른네','서른다섯','서른여섯','서른일곱','서른여덟','서른아홉','마흔']; NTH+=['마흔'+x for x in ('한','두','세','네','다섯','여섯','일곱','여덟','아홉')]+['쉰']+['쉰'+x for x in ('한','두','세','네','다섯','여섯','일곱','여덟','아홉')]+['예순']+['예순'+x for x in ('한','두','세','네','다섯','여섯','일곱','여덟','아홉')]+['일흔']+['일흔'+x for x in ('한','두','세','네','다섯','여섯','일곱','여덟','아홉')]+['여든']
NUM=0
STAGE=['도레미파솔라시도','집주인과 친구','식구와 리듬','징검다리와 필인','두 번째 집','리듬의 나라','길 고르기','나만의 반주']
def titles(n): m=re.search(r"INTRO\('((?:[^'\\]|\\.)*)'",open(HERE+f'ep/b{n:02d}.py',encoding='utf8').read()); return m[1].replace('\\n',' ')
def INTRO(title,desc,photo,lines,size=165):
    """인사 → 길 화면(지난 시간과 오늘, 여덟 고개 중 어디인지) → 본론. 80편이 한 줄로 이어지게 하려고 넣었다(2026-12-29 수호: 「연속성도 중요해」)"""
    from links import LINK
    META.update(title=title.replace('\n',' '),desc=desc); bg(photo,.42); gap(.6); BIG(title,size); say(f'안녕하세요. {NTH[NUM-1]} 번째 시간입니다.'); L=lines.split('|')
    if NUM>1:
        scene('path',prev=titles(NUM-1),now=META['title'])
        if NUM%10==1: say(f'오늘부터 {["","두","세","네","다섯","여섯","일곱","여덟"][NUM//10]} 번째 고개입니다.')
        if LINK.get(NUM): S(LINK[NUM])
        else: say(L.pop(0).strip())
        if L: BIG(title,size)
    if L: S('|'.join(L))
WARMS=[  # (이 편까지, 악보, 코드, 빠르기, 처음 바뀔 때 하는 말)
 (16,"C D E F | G A B C' | C' B A G | F E D C",'C G C G',(66,80),''),
 (24,"G, A, B, C | D E F G | A G F E | D C B, C",'G C F C',(72,88),'오늘부터 손 풀기가 조금 넓어집니다. 낮은 솔에서 출발해서, 라까지 올라갔다 내려옵니다.'),
 (32,"C E D F | E G F A | G F E D | C B, C/2",'C F G C',(72,90),'오늘부터 손 풀기는 한 칸씩 건너뜁니다. 도 미, 레 파, 미 솔. 여덟 번째 시간에 해 보셨죠.'),
 (41,"c d e f g a b c' | c' b a g f e d c | a, b, c d e f g a | g f e d c b, C",'C C Am C',(54,66),'오늘부터는 한 박에 두 음씩 손을 풉니다. 박자는 느리니까 서두르지 마세요.'),
 (50,"C D E F | G A B C' | C^ D^ E^ F^ | G^ A^ B^ C^'",'C G C G',(80,96),'이제 손 풀기도 두 집에서 합니다. 첫 집에서 한 번, 두 번째 집에서 한 번입니다.'),
 (60,"c e g e c e g e | f a c' a f a c' a | g, b, d b, g, b, d b, | c e g e C/2",'C F G C',(60,72),'오늘부터는 식구를 부르며 손을 풉니다. 도 미 솔, 파 라 도, 솔 시 레입니다.'),
 (70,"C E G B | D F A C' | G, B, D F | C E G/2",'CM7 Dm7 G7 CM7',(84,100),'오늘부터는 식구 넷으로 손을 풉니다. 마흔여덟 번째 시간에 만난 네 식구입니다.'),
 (80,"c d e f g a b c' | c' a f d b, g, a, b, | c e g e a, c e c | f a c' a g f e d",'C G C:Am F:G',(66,80),'마지막 고개의 손 풀기입니다. 계단과 식구가 한 줄에 다 들어 있습니다.')]
def WARM(photo,line=None,bpm=None):
    i=next(i for i,w in enumerate(WARMS) if NUM<=w[0]); _,s,c,b,new=WARMS[i]; first=i and NUM==WARMS[i-1][0]+1
    if not bpm: a=WARMS[i-1][0] if i else 8; k=(NUM-a)/(WARMS[i][0]-a); bpm=tuple(round(x*(.92+.1*k)) for x in b)      # 편이 갈수록 조금씩 빨라진다
    line=line or (new if first else ['손부터 풀겠습니다. 이름을 부르면서 갑니다.','먼저 손을 풉니다. 어제보다 힘을 조금 빼 보세요.','손 풀기입니다. 두 손이 같이 도착하는지 들어 보세요.','손부터 풀겠습니다. 숨을 내쉬고 시작합니다.','늘 하던 손 풀기입니다. 오늘 손은 어떤가요?'][NUM%5])
    bg(photo,.55); BIG('손 풀기\n'+['도레미파솔라시도','낮은 솔에서 라까지','한 칸 건너','한 박에 두 음','두 집 오르기','세 식구 부르기','네 식구 부르기','계단과 식구'][i]); S(line); bg('',0)
    P(s,c,'click' if NUM<11 else 'pop',[(bpm[0],'천천히. 이름을 속으로 부르면서'),(bpm[1],'조금 빠르게')],title='손 풀기')
def REC(photo,items):
    bg(photo,.5); it=[]; scene('list',items=it); say('정리하겠습니다.',.25)
    for x in items: it.append((T,x)); say(x+'.')
    gap(.4)
def FIN(photo,txt,nxt): 
    import practice; practice.run(globals())      # 20분을 채우는 함께 연습. 정리와 끝인사 사이
    bg(photo,.42); BIG(META['title']); S(txt); say(nxt,.8)
def load(n):
    global END,NUM
    NUM=n; n>=41 and FING.update({6:1,7:1,8:2,9:3,10:4,11:4,12:4}); src=open(HERE+f'ep/b{n:02d}.py',encoding='utf8').read(); exec(compile(src,f'b{n:02d}.py','exec'),dict(globals())); END=T+1.4
# ---------- 소리 ----------
FONT={'bass':('fb-finger.sf3',.62),'comp':('gu-steel.sf3',.17),'drum':('09.sf3',.36),'lead':('mk-clean.sf3',.30),'ghost':('fb-finger.sf3',.17)}
def audio(name):
    import soundfile as sf,tinysoundfont as tsf
    from scipy.signal import butter,sosfilt
    syn={};cache={};N=int(END*SR)+10
    def note(k,m,v,d):
        if k not in syn:
            s=tsf.Synth(samplerate=SR,gain=-6); i=s.sfload(ROOT+FONT[k][0]); b,p=next((b,p) for b in range(129) for p in range(128) if s.sfpreset_name(i,b,p)); s.program_select(9 if k=='drum' else 0,i,b,p,k=='drum'); syn[k]=s
        d=round(d,2); q=(k,m,v,d)
        if q not in cache:
            s=syn[k]; c=9 if k=='drum' else 0; g=lambda n:np.frombuffer(bytes(s.generate(int(n*SR))),np.float32).reshape(-1,2).copy(); s.noteon(c,m,int(v)); a=g(1.2 if k=='drum' else d); s.noteoff(c,m); r=g(.06 if k in('bass','ghost') else .35); r*=np.linspace(1,0,len(r))[:,None]; s.sounds_off(c) if hasattr(s,'sounds_off') else None; g(.35); cache[q]=np.vstack([a,r])
        return cache[q]
    bus={k:np.zeros((N,2),np.float32) for k in FONT}; ref={}
    for kk,m,t,d,v in M:
        k=kk.rstrip('h<'); x=note(k,m,v,d); i=int(t*SR)
        if kk[-1]=='h': x=x[int(.05*SR):].copy(); x[:500]*=np.linspace(0,1,500)[:,None]; x*=.85
        if kk[-1]=='<':
            u=np.arange(len(x))/SR; pos=np.cumsum(2**(-2*(1-np.clip(u/.14,0,1))/12)); pos=pos[pos<len(x)-2]; j=pos.astype(int); f=(pos-j)[:,None]; x=x[j]*(1-f)+x[j+1]*f
        x=x[:max(0,N-i)]; bus[k][i:i+len(x)]+=x; ref[k]=max(ref.get(k,0),float(np.abs(x).max()))
    # 작은 스피커에서도 베이스가 들리게 배음을 조금 더한다(원래 소리는 그대로 둔다)
    b=bus['bass']; 
    if ref.get('bass'): b=b/ref['bass']; hp=sosfilt(butter(2,[160,1800],'band',fs=SR,output='sos'),np.tanh(b*2.6),axis=0); bus['bass']=(b+.42*hp).astype(np.float32); ref['bass']=1.15
    mix=np.zeros((N,2),np.float32)
    for k in bus:
        if k in ref: mix+=bus[k]*(FONT[k][1]/ref[k])
    for t,x in V: i=int(t*SR); x=x/np.abs(x).max()*.62; x=x[:N-i]; mix[i:i+len(x)]+=x[:,None]
    p=float(np.abs(mix).max()); mix=mix*min(1,.92/p); sf.write(ROOT+f'ep/{name}.wav',mix,SR); print(name,'길이',round(END),'최대',round(p,2))
    for s,(a,b,q) in sorted(E.best.items(),key=lambda z:z[1][2]):
        if q<.8 and any(spoken(c[2])==s for c in CAP): print('  발음',q,s)
# ---------- 그림 ----------
def setup():
    global cairo,cv2,text,rr,dot,PLAIN
    E.draw_setup(); import cairocffi as cairo,cv2; text,rr,dot=E.text,E.rr,E.dot
    y,x=np.mgrid[0:H,0:W].astype(np.float32); g=np.exp(-(((x-W*.5)/1100)**2+((y-H*.42)/620)**2)); im=np.zeros((H,W,4),np.uint8)
    for i,(a,b) in enumerate(((16,26),(20,34),(16,20))): im[:,:,i]=np.clip(a+b*g+np.random.default_rng(1).random((H,W))*1.0,0,255)
    PLAIN=im
_cl={}
def photo(i,t):
    """말하는 장면의 배경: 9번처럼 움직이는 영상(v)과 천천히 다가가는 사진(p). 파일이 없으면 그냥 어두운 바탕"""
    t0,n,dark=BGS[i]; t1=BGS[i+1][0] if i+1<len(BGS) else END+1; p=ROOT+(f'src/{n}.jpg' if n[:1]=='p' else f'src/{n[1:]}-1080.mp4')
    if not n or not os.path.exists(p): return PLAIN.copy()
    if i not in _cl: _cl.clear(); _cl[i]=E.Clip(n,dark,1+NUM%4)
    return cv2.cvtColor(_cl[i].get(t-t0,t1-t0),cv2.COLOR_BGR2BGRA)
def ctx(im): s=cairo.ImageSurface.create_for_data(memoryview(im).cast('B'),cairo.FORMAT_RGB24,W,H); return s,cairo.Context(s)
def col(m,ch):
    if ch is None or NUM<11: return LIME
    r=CHN[ch]; return HOT if m%12==r[0] else LIME if m%12 in r else WALK
def geo(R,lo,hi):
    x0,y0,w,h=R; lx=x0+176; fw=(x0+w-24-lx)/hi; sp=(h-164)/3; X=lambda f:lx-62 if f==0 else lx+(f-.5)*fw; Y=lambda s:y0+62+(s-1)*sp; return lx,fw,sp,X,Y
def neck(c,R,hi):
    x0,y0,w,h=R; lx,fw,sp,X,Y=geo(R,0,hi); c.set_source_rgb(.16,.095,.06); rr(c,x0,y0,w,h,26); c.fill()
    c.set_source_rgb(.93,.90,.80); c.rectangle(lx-7,y0+22,12,h-84); c.fill()
    for f in range(1,hi+1): c.set_source_rgb(.62,.60,.55); c.rectangle(lx+f*fw-2.5,y0+22,5,h-84); c.fill()
    for f in (3,5,7,9):
        if f<=hi: dot(c,X(f),(Y(2)+Y(3))/2,13,(.85,.81,.72),.45)
    if hi>=12: [dot(c,X(12),(Y(a)+Y(a+1))/2,13,(.85,.81,.72),.45) for a in (1,3)]
    for s in range(1,5): c.set_source_rgb(.80,.77,.70); c.rectangle(lx-112,Y(s)-(1.5+s*1.1),x0+w-lx+112,3+s*2.2); c.fill(); text(c,str(s),x0+32,Y(s)+12,34,WHITE,'c','Bold',.85)
    for f in range(1,hi+1): text(c,f'{f}',X(f),y0+h-16,32,WHITE,'c','Bold',.8)
def lab(c,l,x,y,r,cc): z=r*(1.0 if len(l)<2 else .66); text(c,l,x,y+z*.36,z,cc,'c','Black')
def badge(c,x,y,r,f):
    if FING.get(f): dot(c,x+r*.82,y-r*.78,r*.42,WHITE); text(c,str(FING[f]),x+r*.82,y-r*.78+r*.2,r*.56,INK,'c','Black')
def cells(p):
    g=22; pg=2 if p['n']>=2 and any(z['q']-z['p']<.3 for z in p['ns']) else 4 if p['n']>=4 else p['n']; return pg,g      # 16분음표가 있으면 크게 두 마디씩
_st={}
def play_static(p,page):
    k=(id(p),page)
    if k in _st: return _st[k]
    if len(_st)>6: _st.clear()
    im=PLAIN.copy(); s,c=ctx(im); pg,g=cells(p); w=(1760-(pg-1)*g)/pg; y0,h0=150,350
    if p['title']: text(c,p['title'],80,96,50,LIME,'l','Black')
    if p['cap']: text(c,p['cap'],80+(E.text(c,p['title'],-9000,0,50,LIME,'l')+40 if p['title'] else 0),94,40,WHITE,'l','Bold')
    if p['mute']: p=dict(p,ns=[],hi=10 if p['blank'] else p['hi']); s.flush()
    vis=[z for z in p['ns'] if z['m']]; lo=min([z['m'] for z in vis] or [30]); hi=max([z['m'] for z in vis] or [40]); 
    if hi-lo<7: q=(7-(hi-lo))/2; lo-=q; hi+=q
    hh=46; Y=lambda m:y0+h0-44-hh/2-(24 if p['rh'] else 0)-(m-lo)/(hi-lo)*(h0-120-hh-(24 if p['rh'] else 0))
    boxes=[]; rects=[]
    for q in range(pg):
        i=page*pg+q
        if i>=p['n']: break
        x=80+q*(w+g); c.set_source_rgb(.10,.125,.07); rr(c,x,y0,w,h0,24); c.fill(); X=lambda b:x+14+b/p['me']*(w-28)
        for b in range(p['me']+1): c.set_source_rgba(1,1,1,.12); c.rectangle(X(b)-1,y0+74,2,h0-88); c.fill()
        cs=p['cs'][i].split(':')
        if p['blank']:
            for j,cc in enumerate(cs): z=min(150,w/len(cs)*.8/max(1,len(cc)*.62)); text(c,cc,x+w*(j+.5)/len(cs),y0+h0/2+z*.36+10,z,HOT,'c','Black')
        for j,cc in enumerate(cs if NUM>=11 and not p['blank'] else []): xx=X(j*p['me']/len(cs)); a=text(c,cc,xx+6,y0+54,50,HOT,'l','Black'); (w>300 and len(cs)==1) and text(c,DEG[cc],xx+a+22,y0+52,30,WHITE,'l','Bold',.75)
        rects.append((x,w,i))
        for z in p['ns']:
            if z['i']!=i: continue
            xa,xb=X(z['p'])+3,X(z['q'])-3; xb=max(xb,xa+38) if 's' in (z.get('fx') or '') else xb; c0=p['cs'][i].split(':'); ch=c0[min(len(c0)-1,int(z['p']*len(c0)/p['me']))]
            if z.get('x'): yy=Y(lo)+0; text(c,'×',(xa+xb)/2,yy+16,44,WHITE,'c','Black',.8); boxes.append((z,xa,xb,yy,WHITE,'×')); continue
            yy=Y(z['m']); cl=col(z['m'],ch); c.set_source_rgba(*cl,.26); rr(c,xa,yy-hh/2,xb-xa,hh,hh/2); c.fill(); c.set_source_rgba(*cl,.75); c.set_line_width(2.5); rr(c,xa,yy-hh/2,xb-xa,hh,hh/2); c.stroke(); l='' if z.get('tie') else ko(z['m']); z['ch']=ch; fw=xb-xa; sz=min(36,fw/(max(1,len(l))*.95)); text(c,l,(xa+xb)/2,yy+sz*.36,sz,WHITE,'c','Black'); boxes.append((z,xa,xb,yy,cl,l))
    if p['rh']:
        for j,z in enumerate(p['ns']):
            for b in boxes:
                if b[0] is z: text(c,'검' if j%2==0 else '중',(b[1]+b[2])/2,y0+h0-14,32,LIME if j%2==0 else WALK,'c','Bold')
    R=(80,528,1760,500); neck(c,R,p['hi']); lx,fw,sp,BX,BY=geo(R,0,p['hi']); r=min(43,sp*.44)
    for st,f,l in dict.fromkeys((z['s'],z['f'],ko(z['m'])) for z in p['ns'] if z['m'] and page*pg<=z['i']<(page+1)*pg):
        dot(c,BX(f),BY(st),r,(.30,.31,.25)); lab(c,l,BX(f),BY(st),r,WHITE); p['fing'] and badge(c,BX(f),BY(st),r,f)
    s.flush(); _st[k]=(im,boxes,rects,(BX,BY,r,sp),hh,y0,h0); return _st[k]
def draw_play(p,t):
    pg,g=cells(p); L=p['me']*p['bt']; bi=max(0,min(p['n']-1,int((t-p['beg'])/L+1e-6))); page=bi//pg; im0,boxes,rects,(BX,BY,r,sp),hh,y0,h0=play_static(p,page); im=im0.copy(); s,c=ctx(im); on=t>=p['beg'] and t<p['end']
    beat=int((t-p['t0'])/p['bt']) if t<p['beg'] else int((t-p['beg'])/p['bt']); bb=beat%p['me']
    for k in range(p['me']):
        x=1840-46-(p['me']-1-k)*92; h=k==bb and t<p['end']; dot(c,x,84,38,(HOT if k==0 else LIME) if h else (.22,.25,.17)); text(c,str(k+1),x,99,42,INK if h else WHITE,'c','Black',1 if h else .6)
    cur=None; nxt=None
    for z in ([] if p['mute'] else p['ns']):
        if z['t']<=t<z['t']+(z['q']-z['p'])*p['bt']: cur=z
        elif z['t']>t and z['m']: nxt=z; break
    if p['blank']:      # 지금 코드의 식구가 어디에 사는지만 밝힌다. 무엇을 칠지는 배우는 사람이 고른다
        u=max(0,(t-p['beg'])/p['bt']); i=min(p['n']-1,int(u/p['me'])); q=p['cs'][i].split(':'); cc=q[min(len(q)-1,int((u%p['me'])*len(q)/p['me']))]
        for st in range(1,5):
            for f in range(0,11):
                m=OPEN[st]+f
                if m%12 in CHN[cc]: z=r*.8; dot(c,BX(f),BY(st),z,col(m,cc),.92); lab(c,ko(m),BX(f),BY(st),z,INK)
    if on:
        for x,w,i in rects:
            if i==bi: c.set_source_rgb(*LIME); c.set_line_width(5); rr(c,x,y0,w,h0,24); c.stroke(); u=((t-p['beg'])/p['bt'])%p['me']; q=x+14+u/p['me']*(w-28); c.set_source_rgba(1,1,1,.75); c.rectangle(q-2,y0+70,4,h0-84); c.fill()
        for z,xa,xb,yy,cl,l in boxes:
            if z['t']<=t and not z.get('x'): a=1 if z is cur else .55; c.set_source_rgba(*cl,a); rr(c,xa,yy-hh/2,xb-xa,hh,hh/2); c.fill(); sz=min(36,(xb-xa)/(max(1,len(l))*.95)); text(c,l,(xa+xb)/2,yy+sz*.36,sz,INK,'c','Black')
    if nxt and (nxt['t']-t<p['bt']*1.6 or t<p['beg']) and not(cur and cur['s']==nxt['s'] and cur['f']==nxt['f']): c.set_source_rgb(1,1,1); c.set_line_width(6); c.new_path(); c.arc(BX(nxt['f']),BY(nxt['s']),r+7,0,7); c.stroke(); p['fing'] and badge(c,BX(nxt['f']),BY(nxt['s']),r,nxt['f'])
    if cur and cur['m']:
        x,y=BX(cur['f']),BY(cur['s']); cl=col(cur['m'],cur.get('ch')); k=max(0,1-(t-cur['t'])/.18); dot(c,x,y,r*1.35+k*10,cl,.3); dot(c,x,y,r*1.08,cl); lab(c,ko(cur['m']),x,y,r*1.08,INK); p['fing'] and badge(c,x,y,r,cur['f'])
    if t<p['beg']: n=min(p['me'],bb+1); c.set_source_rgba(0,0,0,.45); rr(c,W/2-150,200,300,250,40); c.fill(); text(c,str(n),W/2,395,220,LIME,'c','Black')
    s.flush(); return im
STAIR=[('도',0),('레',2),('미',4),('파',5),('솔',7),('라',9),('시',11),('도',12)]
def draw_talk(q,t,im):
    s,c=ctx(im); k=q['kind']; a=[z for z in ACT if z[0]<=t<z[1]]; act=a[-1] if a else None
    if k=='big':
        L=q['txt'].split('\n'); sz=q['size']; y=H/2-40-(len(L)-1)*sz*.62+sz*.35
        for i,l in enumerate(L): z=sz*(1 if i==0 else .72); E.font(c,z); mw=c.text_extents(l)[4]; z*=min(1,1720/mw); text(c,l,W/2,y+i*sz*1.18+(1-min(1,(t-q['t0'])/.4))*20,z,WHITE if i==0 else LIME,'c','Black')
    elif k=='board':
        R=(80,230,1760,600); hi=max([q['hi']]+[m[1] for m in q['marks']]); q['title'] and text(c,q['title'],W/2,170,64,LIME,'c','Black'); neck(c,R,hi); lx,fw,sp,X,Y=geo(R,0,hi); r=min(50,sp*.4)
        for st,f,l in q['marks']: cl=col(OPEN[st]+f,q['ch']); dot(c,X(f),Y(st),r,cl,1 if not act else .45); lab(c,l,X(f),Y(st),r,INK); q['fing'] and badge(c,X(f),Y(st),r,f)
        if act: x,y=X(act[3]),Y(act[2]); cl=col(act[4],q['ch']); dot(c,x,y,r*1.4,cl,.35); dot(c,x,y,r*1.12,cl); lab(c,ko(act[4]),x,y,r*1.12,INK); q['fing'] and badge(c,x,y,r,act[3])
    elif k=='stairs':
        q['title'] and text(c,q['title'],W/2,150,66,LIME,'c','Black'); w=205; 
        for i,(n,m) in enumerate(STAIR):
            x=140+i*w; h=190+i*55; y=880-h; cl=col(m,q['ch']) if q['ch'] else LIME; dim=q['ch'] and m%12 not in CHN[q['ch']]; hit=act and act[4]%12==m%12 and (i!=7 or act[4]>=48) and (i!=0 or act[4]<48); c.set_source_rgba(*((.24,.28,.18) if dim else cl),.94); rr(c,x,y,w-14,h,18); c.fill()
            if hit: c.set_source_rgb(1,1,1); c.set_line_width(8); rr(c,x,y,w-14,h,18); c.stroke()
            text(c,n,x+(w-14)/2,y+78,70,WHITE if dim else INK,'c','Black'); q['num'] and i<7 and text(c,f'{i+1}도',x+(w-14)/2,862,40,WHITE if dim else INK,'c','Black')
    elif k=='path':
        g=min(1,(t-q['t0'])/.5); st=(NUM-1)//10; c.set_source_rgba(*INK,.62); rr(c,90,150,1740,700,40); c.fill()
        text(c,f"{['첫','두','세','네','다섯','여섯','일곱','여덟'][st]} 번째 고개  {STAGE[st]}",W/2,250,62,LIME,'c','Black')
        for i in range(8):
            x=230+i*209; i<7 and (c.set_source_rgba(1,1,1,.25 if i>=st else .7),c.rectangle(x,346,209,8),c.fill()); dot(c,x,350,40 if i!=st else 54,HOT if i==st else LIME if i<st else (.26,.30,.22)); text(c,str(i+1),x,366 if i!=st else 370,46 if i!=st else 58,INK if i<=st else WHITE,'c','Black',1 if i<=st else .6)
        for i in range(10):
            x=W/2+(i-4.5)*86; m=(NUM-1)%10; dot(c,x,470,24 if i!=m else 24+8*g,HOT if i==m else LIME if i<m else (.26,.30,.22))
        for y,a,b_,cc in ((620,'지난 시간',q['prev'],WHITE),(750,'오늘',q['now'],HOT)):
            text(c,a,560,y,46,WHITE,'r','Bold',.75); E.font(c,68); z=68*min(1,1150/c.text_extents(b_)[4]); text(c,b_,620,y+6,z,cc,'l','Black',g if cc==HOT else 1)
    elif k=='tiles':
        q['title'] and text(c,q['title'],W/2,140,64,LIME,'c','Black'); n=len(q['show']); cw=3 if n>3 else n; rows=(n+cw-1)//cw; w=540; h=320 if rows>1 else 400; y0=190 if rows>1 else 300
        for i,cc in enumerate(q['show']):
            x=W/2-(cw*w+(cw-1)*30)/2+(i%cw)*(w+30); y=y0+(i//cw)*(h+30); hot=cc in q['hot']; c.set_source_rgba(*((.17,.21,.11) if not hot else (.30,.20,.10)),.95); rr(c,x,y,w,h,30); c.fill()
            if hot: c.set_source_rgb(*HOT); c.set_line_width(7); rr(c,x,y,w,h,30); c.stroke()
            aa=text(c,cc,x+34,y+108,96,WHITE,'l','Black'); text(c,DEG[cc],x+w-34,y+92,42,LIME,'r','Bold')
            for j,m in enumerate(CHN[cc]): u=165 if len(CHN[cc])<4 else 127; z=62 if len(CHN[cc])<4 else 54; X=x+(105 if len(CHN[cc])<4 else 80)+j*u; dot(c,X,y+h-105,z,HOT if j==0 else LIME); text(c,ko(m),X,y+h-84,z-2,INK,'c','Black')
    elif k=='list':
        it=q['items']; n=len(it); h=130; y=H/2-20-h*n/2; c.set_source_rgba(*INK,.72); rr(c,300,y-130,1320,h*n+190,40); c.fill(); text(c,'오늘 익힌 것',W/2,y-42,56,LIME,'c','Black')
        for i,(ti,tx) in enumerate(it):
            g=max(0,min(1,(t-ti)/.35))
            if g>0: dot(c,390,y+i*h+66,15,HOT,g); E.font(c,58); z=58*min(1,1130/c.text_extents(tx)[4]); text(c,tx,440,y+i*h+87,z,WHITE,'l','Black',g)
    s.flush()
def frame(t):
    i=max([k for k,q in enumerate(SC) if q['t0']<=t+1e-6] or [0]); q=SC[i]
    if q['kind']=='play': im=draw_play(q,t)
    else:
        k=[j for j,x in enumerate(BGS) if x[0]<=t+1e-6]; im=photo(k[-1],t) if k else PLAIN.copy(); u=(t-q['t0'])/.3
        if u<1 and i:
            base=im.copy(); draw_talk(q,t,im); im=cv2.addWeighted(im,max(0,u),base,1-max(0,u),0)
        else: draw_talk(q,t,im)
    cap=[z for z in CAP if z[0]<=t<z[1]]; s,c=ctx(im)
    if cap: tx=cap[-1][2]; E.font(c,48,'Bold'); z=48*min(1,1780/c.text_extents(tx)[4]); E.font(c,z,'Bold'); w=c.text_extents(tx)[4]; c.set_source_rgba(0,0,0,.6); rr(c,W/2-w/2-26,968,w+52,74,16); c.fill(); text(c,tx,W/2,1022,z,WHITE,'c','Bold')
    if t>END-5: text(c,CREDIT,W/2,1066,22,WHITE,'c','Bold',.8)
    s.flush(); fd=min(1,t/.6,(END-t)/1.1); return im if fd>=1 else cv2.convertScaleAbs(im,alpha=max(0,fd))
CREDIT='영상 Mixkit · 사진 Pexels · 목소리 Supertonic 3 · 악기 FatBoy, Musyng Kite (CC BY-SA 3.0), GeneralUser GS'
if __name__=='__main__':
    n,cmd=int(sys.argv[1]),sys.argv[2]; name=f'b{n:02d}'
    if cmd in('check','poster'):
        E.voice=lambda s:(np.ones(int(44100*(.55+len(s)*.115)))*.1,44100)
    load(n)
    if cmd in('check','info'): pt=sum(q['end']-q['t0'] for q in SC if q['kind']=='play'); print(name,f'{END:.0f}초, 치는 시간 {pt:.0f}초,',META['title'],'|',META['desc'],'|',sorted({b[1] for b in BGS if b[1]}))
    elif cmd=='audio': audio(name)
    elif cmd=='shot':
        setup(); from PIL import Image
        ts=[float(x) for x in sys.argv[3:]] or [ (q['t0']+min(2.2,((SC[i+1]['t0'] if i+1<len(SC) else END)-q['t0'])*.7)) if q['kind']!='play' else q['beg']+q['me']*q['bt']*1.4 for i,q in enumerate(SC)]; ts=ts[:24]
        S_=Image.new('RGB',(4*480,(len(ts)+3)//4*270))
        for i,t in enumerate(ts): S_.paste(Image.fromarray(frame(t)[:,:,[2,1,0]]).resize((480,270)),(i%4*480,i//4*270))
        S_.save(ROOT+f'sheet{n}.png')
    elif cmd=='full': setup(); cv2.imwrite(ROOT+'full.png',frame(float(sys.argv[3]))[:,:,:3])
    elif cmd=='poster': setup(); cv2.imwrite(sys.argv[3],cv2.resize(frame(2.2)[:,:,:3],(640,360),interpolation=cv2.INTER_AREA),[1,86])
    elif cmd=='part':
        setup(); i,k=int(sys.argv[3]),int(sys.argv[4]); N=int(END*FPS); a,b=N*i//k,N*(i+1)//k; o=ROOT+f'ep/{name}.{i}'
        ff=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','yuv420p','-s',f'{W}x{H}','-r','30','-i','-','-c:v','libx264','-crf','23' if END<1950 else '26','-maxrate','1500k','-bufsize','6000k','-preset','veryfast','-tune','animation','-pix_fmt','yuv420p','-g','150','-threads','1',o+'.tmp.mp4'],stdin=subprocess.PIPE)
        for f in range(a,b): ff.stdin.write(cv2.cvtColor(frame(f/FPS),cv2.COLOR_BGRA2YUV_I420).data)
        ff.stdin.close(); assert ff.wait()==0; os.rename(o+'.tmp.mp4',o+'.mp4')
