"""타브 연습 31~90 (91~150편). 짧은 표기: q e t s x w = 박 1, .5, .333, .25, .1667, 흔들기(.667 .333). '1.5:3v' 처럼 박을 따로 적을 수 있다. 줄이 ? 로 시작하면 빈 마디(처음 들을 때만 예를 들려준다)."""
import re,pprint,glob,sys
DU={'q':'1','e':'.5','t':'.333','s':'.25','x':'.1667'}
def dsl(b):
    out=[]
    for x in b.split(';'):
        x=x.strip(); fr=x[0]=='?'; x=x.lstrip('?'); cur='q'; w=0; o=[]
        for k in x.split():
            if k in DU or k=='w': cur=k; w=0; continue
            m=re.match(r'(-|\d+\.\d+(?:\+\d+\.\d+)*)(?::([\d.]+))?(.*)$',k); assert m,(k,b); p,d,f=m.groups()
            if d is None:
                if cur=='w': d=('.667','.333')[w%2]; w+=1
                else: d=DU[cur]
            o.append(f'{p}/{d}{f}')
        out.append(('?' if fr else '')+' '.join(o))
    return ';'.join(out)
A='Am F C G'; Z='Am F G Am'
TE=['','','','서른','마흔','쉰','예순','일흔','여든','아흔']; ON=['','한','두','세','네','다섯','여섯','일곱','여덟','아홉']
TE[1:3]=['열','스물']
nth=lambda n:('백'+(nth(n-100) if n>100 else '')) if n>=100 else (TE[n//10]+ON[n%10]) if n%10 or n//10!=2 else '스무'
def sh(b,k): return re.sub(r'(?<![:\d.])(\d)\.(\d+)',lambda m:f'{m[1]}.{int(m[2])+k}',b)   # 모양 그대로 k칸 옮기기
VID='v44160 v3270 v44155 v41298 v3277 v44154 v50279 v44142 v3276 v41309 v3288 v44163 v3271 v50303 v41301 v3280 v44148 v44150 v50290 v50282 v41308 v44140 v44153 v50301 v3594 v44162 v50278 v41296 v3278 v44147 v3284 v44165 v44161 v42845 v41303 v3272 v3287 v50297 v50296 v3597 v41302'.split()
PIC='p1246437 p533923 p417074 p1525041 p189349 p325185 p290595 p414612 p1239162 p1001682 p1036936 p1671643 p2387793 p963278 p1010519 p290660 p1769280 p466685 p1105666 p1587927 p1190298'.split()
D={}
def e(n,title,sub,bpm,style,hello,ph,bye,tone='over',fx='room',pre=''):
    st=(n-31)//10+1; i=n-31
    D[n]=(dict(title=title,sub=f'{sub}  ·  고급 {st}단계',bpm=bpm,style=style,tone=tone,fx=fx,vid=VID[i%len(VID)],vid2=VID[(i*7+13)%len(VID)],pics=[PIC[(i*5+k*4)%len(PIC)] for k in range(5)],hello=f'안녕하세요. 타브 연습 {nth(n)} 번째 시간입니다.|'+hello,ph=[(p[0],dsl(p[1]))+tuple(p[2:]) for p in ph],bye=bye),pre)
exec(open('/home/claude/vid/q1.py',encoding='utf8').read()) 
for f in ('q2','q3','q4','q5','q6','r1','r2','r3','r4','r5','t1','t2','t3','t4','t5'):
    try: exec(open(f'/home/claude/vid/{f}.py',encoding='utf8').read())
    except FileNotFoundError: pass
for n,(d,pre) in D.items(): open(f'/home/claude/vid/ep/p{n:02d}.py','w',encoding='utf8').write(pre+'\nP='+pprint.pformat(d,width=400,sort_dicts=False)+'\n')
