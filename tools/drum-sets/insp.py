import sys,struct,base64
sys.path.insert(0,'/home/claude/sooho-program-list/tools')
import sf2lib as L
def load(p):
    if p.endswith('.txt'): open('/tmp/x.sf2','wb').write(base64.b64decode(open(p).read()));p='/tmp/x.sf2'
    return L.parse(L.read(p))
def zs(P,bags,i0,i1,g,m):
    return [[struct.unpack('<HH',x) for x in L.zones(P[bags],b,P[g],P[m])[0]] for b in range(i0,i1)]
if __name__=='__main__':
    P=load(sys.argv[1]);pr=L.presets(P)
    if len(sys.argv)<3:
        for p in pr: 
            if p[3]>=120: print(p)
        print(len(pr));sys.exit()
    for p in pr[:3]:
        print(p); b1=struct.unpack('<H',P['phdr'][p[0]+1][24:26])[0]
        for z in zs(P,'pbag',p[4],b1,'pgen','pmod'): print(' P',z)
    for i in range(len(P['inst'])-1):
        a=struct.unpack('<H',P['inst'][i][20:22])[0];b=struct.unpack('<H',P['inst'][i+1][20:22])[0]
        print('I',P['inst'][i][:20].split(b'\0')[0],b-a)
        for z in zs(P,'ibag',a,b,'igen','imod')[:70]: print('  ',z)
    for s in P['shdr'][:6]: print(s[:20],struct.unpack('<IIIII',s[20:40]),s[40],s[41],struct.unpack('<HH',s[42:46]))
