"""81편부터 쓰는 놀이와 자동 연습 (2026-12-30 수호: 「재미있게 구성해서 편하고 흥미를 느낄 수 있도록, 따라 하다 보면 실력이 점점 늘 수 있도록 아주 자동으로 잘할 수 있게」).
설명을 늘리지 않고, 가만히 따라오기만 해도 외워지게 하는 놀이로 20분을 채운다.
 VANISH 지워지는 악보: 되풀이할 때마다 음이 몇 개씩 가려지고, 치고 나면 보인다. 마지막에는 악보 없이 치고 있다.
 LADDER 빠르기 계단: 한 번에 조금씩만 빨라진다.   ECHO 메아리: 한 마디 듣고 한 마디 따라 친다(ears=True 는 귀로만).
 EAR 귀 맞히기: 소리를 듣고 보기에서 고른다.       CARDS 코드 카드: 다음 카드 한 장만 보인다.   DROP 밴드가 사라져도 박자를 지킨다.
run() 은 편 번호에 따라 순서를 바꾸고, 놀이 하나를 마칠 때마다 별을 켠다. 복습은 1·3·8·20·40편 전에서 꺼낸다."""
import random
TARGET=1206
FACT=['오늘의 토막 이야기입니다. 제일 낮은 미는 일 초에 사십한 번쯤 떨립니다. 눈으로도 줄이 흔들리는 게 보이죠.',
'오늘의 토막 이야기입니다. 열두 번째 플랫은 줄의 정확히 한가운데입니다. 줄이 반이 되면 소리는 한 층 올라갑니다.',
'오늘의 토막 이야기입니다. 일렉 베이스가 널리 팔리기 시작한 것은 천구백오십일 년입니다. 생각보다 젊은 악기입니다.',
'오늘의 토막 이야기입니다. 그 첫 베이스의 이름은 프리시전, 정확하다는 뜻입니다. 플랫이 있어서 음이 정확하다는 자랑이었습니다.',
'오늘의 토막 이야기입니다. 그 베이스를 만든 레오 펜더는, 정작 기타를 칠 줄 몰랐다고 합니다.',
'오늘의 토막 이야기입니다. 폴 매카트니도 처음부터 베이스를 치지는 않았습니다. 치던 친구가 팀을 떠나서 맡게 됐죠.',
'오늘의 토막 이야기입니다. 소울 음악의 전설 제임스 재머슨은, 오른손 검지 하나로 거의 다 쳤다고 합니다.',
'오늘의 토막 이야기입니다. 엄지로 때리는 슬랩은, 드럼 없는 무대에서 드럼 소리를 내려다 생겼다고 전해집니다.',
'오늘의 토막 이야기입니다. 도레미라는 이름은 천 년쯤 전, 어떤 성가의 구절 첫 글자들에서 왔습니다.',
'오늘의 토막 이야기입니다. 그때 도의 이름은 우트였습니다. 부르기 어려워서 나중에 도로 바뀌었죠.',
'오늘의 토막 이야기입니다. 중국에서 나온 구천 년쯤 된 뼈 피리로도, 지금 우리가 아는 가락을 불 수 있다고 합니다.',
'오늘의 토막 이야기입니다. 공연장에서 귀에 안 들릴 만큼 낮은 소리를 틀었더니, 사람들이 더 많이 춤췄다는 연구가 있습니다.',
'오늘의 토막 이야기입니다. 연습한 손동작은 자는 동안에 더 단단해집니다. 오늘 안 되던 것이 내일 되는 이유입니다.',
'오늘의 토막 이야기입니다. 한 번에 두 시간보다, 나눠서 이십 분씩이 더 오래 남습니다. 지금 잘하고 계신 겁니다.',
'오늘의 토막 이야기입니다. 다시 읽는 것보다 떠올려 보는 것이 훨씬 오래 남습니다. 그래서 악보를 자꾸 지우는 겁니다.',
'오늘의 토막 이야기입니다. 휴대폰 스피커는 낮은 음을 거의 못 냅니다. 우리 귀가 나머지 소리로 낮은 음을 짐작하는 거죠.',
'오늘의 토막 이야기입니다. 박자를 세는 메트로놈은 이백 년쯤 됐습니다. 베토벤도 썼습니다.',
'오늘의 토막 이야기입니다. 트로트라는 이름은 폭스트롯이라는 춤에서 왔습니다. 쿵짝은 원래 춤의 걸음이었죠.',
'오늘의 토막 이야기입니다. 보사노바는 포르투갈 말로 새로운 흐름이라는 뜻입니다. 브라질 바닷가 동네에서 태어났습니다.',
'오늘의 토막 이야기입니다. 베이스 네 줄의 이름은 기타의 굵은 네 줄과 같습니다. 소리만 한 층 낮습니다.',
'오늘의 토막 이야기입니다. 한 층 위의 음은 정확히 두 배로 빨리 떨립니다. 그래서 같은 이름으로 불러도 어색하지 않습니다.',
'오늘의 토막 이야기입니다. 새 줄은 소리가 밝고, 오래된 줄은 둥급니다. 일부러 오래된 줄만 쓰는 연주자도 있습니다.',
'오늘의 토막 이야기입니다. 피아노 치는 사람의 왼손이 하는 일이, 바로 우리가 하는 일입니다.',
'오늘의 토막 이야기입니다. 플랫이 없는 베이스도 있습니다. 손가락이 조금만 틀려도 음이 틀어져서, 귀가 아주 좋아야 합니다.',
'오늘의 토막 이야기입니다. 긴장하면 누구나 빨라집니다. 무대에서는 조금 느리다 싶은 것이 딱 맞는 빠르기입니다.']
FACT2=['파헬벨의 캐논에서 첼로는 같은 여덟 음을 스물여덟 번 되풀이합니다. 우리는 아직 멀었습니다.','클레멘타인은 금을 캐러 사람들이 몰리던 시절의 노래입니다. 우리말 가사는 고기 잡는 아버지로 바뀌었죠.','징글벨의 처음 제목은, 말 한 마리가 끄는 썰매였습니다. 가사에는 크리스마스라는 말이 한 번도 안 나옵니다.','고요한 밤은 천팔백십팔 년, 오스트리아의 작은 성당에서 기타 반주로 처음 불렸습니다.','꿈속의 고향은 원래 교향곡의 한 대목입니다. 노랫말은 나중에 작곡가의 제자가 붙였습니다.','그린슬리브스는 사백 년이 훌쩍 넘은 노래입니다. 누가 지었는지는 지금도 모릅니다.','백조의 호수는 처음 무대에 올랐을 때 평이 좋지 않았습니다. 지금은 가장 사랑받는 발레죠.','산왕의 궁전을 지은 그리그는, 정작 이 곡을 별로 좋아하지 않았다고 편지에 썼습니다.','작곡가 생상스는 캉캉을 아주 느리게 늘여서, 거북이라는 곡을 만들었습니다. 거북이가 추는 캉캉입니다.','작은 별의 가락은 프랑스의 옛 노래입니다. 모차르트는 이 가락으로 변주를 열두 개나 만들었습니다.',
'앵무새 한 마리가 음악 빠르기에 맞춰 춤을 춰서, 과학자들이 논문을 썼습니다. 이름은 스노볼입니다.','보통 걸음은 일 분에 백 걸음 남짓입니다. 그래서 그 빠르기의 음악에는 발이 저절로 움직입니다.','셋잇단음 느낌의 블루스와 똑바른 여덟 음의 로큰롤이, 한 곡 안에서 섞여 있던 시절도 있었습니다.','아프리카 여러 곳의 북 연주에서는, 셋과 둘을 겹치는 것이 우리의 쿵짝만큼 흔합니다.','다섯 박자 재즈 테이크 파이브는 천구백오십구 년에 나왔습니다. 안 팔릴 거라던 곡이 크게 사랑받았죠.','우리 민요에는 셋씩 도는 장단이 많습니다. 굿거리도 크게 네 번, 속으로는 셋씩 돕니다.','초기 재즈 악단에서는 튜바가 베이스를 맡기도 했습니다. 숨이 차서 한 마디에 두 번만 불었답니다.','아무 소리도 없는 곡도 있습니다. 존 케이지의 사 분 삼십삼 초. 연주자는 앉아서 쉬기만 합니다.','마라톤 선수처럼 드러머도 시합을 합니다. 일 분에 누가 더 많이 치나 겨루는 대회가 있었습니다.','노래를 들으며 소름이 돋아 본 사람이 절반이 넘는다는 조사가 있습니다. 여러분도 그런가요?',
'바흐는 첼로 한 대로만 연주하는 모음곡을 여섯 개 지었습니다. 네 줄로 혼자서도 충분하다는 증거죠.','줄의 삼분의 이만 울리면 다섯 음 위의 소리가 납니다. 일곱 번째 플랫이 바로 그 자리입니다.','베이스 줄은 네 개가 보통이지만, 다섯 줄, 여섯 줄짜리도 있습니다. 우리는 네 줄로 충분합니다.','스코틀랜드 백파이프에는 가락 뒤에서 계속 울리는 관이 있습니다. 한 음을 깔고 노래하는 악기죠.','어메이징 그레이스의 가사를 쓴 존 뉴턴은, 젊은 날 노예선의 선장이었습니다. 뉘우치고 쓴 노래입니다.','아리랑은 이천십이 년에 유네스코 인류무형문화유산이 되었습니다. 전해지는 가사가 수천 가지입니다.','모타운의 녹음실은 원래 사진 작업실이었던 집입니다. 연주자들은 그곳을 뱀 구덩이라고 불렀습니다.','다른 나라 말로 된 자장가를 처음 들어도, 아기들의 심장은 느긋해졌다는 연구가 있습니다.','떨릴 때 나는 신난다 하고 말하면 더 잘한다는 연구가 있습니다. 긴장과 신남은 몸이 비슷하답니다.','무대 인사는 연주의 일부입니다. 사람들은 처음과 끝을 제일 오래 기억하니까요.']
FACT2=['오늘의 토막 이야기입니다. '+x for x in FACT2]      # 131편부터. 앞의 이야기가 되풀이되지 않게 따로 둔다
TIP=['어깨가 올라가 있으면 내려 주세요. 귀도 어깨가 편해야 잘 들립니다.','왼손 엄지가 넥을 꽉 쥐고 있지는 않나요? 살짝만 받쳐 주세요.','물 한 모금 드셔도 좋습니다. 음악은 기다려 줍니다.','눈을 잠깐 감아 보세요. 방금 친 소리가 아직 남아 있을 겁니다.','손목을 천천히 두 바퀴 돌려 주세요. 반대로도 두 바퀴.','턱에 힘이 들어가 있다면 풀어 주세요. 신기하게 손가락도 풀립니다.','발바닥을 바닥에 편하게 붙여 보세요. 박자는 발에서 시작합니다.']
def install(G):
    say,S,B,BIG,bg,gap,P,M,scene,tap,TL=[G[k] for k in ('say','S','B','BIG','bg','gap','P','M','scene','tap','TL')]; now=lambda:G['T']; KEY=['p5','p1','p3','p4','p2']; st=dict(ph=0,ms=None,done=0)
    def ding(ns=(72,76,79,84),d=.07,v=66): [M.append(('ep',m,now()+i*d,.7,v)) for i,m in enumerate(ns)]
    def TK(txt,lines,photo=None,size=150):
        """큰 글씨와 말. 끝나면 어두운 바탕으로 돌아온다"""
        st['ph']+=1; bg(photo or KEY[(st['ph']+G['NUM'])%5],.48); BIG(txt,size); S(lines); bg('',0)
    def snd(x,b=.62):
        k,_,v=x.partition(':')
        if k=='c': [G['chord'](c,1.5) for c in v.split()]
        elif k=='n': [(G['bass'](G['pit'](G['tok'](w)[0]),now(),G['tok'](w)[1]*b*.96,100),gap(G['tok'](w)[1]*b)) for w in v.split() if G['tok'](w)[0]!='R' or gap(G['tok'](w)[1]*b)]
        elif k=='2':      # 베이스&가락. 두 줄이 어느 쪽으로 움직이는지 듣는 문제(121편)
            for w in v.split(): u,_,z=w.partition('&'); d=G['tok'](z)[1]*b; M.append(('lead',G['pit'](G['tok'](z)[0])+24,now(),d*.96,88)); G['bass'](G['pit'](u),now(),d*.96,100); gap(d)
        elif k=='d':      # 베이스 하나로 두 음을 같이(151편부터)
            for w in v.split(): u,_,z=w.partition('&'); d=G['tok'](z)[1]*b; G['bass'](G['pit'](u),now(),d*.96,100); G['bass'](G['pit'](G['tok'](z)[0]),now()+.012,d*.96,88); gap(d)
        elif k=='b':      # 화음과 집주인을 같이
            for c in v.split():
                r=(G['CHN'][c][0] if '/' not in c else {'E':4,'B':11,'G':7,'A':9,'C':0}[c.split('/')[1]]); m=28+(r-4)%12; m+=12 if m<31 and r in(4,) else 0; G['bass'](m,now(),1.25,104); G['chord'](c,1.35)
        elif k=='m': [(M.append(('lead',G['pit'](G['tok'](w)[0])+24,now(),G['tok'](w)[1]*b*.96,88)),gap(G['tok'](w)[1]*b)) for w in v.split()]
        gap(.45)
    def EAR(title,q,opts,ans,play,after,twice=True,wait=2.6):
        i=len(G['SC']); scene('choice',title=title,opts=opts,ans=ans,rev=None,ask=9e9); X=G['SC'][i]; say(q); snd(play); 
        if twice: say('한 번 더.',.2); snd(play)
        X['ask']=now(); [M.append(('drum',37,now()+j*.65,.2,40)) for j in range(int(wait/.65))]; gap(wait); X['rev']=now(); ding((76,84),.09,58); gap(.35); say(after); snd(play); gap(.3)
    def one(s): return [x.strip() for x in s.split('|')]
    def ECHO(s,ch,sty='pop',bpm=None,title='메아리',ears=False,**k):
        a=one(s); c=ch.split(); n=len(a)*2; s2=' | '.join(x for x in a for _ in (0,1)); c2=' '.join(x for x in c for _ in (0,1)); T_=set(range(0,n,2)); U=set(range(1,n,2)); ro=['듣기','따라']*len(a)
        if ears: reps=[(bpm,'귀로만 듣고, 다음 마디에 따라 치기',1,dict(vol=[1,.3]*len(a),ear=T_,roles=ro,hide=1)),(bpm,'한 번 더. 이번에는 제 소리가 없습니다',1,dict(vol=[1,0]*len(a),ear=T_,roles=ro,hide=1))]
        else: reps=[(bpm,'한 마디 듣고, 한 마디 따라 치기',1,dict(vol=[1,.35]*len(a),roles=ro)),(bpm,'한 번 더. 따라 치는 자리는 혼자입니다',1,dict(vol=[1,0]*len(a),roles=ro))]
        P(s2,c2,sty,reps,title=title,once=True,**k)
    def VANISH(s,ch,sty='pop',bpm=None,title='',steps=(0,.35,.7,1),last=True,**k):
        C=['다 보입니다. 편하게 한 번','몇 개가 지워집니다','절반 넘게 지워집니다','악보가 없습니다. 손이 기억합니다']; b=bpm or G['STY'][sty]
        P(s,ch,sty,[(b,C[0] if x==0 else C[3] if x==1 else C[1] if x<.5 else C[2],1 if x<1 else .6,dict(hide=x)) for x in steps]+([(b,'제 소리도 사라집니다. 혼자서 끝까지',0,dict(hide=1))] if last else []),title=title or '지워지는 악보',**k)
    def LADDER(s,ch,sty='pop',bpms=(72,78,84,90),title='',**k):
        n=len(bpms); P(s,ch,sty,[(b,['첫 계단. 아주 편하게','한 계단 위로','또 한 계단','거의 다 왔습니다','꼭대기입니다'][i if i<n-1 else 4],1,dict(level=(i+1,n))) for i,b in enumerate(bpms)],title=title or '빠르기 계단',**k)
    def CARDS(ch,sty='pop',bpm=None,caps=('집주인만 쳐도 성공입니다','이번에는 마음대로'),title='코드 카드'):
        R={'C':'C','F':'F,','G':'G,','A':'A,','E':'E,','D':'D'}; b=bpm or G['STY'][sty]; P(' | '.join(R[c[0]]+'/4' for c in ch.split()),ch,sty,[(b,x,0,dict(cards=1)) for x in caps],title=title,blank=True)
    def DROP(s,ch,sty='pop',bpm=None,drop=(4,5),title='밴드가 사라져도',**k):
        n=len(one(s)); ro=['혼자' if i in drop else '' for i in range(n)]; P(s,ch,sty,[(bpm,'반주가 사라져도 박자를 지키세요',1,dict(drop=drop,roles=ro)),(bpm,'이번에는 제 베이스도 없습니다',1,dict(drop=drop,roles=ro,vol=[0 if i in drop else .5 for i in range(n)]))],title=title,once=True,**k)
    def CHEER(): M.append(('cheer',60,now(),3.2,100)); gap(2.2)
    def MISSION(title,items): st.update(ms=(title,items),done=0); scene('mission',title=title,items=items,done=0,new=False)
    def STAR(line=None):
        st['done']+=1; t,it=st['ms']; bg('',0); scene('mission',title=t,items=it,done=st['done'],new=True); ding(); gap(.7); line and S(line); gap(.35)
    def TICKS(k=3): [M.append(('drum',37,now()+j*.8,.2,42)) for j in range(k)]; gap(k*.8)
    G.update(TK=TK,EAR=EAR,ECHO=ECHO,VANISH=VANISH,LADDER=LADDER,CARDS=CARDS,DROP=DROP,CHEER=CHEER,MISSION=MISSION,STAR=STAR,TICKS=TICKS,snd=snd,ding=ding)
SKIPT=('듣기','없이','복습','손 풀기')
def collect(n,G):
    """n편에서 따라 치기만 뽑는다. 81편 앞의 대본도 같은 길로 읽는다"""
    out=[]; no=lambda *a,**k:0; env=dict(G); env.update({k:no for k in ('say','S','INTRO','WARM','REC','FIN','B','BIG','ST','TL','tap','chord','gap','bg','scene','TK','EAR','ECHO','CARDS','DROP','CHEER','MISSION','STAR','TICKS','snd','ding','bass')}); env['NUM']=n
    def P(s,ch,sty='pop',reps=((None,''),),title='',**k):
        if not k.get('blank') and not k.get('once') and not any(x in title for x in SKIPT) and all(s!=y['s'] for y in out): out.append(dict(s=s,ch=ch,sty=sty,reps=[tuple(r) for r in reps],title=title,k={a:b for a,b in k.items() if a in('lead','me','fill4','tone','fmap','ring')},n=n))
    env['P']=P; env['VANISH']=lambda s,ch,sty='pop',bpm=None,title='',steps=0,last=0,**k:P(s,ch,sty,[(bpm,'')],title,**k); env['LADDER']=lambda s,ch,sty='pop',bpms=(72,90),title='',**k:P(s,ch,sty,[(b,'') for b in bpms],title,**k)
    exec(compile(open(G['HERE']+f'ep/b{n:02d}.py',encoding='utf8').read(),f'b{n:02d}','exec'),env); return out
# ---- 귀 맞히기 문제. (이 편부터, 만드는 함수). 새로 배운 것이 먼저 나온다
def bank(rnd):
    N=lambda *a:rnd.choice(a); W={'C':'도','D':'레','E':'미','F':'파','G':'솔','A':'라','G,':'낮은 솔','A,':'낮은 라'}
    def same():
        a=N('C','D','E','F'); b=N(a,a,{'C':'D','D':'E','E':'F','F':'G'}[a]); k=int(a!=b); return ('같을까, 다를까','두 음을 들어 보세요. 같은 음일까요, 다른 음일까요?',['같은 음','다른 음'],k,f'n:{a}/1.5 {b}/1.5',['같은 음입니다. '+W[a]+' 두 번이었습니다.',f'다른 음입니다. {W[a]}, {W[b]}였습니다.'][k])
    def updown():
        a,b=N(('C','E'),('C','G'),('E','A'),('G','D'),('F','C'),('A','E'),('D','F'),('G','E')); o='CDEFGAB'; k=int(o.index(b)<o.index(a)); return ('올라갈까, 내려갈까','두 번째 음은 올라갔을까요, 내려갔을까요?',['올라간다','내려간다'],k,f'n:{a}/1.5 {b}/1.5',f'{["올라갔습니다","내려갔습니다"][k]}. {W[a]}에서 {W[b]}였습니다.')
    def root():
        L=['C','F','G']; c=N(*L); return ('집주인은 누구?','바닥에 깔린 소리를 들어 보세요. 어느 집일까요?',['C/집주인 도','F/집주인 파','G/집주인 솔'],L.index(c),'b:'+c+' '+c,f'{c} 코드였습니다.')
    def mood():
        L=['C','F','G','Am','Em','Dm']; c=N(*L); k=int('m' in c); return ('밝을까, 쓸쓸할까','이 집의 분위기는 어느 쪽인가요?',['밝다','쓸쓸하다'],k,'c:'+c,f'{["밝은","쓸쓸한"][k]} 집, {c} 코드였습니다.')
    def move():
        L=['F','G','Am']; c=N(*L); return ('도에서 어디로?','C에서 출발합니다. 어디로 갔을까요?',['C에서 F/네 걸음','C에서 G/다섯 걸음','C에서 Am/쓸쓸한 옆집'],L.index(c),'b:C '+c,f'{c}로 갔습니다.')
    def prog():
        L=['C Am F G','C G Am F','Am F C G']; k=rnd.randrange(3); return ('어느 길일까','네 집을 지나갑니다. 어느 길이었을까요?',['C Am F G/도에서 라로','C G Am F/도에서 솔로','Am F C G/라에서 출발'],k,'b:'+L[k],f'{L[k].replace(" ",", ")}. 이 길이었습니다.')
    def step():
        a=N(('C D E F',0),('F E D C',0),('G, A, B, C',0),('C F C G',1),('C G E C',1),('A, E A E',1)); return ('계단일까, 뜀뛰기일까','베이스가 걸어갔나요, 뛰어갔나요?',['계단','뜀뛰기'],a[1],'n:'+a[0],['계단이었습니다. 옆 칸으로만 갔습니다.','뜀뛰기였습니다. 식구에게로 건너뛰었습니다.'][a[1]])
    def rhythm():
        L=[('C/1 C/1 C/1 C/1','둥 둥 둥 둥'),('C/1.5 C/0.5 C/2','둥 두둥'),('C/0.5 C/0.5 C/1 C/0.5 C/0.5 C/1','두두 둥 두두 둥'),('C/1.5 C/1.5 C/1','둥, 둥, 둥')]; p=rnd.sample(L,3); k=rnd.randrange(3); return ('어떤 리듬일까','한 음으로 리듬만 칩니다. 어느 것일까요?',[x[1] for x in p],k,'n:'+p[k][0],p[k][1]+'. 이 리듬이었습니다.')
    def tune():
        L=[('C E G E C/2','C'),('F A C\' A F/2','F'),('G B D\' B G/2','G'),('A, C E C A,/2','Am')]; p=rnd.sample(L,3); k=rnd.randrange(3); return ('가락에 어울리는 집','노래 가락만 들려 드립니다. 어느 코드가 어울릴까요?',[x[1] for x in p],k,'m:'+p[k][0],f'{p[k][1]}입니다. 가락이 그 집 식구들로 되어 있었습니다.')
    def dest():
        k=rnd.randrange(2); return ('집에 도착했을까','끝난 느낌인가요, 더 가야 할 느낌인가요?',['도착했다','아직 길 위'],k,['b:F G C','b:C F G'][k],['도착했습니다. C로 돌아왔죠.','아직 길 위입니다. G에서 멈췄습니다.'][k])
    def meter():
        k=rnd.randrange(2); return ('셋일까, 넷일까','발로 세어 보세요. 셋씩 돌까요, 넷씩 갈까요?',['셋씩 돈다','넷씩 간다'],k,['n:C,/.8 E/.8 G/.8 C,/.8 E/.8 G/.8','n:C,/.8 E/.8 G/.8 E/.8 C,/.8 E/.8 G/.8 E/.8'][k].replace('C,','C'),['셋씩 돌았습니다. 왈츠입니다.','넷씩 갔습니다. 행진처럼요.'][k])
    def song():
        L=[('E/1 E/1 E/2 E/1 E/1 E/2','징글벨'),('C C G G A A G/2','작은 별'),('G/1.5 a G E/2 G/1.5 a G E/2','고요한 밤'),('E/1.5 g G/2 E/1.5 d C/2','꿈속의 고향'),('C D E C C D E C','안녕 자크/프랑스 돌림 노래')]; p=rnd.sample(L,3); k=rnd.randrange(3); return ('어느 노래일까','노래의 첫머리만 들려 드립니다. 무슨 노래일까요?',[x[1] for x in p],k,'m:'+p[k][0],p[k][1].split('/')[0]+'입니다. 몇 음만 들어도 아시는군요.')
    def split():
        L=[('C C C/2','한 박에 하나'),('c c c c C/2','한 박에 둘'),('C/.333 C/.333 C/.334 C/.333 C/.333 C/.334 C/2','한 박에 셋'),('c. c. c. c. c. c. c. c. C/2','한 박에 넷')]; p=rnd.sample(L,3); k=rnd.randrange(3); return ('한 박에 몇 개일까','두 박 동안 나온 뒤 멈춥니다. 한 박에 몇 개였을까요?',[x[1] for x in p],k,'n:'+p[k][0],p[k][1]+', 였습니다.')
    return [(131,meter),(135,song),(143,split),(81,same),(81,updown),(82,root),(83,mood),(84,move),(84,dest),(85,prog),(86,step),(87,rhythm),(88,tune)]
def run(G):
    n=G['NUM']; say,S,TK,BIG,bg,gap,STAR,MISSION=[G[k] for k in ('say','S','TK','BIG','bg','gap','STAR','MISSION')]; now=lambda:G['T']; STY=G['STY']; rnd=random.Random(n*7); pick=lambda L,i=0:L[(n+i)%len(L)]
    ex=[]
    for e in collect(n,G):      # 여덟 마디가 앞의 네 마디를 품고 있으면 긴 쪽만 둔다
        ex.append(e)
    me=lambda e:e['k'].get('me') or G['MEB'].get(e['sty'],4); nb=lambda e:len(e['s'].split('|')); tempo=lambda e:sorted(r[0] or STY[e['sty']] for r in e['reps']); dur=lambda e,b:nb(e)*me(e)*60/b
    def play(e,reps,title=None,sty=None,**x): G['P'](e['s'],e['ch'],sty or e['sty'],reps,title=title or e['title'],**{**e['k'],**x})
    many=lambda e,b,sec,lo,hi:max(lo,min(hi,round(sec/dur(e,b))))
    short=[e for e in ex if nb(e)<=8 and dur(e,tempo(e)[0])<=30] or ex; core=ex[-4:]; big=ex[-1]
    alone=n>130 and big['sty'] in('solo','two4','one1'); AL=lambda x:x.replace('밴드와 함께','혼자서 끝까지') if alone else x      # 밴드 없이 치는 편(149편, 151편부터)에서 밴드라고 말하지 않는다
    def slow():
        TK('같이 치기\n아주 천천히',pick(['이제 같이 치겠습니다. 외우려고 하지 마세요. 따라만 오시면 저절로 됩니다.','이제부터는 놀이터입니다. 틀려도 아무도 모릅니다. 편하게 따라오세요.','머리는 쉬게 두고, 손만 데려오세요. 천천히 갑니다.','오늘의 재료를 손에 쥐여 드리겠습니다. 천천히, 한 음씩입니다.']))
        for i,e in enumerate(core[-3:]):
            i and S(pick(['다음 것입니다. 이번에도 느긋하게 갑니다.','이어서 갑니다. 소리가 끊기지 않게 이어 보세요.','하나 더 갑니다. 입으로 음 이름을 불러 보세요.'],i)); b=max(50,round(tempo(e)[0]*.86)); k=many(e,b,34,2,4); play(e,[(b,'눈으로 다음 자리를 보면서' if j==0 else '같은 것을 한 번 더' if j<k-1 or k<3 else '이번에는 몇 개만 지웁니다',1,dict(hide=.3 if j==k-1 and k>=3 else 0)) for j in range(k)])
    def vanish():
        e=short[-1] if len(short)<2 or n%2 else short[-2]; b=tempo(e)[0]; TK('지워지는 악보',pick(['칠 때마다 악보가 조금씩 지워집니다. 당황하지 마세요. 치고 나면 다시 보입니다.','이제 악보를 한 겹씩 벗겨 내겠습니다. 손이 먼저 알고 갈 겁니다.','지우개가 지나갑니다. 물음표가 나오면 손을 믿고 치세요.'])+'|'+pick(['틀리면 어떤가요. 첫 박에서 다시 만나면 됩니다.','하나를 놓쳐도 다음 것은 칠 수 있습니다.']))
        w=30/dur(e,b); st=(0,.3,.55,.8,1) if w>2 else (0,.4,.7,1); G['VANISH'](e['s'],e['ch'],e['sty'],b,e['title'],steps=st,**e['k']); STAR(pick(['악보 없이 치셨습니다. 별 하나입니다.','보셨죠? 외운 적이 없는데 외워졌습니다. 별 하나 드립니다.','손이 기억하고 있었습니다. 별이 켜집니다.']))
    def ear():
        TK('귀 놀이\n소리만 듣고 맞히기',pick(['이번에는 손을 쉬고 귀로 놀겠습니다. 틀려도 됩니다. 귀는 틀리면서 자랍니다.','악기를 잠깐 내려놓으셔도 좋습니다. 소리만 듣고 골라 보세요.','귀 놀이 시간입니다. 처음 떠오른 답이 대개 맞습니다.']))
        B=[f for a,f in bank(rnd) if a<=n]; B=B[-4:] if n<91 else rnd.sample(B,4); rnd.shuffle(B); seen=set()
        for f in (B*2)[:4 if n<91 else 3]:
            for _ in range(6):
                q=f()
                if q[4] not in seen: break
            seen.add(q[4]); G['EAR'](*q)
        STAR(pick(['귀도 연습이 됩니다. 별 하나 더 켜집니다.','몇 개 맞히셨나요? 하나라도 맞혔으면 귀가 열리고 있는 겁니다.','잘 들으셨습니다. 듣는 귀가 결국 손을 이끕니다.']))
    def review():
        TK('기억 깨우기',pick(['예전에 친 것들을 깜짝 꺼내 보겠습니다. 손이 먼저 반가워할 겁니다.','서랍 속에서 옛날 것을 꺼냅니다. 잊은 줄 알았는데 남아 있을 겁니다.','오래전에 친 것이 나옵니다. 그때보다 얼마나 쉬워졌는지 느껴 보세요.'])); d=[1,3,8,20,40]; rnd.shuffle(d); c=0
        for x in d:
            if n-x<11 or c>=2: continue
            L=[e for e in collect(n-x,G) if dur(e,tempo(e)[0])<=30 and nb(e)>=2]
            if not L: continue
            e=L[-1]; b=tempo(e)[0]; k=many(e,b,30,2,3); c+=1; play(e,[(b,(f'{x}시간 전에 친 것' if x>1 else '지난 시간에 친 것') if j==0 else '몇 개를 지우고 한 번 더',1,dict(hide=0 if j==0 else .5)) for j in range(k)],title='기억 깨우기. '+e['title'])
    def rest():
        bg(pick(['p5','p2','p4']),.45); BIG('잠깐 쉬어요\n토막 이야기',140); S('손을 털고, 잠깐 쉬겠습니다.|'+(FACT[(n-81)%len(FACT)] if n<131 else FACT2[(n-131)%len(FACT2)])+'|'+pick(TIP)); [G['chord'](c,2.4) for c in ('CM7','FM7','CM7')]; gap(.5); bg('',0)
    def ladder():
        e=core[-2] if len(core)>1 else core[-1]; t=tempo(e); a,z=round(t[0]*.92),round(t[-1]*1.05); m=5 if dur(e,t[0])<14 else 4 if dur(e,t[0])<26 else 3; TK('빠르기 계단',pick(['한 번에 조금씩만 빨라집니다. 언제 빨라졌는지 모를 만큼입니다.','계단을 오르듯이 빨라집니다. 숨이 차면 그 계단에 머물러도 됩니다.','빠른 것은 느린 것이 쌓인 겁니다. 한 계단씩 올라가 보겠습니다.'])); G['LADDER'](e['s'],e['ch'],e['sty'],[round(a+(z-a)*i/(m-1)) for i in range(m)],e['title'],**e['k'])
    def echo():
        L=[]
        for e in reversed(ex):
            if me(e)==4 and 'lead' not in e['k'] and ':' not in e['ch']: L+=[(x.strip(),c,e) for x,c in zip(e['s'].split('|'),e['ch'].split()) if '~' not in x and not x.strip().startswith(('R','r')) and len(x.split())<=6]
        u=[]; [u.append(x) for x in L if all(x[0]!=y[0] for y in u)]; u=[x for x in u if x[2] is u[0][2]][:4] if u else u
        if len(u)<2: return cards()
        e=u[0][2]; TK('메아리 놀이',pick(['제가 한 마디 치면, 다음 마디에 그대로 따라 해 주세요.','산에서 외치면 돌아오는 메아리처럼, 바로 따라 치는 놀이입니다.','한 마디 듣고, 한 마디 치기. 말을 배우는 아이처럼 따라 하면 됩니다.'])+(' 두 번째에는 악보가 없습니다.' if n>=84 else '')); a=' | '.join(x[0] for x in u); c=' '.join(x[1] for x in u); k={a_:b for a_,b in e['k'].items() if a_!='lead'}; G['ECHO'](a,c,e['sty'],tempo(e)[0],title='메아리. '+e['title'],**k); n>=84 and G['ECHO'](a,c,e['sty'],tempo(e)[0],title='귀로만 메아리',ears=True,**k)
    def cards():
        W=['C','F','G','Am','Dm','Em']; pre={'C':['Am','F','G','Em'],'F':['G','C','Dm'],'G':['C','Am','F'],'Am':['F','Dm','G'],'Dm':['G','F'],'Em':['Am','F']}; c=['C']
        while len(c)<7: c.append(rnd.choice([x for x in pre[c[-1]]]))
        c=c[:6]+['G','C']; TK('코드 카드 뒤집기',pick(['무엇이 나올지 모르는 카드 여덟 장입니다. 다음 한 장만 살짝 보여 드립니다.','카드가 한 장씩 뒤집힙니다. 지금 카드와 다음 카드만 보입니다.'])+'|'+pick(['집주인만 쳐도 성공입니다. 자신이 생기면 식구도 불러 보세요.','불이 켜진 자리는 무엇을 쳐도 괜찮습니다.','모르겠으면 주황만 치세요. 주황은 언제나 맞습니다.'])); G['CARDS'](' '.join(c),pick(['pop','folk','bossa','ballad','soul','country']),{'bossa':96,'ballad':68,'soul':84,'country':84}.get(pick(['pop','folk','bossa','ballad','soul','country']),78))
    def stage():
        TK('오늘의 무대',pick(['이제 무대에 오를 시간입니다. 오늘 친 것을 처음부터 끝까지 이어 갑니다.','조명이 켜졌습니다. 틀려도 멈추지만 않으면, 듣는 사람은 모릅니다.',AL('오늘의 마지막입니다. 지금까지 한 것을 밴드와 함께 즐겨 보세요.')])); free=big['k'].get('tone') is None and me(big)==4 and big['sty'] in('pop','folk','ballad','rock','country') and not any(x in big['s'] for x in(' X',' x','~')); T1=['folk','ballad','pop','country','soul','rock']; i=0; L=[big]+[e for e in reversed(core[:-1])]
        LN=['이번에는 소리를 더 길게 이어 보겠습니다. 손가락을 천천히 떼세요.' if alone else '같은 것을 다른 밴드와 해 보겠습니다. 옷만 바뀌었습니다.','이번에는 화면을 덜 보고 가 보세요.','거의 다 왔습니다. 힘을 빼고, 들으면서 갑니다.','한 번 더 갑니다. 첫 박만 지키면 나머지는 따라옵니다.','숨을 내쉬고, 다음 무대로 갑니다.']
        while now()<TARGET-dur(big,tempo(big)[0])*1.25-14 or i<1:
            e=L[i%len(L)]; t=tempo(e); b=t[0] if i%2==0 else round((t[0]+t[-1])/2); left=TARGET-now()-dur(big,tempo(big)[0])*1.25-14; k=many(e,b,min(60,max(left,24)),1,5); i and S(pick(LN,i)); s_=T1[(n+i)%6] if free and e is big else None
            play(e,[(b,AL('밴드와 함께') if j==0 else '계속 갑니다' if j<k-1 or k<3 else '제 소리는 작게',1 if j<k-1 or k<3 else .35,dict(hide=0 if j==0 else .4 if j==1 else .7)) for j in range(k)],sty=s_); i+=1
        S(pick(['마지막 한 번은 여러분의 무대입니다. 베이스 자리를 비워 두겠습니다.','이제 제가 내려가겠습니다. 베이스는 여러분입니다.','마지막입니다. 제 베이스는 없습니다. 마음껏 치세요.'])); play(big,[(tempo(big)[0],'여러분의 무대',0,dict(hide=0 if nb(big)>8 else .5))]); G['CHEER'](); STAR(pick(['별 세 개가 다 켜졌습니다. 오늘도 멋졌습니다.','별 셋. 오늘 연습은 만점입니다.','세 번째 별입니다. 스스로에게 박수를 쳐 주세요.']))
    F=[(slow,vanish,ear,rest,ladder,review,cards,stage),(echo,slow,ear,rest,vanish,review,ladder,stage),(slow,ladder,review,vanish,rest,ear,echo,stage)][n%3]; seq=[f.__name__ for f in F if f in(vanish,ear,stage)]; NM=dict(vanish='악보가 지워져도 치기',ear='소리만 듣고 맞히기',stage='혼자서 무대에 서기' if alone else '밴드와 무대에 서기')
    bg('p5',.5); MISSION('오늘의 별 세 개',[NM[x] for x in seq]); S(pick(['이제 놀이 시간입니다. 하나 할 때마다 별이 켜집니다.','오늘도 별 세 개가 기다립니다. 따라오기만 하면 다 켜집니다.','설명은 여기까지입니다. 이제 별을 모으러 가 볼까요?'])); bg('',0)
    for f in F:
        if f in(cards,echo) and now()>TARGET-240: continue      # 대본이 긴 편은 여기서 줄인다
        if f in(review,ladder) and now()>TARGET-150: continue
        f()
