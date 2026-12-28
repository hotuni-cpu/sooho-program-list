# 여러 편을 한 장으로: 편마다 12칸
import sys,eng,importlib,numpy as np; from PIL import Image
n=sys.argv[1]; eng.load('e'+n); eng.draw_setup(); P=[p['t1']-1.6 for p in eng.PH]+[b['t1']-.6 for b in eng.BRD]+[l[1]-.5 for l in eng.LST]+[g[1]-.5 for g in eng.GRF]; P=sorted(P)[:15]+[eng.BIG[0][0]+1]
P=sorted(P); S=Image.new('RGB',(4*480,(len(P)+3)//4*270))
for i,t in enumerate(P): eng.clips.clear(); S.paste(Image.fromarray(eng.frame(t)[:,:,[2,1,0]]).resize((480,270)),(i%4*480,i//4*270))
S.save(f's{n}.png')
