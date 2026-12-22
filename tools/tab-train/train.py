"""guitar-tab-omr 를 우리 악보 모양으로 더 가르친다. 그림은 그때그때 만들어 쓰고, 끊겨도 저장한 곳부터 잇는다.
python train.py --omr <guitar-tab-omr 저장소> --base best.pt --out <저장 폴더> --samples 150000"""
import argparse, json, os, sys, time, math, re, torch, torch.nn.functional as F
from torch.utils.data import IterableDataset, DataLoader, get_worker_info
import numpy as np
import tabgen
p = argparse.ArgumentParser(); A = p.add_argument
A('--omr', required=True); A('--base', required=True); A('--out', required=True); A('--samples', type=int, default=150000); A('--batch', type=int, default=24)
A('--lr', type=float, default=2e-4); A('--enc_lr', type=float, default=4e-5); A('--save', type=int, default=6000); A('--workers', type=int, default=os.cpu_count() or 2); A('--val', type=int, default=96); A('--freeze', type=int, default=0)
a = p.parse_args(); sys.path.insert(0, os.path.join(a.omr, 'scripts'))
from guitar_omr_eval import create_model
os.makedirs(a.out, exist_ok=True); last = os.path.join(a.out, 'last.pt'); dev = 'cuda' if torch.cuda.is_available() else 'cpu'
base = torch.load(a.base, map_location='cpu', weights_only=True); V = base['vocab']; inv = {int(i): t for t, i in V.items()}; cfg = base['config']
PAD, BOS, EOS = V['<PAD>'], V['<BOS>'], V['<EOS>']
m = create_model(cfg['args'], V, cfg); m.load_state_dict(base['model']); done = 0; hist = []; best = 9
state = torch.load(last, map_location='cpu', weights_only=True) if os.path.exists(last) else None
if state: m.load_state_dict(state['model']); done = state['done']; hist = state['hist']; best = state['best']; print('이어서 시작:', done, '장', flush=True)
if a.freeze >= a.samples: [q.requires_grad_(False) for n, q in m.named_parameters() if n.startswith('encoder.backbone')]
m.to(dev); b2id = cfg['branchVocab']['tokenIdToBranchId']; b2id = torch.tensor([int(b2id[i]) if isinstance(b2id, list) else int(b2id[str(i)]) for i in range(len(V))], device=dev)
enc = [q for n, q in m.named_parameters() if n.startswith('encoder.backbone')]; rest = [q for n, q in m.named_parameters() if not n.startswith('encoder.backbone')]
opt = torch.optim.AdamW([{'params': enc, 'lr': a.enc_lr}, {'params': rest, 'lr': a.lr}], weight_decay=.01); lr0 = [g['lr'] for g in opt.param_groups]
if state: opt.load_state_dict(state['opt'])
scaler = torch.amp.GradScaler('cuda', enabled=dev == 'cuda')
def ten(im): return torch.from_numpy(1 - np.asarray(im, np.float32) / 255)[None]
class Gen(IterableDataset):
    def __init__(s, start): s.start = start
    def __iter__(s):
        w = get_worker_info(); k, n = (w.id, w.num_workers) if w else (0, 1); i = 10_000_000 + s.start + k
        while True:
            try:
                im, t = tabgen.sample(i); ids = [V.get(x, -1) for x in t]
                if -1 not in ids: yield ten(im), [BOS, *ids, EOS]
            except Exception as e: print('건너뜀', i, e, flush=True)
            i += n
def col(b):
    L = max(len(t) for _, t in b); y = torch.full((len(b), L), PAD)
    for i, (_, t) in enumerate(b): y[i, :len(t)] = torch.tensor(t)
    return torch.stack([x for x, _ in b]), y
def edit(x, y):
    D = list(range(len(y) + 1))
    for i, u in enumerate(x, 1):
        q = D[:]; D[0] = i
        for j, v in enumerate(y, 1): D[j] = min(q[j] + 1, D[j - 1] + 1, q[j - 1] + (u != v))
    return D[-1]
@torch.no_grad()
def decode(imgs, n=384):
    """그림은 한 번만 읽고 글자를 차례로 낸다"""
    m.eval(); f = m.encoder.forward; mem = f(imgs); m.encoder.forward = lambda _: mem
    try:
        y = torch.full((len(imgs), 1), BOS, device=imgs.device); end = torch.zeros(len(imgs), dtype=bool, device=imgs.device)
        for _ in range(n - 1):
            q = m(imgs, y)['token'][:, -1].argmax(-1); q[end] = PAD; y = torch.cat([y, q[:, None]], 1); end |= q == EOS
            if end.all(): break
    finally: m.encoder.forward = f
    return [[inv[int(i)] for i in r if int(i) not in (PAD, BOS, EOS)] for r in y]
VAL = [tabgen.sample(i) for i in range(a.val)]
def check():
    e = n = ex = 0
    for i in range(0, a.val, 16):
        q = VAL[i:i + 16]
        with torch.autocast(dev, enabled=dev == 'cuda'): d = decode(torch.stack([ten(x) for x, _ in q]).to(dev))
        for o, (_, t) in zip(d, q): k = edit(o, t); e += k; n += len(t); ex += k == 0
    return e / n, ex / a.val
def save(p, full=True):
    s = {'model': m.state_dict(), 'vocab': V, 'config': cfg, 'done': done, 'hist': hist, 'best': best}
    if full: s['opt'] = opt.state_dict()
    else: s['model'] = {k: v.half() if v.is_floating_point() else v for k, v in s['model'].items()}
    torch.save(s, p + '.tmp'); os.replace(p + '.tmp', p)
if __name__ == '__main__':
    if not done: s, x = check(); hist.append([0, s, x]); print(f'가르치기 전: 틀린 비율 {s:.1%} · 통째로 맞힌 줄 {x:.0%}', flush=True)
    dl = iter(DataLoader(Gen(done), a.batch, collate_fn=col, num_workers=a.workers, prefetch_factor=4 if a.workers else None, pin_memory=dev == 'cuda')); t0 = time.time(); s0 = done; ls = []; nxt = done + a.save
    while done < a.samples:
        x, y = next(dl); x, y = x.to(dev), y.to(dev); m.train(); z = done / a.samples
        for g, l in zip(opt.param_groups, lr0): g['lr'] = l * min(1, (done + a.batch) / 2000) * (.05 + .95 * .5 * (1 + math.cos(math.pi * z)))
        if done < a.freeze: opt.param_groups[0]['lr'] = 0
        inp = y[:, :-1].clone(); sw = torch.rand(inp.shape, device=dev) < .06; sw[:, 0] = False; inp[sw & (inp != PAD)] = torch.randint(4, len(V), (int((sw & (inp != PAD)).sum()),), device=dev)
        with torch.autocast(dev, enabled=dev == 'cuda'):
            o = m(x, inp); tg = y[:, 1:]; k = tg != PAD
            loss = F.cross_entropy(o['token'].float()[k], tg[k]) + .2 * F.cross_entropy(o['branch'].float()[k], b2id[tg[k]])
        opt.zero_grad(set_to_none=True); scaler.scale(loss).backward(); scaler.unscale_(opt); torch.nn.utils.clip_grad_norm_(m.parameters(), 1); scaler.step(opt); scaler.update()
        done += len(x); ls.append(loss.item())
        if len(ls) % 25 == 0: v = (done - s0) / (time.time() - t0); print(f'{done:,}/{a.samples:,}장 · 손실 {np.mean(ls[-25:]):.3f} · 1초에 {v:.1f}장 · 남은 약 {(a.samples - done) / v / 60:.0f}분', flush=True)
        if done >= nxt or done >= a.samples:
            nxt += a.save; s, q = check(); hist.append([done, s, q]); print(f'★ 점검 {done:,}장: 틀린 비율 {s:.1%} · 통째로 맞힌 줄 {q:.0%}', flush=True)
            if s < best: best = s; save(os.path.join(a.out, 'best.pt'), False)
            save(last); json.dump(hist, open(os.path.join(a.out, 'history.json'), 'w'))
    print('끝났습니다. 저장한 곳:', a.out, flush=True)
