# 베이스 소리 묶음 만들기 보조 (bass-more). SF2/SF3 에서 프리셋 하나를 떼거나, 음마다 녹음 파일로 프리셋을 만들고, 변형(둥글게·뮤트)을 붙여 작은 SF3 로 쓴다
import struct,subprocess,sys,os,math,re
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'));sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import sf2lib,sfx
def ff_pcm(data,rate,args=()):
    r=subprocess.run(['ffmpeg','-v','error','-i','-',*args,'-ac','1','-ar',str(rate),'-f','s16le','-'],input=data,capture_output=True)
    return r.stdout
def extract(P,bank,prog):
    """프리셋 하나 → NP, smpl(PCM). SF3(압축 샘플)면 풀어서 넣는다"""
    ph=sf2lib.presets(P);sel=[p for p in ph if (p[3],p[2])==(bank,prog)];assert sel,(bank,prog)
    inst_map={};samp_map={};NP=dict(phdr=[],pbag=[],pmod=[],pgen=[],inst=[],ibag=[],imod=[],igen=[],shdr=[]);smpl=bytearray()
    def add_sample(si):
        if si in samp_map: return samp_map[si]
        r=P['shdr'][si];name=r[:20];st,en,sl,el,rate=struct.unpack('<IIIII',r[20:40]);pitch,corr=r[40],r[41];link,typ=struct.unpack('<HH',r[42:46])
        if typ&16:
            data=ff_pcm(P['smpl'][st:en],rate);n=len(data)//2;lsl,lel=sl,el;typ&=~16
        else:
            data=P['smpl'][st*2:en*2];n=en-st;lsl,lel=sl-st,el-st
        ns=len(smpl)//2;smpl.extend(data);smpl.extend(b'\0'*92)
        idx=len(NP['shdr']);samp_map[si]=idx
        NP['shdr'].append([name,ns,ns+n,ns+max(0,min(n,lsl)),ns+max(0,min(n,lel)),rate,pitch,corr,link,typ,si]);return idx
    def add_inst(ii):
        if ii in inst_map: return inst_map[ii]
        r=P['inst'][ii];name=r[:20];bag0=struct.unpack('<H',r[20:22])[0];bag1=struct.unpack('<H',P['inst'][ii+1][20:22])[0]
        idx=len(NP['inst']);inst_map[ii]=idx;NP['inst'].append(name+struct.pack('<H',len(NP['ibag'])))
        for bi in range(bag0,bag1):
            gs,ms=sf2lib.zones(P['ibag'],bi,P['igen'],P['imod']);NP['ibag'].append(struct.pack('<HH',len(NP['igen']),len(NP['imod'])))
            for m in ms: NP['imod'].append(m)
            for g in gs:
                op,amt=struct.unpack('<HH',g)
                if op==53: amt=add_sample(amt)
                NP['igen'].append(struct.pack('<HH',op,amt))
        return idx
    (i,name,pre,bk,bag)=sel[0]
    bag1=struct.unpack('<H',P['phdr'][i+1][24:26])[0]
    NP['phdr'].append(P['phdr'][i][:20]+struct.pack('<HHHIII',pre,bk,len(NP['pbag']),0,0,0))
    for bi in range(bag,bag1):
        gs,ms=sf2lib.zones(P['pbag'],bi,P['pgen'],P['pmod']);NP['pbag'].append(struct.pack('<HH',len(NP['pgen']),len(NP['pmod'])))
        for m in ms: NP['pmod'].append(m)
        for g in gs:
            op,amt=struct.unpack('<HH',g)
            if op==41: amt=add_inst(amt)
            NP['pgen'].append(struct.pack('<HH',op,amt))
    for s in NP['shdr']:
        typ=s[9];link=s[8]
        if typ in (2,4,8):
            if link in samp_map: s[8]=samp_map[link]
            else: s[8]=0;s[9]=1
    return NP,smpl
def trim_pcm(raw,sr,sec,fade,thr=300):
    a=list(struct.unpack('<%dh'%(len(raw)//2),raw))
    if not a: return b''
    st=next((i for i,x in enumerate(a) if abs(x)>thr),0);st=max(0,st-int(sr*0.003));a=a[st:st+int(sr*sec)]
    # 끝의 조용한 꼬리는 잘라 낸다
    pk=max(1,max(abs(x) for x in a));e=len(a)
    while e>int(sr*0.4) and abs(a[e-1])<pk*0.004: e-=1
    a=a[:min(len(a),e+int(sr*0.05))]
    n=len(a);f=min(int(sr*fade),n//2)
    for i in range(f): a[n-1-i]=int(a[n-1-i]*i/f)
    g=min(6.0,0.89*32767/pk);a=[max(-32767,min(32767,int(x*g))) for x in a]
    return struct.pack('<%dh'%len(a),*a)
def from_notes(name,notes,sr=24000,sec=3.5,fade=0.6,release=0.25,extra=()):
    """notes: {midi: 음원 바이트(mp3·wav·flac)} → NP, smpl"""
    NP=dict(phdr=[],pbag=[],pmod=[],pgen=[],inst=[],ibag=[],imod=[],igen=[],shdr=[]);smpl=bytearray()
    keys=sorted(notes)
    NP['inst'].append(name.encode('latin1','replace')[:19].ljust(20,b'\0')+struct.pack('<H',0))
    for k,root in enumerate(keys):
        lo=0 if k==0 else (keys[k-1]+root)//2+1; hi=127 if k==len(keys)-1 else (root+keys[k+1])//2
        pcm=trim_pcm(ff_pcm(notes[root],sr),sr,sec,fade)
        if len(pcm)<sr//5: continue
        ns=len(smpl)//2;smpl.extend(pcm);smpl.extend(b'\0'*92);n=len(pcm)//2
        si=len(NP['shdr']);NP['shdr'].append([('%s %d'%(name[:12],root)).encode('latin1','replace')[:19].ljust(20,b'\0'),ns,ns+n,ns+n-8,ns+n-2,sr,root,0,0,1,-1])
        NP['ibag'].append(struct.pack('<HH',len(NP['igen']),0))
        NP['igen'].append(struct.pack('<HBB',43,lo,hi))
        NP['igen'].append(struct.pack('<Hh',38,int(1200*math.log2(release))))
        for op,v in extra: NP['igen'].append(struct.pack('<Hh',op,v))
        NP['igen'].append(struct.pack('<HH',54,0))
        NP['igen'].append(struct.pack('<HH',53,si))
    NP['phdr'].append(name.encode('latin1','replace')[:19].ljust(20,b'\0')+struct.pack('<HHHIII',0,0,0,0,0,0))
    NP['pbag'].append(struct.pack('<HH',0,0));NP['pgen'].append(struct.pack('<HH',41,0))
    return NP,smpl
VAR={  # 악기 안의 구역마다 덮어쓸 값 (SF2 generator 번호: 값)
 'warm':{8:7500,9:0},                                   # 저역 통과 약 630Hz — 둥글고 부드럽게
 'mute':{8:8500,9:0,36:int(1200*math.log2(1.1)),37:1000,38:int(1200*math.log2(0.07))},   # 빨리 사그라들고(뮤트), 조금 어둡게
}
def add_variant(NP,kind,suffix):
    """첫 프리셋(과 그 악기들)을 복사해 값만 바꾼 프리셋을 뒤에 붙인다. 샘플은 같이 쓴다"""
    ov=VAR[kind];nI=len(NP['inst']);clone={}
    ib=[struct.unpack('<H',r[20:22])[0] for r in NP['inst']]+[len(NP['ibag'])]
    bg=[struct.unpack('<HH',r) for r in NP['ibag']]+[(len(NP['igen']),len(NP['imod']))]
    used=set(struct.unpack('<HH',g)[1] for g in NP['pgen'][:(struct.unpack('<HH',NP['pbag'][struct.unpack('<H',NP['phdr'][1][24:26])[0]])[0] if len(NP['phdr'])>1 else len(NP['pgen']))] if struct.unpack('<HH',g)[0]==41)
    for ii in sorted(used):
        clone[ii]=len(NP['inst']);NP['inst'].append((NP['inst'][ii][:14].rstrip(b'\0')+b' '+kind.encode())[:19].ljust(20,b'\0')+struct.pack('<H',len(NP['ibag'])))
        for bi in range(ib[ii],ib[ii+1]):
            gs=NP['igen'][bg[bi][0]:bg[bi+1][0]];ms=NP['imod'][bg[bi][1]:bg[bi+1][1]]
            NP['ibag'].append(struct.pack('<HH',len(NP['igen']),len(NP['imod'])))
            for m in ms: NP['imod'].append(m)
            ops=[struct.unpack('<HH',g) for g in gs];has=any(o==53 for o,_ in ops)
            head=[g for g,(o,_) in zip(gs,ops) if o in(43,44)];tail=[g for g,(o,_) in zip(gs,ops) if o==53]
            mid=[g for g,(o,_) in zip(gs,ops) if o not in(43,44,53) and o not in ov]
            new=[struct.pack('<Hh',o,v) for o,v in ov.items()] if has else []
            for g in head+mid+new+tail: NP['igen'].append(g)
    # 프리셋 복사
    p0=NP['phdr'][0];pb=[struct.unpack('<HH',r) for r in NP['pbag']]+[(len(NP['pgen']),len(NP['pmod']))]
    b0=struct.unpack('<H',p0[24:26])[0];b1=struct.unpack('<H',NP['phdr'][1][24:26])[0] if len(NP['phdr'])>1 else len(NP['pbag'])
    nm=(p0[:20].rstrip(b'\0')[:13]+b' '+suffix.encode())[:19].ljust(20,b'\0')
    NP['phdr'].append(nm+struct.pack('<HHHIII',0,0,len(NP['pbag']),0,0,0))
    for bi in range(b0,b1):
        gs=NP['pgen'][pb[bi][0]:pb[bi+1][0]];ms=NP['pmod'][pb[bi][1]:pb[bi+1][1]]
        NP['pbag'].append(struct.pack('<HH',len(NP['pgen']),len(NP['pmod'])))
        for m in ms: NP['pmod'].append(m)
        for g in gs:
            op,amt=struct.unpack('<HH',g)
            if op==41: amt=clone[amt]
            NP['pgen'].append(struct.pack('<HH',op,amt))
def set_numbers(NP,bank):
    for k,r in enumerate(NP['phdr']):
        NP['phdr'][k]=r[:20]+struct.pack('<HH',32+k,bank)+r[24:]
def to_sf3(NP,smpl,q):
    out=bytearray()
    for s in NP['shdr']:
        st,en,sl,el,rate=s[1],s[2],s[3],s[4],s[5]
        pcm=bytes(smpl[st*2:en*2])
        if en-st<12000:
            # 짧은 샘플(한 주기를 되풀이하는 신스 파형 등)은 줄이지 않고 그대로: Vorbis 로 줄이면 파형과 되풀이 이음매가 망가진다
            if len(out)&1: out.extend(b'\0')
            b0=len(out)//2;out.extend(pcm);out.extend(b'\0'*92)
            s[1],s[2],s[3],s[4]=b0,b0+(en-st),b0+(sl-st),b0+(el-st);s[9]=s[9]&~16
            continue
        ogg=subprocess.run(['ffmpeg','-v','error','-f','s16le','-ar',str(rate),'-ac','1','-i','-','-c:a','libvorbis','-q:a',str(q),'-f','ogg','-'],input=pcm,capture_output=True).stdout
        assert ogg[:4]==b'OggS',s[0]
        b0=len(out);out.extend(ogg)
        s[1],s[2],s[3],s[4]=b0,len(out),sl-st,el-st;s[9]=s[9]|16
    return bytes(out)
def seconds(NP):
    return sum((s[2]-s[1])/s[5] for s in NP['shdr'])
def write(NP,smpl,path,q=3,title=b'Sooho Bass'):
    sf3=to_sf3(NP,smpl,q)
    if len(sf3)&1: sf3+=b'\0'      # alphaTab 은 홀수 길이 조각 뒤의 채움 바이트를 건너뛰지 않는다 → 샘플 조각을 짝수 길이로 (홀수면 프리셋을 못 읽어 소리가 안 났다)
    sf2lib.write(NP,sf3,path,name=title);return os.path.getsize(path)

def gain_preset(NP,pi,db):
    """프리셋 pi 가 쓰는 악기의 모든 구역에 소리 크기(dB)를 더한다 (initialAttenuation 을 그만큼 줄임 — alphaTab 은 음수도 받아 키운다)"""
    if abs(db)<0.5: return
    pb=[struct.unpack('<HH',r) for r in NP['pbag']]+[(len(NP['pgen']),len(NP['pmod']))]
    b0=struct.unpack('<H',NP['phdr'][pi][24:26])[0];b1=struct.unpack('<H',NP['phdr'][pi+1][24:26])[0] if pi+1<len(NP['phdr']) else len(NP['pbag'])
    insts=set(struct.unpack('<HH',g)[1] for bi in range(b0,b1) for g in NP['pgen'][pb[bi][0]:pb[bi+1][0]] if struct.unpack('<HH',g)[0]==41)
    ib=[struct.unpack('<H',r[20:22])[0] for r in NP['inst']]+[len(NP['ibag'])]
    # 뒤에서부터 고친다(끼워 넣으면 뒤 번호가 밀리므로 구역 시작 번호를 함께 민다)
    for ii in sorted(insts,reverse=True):
        for bi in range(ib[ii+1]-1,ib[ii]-1,-1):
            g0=struct.unpack('<HH',NP['ibag'][bi])[0];g1=struct.unpack('<HH',NP['ibag'][bi+1])[0] if bi+1<len(NP['ibag']) else len(NP['igen'])
            ops=[struct.unpack('<Hh',g) for g in NP['igen'][g0:g1]]
            if not any(o==53 for o,_ in ops): continue
            k=next((j for j,(o,_) in enumerate(ops) if o==48),None)
            if k is not None: NP['igen'][g0+k]=struct.pack('<Hh',48,int(ops[k][1]-db*10))
            else:
                at=g0+next(j for j,(o,_) in enumerate(ops) if o==53);NP['igen'].insert(at,struct.pack('<Hh',48,int(-db*10)))
                for b2 in range(bi+1,len(NP['ibag'])):
                    a,m=struct.unpack('<HH',NP['ibag'][b2]);NP['ibag'][b2]=struct.pack('<HH',a+1,m)
