# 서로 다른 드럼 세트 20개를 작은 SF3 로 만든다. 사용: python3 build.py [번호…]
import sys,re,os,io,struct,json,base64,subprocess,urllib.parse,concurrent.futures as cf
import numpy as np,soundfile as sf
from scipy.signal import resample_poly,butter,sosfilt
sys.path.insert(0,os.environ.get('SF2LIB','/home/claude/sooho-program-list/tools'));sys.path.insert(0,'/home/claude/dk')
import sf2lib as L
from insp import load,zs
HERE='/home/claude/dk';SR=32000
def tree(r):
    if r not in tree.c: tree.c[r]=subprocess.run(['git','-C',f'{HERE}/r/{r}','ls-tree','-r','-z','--name-only','HEAD'],capture_output=True,text=True).stdout.split('\0')
    return tree.c[r]
tree.c={}
OWN={'virtuosity_drums':'sfzinstruments','the-open-source-drumkit':'crabacus','tchimera-drum-kit':'michaelwillis','salamander-drumkit':'studiorack'}
def fetch(r,p):
    f=f'{HERE}/dl/{r}/'+p.replace('/','__')
    if not os.path.exists(f):
        os.makedirs(os.path.dirname(f),exist_ok=True)
        h=subprocess.run(['git','-C',f'{HERE}/r/{r}','rev-parse','HEAD'],capture_output=True,text=True).stdout.strip()
        u=f'https://raw.githubusercontent.com/{OWN.get(r,"sfzinstruments")}/{r}/{h}/'+urllib.parse.quote(p)
        for k in range(3):
            if subprocess.run(['curl','-sf','-m','90','-o',f+'.t',u]).returncode==0: os.replace(f+'.t',f);break
        else: raise Exception('못 받음 '+u)
    x,sr=sf.read(f,always_2d=True);x=x.mean(1)
    return x,sr
def to32(x,sr,semi=0):
    from fractions import Fraction
    q=Fraction(SR/sr/2**(semi/12)).limit_denominator(400);return resample_poly(x,q.numerator,q.denominator)
def energy(x,sr): return float(np.sqrt(np.mean(x[:int(sr*.25)]**2)+1e-15))
def norm(x): return x/(np.abs(x).max()+1e-9)
# 후보(take) = [(저장소 경로, 무게)…]. 첫 마이크의 크기로 여린 것부터 늘어놓고 층을 고른다
def layers(r,takes,n):
    with cf.ThreadPoolExecutor(8) as ex: first=list(ex.map(lambda t:fetch(r,t[0][0]),takes))
    o=np.argsort([energy(*a) for a in first]);
    if r.startswith('Wilkinson'): o=np.argsort([int(re.search(r'_(\d0)_[a-z]+-',t[0][0])[1])*10+energy(*a) for t,a in zip(takes,first)])   # 이 녹음은 크기를 고르게 맞춰 두어, 이름의 세기(10~50) 순서로
    qs=(.4,.72,.97) if n==3 else (.5,.95);out=[]
    if len({round(energy(*a),7) for a in first})<2 and n>1: qs=qs[-1:]*n
    for q in qs:
        t=takes[o[min(len(o)-1,int(q*len(o)))]];y=None
        for p,w in t:
            x,sr=fetch(r,p);x=norm(x)*w
            if y is None: y=x.copy()
            else:
                m=max(len(x),len(y));y=np.pad(y,(0,m-len(y)))+np.pad(x,(0,m-len(x)))
        out.append((to32(y,sr),[p for p,_ in t]))
    return out
def pick(r,rx,*subs,w=1,cap=16):
    c=[p for p in tree(r) if re.search(rx,p)]
    assert c,(r,rx)
    if len(c)>cap: c=[c[int(i*(len(c)-1)/(cap-1))] for i in range(cap)]
    T=set(tree(r));out=[]
    for p in c:
        t=[(p,w)]
        for a,b,g in subs:
            q=re.sub(a,b,p);assert q!=p and q in T,(p,q);t.append((q,g))
        out.append(t)
    return out
S3=('kick','snare','rim','closed')
SLOTS=['kick','snare','rim','side','closed','foot','open','half','tom1','tom2','tom3','crash','ride','bell']
LEN=dict(kick=.7,snare=.7,rim=.7,side=.35,closed=.35,foot=.35,open=1.5,half=.9,tom1=1.1,tom2=1.2,tom3=1.4,crash=2.8,ride=2.0,bell=2.0)
def V():
    r='virtuosity_drums';o=lambda n,rr='_rr1':pick(r,f'Samples/oh/.*/oh_{n}_vl\\d+{rr}\\.flac$')
    km=[('oh','kickmic',1)] ; T=set(tree(r))
    k=pick(r,r'Samples/kickmic/kick/kickmic_kick_snon_vl\d+_rr1\.flac$',('kickmic','oh',.5))
    s=pick(r,r'Samples/snaremic/snare/snaremic_snare_center_vl\d+\.flac$',('snaremic','oh',.8))
    return r,dict(kick=k,snare=s,rim=o('snare_rimshot',''),side=o('snare_crossstick',''),closed=o('hh_closed'),foot=o('hh_pedal'),open=o('hh_open'),half=o('hh_half'),tom1=o('htom_center',''),tom3=o('ltom_center',''),crash=o('crash_crash'),ride=o('ride_ride'),bell=o('ride_bell'))
def BR():
    r='karoryfer.big-rusty-drums';h=lambda n:pick(r,f'Samples/hihat_14/{n}/oh/.*_rr1\\.flac$');c=lambda d:pick(r,f'Samples/{d}/oh/.*_rr1\\.flac$');t=lambda d:pick(r,f'Samples/{d}/center/cl/.*_rr1\\.flac$',('/cl/','/oh/',.6))
    s=lambda n:pick(r,f'Samples/snare_14/{n}/top/.*_rr1\\.flac$',('/top/','/oh/',.7))
    return r,dict(kick=pick(r,r'Samples/kick_24/kick/kick/.*_rr1\.flac$',('/kick/k_','/oh/k_',.5)),snare=s('center'),rim=s('rimshot'),side=s('sidestick'),closed=h('cl'),foot=h('chik'),open=h('open'),half=h('ho'),tom1=t('tom_14'),tom2=t('tom_15'),tom3=t('tom_18'),crash=c('crash_17/cr'),ride=c('ride_22/rd'),bell=c('ride_22/bl'))
def GO():
    r='karoryfer.gogodze-phu-vol-ii';m=lambda n,mic='oh_mic',*a:pick(r,f'Samples/{mic}/{n}_vl\\d+_rr[12]\\.wav$',*a)
    return r,dict(kick=m('ks','kick_mic',('kick_mic','oh_mic',.6)),snare=m('sc','snare_mic',('snare_mic','oh_mic',.9)),rim=m('se','snare_mic',('snare_mic','oh_mic',.9)),side=m('ss'),closed=m('hc'),foot=m('hf'),open=m('ho'),half=m('hh'),tom1=m('th'),tom2=m('tm'),tom3=m('tl'))
def SW():
    r='karoryfer.swirly-drums';d=lambda n:pick(r,f'Samples/{n}/.*_rr1\\.wav$')
    b=lambda n:pick(r,f'Samples/{n}/.*_rr1_top\\.wav$',('_top','_btm',.5))
    return r,dict(kick=pick(r,r'Samples/marching_kick/.*_rr1_beater\.wav$',('_beater','_reso',.6)),snare=b('snare_main'),rim=b('snare_edge'),side=b('snare_dig'),closed=d('hat_closed'),foot=d('hat_foot'),open=d('hat_open'),half=d('hat_half'),tom1=d('tom_vhi'),tom2=d('tom_mhi'),tom3=d('tom_floor'),crash=d('crash'),ride=d('ride'))
def UN():
    r='karoryfer.unruly-drums';h=lambda n:pick(r,f'Samples/h14/ohl/rr1/hh_{n}_vl.*\\.flac$',('/ohl/','/ohr/',1));o=lambda a,n:pick(r,f'Samples/{a}/oh/rr1/{n}_vl.*\\.flac$')
    s=lambda d,n,g=.6:pick(r,f'Samples/{d}/top/rr1/{d}_{n}_vl.*\\.flac$',('/top/','/ohl/',g))
    return r,dict(kick=pick(r,r'Samples/k20/in/rr1/kick_clean_vl.*\.flac$',('/in/','/oh/',.5)),snare=s('s14','center'),rim=s('s14','rimshot'),side=s('s14','sstick'),closed=h('closed_tip'),foot=h('footchik'),open=h('open_tip'),half=h('half_tip'),tom1=s('s13','tom_clean'),tom2=s('s14','tom_clean'),tom3=s('s22','tom_clean'),crash=o('c16','cr_edge'),ride=o('r20','ride_bow'),bell=o('r20','ride_bell'))
def SA():
    r='salamander-drumkit';s=lambda n:pick(r,f'Samples/{n}_\\d+\\.flac$')
    return r,dict(kick=s('kick_OH_(P|F|FF)'),snare=s('snare_OH_(MP|F|FF)'),rim=s('snare2_OH_(F|FF)'),side=s('snareStick_OH_F'),closed=s('hihatClosed_OH_(P|F)'),foot=s('hihatFoot_OH_MP'),open=s('hihatOpen_OH_(P|F|FF)'),half=s('hihatSemiOpen4_OH_(P|F)'),tom1=s('hiTom_OH_(P|F|FF)'),tom3=s('loTom_OH_(PP|MP|FF)'),crash=s('crash1_OH_(P|FF)'),ride=s('ride1_OH_(MP|FF)'),bell=s('ride1Bell_OH_F'))
def DG(r,kit,M):
    def f(d,*mics):
        a,*b=mics;return pick(r,f'Samples/{d}/\\d+-{d}-{a[0]}\\.flac$',*[(f'-{a[0]}\\.',f'-{n}.',g) for n,g in b],w=a[1],cap=14)
    return r,{k:f(*v) for k,v in M.items()}
def DR():
    oh=(('OHL',1),('OHR',1))
    return DG('DrumGizmo.DRSKit','DRSKit',dict(kick=('Kdrum_with_contact',('Kdrum_front',1),('Kdrum_back',.6),('OHL',.25)),snare=('Snare',('Snare_top',1),('OHL',.5),('OHR',.5),('Snare_bottom',.3)),side=('Snare_rim',*oh),closed=('Hihat_closed',*oh),foot=('Hihat_foot',('Hihat',1),('OHL',.6)),open=('Hihat_open',*oh),half=('Hihat_semi_open',*oh),tom1=('Tom1',('Tom1',1),('OHL',.4)),tom2=('Tom2',('Tom2',1),('OHL',.4)),tom3=('Tom3',('Tom3',1),('OHR',.4)),crash=('Crash_left_shank',*oh),ride=('Ride_tip',*oh),bell=('Ride_tip_bell',*oh)))
def MU():
    oh=(('OHL',1),('OHR',1))
    return DG('DrumGizmo.MuldjordKit','MuldjordKit',dict(kick=('KdrumR',('KdrumR',1),('OHL',.25)),snare=('Snare',('Snare_top',1),('OHL',.4),('OHR',.4),('Snare_bottom',.3)),closed=('HihatClosed',*oh),open=('HihatOpen',*oh),tom1=('Tom1',('Tom1',1),('OHL',.4)),tom2=('Tom2',('Tom2',1),('OHL',.4)),tom3=('Tom4',('Tom4',1),('OHR',.4)),crash=('CrashL',*oh),ride=('RideR',*oh),bell=('RideRBell',*oh)))
def OS():
    r='the-open-source-drumkit';s=lambda n:pick(r,n+r'\d+\.wav$')
    return r,dict(kick=s('kick/kick'),snare=s('snare/snare-top'),rim=s('rimshot/rimshot'),side=s('sidestick/sidestick'),closed=s('closed-hihat/chh'),foot=s('foot-hihat/fhh'),open=s('half-open-hihat/hohh'),half=s('half-closed-hihat/hchh'),tom1=s('toms/small-tom'),tom2=s('toms/medium-tom'),tom3=s('toms/large-tom'),crash=s('crash/crash'),ride=s('ride/ride-mid-in'),bell=s('ride/ride-bell'))
def SO():
    r='SamsSonor';s=lambda n:pick(r,f'Samples/{n}(#\\d)?\\.flac$')
    return r,dict(kick=s('KickSamples'),snare=s('SnareRightHand'),closed=s('HHClosed'),foot=s('HHPedal'),open=s('HHOpenTip'),half=s('HHHalfOpen'),tom1=s('TomHigh'),tom3=s('TomLow'),crash=s('CrashClang'),ride=s('Ride'),bell=s('RideBell'))
def TC():
    r='tchimera-drum-kit';s=lambda n:pick(r,f'^samples/{n}_\\d+\\.wav$');o=lambda d,n:pick(r,f'^samples/{d}/{n}_\\d+\\.wav$',(f'samples/{d}/',f'samples/overheads/{d}/',.7))
    b='black_cortex_'
    return r,dict(kick=o('kick','kick_prem_damp_a'),snare=o('snare','snare_supr64_a'),rim=o('snare','snare_supr64_rim_a'),side=o('snare','snare_supr64_ss_a'),closed=s(f'cymbals/{b}hihat_clo_bow_a'),foot=s(f'cymbals/{b}hihat_ped_a'),open=s(f'cymbals/{b}hihat_op_4_edg_a'),half=s(f'cymbals/{b}hihat_op_2_edg_a'),tom1=o('toms',b+'tom_12_ctr_a'),tom2=o('toms',b+'tom_14_ctr_a'),tom3=o('toms',b+'floor_tom_18_ctr_a'),crash=s('cymbals/crash_15_sabi_edg_a'),ride=s('cymbals/ride_istanbul_agop_sigature_bow_a'),bell=s('cymbals/ride_istanbul_agop_sigature_bell_a'))
def NK():
    r='WilkinsonAudio.NakedDrums';D='Wilkinson Audio/Naked Drums/Data';by={re.search(r'-([A-Z0-9]{4})\.flac$',p)[1]:p for p in tree(r) if p.endswith('.flac')}
    show=lambda p:subprocess.run(['git','-C',f'{HERE}/r/{r}','show','HEAD:'+p],capture_output=True,text=True).stdout
    def codes(f): # 파일 이름표 → 소리 번호 순서대로
        return [c for _,c in sorted(re.findall(r'\$CODE_(\d+) (\w{4})',show(f)))]
    def grp(mic,inst):
        out={}
        for g in show(f'{D}/group/{inst}_{mic}.txt').split('<group>')[1:]:
            k=re.search(r'\bkey=\$(\w+)',g);f=re.search(r'Data/file/(\w+)\.txt',g)
            if k and f: out.setdefault(k[1],[by.get(c) for c in codes(f'{D}/file/{f[1]}.txt')])
        return out
    def t(inst,key,*mics,one=0):
        G=[grp(m,inst)[key] for m,_ in mics];n=min(map(len,G));return [[(g[i],w) for g,(_,w) in zip(G,mics)] for i in range(min(n,15)) if all(g[i] for g in G)]
    oh=('oh',1);T=lambda k:t(f'tom{k}',f'KEY_TOM{k}',('di',1),('oh',.4))
    return r,dict(kick=t('kick','KEY_KICK',('in',1),('sub',.4),('oh',.3)),snare=t('snare','KEY_SNR1',('top1',1),('oh',.6),('bot',.3)),side=t('snare','KEY_SIDE',('top1',1),('oh',.6)),closed=t('hats','KEY_HH_CLS',oh),foot=t('hats','KEY_HH_PDL',oh),open=t('hats','KEY_HH_OPN',oh),half=t('hats','KEY_HH_HLF',oh),tom1=T(1),tom2=T(3),tom3=T(5),crash=t('crash1','KEY_CRS1_EDG',oh),ride=t('ride','KEY_RD_BOW',oh),bell=t('ride','KEY_RD_BEL',oh))
AVL={'kick':36,'snare':38,'side':37,'closed':42,'foot':44,'open':46}
def AV(f):
    P=load(f'{HERE}/{f}.sf2');N={}
    for s in P['shdr'][:-1]:
        nm=s[:20].split(b'\0')[0].decode();m=re.match(r'(\d+)-(.+)-(\d+)$',nm)
        if m: N.setdefault((int(m[1]),m[2]),[]).append((int(m[3]),s))
    return P,N
def shdr_pcm(P,s,sf3=False):
    st,en,ls,le,rate=struct.unpack('<IIIII',s[20:40])
    if sf3: x,rate=sf.read(io.BytesIO(P['smpl'][st:en]))
    else: x=np.frombuffer(P['smpl'][st*2:en*2],'<i2')/32768
    return np.asarray(x,float),rate

def avl(f):
    P,N=AV(f);D={k[0]:sorted(v,key=lambda q:q[0]) for k,v in N.items()};M=dict(kick=36,snare=38,rim=40,side=37,closed=42,foot=44,open=48,half=46,tom1=45,tom3=41,crash=49,ride=51,bell=53);out={}
    for k,key in M.items():
        v=D[key];n=3 if k in S3 else 2;out[k]=[(to32(*shdr_pcm(P,v[i][1])),[v[i][1][:20].split(b'\0')[0].decode()]) for i in ((1,3,4) if n==3 else (2,4))]
    return out
def fluid(prog):
    P=load(HERE+'/n/librescore-sf3-0.8.0/package/FluidR3Mono_GM.sf3.wasm');q=[x for x in L.presets(P) if (x[3],x[2])==(128,prog)][0]
    M=dict(kick=36,snare=38,side=37,closed=42,foot=44,open=46,tom1=50,tom2=47,tom3=43,crash=49,ride=51,bell=53);out={}
    b1=struct.unpack('<H',P['phdr'][q[0]+1][24:26])[0];Z={}
    for z in zs(P,'pbag',q[4],b1,'pgen','pmod'):
        g=dict(z)
        if 41 not in g: continue
        i=g[41];a=struct.unpack('<H',P['inst'][i][20:22])[0];b=struct.unpack('<H',P['inst'][i+1][20:22])[0];base={}
        plo,phi=g.get(43,0x7f00)&255,g.get(43,0x7f00)>>8
        for n,y in enumerate(zs(P,'ibag',a,b,'igen','imod')):
            h=dict(y)
            if 53 not in h:
                if n==0: base=h
                continue
            h={**base,**h};r=h.get(43,0x7f00);v=h.get(44,0x7f00)
            for k,key in M.items():
                if max(plo,r&255)<=key<=min(phi,r>>8): Z.setdefault(k,[]).append((v>>8,h,key,g))
    sg=lambda x:x-65536 if x>32767 else x
    for k,v in Z.items():
        L2=[]
        for hi,h,key,g in sorted(v,key=lambda q:q[0]):
            r=P['shdr'][h[53]];x,sr=shdr_pcm(P,r,True);root=h.get(58,r[40]);root=r[40] if root>127 else root
            semi=(key-root)*h.get(56,100)/100+sg(h.get(51,0))+sg(g.get(51,0))+(sg(h.get(52,0))+sg(g.get(52,0)))/100+(r[41]-256*(r[41]>127))/100
            L2.append((to32(x,sr,semi),[r[:20].split(b'\0')[0].decode()]))
        out[k]=[L2[0],L2[-1]] if len(L2)>1 and len(L2[0][0])!=len(L2[-1][0]) else [L2[-1]]
    return out
# 이름, 만드는 법, 출처
KITS=[('재즈 콤보',V),('빅 러스티 · 24인치 킥',BR),('1973 빈티지',GO),('브러시 드럼',SW),('거친 클럽',UN),('차고 어쿠스틱',SA),('스튜디오 어쿠스틱',DR),('메탈 · 타마',MU),('네이키드 록',NK),('클래식 스튜디오',OS),('소노르 포스',SO),('프랑스 어쿠스틱',TC),('블랙 록',lambda:avl('Black_Pearl_4')),('레드 록',lambda:avl('Red_Zeppelin_4')),('블론드 재즈',lambda:avl('Blonde_Bop')),('블론드 재즈 · 핫로드',lambda:avl('Blonde_Bop_HR')),('팝 스탠더드',lambda:fluid(0)),('파워 록',lambda:fluid(16)),('전자 드럼',lambda:fluid(24)),('TR-808',lambda:fluid(25))]
def clean(x,k,low=(2,32)):
    x=sosfilt(butter(*low,'highpass',fs=SR,output='sos'),np.pad(x,(400,0)));p=np.abs(x).max();on=np.argmax(np.abs(x)>p*.03);x=x[max(0,on-32):]
    n=int(LEN[k]*SR);x=x[:n].copy()
    e=np.abs(x);tail=np.nonzero(e>p*.002)[0];x=x[:min(len(x),tail[-1]+320)]
    f=min(len(x)//3,int(SR*(.6 if k in('crash','ride','bell','open') else .12)));x[-f:]*=np.cos(np.linspace(0,np.pi/2,f))**2;x[:16]*=np.linspace(0,1,16);return x
def loud(x):
    h=int(.2*SR);return float(np.sqrt(np.mean(x[:h]**2)))
KEYS=dict(kick=[35,36],snare=[38,40],rim=[110],side=[37],closed=[42],foot=[44],open=[46],half=[111],crash=[49,57],ride=[51,59],bell=[53])
# 전에 쓰던 세트의 자리별 크기를 그대로 맞춘다
def targets():
    f=HERE+'/targets.json'
    if os.path.exists(f): return json.load(open(f))
    acc={}
    for n in range(1,21):
        P=load(f'/home/claude/sooho-program-list/drum-kits/{n:02d}.txt')
        for z in zs(P,'ibag',0,len(P['ibag'])-1,'igen','imod'):
            h=dict(z)
            if 53 not in h or h[53]>=32: continue
            x,sr=shdr_pcm(P,P['shdr'][h[53]],True);acc.setdefault(h[43]&255,[]).append((loud(x),float(np.abs(x).max())))
    t={str(k):[float(np.median([a[0] for a in v])),float(np.median([a[1] for a in v]))] for k,v in acc.items()};json.dump(t,open(f,'w'));return t
TK=dict(kick='36',snare='38',rim='110',side='37',closed='42',foot='44',open='46',half='111',tom1='50',tom2='47',tom3='43',crash='49',ride='51',bell='53')
def sgen(op,v): return struct.pack('<HH',op,v&65535)
def make(i,out):
    name,fn=KITS[i];R=fn();T=targets();T['36'][0]=.2
    if isinstance(R,tuple): R={k:layers(R[0],t,3 if k in S3 else 2) for k,t in R[1].items()}
    for k in ('side','crash','ride','bell'):   # 원본에 없는 자리는 재즈 콤보(CC0) 녹음으로
        if k not in R and not (k=='bell' and 'ride' in R): R[k]=layers('virtuosity_drums',V()[1][k],2)
    src={k:[a[1] for a in v] for k,v in R.items()};S={k:[clean(a[0],k,(4,45) if i in(14,15) and k=='kick' else (2,32)) for a in v] for k,v in R.items()}   # 블론드 킥은 30Hz 아래 울림이 커서 더 걷어 낸다
    for k in S: S[k]=[x*min(T[TK[k]][0]/loud(x),.97/np.abs(x).max()) for x in S[k]]
    # 없는 것은 같은 세트의 가까운 소리로
    alias={'rim':'snare','side':None,'foot':'closed','half':'open','bell':'ride','crash':None};miss=[k for k in KEYS if k not in S]
    P=load('/home/claude/dk/aux05.txt');smpl=bytearray();sh=[];ib=[];ig=[];n=0
    def add(nm,data,extra=None):
        nonlocal smpl
        st=len(smpl);smpl+=data;sh.append(nm.encode()[:19].ljust(20,b'\0')+struct.pack('<IIIII',st,len(smpl),0,0,extra or SR)+bytes([60,0])+struct.pack('<HH',0,17));return len(sh)-1
    def zone(g): ib.append(len(ig));ig.extend(g)
    def put(k,keys,tune=0):
        L3=[]
        for j,x in enumerate(S[k]):
            key=(k,j)
            if key not in ids:
                b=io.BytesIO();sf.write(b,x.astype(np.float32),SR,format='OGG',subtype='VORBIS',compression_level=.45);ids[key]=add(f'{k}{j}',b.getvalue())
            L3.append(ids[key])
        m=len(L3);R3={1:[(0,127)],2:[(0,82),(83,127)],3:[(0,64),(65,99),(100,127)]}[m]
        for (lo,hi),sid in zip(R3,L3):
            for q in keys:
                g=[sgen(43,q|q<<8),sgen(44,lo|hi<<8),sgen(38,2450)]
                if tune: g.append(sgen(51,tune))
                if k in('closed','foot','open','half'): g.append(sgen(57,15))
                zone(g+[sgen(58,q),sgen(53,sid)])
    ids={}
    for k,keys in KEYS.items():
        if k in S: put(k,keys)
        elif alias.get(k) in S: put(alias[k],keys)
    if 'tom2' in S:
        put('tom1',[50]);put('tom2',[48],1);put('tom2',[47]);put('tom3',[45],2)
    else: put('tom1',[50],1);put('tom1',[48],-1);put('tom1',[47],-3);put('tom3',[45],3)
    put('tom3',[43]);put('tom3',[41],-2)
    have=set()
    for a,b in zip(ib,ib[1:]+[len(ig)]): have.add(struct.unpack('<HH',ig[a])[1]&255)
    # 보조 타악기(탬버린·카우벨…)와 이 세트에 없는 자리는 전처럼 뷰어 기본 드럼
    old={}
    allz=[(P,z) for z in zs(P,'ibag',0,len(P['ibag'])-1,'igen','imod')]
    for Q,z in allz:
        h=dict(z)
        if h.get(53,0)<32 or 53 not in h: continue
        key=h[43]&255
        if key in have: continue
        s0=P['shdr'][h[53]]
        if h[53] not in old: st,en,ls,le,rate=struct.unpack('<IIIII',s0[20:40]);old[h[53]]=add(s0[:20].split(b'\0')[0].decode(),P['smpl'][st:en],rate);r=bytearray(sh[-1]);r[28:36]=s0[28:36];r[40:46]=s0[40:46];sh[-1]=bytes(r)
        zone([sgen(o,old[v] if o==53 else v) for o,v in z])
    inst=b'Drum'.ljust(20,b'\0');NP=dict(phdr=[f'Sooho Set {i+1:02d}'.encode().ljust(20,b'\0')+struct.pack('<HHHIII',60+21+i,128,0,0,0,0)],pbag=[struct.pack('<HH',0,0)],pmod=[],pgen=[sgen(41,0)],inst=[inst+struct.pack('<H',0)],ibag=[struct.pack('<HH',a,0) for a in ib],imod=[],igen=ig)
    ck=lambda c,d:c.encode()+struct.pack('<I',len(d))+d+(b'\0' if len(d)&1 else b'');lst=lambda t,k:ck('LIST',t.encode()+b''.join(k))
    pd=[('phdr',b''.join(NP['phdr'])+b'EOP'.ljust(20,b'\0')+struct.pack('<HHHIII',0,0,1,0,0,0)),('pbag',NP['pbag'][0]+struct.pack('<HH',1,0)),('pmod',b'\0'*10),('pgen',NP['pgen'][0]+b'\0'*4),('inst',NP['inst'][0]+b'EOI'.ljust(20,b'\0')+struct.pack('<H',len(ib))),('ibag',b''.join(NP['ibag'])+struct.pack('<HH',len(ig),0)),('imod',b'\0'*10),('igen',b''.join(ig)+b'\0'*4),('shdr',b''.join(sh)+b'EOS'.ljust(46,b'\0'))]
    if len(smpl)&1: smpl+=b'\0'
    body=b'sfbk'+lst('INFO',[ck('ifil',struct.pack('<HH',3,1)),ck('isng',b'EMU8000\0'),ck('INAM',f'Sooho Drum Set {i+1:02d}'.encode().ljust(32,b'\0'))])+lst('sdta',[ck('smpl',bytes(smpl))])+lst('pdta',[ck(*q) for q in pd])
    b=b'RIFF'+struct.pack('<I',len(body))+body;open(f'{out}/{i+1:02d}.txt','w').write(base64.b64encode(b).decode())
    json.dump(src,open(f'{HERE}/src{i+1:02d}.json','w'),ensure_ascii=False,indent=0)
    print(f'{i+1:02d}',name,len(b)*4//3//1024,'KB 없는 자리:',miss,{k:[round(loud(x),2) for x in v] for k,v in S.items()},flush=True)
if __name__=='__main__':
    os.makedirs(HERE+'/out',exist_ok=True);err=0
    for i in ([int(a)-1 for a in sys.argv[1:]] or range(20)):
        try: make(i,HERE+'/out')
        except Exception as e: err=1;import traceback;print('!!',i+1,KITS[i][0],traceback.format_exc()[-700:],flush=True)
