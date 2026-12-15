import subprocess,sys,os,re,json
import fetch as F
SETS={ # id: (repo dir, github repo, 정규식(note, vl, rr))
 'emily':('src_karoryfer.emilyguitar','sfzinstruments/karoryfer.emilyguitar',r'^notes/([a-g]b?\d)_(f)_rr(\d)\.wav$'),
 'shiny-el':('src_karoryfer.shinyguitar','sfzinstruments/karoryfer.shinyguitar',r'^Samples/electric/([a-g]b?\d)_vl(4)_rr(\d)_\d\.wav$'),
 'shiny-ac':('src_karoryfer.shinyguitar','sfzinstruments/karoryfer.shinyguitar',r'^Samples/acoustic/([a-g]b?\d)_vl(4)_rr(\d)_\d\.wav$'),
 'green-tw':('src_karoryfer.black-and-green-guitars','sfzinstruments/karoryfer.black-and-green-guitars',r'^Samples/green/ord/twang_([a-g]b?\d)_(f)_rr(\d)\.wav$'),
 'black-tw':('src_karoryfer.black-and-green-guitars','sfzinstruments/karoryfer.black-and-green-guitars',r'^Samples/black/ord/twang_([a-g]b?\d)_(f)_rr(\d)\.wav$'),
 'green-st':('src_karoryfer.black-and-green-guitars','sfzinstruments/karoryfer.black-and-green-guitars',r'^Samples/green/stac/staccato_([a-g]b?\d)_(r)r(\d)\.wav$'),
 'black-st':('src_karoryfer.black-and-green-guitars','sfzinstruments/karoryfer.black-and-green-guitars',r'^Samples/black/stac/staccato_([a-g]b?\d)_(r)r(\d)\.wav$'),
 'disc-steel':('src_Discord-SFZ-GM-Bank','sfzinstruments/Discord-SFZ-GM-Bank',r'^Discord GM/Melodic/026-Acoustic Guitar \(steel\)/MartinGM2_(\d+)_+[A-G]b?\d_(1)()\.wav$'),
}
os.makedirs('sfz',exist_ok=True);jobs=[];man={}
for sid,(d,repo,rx) in SETS.items():
    names=F.ls(d);h=F.sha(d);c={}
    for n in names:
        m=re.match(rx,n)
        if not m: continue
        k=int(m.group(1)) if m.group(1).isdigit() else F.nm(m.group(1))
        if k is None: continue
        c.setdefault(k,[]).append((m.group(3),n))
    if not c: print(sid,'없음',[n for n in names if n.lower().endswith('.wav')][:4]);continue
    keys=sorted(c);sel=[];last=-99
    for k in keys:
        if k-last<3 and k!=keys[-1]: continue
        sel.append((k,sorted(c[k])[0][1]));last=k
    man[sid]=[];print(sid,'음',len(keys),'→',len(sel),[k for k,_ in sel])
    for k,n in sel:
        out='sfz/%s.%d.wav'%(sid,k);man[sid].append([k,out])
        if not os.path.exists(out) or os.path.getsize(out)<1000: jobs.append((out,'https://raw.githubusercontent.com/%s/%s/%s'%(repo,h,n.replace(' ','%20').replace('#','%23').replace('(','%28').replace(')','%29'))))
json.dump(man,open('sfz/manifest.json','w'))
ps=[]
for out,u in jobs:
    ps.append(subprocess.Popen(['curl','-sS','-L','-m','240','-o',out,u]))
    if len(ps)>=8:
        for p in ps: p.wait()
        ps=[]
for p in ps: p.wait()
print('받음',len(jobs))
