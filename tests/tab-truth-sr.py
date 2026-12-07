import numpy as np, json, sys, glob, os
from PIL import Image
man=json.load(open('sr-model-src/gen.json')); buf=np.fromfile('sr-model-src/gen.bin',dtype=np.float16)
L=[]; cur=None
for m in man:
    n=int(np.prod(m['s'])); t=buf[m['o']//2:m['o']//2+n].astype(np.float32).reshape(m['s'])
    if len(m['s'])==4: cur={'w':t}; L.append(cur)
    elif m['k'].endswith('bias'): cur['b']=t
    else: L.append({'a':t})
def conv(x,w,b):
    H,W,C=x.shape; p=np.pad(x,((1,1),(1,1),(0,0)))
    cols=np.concatenate([p[i:i+H,j:j+W,:] for i in range(3) for j in range(3)],axis=2).reshape(H*W,9*C)
    return (cols@w.reshape(9*C,-1)+b).reshape(H,W,-1)
def sr(img):
    x=np.asarray(img.convert('RGB'),dtype=np.float32)/255; y=x
    for l in L:
        y=conv(y,l['w'],l['b']) if 'w' in l else np.where(y>0,y,y*l['a'])
    H,W,_=x.shape; y=y.reshape(H,W,3,4,4).transpose(0,3,1,4,2).reshape(H*4,W*4,3)
    y=y+np.repeat(np.repeat(x,4,0),4,1)
    return Image.fromarray((np.clip(y,0,1)*255).round().astype(np.uint8))
for f in sorted(glob.glob('cap/sys*.ppm')):
    im=Image.open(f).convert('RGB'); n=os.path.basename(f)[:-4]
    im.save('v_raw/'+n+'.png'); im.resize((im.width*4,im.height*4),Image.BICUBIC).save('v_bic/'+n+'.png'); sr(im).save('v_ai/'+n+'.png')
print('ok')
