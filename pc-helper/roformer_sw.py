"""BS RoFormer SW 6악기 분리 모델 (PyTorch CPU). 모델이 배운 길이 그대로 588800표본(13.35초)씩 듣는다.

구조는 lucidrains/BS-RoFormer와 ZFTurbo/Music-Source-Separation-Training(둘 다 MIT)의 BSRoformer에서
이 모델이 쓰는 부분만 옮겼다. 원래 코드와 출력이 같은지 대조했다. 가중치 파일은 저장소에 넣지 않는다.
"""
import torch
from torch import nn
import torch.nn.functional as F

N = 588800
STEMS = ('bass', 'drums', 'other', 'vocals', 'guitar', 'piano')
BANDS = (2,) * 24 + (4,) * 12 + (12,) * 8 + (24,) * 8 + (48,) * 8 + (128, 129)
DIM, HEADS, HEAD = 256, 8, 64


class Norm(nn.Module):
    def __init__(self, dim):
        super().__init__()
        self.scale = dim ** .5
        self.gamma = nn.Parameter(torch.ones(dim))

    def forward(self, x):
        return F.normalize(x, dim=-1) * self.scale * self.gamma


class Rotary(nn.Module):
    def __init__(self):
        super().__init__()
        self.freqs = nn.Parameter(torch.zeros(HEAD // 2))

    def forward(self, x):
        at = torch.arange(x.shape[-2], dtype=torch.float32)[:, None] * self.freqs
        a, b = x.unflatten(-1, (HEAD // 2, 2)).unbind(-1)
        c, s = at.cos(), at.sin()
        return torch.stack((a * c - b * s, a * s + b * c), -1).flatten(-2)


class Attention(nn.Module):
    def __init__(self, rotary):
        super().__init__()
        self.rotary_embed = rotary
        self.norm = Norm(DIM)
        self.to_qkv = nn.Linear(DIM, HEADS * HEAD * 3, bias=False)
        self.to_gates = nn.Linear(DIM, HEADS)
        self.to_out = nn.Sequential(nn.Linear(HEADS * HEAD, DIM, bias=False), nn.Identity())

    def forward(self, x):
        x = self.norm(x)
        q, k, v = self.to_qkv(x).unflatten(-1, (3, HEADS, HEAD)).permute(2, 0, 3, 1, 4)
        y = F.scaled_dot_product_attention(self.rotary_embed(q), self.rotary_embed(k), v)
        y = y * self.to_gates(x).transpose(1, 2)[..., None].sigmoid()
        return self.to_out(y.transpose(1, 2).flatten(2))


class Feed(nn.Module):
    def __init__(self):
        super().__init__()
        self.net = nn.Sequential(Norm(DIM), nn.Linear(DIM, DIM * 4), nn.GELU(), nn.Identity(),
                                 nn.Linear(DIM * 4, DIM), nn.Identity())

    def forward(self, x):
        return self.net(x)


class Block(nn.Module):
    def __init__(self, rotary):
        super().__init__()
        self.layers = nn.ModuleList([nn.ModuleList([Attention(rotary), Feed()])])

    def forward(self, x):
        for attention, feed in self.layers:
            x = attention(x) + x
            x = feed(x) + x
        return x


class BandSplit(nn.Module):
    def __init__(self, dims):
        super().__init__()
        self.dims = dims
        self.to_features = nn.ModuleList([nn.Sequential(Norm(d), nn.Linear(d, DIM)) for d in dims])

    def forward(self, x):
        return torch.stack([f(p) for p, f in zip(x.split(self.dims, -1), self.to_features)], -2)


class Mask(nn.Module):
    def __init__(self, dims, hidden):
        super().__init__()
        self.to_freqs = nn.ModuleList([nn.Sequential(nn.Sequential(
            nn.Linear(DIM, hidden), nn.Tanh(), nn.Linear(hidden, d * 2)), nn.GLU(-1)) for d in dims])

    def forward(self, x):
        return torch.cat([f(p) for p, f in zip(x.unbind(-2), self.to_freqs)], -1)


class Splitter(nn.Module):
    def __init__(self, hidden, depth):
        super().__init__()
        dims = tuple(4 * b for b in BANDS)
        time, freq = Rotary(), Rotary()
        self.layers = nn.ModuleList([nn.ModuleList([Block(time), Block(freq)]) for _ in range(depth)])
        self.final_norm = Norm(DIM)
        self.band_split = BandSplit(dims)
        self.mask_estimators = nn.ModuleList([Mask(dims, hidden) for _ in STEMS])
        self.register_buffer('window', torch.hann_window(2048), persistent=False)

    def forward(self, audio):
        """audio (2, n) -> (6, 2, n)"""
        spec = torch.stft(audio, 2048, 512, window=self.window, return_complex=True)      # ch, f, t
        x = torch.view_as_real(spec).permute(2, 1, 0, 3).flatten(1)[None]                 # 1, t, f*ch*2
        x = self.band_split(x)[0]                                                         # t, band, dim
        for time, freq in self.layers:
            x = freq(time(x.transpose(0, 1)).transpose(0, 1))
        x = self.final_norm(x)
        out = []
        for estimate in self.mask_estimators:
            mask = torch.view_as_complex(estimate(x).unflatten(-1, (1025, 2, 2)).contiguous())   # t, f, ch
            y = spec * mask.permute(2, 1, 0)
            y[:, 0] = 0
            out.append(torch.istft(y, 2048, 512, window=self.window, length=audio.shape[-1]))
        return torch.stack(out)


def load(path):
    state = torch.load(path, map_location='cpu', weights_only=True)
    state = state.get('state', state.get('state_dict', state))
    hidden = state['mask_estimators.0.to_freqs.0.0.0.weight'].shape[0]
    depth = 1 + max(int(k.split('.')[1]) for k in state if k.startswith('layers.'))
    model = Splitter(hidden, depth)
    model.load_state_dict({k: v.float() for k, v in state.items()}, strict=True)
    return model.eval()


def separate(model, audio):
    with torch.inference_mode():
        return model(torch.from_numpy(audio)).numpy()
