"""CPU guitar isolation using becruily/mel-band-roformer-guitar, local audio only."""
import hashlib, math, os, sys
from pathlib import Path
import numpy as np
import torch
import torch.nn.functional as F

SHA = '83472bbf125774af5282d2e0b86df89eaf2dd45e8a4ec8d68e820ebf3e42a83c'
RATE = 44100

def weights(path):
    if hashlib.sha256(path.read_bytes()).hexdigest() != SHA:
        raise ValueError('Unexpected guitar model')
    return {k:v.float() for k,v in torch.load(path, weights_only=True, map_location='cpu').items()}

def bands():
    # Slaney mel support, 60 overlapping bands. Two channels per FFT bin.
    step = np.log(6.4)/27
    mel = np.linspace(0,15+np.log(22.05)/step,62)
    hz = np.where(mel<15,mel*1000/15,1000*np.exp((mel-15)*step))
    hz[0],hz[-1] = -1,22051
    f = np.arange(1025)*RATE/2048
    return [torch.from_numpy(np.where((f>lo)&(f<hi))[0]).long() for lo,hi in zip(hz,hz[2:])]

def norm(x,g):
    return F.normalize(x,dim=-1)*math.sqrt(x.size(-1))*g

def linear(x,w,key):
    return F.linear(x,w[key+'.weight'],w.get(key+'.bias'))

def axis(x,w,p):
    a=p+'.layers.0.0.'
    b=p+'.layers.0.1.net.'
    z=norm(x,w[a+'norm.gamma'])
    q,k,v=linear(z,w,a+'to_qkv').view(*x.shape[:2],3,8,64).permute(2,0,3,1,4)
    angles=torch.outer(torch.arange(x.size(1),dtype=x.dtype),w[a+'rotary_embed.freqs'])
    c,s=angles.cos(),angles.sin()
    def rotate(t):
        r,i=t[...,::2],t[...,1::2]
        return torch.stack((r*c-i*s,i*c+r*s),-1).flatten(-2)
    att=F.scaled_dot_product_attention(rotate(q),rotate(k),v).transpose(1,2)
    gate=linear(z,w,a+'to_gates').sigmoid().unsqueeze(-1)
    x=x+linear((att*gate).flatten(-2),w,a+'to_out.0')
    y=linear(F.gelu(linear(norm(x,w[b+'0.gamma']),w,b+'1')),w,b+'4')
    return norm(x+y,w[p+'.norm.gamma'])

@torch.inference_mode()
def predict(audio,w):
    win=torch.hann_window(2048)
    spec=torch.stft(audio,2048,441,window=win,return_complex=True).permute(2,1,0)
    groups=bands()
    z=torch.view_as_real(spec)
    features=[]
    for n,g in enumerate(groups):
        p=f'band_split.to_features.{n}.'
        a=z.index_select(1,g).flatten(1)
        features.append(linear(norm(a,w[p+'0.gamma']),w,p+'1'))
    x=torch.stack(features,1)
    for layer in range(4):
        x=axis(x.transpose(0,1),w,f'layers.{layer}.0').transpose(0,1)
        x=axis(x,w,f'layers.{layer}.1')
    mask=torch.zeros_like(z)
    count=torch.zeros(1025)
    for n,g in enumerate(groups):
        p=f'mask_estimators.0.to_freqs.{n}.0.'
        y=linear(x[:,n],w,p+'0').tanh()
        y=linear(y,w,p+'2').tanh()
        y=F.glu(linear(y,w,p+'4'),dim=-1).reshape(len(x),-1,2,2)
        mask[:,g]+=y
        count[g]+=1
    out=spec*torch.view_as_complex(mask)/count[None,:,None]
    return torch.istft(out.permute(2,1,0),2048,441,window=win,length=audio.size(1))

def isolate(audio,w,progress=lambda *args:None):
    """Stereo 44.1 kHz, 6 second blocks. Fade overlapping predictions, never the input."""
    n=len(audio)
    if not n:
        raise ValueError('empty input')
    size=RATE*6
    overlap=RATE
    step=size-overlap
    out=np.zeros_like(audio,dtype=np.float32)
    fade=np.linspace(0,1,overlap,dtype=np.float32)[:,None]
    blocks=1+max(0,math.ceil((n-size)/step))
    for i in range(blocks):
        start=step*i
        seg=audio[start:start+size]
        data=torch.from_numpy(seg.astype('float32').T)/32768
        # Preserve context on short clips without adding silence to the returned result.
        if len(seg)<RATE*2:
            data=F.pad(data,(0,RATE*2-len(seg)))
        pred=predict(data,w).numpy().T[:len(seg)]
        if not np.isfinite(pred).all():
            raise ValueError('invalid output')
        if i:
            pred[:overlap]=out[start:start+overlap]*(1-fade)+pred[:overlap]*fade
        out[start:start+len(seg)]=pred
        progress(i+1,blocks)
    return np.rint(out*32768).clip(-32768,32767).astype('<i2')

def main():
    import re
    job=sys.argv[1]
    if not re.fullmatch('[0-9a-f]{32}',job):
        raise ValueError('invalid job')
    root=Path(__file__).resolve().parents[2]
    model=root/'sooho-models'/'becruily_guitar.ckpt'
    jobs=root/'sooho-models'/'jobs'
    tmp=jobs/(job+'.pcm')
    if tmp.stat().st_size%4 or tmp.stat().st_size>RATE*4*1800:
        raise ValueError('invalid PCM size')
    torch.set_num_threads(max(1,min(4,(os.cpu_count() or 2)-1)))
    data=np.memmap(tmp,dtype='<i2',mode='r').reshape(-1,2)
    isolated=isolate(data,weights(model),lambda i,n:print(f'{i}/{n}',flush=True))
    with (jobs/(job+'.out')).open('xb') as f:
        isolated.tofile(f)

if __name__=='__main__':
    main()
