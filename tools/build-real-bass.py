import sys,struct,subprocess,os,math
# 실제 녹음 베이스 SF3 만들기 (bass-real/README.txt 참고). 사용: python3 tools/build-real-bass.py out.sf2 out.sf3 <받은 패키지들을 푼 폴더>/
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));from sf2lib import *
R=sys.argv[3] if len(sys.argv)>3 else './realbass/'
P=parse(read(R+'x-generaluser-1.47.1/package/GeneralUser.sf2'))
want=[(0,32),(0,33),(0,34),(0,35),(0,36),(0,37)]
# GU 핑거(0,33)는 뱅크 5 번 33 으로 옮기고, 뱅크 0 의 33 자리는 실제 녹음 일렉 베이스가 맡는다
NP,smpl=extract(P,want,rename={(0,32):'Acoustic Bass (GU)',(0,33):'Finger Bass 2 (GU)',(0,34):'Pick Bass (GU)',(0,35):'Fretless (GU)',(0,36):'Slap Bass 1 (GU)',(0,37):'Slap Bass 2 (GU)'},newbank={(0,33):5})
smpl=bytearray(smpl)
NOTE={'C':0,'Cs':1,'D':2,'Ds':3,'E':4,'F':5,'Fs':6,'G':7,'Gs':8,'A':9,'As':10,'B':11}
def midi(n):
    import re;m=re.match(r'([A-G]s?)(\d)',n);return 12*(int(m.group(2))+1)+NOTE[m.group(1)]
def decode(path,sr,sec,fade):
    raw=subprocess.run(['ffmpeg','-v','error','-i',path,'-ac','1','-ar',str(sr),'-f','s16le','-'],capture_output=True).stdout
    a=list(struct.unpack('<%dh'%(len(raw)//2),raw))
    st=next((i for i,x in enumerate(a) if abs(x)>300),0); st=max(0,st-int(sr*0.003)); a=a[st:st+int(sr*sec)]
    n=len(a);f=int(sr*fade)
    for i in range(min(f,n)): a[n-1-i]=int(a[n-1-i]*i/f)
    pk=max(1,max(abs(x) for x in a));g=min(4.0,0.89*32767/pk); a=[max(-32767,min(32767,int(x*g))) for x in a]
    return struct.pack('<%dh'%len(a),*a)
def add_preset(name,bank,prog,folder,sr,sec,fade,release_s):
    files=sorted([f for f in os.listdir(folder) if f.endswith('.mp3')],key=lambda f:midi(f[:-4]))
    keys=[midi(f[:-4]) for f in files]
    ib=len(NP['inst']);NP['inst'].append(name.encode()[:19].ljust(20,b'\0')+struct.pack('<H',len(NP['ibag'])))
    for k,(f,root) in enumerate(zip(files,keys)):
        lo=0 if k==0 else (keys[k-1]+root)//2+1; hi=127 if k==len(keys)-1 else (root+keys[k+1])//2
        pcm=decode(os.path.join(folder,f),sr,sec,fade);ns=len(smpl)//2;smpl.extend(pcm);smpl.extend(b'\0'*92);n=len(pcm)//2
        si=len(NP['shdr']);NP['shdr'].append([(name[:12]+f[:-4]).encode()[:19].ljust(20,b'\0'),ns,ns+n,ns+n-8,ns+n-2,sr,root,0,0,1,-1])
        NP['ibag'].append(struct.pack('<HH',len(NP['igen']),len(NP['imod'])))
        NP['igen'].append(struct.pack('<HBB',43,lo,hi))
        NP['igen'].append(struct.pack('<Hh',38,int(1200*math.log2(release_s))))
        NP['igen'].append(struct.pack('<HH',54,0))
        NP['igen'].append(struct.pack('<HH',53,si))
    NP['phdr'].append(name.encode()[:19].ljust(20,b'\0')+struct.pack('<HHHIII',prog,bank,len(NP['pbag']),0,0,0))
    NP['pbag'].append(struct.pack('<HH',len(NP['pgen']),len(NP['pmod'])));NP['pgen'].append(struct.pack('<HH',41,ib))
add_preset('Electric Bass (rec)',0,33,R+'x-tonejs-instrument-bass-electric-mp3-1.1.2/package',24000,6.0,1.0,0.25)
add_preset('Contrabass Arco',5,32,R+'x-tonejs-instrument-contrabass-mp3-1.1.2/package',24000,5.0,0.8,0.35)
write(NP,bytes(smpl),sys.argv[1])
print('presets',len(NP['phdr']),'samples',len(NP['shdr']),'bytes',os.path.getsize(sys.argv[1]))
# ---- SF3: 샘플마다 Ogg Vorbis 로 줄인다 (alphaTab 이 읽을 수 있음: sampleType 에 16)
def to_sf3(NP,smpl,q):
    out=bytearray()
    for s in NP['shdr']:
        st,en,sl,el,rate=s[1],s[2],s[3],s[4],s[5]
        pcm=bytes(smpl[st*2:en*2])
        ogg=subprocess.run(['ffmpeg','-v','error','-f','s16le','-ar',str(rate),'-ac','1','-i','-','-c:a','libvorbis','-q:a',str(q),'-f','ogg','-'],input=pcm,capture_output=True).stdout
        assert ogg[:4]==b'OggS',s[0]
        b0=len(out);out.extend(ogg)
        s[1],s[2],s[3],s[4]=b0,len(out),sl-st,el-st;s[9]=s[9]|16
    return bytes(out)
sf3=to_sf3(NP,smpl,5);write(NP,sf3,sys.argv[2])
print('sf3 bytes',os.path.getsize(sys.argv[2]))
