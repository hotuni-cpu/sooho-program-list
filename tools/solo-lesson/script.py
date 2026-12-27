# 1장 영상: 목소리·연주·화면 사건을 한 시간표(E)에 적는다
import re,numpy as np
from tts import say as tts
SR=44100
A,C,B,Eo,G,C3,D=69,72,71,64,67,60,62
POS={A:(1,5),C:(1,8),B:(1,7),Eo:(2,5),G:(2,8),C3:(3,5),D:(3,7)}
KO={A:'라',C:'도',B:'시',Eo:'미',G:'솔',C3:'도',D:'레'}
E=dict(cap=[],sec=[],bub=[],dot=[],beat=[],card=[],turn=[],shape=[],quiz=[]); V=[]; M=[]
class T: t=0.0
def gap(d): T.t+=d
def spoken(s):
    for a,b in [('Am','에이 마이너'),('5플랫','다섯 번째 플랫'),('7플랫','일곱 번째 플랫'),('8플랫','여덟 번째 플랫'),('1번 줄','일번 줄'),('2번 줄','이번 줄'),('G는','지는'),('G로','지로'),('F, C, G','에프, 씨, 지')]: s=s.replace(a,b)
    return s
def say(s,voice=None,after=.28):
    x,r=tts(spoken(voice or s),9,1.02); on=np.flatnonzero(np.abs(x)>.012); x=x[max(0,on[0]-900):on[-1]+2500]
    V.append((T.t,x)); d=len(x)/r; E['cap'].append((T.t,T.t+d+after,s)); t=T.t; T.t+=d+after; return t
def sec(i,name): E['sec'].append((T.t,i,name))
BPM={'ballad':72,'blues':84}; CH={'Am':[45,52,57,60],'F':[41,48,53,57],'C':[48,52,55,60],'G':[43,50,55,59]}
def back(t0,bt,style,chords):
    for i,c in enumerate(chords):
        n=CH[c]; t=t0+i*4*bt
        for k in range(4):
            M.append(('drum',[36,38][k%2] if k in(0,2) or 1 else 0,t+k*bt,.2,50 if k%2 else 62)) if style=='blues' else (M.append(('drum',36,t,.2,55)) if k==0 else M.append(('drum',37,t+k*bt,.2,40)) if k==2 else None)
        steps=[(k,0) for k in range(4)]
        if style=='blues':
            for k in range(4):
                M.append(('drum',42,t+k*bt,.1,46)); M.append(('drum',42,t+(k+2/3)*bt,.1,34))
                M.append(('bass',n[0]-12,t+k*bt,bt*.6,74)); M.append(('bass',n[0]-12+(7 if k<2 else 10 if k==2 else 7),t+(k+2/3)*bt,bt*.3,58))
                if k%2: [M.append(('comp',m,t+k*bt+j*.008,bt*.35,46)) for j,m in enumerate(n[1:])]
        else:
            M.append(('bass',n[0]-12,t,bt*1.9,72)); M.append(('bass',n[0]-12,t+2*bt,bt*1.9,60))
            for k in range(8): M.append(('comp',n[[0,1,2,3,2,1,2,3][k]],t+k*bt/2,bt*1.6,50 if k else 58)); M.append(('drum',42,t+k*bt/2,.1,34 if k%2 else 40))
FULL=(210,150,1500,360)
def lay(notes,t0,bt,box,style='me',syl='',ghost=False,sound=True,label='',keep=1.2,hide=False,start=None,beats=None,dots=True,mute=()):
    """notes: (midi|None, beats). 말풍선 하나 + 소리 + 지판 불"""
    t=t0; out=[]; sy=list(syl.replace(' ','')) if syl else []; j=0
    for i,(m,b) in enumerate(notes):
        d=b*bt
        if m:
            s=sy[j] if j<len(sy) else ''; j+=1; gone=i in mute
            out.append((m,t,d,s,gone))
            if sound and not gone: M.append(('lead',m,t,d*.96,92))
            if dots and not gone and not hide: E['dot'].append((t,t+d*.93,*POS[m],'?' if hide else KO[m],'guide' if ghost else 'play'))
        t+=d
    n=beats or sum(b for _,b in notes)
    E['bub'].append(dict(t0=start if start is not None else t0-.25,t1=t0+n*bt+keep,box=box,style=style,notes=out,beg=t0,len=n*bt,bt=bt,ghost=ghost,label=label,hide=hide)); return t0+n*bt
def play(notes,syl='',style='ballad',chords=None,label='',keep=1.0,hide=False,start=None,mute=(),beats=None):
    bt=60/BPM[style]; t0=T.t+.35; n=beats or sum(b for _,b in notes)
    if chords: back(t0,bt,style,chords); E['beat'].append((t0,bt,chords))
    lay(notes,t0,bt,FULL,syl=syl,label=label,keep=keep,hide=hide,start=start,mute=mute,beats=beats); T.t=t0+n*bt+.35; return t0
def turn(phr,style,chords,times=1,syl='',msg='따라 쳐 보세요',ghost=True,ends=None,parts=None):
    """내 차례: 네 박 세고 반주만 나온다. 소리 없이 자리만 보여 준다"""
    bt=60/BPM[style]; c=T.t+.3
    for k in range(4): M.append(('drum',37,c+k*bt,.1,80))
    t0=c+4*bt; n=len(chords); E['turn'].append((c,t0+n*4*bt*times,msg)); E['cap'].append((c,t0+n*4*bt*times,msg)); E['beat'].append((c,bt,['']))
    for r in range(times):
        a=t0+r*n*4*bt; back(a,bt,style,chords); E['beat'].append((a,bt,chords))
        if parts:
            w=1560/len(parts)
            for i,(p,s) in enumerate(parts): lay(p,a+i*4*bt,bt,(180+i*w,170,w-24,330),'you',s,ghost,False,chords[i],keep=(len(parts)-i-1)*4*bt-.05+(.3 if r==times-1 else 0),start=a if r else c,beats=4)
        else: lay(phr,a,bt,FULL,'you',syl,ghost,False,'',keep=.0,start=c if r==0 else a,beats=n*4)
    T.t=t0+n*4*bt*times+.5
def card(txt,d=2.3,small='오늘의 원리'):
    t=T.t; x=say(txt.replace('\n',' '),after=.9); E['card'].append((t-.1,T.t,txt,small)); T.t+=.2
def dot(m,d,kind='show',at=None): t=T.t if at is None else at; E['dot'].append((t,t+d,*POS[m],KO[m],kind))
BAP=[(A,1),(A,.5),(A,.5),(A,2)]; Q=[(A,1),(A,.5),(A,.5),(C,2)]; ANS=[(C,1),(A,.5),(C,.5),(A,2)]; W=[(A,.5),(C,.5),(A,2)]; W4=W+[(None,1)]

# ---------- 0. 여는 장면 ----------
gap(.4); play(BAP,'',keep=.2,hide=True)
say('방금 기타가 뭐라고 했을까요?'); play(BAP,'밥먹었어',keep=6.4,label='')
say('밥, 먹었어?'); say('쓴 음은 단 하나, 라입니다. 빠르지도 않았습니다.'); say('그런데도 말처럼 들렸죠.')
t=T.t; say('코드는 오래 쳤는데, 솔로는 뭘 쳐야 할지 모르겠다면,'); say('오늘은 스케일 대신, 말부터 시작하겠습니다.'); gap(.5); E['card'].append((t-.1,T.t,'멜로디는 말이다','일렉 솔로 1장')); gap(.3)
# ---------- 1 ----------
sec(0,'한 음으로 말하기'); t=T.t; say('1번 줄 5플랫, 라를 누르세요.'); say('그림에서 맨 위가 가장 얇은 1번 줄입니다.'); dot(A,T.t-t,at=t)
say('먼저 네 번을 똑같은 간격으로 쳐 보겠습니다.'); play([(A,1)]*4,'밥먹었어',chords=['Am'],keep=2.6); say('로봇이 말하는 것 같습니다.')
say('이번에는 입으로 먼저 말하고, 그 말투대로 칩니다.'); say('밥, 먹었어?'); play(BAP,'밥먹었어',chords=['Am'],keep=3.2); say('음은 그대로인데, 간격만 바뀌었습니다.')
say('이제 해 보세요. 두 번 드립니다.'); turn(BAP,'ballad',['Am'],2,'밥먹었어','입으로 말하면서 쳐 보세요'); card('멜로디는\n음보다 말투가 먼저다')
# ---------- 2 ----------
sec(1,'두 음으로 묻고 답하기'); t=T.t; say('음을 하나만 더합니다. 같은 줄 8플랫, 도입니다.'); dot(A,T.t-t,at=t); dot(C,T.t-t,at=t)
say('끝을 도로 올려 보겠습니다.'); play(Q,'밥먹었어','blues',['Am'],keep=4); say('말이 공중에 떠 있습니다. 물어본 것 같죠.')
say('이번에는 라로 내려와서 끝냅니다.'); play(ANS,'응먹었어','blues',['Am'],keep=3); say('말이 끝났습니다. 대답입니다.')
say('귀로 맞혀 보세요. 이건 질문일까요, 대답일까요?'); t=play([(C,.5),(A,.5),(A,.5),(C,2.5)],'','blues',['Am'],keep=6.5,hide=True); q0=T.t; gap(2.6); E['quiz'].append((t,q0,T.t,T.t+3.6)); say('질문입니다. 도에서 끝났습니다.'); gap(.3)
say('제가 물으면 기타로 대답해 보세요. 라로 끝내기만 하면 됩니다.')
bt=60/84; c=T.t+.3; n=4; back(c,bt,'blues',['Am']*4); E['beat'].append((c,bt,['Am']*4))
for i,(q,s) in enumerate([(Q,'밥먹었어'),([(C,.5),(A,.5),(C,3)],'어디가')]):
    a=c+i*8*bt; lay(q,a,bt,(190,160,800,340),'me',s,keep=4*bt-.1,beats=4); lay([],a+4*bt,bt,(1014,160,800,340),'you','',True,False,'라로 끝내세요',keep=.0,start=a,beats=4); E['turn'].append((a+4*bt,a+8*bt,'')); E['cap'].append((a,a+4*bt,'제가 묻습니다')); E['cap'].append((a+4*bt,a+8*bt,'기타로 대답해 보세요')); E['dot'].append((a+4*bt,a+8*bt,1,5,'라','guide'))
T.t=c+16*bt+.5; card('끝나는 자리가\n질문과 대답을 가른다')
# ---------- 3 ----------
sec(2,'입 다물기'); say('솔로가 스케일 연습처럼 들릴 때가 있습니다. 쉬는 곳이 없어서입니다.')
busy=[(x,.5) for x in (A,C,A,C,A,A,C,A,C,A,C,C,A,C,A,A)]; play(busy,'',chords=['Am','Am'],keep=6.2); say('숨도 안 쉬고 말하는 사람 같죠.'); say('여기서 앞의 세 음만 남기고, 다 지워 보겠습니다.')
play(busy,'있잖아',chords=['Am','Am'],keep=6.0,mute=range(3,16)); say('지우기만 했는데 말이 됐습니다.'); say('쉬는 동안, 듣는 사람이 앞의 말을 알아듣습니다.')
say('해 보세요. 첫 마디만 치고, 둘째 마디에는 줄에서 손을 뗍니다.'); turn(W,'ballad',['Am','Am'],2,'있잖아','둘째 마디에는 손을 떼세요'); say('손이 근질근질하셨다면, 제대로 하신 겁니다.'); card('쉬는 것도 연주다')
# ---------- 4 ----------
sec(3,'같은 말 두 번 하기'); say('쉬었다면, 다음에는 무슨 말을 할까요?'); say('새로 생각하지 마세요. 같은 말을 한 번 더 합니다.')
t=T.t; say('그리고 세 번째는 끝만 바꿉니다. 2번 줄 8플랫, 솔입니다.'); [dot(m,T.t-t,at=t) for m in (A,C,G)]
W3=[(A,.5),(C,.5),(G,2),(None,1)]; bt=60/84; a=T.t+.3; back(a,bt,'blues',['Am']*4); E['beat'].append((a,bt,['Am']*4))
for i,(p,s) in enumerate([(W4,'있잖아'),(W4,'있잖아'),(W3,'배고파')]): lay(p,a+i*4*bt,bt,(180+i*530,170,506,330),'me',s,label=['한 번','두 번','끝만 바꿔서'][i],keep=(3-i)*4*bt+4,start=a-.2+i*.0,beats=4)
T.t=a+16*bt+.3; say('세 번째에서 귀가 뜨인 건, 앞에서 두 번 똑같이 했기 때문입니다.')
say('이제 해 보세요.'); turn(None,'blues',['Am']*3+['Am'],1,msg='두 번 똑같이, 세 번째는 끝만 바꾸세요',parts=[(W4,'있잖아'),(W4,'있잖아'),(W3,'배고파'),([(None,4)],'')]); card('두 번 들려줘야\n바꾼 것이 들린다')
# ---------- 5 ----------
sec(4,'코드에서 한 음 꺼내기'); say('지금까지 쓴 자리, 사실 처음 보는 곳이 아닙니다.')
t=T.t; say('늘 잡던, 5플랫 Am 바레입니다.'); 
for j,m in enumerate((45,52,57,60,64,69)): M.append(('lead',m,T.t+j*.035,2.2,74))
gap(2.2); u=T.t; E['shape'].append((t,u,'full')); say('얇은 세 줄만 남겨 보겠습니다. 라, 미, 도.'); 
for j,m in enumerate((A,Eo,C3)): M.append(('lead',m,T.t+.1+j*.7,.68 if j<2 else 1.6,90)); E['dot'].append((T.t+.1+j*.7,T.t+.1+j*.7+(.66 if j<2 else 1.4),*POS[m],KO[m],'play'))
gap(3.2); say('코드 안에, 솔로의 첫 음이 들어 있었습니다.'); E['shape'].append((u,T.t,'top'))
say('그런데 코드가 G로 바뀌면 어떻게 될까요? 라를 그대로 끌어 보겠습니다.'); play([(A,4)],'라',chords=['G'],keep=7.5,label='G 코드 위의 라'); say('붕 떠 있죠.'); t=T.t; say('G는 솔, 시, 레. 라가 없습니다.','지 코드에는, 솔, 시, 레가 있습니다. 라는 없습니다.'); E['shape'].append((t,T.t,'G'))
say('두 칸 위, 7플랫 시로 옮겨 보겠습니다.'); play([(B,4)],'시',chords=['G'],keep=2.4,label='G 코드 위의 시'); say('자리에 앉았습니다.')
say('지나가는 음은 편하게 치세요.'); say('오래 머무는 음만, 지금 나오는 코드 안에서 고르면 됩니다.'); card('코드가 바뀌면\n앉을 자리도 바뀐다')
# ---------- 6 ----------
sec(5,'네 마디 말하기'); say('이제 다 모으겠습니다. 네 마디, 코드는 Am, F, C, G입니다.'); say('한마디 하고, 또 하고, 끝을 바꾸고, 길게 앉습니다.')
CH4=['Am','F','C','G']; P=[(W4,'있잖아'),(W4,'있잖아'),([(A,.5),(C,.5),(Eo,2),(None,1)],'오늘은'),([(B,4)],'좋다')]
def four(parts,style='me',keep=.5,lab=CH4):
    bt=60/72; a=T.t+.35; back(a,bt,'ballad',CH4); E['beat'].append((a,bt,CH4))
    for i,(p,s) in enumerate(parts): lay(p,a+i*4*bt,bt,(180+i*390,170,366,330),style,s,label=lab[i],keep=(3-i)*4*bt+keep,start=a-.2,beats=4)
    T.t=a+16*bt+.4
P[3]=([(B,4)],'좋')
four(P); say('천천히 따라 해 보세요.'); turn(None,'ballad',CH4,1,msg='있잖아, 있잖아, 오늘은, 좋다',parts=P)
say('이번에는 끝 음만 지키세요. 라, 라, 미, 시.','이번에는 끝 음만 지키세요. 라, 라, 미, 그리고 시입니다.'); say('그 사이는 하고 싶은 말로 채우시면 됩니다.')
ENDS=[([(None,2),(A,2)],''),([(None,2),(A,2)],''),([(None,2),(Eo,2)],''),([(None,1),(B,3)],'')]; turn(None,'ballad',CH4,2,msg='끝 음만 지키고, 나머지는 마음대로',parts=ENDS)
say('사이를 채우면 이런 모습도 됩니다.')
four([([(A,.5),(C,.5),(A,1),(None,.5),(G,.5),(A,1)],''),([(A,.5),(C,.5),(A,1),(None,.5),(C,.5),(A,1)],''),([(A,.5),(C,.5),(A,.5),(G,.5),(Eo,2)],''),([(G,.5),(A,.5),(B,3)],'')],keep=3)
say('외운 솔로가 아닙니다. 하고 싶은 말을 한 겁니다.')
# ---------- 끝 ----------
sec(6,'이렇게 연습하세요'); t=T.t; say('연습은 하루에 하나만 하세요.'); say('첫날은 말투, 둘째 날은 쉬기, 셋째 날은 앉을 자리.'); say('그리고 꼭 녹음해서 들어 보세요.'); E['card'].append((t-.1,T.t,'첫날 · 말투\n둘째 날 · 쉬기\n셋째 날 · 앉을 자리','하루에 하나만')); gap(.2)
t=T.t; say('오늘은 기타로, 딱 한마디만 해 보세요.',after=.6); play(BAP,'밥먹었어',keep=1.6); gap(1.4); END=T.t
if __name__=='__main__':
    print('길이',round(END,1),'문장',len(V)); print([ (round(a),n) for a,_,n in E['sec']])
