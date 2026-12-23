/* 오선 한 줄짜리 멜로디 PDF 판독기.
   악보 프로그램이 만든 PDF에는 음표 머리·쉼표·꼬리가 악보 글꼴의 글자로, 기둥·빔·마디선이 선으로 들어 있다.
   그림으로 바꿔 짐작하지 않고 그 자리값을 그대로 읽는다. 사진·스캔·타브가 섞인 악보는 null 을 돌려 기존 판독기에 맡긴다. */
(function (root) {
  'use strict';
  const MUSIC = /maestro|opus|sonata|petrucci|engraver|jazzfont/i;
  // 악보 글꼴은 맥 글자표의 자리를 쓴다. PDF마다 유니코드 또는 F0xx 로 들어 있어 하나로 맞춘다.
  const MAC = {0x153:0xCF, 0x2d9:0xFA, 0x2211:0xB7, 0x2030:0xE4, 0x152:0xCE, 0x2248:0xC5, 0xd3:0xEE, 0xfb01:0xDE};
  const REST = {0xB7:16, 0xEE:8, 0xCE:4, 0xE4:2, 0xC5:1};
  const SHARPS = [8,5,9,6,3,7,4], FLATS = [4,7,3,6,2,5,1];
  const MAJOR = {0:'C',1:'G',2:'D',3:'A',4:'E',5:'B',6:'F#',7:'C#','-1':'F','-2':'Bb','-3':'Eb','-4':'Ab','-5':'Db','-6':'Gb','-7':'Cb'};
  const TUNING = [40,45,50,55,59,64], ALLOWED = [16,12,8,6,4,3,2,1];
  const CHORD = /^[A-G][#b]?(?:m|M|maj|min|dim|aug|sus|add|\d|[#b+°ø()\-])*(?:\/[A-G][#b]?)?$/;

  const mul = (a,b) => [a[0]*b[0]+a[2]*b[1], a[1]*b[0]+a[3]*b[1], a[0]*b[2]+a[2]*b[3], a[1]*b[2]+a[3]*b[3],
    a[0]*b[4]+a[2]*b[5]+a[4], a[1]*b[4]+a[3]*b[5]+a[5]];

  // 한 쪽을 글자와 도형으로 나눈다. y 는 PDF 그대로 위가 크다.
  async function pageMarks(page, OPS) {
    const list = await page.getOperatorList();
    const glyphs = [], lines = [], blocks = [], curves = [], stack = [];
    let g = {m:[1,0,0,1,0,0], w:1, font:null, size:1, cs:0, ws:0, hs:1, lead:0, rise:0};
    let tm = [1,0,0,1,0,0], tlm = tm, path = null;
    const fonts = new Map();
    function font(id) {
      if (!fonts.has(id)) {
        let f = null;
        try { f = page.commonObjs.get(id); } catch (_) {}
        fonts.set(id, {name:String(f?.name || ''), k:f?.fontMatrix?.[0] || .001});
      }
      return fonts.get(id);
    }
    function show(items) {
      const f = g.font || {name:'',k:.001};
      for (const it of items) {
        if (typeof it === 'number') { tm = mul(tm,[1,0,0,1,-it*.001*g.size*g.hs,0]); continue; }
        if (!it) continue;
        const adv = (it.width*f.k*g.size + g.cs + (it.isSpace ? g.ws : 0))*g.hs;
        const p = mul(g.m,tm), size = g.size*Math.hypot(p[2],p[3]);
        const u = it.unicode || '';
        if (u.trim()) glyphs.push({u, code:MAC[u.codePointAt(0)] ?? (u.codePointAt(0) >= 0xF000 && u.codePointAt(0) <= 0xF0FF ? u.codePointAt(0)-0xF000 : u.codePointAt(0)),
          font:f.name, music:MUSIC.test(f.name), x:p[4], y:p[5]+g.rise, size, w:it.width*f.k*g.size*Math.hypot(p[0],p[1])});
        tm = mul(tm,[1,0,0,1,adv,0]);
      }
    }
    const point = (x,y) => [g.m[0]*x+g.m[2]*y+g.m[4], g.m[1]*x+g.m[3]*y+g.m[5]];
    function take(kind) {
      if (!path) return;
      const [ops,a] = path; let i = 0, bent = false; const pts = [], subs = [];
      for (const op of ops) {
        if (op === OPS.moveTo || op === OPS.lineTo) { const p = point(a[i],a[i+1]); i += 2; if (op === OPS.moveTo) subs.push([]); subs.at(-1)?.push(p); pts.push(p); }
        else if (op === OPS.curveTo) { bent = true; pts.push(point(a[i],a[i+1]),point(a[i+2],a[i+3]),point(a[i+4],a[i+5])); i += 6; }
        else if (op === OPS.curveTo2 || op === OPS.curveTo3) { bent = true; pts.push(point(a[i],a[i+1]),point(a[i+2],a[i+3])); i += 4; }
        else if (op === OPS.rectangle) { const [x,y,w,h] = a.slice(i,i+4); i += 4; const r = [point(x,y),point(x+w,y),point(x+w,y+h),point(x,y+h)]; subs.push(r); pts.push(...r); }
      }
      if (!pts.length) return;
      const box = [Math.min(...pts.map(p=>p[0])),Math.min(...pts.map(p=>p[1])),Math.max(...pts.map(p=>p[0])),Math.max(...pts.map(p=>p[1]))];
      if (kind === 'stroke') {
        const w = g.w*Math.hypot(g.m[0],g.m[1]);
        if (!bent) for (const s of subs) for (let k = 1; k < s.length; k++) lines.push({x0:Math.min(s[k-1][0],s[k][0]),x1:Math.max(s[k-1][0],s[k][0]),y0:Math.min(s[k-1][1],s[k][1]),y1:Math.max(s[k-1][1],s[k][1]),w});
        else curves.push({box});
      } else if (bent) curves.push({box, first:pts[0]});
      else for (const s of subs) if (s.length >= 3) blocks.push({pts:s, box:[Math.min(...s.map(p=>p[0])),Math.min(...s.map(p=>p[1])),Math.max(...s.map(p=>p[0])),Math.max(...s.map(p=>p[1]))]});
    }
    list.fnArray.forEach((fn,i) => {
      const a = list.argsArray[i];
      switch (fn) {
        case OPS.save: stack.push({...g}); break;
        case OPS.restore: if (stack.length) g = stack.pop(); break;
        case OPS.transform: g.m = mul(g.m,a); break;
        case OPS.paintFormXObjectBegin: stack.push({...g}); if (Array.isArray(a?.[0])) g.m = mul(g.m,a[0]); break;
        case OPS.paintFormXObjectEnd: if (stack.length) g = stack.pop(); break;
        case OPS.setLineWidth: g.w = a[0]; break;
        case OPS.beginText: tm = tlm = [1,0,0,1,0,0]; break;
        case OPS.setFont: g.font = font(a[0]); g.size = a[1]; break;
        case OPS.setTextMatrix: tm = tlm = Array.from(Array.isArray(a[0]) || ArrayBuffer.isView(a[0]) ? a[0] : a); break;
        case OPS.setCharSpacing: g.cs = a[0]; break;
        case OPS.setWordSpacing: g.ws = a[0]; break;
        case OPS.setHScale: g.hs = a[0]/100; break;
        case OPS.setTextRise: g.rise = a[0]; break;
        case OPS.setLeading: g.lead = -a[0]; break;
        case OPS.moveText: tm = tlm = mul(tlm,[1,0,0,1,a[0],a[1]]); break;
        case OPS.setLeadingMoveText: g.lead = a[1]; tm = tlm = mul(tlm,[1,0,0,1,a[0],a[1]]); break;
        case OPS.nextLine: tm = tlm = mul(tlm,[1,0,0,1,0,g.lead]); break;
        case OPS.showText: show(a[0]); break;
        case OPS.constructPath: path = a; break;
        case OPS.stroke: case OPS.closeStroke: take('stroke'); path = null; break;
        case OPS.fill: case OPS.eoFill: take('fill'); path = null; break;
        case OPS.fillStroke: case OPS.eoFillStroke: case OPS.closeFillStroke: case OPS.closeEOFillStroke: take('fill'); path = null; break;
        case OPS.endPath: path = null; break;
      }
    });
    return {glyphs, lines, blocks, curves};
  }

  // 같은 간격의 가로줄 다섯. 넷·여섯 줄이나 두 단을 묶은 악보면 이 판독기의 대상이 아니다.
  function staves(P) {
    const h = P.lines.filter(l => l.y1-l.y0 < .3 && l.x1-l.x0 > 100).sort((a,b) => b.y0-a.y0), rows = [];
    for (const l of h) if (!rows.length || rows.at(-1).y0-l.y0 > .5) rows.push({...l});
      else { rows.at(-1).x0 = Math.min(rows.at(-1).x0,l.x0); rows.at(-1).x1 = Math.max(rows.at(-1).x1,l.x1); }
    const out = [];
    for (let i = 0; i < rows.length;) {
      let j = i+1; const gap = j < rows.length ? rows[i].y0-rows[j].y0 : 0;
      while (j < rows.length && Math.abs(rows[j-1].y0-rows[j].y0-gap) < gap*.12) j++;
      if (j-i < 4) { i++; continue; }   // 1·2번 끝 괄호나 밑줄
      if (gap < 2 || gap > 14 || j-i !== 5) return null;
      out.push({top:rows[i].y0, bot:rows[j-1].y0, g:(rows[i].y0-rows[j-1].y0)/4, x0:rows[i].x0, x1:rows[i].x1}); i = j;
    }
    for (const l of P.lines) if (l.x1-l.x0 < .3) {
      const hit = out.filter(s => l.y1 >= s.top-s.g*.3 && l.y0 <= s.bot+s.g*.3);
      if (hit.length > 1) return null;
    }
    return out.length ? out : null;
  }

  function readStaff(s, P, next) {
    const g = s.g, near = (a,b,d) => Math.abs(a-b) <= d*g, mid = (s.top+s.bot)/2;
    const inside = o => o.y > s.bot-7*g && o.y < s.top+7*g && o.x > s.x0-g && o.x < s.x1+g;
    const M = P.glyphs.filter(o => o.music && inside(o)).sort((a,b) => a.x-b.x);
    const full = Math.max(...M.map(o => o.size),0);
    const step = o => Math.round((o.y-s.bot)*2/g), exact = o => Math.abs((o.y-s.bot)*2/g-step(o)) < .3;
    const big = M.filter(o => o.size > full*.85);
    const heads = big.filter(o => [0xCF,0xFA,0x77,0xC0,0xBF].includes(o.code) && exact(o)).map(o => ({...o, step:step(o)}));
    const verts = P.lines.filter(l => l.x1-l.x0 < .3 && l.y1-l.y0 > 1.5*g && l.y0 < s.top+6*g && l.y1 > s.bot-6*g);
    const width = {0xCF:1.28, 0xFA:1.3, 0x77:1.7, 0xC0:1.2, 0xBF:1.2};
    const stems = [];
    for (const h of heads) {
      if (h.code === 0x77) continue;
      const w = Math.max(h.w || 0,width[h.code]*g);
      const v = verts.filter(l => (near(l.x0,h.x,.3) && l.y1 > h.y-.7*g && l.y1 < h.y+.7*g) ||
        (near(l.x0,h.x+w,.35) && l.y0 > h.y-.7*g && l.y0 < h.y+.7*g)).sort((a,b) => (b.y1-b.y0)-(a.y1-a.y0))[0];
      if (v) { h.stem = v; h.up = near(v.x0,h.x+w,.35) && v.y0 > h.y-.7*g; stems.push(v); }
    }
    // 마디선: 오선의 맨 위와 맨 아래에 정확히 닿고 음표 머리에 붙지 않은 세로선.
    const walls = verts.filter(l => near(l.y1,s.top,.15) && near(l.y0,s.bot,.15) && !stems.includes(l)).sort((a,b) => a.x0-b.x0);
    const thin = Math.min(...walls.map(l => l.w)), bars = [];
    for (const l of walls) {
      const b = bars.at(-1);
      if (b && l.x0-b.x1 < 1.3*g) { b.x1 = l.x0; b.n++; b.heavy = b.heavy || l.w > thin*2; }
      else bars.push({x0:l.x0, x1:l.x0, n:1, heavy:l.w > thin*2});
    }
    if (!bars.length) return null;
    const dotPair = (from,to) => {
      const d = M.filter(o => o.code === 0x2E && o.x > from && o.x < to);
      const pair = d.filter(a => d.some(b => near(a.x,b.x,.2) && near(Math.abs(a.y-b.y),g,.25) && near((a.y+b.y)/2,mid,.4)));
      pair.forEach(o => { o.repeat = true; }); return pair.length > 1;
    };
    for (const b of bars) { b.end = dotPair(b.x0-2*g,b.x0); b.start = dotPair(b.x1,b.x1+2*g); }

    // 머리글: 음자리표 → 조표 → 박자표
    if (big.some(o => [0x3F,0x42].includes(o.code) && o.x < s.x0+5*g)) return null;   // 낮은음자리표·가온음자리표
    const clef = big.find(o => [0x26,0x56].includes(o.code) && o.x < s.x0+5*g);
    let head = clef ? clef.x+2.4*g : s.x0, key = 0;
    const firstEvent = Math.min(...heads.map(h => h.x),...big.filter(o => REST[o.code]).map(o => o.x),Infinity);
    for (const [code,seq,sign] of [[0x23,SHARPS,1],[0x62,FLATS,-1]]) {
      const c = big.filter(o => o.code === code && o.x < Math.min(firstEvent,s.x0+16*g)); let n = 0;
      while (n < c.length && n < 7 && step(c[n]) === seq[n] && (!n || c[n].x-c[n-1].x < 1.6*g)) n++;
      if (n && (n > 1 || !heads.some(h => h.step === step(c[0]) && h.x-c[0].x > 0 && h.x-c[0].x < 2*g))) { key = sign*n; head = Math.max(head,c[n-1].x+g); c.slice(0,n).forEach(o => { o.used = true; }); }
    }
    let time = null;
    const common = big.find(o => (o.code === 0x63 || o.code === 0x43) && o.x < firstEvent && near(o.y,mid,.6));
    if (common) { time = common.code === 0x63 ? [4,4] : [2,2]; head = Math.max(head,common.x+1.6*g); }
    else {
      const d = big.filter(o => o.code >= 0x30 && o.code <= 0x39 && o.x < Math.min(firstEvent,s.x0+20*g));
      const read = list => +list.map(o => o.u.replace(/[^\d]/g,'') || String.fromCharCode(o.code)).join('');
      const t = d.filter(o => o.y > mid), b = d.filter(o => o.y <= mid);
      if (t.length && b.length) { time = [read(t),read(b)]; head = Math.max(head,Math.max(...d.map(o => o.x))+1.4*g); }
    }
    if (big.some(o => o.x > firstEvent && ((o.code >= 0x32 && o.code <= 0x39) || o.code === 0x63 || o.code === 0x43) && near(o.y,mid,1.2) && o.y < s.top && o.y > s.bot)) return null;   // 곡 중간의 박자 변화

    const beams = P.blocks.filter(b => b.box[2]-b.box[0] > .5*g && b.box[3] < s.top+7*g && b.box[1] > s.bot-7*g);
    const beamAt = (b,x) => {   // 기울어진 빔의 그 자리 높이
      const top = b.pts.filter(p => p[0] < (b.box[0]+b.box[2])/2), end = b.pts.filter(p => p[0] >= (b.box[0]+b.box[2])/2);
      const avg = a => a.reduce((n,p) => n+p[1],0)/Math.max(1,a.length), k = (x-b.box[0])/Math.max(.1,b.box[2]-b.box[0]);
      return avg(top)+(avg(end)-avg(top))*k;
    };
    const dots = M.filter(o => o.code === 0x2E && !o.repeat);
    const dotted = (x,y) => dots.filter(o => o.x > x+.5*g && o.x < x+3.2*g && near(o.y,y,.75)).length;
    const events = [];
    const groups = new Map();
    for (const h of heads) { const k = h.stem || [...groups.keys()].find(q => q.whole && near(q.x,h.x,.5)) || {whole:true,x:h.x}; if (!groups.has(k)) groups.set(k,[]); groups.get(k).push(h); }
    for (const [k,list] of groups) {
      const h = list[0]; let units = h.code === 0x77 ? 16 : h.code === 0xFA ? 8 : 4;
      if (units === 4) {
        if (!h.stem) return null;
        const tip = h.up ? h.stem.y1 : h.stem.y0, x = h.stem.x0;
        const n = beams.filter(b => x >= b.box[0]-.25*g && x <= b.box[2]+.25*g && Math.abs(beamAt(b,x)-tip) < 2.6*g &&
          (h.up ? beamAt(b,x) > h.y+.8*g : beamAt(b,x) < h.y-.8*g)).length;
        const flag = big.filter(o => [0x6A,0x4A,0x6B,0x4B,0x72,0x52].includes(o.code) && near(o.x,x,.4) && Math.abs(o.y-tip) < 3.6*g);
        const f = flag.some(o => [0x72,0x52,0x6B,0x4B].includes(o.code)) ? 2 : flag.length ? 1 : 0;
        units = 4/2**Math.max(n,f);
      }
      const d = dotted(h.x,h.y); if (d) units *= d > 1 ? 1.75 : 1.5;
      events.push({x:h.x+.6*g, left:h.x, units, notes:list.map(n => ({step:n.step, dead:n.code === 0xC0 || n.code === 0xBF, acc:null, y:n.y, x:n.x}))});
    }
    for (const o of big) if (REST[o.code] && o.y > s.bot-g && o.y < s.top+g) {
      let units = REST[o.code]; const d = dotted(o.x,o.y+(units === 8 || units === 16 ? .5*g : 0)) || (units === 8 ? dotted(o.x,o.y+g) : 0);
      if (d) units *= 1.5;
      events.push({x:o.x+.6*g, left:o.x, units, notes:[], whole:REST[o.code] === 16});
    }
    events.sort((a,b) => a.x-b.x);
    for (const o of big) if ([0x23,0x62,0x6E].includes(o.code) && !o.used && exact(o)) {
      const n = events.flatMap(e => e.notes).filter(q => q.step === step(o) && q.x > o.x && q.x-o.x < 3*g).sort((a,b) => a.x-b.x)[0];
      if (n) n.acc = o.code === 0x23 ? 1 : o.code === 0x62 ? -1 : 0;
    }
    // 이음 곡선. 이웃한 같은 높이를 잇는 것만 붙임줄로 쓴다. 줄이 바뀌며 끊긴 곡선은 다음 줄의 첫 음에 표시한다.
    const sounding = events.filter(e => e.notes.length);
    for (const c of P.curves) {
      const [x0,y0,x1,y1] = c.box; if (y1 < s.bot-6*g || y0 > s.top+6*g || x1-x0 < .8*g) continue;
      const b = sounding.find(e => Math.abs(e.x-x1) < 1.5*g || (e.x > x1 && e.left-x1 < .9*g));
      if (!b || !b.notes.some(n => Math.min(Math.abs(n.y-y0),Math.abs(n.y-y1)) < 3*g)) continue;
      const k = events.indexOf(b), a = events[k-1];
      if (a && a.notes.length && x0 > a.left-.3*g && x0 < a.x+2.2*g) b.tie = true;
      else if ((!a || bars.some(w => w.x1 > a.x && w.x0 < b.x)) && b.left-x0 < 5*g && !events.some(e => e.x > x0 && e.x < b.x-.1)) b.tie = true;
    }
    // 글자: 위쪽은 코드, 아래쪽은 가사
    const bottom = next ? Math.max(next.top+5*g,s.bot-14*g) : s.bot-14*g;
    const words = (list,join) => {
      const out = [];
      for (const o of list.sort((a,b) => Math.abs(b.y-a.y) > .8*g ? b.y-a.y : a.x-b.x)) {
        const p = out.at(-1);
        if (p && Math.abs(p.y-o.y) < join.dy && o.x-p.x1 < join.dx && o.x > p.x) { p.t += o.u; p.x1 = o.x+o.w; }
        else out.push({t:o.u, x:o.x, x1:o.x+o.w, y:o.y, size:o.size});
      }
      return out;
    };
    // 코드의 ♯·♭은 악보 글꼴로 조금 높게 찍힌다. 바로 앞 글자의 높이로 맞춘다.
    const names = P.glyphs.filter(o => !o.music && o.y > s.top+1.2*g && o.y < s.top+7*g && o.x > s.x0);
    const signs = P.glyphs.filter(o => o.music && (o.code === 0x23 || o.code === 0x62) && o.y > s.top+1.2*g).map(o => {
      const n = names.find(q => o.x-q.x > .5*g && o.x-q.x < 2.2*g && o.y-q.y > -.4*g && o.y-q.y < 1.6*g && /[A-G]/.test(q.u)); return n && {...o,y:n.y};
    }).filter(Boolean);
    const chords = words(names.concat(signs),{dy:.8*g,dx:.35*g})
      .map(w => ({x:w.x, v:w.t.replace(/♯/g,'#').replace(/♭/g,'b')})).filter(w => CHORD.test(w.v));
    const lyric = words(P.glyphs.filter(o => !o.music && o.y < s.bot-1.5*g && o.y > bottom && /[\p{L}\d’'.,!?~]/u.test(o.u)),{dy:.3*g,dx:.12*g});
    const verses = [...new Set(lyric.map(w => Math.round(w.y/g)))].sort((a,b) => b-a);
    for (const w of lyric) w.verse = verses.indexOf(Math.round(w.y/g));
    const first = lyric.length ? Math.max(...lyric.map(w => w.y)) : 0;   // 쪽 아래의 주소·지시문은 가사가 아니다
    const sung = lyric.filter(w => first-w.y < 6*g && !/^(?:D\.[SC]\.|To|al|Coda|Fine)$/i.test(w.t));

    const cells = [];
    const marks = bars.filter(b => b.x0 > head+.5*g), opening = bars.find(b => b.x0 <= head+2*g && b.start);
    let left = opening ? opening.x1 : head, repeat = !!opening;
    for (const b of marks) {
      if (b === opening) continue;
      const ev = events.filter(e => e.x > left && e.x < b.x0);
      if (!ev.length && b.x0-left < 3*g) { left = b.x1; repeat = repeat || b.start; if (cells.length && b.end) cells.at(-1).end = true; continue; }
      cells.push({events:ev, left, right:b.x0, start:repeat, end:b.end, y:s.top, g,
        chords:chords.filter(c => c.x >= left-1.2*g && c.x < b.x0-1.2*g), words:sung.filter(w => (w.x+w.x1)/2 > left && (w.x+w.x1)/2 < b.x1+.5*g),
        threes:P.glyphs.filter(o => o.u === '3' && o.x > left && o.x < b.x0 && o.size < full && (o.y > s.top+.5*g ? o.y < s.top+6*g : o.y < s.bot-.5*g && o.y > s.bot-5*g))});
      left = b.x1; repeat = b.start;
    }
    if (events.some(e => e.x > left)) return null;
    return {cells, key, time};
  }

  // 셋잇단음표: 숫자 3 이 가리키는 묶음을 2/3 길이로 줄였을 때 한 마디가 맞아야만 적용한다.
  function triplets(cell, unit) {
    const len = e => e.triplet ? e.units*2/3 : e.units, sum = () => cell.events.reduce((n,e) => n+len(e),0);
    for (const t of cell.threes) {
      if (Math.abs(sum()-unit) < .01) return;
      let best = null; const E = cell.events, x = t.x+t.w/2;
      for (let i = 0; i < E.length; i++) for (let j = i+1; j < E.length; j++) {
        const run = E.slice(i,j+1); if (run.some(e => e.triplet)) continue;
        const n = run.reduce((v,e) => v+e.units,0); if (![3,6,12,24].includes(n)) continue;
        const over = sum()-n/3-unit, off = Math.abs((run[0].left+run.at(-1).left+cell.g*1.2)/2-x);
        if (over < -.01 || off > 3*cell.g) continue;
        if (!best || off+over*cell.g < best.v) best = {run,v:off+over*cell.g};
      }
      best?.run.forEach(e => { e.triplet = true; });
    }
  }

  // 도돌이표 → 1·2번 끝 → D.S./D.C. → 코다의 실제 연주 순서
  function playOrder(B, S) {
    const order = []; let i = 0, from = 0, pass = 1, jumped = false, back = false, guard = 0;
    const endOf = k => { for (let j = k; j < B.length; j++) if (B[j].end) return j; return -1; };
    while (i >= 0 && i < B.length && guard++ < 4000) {
      if (B[i].start && !back && from !== i) { from = i; pass = 1; }
      const e = B[i].ending === 1 ? endOf(i) : -1;
      if (e >= 0 && (pass === 2 || (back && i > S.segno))) { i = e+1; from = i; pass = 1; continue; }
      order.push({i, pass});
      if (back && i === S.toCoda && S.coda >= 0) { i = S.coda; back = false; from = i; pass = 1; continue; }
      if (back && i === S.fine) break;
      if (B[i].end && !back) {
        if (pass === 1) { pass = 2; i = from; continue; }
        from = i+1; pass = 1;
      }
      if (i === S.jump && !jumped) { jumped = back = true; i = Math.max(0,S.segno); continue; }
      i++;
    }
    return order;
  }

  async function read(data, pdfjs, title) {
    const doc = await pdfjs.getDocument({data}).promise;
    try {
      const all = [], S = {segno:-1,coda:-1,toCoda:-1,jump:-1,fine:-1}; let key = null, time = null, bpm = 0, lines = 0;
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n), P = await pageMarks(page,pdfjs.OPS);
        if (!P.glyphs.some(o => o.music)) { if (P.lines.length > 20 || doc.numPages === 1) return null; continue; }
        const st = staves(P); if (!st) return null;
        for (const [k,s] of st.entries()) {
          const r = readStaff(s,P,st[k+1]); if (!r) return null;
          if (r.time) { if (time && String(time) !== String(r.time)) return null; time = r.time; }
          if (key == null) key = r.key; else if (key !== r.key) return null;   // 조가 바뀌는 곡은 기존 판독기로
          const g = s.g, base = all.length; all.push(...r.cells); lines++;
          const barAt = x => { const j = r.cells.findIndex(c => x < c.right); return base+(j < 0 ? r.cells.length-1 : j); };
          const above = P.glyphs.filter(o => o.y > s.top && o.y < Math.min(s.top+9*g,k ? st[k-1].bot : 1e9));
          for (const o of above) if (o.music && o.y > s.top+1.5*g) { if (o.code === 0x25) S.segno = barAt(o.x+2*g); if (o.code === 0xDE) S.coda = barAt(o.x+2*g); }
          for (const o of above) if (!o.music && /^[1-3]$/.test(o.u) && o.y > s.top+2*g) {
            const j = r.cells.findIndex(c => o.x > c.left-1.5*g && o.x < c.left+4*g);
            if (j >= 0 && above.some(p => p.u === '.' && !p.music && Math.abs(p.y-o.y) < .3*g && p.x > o.x && p.x-o.x < 2*g)) all[base+j].label = +o.u;
          }
        }
        // 지시문은 줄 단위 글자로 읽는다.
        const text = [];
        for (const o of P.glyphs.filter(o => !o.music).sort((a,b) => Math.abs(b.y-a.y) > 1 ? b.y-a.y : a.x-b.x)) {
          const p = text.at(-1);
          if (p && Math.abs(p.y-o.y) <= 1 && o.x-p.x1 < o.size*.8) { p.t += (o.x-p.x1 > o.size*.15 ? ' ' : '')+o.u; p.x1 = o.x+o.w; } else text.push({t:o.u,x:o.x,x1:o.x+o.w,y:o.y});
        }
        let from = all.length; for (let k = st.length-1, at = all.length; k >= 0; k--) { const cells = all.filter(c => c.y === st[k].top && all.indexOf(c) < at && all.indexOf(c) >= 0).slice(-20); st[k].cells = cells.filter(c => !c.page || c.page === n); cells.forEach(c => { c.page ||= n; }); from = k; }
        for (const w of text) {
          const m = /=\s*(\d{2,3})(?!\d)/.exec(w.t); if (m && !bpm && +m[1] >= 30 && +m[1] <= 300) bpm = +m[1];
          const toCoda = /To\s*Coda/i.test(w.t), jump = /D\s*\.\s*[SC]\s*\./i.exec(w.t), fine = /^Fine$/i.test(w.t.trim());
          if (!toCoda && !jump && !fine) continue;
          const s = toCoda ? st.filter(q => q.top < w.y).at(0) : st.filter(q => q.top > w.y || Math.abs(q.top-w.y) < 9*q.g).at(-1);
          const c = s && all.filter(c => c.page === n && c.y === s.top); if (!c?.length) continue;
          const at = c.find(b => (w.x+w.x1)/2 < b.right) || c.at(-1), i = all.indexOf(at);
          if (toCoda) S.toCoda = i; else if (jump) { S.jump = all.indexOf(c.find(b => w.x1 <= b.right+3*b.g) || c.at(-1)); if (/C/i.test(jump[0].slice(1))) S.segno = 0; } else S.fine = i;
        }
      }
      if (all.length < 2) return null;
      time ||= [4,4]; const unit = 16*time[0]/time[1]; if (!ALLOWED.includes(unit) && unit !== 20 && unit !== 24) return null;
      // 첫 되돌이 끝 앞의 번호가 1번 끝, 바로 뒤의 번호가 2번 끝이다(둘 다 1. 로 찍힌 악보도 있다).
      let closed = -2;
      all.forEach((b,i) => { if (b.label && i !== closed+1 && all.slice(i).some(c => c.end)) b.ending = 1; if (b.end) closed = i; });

      const alter = Array(7).fill(0), NAT = [0,2,4,5,7,9,11];
      [3,0,4,1,5,2,6].slice(0,Math.max(0,key)).forEach(i => { alter[i] = 1; }); [6,2,5,1,4,0,3].slice(0,Math.max(0,-key)).forEach(i => { alter[i] = -1; });
      const doubt = [];
      all.forEach((b,i) => {
        if (b.events.length === 1 && b.events[0].whole) b.events[0].units = unit;
        triplets(b,unit);
        const bar = {};
        for (const e of b.events) for (const n of e.notes) {
          const d = n.step+2, deg = ((d%7)+7)%7; if (n.acc != null) bar[n.step] = n.acc;
          n.pitch = 60+12*Math.floor(d/7)+NAT[deg]+(bar[n.step] ?? alter[deg]);
        }
        const total = b.events.reduce((v,e) => v+(e.triplet ? e.units*2/3 : e.units),0);
        b.sum = Math.round(total*100)/100;
        if (b.events.some(e => !ALLOWED.includes(e.units))) b.bad = true;
        if (Math.abs(total-unit) > .01) {
          const rest = Math.round(unit-total);
          // 못갖춘마디: 첫 마디의 모자란 길이는 앞의 쉼표다.
          if (i === 0 && total < unit && !b.bad && Math.abs(unit-total-rest) < .01) for (let left = rest; left > 0;) { const u = ALLOWED.find(v => v <= left); b.events.unshift({x:b.left,left:b.left,units:u,notes:[]}); left -= u; }
          else b.bad = true;
        }
        if (b.bad) doubt.push(i);
        const E = b.events;
        for (const c of b.chords) { const e = E.find(e => e.left >= c.x-1.2*b.g && !e.chord) || E.at(-1); if (e) e.chord = e.chord ? e.chord+' '+c.v : c.v; }
        for (const w of b.words) {
          const x = (w.x+w.x1)/2, e = E.filter(e => e.notes.length).sort((p,q) => Math.abs(p.x-x)-Math.abs(q.x-x))[0];
          if (e && Math.abs(e.x-x) < 4*b.g) { e.words ||= []; e.words[w.verse] = (e.words[w.verse] || '')+w.t; }
        }
      });
      if (doubt.length > all.length*.1) return null;

      const order = playOrder(all,S), place = p => { let k = 0; TUNING.forEach((t,j) => { if (t <= p && p-t <= 24) k = j; }); return {string:k, fret:Math.max(0,p-TUNING[k]), pitch:p}; };
      let last = null, notes = 0, lyrics = 0;
      const bars = order.map(({i,pass}) => {
        const b = all[i]; let left = unit;
        const beats = b.events.map(e => {
          const beat = {units:e.units, notes:e.notes.map(n => ({...place(n.pitch),...(n.dead ? {dead:true} : {})})), timed:true};
          if (!e.notes.length) beat.rest = true; if (e.triplet) beat.triplet = true; if (e.chord) beat.chord = e.chord;
          const word = e.words && (e.words[pass-1] || e.words[0]); if (word) { beat.lyric = word; lyrics++; }
          if (e.tie && last) for (const n of beat.notes) { const o = last.notes.find(q => q.pitch === n.pitch); if (o) { o.tieOrigin = true; n.tieDest = true; } }
          last = beat.notes.length ? beat : null; notes += beat.notes.length; return beat;
        });
        if (b.bad) {   // 틀린 마디도 길이만은 한 마디로 맞춰 뒤 마디가 밀리지 않게 한다.
          const out = []; for (const x of beats) { if (left <= 0) break; let u = ALLOWED.find(v => v <= Math.min(x.units,left)) || 0; if (!u) break; out.push({...x,units:u,triplet:undefined}); left -= u; }
          while (left > 0) { const u = ALLOWED.find(v => v <= left); out.push({units:u,notes:[],rest:true,timed:true}); left -= u; }
          return {beats:out, at:{printed:i+1}};
        }
        return {beats, at:{printed:i+1}};
      });
      const pc = ((key*7)%12+12)%12, name = MAJOR[key];
      const wrong = order.map((o,k) => all[o.i].bad ? k : -1).filter(k => k >= 0);
      return {title, bpm:bpm || 0, timeSig:time, tuning:TUNING.slice(), strings:6, instrument:'electric', bars, doubt:wrong,
        key:{tonic:pc,mode:'major',accidentals:key,name,korean:name.replace('b','♭').replace('#','♯')+'장조',doPc:pc,fit:1},
        report:{staves:lines, printed:all.length, measures:bars.length, notes, lyrics, rests:bars.reduce((n,b) => n+b.beats.filter(x => !x.notes.length).length,0),
          printedBpm:bpm || undefined, doubt:wrong.length, order:order.map(o => o.i+1), melodyPdf:true}};
    } finally { doc.destroy?.(); }
  }
  root.MelodyPdf = {read, playOrder};
})(typeof window !== 'undefined' ? window : globalThis);
