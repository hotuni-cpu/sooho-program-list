# 작은 SF2 읽기/쓰기: 고른 프리셋(뱅크, 번호)만 떼어 새 SF2 로 만든다
import struct,sys
def chunks(b,off,end):
    out=[]
    while off<end:
        cid=b[off:off+4].decode('latin1');sz=struct.unpack('<I',b[off+4:off+8])[0];out.append((cid,off+8,sz));off+=8+sz+(sz&1)
    return out
def read(path):
    b=open(path,'rb').read();assert b[:4]==b'RIFF' and b[8:12]==b'sfbk'
    top=chunks(b,12,len(b));D={}
    for cid,o,sz in top:
        if cid=='LIST':
            t=b[o:o+4].decode();
            for c2,o2,s2 in chunks(b,o+4,o+sz): D[t+'/'+c2]=b[o2:o2+s2]
    return D
def recs(data,n): return [data[i:i+n] for i in range(0,len(data),n)]
def parse(D):
    P=dict(phdr=recs(D['pdta/phdr'],38),pbag=recs(D['pdta/pbag'],4),pmod=recs(D['pdta/pmod'],10),pgen=recs(D['pdta/pgen'],4),
           inst=recs(D['pdta/inst'],22),ibag=recs(D['pdta/ibag'],4),imod=recs(D['pdta/imod'],10),igen=recs(D['pdta/igen'],4),shdr=recs(D['pdta/shdr'],46))
    P['smpl']=D['sdta/smpl'];return P
def presets(P):
    out=[]
    for i,r in enumerate(P['phdr'][:-1]):
        name=r[:20].split(b'\0')[0].decode('latin1');pre,bank,bag=struct.unpack('<HHH',r[20:26]);out.append((i,name,pre,bank,bag))
    return out
def zones(bags,i,gens,mods):
    g0,m0=struct.unpack('<HH',bags[i]);g1,m1=struct.unpack('<HH',bags[i+1]);return gens[g0:g1],mods[m0:m1]
def extract(P,want,rename=None,newbank=None,newprog=None):
    """want: [(bank,prog)] → 새 SF2 바이트. rename: {(bank,prog): name}, 번호를 바꿔 넣을 수도"""
    ph=presets(P);sel=[p for p in ph if (p[3],p[2]) in want]
    inst_map={};samp_map={};NP=dict(phdr=[],pbag=[],pmod=[],pgen=[],inst=[],ibag=[],imod=[],igen=[],shdr=[]);smpl=bytearray()
    def add_sample(si):
        if si in samp_map: return samp_map[si]
        r=P['shdr'][si];name=r[:20];st,en,sl,el,rate=struct.unpack('<IIIII',r[20:40]);pitch,corr=r[40],r[41];link,typ=struct.unpack('<HH',r[42:46])
        data=P['smpl'][st*2:en*2];ns=len(smpl)//2;smpl.extend(data);smpl.extend(b'\0'*92)
        idx=len(NP['shdr']);samp_map[si]=idx
        NP['shdr'].append([name,ns,ns+(en-st),ns+(sl-st),ns+(el-st),rate,pitch,corr,link,typ,si]);return idx
    def add_inst(ii):
        if ii in inst_map: return inst_map[ii]
        r=P['inst'][ii];name=r[:20];bag0=struct.unpack('<H',r[20:22])[0];bag1=struct.unpack('<H',P['inst'][ii+1][20:22])[0]
        idx=len(NP['inst']);inst_map[ii]=idx;NP['inst'].append(name+struct.pack('<H',len(NP['ibag'])))
        for bi in range(bag0,bag1):
            gs,ms=zones(P['ibag'],bi,P['igen'],P['imod']);NP['ibag'].append(struct.pack('<HH',len(NP['igen']),len(NP['imod'])))
            for m in ms: NP['imod'].append(m)
            for g in gs:
                op,amt=struct.unpack('<HH',g)
                if op==53: amt=add_sample(amt)
                NP['igen'].append(struct.pack('<HH',op,amt))
        return idx
    for (i,name,pre,bank,bag) in sel:
        bag1=struct.unpack('<H',P['phdr'][i+1][24:26])[0];key=(bank,pre)
        nm=(rename or {}).get(key,name).encode('latin1')[:19].ljust(20,b'\0')
        nb=(newbank or {}).get(key,bank);npg=(newprog or {}).get(key,pre)
        NP['phdr'].append(nm+struct.pack('<HHHIII',npg,nb,len(NP['pbag']),0,0,0))
        for bi in range(bag,bag1):
            gs,ms=zones(P['pbag'],bi,P['pgen'],P['pmod']);NP['pbag'].append(struct.pack('<HH',len(NP['pgen']),len(NP['pmod'])))
            for m in ms: NP['pmod'].append(m)
            for g in gs:
                op,amt=struct.unpack('<HH',g)
                if op==41: amt=add_inst(amt)
                NP['pgen'].append(struct.pack('<HH',op,amt))
    # 짝 샘플(stereo link) 번호 고치기: 짝이 안 따라왔으면 mono 로
    for s in NP['shdr']:
        typ=s[9];link=s[8]
        if typ in (2,4,8):
            if link in samp_map: s[8]=samp_map[link]
            else: s[8]=0;s[9]=1
    return NP,bytes(smpl)
def write(NP,smpl,path,name=b'Sooho Real Basses'):
    def ck(cid,data): return cid.encode()+struct.pack('<I',len(data))+data+(b'\0' if len(data)&1 else b'')
    def lst(t,kids): body=t.encode()+b''.join(kids);return ck('LIST',body)
    info=lst('INFO',[ck('ifil',struct.pack('<HH',2,1)),ck('isng',b'EMU8000\0'),ck('INAM',name.ljust(32,b'\0'))])
    sdta=lst('sdta',[ck('smpl',smpl)])
    phdr=b''.join(NP['phdr'])+b'EOP'.ljust(20,b'\0')+struct.pack('<HHHIII',0,0,len(NP['pbag']),0,0,0)
    pbag=b''.join(NP['pbag'])+struct.pack('<HH',len(NP['pgen']),len(NP['pmod']))
    pmod=b''.join(NP['pmod'])+b'\0'*10;pgen=b''.join(NP['pgen'])+b'\0'*4
    inst=b''.join(NP['inst'])+b'EOI'.ljust(20,b'\0')+struct.pack('<H',len(NP['ibag']))
    ibag=b''.join(NP['ibag'])+struct.pack('<HH',len(NP['igen']),len(NP['imod']))
    imod=b''.join(NP['imod'])+b'\0'*10;igen=b''.join(NP['igen'])+b'\0'*4
    shdr=b''.join(s[0]+struct.pack('<IIIII',*s[1:6])+bytes([s[6],s[7]&255])+struct.pack('<HH',s[8],s[9]) for s in NP['shdr'])+b'EOS'.ljust(46,b'\0')
    pdta=lst('pdta',[ck(c,d) for c,d in [('phdr',phdr),('pbag',pbag),('pmod',pmod),('pgen',pgen),('inst',inst),('ibag',ibag),('imod',imod),('igen',igen),('shdr',shdr)]])
    body=b'sfbk'+info+sdta+pdta;open(path,'wb').write(b'RIFF'+struct.pack('<I',len(body))+body)
if __name__=='__main__':
    P=parse(read(sys.argv[1]))
    for p in presets(P):
        if p[3]==0 and 32<=p[2]<=39 or (p[3]!=0 and p[3]<128 and 32<=p[2]<=39): print(p)
