# SF2/SF3 읽기 보조: 프리셋 하나를 PCM 으로 풀어 (zones, samples) 로 돌려준다
import struct,subprocess,sys,os
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
import sf2lib
def read_any(path):
    b=open(path,'rb').read();D={}
    def walk(off,end,pre):
        while off+8<=end:
            cid=b[off:off+4];sz=struct.unpack('<I',b[off+4:off+8])[0]
            if cid==b'LIST':
                t=b[off+8:off+12].decode();walk(off+12,off+8+sz,t+'/')
            else: D[pre+cid.decode('latin1')]=b[off+8:off+8+sz]
            off+=8+sz
            if off<end and sz&1 and b[off:off+1]==b'\0' : off+=1
    walk(12,len(b),'')
    return D
def load(path):
    D=read_any(path);P=sf2lib.parse(D);return P
def bass_presets(P):
    return [p for p in sf2lib.presets(P) if p[3]<120 and (32<=p[2]<=39 or p[2] in(43,87))]
