"""타브 연습 영상. ep/pNN.py 에 악보와 말만 적으면 20분이 넘는 연습 영상을 짠다. python3 prac.py NN check|audio|shot t..|part i n|info|pdf"""
import sys,os,math,json,subprocess
import numpy as np, eng
from eng import bar,SR,W,H,FPS,ROOT,CH,MET,ko,OPEN
import cairocffi as cairo,cv2
cv2.setNumThreads(1); eng.draw_setup(); rr,text,rgbW,INK,LIME,HOT=eng.rr,eng.text,eng.WHITE,eng.INK,eng.LIME,eng.HOT
ORD=['첫','둘','셋','넷','다섯','여섯']; near=lambda a,b:abs(a-b)<.02
def load(n):
    g=dict(vars(eng)); exec(compile(open(ROOT+f'ep/p{n}.py',encoding='utf8').read(),n,'exec'),g); P=g['P']; P['n']=int(n); P['me']=MET.get(P['style'],4); P.setdefault('tone','lead'); P.setdefault('fx',None); S=[]
    for c,b,name,ex,tip,*hd in P['ph']:
        s=dict(ch=c.split(),bars=[],demo={},name=name,ex=ex,tip=tip,hard=hd[0] if hd else None); S.append(s)
        for j,x in enumerate(b.split(';')):
            if x[0]=='?': s['demo'][j]=events(bar(x[1:])); s['bars'].append([dict(t=0,d=P['me'],n=[],free=1)])
            else: s['bars'].append(events(bar(x)))
    P['S']=S; k=1; P['nr']=len(S)
    for s in S: s['no']=k; k+=len(s['bars'])
    for i,s in enumerate(S[:P['nr']]):
        if s['hard']: j=s['hard'][0]-1; s['hx']=len(S); S.append(dict(ch=[s['ch'][j]],bars=[events(bar(P['ph'][i][1].split(';')[j]))],demo={},name=s['name'],ex='',tip=s['tip'],hard=None,no=s['no']+j))
    return P
def events(b):
    o=[];t=0;cur=[]
    for x in b:
        if 'm' in x:
            cur.append(x)
            if x.get('adv',1)==0: continue
        o.append(dict(t=t,d=x['b'],n=cur)); t+=x['b']; cur=[]
    return o
# ---------- 악보 그리기 (영상과 PDF 가 같이 쓴다) ----------
def layout(s,x0,w,first=True):
    """길이에 따라 벌리되, 이웃한 숫자가 붙지 않을 만큼은 꼭 띄운다. 그래도 모자라면 숫자를 줄인다(fs)"""
    lx=x0+64; pad=30; av=x0+w-lx-16-2*pad*len(s['bars']); W0=[]; M0=[]; tw=lambda e:430.0 if e.get('free') else 110.0 if not e['n'] and 1.4<e['d']<4 else 23.0*max([len(str(z['f'])) for z in e['n']],default=1)
    for b in s['bars']:
        for i,e in enumerate(b): W0.append(max(.55,e['d']**.62)); M0.append(tw(e)/2+(tw(b[i+1])/2+9 if i+1<len(b) else 6)+(12 if i+1<len(b) and any(z['sl'] for z in b[i+1]['n']) else 0))
    f=min(1,av/sum(M0)); s['fs']=f; M0=[m*f for m in M0]; fix=set()
    while 1:
        r=av-sum(M0[i] for i in fix); tot=sum(W0[i] for i in range(len(W0)) if i not in fix); k=r/tot if tot else 0; n={i for i in range(len(W0)) if i not in fix and W0[i]*k<M0[i]-1e-6}
        if not n: break
        fix|=n
    Q=[M0[i] if i in fix else W0[i]*k for i in range(len(W0))]; s['bx']=[]; x=lx; s['map']=[]; q=0
    for i,b in enumerate(s['bars']):
        s['bx'].append(x); x+=pad
        for e in b: e['x']=x+14; s['map'].append((i*s['me']+e['t'],e['x'])); x+=Q[q]; q+=1
        x+=pad
    s['bx'].append(x); s['map'].append((len(s['bars'])*s['me'],x-4)); return s
def rest(c,x,y,d,col,sp):
    c.set_source_rgba(*col,.85); c.new_path()
    if d>=2: c.rectangle(x-11,y-(9 if d<4 else 0)-(0 if d<4 else 0),24,9); c.fill()
    elif d>=.6: c.set_line_width(4); c.move_to(x-5,y-22); c.line_to(x+6,y-8); c.line_to(x-4,y+2); c.line_to(x+7,y+14); c.curve_to(x-8,y+8,x-8,y+20,x+3,y+26); c.stroke()
    else:
        for j in range(1 if d>.3 else 2): c.arc(x-5+j*-3,y-9+j*12,4.2,0,7); c.fill(); c.set_line_width(3); c.move_to(x-4-j*3,y-7+j*12); c.line_to(x+8-j*3,y-11+j*12); c.stroke()
        c.set_line_width(3); c.move_to(x+8,y-12); c.line_to(x,y+22); c.stroke()
def arrow(c,x,y,up,z=7): c.new_path(); c.move_to(x-z,y+(z if up else -z)*1.3); c.line_to(x+z,y+(z if up else -z)*1.3); c.line_to(x,y); c.close_path(); c.fill()
def wave(c,x,x1,y,a): 
    c.set_line_width(3.2); c.new_path(); c.move_to(x,y); q=x
    while q<x1-9: c.curve_to(q+3,y-a,q+6,y-a,q+9,y); c.curve_to(q+12,y+a,q+15,y+a,q+18,y) if q+18<=x1 else None; q+=18
    c.stroke()
def system(c,s,x0,w,top,sp,fg=rgbW,ac=LIME,bg=INK,prev=None,labels=True):
    """top = 1번 줄의 y, sp = 줄 간격. 숫자 위에는 주법, 아래에는 길이"""
    k=sp/40; bot=top+5*sp; Y=lambda q:top+(q-1)*sp; me=s['me']; c.set_source_rgba(*fg,.55); c.set_line_width(2)
    for q in range(1,7): c.new_path(); c.move_to(x0,Y(q)); c.line_to(x0+w,Y(q)); c.stroke()
    for i,l in enumerate('TAB'): text(c,l,x0+30,top+sp*(1.35+i*1.4),40*k,fg,'c','Black',.75)
    for i,x in enumerate([x0]+s['bx'][1:-1]+[x0+w]): c.set_source_rgba(*fg,.75); c.rectangle(x-1.5,top,3,5*sp); c.fill()
    hi=top-33*k
    for i,b in enumerate(s['bars']):
        if labels: text(c,s['ch'][i],s['bx'][i]+(30 if i else 26),top-106*k,38*k,ac,'l','Black'); text(c,str(s['no']+i),(s['bx'][i] if i else x0)+4,top-(26 if i else 14)*k,17*k,fg,'l','Bold',.6)
        for j,e in enumerate(b):
            x=e['x']; nx=b[j+1]['x'] if j+1<len(b) else s['bx'][i+1]-6
            if e.get('free'):
                a,z=s['bx'][i]+(14 if i else 16),s['bx'][i+1]-14; c.set_source_rgba(*(HOT if fg==rgbW else (.75,.35,.05)),.16 if fg==rgbW else .1); rr(c,a,top-8*k,z-a,5*sp+16*k,16*k); c.fill(); c.set_source_rgba(*(HOT if fg==rgbW else (.75,.35,.05)),.95); c.set_line_width(3); c.set_dash([12,9]); rr(c,a,top-8*k,z-a,5*sp+16*k,16*k); c.stroke(); c.set_dash([]); text(c,'내가 짓는 마디',(a+z)/2,(top+bot)/2+13*k,36*k,HOT if fg==rgbW else (.65,.3,0),'c','Black'); continue
            if not e['n']:
                m=(top+bot)/2
                if e['d']>=me-.02: rest(c,(s['bx'][i]+s['bx'][i+1])/2,m,4,fg,sp)
                elif near(e['d'],3): rest(c,x,m,2,fg,sp); rest(c,x+(nx-x)*.6,m,1,fg,sp)
                elif near(e['d'],1.5): rest(c,x,m,1,fg,sp); rest(c,x+(nx-x)*.6,m,.5,fg,sp)
                else: rest(c,x,m,e['d'] if not near(e['d'],.667) else 1,fg,sp)
                continue
            for z in e['n']:
                y=Y(z['s']); t=str(z['f']); F=40*k*s['fs']; eng.font(c,F); tw=c.text_extents(t)[4]; c.set_source_rgba(*bg,1); c.rectangle(x-tw/2-3,y-17*k,tw+6,34*k); c.fill(); text(c,t,x,y+14.5*k*s['fs'],F,fg,'c','Black'); z['xy']=(x,y); r=x+tw/2+3; tipx=min(nx-10,r+34*k); c.set_line_width(3.2); c.set_source_rgba(*HOT if fg==rgbW else (.75,.2,.05),1); ty=hi-14*k; rel=lambda a:None
                if z['bend'] or z['rel'] or z['rep']:
                    c.new_path(); c.move_to(r,y-4); c.curve_to(tipx,y-4,tipx,y-8,tipx,ty+8); c.stroke(); arrow(c,tipx,ty,1); q=tipx
                    for u in range(1 if z['rel'] else 2 if z['rep'] else 0): 
                        d=min(nx-8,q+30*k); c.new_path(); c.move_to(q,ty+2); c.curve_to(d,ty+2,d,ty+8,d,y-14); c.stroke(); arrow(c,d,y-6,0); 
                        if z['rep'] and u==0: q=min(nx-8,d+22*k); c.new_path(); c.move_to(d,y-8); c.curve_to(q,y-8,q,y-10,q,ty+8); c.stroke(); arrow(c,q,ty,1)
                        else: break
                    text(c,'반음' if z['bend']==1 else '온음',tipx,ty-8*k,20*k,fg,'c','Black')
                elif z['pre']:
                    c.new_path(); c.move_to(x,y-20*k); c.line_to(x,ty+8); c.stroke(); arrow(c,x,ty,1); d=min(nx-8,x+46*k); c.new_path(); c.move_to(x,ty+2); c.curve_to(d,ty+2,d,ty+8,d,y-14); c.stroke(); arrow(c,d,y-6,0); text(c,'미리 온음' if z['pre']==2 else '미리 반음',x,ty-8*k,20*k,fg,'c','Black')
                if z['sl']:
                    pv=next((v for v in (b[j-1]['n'] if j else []) if v['s']==z['s']),None); a=pv['xy'][0]+18*k if pv and 'xy' in pv else x-tw/2-30*k; c.new_path(); c.move_to(a,y+9*k); c.line_to(x-tw/2-4,y-9*k); c.stroke()
                if z.get('tap'): text(c,'T',x,hi+4*k,24*k,HOT if fg==rgbW else (.75,.2,.05),'c','Black')
                if z.get('pm'):
                    c.set_source_rgba(*ac,1); c.rectangle(x-13*k,hi-2*k,26*k,4*k); c.fill(); p=b[j-1]['n'] if j else []
                    if not (p and p[-1].get('pm')): text(c,'막기',x,hi-12*k,19*k,ac,'c','Black')
                if z['ham'] and not z.get('tap'):
                    pv=next((v for v in (b[j-1]['n'] if j else (s['bars'][i-1][-1]['n'] if i else [])) if v['s']==z['s']),None)
                    if pv and 'xy' in pv: a=pv['xy'][0]; c.new_path(); c.move_to(a,y-20*k); c.curve_to(a+(x-a)*.25,y-36*k,a+(x-a)*.75,y-36*k,x,y-20*k); c.stroke(); text(c,'H' if z['f']>pv['f'] else 'P',(a+x)/2,y-36*k,19*k,fg,'c','Black')
            z=e['n'][-1]
            if z['vib']: c.set_source_rgba(*ac,1); a=(tipx+12 if z['bend'] else x-4); wave(c,a,max(a+38*k,nx-14),hi-14*k if z['bend'] else hi,{'V':9,'q':4}.get(z['vib'],6)*k)
        beams(c,b,bot+16*k,k,fg)
def beams(c,b,y,k,fg):
    h=44*k; bm=lambda d:0 if d>.76 else 1 if d>.3 else 2; tri=lambda d:near(d,.333) or near(d,.667) or six(d); six=lambda d:abs(d-.1667)<.01; G={}
    c.set_source_rgba(*fg,.9)
    for e in b:
        if not e['n']:
            if tri(e['d']): G.setdefault(int(e['t']+.02),[]).append(e)
            continue
        d=e['d']; x=e['x']
        if d<3.9: c.set_line_width(3); c.new_path(); c.move_to(x,y+(h*.45 if d>=1.9 else 0)); c.line_to(x,y+h); c.stroke()
        if near(d,1.5) or near(d,3) or near(d,.75): c.new_path(); c.arc(x+9*k,y+h-4,3.4*k,0,7); c.fill()
        if d<.95: G.setdefault(int(e['t']+.02),[]).append(e)
    for g in G.values():
        q=[e for e in g if e['n'] and not near(e['d'],.667)]
        for i,e in enumerate(q):
            for l in range(bm(e['d'])):
                yy=y+h-l*10*k; nb=q[i+1] if i+1<len(q) and bm(q[i+1]['d'])>l and near(e['t']+e['d'],q[i+1]['t']) else None; pb=i and bm(q[i-1]['d'])>l and near(q[i-1]['t']+q[i-1]['d'],e['t'])
                if nb: c.rectangle(e['x']-1.5,yy-6*k,nb['x']-e['x']+3,6*k); c.fill()
                elif not pb: c.rectangle(e['x']-1.5 if not i or len(q)==1 else e['x']-13*k,yy-6*k,14*k,6*k); c.fill()
        if any(tri(e['d']) for e in g): text(c,'6' if six(g[0]['d']) else '3',(g[0]['x']+g[-1]['x'])/2,y+h+22*k,20*k,fg,'c','Black',.9)
def xat(s,b):
    m=s['map']; i=0
    while i+1<len(m) and m[i+1][0]<=b+1e-6: i+=1
    if i+1>=len(m): return m[-1][1]
    (a,x),(z,y)=m[i],m[i+1]; return x+(y-x)*(b-a)/(z-a)
# ---------- 시간표 ----------
V3=lambda n,*a:a[n%len(a)]
def plan(P,quick=False):
    n=P['n']; S=P['S']; I=[]; bpm=P['bpm']; slow=max(.6*bpm,40)/bpm; mid=(1+slow)/2
    T=lambda pg,txt:[I.append(dict(k='talk',pg=pg,txt=x.strip())) for x in txt.split('|')]
    def pl(sy,r,lead,lab,reps,w): I.append(dict(k='play',sy=sy,r=r,lead=lead,lab=lab,reps=reps,w=w))
    S=S[:P['nr']]; al=list(range(len(S))); [I.append(dict(k='open',txt=x.strip(),ttl=i==0)) for i,x in enumerate(P['hello'].split('|'))]
    T(al,V3(n,'먼저 처음부터 끝까지 들어 보겠습니다. 타브를 눈으로만 따라오세요.','전체를 한 번 듣고 시작하겠습니다. 손은 쉬고, 눈으로 따라오세요.','어떤 곡인지 먼저 들어 보세요. 움직이는 선을 눈으로 따라가시면 됩니다.')); pl(al,1,1,'듣기',1,0)
    for i,s in enumerate(S):
        T([i],f'{ORD[i]}째 줄입니다.'); T([i],s['ex']); T([i],V3(n+i,'제 빠르기로 한 번 들려드리겠습니다.','먼저 한 번 들어 보세요.','이 줄만 들어 보겠습니다.')); pl([i],1,1,'듣기',1,0)
        if s['hard']: T([s['hx']],s['hard'][1]); pl([s['hx']],slow,1,'이 마디만 천천히',4,1.5); T([s['hx']],V3(n+i,'같은 마디를 조금 빠르게 되풀이합니다.','빠르기를 조금 올려서, 이 마디만 돌리겠습니다.','한 걸음 빠르게, 같은 마디입니다.')); pl([s['hx']],mid,1,'이 마디만 조금 빠르게',4,1.5)
        T([i],V3(n+i,'이제 천천히, 같이 치겠습니다. 네 박을 세고 들어갑니다.' if P['me']==4 else '이제 천천히, 같이 치겠습니다. 세 박을 세고 들어갑니다.','아주 천천히 시작하겠습니다. 저와 같이 치시면 됩니다.','느린 빠르기로 같이 가겠습니다. 숫자를 미리 보면서 치세요.')); pl([i],slow,1,'천천히 같이',2,3)
        T([i],V3(n+i,'같은 빠르기로, 혼자 쳐 보세요. 반주만 나옵니다.','이번에는 제가 빠지겠습니다. 천천히 혼자 쳐 보세요.','제 소리 없이 한 번 해 보겠습니다. 빠르기는 그대로입니다.')); pl([i],slow,0,'천천히 혼자',1,1)
        T([i],V3(n+i,'조금 빠르게 가겠습니다.','빠르기를 조금 올리겠습니다.','이제 한 걸음 빨라집니다.')); pl([i],mid,1,'조금 빠르게',2,2)
        T([i],V3(n+i,'이제 제 빠르기입니다. 같이 치겠습니다.','원래 빠르기로 같이 가겠습니다.','제 빠르기로 올리겠습니다. 틀려도 멈추지 마세요.')); pl([i],1,1,'제 빠르기로 같이',2,1)
        T([i],V3(n+i,'이제 반주만 나옵니다. 여러분 차례입니다.','제가 빠집니다. 혼자 쳐 보세요.','반주만 틀어 드리겠습니다. 마음껏 치세요.')); pl([i],1,0,'내 차례',2,3)
        if i%2 and i+1<=len(S) and len(S)>2:
            T([i-1,i],f'{ORD[i-1]}째 줄과 {ORD[i]}째 줄을 이어서 치겠습니다. 조금 천천히 갑니다.'); pl([i-1,i],mid,1,'두 줄 이어서',1,1); T([i-1,i],V3(n+i,'같은 두 줄을, 제 빠르기로 혼자 쳐 보세요.','이번에는 제 빠르기로, 반주만 나옵니다.','두 줄을 혼자 이어 보세요. 제 빠르기입니다.')); pl([i-1,i],1,0,'두 줄 혼자',1,1)
            if i+1<len(S): T([i],V3(n,'손을 한 번 털어 주세요. 손목이 아프면, 영상을 멈추고 쉬셔도 됩니다.','어깨에 힘이 들어갔는지 살펴보세요. 숨을 한 번 크게 쉬고 가겠습니다.','잠깐 손을 풀어 주세요. 급할 것 없습니다.'))
    T(al,V3(n,'이제 전체를 이어서 치겠습니다. 먼저 조금 천천히, 같이 갑니다.','처음부터 끝까지 가 보겠습니다. 조금 느리게, 저와 같이 치세요.','모두 이어 붙이겠습니다. 처음은 조금 천천히 가겠습니다.')); pl(al,mid,1,'전체 천천히',1,1)
    T(al,V3(n,'이번에는 제 빠르기로 같이 치겠습니다.','원래 빠르기로, 처음부터 끝까지 같이 갑니다.','제 빠르기로 한 번 더 같이 가겠습니다.')); pl(al,1,1,'전체 같이',1,0)
    T(al,V3(n,'이제 무대입니다. 반주만 나옵니다. 틀려도 멈추지 말고 끝까지 가세요.','마지막은 혼자입니다. 틀려도 괜찮습니다. 끝까지만 가 보세요.','이제 혼자서 끝까지 갑니다. 듣는 사람이 있다고 생각하세요.')); pl(al,1,0,'전체 혼자',2,2)
    [I.append(dict(k='close',txt=x.strip())) for x in P['bye'].split('|')]
    for q in I:
        if q['k']!='play':
            if quick: q['d']=4.5
            else: x,sr=eng.voice(eng.spoken(q['txt'])); on=np.flatnonzero(np.abs(x)>.012); q['a']=x[max(0,on[0]-900):on[-1]+2500]; q['d']=len(q['a'])/SR
    def dur(q):
        if q['k']!='play': return q['d']+.45+(.5 if q['k']=='open' else 0)
        bars=sum(len(P['S'][i]['bars']) for i in q['sy'])+1; return q['reps']*bars*P['me']*60/(bpm*q['r'])+1.1
    goal=1235
    while sum(map(dur,I))+2.5<goal:
        c=[q for q in I if q['k']=='play' and q['w'] and dur(q)*(1+1/q['reps'])<150]; q=max(c,key=lambda q:q['w']/q['reps']/(1+.15*q['reps'])); 
        for z in I:
            if z['k']=='play' and z['lab']==q['lab'] and len(z['sy'])==len(q['sy']): z['reps']+=1
    t=.8
    for q in I: q['t0']=t; q['d2']=dur(q); t+=q['d2']
    P['I']=I; P['END']=t+1.7; return P
# ---------- 소리 ----------
FONT=eng.FONT; syn={}; cache={}; REFM={'lead':(69,92),'over':(69,92),'comp':(52,60),'bass':(33,78),'drum':(36,66)}
def note(k,m,v,d):
    import tinysoundfont as tsf
    if k not in syn:
        s=tsf.Synth(samplerate=SR,gain=-6); i=s.sfload(ROOT+FONT[k][0]); b,p=next((b,p) for b in range(129) for p in range(128) if s.sfpreset_name(i,b,p)); s.program_select(9 if k=='drum' else 0,i,b,p+(1 if k=='bass' else 0),k=='drum'); syn[k]=s
    d=math.ceil(d*5)/5; q=(k,m,v,d); s=syn[k]; ch=9 if k=='drum' else 0
    if q not in cache:
        s.noteon(ch,m,v); a=np.frombuffer(bytes(s.generate(int((1.2 if k=='drum' else d)*SR))),np.float32).reshape(-1,2).copy(); s.noteoff(ch,m); r=np.frombuffer(bytes(s.generate(int(.35*SR))),np.float32).reshape(-1,2).copy(); r*=np.linspace(1,0,len(r))[:,None]; s.sounds_off(ch) if hasattr(s,'sounds_off') else None; s.generate(4096); cache[q]=np.vstack([a,r])
    return cache[q]
def block(P,q,ref,blk):
    """한 번 치는 소리(세는 마디 + 악보). 같은 빠르기의 되풀이는 만들어 둔 것을 다시 쓴다"""
    out=[]; bt=60/(P['bpm']*q['r']); me=P['me']; bars=[(P['S'][i],j) for i in q['sy'] for j in range(len(P['S'][i]['bars']))]; L=(len(bars)+1)*me*bt
    def mix(ev,key):
        if key in blk: return blk[key]
        z=np.zeros((int((L+2.4)*SR),2),np.float32)
        for k,m,t,d,v,n in ev:
            u=np.arange(int((d+.18)*SR))/SR
            if n and any(n[a] for a in ('bend','rel','pre','sl','vib','rep')): a=note(k,m,v,d*1.35+.5); pos=np.cumsum(2**(eng.curve(n,u,d)/12)); pos=pos[pos<len(a)-2]; i=pos.astype(int); f=(pos-i)[:,None].astype(np.float32); x=a[i]*(1-f)+a[i+1]*f
            else:
                x=note(k,m,v,d)
                if n: 
                    if n['ham']: x=x[int(.07*SR):].copy(); x[:600]*=np.linspace(0,1,600)[:,None]; x*=.85
                    x=x[:len(u)]
            if n: x=(x*np.clip((d+.16-u[:len(x)])/.14,0,1)[:,None]).astype(np.float32)
            i=int(t*SR); x=x[:len(z)-i]; z[i:i+len(x)]+=x*(FONT[k][1]/ref[k]*.8)
        if key[0]=='L' and P['fx']:
            from scipy.signal import fftconvolve
            if P['fx']=='echo': y=z.copy(); [y.__setitem__(slice(int(a*.417*SR),None),y[int(a*.417*SR):]+z[:len(z)-int(a*.417*SR)]*g) for a,g in ((1,.32),(2,.14))]; z=y
            else: e=np.random.default_rng(3).normal(size=(int(1.5*SR),2))*np.exp(-np.arange(int(1.5*SR))/SR*3.8)[:,None]; e/=np.sqrt((e**2).sum(0)); z=z+.3*fftconvolve(z,e,axes=0)[:len(z)].astype(np.float32)
        blk[key]=z; return z
    if ('B',tuple(q['sy']),q['r']) not in blk:
        eng.M.clear(); [eng.M.append(('drum',37,k*bt,.2,74,None)) for k in range(me)]; ch=[s['ch'][j] for s,j in bars]; eng.back(me*bt,bt,P['style'],ch); B=list(eng.M)
    else: B=[]
    out=[mix(B,('B',tuple(q['sy']),q['r']))]
    if q['lead']:
        ev=[]
        for b,(s,j) in enumerate(bars):
            for e in s['bars'][j]+(s['demo'].get(j,[]) if q['lab']=='듣기' else []):
                for z in e['n']: ev.append(('over' if z['alt'] else P['tone'],z['m'],(b+1)*me*bt+e['t']*bt,.02 if z.get('pm') else e['d']*bt*.97,min(127,int(90*z['loud'])),z))
        out.append(mix(ev,('L',tuple(q['sy']),q['r'],q['lab']=='듣기')))
    return out,L
def audio(P):
    import soundfile as sf
    N=int(P['END']*SR)+10; m=np.zeros((N,2),np.float32); blk={}; ref={k:float(np.abs(note(k,a,v,1.0)).max()) for k,(a,v) in REFM.items() if k in ('comp','bass','drum',P['tone']) or k=='over'}
    for q in P['I']:
        i=int(q['t0']*SR)
        if q['k']!='play': x=q['a']; m[i:i+len(x)]+=(x/np.abs(x).max()*.6)[:,None]; continue
        o,L=block(P,q,ref,blk)
        for r in range(q['reps']):
            a=i+int(r*L*SR)
            for z in o: z=z[:min(N-a,len(z) if r==q['reps']-1 else int((L+.25)*SR))]; m[a:a+len(z)]+=z
    p=float(np.abs(m).max()); m*=min(1,.89/p); sf.write(ROOT+f"ep/p{P['n']:02d}.wav",m,SR,subtype='PCM_16'); print(P['n'],'길이(분)',round(P['END']/60,2),'소리 최대',round(p,2))
# ---------- 화면 ----------
class Scene:
    def __init__(s,P):
        s.P=P; s.S=P['S']; s.pages={}; s.photo={}
        for x in s.S: x['me']=P['me']; layout(x,120,1680)
        f=[z['f'] for x in s.S for b in x['bars'] for e in b for z in e['n']]; s.lo,s.hi=max(0,min(f)-1),max(f)+1
        while s.hi-s.lo<8: s.lo,s.hi=max(0,s.lo-1),s.hi+1
        s.mk=[(a,b,ko(OPEN[a]+b),'d') for a,b in dict.fromkeys((z['s'],z['f']) for x in s.S for b in x['bars'] for e in b for z in e['n'])]
    def bgimg(s,i):
        nm=s.P['pics'][i%len(s.P['pics'])]
        if nm not in s.photo: a=cv2.imread(ROOT+f'src/{nm}.jpg'); h,w=a.shape[:2]; k=max(W/w,H/h); a=cv2.resize(a,None,fx=k+.001,fy=k+.001,interpolation=cv2.INTER_AREA if k<1 else cv2.INTER_CUBIC); y=int((a.shape[0]-H)*.45); x=(a.shape[1]-W)//2; a=cv2.GaussianBlur(a[y:y+H,x:x+W],(0,0),7); s.photo[nm]=cv2.convertScaleAbs(a,alpha=.32)
        return cv2.cvtColor(s.photo[nm],cv2.COLOR_BGR2BGRA)
    def ctx(s,im): z=cairo.ImageSurface.create_for_data(memoryview(im).cast('B'),cairo.FORMAT_RGB24,W,H); return cairo.Context(z),z
    def geo(s,sy,cur):
        """[(줄 번호, 1번 줄 y, 간격)]"""
        if len(sy)==1: return [(sy[0],282,40)]
        k=sy.index(cur); nx=sy[k+1] if k+1<len(sy) else (sy[k-1] if k else None); o=[(cur,(270,692)[k%2],36)]
        if nx is not None: o.append((nx,(270,692)[(k+1)%2],36))
        return o
    def page(s,sy,cur,bgk):
        key=(tuple(sy) if len(sy)==1 else ('m',cur,sy.index(cur)%2,sy.index(cur)+1<len(sy)),bgk)
        if key in s.pages: return s.pages[key]
        im=s.bgimg(bgk); c,z=s.ctx(im); P=s.P; text(c,f"타브 연습 {P['n']}",60,64,34,LIME,'l','Black'); text(c,P['title'],60,112,44,rgbW,'l','Black')
        for i,top,sp in s.geo(sy,cur):
            on=len(sy)>1 and i==cur; c.set_source_rgba(*INK,.82 if len(sy)==1 or on else .6); rr(c,60,top-150*sp/40,1800,5*sp+(150+92)*sp/40,26); c.fill()
            if on: c.set_source_rgba(*LIME,.9); c.set_line_width(4); rr(c,60,top-150*sp/40,1800,5*sp+(150+92)*sp/40,26); c.stroke()
            system(c,s.S[i],120,1680,top,sp,bg=tuple(v*.9 for v in INK))
        if len(sy)==1: eng.drawboard(c,(60,596,1800,344),s.lo,s.hi,s.mk,0,1)
        z.flush(); s.pages[key]=im; return im
    def frame_talk(s,q,bgk):
        pg=q['pg']; im=s.page(pg,pg[0],bgk).copy(); c,z=s.ctx(im); s.cap(c,q['txt']); z.flush(); return im
    def cap(s,c,t,y=1010,col=rgbW):
        eng.font(c,46,'Bold'); w=c.text_extents(t)[4]; z=46*min(1,1780/w); w=min(w,1780); c.set_source_rgba(0,0,0,.6); rr(c,W/2-w/2-28,y-50,w+56,70,14); c.fill(); text(c,t,W/2,y,z,col,'c','Bold')
    def frame_play(s,q,st,bgk):
        """st=(몇 번째, 박(-면 세는 중), 지금 줄, 울리는 음들)"""
        rep,beat,cur,act=st; P=s.P; im=s.page(q['sy'],cur,bgk).copy(); c,z=s.ctx(im); mine=not q['lead']; col=HOT if mine else LIME
        eng.font(c,46); w=c.text_extents(q['lab'])[4]; c.set_source_rgba(*col,1); rr(c,W/2-w/2-34,34,w+68,74,37); c.fill(); text(c,q['lab'],W/2,88,46,INK,'c','Black')
        text(c,f"빠르기 {round(P['bpm']*q['r'])}",1860,66,38,rgbW,'r','Black'); text(c,f"{rep+1} / {q['reps']} 번째" if q['reps']>1 else '한 번',1860,114,34,rgbW,'r','Bold',.85); me=P['me']
        for k in range(me): eng.dot(c,W/2+w/2+76+k*44,71,13,HOT if (beat%me)==k else (.4,.43,.34),1)
        top,sp=next((t,p) for i,t,p in s.geo(q['sy'],cur) if i==cur)
        for i,e in act:
            for n in e['n']:
                y=top+(n['s']-1)*sp; g=s.S[i]['fs']; eng.dot(c,e['x'],y,sp*.62*max(.8,g),HOT,1); text(c,str(n['f']),e['x'],y+14.5*sp/40*g,sp*g,INK,'c','Black')
                if len(q['sy'])==1: x0,y0,w0,h0=60,596,1800,344; lx=x0+78; fw=(x0+w0-22-lx)/(s.hi-s.lo+1); q2=(h0-82)/5; bx=lx+(n['f']-s.lo+.5)*fw; by=y0+34+(n['s']-1)*q2; eng.dot(c,bx,by,30,HOT,1); text(c,ko(n['m']),bx,by+11,30 if len(ko(n['m']))<2 else 22,INK,'c','Black')
        if beat<0: eng.dot(c,W/2,top+2.5*sp,88,INK,.9); text(c,str(beat+me+1),W/2,top+2.5*sp+48,132,HOT,'c','Black')
        if len(q['sy'])==1: s.cap(c,s.S[q['sy'][0]]['tip'],1012,LIME)
        z.flush(); return im
yuv=lambda im:cv2.cvtColor(im,cv2.COLOR_BGRA2YUV_I420)
def timeline(P):
    """[(시작,끝,종류,q,상태)]"""
    o=[]; me=P['me']; bg=0
    for qi,q in enumerate(P['I']):
        if q['k'] in('open','close'): o.append((q['t0'],q['t0']+q['d2'],q['k'],q,None)); continue
        if q['k']=='talk': bg=(q['pg'][0]+(2 if len(q['pg'])>1 else 0)) ; q['bg']=bg; o.append((q['t0'],q['t0']+q['d2'],'talk',q,None)); continue
        q['bg']=bg; bt=60/(P['bpm']*q['r']); bars=[(i,j) for i in q['sy'] for j in range(len(P['S'][i]['bars']))]; L=(len(bars)+1)*me*bt
        for r in range(q['reps']):
            t0=q['t0']+r*L; cuts={k-me for k in range((len(bars)+1)*me)}; ev=[]
            for b,(i,j) in enumerate(bars):
                for e in P['S'][i]['bars'][j]:
                    if e['n']: ev.append((b*me+e['t'],b*me+e['t']+e['d'],i,e)); cuts|={b*me+e['t'],b*me+e['t']+e['d']}
            cs=sorted({round(x,4) for x in cuts}); cs=[x for i,x in enumerate(cs) if not i or x-cs[i-1]>.01]
            for x,y in zip(cs,cs[1:]+[len(bars)*me]):
                if y<=x: continue
                b=min(len(bars)-1,max(0,int((x+.001)//me))); act=[(i,e) for a,z,i,e in ev if a<=x+.005<z-.005]; o.append((t0+(x+me)*bt,t0+(y+me)*bt,'play',q,(r,math.floor(x+.001),bars[b][0],act),x,bt,b,t0))
    e=q['t0']+q['d2']; 
    # 줄 끝의 여운: 마지막 화면을 그대로 둔다
    for i in range(len(o)-1): o[i]=(o[i][0],o[i+1][0])+o[i][2:]
    o[0]=(0,)+o[0][1:]; o[-1]=(o[-1][0],P['END']+1)+o[-1][2:]; return o
def opener(P,q,t,d,clip):
    im=cv2.cvtColor(clip.get(t,d),cv2.COLOR_BGR2BGRA); z=cairo.ImageSurface.create_for_data(memoryview(im).cast('B'),cairo.FORMAT_RGB24,W,H); c=cairo.Context(z)
    text(c,f"타브 연습 {P['n']}",W/2,360,66,LIME,'c','Black'); L=P['title']; eng.font(c,150); sz=150*min(1,1700/c.text_extents(L)[4]); text(c,L,W/2,540,sz,rgbW,'c','Black'); text(c,P['sub'],W/2,640,50,rgbW,'c','Bold',.9)
    eng.font(c,46,'Bold'); w=c.text_extents(q['txt'])[4]; k=min(1,1780/w); c.set_source_rgba(0,0,0,.6); rr(c,W/2-w*k/2-28,960,w*k+56,70,14); c.fill(); text(c,q['txt'],W/2,1010,46*k,rgbW,'c','Bold')
    if q['k']=='close': text(c,'영상 Mixkit · 사진 Pexels · 목소리 Supertonic 3 · 악기 Musyng Kite, FatBoy (CC BY-SA 3.0), GeneralUser GS',W/2,1062,20,rgbW,'c','Bold',.8)
    z.flush(); return im
def still(P,sc,t):
    for o in timeline(P):
        if o[0]<=t<o[1]:
            if o[2] in('open','close'): return opener(P,o[3],1,9,eng.Clip(P['vid'],.5,1))
            if o[2]=='talk': return sc.frame_talk(o[3],o[3]['bg'])
            im=sc.frame_play(o[3],o[4],o[3]['bg']); return cursor_bgr(im,sc,o,t)
def curx(sc,o,t):
    r,beat,cur,act=o[4]; q=o[3]; me=sc.P['me']; b=(t-o[8])/o[6]-me
    if b<0: return None
    k=0
    for i in q['sy']:
        n=len(sc.S[i]['bars'])*me
        if i==cur: return min(sc.S[i]['bx'][-1]-6,xat(sc.S[i],max(0,b-k)))
        k+=n
def yr(sc,o): top,sp=next((t,p) for i,t,p in sc.geo(o[3]['sy'],o[4][2]) if i==o[4][2]); return int(top-20)&~1,int(top+5*sp+20)&~1
def cursor_bgr(im,sc,o,t):
    x=curx(sc,o,t)
    if x: x=int(x)&~1; a,b=yr(sc,o); im[a:b,x-2:x+2,:3]=(75,224,185)
    return im
def part(P,i,n):
    sc=Scene(P); TL=timeline(P); N=int(P['END']*FPS); a,b=N*i//n,N*(i+1)//n; o=ROOT+f"ep/p{P['n']:02d}.{i}"
    ff=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','yuv420p','-s',f'{W}x{H}','-r','30','-i','-','-c:v','libx264','-crf',os.environ.get('CRF','26'),'-maxrate','1500k','-bufsize','3000k','-preset',os.environ.get('PRE','veryfast'),'-tune','stillimage','-pix_fmt','yuv420p','-g','600','-threads','1',o+'.tmp.mp4'],stdin=subprocess.PIPE,bufsize=0)
    k=0; f=a; clip=None
    while f<b:
        t=f/FPS
        while t>=TL[k][1]-1e-6 and k+1<len(TL): k+=1
        x=TL[k]; e=min(b,max(f+1,math.ceil(x[1]*FPS-1e-6)))
        if x[2] in('open','close'):
            t0=P['I'][0]['t0']-.8 if x[2]=='open' else next(q['t0'] for q in P['I'] if q['k']=='close')
            if clip is None or clip[0]!=x[2]: clip=(x[2],eng.Clip(P['vid'] if x[2]=='open' else P.get('vid2',P['vid']),.5,1))
            for g in range(f,e):
                im=opener(P,x[3],g/FPS-t0,30,clip[1]); fd=min(1,(g/FPS)/.8,(P['END']-g/FPS)/1.2); ff.stdin.write(yuv(im if fd>=1 else cv2.convertScaleAbs(im,alpha=max(0,fd))).tobytes())
        elif x[2]=='talk':
            y=yuv(sc.frame_talk(x[3],x[3]['bg'])).tobytes()
            for g in range(f,e): ff.stdin.write(y)
        else:
            y=np.ascontiguousarray(yuv(sc.frame_play(x[3],x[4],x[3]['bg']))); r0,r1=yr(sc,x); mv=memoryview(y).cast('B'); U=y[H:H+H//4].reshape(H//2,W//2); V=y[H+H//4:].reshape(H//2,W//2)
            for g in range(f,e):
                cx=curx(sc,x,g/FPS)
                if cx is None: ff.stdin.write(mv); continue
                cx=int(cx)&~1; s1=y[r0:r1,cx-2:cx+2].copy(); s2=U[r0//2:r1//2,cx//2-1:cx//2+1].copy(); s3=V[r0//2:r1//2,cx//2-1:cx//2+1].copy(); y[r0:r1,cx-2:cx+2]=190; U[r0//2:r1//2,cx//2-1:cx//2+1]=66; V[r0//2:r1//2,cx//2-1:cx//2+1]=122
                ff.stdin.write(mv); y[r0:r1,cx-2:cx+2]=s1; U[r0//2:r1//2,cx//2-1:cx//2+1]=s2; V[r0//2:r1//2,cx//2-1:cx//2+1]=s3
        f=e
    ff.stdin.close(); assert ff.wait()==0; os.rename(o+'.tmp.mp4',o+'.mp4')
def check(P):
    bad=[]; ok=(.1667,.25,.333,.5,.667,.75,1,1.5,2,3,4)
    for s in P['S']:
        s['me']=P['me']; layout(s,120,1680); s['bars']=[s['demo'].get(j,b) for j,b in enumerate(s['bars'])]
        for a,z in zip(s['map'],s['map'][1:]):
            if z[1]-a[1]<20: bad.append((s['name'],'좁음',round(z[1]-a[1])))
        if s['fs']<.72: bad.append((s['name'],'숫자 크기',round(s['fs'],2)))
        if len(s['ch'])!=len(s['bars']): bad.append(('코드 수',s['name']))
        for i,b in enumerate(s['bars']):
            t=sum(e['d'] for e in b); c=s['ch'][min(i,len(s['ch'])-1)]; w=f"{s['name']} {i+1}마디"
            if abs(t-P['me'])>.02: bad.append((w,'박',round(t,2)))
            for e in b:
                if not any(near(e['d'],o) for o in ok) and e['n']: bad.append((w,'길이',e['d']))
                q={k%12 for k in CH[c]}
                for z in e['n']:
                    if z['f']==0 and (z['vib'] or z['bend']): bad.append((w,'개방현'))
                    if z['ham']:
                        k=b.index(e); p=b[k-1]['n'] if k else []
                        if not z.get('tap') and not any(v['s']==z['s'] and v['f']!=z['f'] for v in p): bad.append((w,'잇기',z['s'],z['f']))
                    if e['d']>1.4 and (z['m']+z['bend'])%12 not in q: bad.append((w,c,'밖',ko(z['m']+z['bend']),e['d']))
    return bad
def pdf(Ps,out):
    w,h=595,842; z=cairo.PDFSurface(out,w,h); c=cairo.Context(z); K=(0,0,0); A=(.25,.42,.0)
    for P in Ps:
        for x in P['S']: x['me']=P['me']; layout(x,120,1680)
        P['S']=P['S'][:P['nr']]; k=(w-60)/1720; text(c,f"타브 연습 {P['n']}",30,44,12,A,'l','Black'); text(c,P['title'],30,68,21,K,'l','Black'); text(c,P['sub'],w-30,68,11,K,'r','Bold'); y=0; c.save(); c.translate(30-100*k,0); c.scale(k,k); step=min(520,2290/len(P['S'])*.99); y=100/k+150
        for s in P['S']: text(c,s['name'],120,y-(118 if len(P['S'])>5 else 158),28,K,'l','Black'); system(c,s,120,1680,y,28 if len(P['S'])>5 else 34 if len(P['S'])>4 else 40,fg=K,ac=A,bg=(1,1,1)); y+=step
        c.restore(); text(c,'일렉 솔로 레슨 · 위의 숫자는 마디, 물결은 비브라토, 화살표는 벤딩, H는 해머링, P는 풀링, 비스듬한 선은 슬라이드, T는 오른손으로 때리기',w/2,h-22,7,K,'c','Bold'); c.show_page()
    z.finish()
if __name__=='__main__':
    n,cmd=sys.argv[1:3]
    if cmd=='pdf': pdf([load(f'{i:02d}') for i in range(int(sys.argv[3]),int(sys.argv[4])+1) if os.path.exists(ROOT+f'ep/p{i:02d}.py')],n); sys.exit()
    P=load(n)
    if cmd=='check': plan(P,True); print(n,P['title'],round(P['END']/60,1),'분',*check(P)); sys.exit()
    plan(P,bool(os.environ.get('QUICK')))
    if cmd=='info': print(n,round(P['END']/60,2)); [print(round(q['t0']),q['k'],q.get('lab') or q['txt'],q.get('reps','')) for q in P['I']]
    elif cmd=='audio': audio(P)
    elif cmd=='shot':
        sc=Scene(P)
        for i,t in enumerate(sys.argv[3:]): cv2.imwrite(ROOT+f'pr{i}.png',still(P,sc,float(t))[:,:,:3])
    elif cmd=='part': part(P,int(sys.argv[3]),int(sys.argv[4]))
