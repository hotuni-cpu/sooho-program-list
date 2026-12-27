import cairocffi as cairo,numpy as np,cv2,subprocess,sys,os,math
import pscript as P
from pscript import BG,CAP,BIG,NOTE,CHAIR,BRD,END,M
from draw import text,rr,rgb,font,wrap
KO=P.S.KO; W,H,FPS=1920,1080,30
WHITE,INK,LIME,HOT=map(rgb,('#ffffff','#10140a','#b9e04b','#ff6a3d')); cv2.setNumThreads(1)
grad=np.ones((H,W),np.float32); yy=np.linspace(0,1,H)[:,None]; grad*=1-.55*np.clip((yy-.68)/.32,0,1)-.25*np.clip((.2-yy)/.2,0,1)
class Clip:
    def __init__(s,name,dark,off):
        s.name=name; s.lut=(grad*min(1,1.08-dark)*255).astype(np.uint8)[:,:,None].repeat(3,2); s.i=-1
        if name[0]=='p':
            a=cv2.imread(f'src/{name}.jpg'); h,w=a.shape[:2]; k=max(2150/w,1210/h); a=cv2.resize(a,None,fx=k,fy=k,interpolation=cv2.INTER_AREA if k<1 else cv2.INTER_CUBIC); s.img=a
        else: s.cap=cv2.VideoCapture(f'src/{name[1:]}-1080.mp4'); s.fps=s.cap.get(5); s.n=int(s.cap.get(7)); s.off=int(off*s.fps); s.last=None; s.dir=1
    def get(s,t,d):
        if s.name[0]=='p':
            h,w=s.img.shape[:2]; q=min(1,t/max(d,1)); z=1-.10*q; cw=int(2150*z*.985); ch=int(cw*9/16); y0=(h-ch)*(.62 if h>w*.9 else .5); x0=(w-cw)*(.35+.3*q); M_=np.float32([[W/cw,0,-x0*W/cw],[0,H/ch,-y0*H/ch]]); f=cv2.warpAffine(s.img,M_,(W,H),flags=cv2.INTER_LINEAR)
        else:
            want=int(t*s.fps*.62)   # 느린 화면
            while s.i<want or s.last is None:
                if s.i<0 and s.off: s.cap.set(1,s.off)
                ok=s.cap.grab(); s.i+=1
                if not ok: s.cap.set(1,0); s.cap.grab()
                if s.i>=want or s.last is None: _,s.last=s.cap.retrieve(); s.last=s.last if s.last.shape[:2]==(H,W) else cv2.resize(s.last,(W,H))
            f=s.last
        return cv2.multiply(f,s.lut,scale=1/255)
def phrase(c,bs,t):
    n=bs[0]['n']; b0=min(b['beg'] for b in bs); T0=bs[0]['t0']; T1=bs[0]['t1']; a=max(0,min(1,(t-T0)/.3,(T1-t)/.3)); x0,x1=150,1770; w=(x1-x0-(n-1)*24)/n; y0,y1=300,740
    if bs[0]['title']: text(c,bs[0]['title'],W/2,238,54,LIME,'c','Black',a)
    lo,hi=59,73
    for b in bs:
        x=x0+b['i']*(w+24); on=b['beg']<=t<b['beg']+b['len']; c.set_source_rgba(*INK,(.62 if on else .48)*a); rr(c,x,y0,w,y1-y0,34); c.fill()
        if on and n>1: c.set_source_rgba(*LIME,a); c.set_line_width(5); rr(c,x,y0,w,y1-y0,34); c.stroke()
        if b['label']: text(c,b['label'],x+30,y0+62,46,LIME if on else WHITE,'l','Black',a)
        for m,s,d,sy,h in b['notes']:
            if t<s: continue
            p=26; X=lambda q:x+p+(q-b['beg'])/b['len']*(w-2*p); xa=X(s)+3; full=X(s+d)-5; xb=min(full,max(xa+16,X(t))); y=y1-(62 if n>1 else 90)-(m-lo)/(hi-lo)*(y1-y0-(252 if n>1 else 170)); hh=70 if n==1 else 56; now=t<s+d
            c.set_source_rgba(*(HOT if h else LIME),a*(1 if now else .88)); rr(c,xa,y-hh/2,xb-xa,hh,min(26,(xb-xa)/2)); c.fill()
            if sy:
                fw=full-xa
                if fw>=70: 
                    if xb-xa>52: text(c,sy,xa+(fw/2 if fw<190 else 34+len(sy)*18),y+17,50 if n==1 else 42,INK,'c','Black',a)
                else: text(c,sy,(xa+full)/2,y-hh/2-14,42,WHITE,'c','Black',a)
        if on: xx=x+26+(t-b['beg'])/b['len']*(w-52); c.set_source_rgba(1,1,1,.5*a); c.rectangle(xx-1.5,y0+22,3,y1-y0-44); c.fill()
def chair(c,x,y,k,col,a):
    c.save(); c.translate(x,y); c.scale(k,k); c.set_source_rgba(*col,a); c.set_line_width(13); c.set_line_cap(cairo.LINE_CAP_ROUND); c.set_line_join(cairo.LINE_JOIN_ROUND)
    for p in ([(-52,-150),(-46,0),(52,0)],[(-46,0),(-56,112)],[(52,0),(60,112)],[(-50,-104),(-47,-60)]): c.move_to(*p[0]); [c.line_to(*q) for q in p[1:]]; c.stroke()
    c.set_line_width(24); c.move_to(-44,2); c.line_to(54,2); c.stroke(); c.restore()
def chairs(c,q,t):
    t0,t1,ch,ns,who=q; a=max(0,min(1,(t-t0)/.35,(t1-t)/.3)); c.set_source_rgba(*INK,.55*a); rr(c,210,190,1500,600,44); c.fill(); text(c,ch+' 코드',W/2,282,76,LIME,'c','Black',a)
    for i,n in enumerate(ns):
        x=560+i*400; hit=who==n; g=min(1,max(0,(t-t0-.25-i*.12)/.3)); chair(c,x,600+(1-g)*26,1.12,HOT if hit else WHITE,a*g); text(c,n,x,782-18,58,HOT if hit else WHITE,'c','Black',a*g)
        if hit: bob=8*max(0,1-(t-t0-.5)/.5); c.set_source_rgba(*HOT,a); c.new_path(); c.arc(x+6,535-bob,50,0,7); c.fill(); text(c,n,x+6,552-bob,48,INK,'c','Black',a)
    if who and who not in ns:
        y=430+12*math.sin(t*3.2); x=760; c.set_source_rgba(*HOT,a); c.new_path(); c.arc(x,y,50,0,7); c.fill(); text(c,who,x,y+17,48,INK,'c','Black',a)
def board(c,q,t):
    t0,t1,md=q; a=max(0,min(1,(t-t0)/.35 if md=='full' else 1,(t1-t)/.3)); X=lambda f:330+(f-3+.5)*230; Y=lambda s:270+(s-1)*84
    c.set_source_rgba(*rgb('#24140c'),.88*a); rr(c,200,200,1520,580,34); c.fill()
    for f in range(3,9): c.set_source_rgba(.75,.72,.65,a); c.rectangle(330+(f-3)*230-3,240,6,480); c.fill()
    for s in range(1,7): c.set_source_rgba(.9,.87,.8,a); c.rectangle(330,Y(s)-1-s*.5,1390,2+s); c.fill(); text(c,str(s),268,Y(s)+14,40,WHITE,'c','Bold',a)
    for f in range(3,9): text(c,str(f),X(f),764,36,WHITE,'c','Bold',.8*a)
    c.set_source_rgba(*LIME,.3*a); rr(c,X(5)-46,Y(1)-44,92,84*(5 if md=='full' else 2)+88,46); c.fill()
    for s,f,l in [(1,5,'라'),(2,5,'미'),(3,5,'도'),(4,7,'라'),(5,7,'미'),(6,5,'라')]:
        top=s<4; al=a*(1 if top or md=='full' else .22); hit=md=='top' and top; c.set_source_rgba(*(HOT if hit else LIME),al); c.new_path(); c.arc(X(f),Y(s),37,0,7); c.fill(); text(c,l,X(f),Y(s)+15,42,INK,'c','Black',al)
clips={}
def frame(t):
    k=max(i for i,b in enumerate(BG) if b[0]<=t); t0,nm,dk,off=BG[k]; t1=BG[k+1][0] if k+1<len(BG) else END+1
    for j in list(clips):
        if j<k-1: del clips[j]
    if k not in clips: clips[k]=Clip(nm,dk,off)
    f=clips[k].get(t-t0,t1-t0)
    if k and t-t0<.5:
        p0,pn,pd,po=BG[k-1]
        if k-1 not in clips: clips[k-1]=Clip(pn,pd,po)
        f=cv2.addWeighted(f,(t-t0)/.5,clips[k-1].get(t-p0,t0-p0),1-(t-t0)/.5,0)
    im=cv2.cvtColor(f,cv2.COLOR_BGR2BGRA); s=cairo.ImageSurface.create_for_data(memoryview(im).cast('B'),cairo.FORMAT_RGB24,W,H); c=cairo.Context(s)
    bigs=[b for b in BIG if b[0]<=t<b[1]]; ns=[n for n in NOTE if n['t0']<=t<n['t1']]
    if ns and not bigs: m=max(n['t0'] if n['i']==0 else -1 for n in ns); g=max(ns,key=lambda n:min(n['t0'],m)); r=[n for n in NOTE if n['n']==g['n'] and abs(n['t0']-g['t0'])<.01]; phrase(c,[x for x in r],t)
    for q in CHAIR:
        if q[0]<=t<q[1]: chairs(c,q,t)
    for q in BRD:
        if q[0]<=t<q[1]: board(c,q,t)
    for a0,a1,tx,pos,sz,_ in bigs[-1:]:
        a=max(0,min(1,(t-a0)/.45,(a1-t)/.3)); L=tx.split('\n'); y=H/2-40-(len(L)-1)*sz*.62+sz*.35; c.set_source_rgba(0,0,0,.32*a); c.paint()
        for i,l in enumerate(L):
            z=sz if i==0 or pos=='l' or len(L[0])>7 or sz<115 and False else sz*.72; col=LIME if (len(L)>1 and i==0 and tx[0].isdigit()) else WHITE
            text(c,l,W/2 if pos=='c' else 140,y+i*sz*1.25+(1-min(1,(t-a0)/.45))*24,z,col,pos,'Black',a)
    cap=[q for q in CAP if q[0]<=t<q[1]]
    if cap:
        L=wrap(c,cap[-1][2],46,1660); n=len(L)
        for i,l in enumerate(L):
            y=1006+(i-(n-1))*62; font(c,46,'Bold'); w=c.text_extents(l)[4]; c.set_source_rgba(0,0,0,.5); rr(c,W/2-w/2-26,y-48,w+52,66,14); c.fill(); text(c,l,W/2,y,46,WHITE,'c','Bold')
    if t>END-5: text(c,'영상 Mixkit · 사진 Pexels · 목소리 Supertonic 3 · 악기 Musyng Kite, FatBoy (CC BY-SA 3.0), GeneralUser GS',W/2,1058,20,WHITE,'c','Bold',.8)
    fd=min(1,t/.8,(END-t)/1.2); s.flush(); 
    return im if fd>=1 else cv2.convertScaleAbs(im,alpha=max(0,fd))
if __name__=='__main__':
    if sys.argv[1]=='shot':
        for i,x in enumerate(sys.argv[2:]): clips.clear(); cv2.imwrite(f'ps{i}.jpg',frame(float(x))[:,:,:3])
    else:
        p,n=int(sys.argv[1]),int(sys.argv[2]); N=int(END*FPS); a,b=N*p//n,N*(p+1)//n
        ff=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','bgr0','-s',f'{W}x{H}','-r','30','-i','-','-c:v','libx264','-crf','22','-preset','veryfast','-pix_fmt','yuv420p','-g','60','-threads','1',f'ptmp{p}.mp4'],stdin=subprocess.PIPE)
        for i in range(a,b): ff.stdin.write(frame(i/FPS).tobytes())
        ff.stdin.close(); assert ff.wait()==0; os.rename(f'ptmp{p}.mp4',f'ppart{p}.mp4')
