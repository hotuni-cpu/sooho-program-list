"""연습용 기타 악보 그림과 정답을 끝없이 만든다. 실제 곡은 쓰지 않고 음과 박자를 무작위로 짓는다.
한 줄(오선 + 6줄 타브)을 그리고, 스캔본처럼 흐림·기울기·끊긴 선을 섞는다.
sample(seed) -> (흰 바탕 회색조 PIL 그림, 토큰 목록)
토큰은 guitar-tab-omr 의 말뭉치를 그대로 쓰고, 거기에 없던 둘은 거의 안 쓰는 이름을 빌린다."""
import random, os, glob, io
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps

SLASH = 'N_S7_F12'              # 빗금: 앞 화음 되풀이
GRACE = 'NTECH_HARMONIC_SEMI'   # 꾸밈음(박자를 차지하지 않음)
HERE = os.path.dirname(os.path.abspath(__file__))
def _find(*names):
    for n in names:
        for p in ([n] if os.path.isabs(n) else glob.glob('/usr/share/fonts/**/' + n, recursive=True)):
            if os.path.exists(p): return p
    raise FileNotFoundError(names)
MUSIC = next((p for p in (os.path.join(HERE, 'Bravura.woff'), os.path.join(HERE, '../../atfont/Bravura.woff')) if os.path.exists(p)), None)
SERIF_BI = _find('LiberationSerif-BoldItalic.ttf'); SERIF_B = _find('LiberationSerif-Bold.ttf'); SERIF_I = _find('LiberationSerif-Italic.ttf')
DIGITS = [_find(n) for n in ('LiberationSans-Regular.ttf', 'LiberationSans-Bold.ttf', 'LiberationSerif-Bold.ttf', 'LiberationSerif-Regular.ttf', 'DejaVuSans.ttf')
          if glob.glob('/usr/share/fonts/**/' + n, recursive=True)]
_fonts = {}
def font(p, s):
    k = (p, round(s))
    if k not in _fonts: _fonts[k] = ImageFont.truetype(p, max(4, round(s)))
    return _fonts[k]

TUNE = [40, 45, 50, 55, 59, 64]          # 줄 1(굵은 E) ~ 6
QUARTER = [([4], 5), ([2, 2], 14), ([2, 1, 1], 7), ([1, 1, 2], 6), ([1, 1, 1, 1], 6), ([3, 1], 3), ([1, 3], .7), ([1, 2, 1], 1.5), (['t', 't', 't'], 1.5)]
HALF = [([8], 3), ([6, 2], 5), ([2, 6], 1.5), ([2, 4, 2], 4), ([3, 3, 2], 2)]

def pick(r, w): return r.choices([a for a, _ in w], [b for _, b in w])[0]

class Beat:
    def __init__(s, u, notes=(), **k):
        s.u = u; s.notes = dict(notes); s.rest = False; s.slash = False; s.grace = None
        s.tie = False; s.leg = False; s.slide = False; s.bend = 0; s.into = False; s.arp = 0; s.dot_stac = False
        s.__dict__.update(k)
    @property
    def trip(s): return s.u == 't'
    @property
    def dur(s): return (8, 0) if s.trip else {16: (1, 0), 12: (2, 1), 8: (2, 0), 6: (4, 1), 4: (4, 0), 3: (8, 1), 2: (8, 0), 1: (16, 0)}[s.u]
    @property
    def len(s): return 4 / 3 if s.trip else s.u

def shape(r, st):
    """이 줄에서 쓸 음 하나 또는 화음"""
    p = st['pos']
    if st['kind'] in ('strum', 'power') or r.random() < st['chord']:
        n = r.choice([2, 2, 2, 3, 4, 6]) if st['kind'] == 'strum' else r.choice([2, 2, 3])
        lo = r.randint(1, 7 - n)
        if st['kind'] == 'power': return {lo: p, lo + 1: p + 2, **({lo + 2: p + 2} if n == 3 and lo < 5 else {})}
        return {lo + i: max(0, p + r.randint(0, 3)) for i in range(n)}
    s = min(6, max(1, st['str'] + r.choice([-1, 0, 0, 0, 1]))); st['str'] = s
    return {s: 0 if r.random() < st['open'] else min(22, p + r.randint(0, 4))}

def bar(r, st, num, den, prev):
    tot = num * 16 // den; out = []; left = tot
    if r.random() < .05: return [Beat(16, rest=True, full=True)], None
    if st['kind'] != 'strum' and r.random() < .04 and tot == 16: return [Beat(16, shape(r, st))], None
    while left > 0:
        if den == 8:
            u = pick(r, [([2, 2, 2], 6), ([6], 2), ([4, 2], 3), ([2, 1, 1, 2], 2), ([2, 4], 1)])
        elif left >= 8 and r.random() < st['long']: u = pick(r, HALF)
        else: u = pick(r, QUARTER)
        if st['kind'] == 'eight' and r.random() < .75 and den == 4: u = [2, 2]
        us = sum(4 / 3 if x == 't' else x for x in u)
        if us > left + .01: continue
        left -= round(us)
        for x in u: out.append(Beat(x))
    cur = prev
    rep = r.random() < st['rep']
    for i, b in enumerate(out):
        q = r.random()
        if q < st['rest'] and not b.trip: b.rest = True; continue
        if q < st['rest'] + st['mute'] and b.len <= 2:
            ss = [r.choice([3, 4, 5])] if r.random() < .8 else list(range(r.randint(1, 3), r.randint(4, 7)))
            b.notes = {s: 'x' for s in ss}; b.mute = True; continue
        if cur and st['kind'] == 'strum' and st['slash'] and len(cur) > 1 and r.random() < .8 and i:
            b.slash = True; continue
        if cur and rep and r.random() < .8: b.notes = dict(cur)
        else: b.notes = shape(r, st)
        cur = b.notes
        if r.random() < .03: b.arp = 1
        if r.random() < .03: b.into = True
        if len(b.notes) == 1:
            s, f = next(iter(b.notes.items()))
            if r.random() < .05 and f > 2: b.grace = (s, max(0, f + r.choice([-2, -1, 2, 1])), r.choice('HS'))
            elif r.random() < .03: b.bend = r.choice([1, 2, 2, 2, 3])
    return out, cur

def compose(r):
    st = dict(kind=pick(r, [('strum', 4), ('riff', 5), ('eight', 3), ('power', 2)]), pos=r.choice([0, 0, 2, 3, 5, 7, 7, 9, 9, 12, 14, 14, 16]), str=r.randint(1, 6),
              chord=r.choice([0, .05, .2]), open=r.choice([0, 0, .15]), long=r.choice([.05, .2, .45]), rep=r.choice([.1, .3, .7]),
              rest=r.choice([0, .03, .1]), mute=r.choice([0, 0, .12, .25]), slash=r.random() < .7)
    num, den = r.choices([(4, 4), (3, 4), (2, 4), (6, 8), (12, 8)], [30, 2, 1, 2, .6])[0]
    n = r.choices([1, 2, 3, 4, 5, 6], [1, 2, 4, 14, 4, 1])[0]; bars = []; cur = None
    for _ in range(n):
        if r.random() < .3: st['pos'] = max(0, min(17, st['pos'] + r.choice([-4, -2, 2, 3, 5])))
        b, c = bar(r, st, num, den, cur); cur = c or cur; bars.append(b)
    flat = [b for x in bars for b in x]
    for a, b in zip(flat, flat[1:]):
        if a.rest or b.rest or getattr(a, 'mute', 0) or getattr(b, 'mute', 0): continue
        q = r.random()
        if q < .07:
            if a.slash and b.slash: b.tie = a.tie_on = True
            elif not a.slash and not b.slash: b.notes = dict(a.notes); b.tie = a.tie_on = True; b.grace = None; b.bend = 0
        elif len(a.notes) == 1 and len(b.notes) == 1 and not b.grace and not a.bend:
            (s, f), (s2, f2) = [*a.notes.items(), *b.notes.items()]
            if s == s2 and f != f2:
                if q < .13: a.leg = True
                elif q < .18: a.slide = True
    return bars, (num, den)

def tokens(bars, ts=None):
    o = []
    for i, bs in enumerate(bars):
        o.append('BAR')
        if ts and i == 0: o.append('TS_%d_%d' % ts)
        for b in bs:
            if b.grace:
                s, f, k = b.grace; o += ['BEAT', 'DUR_8', GRACE, f'N_S{s}_F{f}', 'NTECH_LEGATO_ORIGIN' if k == 'H' else 'NTECH_SLIDE_OUT_2']
            d, dot = b.dur; o += ['BEAT', f'DUR_{d}'] + (['DOTS_1'] if dot else []) + (['TUPLET_3_2'] if b.trip else [])
            if b.rest: o.append('REST'); continue
            tail = (['NTECH_TIE_DEST'] if b.tie else []) + (['NTECH_TIE_START'] if getattr(b, 'tie_on', 0) else [])
            if b.slash: o += [SLASH] + tail; continue
            for s in sorted(b.notes, reverse=True):
                o.append(f'N_S{s}_F{str(b.notes[s]).upper()}'); o += tail
                if b.leg: o.append('NTECH_LEGATO_ORIGIN')
                if b.slide: o.append('NTECH_SLIDE_OUT_2')
                if b.bend: o.append(f'NTECH_BEND_{b.bend}')
                if b.into: o.append('NTECH_SLIDE_IN_1')
        o.append('END_BAR')
    return o

STEP = {0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6}
def staffpos(m, key):
    """맨 아랫줄(미) = 0 인 자리와 임시표"""
    m += 12; pc = m % 12; scale = {0, 2, 4, 5, 7, 9, 11}
    sh = [6, 1, 8, 3, 10, 5, 0][:max(0, key)]; fl = [10, 3, 8, 1, 6, 11, 4][:max(0, -key)]
    if key < 0 or (key == 0 and False): alt = pc + 1 if (pc not in scale or pc in fl) else pc; acc = '' if pc in fl else ('b' if alt != pc else '')
    else: alt = pc - 1 if (pc not in scale or pc in sh) else pc; acc = '' if pc in sh else ('#' if alt != pc else '')
    octv = m // 12 + (1 if alt == 12 else 0) - (1 if alt < 0 else 0); alt %= 12
    if alt not in STEP: alt = (alt - 1) % 12; acc = '#'
    return (octv - 5) * 7 + STEP[alt] - 2 - 0, acc

G = {'clef': '\ue050', 'full': '\ue0a4', 'half': '\ue0a3', 'whole': '\ue0a2', 'x': '\ue0a9', '#': '\ue262', 'b': '\ue260', 'n': '\ue261',
     'r1': '\ue4e3', 'r2': '\ue4e4', 'r4': '\ue4e5', 'r8': '\ue4e6', 'r16': '\ue4e7', 'c': '\ue08a', 'fl8d': '\ue241', 'fl8u': '\ue240', 'fl16d': '\ue243', 'fl16u': '\ue242'}

class Page:
    def __init__(s, w, h): s.im = Image.new('L', (w, h), 255); s.d = ImageDraw.Draw(s.im)
    def line(s, a, w=1, f=0): s.d.line([tuple(map(float, p)) for p in a], fill=f, width=max(1, round(w)))
    def text(s, x, y, t, p, size, sq=1., f=0, clear=0, anchor='mm'):
        ft = font(p, size); l, u, r, b = ft.getbbox(t); w, h = r - l, b - u
        W = max(1, round(w * sq))
        x0 = x - W / 2 if anchor[0] == 'm' else x; y0 = y - h / 2
        m = Image.new('L', (w + 2, h + 2), 0); ImageDraw.Draw(m).text((1 - l, 1 - u), t, font=ft, fill=255)
        if sq != 1: m = m.resize((W + 2, h + 2), Image.Resampling.BILINEAR)
        if clear: s.d.rectangle([x0 - clear, y0 - clear * .3, x0 + W + clear, y0 + h + clear * .3], fill=255)
        s.im.paste(f, (round(x0), round(y0)), m); return W
    def glyph(s, x, y, k, gap, f=0):
        s.d.text((x, y), G.get(k, k), font=font(MUSIC, gap * 4), fill=f, anchor='ls')
    def arc(s, x0, x1, y, up, w, hmax):
        h = min(hmax, (x1 - x0) * .28 + 2) * (-1 if up else 1); n = 14
        pts = [(x0 + (x1 - x0) * i / n, y + h * 4 * (i / n) * (1 - i / n)) for i in range(n + 1)]
        s.line(pts, w)
    def wavy(s, x0, y0, x1, y1, w, amp):
        n = max(3, int(abs(y1 - y0) + abs(x1 - x0)) // max(3, int(amp * 1.6))); L = max(1e-6, ((x1 - x0) ** 2 + (y1 - y0) ** 2) ** .5); nx, ny = -(y1 - y0) / L, (x1 - x0) / L
        s.line([(x0 + (x1 - x0) * i / n + nx * amp * (.5 if i % 2 else -.5), y0 + (y1 - y0) * i / n + ny * amp * (.5 if i % 2 else -.5)) for i in range(n + 1)], w)

def groups(bs, den, r):
    """빔으로 묶을 박들"""
    size = 6 if den == 8 else r.choice([4, 4, 8, 8]); out = []; t = 0; cur = []; slot = -1
    for i, b in enumerate(bs):
        k = int((t + .01) // size); ok = b.len < 4 and not b.rest
        has16 = any(x.len < 2 for x in bs)
        if size == 8 and has16: k = int((t + .01) // 4) + 100
        if ok and cur and k == slot: cur.append(i)
        else:
            if cur: out.append(cur)
            cur = [i] if ok else []
        slot = k; t += b.len
    if cur: out.append(cur)
    return out

def draw(bars, ts, r):
    S = 2.0; W = int(r.uniform(960, 1200) * S)
    g = r.uniform(5.6, 7.2) * S; tg = g * r.uniform(1.55, 2.05)               # 오선·타브 줄 간격
    ref = W / (1200 * S); g *= ref; tg *= ref
    top = r.uniform(6.5, 11) * g; mid = r.uniform(7, 14) * g; ty = top + 4 * g + mid; bot = ty + 5 * tg
    H = int(bot + r.uniform(2.6, 5) * tg); P = Page(W, H); lw = max(1, g * r.uniform(.07, .16)); st = max(1, g * r.uniform(.1, .2))
    lx = g * r.uniform(.5, 4); key = r.randint(-4, 5); showts = r.random() < .15; lc = r.choice([0, 0, 40, 90])
    tabstem = r.random() < .8; up_style = r.random() < .2; df = r.choice(DIGITS); dsq = r.uniform(.68, 1); dsz = tg * r.uniform(.98, 1.25); clear = r.choice([0, 1, 1, 1]) * g * .12
    xw = r.uniform(.8, 1.3); slash_line = r.choice([3, 3, 4]); beamw = g * r.uniform(.4, .6)
    for i in range(5): P.line([(lx, top + i * g), (W - g, top + i * g)], lw, lc)
    for i in range(6): P.line([(lx, ty + i * tg), (W - g, ty + i * tg)], lw, lc)
    P.line([(lx, top), (lx, bot)], lw * 1.4)
    if r.random() < .6: P.line([(lx - g * .5, top - g * .3), (lx - g * .5, bot + g * .3)], g * .35); P.line([(lx - g * .5, top - g * .3), (lx + g * .3, top - g * .9)], lw * 2); P.line([(lx - g * .5, bot + g * .3), (lx + g * .3, bot + g * .9)], lw * 2)
    P.glyph(lx + g * .5, top + 3 * g, 'clef', g)
    x = lx + 3.8 * g
    for i in range(abs(key)):
        pos = ([8, 5, 9, 6, 3, 7, 4] if key > 0 else [4, 7, 3, 6, 2, 5, 1])[i]; P.glyph(x, top + 4 * g - pos * g / 2, '#' if key > 0 else 'b', g); x += g * .95
    if r.random() < (.8 if showts else .12):
        for i, c in enumerate('TAB'): P.text(lx + g * 2, ty + (.9 + i * 1.6) * tg, c, SERIF_B, tg * 1.7)
        x = max(x, lx + 4 * g)
    if showts:
        x += g * .6
        if ts == (4, 4) and r.random() < .6: P.glyph(x, top + 2 * g, 'c', g); P.glyph(x, ty + 2.5 * tg, 'c', g)
        else:
            for k, v in enumerate(ts): P.text(x + g * .8, top + (1 + 2 * k) * g, str(v), SERIF_B, g * 2.7); P.text(x + g * .8, ty + (1.4 + 2.2 * k) * tg, str(v), SERIF_B, tg * 2)
        x += g * 2
    else: x += g * .4
    if r.random() < .75: P.text(lx + g, top - g * 1.6, str(r.randint(2, 160)), SERIF_I, g * 2, anchor='lm')
    x0 = x; ww = [sum(max(.75, b.len ** .55) + (.45 if b.grace else 0) for b in bs) + .5 for bs in bars]; k = (W - g - x0) / sum(ww)
    sy = lambda p: top + 4 * g - p * g / 2
    def head(x, m, b, sc=1.):
        gg = g * sc; k = 'x' if m == 'x' else 'half' if b.dur[0] == 2 else 'whole' if b.dur[0] == 1 else 'full'
        return k, gg
    prevx = None; pm = None
    for bi, bs in enumerate(bars):
        ex = x0 + ww[bi] * k
        P.line([(ex, top), (ex, top + 4 * g)], lw * 1.3); P.line([(ex, ty), (ex, bot)], lw * 1.3)
        if r.random() < .5: P.line([(ex, top), (ex, bot)], lw * 1.3) if r.random() < .1 else None
        if bi == len(bars) - 1 and r.random() < .15: P.line([(ex - g * .5, top), (ex - g * .5, top + 4 * g)], lw * 1.3); P.line([(ex - g * .5, ty), (ex - g * .5, bot)], lw * 1.3)
        cx = x0 + .45 * k; xs = []
        for b in bs:
            if b.grace: cx += .45 * k
            xs.append(cx); cx += max(.75, b.len ** .55) * k
        if len(bs) == 1 and bs[0].rest and bs[0].u >= 12: xs = [(x0 + ex) / 2]
        gr = groups(bs, ts[1], r); inb = {i: q for q in gr if len(q) > 1 for i in q}
        pos = []
        for b in bs:
            pp = []
            for s, f in b.notes.items(): pp.append((*staffpos(TUNE[s - 1] + (r.choice([5, 7]) if False else (0 if f == 'x' else f)), key), f))
            if b.slash or not pp: pp = [(4, '', 0)]
            pos.append(pp)
        # 오선과 타브의 기둥 방향·끝
        info = {}
        for q in [q for q in gr if len(q) > 1] + [[i] for i, b in enumerate(bs) if i not in inb and not b.rest and b.dur[0] > 1]:
            ps = [p for i in q for p, *_ in pos[i]]; su = sum(ps) / len(ps) < 4
            ends = (max(ps) + 7) if su else (min(ps) - 7); ends = max(ends, 4) if su else min(ends, 4)
            tl = [s for i in q for s in (bs[i].notes or {7 - slash_line: 0})]; tu = up_style and r.random() < .5 and min(tl) < 4
            lowy = ty + (6 - min(tl)) * tg; hiy = ty + (6 - max(tl)) * tg
            info.update({i: (su, sy(ends), tu, (hiy - tg * r.uniform(1.8, 2.2)) if tu else max(lowy + tg * 1.9, ty + tg * 4) + 0, q) for i in q})
        for i, b in enumerate(bs):
            X = xs[i]
            if b.rest:
                kk = 'r1' if b.u >= 12 else {8: 'r2', 4: 'r4', 2: 'r8', 1: 'r16', 6: 'r4', 3: 'r8'}[b.u]
                P.glyph(X - g * .5, top + (1 if kk == 'r1' else 2) * g, kk, g); P.glyph(X - g * .5, ty + (2 if kk == 'r1' else 2.5) * tg, kk, g * 1.1)
                if b.dur[1] and b.u < 12: P.d.ellipse([X + g, top + 1.3 * g, X + g * 1.4, top + 1.7 * g], fill=0); P.d.ellipse([X + g, ty + 2.2 * tg, X + g * 1.4, ty + 2.2 * tg + g * .4], fill=0)
                continue
            d, dot = b.dur; su, ey, tu, tey, _q = info.get(i, (True, 0, False, 0, None)); hw = g * .59
            if b.slash:
                for yy, gg in ((top + 2 * g, g), (ty + (slash_line - 1) * tg, g * 1.05)): P.line([(X - gg * .65, yy + gg * .75), (X + gg * .65, yy - gg * .75)], g * .3)
                ys = [top + 2 * g]
            else:
                ys = []
                for p, acc, f in pos[i]:
                    y = sy(p); ys.append(y); kk, gg = head(X, f, b); P.glyph(X - hw, y, kk, gg)
                    if acc: P.glyph(X - hw - g * 1.25, y, acc, g)
                    for q in list(range(10, p + 1, 2)) + list(range(-2, p - 1, -2)): P.line([(X - g, sy(q)), (X + g, sy(q))], lw * 1.2)
                    if dot: yy = y - (g / 2 if p % 2 == 0 else 0); P.d.ellipse([X + g * 1.1, yy - g * .2, X + g * 1.5, yy + g * .2], fill=0)
                for s, f in b.notes.items():
                    yy = ty + (6 - s) * tg
                    if f == 'x' and r.random() < .7: z = tg * .3 * xw; P.d.rectangle([X - z, yy - z, X + z, yy + z], fill=255) if clear else None; P.line([(X - z, yy - z), (X + z, yy + z)], g * .13); P.line([(X - z, yy + z), (X + z, yy - z)], g * .13)
                    else: P.text(X, yy, 'X' if f == 'x' else str(f), df, dsz * (.9 if f == 'x' else 1), dsq, clear=clear)
            ylo, yhi = max(ys), min(ys); tylo = ty + (6 - min(b.notes or {7 - slash_line: 0})) * tg; tyhi = ty + (6 - max(b.notes or {7 - slash_line: 0})) * tg
            if b.slash: tylo = tyhi = ty + (slash_line - 1) * tg
            if dot and tabstem:
                for s in b.notes or {7 - slash_line: 0}: yy = ty + (6 - s) * tg - tg * r.choice([.35, .5]); P.d.ellipse([X + g * 1.1, yy - g * .2, X + g * 1.5, yy + g * .2], fill=0)
            if d > 1:
                sx = X + (hw - st / 2 if su else -hw + st / 2); P.line([(sx, ylo if su else yhi), (sx, ey)], st)
                if tabstem and not (d == 2 and r.random() < .1): P.line([(X, (tyhi - tg * .5) if tu else tylo + tg * (.05 if b.slash else .5)), (X, tey)], st)
                if i not in inb and d >= 8:
                    P.glyph(sx - st / 2, ey, 'fl%d%s' % (d, 'u' if su else 'd'), g)
                    if tabstem: P.glyph(X - st / 2, tey, 'fl%d%s' % (d, 'u' if tu else 'd'), g)
            if b.grace:
                s, f, kk = b.grace; gx = X - .45 * k; p, acc = staffpos(TUNE[s - 1] + f, key); P.glyph(gx, sy(p), 'full', g * .62); P.line([(gx + g * .7, sy(p)), (gx + g * .7, sy(p) - g * 2.2)], lw * 1.2); P.line([(gx - g * .1, sy(p) - g * .9), (gx + g * 1.3, sy(p) - g * 2)], lw * 1.2)
                yy = ty + (6 - s) * tg; P.text(gx, yy, str(f), df, dsz * .8, dsq, clear=clear); P.line([(gx, yy - tg * .5), (gx, yy - tg * 1.5)], lw * 1.3); P.line([(gx - g * .6, yy - tg * .7), (gx + g * .8, yy - tg * 1.4)], lw * 1.3)
                P.arc(gx, X, yy + tg * .5, False, lw * 1.6, g); P.arc(gx, X, sy(p) + g, False, lw * 1.6, g)
                if r.random() < .8: P.text((gx + X) / 2, ty - tg * .9, kk, SERIF_I, g * 2)
            if b.arp: P.wavy(X - g * 1.6, ty - tg * .4, X - g * 1.6, bot + tg * .4, g * .22, g * .5); P.wavy(X - g * 1.6, yhi - g, X - g * 1.6, ylo + g, g * .22, g * .5)
            if b.into: P.wavy(X - g * 2.1, tylo + tg * .8, X - g * 1.1, tyhi, g * .2, g * .5); P.wavy(X - g * 2.1, ylo + g * 1.5, X - g, yhi, g * .2, g * .5)
            if b.bend: P.arc(X + g * .8, X + g * 2.6, tyhi, False, lw * 1.5, g * .7); P.line([(X + g * 2.6, tyhi), (X + g * 2.6, ty - tg * .9)], lw * 1.5); P.d.polygon([(X + g * 2.3, ty - tg * .8), (X + g * 2.9, ty - tg * .8), (X + g * 2.6, ty - tg * 1.3)], fill=0); P.text(X + g * 2.6, ty - tg * 1.8, {1: 'half', 2: 'full', 3: '1 1/2'}[b.bend], SERIF_I, g * 1.6)
            if prevx is not None and (b.tie or prevb.leg or prevb.slide):
                a = prevx + g * .5; z = X - g * .5
                if z > a + 3:
                    for s in ([max(b.notes), min(b.notes)] if len(b.notes) > 1 else list(b.notes) or [7 - slash_line]):
                        u = s >= 4 or len(b.notes) < 2 and r.random() < .7; yy = ty + (6 - s) * tg; P.arc(a, z, yy + (-tg * .5 if u else tg * .5), u, lw * 1.8, g * 1.2)
                    P.arc(a, z, (yhi - g * .9) if not su else (ylo + g * .9), not su, lw * 1.8, g * 1.2)
                    if prevb.slide and r.random() < .5: P.line([(a + g * .5, tylo + tg * .25), (z - g * .3, tylo - tg * .25)], lw * 1.4)
                    if (prevb.leg or prevb.slide) and r.random() < .7: P.text((a + z) / 2, ty - tg * .9, 'S' if prevb.slide else r.choice('HP') if False else ('H' if list(b.notes.values())[0] > list(prevb.notes.values())[0] else 'P'), SERIF_I, g * 2)
            prevx = X; prevb = b
        # 빔
        for q in gr:
            if len(q) < 2: continue
            su, ey, tu, tey, _ = info[q[0]]; tilt = r.choice([0, 0, r.uniform(-.7, .7)]) * g
            for tab in ([0, 1] if tabstem else [0]):
                dr = 1 if (tu if tab else su) else -1; yb = tey if tab else ey; off = 0 if tab else (hw if su else -hw); tt = 0 if tab and r.random() < .7 else tilt
                if tt < 0 and dr > 0 or tt > 0 and dr < 0: tt = 0
                X0, X1 = xs[q[0]] + off, xs[q[-1]] + off; yy = lambda x, l=0: yb + tt * (x - X0) / max(1, X1 - X0) * .6 + dr * l * beamw * 1.65
                def beam(a, z, l): P.d.polygon([(a, yy(a, l) - beamw / 2), (z, yy(z, l) - beamw / 2), (z, yy(z, l) + beamw / 2), (a, yy(a, l) + beamw / 2)], fill=0)
                beam(X0 - st / 2, X1 + st / 2, 0); i = 0
                while i < len(q):
                    if bs[q[i]].len != 1: i += 1; continue
                    j = i
                    while j + 1 < len(q) and bs[q[j + 1]].len == 1: j += 1
                    a, z = xs[q[i]] + off, xs[q[j]] + off
                    if i == j: a, z = (a - g * 1.1, a) if i else (a, a + g * 1.1)
                    beam(a - st / 2, z + st / 2, 1); i = j + 1
                if any(bs[i].trip for i in q): P.text((X0 + X1) / 2, yb - dr * g * 1.6 if tab else yb - (1 if su else -1) * g * 1.4, '3', SERIF_BI, g * 1.7)
        # 꾸밈 글자
        if r.random() < .55 and bs[0].notes: P.text(xs[0], top - g * r.uniform(4.6, 6), r.choice(['D', 'E', 'A', 'F#m', 'Bm7', 'C', 'G/B', 'Am', 'Dsus4', 'E7']), SERIF_B, g * 2.2, r.uniform(.7, 1))
        if len(xs) > 3 and r.random() < .5 and bs[2].notes: P.text(xs[len(xs) // 2], top - g * 5, r.choice(['D', 'E', 'A', 'F#m', 'B', 'C#m', 'G']), SERIF_B, g * 2.2, r.uniform(.7, 1))
        if len(xs) > 3 and r.random() < .08:
            a, z = xs[0] - g, xs[-2]; yy = ty - tg * 1.4; P.text((a + z) / 2, yy - g * .6, r.choice(['P.M.', 'let ring', 'P.M.(Palm Mute)']), SERIF_I, g * 1.7)
            for q in np.arange(a, z, g * .9): P.line([(q, yy), (q + g * .5, yy)], lw * 1.3)
        if r.random() < .06: P.text(xs[0] + g * 3, top + 4 * g + mid * .45, r.choice(['Overdrive', 'w/ Delay', 'Clean', 'Distortion']), SERIF_BI, g * 1.9)
        x0 = ex
    return P.im, showts

def degrade(im, r, nr):
    if r.random() < .5: im = im.rotate(r.uniform(-.35, .35), Image.Resampling.BICUBIC, fillcolor=255)
    if r.random() < .3: im = im.filter(ImageFilter.GaussianBlur(r.uniform(.3, .9)))
    if r.random() < .07: im = im.filter(ImageFilter.MinFilter(3))
    elif r.random() < .1: im = im.filter(ImageFilter.MaxFilter(3))
    if r.random() < .25: im = im.point(lambda v, t=r.randint(110, 210): 255 if v > t else 0)
    im = ImageOps.contain(im, (1200, 224), r.choice([Image.Resampling.LANCZOS, Image.Resampling.BICUBIC, Image.Resampling.BOX]))
    if r.random() < .3: b = io.BytesIO(); im.save(b, 'JPEG', quality=r.randint(35, 85)); im = Image.open(b).convert('L')
    a = np.asarray(im, np.float32)
    if r.random() < .4: a = a + nr.normal(0, r.uniform(1, 7), a.shape)
    if r.random() < .3: a = 255 - (255 - a) * r.uniform(.6, 1)
    return Image.fromarray(np.clip(a, 0, 255).astype('uint8'))

def sample(seed, clean=False):
    r = random.Random(seed); nr = np.random.default_rng(seed)
    for _ in range(20):
        bars, ts = compose(r); im, show = draw(bars, ts, r); t = tokens(bars, ts if show else None)
        if len(t) < 380: break
    if not clean: im = degrade(im, r, nr)
    out = Image.new('L', (1200, 224), 255); im = ImageOps.contain(im, (1200, 224)); out.paste(im, (0, 0)); return out, t

if __name__ == '__main__':
    import time; t = time.time(); o = Image.new('L', (1200, 234 * 7), 200)
    for i in range(7): im, tk = sample(100 + i); o.paste(im, (0, i * 234)); print(i, len(tk), ' '.join(tk)[:150])
    print((time.time() - t) / 7); o.save('/tmp/gen.png')
