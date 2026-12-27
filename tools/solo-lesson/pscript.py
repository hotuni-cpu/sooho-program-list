# 발표 영상: 앉아서 듣기만 하면 되는 이야기
import numpy as np, script as S
from tts import say as tts
A,C,B,Eo,G,C3,D=S.A,S.C,S.B,S.Eo,S.G,S.C3,S.D
for k in ('cap','sec','bub','dot','beat','card','turn','shape','quiz'): S.E[k].clear()
S.V.clear(); S.M.clear(); S.T.t=0
V,M,T=S.V,S.M,S.T; BG=[];CAP=[];BIG=[];NOTE=[];CHAIR=[];BRD=[]
def bg(name,dark=.45,off=0): BG.append((T.t,name,dark,off))
def spoken(s):
    for a,b in [('Am','에이 마이너'),('5플랫','다섯 번째 플랫'),('G ','지 '),('G는','지는')]: s=s.replace(a,b)
    return s
def say(s,voice=None,after=.38):
    x,r=tts(spoken(voice or s),9,.98); on=np.flatnonzero(np.abs(x)>.012); x=x[max(0,on[0]-900):on[-1]+2500]
    V.append((T.t,x)); d=len(x)/r; CAP.append((T.t,T.t+d+.15,s)); t=T.t; T.t+=d+after; return t
def big(txt,t0,t1,pos='c',size=150,small=''): BIG.append((t0,t1,txt,pos,size,small))
def gap(d): T.t+=d
def play(bars,style='ballad',chords=None,labels=None,keep=1.0,hot=(),bpm=None,vel=92,title=''):
    bt=60/(bpm or S.BPM[style]); t0=T.t+.3; n=len(bars)*4 if len(bars)>1 else int(np.ceil(sum(b for _,b in bars[0][0])/4)*4)
    if chords: S.back(t0,bt,style,chords)
    for i,(ns,syl) in enumerate(bars):
        t=t0+i*4*bt; j=0; out=[]
        for m,b in ns:
            if m: M.append(('lead',m,t,b*bt*.97,vel)); out.append((m,t,b*bt,syl[j] if j<len(syl) else '',(i,j) in hot)); j+=1
            t+=b*bt
        NOTE.append(dict(t0=t0-.3,t1=t0+n*bt+keep,i=i,n=len(bars),beg=t0+i*4*bt,len=(4 if len(bars)>1 else n)*bt,notes=out,label=(labels or ['']*9)[i],title=title))
    T.t=t0+n*bt+.35; return t0
BAP=[(A,1),(A,.5),(A,.5),(A,2)]; Q=[(A,1),(A,.5),(A,.5),(C,2)]; ANS=[(C,1),(A,.5),(C,.5),(A,2)]; W=[(A,.5),(C,.5),(A,2),(None,1)]
# 1 여는 말
bg('v44154',.25); gap(1.0); t=T.t; say('안녕하세요.'); say('오늘은 기타를 내려놓고, 편하게 앉아서 듣기만 하시면 됩니다.'); big('일렉 솔로,\n듣기만 해도 보입니다',t-.6,T.t+.2,'l',112)
bg('p1751731',.4); say('통기타로 코드를 잡고 노래하는 건, 이제 어렵지 않습니다.'); bg('v50298',.35); say('그런데 일렉 기타를 메고 솔로 자리가 오면, 손이 멈춥니다.')
bg('v42843',.3); t=T.t; say('손이 느려서일까요? 아닙니다.'); say('무슨 말을 할지, 정하지 않아서입니다.'); big('손이 아니라\n할 말이 없었던 것',t+1.2,T.t,'c',120)
bg('v44153',.35); t=T.t; say('오늘 이야기는 한 문장입니다. 솔로는, 말입니다.',after=.9); big('솔로는 말이다',t+1.6,T.t,'c',190); gap(.2)
# 2 글자와 말
bg('p6580251',.4); t=T.t; say('많은 분들이 스케일부터 외웁니다.'); say('스케일은 글자입니다. 가, 나, 다, 라 같은 거죠.'); 
play([([(m,.5) for m in (C3,D,Eo,G,A,C,A,G)],'가나다라마바마라')],chords=['Am'],keep=2.6,title='스케일')
say('틀린 음은 없습니다. 그런데, 무슨 말인지는 모르겠죠.')
bg('v50287',.35); say('이번에는 글자를 딱 하나만 쓰겠습니다. 음 하나, 라입니다.'); play([(BAP,'')],chords=['Am'],keep=.2,title='음 하나'); say('뭐라고 했을까요?'); say('밥, 먹었어?'); play([(BAP,'밥먹었어')],chords=['Am'],keep=3.8,title='음 하나')
t=T.t; say('이제 들리시죠. 음은 하나뿐인데, 말이 됐습니다.'); say('말투가 있으면, 음 하나로도 솔로가 시작됩니다.',after=.7)
bg('v44158',.35); big('1. 말투\n음보다 먼저',T.t-.5,T.t+2.6,'c',140); say('첫 번째. 음보다, 말투가 먼저입니다.',after=.9)
# 3 질문과 대답
bg('p3182812',.5); say('사람이 말할 때를 떠올려 보세요.'); say('물어볼 때는 끝이 올라가고, 대답할 때는 끝이 내려옵니다.'); say('기타도 똑같습니다. 물어보겠습니다.')
bg('v3265',.35); play([(Q,'밥먹었어')],'blues',['Am'],keep=1.4,hot={(0,3)},title='질문'); say('대답하겠습니다.'); play([(ANS,'응먹었어')],'blues',['Am'],keep=3.2,hot={(0,3)},title='대답'); say('쓴 음은 라와 도, 두 개입니다.'); say('도에서 끝나면 질문, 라에서 끝나면 대답입니다.')
bg('v41304',.35); say('두 사람이 이야기하는 것처럼, 이어서 들어 보세요.'); play([(Q,'밥먹었어'),(ANS,'응먹었어'),([(C,.5),(A,.5),(C,3)],'어디가'),([(C,.5),(A,.5),(C,.5),(A,2.5)],'집에간다')],'blues',['Am']*4,['질문','대답','질문','대답'],keep=1.2,hot={(0,3),(1,3),(2,2),(3,3)})
say('이것만으로도 벌써, 블루스 한 대목입니다.',after=.7); bg('v3273',.35); big('2. 끝 음\n올라가면 질문, 내려오면 대답',T.t-.4,T.t+3.6,'c',112); say('두 번째. 끝나는 음이, 말의 뜻을 정합니다.',after=1.0)
# 4 쉼
bg('v5124',.4); say('노래 잘하는 사람을 보면, 꼭 숨을 쉽니다.'); say('그런데 기타는 숨이 차지 않습니다. 그래서 안 쉬게 됩니다. 들어 보세요.')
bg('v42840',.4); busy=[(x,.5) for x in (A,C,A,G,A,C,A,C)]; play([(busy,''),([(x,.5) for x in (A,G,A,C,C,A,G,A)],'')],chords=['Am','F'],keep=2.6,title=''); say('숨 막히는 말입니다. 여기서 음을 거의 다 지워 보겠습니다.')
bg('p4035347',.45); play([(W,'있잖아'),([(None,4)],'')],chords=['Am','F'],labels=['말','쉼'],keep=3.6); say('있잖아. 하고, 기다렸습니다.'); say('이 빈자리에서, 듣는 사람은 다음 말을 궁금해합니다.',after=.7); big('3. 쉼\n빈자리도 연주입니다',T.t-.4,T.t+3.2,'c',130); say('세 번째. 쉬는 것도, 연주입니다.',after=1.0)
# 5 되풀이
bg('p1105666',.4); say('공연에서 관객이 다 같이 따라 부르는 곳이 있죠. 후렴입니다.'); say('왜 따라 부를까요? 같은 말이 또 나오기 때문입니다.')
bg('v50283',.35); say('솔로도 그렇게 합니다. 같은 말을 두 번 하고, 세 번째는 끝만 바꿉니다.'); play([(W,'있잖아'),(W,'있잖아'),([(A,.5),(C,.5),(G,2),(None,1)],'배고파'),([(None,4)],'')],'blues',['Am']*4,['한 번','두 번','끝만 바꿈',''],keep=3.4,hot={(2,2)})
say('마지막 음이 귀에 확 들어오셨죠.'); say('두 번 똑같았기 때문에, 바뀐 한 음이 크게 들린 겁니다.',after=.7); big('4. 되풀이\n두 번은 같게, 끝만 다르게',T.t-.4,T.t+3.6,'c',118); say('네 번째. 두 번 들려줘야, 바꾼 것이 들립니다.',after=1.0)
# 6 의자
bg('p1957477',.5); say('이제 마지막, 제일 중요한 이야기입니다.'); say('코드가 나올 때마다, 의자가 놓인다고 생각해 보세요.')
t=T.t; say('Am 코드에는 의자가 세 개 있습니다. 라, 도, 미.'); CHAIR.append((t,T.t+.1,'Am',['라','도','미'],None)); t=T.t; say('G 코드로 바뀌면, 의자도 바뀝니다. 솔, 시, 레.'); CHAIR.append((t,T.t+.1,'G',['솔','시','레'],None))
bg('v448',.45); say('G 코드가 나오는데, 라에 그대로 서 있어 보겠습니다.'); t0=play([([(A,4)],'')],chords=['G'],keep=-9); CHAIR.append((t0-.3,T.t+2.6,'G',['솔','시','레'],'라')); say('붕 떠 있습니다. 앉을 의자가 없으니까요.')
say('바로 옆, 시로 옮겨 앉습니다.'); t0=play([([(B,4)],'')],chords=['G'],keep=-9); CHAIR.append((t0-.3,T.t+2.4,'G',['솔','시','레'],'시')); say('편안해졌습니다. 이게 착지입니다.')
bg('p3553150',.55); say('그럼 이 의자들을 새로 외워야 할까요? 아닙니다.'); t=T.t; say('5플랫에서 잡는 Am 바레 코드. 수없이 잡아 보셨을 겁니다.'); 
for j,m in enumerate((45,52,57,60,64,69)): M.append(('lead',m,T.t+j*.04,2.3,74))
gap(2.3); u=T.t; BRD.append((t,u,'full')); say('이 가운데 얇은 줄 세 개가, 바로 라, 미, 도입니다.'); 
for j,m in enumerate((A,Eo,C3)): M.append(('lead',m,T.t+.05+j*.62,.6 if j<2 else 1.4,90))
gap(2.6); say('솔로의 의자는, 이미 알고 계신 코드 안에 있었습니다.',after=.7); BRD.append((u,T.t,'top'))
bg('v50293',.35); big('5. 착지\n코드가 바뀌면 의자도 바뀐다',T.t-.2,T.t+4.0,'c',112); say('다섯 번째. 지나가는 음은 자유롭게, 머무는 음은 의자 위에.',after=1.0)
# 7 솔로가 만들어지는 과정
bg('v50298',.4,3); say('이제 솔로 하나가 만들어지는 과정을 보여 드리겠습니다.'); say('코드는 네 개. Am, F, C, G입니다.','코드는 네 개. 에이 마이너, 에프, 씨, 지입니다.'); CH4=['Am','F','C','G']
bg('v44153',.3); say('먼저, 의자에만 앉아 봅니다. 한 코드에 한 음씩.'); play([([(A,4)],''),([(A,4)],''),([(Eo,4)],''),([(B,4)],'')],chords=CH4,labels=CH4,keep=1.0,hot={(0,0),(1,0),(2,0),(3,0)}); say('벌써 노래의 뼈대가 들립니다. 여기에 말투를 붙이겠습니다.')
bg('v41304',.3); P=[(W,'있잖아'),(W,'있잖아'),([(A,.5),(C,.5),(Eo,2),(None,1)],'오늘은'),([(B,4)],['좋다'])]; H={(0,2),(1,2),(2,2),(3,0)}
play(P,chords=CH4,labels=CH4,keep=1.2,hot=H); say('있잖아, 있잖아, 오늘은, 좋다. 말하고, 되풀이하고, 바꾸고, 앉았습니다.'); say('마지막으로, 의자 사이를 조금만 걸어 보겠습니다.')
bg('v50287',.25,2); F=[([(A,.5),(C,.5),(A,1),(None,.5),(G,.5),(A,1)],''),([(A,.5),(C,.5),(A,1),(None,.5),(C,.5),(A,1)],''),([(A,.5),(C,.5),(A,.5),(G,.5),(Eo,2)],''),([(G,.5),(A,.5),(B,3)],'')]
play(F,chords=CH4,labels=CH4,keep=1.2,hot={(0,4),(1,4),(2,4),(3,2)}); say('빠른 손은 한 번도 쓰지 않았습니다.'); say('음은 다섯 개뿐이었고, 그런데도 솔로가 됐습니다.')
# 8 닫는 말
bg('v44154',.3,4); t=T.t; say('정리하겠습니다.',after=.3); say('말투로 시작하고, 끝 음으로 뜻을 정하고, 쉬고, 되풀이하고, 의자에 앉는다.'); big('말투   끝 음   쉼\n되풀이   착지',t,T.t+.1,'c',120)
bg('p1190298',.4); say('다음에 좋아하는 기타 솔로를 들으실 때, 손가락을 보지 마세요.'); say('어디서 쉬는지, 어디에 앉는지. 그 두 가지만 들어 보세요.')
bg('p3073891',.4); t=T.t; say('어제까지 안 들리던 말이, 들리기 시작할 겁니다.'); say('그때 기타를 들고, 한마디만 해 보세요.',after=.9); big('한마디만\n해 보세요',t+3,T.t+4.5,'c',160); play([(BAP,'밥먹었어')],chords=['Am'],keep=-9); gap(1.8); END=T.t
S.END=END
if __name__=='__main__': print('길이',round(END),len(V),'문장'); print([(round(b[0]),b[1]) for b in BG])
