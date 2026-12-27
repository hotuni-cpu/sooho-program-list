import cairocffi as cairo,numpy as np,math,subprocess,sys,os
from script import E,END,KO,POS,A,C,B,Eo,G,C3,D
W,H=1920,1080; FPS=30
rgb=lambda h:tuple(int(h[i:i+2],16)/255 for i in(1,3,5))
BG,INK,LIME,DEEP,HOT,YEL,WHITE=map(rgb,('#f1f7dd','#25330c','#a9cf46','#25330c','#e4572e','#ffe04a','#ffffff')); SOFT=rgb('#d5e6a3'); GREY=rgb('#7b8a57')
def font(c,sz,w='Bold'):
    c.select_font_face('Noto Sans CJK KR'+(' Black' if w=='Black' else ''),cairo.FONT_SLANT_NORMAL,cairo.FONT_WEIGHT_BOLD if w!='Regular' else cairo.FONT_WEIGHT_NORMAL); c.set_font_size(sz)
def text(c,s,x,y,sz,col,al='c',w='Bold',a=1):
    font(c,sz,w); e=c.text_extents(s); x-= {'c':e[4]/2,'l':0,'r':e[4]}[al]; c.move_to(x,y); c.set_source_rgba(*col,a); c.show_text(s); return e[4]
def rr(c,x,y,w,h,r):
    c.new_sub_path(); c.arc(x+w-r,y+r,r,-math.pi/2,0); c.arc(x+w-r,y+h-r,r,0,math.pi/2); c.arc(x+r,y+h-r,r,math.pi/2,math.pi); c.arc(x+r,y+r,r,math.pi,1.5*math.pi); c.close_path()
F0,F1=3,10; BX,BY,FW,SS=150,634,(W-150-30)/8,47
fx=lambda f:BX+(f-F0+.5)*FW; sy=lambda s:BY+(s-1)*SS
def surf(): s=cairo.ImageSurface(cairo.FORMAT_RGB24,W,H); return s,cairo.Context(s)
STEPS=['말투','묻고 답하기','쉬기','되풀이','착지','네 마디']
def static(sec):
    s,c=surf(); c.set_source_rgb(*BG); c.paint()
    c.set_source_rgb(*LIME); c.rectangle(0,0,W,96); c.fill()
    if sec is None: text(c,'일렉 솔로 1장',50,64,38,INK,'l','Black')
    else:
        text(c,sec[2],50,65,42,INK,'l','Black')
        for i,n in enumerate(STEPS):
            x=905+i*168; on=i==sec[1]; past=i<sec[1]; rr(c,x,24,156,48,24); c.set_source_rgb(*(INK if on else WHITE if past else rgb('#c4dd78'))); c.fill(); text(c,n,x+78,58,25,WHITE if on else INK)
    c.set_source_rgb(*rgb('#3b2519')); c.rectangle(0,584,W,336); c.fill()
    for f in range(F0,F1+2): c.set_source_rgb(*rgb('#b9b3a4')); c.rectangle(BX+(f-F0)*FW-3,606,6,SS*5+56); c.fill()
    for f in (3,5,7,9): c.set_source_rgba(*rgb('#d9cfb8'),.45); c.new_path(); c.arc(fx(f),BY+2.5*SS,13,0,7); c.fill()
    for q in range(1,7): c.set_source_rgb(*rgb('#d8d3c6')); c.rectangle(BX,sy(q)-(1+q*.4),W-BX,2+q*.8); c.fill(); text(c,f'{q}번 줄',74,sy(q)+9,24,rgb('#e9dfc8'))
    for f in range(F0,F1+1): text(c,str(f),fx(f),909,24,rgb('#e9dfc8'))
    return s
def dotdraw(c,s,f,lab,kind,a=1,k=1):
    x,y=fx(f),sy(s); fill,edge,ink={'play':(YEL,WHITE,INK),'guide':(rgb('#3b2519'),LIME,LIME),'show':(LIME,WHITE,INK),'g':(HOT,WHITE,WHITE)}[kind]
    if kind=='play': c.set_source_rgba(*YEL,.28*a); c.new_sub_path(); c.arc(x,y,38*k,0,7); c.fill()
    c.new_path(); c.arc(x,y,24*k,0,7); c.set_source_rgba(*fill,a); c.fill_preserve(); c.set_source_rgba(*edge,a); c.set_line_width(4); c.stroke(); text(c,lab,x,y+9,25,ink,'c','Black',a)
def bubble(c,b,t):
    x,y,w,h=b['box']; k=min(1,max(0,(t-b['t0'])/.22)); a=k; y+=(1-k)*18; you=b['style']=='you'
    c.save(); fill=YEL if you else WHITE
    c.set_source_rgba(*fill,a); rr(c,x,y,w,h,38); c.fill()
    tx=x+w-120 if you else x+70; c.move_to(tx,y+h-3); c.line_to(tx+50,y+h-3); c.line_to(tx+(44 if you else 6),y+h+34); c.close_path(); c.fill()
    if b['label']: text(c,b['label'],x+34,y+50,32 if w<900 else 34,GREY if not you else INK,'l','Bold',a)
    pad=44; L=b['len'] or 1; X=lambda s:x+pad+(s-b['beg'])/L*(w-2*pad); lo,hi=62,73; Yv=lambda m:y+h-(96 if w>900 else 84)-(m-lo)/(hi-lo)*(h-(196 if w>900 else 226))
    # 박 눈금
    n=max(1,round(L/b['bt']))
    for i in range(n+1):
        q=x+pad+i*(w-2*pad)/n; c.set_source_rgba(*INK,(.3 if i%4==0 and n>4 else .10)*a); c.rectangle(q-1,y+66,2,h-110); c.fill()
    if b['beg']<=t<=b['beg']+L: c.set_source_rgba(*HOT,.8); c.rectangle(X(t)-2,y+62,4,h-100); c.fill()
    bh=64 if w>900 else 48
    for m,s,d,syl,gone in b['notes']:
        x0,x1=X(s)+3,X(s+d)-5; yy=Yv(69 if b['hide'] else max(lo,m)); on=s<=t<s+d; past=t>=s+d
        if gone: 
            g=max(0,1-(t-b['t0'])/1.1)
            if g>0: rr(c,x0,yy-bh/2,max(16,x1-x0),bh,min(18,(x1-x0)/2,bh/2)); c.set_source_rgba(*SOFT,g); c.fill()
            continue
        r=max(4,min(20,(x1-x0)/2,bh/2)); pop=5*max(0,1-(t-s)/.18) if on else 0
        rr(c,x0-pop,yy-bh/2-pop,x1-x0+2*pop,bh+2*pop,r)
        if b['ghost']:
            c.set_source_rgba(*(HOT if on else INK),(.9 if on else .16)*a); c.fill_preserve(); c.set_source_rgba(*INK,.75*a); c.set_line_width(3); c.stroke(); ink=WHITE if on else INK
        elif on: c.set_source_rgba(*HOT,1); c.fill(); ink=WHITE
        elif past: c.set_source_rgba(*INK,a); c.fill(); ink=WHITE
        else: c.set_source_rgba(*SOFT,a); c.fill(); ink=INK
        lab='?' if b['hide'] else KO[m]
        syl='좋다' if syl=='좋' else syl
        if syl and x1-x0>=60: text(c,syl,(x0+x1)/2 if x1-x0<170 else x0+(48 if len(syl)<2 else 64),yy+15,42 if w>900 else 36,ink,'c','Black',a)
        elif syl: text(c,syl,(x0+x1)/2,yy-bh/2-12,34,HOT if on else INK,'c','Black',a)
        if x1-x0>38 or w>900: text(c,lab,(x0+x1)/2 if x1-x0<170 else x0+48,y+h-22,28,INK,'c','Bold',.75*a)
    c.restore()
def wrap(c,s,sz,mx):
    font(c,sz,'Black'); o=['']
    for w in s.split(' '):
        q=(o[-1]+' '+w).strip()
        if c.text_extents(q)[4]>mx and o[-1]: o.append(w)
        else: o[-1]=q
    return o
stat={}
def frame(t,s,c):
    sec=None
    for q in E['sec']:
        if q[0]<=t: sec=q
    k=sec[1] if sec else -1
    if k not in stat: stat[k]=static(sec)
    c.set_operator(cairo.OPERATOR_SOURCE); c.set_source_surface(stat[k]); c.paint(); c.set_operator(cairo.OPERATOR_OVER)
    cards=[q for q in E['card'] if q[0]<=t<q[1]]
    if not cards:
        bs=[b for b in E['bub'] if b['t0']<=t<b['t1']]
        full=[b for b in bs if b['box'][2]==1500]
        if full: last=max(full,key=lambda b:b['t0']); bs=[b for b in bs if b is last]
        elif bs: g=max(b['t0'] for b in bs); w=bs[-1]['box'][2]; bs=[b for b in bs if b['box'][2]==w]
        for b in bs: bubble(c,b,t)
    for t0,bt,chs in E['beat']:
        if t0<=t<t0+len(chs)*4*bt:
            i=int((t-t0)/bt); ch=chs[i//4]; x=W-88 if False else 1790
            rr(c,1745,104,150,60,20) if False else None
            c.set_source_rgb(*DEEP); rr(c,24,112,150,150,26); c.fill(); text(c,ch if ch else str(i%4+1),99,190,60 if len(ch)<3 else 50,WHITE,'c','Black')
            for j in range(4): c.set_source_rgb(*(LIME if j<=i%4 else rgb('#5b6b3a'))); c.new_path(); c.arc(51+j*32,228,10,0,7); c.fill()
    for t0,t1,m in E['shape']:
        if t0<=t<t1:
            if m!='G':
                c.set_source_rgba(*LIME,.35 if m=='full' else .3); rr(c,fx(5)-34,sy(1)-30,68,SS*(5 if m=='full' else 2)+60,34); c.fill()
                P=[(1,5,'라'),(2,5,'미'),(3,5,'도')]+([(4,7,'라'),(5,7,'미'),(6,5,'라')] if m=='full' else [])
                for q in P: dotdraw(c,*q,'show',min(1,(t-t0)/.3))
            else: [dotdraw(c,*q,'g',min(1,(t-t0)/.3)) for q in ((1,7,'시'),(2,8,'솔'),(3,7,'레'))]
    ds=[d for d in E['dot'] if d[0]<=t<d[1]]
    for kd in ('show','guide','play'):
        for t0,t1,q,f,l,kind in ds:
            if kind==kd: dotdraw(c,q,f,l,kind,1,1+.25*max(0,1-(t-t0)/.15) if kind=='play' else 1)
    for t0,q0,t1,t2 in E['quiz']:
        if q0<=t<t2:
            for i,(l,x) in enumerate((('질문',620),('대답',1000))):
                ok=t>=t1 and i==0; rr(c,x,528,300,84,42); c.set_source_rgb(*(HOT if ok else WHITE if t<t1 else SOFT)); c.fill_preserve(); c.set_source_rgb(*INK); c.set_line_width(4); c.stroke(); text(c,l,x+150,586,44,WHITE if ok else INK,'c','Black')
            if t<t1: c.set_source_rgba(*INK,.2); c.rectangle(620,508,680,8); c.fill(); c.set_source_rgb(*HOT); c.rectangle(620,508,680*(1-(t-q0)/(t1-q0)),8); c.fill()
    for t0,t1,tx,small in cards:
        a=min(1,(t-t0)/.3,(t1-t)/.2+.05); L=tx.split('\n'); sz=112 if len(L)<3 else 84; text(c,small,W/2,168,36,GREY,'c','Bold',a); y=390-(len(L)-1)*sz*.6+(20 if len(L)<3 else 5)
        for i,l in enumerate(L): text(c,l,W/2,y+i*sz*1.25,sz,INK,'c','Black',a)
    if sec and sec[1]==6: text(c,'목소리 Supertonic 3 · 악기 Musyng Kite, FatBoy (CC BY-SA 3.0), GeneralUser GS',W/2,572,20,GREY,'c','Bold')
    cap=[q for q in E['cap'] if q[0]<=t<q[1]]
    if cap:
        s0=cap[-1][2]; L=wrap(c,s0,52,1780)
        for i,l in enumerate(L): text(c,l,W/2,1022+(i-(len(L)-1)/2)*62,52,INK,'c','Black')
if __name__=='__main__':
    if sys.argv[1]=='shot':
        s,c=surf()
        for i,x in enumerate(sys.argv[2:]): frame(float(x),s,c); s.write_to_png(f'shot{i}.png')
    else:
        p,n=int(sys.argv[1]),int(sys.argv[2]); N=int(END*FPS); a,b=N*p//n,N*(p+1)//n
        ff=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','bgr0','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-c:v','libx264','-crf','19','-preset','veryfast','-pix_fmt','yuv420p','-g','60',f'tmp{p}.mp4'],stdin=subprocess.PIPE); s,c=surf()
        for i in range(a,b): frame(i/FPS,s,c); s.flush(); ff.stdin.write(s.get_data())
        ff.stdin.close(); assert ff.wait()==0; os.rename(f'tmp{p}.mp4',f'part{p}.mp4')
