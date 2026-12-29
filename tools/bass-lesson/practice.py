"""한 편을 20분 이상으로 만드는 「함께 연습」 (2026-12-29 수호: 「시간은 최소 20분 이상」).
늘어난 시간은 새 설명이 아니라 되풀이로 채운다. 천천히 → 맞혀 보기 → 지난 시간 복습 → 쉬기 → 빠르기 셋 → 맞혀 보기 → 쉬지 않고 이어 치기.
대본의 P(따라 치기)를 그대로 다시 쓰므로 편마다 따로 쓸 것이 없다. 복습은 1·2·4·8편 전 것을 꺼낸다(잊을 때쯤 다시 치면 오래 남는다). 41편부터는 1·3·8·20편 전을 꺼내 앞 고개와 잇고, 61편부터는 악보를 지우고 코드만 보는 자리가 생긴다."""
import random,re
TARGET=1206      # 마무리 인사 앞까지 채울 초
SKIP=('듣기','없이','헷갈','복습','도만')
FN={1:'검지',2:'중지',3:'약지',4:'새끼'}
def collect(n,G):
    """n편 대본에서 따라 치기만 뽑는다. 말은 하지 않는다"""
    out=[]; no=lambda *a,**k:0
    env=dict(G); env.update({k:no for k in ('say','S','INTRO','WARM','REC','FIN','B','BIG','ST','TL','tap','chord','gap','bg','scene')}); env['NUM']=n
    def P(s,ch,sty='pop',reps=((None,''),),title='',**k):
        if not k.get('blank') and not k.get('once') and not any(x in title for x in SKIP): out.append(dict(s=s,ch=ch,sty=sty,reps=list(reps),title=title,k={a:b for a,b in k.items() if a in('lead','rh','fing','me','fill4')},n=n))
    env['P']=P; exec(compile(open(G['HERE']+f'ep/b{n:02d}.py',encoding='utf8').read(),f'b{n:02d}','exec'),env)
    u=[]
    for x in out:       # 같은 악보는 한 번만
        if all(x['s']!=y['s'] for y in u): u.append(x)
    return u
def run(G):
    n=G['NUM']; say,S,B,BIG,TL,ST,tap,bg,gap,M=[G[k] for k in ('say','S','B','BIG','TL','ST','tap','bg','gap','M')]; now=lambda:G['T']; STY=G['STY']
    ex=collect(n,G); hi=n>=41; rnd=random.Random(n); pick=lambda L,i:L[(n*3+i)%len(L)]
    tempo=lambda e:sorted(r[0] or STY[e['sty']] for r in e['reps'])
    nb=lambda e:len(e['s'].split('|')); me=lambda e:e['k'].get('me') or (3 if e['sty']=='waltz' else 4)
    dur=lambda e,b:nb(e)*me(e)*60/b
    def play(e,reps,title=None,sty=None): G['P'](e['s'],e['ch'],sty or e['sty'],reps,title=title or e['title'],**e['k'])
    def many(e,b,sec,lo,hi): return max(lo,min(hi,round(sec/dur(e,b))))
    caps=lambda e:[r[1] for r in e['reps'] if r[1] and '줄이겠' not in r[1] and '빠르게' not in r[1] and '한 번 더' not in r[1]] or ['']
    # 1. 아주 천천히
    bg('p5',.5); BIG('함께 연습\n천천히'); S(pick(['설명은 여기까지입니다. 이제부터는 같이 치는 시간입니다.','이제 머리는 쉬고, 손이 배울 차례입니다.','여기서부터는 외우지 마세요. 그냥 같이 치시면 됩니다.']+['오늘 이야기는 여기까지입니다. 이제 손으로 확인해 보겠습니다.','아는 것과 치는 것은 다르죠. 이제 치는 시간입니다.','오늘의 재료가 다 나왔습니다. 하나씩 손에 붙이겠습니다.','귀는 이미 알아들었습니다. 이제 손이 따라갈 차례입니다.']*hi,0)+'|'+pick(['아주 천천히 갑니다. 틀려도 멈추지 말고 다음 박에 들어오세요.','느린 것이 가장 빠른 길입니다. 한 음씩 이름을 부르면서 갑니다.','하얀 동그라미가 다음 자리를 알려 줍니다. 눈으로 따라오시면 됩니다.']+['천천히 갑니다. 이 음을 왜 치는지, 색깔을 보면서 가세요.','느리게 칠수록 음의 끝이 들립니다. 끝까지 듣고 넘어가세요.','속도는 잊으세요. 소리 하나하나가 고른지만 듣습니다.']*hi,1)); bg('',0)
    core=ex if len(ex)<=5 else ex[-5:]
    L1=['첫 번째 연습입니다. 손가락 자리만 보고 갑니다.','다음 연습입니다. 어깨에 힘을 빼고 갑니다.','이어서 갑니다. 음 이름을 소리 내어 불러 보세요.','다음입니다. 다음 자리를 미리 보면서 갑니다.','하나 더 가겠습니다. 소리가 끊기지 않게 이어 봅니다.']
    for i,e in enumerate(core):
        b=max(46,round(tempo(e)[0]*(.86 if hi else .82))); k=many(e,b,46,2,6); c=caps(e); S(L1[i%5]); play(e,[(b,c[0] if j==0 else f'같은 것을 다시. {j+1}번째') for j in range(k)])
    # 2. 맞혀 보기
    seen={}
    for m in range(max(1,n-6),n+1):
        for e in (ex if m==n else collect(m,G)):
            for w in re.split(r'[\s|]+',e['s']):
                if w:
                    N=G['tok'](w)[0]
                    if N in G['POS'] and '#' not in N and 'b' not in N[1:] and (hi or G['POS'][N][1]<=5): seen[N]=1
    seen=sorted(seen); asked=set()
    def tick(s=3):
        for j in range(s): M.append(('drum',37,G['T']+j*.9,.2,44))
        gap(s*.9)
    def q_note():
        L=[x for x in seen if ('n',x) not in asked]
        if not L: return False
        N=rnd.choice(L); asked.add(('n',N)); st,fr=G['POS'][N]; nm=G['ko'](G['OPEN'][st]+fr); bg('',0)
        if fr==0: BIG(f'{st}번 줄의 이름은?',130); say(f'{st}번 줄을 그냥 치면, 무슨 음일까요?'); tick(); B(N,title=f'{st}번 줄은 {nm}'); say(f'{nm}입니다.'); tap(f'{N}/2 {N}/2',.7); return True
        BIG(f'{st}번 줄의 {nm}\n어디일까요?',130); say(f'{st}번 줄에서, {nm}{"은" if nm in("솔","높은 솔","낮은 솔") else "는"} 어디일까요?'); tick(); B(N,title=f'{st}번 줄의 {nm}'); say(f'{fr}플랫, {FN[G["FING"][fr]]}입니다.'); tap(f'{N}/2 {N}/2',.7); return True
    RT={'C':'C','F':'F','G':'G,','Am':'A,','Em':'E','Dm':'D'}; cho=['C'] if n==11 else ['C','F','G'] if n==12 else ['C','F','G','Am'] if n==13 else list(RT)
    def q_root():
        L=[c for c in cho if ('r',c) not in asked]
        if not L: return False
        c=rnd.choice(L); asked.add(('r',c)); nm=G['ko'](G['CHN'][c][0]); bg('',0); BIG(f'{c} 코드\n집주인은 누구일까요?',130); G['chord'](c,1.6); say(f'{c} 코드의 집주인은 누구일까요?'); tick(); B(RT[c],ch=c,title=f'{c}의 집주인은 {nm}'); say(f'{nm}입니다.'); tap(f'{RT[c]}/2 {RT[c]}/2',.7,comp=c); return True
    def q_fam():
        L=[c for c in cho if ('f',c) not in asked]
        if not L: return False
        c=rnd.choice(L); asked.add(('f',c)); bg('',0); BIG(f'{c} 코드\n식구 셋은 누구일까요?',130); G['chord'](c,1.6); say(f'{c} 코드의 식구 셋은 누구일까요?'); tick(4); TL(c,show=c,title=f'{c}의 식구'); say(', '.join(G['ko'](m) for m in G['CHN'][c])+'입니다.'); G['chord'](c,1.8); return True
    STEP={'C':"B, C",'D':'C D','E':'D E','F':'E F','G':'F G','A,':'G, A,'}
    def q_step():
        L=[x for x in STEP if ('s',x) not in asked]
        if not L: return False
        N=rnd.choice(L); asked.add(('s',N)); a,b=[G['ko'](G['OPEN'][G['POS'][x][0]]+G['POS'][x][1]) for x in STEP[N].split()]; bg('',0); BIG(f'{b} 바로 앞 계단은?',130); say(f'{b}{"로" if b!="솔" else "로"} 올라갈 때, 바로 앞 계단은 누구일까요?'); tick(); B(STEP[N],title=f'{a}에서 {b}{"로"}'); say(f'{a}입니다.'); tap(f'{STEP[N].split()[0]}/1 {STEP[N].split()[1]}/3',.7); return True
    SEV={'CM7':'시','FM7':'미','G7':'파','Am7':'솔','Em7':'레','Dm7':'도'}
    def q_sev():
        L=[c for c in SEV if ('v',c) not in asked]
        if not L: return False
        c=rnd.choice(L); asked.add(('v',c)); bg('',0); BIG(f'{c}\n네 번째 식구는?',130); G['chord'](c,1.6); say(f'{c}의 네 번째 식구는 누구일까요?'); tick(); TL(c,show=c,title=f'{c}의 네 식구'); say(f'{SEV[c]}입니다.'); G['chord'](c,1.8); return True
    TWO={'C':'C C^','D':'D D^','E':'E E^','F':'F F^','G':'G G^',"A":'A A^','B':'B B^',"C'":"C' C^'"}
    def q_two():
        L=[x for x in TWO if ('t',x) not in asked]
        if not L: return False
        N=rnd.choice(L); asked.add(('t',N)); st,fr=G['POS'][N]; nm=G['ko'](G['OPEN'][st]+fr); s2,f2=G['POS'][TWO[N].split()[1]]; bg('',0); B(N,title=f'첫 집의 {nm}'); say(f'첫 집의 {nm}입니다. 두 번째 집에서는 어디일까요?'); tick(4); B(TWO[N],title=f'{nm}의 두 자리'); say(f'{s2}번 줄 {f2}플랫입니다.'); tap(f'{TWO[N].split()[0]}/2 {TWO[N].split()[1]}/2',.7); return True
    def quiz(k,line):
        bg('p5',.55); BIG('맞혀 보기'); S(line); kinds=[q_note] if n<11 else [q_root,q_note] if n<20 else [q_root,q_fam,q_note] if n<30 else [q_step,q_fam,q_root,q_note] if n<41 else [q_two,q_fam,q_note,q_step] if n<49 else [q_sev,q_two,q_step,q_fam] if n<61 else [q_sev,q_note,q_two,q_sev,q_step]; d=i=0      # 고개가 오를 때마다 물어보는 것도 어려워진다
        while d<k and i<30: d+=bool(kinds[i%len(kinds)]()); i+=1
    quiz(5,pick(['잠깐 손을 쉬고, 맞혀 보는 시간입니다. 딱딱 소리가 나는 동안 자리를 짚어 보세요.','이번에는 제가 여쭤보겠습니다. 틀려도 괜찮습니다. 찾는 동안 외워집니다.']+['손을 쉬면서 머리로 쳐 보는 시간입니다. 소리가 나기 전에 먼저 짚어 보세요.','지도를 접고 맞혀 보겠습니다. 눈을 감고 자리를 떠올려 보세요.','몇 가지 여쭤보겠습니다. 답이 늦게 떠올라도, 떠올리는 그 순간에 외워집니다.']*hi,0))
    # 3. 지난 시간 복습
    old=[]
    for d in (1,3,8,20) if hi else (1,2,4,8):
        if n-d>=1 and len(old)<3:
            L=[e for e in collect(n-d,G) if dur(e,tempo(e)[0])<=44]
            if L: old.append(L[-1])
    if old:
        bg('p5',.5); BIG('지난 시간 복습'); S('지난 시간에 친 것을 다시 꺼내 봅니다.|'+pick(['잊어버릴 때쯤 다시 치면, 오래 남습니다.','오늘 처음 치는 것처럼 천천히 갑니다.']+['예전에는 어려웠던 것이, 지금은 어떤지 느껴 보세요.','한참 전에 친 것도 나옵니다. 손이 기억하고 있을 겁니다.']*hi,0)); bg('',0)
        for e in old: b=tempo(e)[0]; k=many(e,b,34,2,4); play(e,[(b,caps(e)[0] if j==0 else '한 번 더') for j in range(k)],title='복습. '+e['title'])
    # 4. 쉬기
    TIP=['엄지로 넥을 꽉 쥐고 계신가요? 엄지는 받쳐만 주면 됩니다.','왼손은 플랫 쇠줄 바로 옆을 누릅니다. 그러면 힘이 반으로 줄어듭니다.','오른손은 세게 치지 않습니다. 소리 크기는 앰프가 합니다.','숨을 참고 계셨다면, 지금 길게 내쉬세요.','손목이 꺾였다면, 넥을 조금 들어 올려 보세요.','치지 않는 줄은, 남는 손가락이 살짝 덮어 줍니다.','손이 아프면 쉬는 것도 연습입니다. 오늘 못 하면 내일 됩니다.']+['높은 자리에서는 손목을 조금 앞으로 내밀어 보세요. 새끼손가락이 편해집니다.','앉아서 치신다면, 허리를 한 번 펴 주세요. 어깨가 내려갑니다.','발로 박자를 밟아 보세요. 손이 흔들려도 발이 지켜 줍니다.','휴대폰으로 녹음해서 들어 보세요. 칠 때는 안 들리던 것이 들립니다.','오른손이 치는 자리를 조금 옮겨 보세요. 넥 쪽은 둥글고, 브리지 쪽은 단단합니다.','빠른 부분일수록 손가락을 줄 가까이에 두세요. 멀리 뛰면 늦습니다.']*hi
    bg(pick(['p5','p1','p4'],0),.45); BIG('손 털기\n잠깐 쉬어 갑니다',140); S('잠깐 쉬겠습니다. 어깨를 내리고, 손을 가볍게 터세요.|'+pick(TIP,0)+'|'+pick(TIP,3)); [G['chord'](c,2.6) for c in ('C','F','C')]; gap(.6)
    # 5. 빠르기 셋: 천천히, 보통, 작은 소리, 베이스 없이
    main=core[-3:]; bg('p5',.5); BIG('함께 연습\n이제 혼자'); S('이번에는 제 소리가 점점 작아집니다.|마지막에는 베이스 소리가 없습니다. 그 자리를 직접 채워 주세요.'); bg('',0)
    L2=['천천히 시작합니다.','다음 연습입니다. 이번에도 제 소리가 사라집니다.','하나 더 가겠습니다. 드럼 소리에 발을 맞춰 보세요.']
    for i,e in enumerate(main):
        t=tempo(e); a,z=t[0],t[-1]; m=round((a+z)/2); k=2 if dur(e,m)<18 else 1; S(L2[i]); play(e,[(a,'같이')]*k+[(m,'조금 더 가볍게')]*k+[(m,'제 소리는 작게',.35)]*k+[(m,'베이스는 직접 치세요',0)]*k)
    # 5-2. 악보를 지우고 코드만 보기 (61편부터)
    if n>=61:
        e=min(main,key=lambda e:abs(dur(e,tempo(e)[0])-24)); t=tempo(e)[0]; k=many(e,t,50,2,4); bg('p5',.5); BIG('악보를 지웁니다\n코드만 보고'); S(pick(['이번에는 무엇을 칠지 알려 드리지 않습니다. 코드 이름과 식구의 자리만 보입니다.','악보가 사라집니다. 지금 코드의 식구만 불이 켜집니다.','여기는 정답이 없는 시간입니다. 주황에서 시작해서, 마음 가는 대로 걸어 보세요.'],0)+'|'+pick(['막히면 집주인만 치세요. 그것도 훌륭한 반주입니다.','방금 친 것과 달라도 됩니다. 첫 박의 집주인만 지키면 됩니다.','음을 적게 쳐도 됩니다. 비어 있는 자리도 연주입니다.'],1)); bg('',0)
        G['P'](e['s'],e['ch'],e['sty'],[(t,'코드만 보고' if j==0 else '아까와 다르게 쳐 보기',0) for j in range(k)],title=e['title'],blank=True,**{a:b for a,b in e['k'].items() if a not in('rh',)})
    # 6. 맞혀 보기 둘째
    asked.clear() if n<11 and len(seen)-len(asked)<4 else None
    quiz(4,'한 번 더 맞혀 보겠습니다. 아까보다 빨리 떠오르면, 외워지고 있는 겁니다.')
    # 7. 쉬지 않고 이어 치기: 20분을 채울 때까지
    bg('p5',.5); BIG('쉬지 않고\n이어 치기'); S('마지막입니다. 오늘 친 것을 이어서 치겠습니다.|틀려도 멈추지 않습니다. 끝까지 가는 것이 오늘의 목표입니다.'); bg('',0)
    can=lambda e:n>=11 and me(e)==4 and e['sty'] in('pop','folk','ballad','rock','click') and ' X' not in e['s'] and not re.search(r'[a-z]s\b',e['s']); STL=['folk','ballad','pop','bossa','rock']; NAME={'folk':'통기타와 함께','ballad':'잔잔하게','pop':'밴드와 함께','bossa':'살랑살랑','rock':'힘차게'}
    L3=['반주 옷만 바꿔 입고, 같은 것을 다시 칩니다.','손이 기억하는지 보겠습니다. 이번에는 화면을 덜 보고 갑니다.','이름을 부르면서 갑니다. 목소리가 손을 이끕니다.','거의 다 왔습니다. 힘을 빼고 갑니다.','한 번 더 갑니다. 첫 박만은 꼭 지켜 주세요.']+['이번에는 다음 코드를 한 마디 먼저 보면서 갑니다.','소리의 길이를 들어 보세요. 음과 음 사이가 매끄러운가요?','드럼의 큰북과 같이 떨어지는지 들어 보세요.']*hi; order=list(reversed(core)); i=0
    while G['T']<TARGET or i<2:
        e=order[i%len(order)]; t=tempo(e); b=t[0] if i%2==0 else round((t[0]+t[-1])/2); st=STL[(n+i)%5] if can(e) else None; left=TARGET-G['T']; k=many(e,b,min(64,max(left,30)),1,6)
        if i: S(L3[(n+i)%len(L3)])
        play(e,[(b,(NAME[st] if st else '이어서 갑니다') if j==0 else '제 소리는 작게' if j==k-1 and k>2 else '계속 갑니다',.35 if j==k-1 and k>2 else 1) for j in range(k)],sty=st); i+=1
