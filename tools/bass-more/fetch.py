import subprocess,sys,os,re,json
NOTE={'c':0,'d':2,'e':4,'f':5,'g':7,'a':9,'b':11}
def nm(s):
    m=re.match(r'^([a-gA-G])([b#s]?)(-?\d)$',s)
    if not m: return None
    v=NOTE[m.group(1).lower()]+{'b':-1,'#':1,'s':1,'':0}[m.group(2)];return 12*(int(m.group(3))+1)+v
def ls(d): return subprocess.run(['git','ls-tree','-r','--name-only','HEAD'],cwd=d,capture_output=True,text=True).stdout.split('\n')
def sha(d): return subprocess.run(['git','rev-parse','HEAD'],cwd=d,capture_output=True,text=True).stdout.strip()
SETS={ # id: (repo dir, github repo, 정규식(note, vl, rr), 고를 vl('top' | 'top-1'))
 'pasta-spag':('src_karoryfer.pastabass','sfzinstruments/karoryfer.pastabass',r'^samples/spaghetti/([a-g]b?\d)_vl(\d)_rr(\d)\.wav$','top'),
 'pasta-ling':('src_karoryfer.pastabass','sfzinstruments/karoryfer.pastabass',r'^samples/linguine/([a-g]b?\d)_vl(\d)_rr(\d)\.wav$','top'),
 'pasta-tagl':('src_karoryfer.pastabass','sfzinstruments/karoryfer.pastabass',r'^samples/tagliatelle/([a-g]b?\d)_vl(\d)_rr(\d)\.wav$','top'),
 'pasta-fetu':('src_karoryfer.pastabass','sfzinstruments/karoryfer.pastabass',r'^samples/fetuccine/([a-g]b?\d)_vl(\d)_rr(\d)\.wav$','top'),
 'growl-sus':('src_karoryfer.growlybass','sfzinstruments/karoryfer.growlybass',r'^sustain/([a-g]b?\d)_(f)_rr(\d)\.wav$','top'),
 'growl-stac':('src_karoryfer.growlybass','sfzinstruments/karoryfer.growlybass',r'^staccato/([a-g]b?\d)_(s)taccato_rr(\d)\.wav$','top'),
 'meat-pizz':('src_karoryfer.meatbass','sfzinstruments/karoryfer.meatbass',r'^Samples/pizz/([a-g]b?\d)_vl(\d)_rr(\d)\.wav$','top'),
 'meat-arco':('src_karoryfer.meatbass','sfzinstruments/karoryfer.meatbass',r'^Samples/arco/([a-g]b?\d)_vl(\d)_(d)own\.wav$','top-1'),
 'smol-pizz':('src_dsmolken.double-bass','sfzinstruments/dsmolken.double-bass',r'^pizz/pizz_([a-g]b?\d)_(f)([a-d])\.wav$','top'),
 'smol-arco':('src_dsmolken.double-bass','sfzinstruments/dsmolken.double-bass',r'^arco/arco_([a-g]b?\d)_(f)_(d)own\.wav$','top'),
 'vsco-pizz':('src_VSCO-2-CE','sgossner/VSCO-2-CE',r'^Strings/Solo Contrabass/Pizz/BKCtbss_Pizz_([A-G]#?\d)_v(\d)_rr(\d)\.wav$','top'),
 'vsco-arco':('src_VSCO-2-CE','sgossner/VSCO-2-CE',r'^Strings/Solo Contrabass/SusVib/BKCtbss_SusVib_([A-G]#?\d)_v(\d)_rr(\d)\.wav$','top'),
}
if __name__=='__main__':
    os.makedirs('sfz',exist_ok=True);jobs=[];man={}
    for sid,(d,repo,rx,pick) in SETS.items():
        names=ls(d);h=sha(d);c={}
        for n in names:
            m=re.match(rx,n)
            if not m: continue
            k=nm(m.group(1));
            if k is None: continue
            c.setdefault(k,[]).append((m.group(2),m.group(3),n))
        if not c: print(sid,'없음',[n for n in names if n.lower().endswith('.wav')][:5]);continue
        vls=sorted(set(v for L in c.values() for v,_,_ in L));want=vls[-1] if pick=='top' or len(vls)<4 else vls[-2]
        keys=sorted(c);sel=[];last=-99
        for k in keys:
            if k-last<3 and k!=keys[-1]: continue
            L=sorted(c[k],key=lambda t:(t[0]!=want,abs(ord(t[0][0])-ord(want[0])),t[1]));sel.append((k,L[0][2]));last=k
        man[sid]=[];print(sid,'음',len(keys),'→',len(sel),'vl',vls,'고름',want,[k for k,_ in sel])
        for k,n in sel:
            out='sfz/%s.%d.wav'%(sid,k);man[sid].append([k,out])
            if not os.path.exists(out) or os.path.getsize(out)<1000: jobs.append((out,'https://raw.githubusercontent.com/%s/%s/%s'%(repo,h,n.replace(' ','%20').replace('#','%23'))))
    json.dump(man,open('sfz/manifest.json','w'))
    ps=[]
    for out,u in jobs:
        ps.append(subprocess.Popen(['curl','-sS','-m','180','-o',out,u]))
        if len(ps)>=12:
            for p in ps: p.wait()
            ps=[]
    for p in ps: p.wait()
    print('받음',len(jobs))
