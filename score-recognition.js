/* 뷰어 독립 인식 모듈. UI, GP 저장, 파트 적용은 호출자가 담당한다. */
(function (root) {
  'use strict';
  /* 멜로디를 homr 로 읽기 — 수호 PC 의 데스크톱 앱에서만 (12-15 23:35 수호: 「pc에 하면 되지않나?」「그래」).
     homr(오선 악보 읽기 엔진, 파이썬, AGPL-3.0, 모델 약 175MB)는 그 PDF 멜로디에서 이 프로그램보다 훨씬 정확했다(다르게 읽은 39마디 중 homr 34 · 프로그램 5).
     데스크톱 앱(전체 권한)이면: 처음 한 번 묻고 파이썬(winget)·homr(pip)를 설치 → 멜로디 줄 그림을 ~/.sooho/homr 에 저장 → 「python -m homr.main --no-title 폴더」 → 줄마다 MusicXML.
     데스크톱 앱이 아니거나(핸드폰·태블릿·브라우저) 설치를 거절하면 null — 프로그램이 읽은 대로 */
  const HOMR = (() => {
    let dP = null, pyP = null;
    const desk = () => dP || (dP = (async () => { try { const d = window.claude && window.claude.use ? await window.claude.use('desktop') : (window.SoohoPC ? await SoohoPC.desktop() : null); if (!d) dP = null; return d && d.fs && d.childProcess ? d : null; } catch (e) { dP = null; return null; } })());   // 깃허브 버전: 수호 PC 도우미 (12-16)
    const run = async (dk, cmd, t) => { try { return await dk.childProcess.exec(cmd, { timeout: t || 60000 }); } catch (e) { return { code: -1, stdout: '', stderr: String(e && e.message || e) }; } };
    /* 12-16 09:12 수호 PC 에서 확인: 「py」 는 3.15 를 먼저 쓰는데 homr 부품(pyclipper)은 3.15 용 설치 파일이 없어 설치가 실패했다 → 3.12·3.13·3.14 를 먼저 고른다 */
    const findPy = async dk => { for (const c of ['py -3.12', 'py -3.13', 'py -3.14', 'py -3.11', 'python']) { const r = await run(dk, c + ' -c "import sys;print(sys.version_info[1])"', 20000); const v = +String(r.stdout).trim(); if (r.code === 0 && v >= 11 && v <= 14) return c; }
      try { const h = await dk.os.homedir(); for (const v of ['312', '313', '314', '311']) { const p = h + '\\AppData\\Local\\Programs\\Python\\Python' + v + '\\python.exe'; if (await dk.fs.exists(p)) return '"' + p + '"'; } } catch (e) { /* 무시 */ } return null; };
    const python = (dk, say, viewAsk) => pyP || (pyP = (async () => {
      let py = await findPy(dk);
      if (py) { const r = await run(dk, py + ' -c "import homr, onnxruntime"', 60000); if (r.code === 0) return py; }
      let ok = ''; try { ok = localStorage.getItem('sooho.homr.ok') || ''; } catch (e) { /* 무시 */ }
      if (ok !== 'y') { const go = await viewAsk('멜로디를 더 정확히 읽는 엔진 homr 를 이 PC에 설치할까요? (처음 한 번, 몇 분)\n' + (py ? '' : '실행할 명령: winget install Python.Python.3.12\n') + '실행할 명령: python -m pip install "homr[cpu]"\n설치하지 않으면 멜로디는 지금처럼 프로그램이 읽어요.', [{ label: '⬇ homr 설치하기', value: 'y', main: true }]); if (go !== 'y') return null; try { localStorage.setItem('sooho.homr.ok', 'y'); } catch (e) { /* 무시 */ } }
      if (!py) { say('PC에 파이썬 설치하는 중… (몇 분)'); await run(dk, 'winget install -e --id Python.Python.3.12 --scope user --accept-package-agreements --accept-source-agreements --disable-interactivity', 900000); py = await findPy(dk); if (!py) return null; }
      say('PC에 homr 설치하는 중… (몇 분)'); await run(dk, py + ' -m pip install --user --disable-pip-version-check "homr[cpu]"', 1800000);   // [cpu] 가 있어야 읽는 부품(onnxruntime)도 깔린다 (homr 1.0.0)
      const r2 = await run(dk, py + ' -c "import homr, onnxruntime"', 60000); return r2.code === 0 ? py : null; })().then(v => { if (!v) pyP = null; return v; }));
    async function read(strips, say, viewAsk, fileName) { const dk = await desk(); if (!dk || !strips || !strips.length) return null;
      const py = await python(dk, say, viewAsk); if (!py) return null;
      let dir; try { const h = await dk.os.homedir(); dir = h + '\\.sooho\\homr\\job' + Date.now(); await dk.fs.mkdir(dir, { recursive: true }); } catch (e) { return null; }
      const nm = i => dir + '\\s' + String(i).padStart(3, '0');
      for (let i = 0; i < strips.length; i++) { try { await dk.fs.writeFile(nm(i) + '.png', strips[i].toDataURL('image/png').split(',')[1], 'base64'); } catch (e) { return null; } }
      say('homr 로 멜로디 읽는 중… (처음 한 번은 모델 받기)'); await run(dk, py + ' -m homr.main --no-title "' + dir + '"', 3600000);
      const out = []; for (let i = 0; i < strips.length; i++) { try { out.push(await dk.fs.exists(nm(i) + '.musicxml') ? await dk.fs.readFile(nm(i) + '.musicxml', 'utf8') : null); } catch (e) { out.push(null); } }
      try { await dk.fs.rm(dir, { recursive: true, force: true }); } catch (e) { /* 무시 — 프로그램이 만든 임시 폴더 */ }
      /* homr 가 돌려준 답을 기록에 남긴다 (12-16 09:29 수호 PC 에서 보컬 4마디가 아주 낮은 음으로 나옴 — homr 답을 직접 봐야 원인을 확인할 수 있어서).
         어제 정한 학습 기록(homr 답 ↔ 프로그램 답)의 첫 부분. 줄마다 MusicXML 글(줄당 40KB 까지) */
      try { const H = window.AIHelp; if (H && H.docSet) { const id = Date.now().toString(36), base = { t: Date.now(), file: fileName || '', strips: strips.length, py };   // 줄마다 따로 (한 기록이 너무 커지지 않게)
        out.forEach((x, i) => { H.docSet('homrLog/' + id + '_' + String(i).padStart(3, '0'), Object.assign({ i, w: strips[i].width, h: strips[i].height, xml: x ? String(x).slice(0, 60000) : null }, base)); }); } } catch (e) { /* 기록 못 해도 읽기는 계속 */ }
      return out.some(Boolean) ? out : null; }
    return { read, available: async () => !!(await desk()) };
  })();

  // 작은 미리보기에서 긴 오선의 기울기를 찾는다. 보정 효과가 불확실하면 원래 각도를 유지한다.
  function staffAngle(image) {
    const k = Math.min(1, 860 / image.width, 1150 / image.height);
    const w = Math.round(image.width * k), h = Math.round(image.height * k);
    if (w < 220 || h < 90) return 0;
    const preview = document.createElement('canvas');
    preview.width = w; preview.height = h;
    const ctx = preview.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = 'white'; ctx.fillRect(0, 0, w, h);
    ctx.drawImage(image, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    preview.width = preview.height = 1;
    const px = new Int16Array(70000), py = new Int16Array(px.length);
    let count = 0;
    // 위아래보다 어두운 가는 선만 사용해 그림자와 여백을 제외한다.
    for (let y = 3; y < h - 3; y++) {
      for (let x = 4; x < w - 4; x += 2) {
        const i = (y * w + x) * 4 + 1, v = data[i];
        if (v > 214 || data[i - 8*w] - v < 24 || data[i + 8*w] - v < 24) continue;
        if (count === px.length) return 0;
        px[count] = x; py[count++] = y;
      }
    }
    if (count < w) return 0;
    const rows = new Uint16Array(h + 320);
    function score(deg) {
      const slope = Math.tan(deg * Math.PI / 180);
      rows.fill(0);
      for (let j = 0; j < count; j++) rows[Math.round(py[j] + 160 - px[j] * slope)]++;
      let sum = 0;
      for (const n of rows) if (n > w * .055) sum += n * n;
      return sum;
    }
    const base = score(0);
    let best = base, angle = 0;
    const check = d => { const s = score(d); if (s > best) { best = s; angle = d; } };
    for (let i = -32; i <= 32; i++) check(i / 4);
    const coarse = angle;
    for (let i = -6; i <= 6; i++) check(coarse + i * .04);
    if (Math.abs(angle) < .16 || Math.abs(angle) > 8 || best < base * 1.45 || best < w*w*.12) return 0;
    return angle * Math.PI / 180;
  }

  // 사진의 축소본에서 종이 밝기를 추정한다. 어두운 구역이 충분할 때만 원본을 띠 단위로 보정한다.
  function balancePhoto(canvas, angle, sourceW, sourceH) {
    const w=canvas.width, h=canvas.height;
    if (Math.min(w,h)<220) return;
    const cols=Math.min(32,Math.floor(w/32)), rows=Math.min(48,Math.floor(h/32));
    const preview=document.createElement('canvas');
    preview.width=cols*12; preview.height=rows*12;
    const p=preview.getContext('2d');
    p.drawImage(canvas,0,0,preview.width,preview.height);
    const data=p.getImageData(0,0,preview.width,preview.height).data;
    preview.width=preview.height=1;
    const paper=new Uint8Array(cols*rows), hist=new Uint16Array(256);
    const cs=Math.cos(angle), sn=Math.sin(angle);
    let shaded=0;
    for (let j=0;j<rows;j++) for (let i=0;i<cols;i++) {
      hist.fill(0); let samples=0;
      for (let y=j*12;y<(j+1)*12;y++) for (let x=i*12;x<(i+1)*12;x++) {
        // 회전으로 생긴 흰 여백을 종이로 세면 사진의 어두운 가장자리가 세로획으로 남는다.
        if (angle) {
          const dx=((x+.5)/(cols*12)-.5)*w, dy=((y+.5)/(rows*12)-.5)*h;
          if (Math.abs(dx*cs-dy*sn)>=sourceW/2-w/(cols*12) ||
              Math.abs(dx*sn+dy*cs)>=sourceH/2-h/(rows*12)) continue;
        }
        samples++;
        hist[data[4*(y*cols*12+x)+1]]++;
      }
      // 밝은 쪽 20%를 기준으로 삼아 가는 오선과 글자를 제외한다.
      if (!samples) continue;
      let level=255, need=Math.ceil(samples*.2);
      while (level>0 && (need-=hist[level])>0) level--;
      paper[j*cols+i]=Math.max(85,level);
      if (level>=85 && level<225) shaded++;
    }
    if (shaded<cols*rows*.05) return;
    // 좌우 끝의 빈 격자는 인접한 실제 종이의 밝기로 채운다.
    if (angle) for (let j=0;j<rows;j++) {
      const line=paper.subarray(j*cols,(j+1)*cols);
      const first=line.findIndex(v=>v>0);
      if (first<0) { line.fill(255); continue; }
      line.fill(line[first],0,first);
      for (let i=first+1;i<cols;i++) if (!line[i]) line[i]=line[i-1];
    }
    const ctx=canvas.getContext('2d'), gain=new Float32Array(cols), ix=new Uint8Array(w), frac=new Float32Array(w);
    for (let x=0;x<w;x++) {
      const u=Math.min(cols-1,Math.max(0,(x+.5)*cols/w-.5));
      ix[x]=Math.min(cols-2,Math.floor(u)); frac[x]=u-ix[x];
    }
    for (let top=0;top<h;top+=96) {
      const strip=ctx.getImageData(0,top,w,Math.min(96,h-top)), rgba=strip.data;
      for (let y=0;y<strip.height;y++) {
        const v=Math.max(0,(top+y+.5)*rows/h-.5), j=Math.floor(v), j2=Math.min(rows-1,j+1);
        for (let i=0;i<cols;i++) {
          const a=paper[j*cols+i], b=paper[j2*cols+i];
          gain[i]=255/(a+(b-a)*(v-j));
        }
        for (let x=0,k=y*w*4;x<w;x++,k+=4) {
          const i=ix[x], f=gain[i]+(gain[i+1]-gain[i])*frac[x];
          rgba[k]*=f; rgba[k+1]*=f; rgba[k+2]*=f;
        }
      }
      ctx.putImageData(strip,0,top);
    }
  }

  const photos = new WeakSet();
  async function photoCanvas(file) {
    let image, url;
    try {
      if (typeof createImageBitmap === 'function') {
        try { image = await createImageBitmap(file); } catch (_) { /* 이미지 태그로 재시도 */ }
      }
      if (!image) {
        url = URL.createObjectURL(file);
        image = new Image();
        await new Promise((resolve, reject) => {
          image.onload = resolve;
          image.onerror = () => reject(new Error('사진을 열 수 없어요. JPG 또는 PNG 파일을 확인해 주세요.'));
          image.src = url;
        });
      }
      let a = 0;
      try { a = staffAngle(image); } catch (_) { /* 원본 방향 유지 */ }
      const c = document.createElement('canvas'), cs = Math.cos(a), sn = Math.abs(Math.sin(a));
      const w = image.width * cs + image.height * sn, h = image.height * cs + image.width * sn;
      const k = Math.min(1, 3840 / Math.max(w,h), Math.sqrt(8000000 / (w*h)));
      c.width = Math.max(1, Math.round(w*k)); c.height = Math.max(1, Math.round(h*k));
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0,0,c.width,c.height);
      if (!a) ctx.drawImage(image,0,0,c.width,c.height);
      else {
        ctx.save(); ctx.translate(c.width/2,c.height/2); ctx.rotate(-a); ctx.scale(k,k);
        ctx.drawImage(image,-image.width/2,-image.height/2); ctx.restore();
      }
      balancePhoto(c,a,image.width*k,image.height*k);
      photos.add(c);
      return c;
    } finally {
      if (image && image.close) image.close();
      if (url) URL.revokeObjectURL(url);
    }
  }

  // 수호 마디선 검출기. 음표·프렛 판독 결과 없이 보표 범위와 원본 픽셀만 사용한다.
  // 세로로 이어진 잉크를 보표별로 찾고 오선과 두 TAB 모두에서 같은 위치인 선만 남긴다.
  function alignedBarLines(canvas, bands, gap) {
    if (!canvas || bands.length < 3 || !(gap >= 3)) return [];
    const width = canvas.width;
    const ctx = canvas.getContext('2d');
    const lines = [];
    for (const band of bands) {
      const margin = Math.max(1, Math.round(gap * .18));
      const y = Math.round(band.top) + margin, h = Math.round(band.bot) - margin - y;
      if (!(y >= 0 && h >= gap * 2 && y + h <= canvas.height)) return [];
      const pixels = ctx.getImageData(0, y, width, h).data;
      const centers = [];
      let start = -1;
      for (let x = 0; x <= width; x++) {
        let missing = 0;
        const maxMiss = Math.floor(h * .08);
        if (x < width) {
          for (let i = x * 4 + 1; i < pixels.length; i += width * 4) {
            if (pixels[i] > 156 && ++missing > maxMiss) break;
          }
        }
        if (x < width && missing <= maxMiss) {
          if (start < 0) start = x;
        } else if (start >= 0) {
          if (x - start <= gap * .6) centers.push((start + x - 1) / 2);
          start = -1;
        }
      }
      lines.push(centers);
    }
    const tolerance = Math.max(2, gap * .24);
    return lines[0].filter(x => lines.slice(1).every(xs => xs.some(v => Math.abs(v - x) <= tolerance)));
  }

  // 오선 위의 꺾인 괄호와 그 안의 숫자를 함께 검사한다. 단위는 오선 한 칸.
  function endingNumber(canvas, edge, top, gap) {
    if (!(gap >= 6 && gap <= 100 && edge >= 0 && top > gap * 2)) return 0;
    const x0 = Math.max(0, Math.floor(edge - gap * 1.6));
    const y0 = Math.max(0, Math.floor(top - gap * 6.5));
    const w = Math.min(canvas.width - x0, Math.ceil(gap * 9));
    const h = Math.floor(top - y0);
    if (w < gap * 6 || h < gap * 2 || y0 + h > canvas.height) return 0;
    const p = canvas.getContext('2d').getImageData(x0, y0, w, h).data;
    const ink = (x,y) => p[(y*w+x)*4+1] < 165;
    const g = n => Math.round(n * gap);
    for (let y = 0; y < h - g(2); y++) {
      // 가로선의 시작점에 아래로 내려가는 획이 있어야 한다.
      let x = Math.min(w-1, g(5.6));
      if (!ink(x,y)) continue;
      while (x > 0 && ink(x-1,y)) x--;
      if (Math.abs(x+x0-edge) > gap || x+g(4.8) >= w) continue;
      let span = 0;
      while (span < g(4.8) && ink(x+span,y)) span++;
      if (span < g(4.8)) continue;
      let hook = 0;
      for (let j = 1; j <= g(1.9); j++) {
        for (let i = x; i <= x+g(.2); i++) if (ink(i,y+j)) { hook++; break; }
      }
      if (hook < g(1.7)) continue;
      // 1은 곧은 세로획, 2는 오른쪽 위에서 왼쪽 아래로 내려간 뒤 가로로 끝난다.
      let l = w, r = -1, t = h, b = -1;
      const last = Math.min(h-1,y+g(2.5));
      for (let i = x+g(.42); i <= x+g(2); i++) {
        let hit = false;
        for (let j = y+g(.34); j <= last; j++) if (ink(i,j)) {
          hit = true; l = Math.min(l,i); r = i; t = Math.min(t,j); b = Math.max(b,j);
        }
        if (!hit && r >= 0) break;
      }
      const height = b-t+1, width = r-l+1;
      if (height < gap*.78 || height > gap*1.65 || width < 2 || l-x > gap*1.45) continue;
      const row = f => {
        const j = t+Math.round(f*(height-1));
        let sum = 0, n = 0;
        for (let i=l; i<=r; i++) if (ink(i,j)) { sum += i-l; n++; }
        return { pos: n ? sum/n/width : NaN, n };
      };
      const upper = row(.3), lower = row(.77);
      if (width/height < .51 && Math.abs(upper.pos-lower.pos) <= .2) return 1;
      if (width/height >= .45 && width/height < .9 && upper.pos-lower.pos > .28 &&
          Math.max(row(.94).n,row(1).n) >= width*.65) return 2;
    }
    return 0;
  }

  // 기타별 조성 추정이 다를 때 높은음자리표 뒤의 샵 배열을 독립적으로 확인한다.
  function printedSharps(canvas,q) {
    const g=q.g, right=Math.ceil(q.headEnd);
    if (!(g>=10 && right>3*g && right<=canvas.width)) return 0;
    const left=Math.max(0,Math.floor(right-12*g)), top=Math.floor(q.top-2.5*g);
    const w=right-left,h=Math.ceil(8*g);
    if (top<0 || top+h>canvas.height) return 0;
    const px=canvas.getContext('2d').getImageData(left,top,w,h).data;
    const dark=(x,y)=>px[4*(y*w+x)+1]<165;
    const strokes=[];
    for (let x=0;x<w;x++) {
      let run=0;
      for (let y=0;y<=h;y++) {
        if (y<h && dark(x,y)) { run++; continue; }
        if (run>2.1*g && run<3.15*g) {
          const mid=(top+y-run/2-q.top)/g;
          const last=strokes[strokes.length-1];
          if (last && x===last.end+1 && Math.abs(mid-last.mid)<.32) last.end=x;
          else strokes.push({x,end:x,mid});
        }
        run=0;
      }
    }
    const steps=[0,1.5,-.5,1,2.5,.5,2];
    let best=0;
    for (let i=0;i<strokes.length;i++) {
      let count=0, prev=-1;
      for (let j=i;j+1<strokes.length && count<7;j+=2) {
        const a=strokes[j], b=strokes[j+1], dx=(b.x-a.x)/g, mid=(a.mid+b.mid)/2;
        if (dx<.32 || dx>.72 || Math.abs(a.mid-b.mid)>.42 ||
            Math.abs(mid-steps[count])>.28 || (prev>=0 && (a.x-prev<.8*g || a.x-prev>1.6*g))) break;
        const x=Math.round((a.end+b.x)/2), y=Math.round(q.top-top+steps[count]*g);
        if (![-.5,.5].every(d=>[-.1,0,.1].some(k=>dark(x,y+Math.round((d+k)*g))))) break;
        prev=a.x; count++;
      }
      if (count>=2 && w-prev<3*g) best=Math.max(best,count);
    }
    return best;
  }

  // 여러 단 악보의 빠르기는 첫 TAB보다 위에 있는 멜로디 오선을 기준으로 읽는다.
  // 4분음표와 등호가 확인될 때만 기존 숫자 분류기를 쓴다.
  function melodyTempo(canvas, staff, left) {
    const E = root.ScoreV3, g = staff.g;
    if (!canvas || !E || !(g >= 8)) return 0;
    const x = Math.max(0, Math.floor(left - 2*g)), y = Math.max(0, Math.floor(staff.top - 12*g));
    const w = Math.min(canvas.width-x, Math.ceil(32*g)), h = Math.floor(staff.top-2*g)-y;
    if (w < 5*g || h < 3*g) return 0;
    const data = canvas.getContext('2d').getImageData(x,y,w,h).data;
    const gray = new Uint8Array(w*h);
    for (let i=0; i<gray.length; i++) gray[i] = data[i*4+1];
    const cs = E.components(gray,w,h,0,0,w-1,h-1).sort((a,b)=>a.box[0]-b.box[0]);
    const lines = cs.filter(c=>c.w>=.55*g && c.w<=1.7*g && c.h<=.22*g && c.w>=4*c.h);
    for (const a of lines) for (const b of lines) {
      const dy = b.box[1]-a.box[1];
      if (dy<.18*g || dy>.55*g || Math.abs(a.box[0]-b.box[0])>.14*g ||
          Math.abs(a.box[2]-b.box[2])>.14*g) continue;
      const mid = (a.box[1]+b.box[3])/2, right = Math.max(a.box[2],b.box[2]);
      const mark = cs.find(c=>c.box[2]<a.box[0] && a.box[0]-c.box[2]<1.7*g &&
        c.h>2*g && c.h<4.8*g && c.w>.65*g && c.w<1.6*g &&
        c.box[3]>mid && c.box[3]-mid<g);
      if (!mark) continue;
      // 2분음표의 빈 머리, 점음표, 꼬리가 있는 기호는 다른 박 단위이므로 제외한다.
      const [l,t,r,d] = mark.box;
      const filled = (u,v) => gray[Math.round(t+(d-t)*v)*w+Math.round(l+(r-l)*u)]<160;
      if (mark.n > .42*mark.w*mark.h || ![.35,.5,.65].every(u=>filled(u,.88)) || filled(.5,.3) ||
          cs.some(c=>c.box[0]>r && c.box[2]<a.box[0] && c.box[3]>=mid && c.n>=.025*g*g)) continue;
      const ds = cs.filter(c=>c.box[0]>right && c.box[0]<right+5.5*g &&
        c.h>=.7*g && c.h<=2.1*g && Math.abs((c.box[1]+c.box[3])/2-mid)<.45*g);
      if (ds.length<2 || ds.length>3 || ds[0].box[0]-right>1.35*g ||
          ds.some((c,i)=>Math.abs(c.h-ds[0].h)>.24*g || (i && c.box[0]-ds[i-1].box[2]>.65*g))) continue;
      const digits = E.templates().filter(t=>/^\d$/.test(t.label));
      const hits = ds.map(c=>{
        const hit = E.classify(E.crop(gray,w,h,c.box),digits);
        // 축소하면 1의 위아래 획이 희미해진다. 좁은 글자 안의 긴 세로획을 확인한다.
        if (c.w/c.h<.33 && c.h>=13 && hit.score<.74) {
          for (let col=c.box[0]; col<=c.box[2]; col++) {
            let ink=0;
            for (let row=c.box[1]; row<=c.box[3]; row++) if (gray[row*w+col]<160) ink++;
            if (ink>=.88*c.h) return {label:'1', thinOne:true};
          }
        }
        return hit;
      });
      if (!hits.every(v=>v.thinOne || (v.score>=.74 && v.margin>=.045))) continue;
      const bpm = Number(hits.map(v=>v.label).join(''));
      if (bpm>=40 && bpm<=260 && hits[0].label!=='0') return bpm;
    }
    return 0;
  }

  // 여러 단 악보의 멜로디만 재검사한다. 오선 간격을 기준으로 기둥 끝과 연결선을 찾는다.
  function melodyReader(canvas, staff, g) {
    if (!canvas || !(g >= 10)) return null;
    const top = Math.max(0, Math.floor(staff.top - 6*g)), w = canvas.width;
    const h = Math.min(canvas.height - top, Math.ceil(staff.bot + 6*g - top));
    const data = canvas.getContext('2d').getImageData(0,top,w,h).data;
    const ink = (x,y) => x>=0 && x<w && data[4*((y-top)*w+x)+1] < 155;
    function stem(e) {
      const mid = Math.round(staff.bot - (e.step ?? 0)*g/2);
      let best = null;
      for (let x=Math.floor(e.x); x<=Math.ceil(e.x); x++) {
        let start = null;
        for (let y=mid-Math.ceil(6*g); y<=mid+6*g; y++) {
          if (ink(x,y)) { if (start===null) start=y; continue; }
          if (start===null) continue;
          const len = y-start;
          if (len>2.7*g && len<5.8*g && (!best || len>best.len) &&
              (e.step==null || Math.min(Math.abs(mid-start),Math.abs(mid-y))<g)) {
            const up = mid-start > y-mid;
            best = {len, tip:up ? start : y-1, dir:up ? 1 : -1};
          }
          start=null;
        }
      }
      return best;
    }
    function duration(e,s) {
      if (!s || e.head==='open' || e.dots || e.units>4) return e.units;
      let beams=0;
      for (const side of [-1,1]) {
        const votes = [.32,.45,.57].map(d=>{
          const x=Math.round(e.x+side*d*g);
          let n=0, run=0;
          for (let k=-Math.round(.36*g); k<=1.8*g; k++) {
            if (ink(x,s.tip+k*s.dir)) run++;
            else {
              if (run>=.23*g && (n || k-run<.96*g)) n++;
              run=0;
            }
          }
          return n;
        });
        beams=Math.max(beams,votes.sort((a,b)=>a-b)[1]);
      }
      return beams>2 ? e.units : 4/(2**beams);
    }
    // 같은 높이의 두 음 사이에서 임시표로 분류된 기둥을 확인한다.
    // 오른쪽 음과 이어지는 빔과 독립된 검은 머리가 모두 있어야 한다.
    function missingNote(prev,e,left,right) {
      if (!e.acc || prev?.step==null || prev.step!==e.step || prev.acc ||
          left?.dir!==1 || right?.dir!==1 || e.x-prev.x<3*g || e.x-prev.x>6*g) return null;
      const y=Math.round(staff.bot-e.step*g/2);
      let first, last;
      for (let x=Math.ceil(prev.x+1.3*g); x<e.x-1.6*g; x++) {
        const s=stem({x,step:e.step});
        if (!s || s.dir!==1 || Math.abs(s.tip-right.tip)>.5*g) continue;
        if (last!=null && x>last+1) return null;
        if (first==null) first=x;
        last=x;
      }
      if (first==null || last-first>.25*g) return null;
      const x=(first+last)/2;
      const note={x,step:e.step,head:'fill',dots:0,acc:false,rest:false,units:2,kind:'8'};
      const s=stem(note);
      if (duration(note,s)!==2 || duration(e,right)!==2) return null;
      for (const dx of [-.85,-.6,-.35]) {
        for (const dy of [-.18,0,.18]) {
          if (!ink(Math.round(x+dx*g),Math.round(y+dy*g))) return null;
        }
      }
      // 실제 임시표가 들어갈 만한 세로획이 남아 있으면 보류한다.
      for (let k=last+1; k<e.x-1.35*g; k++) {
        if (ink(k,Math.round(y-.65*g)) && ink(k,y) && ink(k,Math.round(y+.65*g))) return null;
      }
      for (let k=last+1; k<e.x; k++) {
        const tip=s.tip+(right.tip-s.tip)*(k-x)/(e.x-x);
        if (![.12,.32].every(d=>ink(k,Math.round(tip+d*g)))) return null;
      }
      return note;
    }
    return (events,unit) => {
      if (!events.length || events.reduce((sum,e)=>sum+e.units,0)===unit) return events;
      if (events.every(e=>e.rest || e.units===1) && events.reduce((sum,e)=>sum+e.units*(e.rest ? 1 : 2),0)===unit) return events;
      const stems=events.map(e=>e.rest ? null : stem(e));
      const out=[];
      events.forEach((e,i)=>{
        const next=events[i+1];
        // 제자리표의 짧은 세로획이 빈 음표로 중복 검출된 경우
        if (e.head==='open' && e.units<=2 && !stems[i] && next?.acc && stems[i+1] &&
            next.x-e.x<1.35*g && Math.abs(next.step-e.step)===1) return;
        const recovered=missingNote(events[i-1],e,stems[i-1],stems[i]);
        if (recovered) {
          out.push(recovered,{...e,acc:false,units:2,kind:'8'});
          return;
        }
        let units=duration(e,stems[i]);
        // 점16분으로 읽힌 음이 단일 빔이고 다음 음이 16분일 때 점8분을 재검토한다.
        if (e.dots===1 && e.units===1.5 && e.head==='fill' && stems[i] &&
            next?.units===1 && stems[i+1] && duration(next,stems[i+1])===1 &&
            duration({...e,dots:0},stems[i])===2) units=3;
        out.push(e.rest ? e : {...e,units});
      });
      if (out.reduce((sum,e)=>sum+e.units,0)!==unit) return events;
      return out;
    };
  }

  // 같은 높이의 두 음 사이에서 볼록한 잉크와 양쪽의 빈 공간을 함께 검사한다.
  // 가로 오선·빔과 세로 기둥만으로는 통과할 수 없다.
  function arcReader(canvas, staff, g) {
    const y0 = Math.max(0, Math.floor(staff.top - 5*g));
    const h = Math.min(canvas.height - y0, Math.ceil(staff.bot + 5*g - y0));
    const w = canvas.width;
    const data = canvas.getContext('2d').getImageData(0,y0,w,h).data;
    const dark = (x,y) => data[4*((Math.round(y)-y0)*w+Math.round(x))+1] < 150;
    return (a,b,y,tab) => {
      const dist = b-a;
      const short = !tab && dist < 2.1*g;
      if (!(dist >= g*(tab ? .98 : 1.45) && dist <= g*(tab ? 3.6 : 9))) return false;
      for (const side of [1,-1]) {
        // 음표 기둥은 머리 중심에서 좌우로 반 칸 정도 벗어나 있다.
        const dx = tab ? 0 : -side*g*.55;
        // 좁은 붙임줄은 양쪽의 같은 높이에 채워진 음표 머리가 있는지 먼저 검사한다.
        if (short && ![a,b].every(x => [-.18,0,.18].every(d =>
          dark(x+dx-.18*g,y+d*g) && dark(x+dx+.18*g,y+d*g)))) continue;
        const inset = tab ? 0 : short ? .42*g : .35*g;
        const left = a+dx+inset, width = dist-2*inset;
        for (const rise of [.44,.6,.8]) for (let base=.5; base<=1.32; base+=.1) {
          let hits=0, clear=0, middle=0;
          for (let i=1; i<=15; i++) {
            const t=i/16, x=left+width*t, yy=y+side*g*(base+rise*4*t*(1-t));
            if (dark(x,yy) || dark(x,yy-1) || dark(x,yy+1)) {
              hits++;
              if (i>=6 && i<=10) middle++;
            }
            if (!dark(x,yy-side*g*.24) && !dark(x,yy+side*g*.24)) clear++;
          }
          if (hits>=14 && middle===5 && clear>=(tab ? 7 : 10)) {
            // 중앙 높이의 검은 선이 양끝까지 그대로 이어지면 직선이다.
            const peak = y + side*g*(base+rise);
            let contrast = 0;
            for (const j of [-1,0,1]) {
              if (!dark(left+width/2,peak+j)) continue;
              for (const t of [.02,.08,.92,.98]) if (!dark(left+width*t,peak+j)) contrast++;
            }
            if (contrast >= 4) return true;
          }
        }
      }
      return false;
    };
  }

  // 4/4 TAB의 쉼표–화음–쉼표–반복 빗금. 이미 읽은 리듬 검사 영역을 재사용한다.
  function repeatChord(bar,s,dk,canvas,tuning,previous) {
    const g=s.gap, left=bar._x[0], right=bar._x[1];
    if (s.lines.length!==6 || g<12 || !tuning || tuning.length!==6 || right-left<10*g) return;
    const notes=bar.beats.filter(b=>b.notes.length);
    if ((!notes.length && !previous) || notes.length>4 || bar.beats.some(b=>b.lyric || b.chord || b.grace)) return;
    const chord=notes.find(b=>b.src && b.notes.some(n=>n.string===5) &&
      b.notes.every(n=>n.string>=4 && !n.dead && !n.tieDest && !n.tieOrigin));
    if (chord && chord.notes.length>2) return;
    const ink=(cx,u,v)=>dk(cx+u*g,s.top+v*g);
    const near=(cx,u,v)=>[-.09,0,.09].some(d=>ink(cx,u+d,v));
    const rest=cx=>near(cx,.16,1.36) && near(cx,-.16,1.78) && near(cx,.1,2.27) &&
      near(cx,-.24,2.7) && near(cx,.29,2.7) && !ink(cx,-.43,1.38) && !ink(cx,.4,1.75) && !ink(cx,0,3.65);
    const slashAt=stem=>{
      if (!ink(stem,0,5.7) || !ink(stem,0,6.15) || !ink(stem,0,4.5) ||
          !ink(stem,0,3.5) || ink(stem,0,1.6)) return false;
      if (![.04,.22,.42,.62,.8,1].every(u=>near(stem,u,2.58-u)) ||
          ink(stem,.78,2.54) || ink(stem,.07,1.63) || ink(stem,-.4,2.44)) return false;
      return true;
    };
    const findRest=c=>[0,-.1,.1,-.2,.2].map(d=>c+d*g).find(rest);
    const makeBeats=(chord,ns,a,x,b,slash,repeat,extra)=>{
      // 기둥 위의 독립된 점은 음을 짧게 친다는 표시다. 두 박을 각각 확인한다.
      const dot=(cx,level)=>{
        for (let dx=-.16;dx<=.17;dx+=.08) for (let dy=-.16;dy<=.17;dy+=.08) {
          const u=cx+dx*g, v=level+dy;
          if ([0,.07,-.07].every(d=>ink(u,d,v) && ink(u,0,v+d)) &&
              [.36,-.36].every(d=>!ink(u,d,v) && !ink(u,0,v+d))) return true;
        }
        return false;
      };
      const beat=(x,play,short,units=4)=>({units,rest:!play,
        notes:play?ns.map(n=>({string:n.string,fret:n.fret,pitch:n.pitch,...(short?{staccato:true}:{})})):[],
        src:{...chord.src,x}});
      const out=[beat(a,false),beat(x,true,dot(x,repeat ? .5 : -1.3))];
      if (extra) out.push(beat(b,false,false,2),beat(extra,true,dot(extra,.5),2));
      else out.push(beat(b,false));
      out.push(beat(slash,true,dot(slash,.5)));
      return out;
    };
    // 같은 줄의 직전 마디에서 검증한 화음만 이어받는다. 빈 마디나 다른 파트는 건너뛰지 않는다.
    if (!chord) {
      if (!previous || notes.some(bt=>!bt.src || bt.notes.length!==1 || bt.notes.some(n=>n.dead || n.tieDest || n.tieOrigin))) return;
      const hits=[];
      for (let stem=Math.ceil(left+g);stem<right-g;stem++) {
        if (!slashAt(stem)) continue;
        hits.push(stem+.59*g);
        stem+=Math.floor(.8*g);
      }
      if (hits.length!==2 && hits.length!==3) return;
      const x=hits[0], slash=hits[hits.length-1], gap=(slash-x)/2;
      if (gap<2.5*g || gap>9*g || x-gap<left || right-slash>1.6*gap) return;
      const a=findRest(x-gap);
      if (a==null) return;
      // 쉼표나 빗금 자리를 벗어난 숫자가 있으면 다른 화음이므로 보류한다.
      if (notes.some(bt=>![a,x,x+gap,...hits].some(v=>Math.abs(bt.src.x-v)<.75*g))) return;
      const last=previous[previous.length-1];
      if (!last?.notes || last.notes.length!==2) return;
      if (hits.length===2) {
        const b=findRest(x+gap);
        if (b!=null) return makeBeats(last,last.notes,a,x,b,slash,true);
        return;
      }
      // 셋째 박이 8분쉼표와 꼬리 달린 빗금으로 나뉘는 경우.
      const extra=hits[1], b=x+gap;
      if (Math.abs(extra-(x+1.5*gap))>.28*g) return;
      const hook=[0,-.08,.08].some(d=>[-.05,0].some(u=>near(extra,.52+u,4.3+d) && near(extra,.16+u,5.3+d) && near(extra,-.24+u,5.8+d)));
      const eighth=near(b,-.24,1.5) && near(b,.31,1.6) && near(b,.1,2.6);
      if (hook && eighth) return makeBeats(last,last.notes,a,x,b,slash,true,extra);
      return;
    }
    const x=chord.src.x;
    for (let stem=Math.round(right-8*g);stem<right-1.5*g;stem++) {
      if (!slashAt(stem)) continue;
      const slash=stem+.59*g, gap=(slash-x)/2;
      if (gap<2.5*g || gap>9*g || x-gap<left || right-slash>1.6*gap) continue;
      const a=findRest(x-gap), b=findRest(x+gap);
      if (a==null || b==null) continue;
      if (notes.some(bt=>bt!==chord && (bt.notes.length!==1 || !bt.src ||
          bt.notes.some(n=>n.tieOrigin || n.tieDest || n.dead) ||
          ![a,b,slash].some(v=>Math.abs(v-bt.src.x)<g)))) continue;
      const ns=chord.notes.map(n=>({...n}));
      if (ns.length===1) {
        // 겹친 두 번째 줄의 숫자는 실제 픽셀에서 독립적으로 다시 읽는다.
        const E=root.ScoreV3, r=Math.floor(g*.5), w=2*r+1;
        const p=canvas.getContext('2d').getImageData(Math.round(x)-r,Math.round(s.lines[1].y)-r,w,w).data;
        const gray=new Uint8Array(w*w);
        for (let i=0;i<gray.length;i++) gray[i]=p[4*i+1];
        const glyphs=E.components(gray,w,w,0,0,w-1,w-1).filter(c=>c.h>.61*g && c.w>.38*g && c.w<.87*g);
        if (glyphs.length!==1) return;
        const hit=E.classify(E.crop(gray,w,w,glyphs[0].box),E.templates().filter(t=>/^\d$/.test(t.label)));
        if (hit.score<.77 || (hit.margin<.02 && Number(hit.label)!==ns[0].fret)) return;
        ns.push({string:4,fret:+hit.label,pitch:tuning[4]+Number(hit.label)});
      }

      // 위아래 숫자가 5와 6·8로 갈리면 두 글자의 열린 획과 전체 모양을 함께 확인한다.
      if (ns.some(n=>n.fret===5) && ns.some(n=>n.fret===6 || n.fret===8)) {
        const open=v=>!ink(x,-.2,v+.21) && [-.24,-.18,-.12].some(d=>!ink(x,.2,v+d)) &&
          ink(x,.2,v+.21) && ink(x,-.2,v-.17);
        if (open(0) && open(1)) {
          let diff=99;
          for (const shift of [-1,0,1]) {
            let mismatch=0;
            for (let i=-4;i<=4;i++) for (let j=-5;j<=5;j++)
              if (ink(x,i*.075,j*.07)!==ink(x,i*.075,1+j*.07+shift/g)) mismatch++;
            diff=Math.min(diff,mismatch);
          }
          if (diff<=17) for (const n of ns) {
            n.fret=5; n.pitch=tuning[n.string]+5;
          }
        }
      }
      return makeBeats(chord,ns,a,x,b,slash,false);
    }
  }

  // 사진에서 기둥과 꼬리가 1·2로 읽힐 수 있다. 숫자 자리에서 줄이 끊기지 않고
  // 세로획이 두 줄을 지나 실제 프렛 바로 위까지 이어질 때만 중복 후보를 뺀다.
  function filterPhotoStems(model,ctx) {
    for (const s of model.staves || []) {
      const g=s.gap;
      if (!(g>=10 && s.lines.length===6)) continue;
      const ds=model.digits.filter(d=>!d.reject && !d.ignored && !d.merged && d.box &&
        d.y>=s.top-.25*g && d.y<=s.bot+.25*g);
      const ones=ds.filter(d=>d.narrow1 && d.label==='1' && !d.verified && !d.twoDigit);
      if (!ds.length) continue;
      const y0=Math.max(0,Math.floor(s.top-g)), w=ctx.canvas.width;
      const px=ctx.getImageData(0,y0,w,Math.ceil(s.bot+g-y0)).data;
      const ink=(x,y)=>px[4*((Math.round(y)-y0)*w+Math.round(x))+1]<155;
      const line=d=>{
        for (let dx=-Math.ceil(.6*g);dx<=.6*g;dx++)
          if (![0,-1,1].some(dy=>ink(d.x+dx,d.y+dy))) return false;
        return true;
      };
      for (const d of ones) {
        const fret=ds.find(f=>Math.abs(f.x-d.x)<.26*g && Math.abs(f.y-d.y-2*g)<.25*g &&
          !f.narrow1 && f.score>.7 && !line(f));
        if (!fret || !line(d)) continue;
        const stem=[-1,0,1].some(dx=>{
          for (let y=-Math.floor(1.25*g);y<.98*g;y++) if (!ink(d.x+dx,d.y+y)) return false;
          return true;
        });
        if (!stem) continue;
        d.ignored=true;
        const flag=ds.find(f=>f.label==='2' && f.score<.77 && !f.verified && !f.twoDigit &&
          Math.abs(f.y-d.y+g)<.2*g && f.x>d.x && f.x-d.x<.4*g && line(f));
        if (flag) flag.ignored=true;
      }
      // 기둥 중간이 1로 검출되지 않은 경우에도, 윗줄을 통과하는 긴 세로획과
      // 바로 아래 프렛이 동시에 보이면 꼬리를 별도의 2로 세지 않는다.
      for (const d of ds) {
        if (d.ignored || d.label!=='2' || d.score>=.77 || d.verified || d.twoDigit ||
            d.paren || d.vec || !line(d)) continue;
        const fret=ds.find(f=>!f.ignored && !f.narrow1 && f.score>.7 &&
          Math.abs(f.y-d.y-3*g)<.25*g && d.x-f.x>.08*g && d.x-f.x<.4*g && !line(f));
        if (!fret) continue;
        if ([-1,0,1].some(dx=>{
          for(let k=-Math.floor(.35*g);k<1.95*g;k++) if(!ink(fret.x+dx,d.y+k)) return false;
          return true;
        })) d.ignored=true;
      }
      // 4분쉼표의 위쪽 꺾임과 아래 갈고리를 줄 사이에서 확인한다.
      // 서로 다른 위치에서 같은 모양이 반복된 경우에만 누락된 쉼표를 추가한다.
      const centers=[];
      const scanY=s.top+1.38*g;
      for (let x=Math.ceil(s.x0+3*g);x<s.x1-g;x++) {
        if (!ink(x,scanY)) continue;
        const begin=x;
        while(x<s.x1 && ink(x,scanY)) x++;
        if (x-begin<.36*g || x-begin>.78*g) continue;
        const cx=(begin+x-1)/2-.2*g;
        const mark=(u,v)=>ink(cx+g*u,s.top+g*v);
        const near=(u,v)=>[-.08,0,.08].some(dx=>mark(u+dx,v));
        if (!near(-.16,.64) || !near(.04,.84) || !near(-.16,1.78) ||
            !near(.08,2.26) || !near(-.26,2.7) || !near(.32,2.7) ||
            !near(-.16,3.17) || mark(-.4,1.34) || mark(.41,1.8) ||
            mark(-.29,2.26) || mark(.32,3.25) || mark(0,3.64)) continue;
        if (ds.some(d=>!d.ignored && Math.abs(d.x-cx)<.8*g)) continue;
        centers.push(cx);
      }
      if (centers.length>=2 && model.rests) for (const x of centers) {
        // 일부 음이 누락된 마디에서 쉼표만 넣어 전체 박자가 흐트러지지 않게 한다.
        const edges=s.bars || [];
        const left=edges.filter(v=>v<x).pop() ?? s.x0, right=edges.find(v=>v>x) ?? s.x1;
        const positions=centers.concat(ds.filter(d=>!d.ignored).map(d=>d.x))
          .filter(v=>v>left+.6*g && v<right-.6*g).sort((a,b)=>a-b);
        if (positions.filter((v,i)=>!i || v-positions[i-1]>g).length<4) continue;
        if (model.rests.some(r=>Math.abs((r.box[0]+r.box[2])/2-x)<g &&
            r.box[3]>=s.top && r.box[1]<=s.bot)) continue;
        model.rests.push({photoQuarter:true,kind:'rest',label:'qrest',box:[x-.5*g,s.top+.5*g,x+.5*g,s.top+3.5*g]});
      }
    }
  }

  // 기존 분류기가 만든 16×24 명암 특징을 재사용한다. 5는 오른쪽 위와 왼쪽 아래가
  // 열리고 8은 양쪽이 닫힌다. 중앙의 줄과 겹치는 부분만으로는 판단하지 않는다.
  function checkFretShape(d,g) {
    if (d.ignored || d.reject || d.verified || d.vec || d.paren || d.merged ||
        d.twoDigit || d.pairLead || !/^[578]$/.test(d.label) || d.z?.length!==384) return;
    const [x,y,r,b]=d.box, w=r-x+1, h=b-y+1;
    if (w<8 || h<11 || h<g*.6 || h>g*1.15 || w/h<.55 || w/h>1.1) return;
    const ink=(l,t,r,b)=>{
      let sum=0;
      for(let j=t;j<=b;j++) for(let i=l;i<=r;i++) sum+=d.z[j*16+i];
      return sum/((r-l+1)*(b-t+1));
    };
    const ul=ink(2,6,4,8), ur=ink(11,6,14,8);
    const ll=ink(1,16,4,18), lr=ink(11,16,14,18);
    let value;
    if (String(d.label)==='8' && ul>.58 && ur<.32 && ll<.32 && lr>.56 &&
        ink(3,2,12,3)>.68 && ink(5,10,10,12)>.6 && ink(7,7,10,8)<.42)
      value='5';
    if (String(d.label)==='5' && ul>.58 && ur>.58 && ll>.58 && lr>.58 &&
        ink(6,6,9,8)<.31 && ink(6,16,9,18)<.31 && ink(5,10,10,12)>.7)
      value='8';
    // 2의 대각선은 위쪽 오른편에서 아래쪽 왼편으로 내려가며 밑줄과 만난다.
    if ((String(d.label)==='5' || (String(d.label)==='7' && d.margin<.07 && ink(10,21,12,22)>.5)) && ul<.28 && ur>.58 && lr<.25 &&
        ink(8,10,11,12)>.55 && ink(4,16,7,18)>.55 && ink(2,21,13,22)>.72)
      value='2';
    if (value) { d.was=d.label; d.label=value; }
  }

  // TAB의 두 자리 프렛. 이 페이지에서 확인한 글꼴만 비교하고 검증된 숫자는 유지한다.
  function fretPairs(model, canvas) {
    const ctx = canvas.getContext('2d');
    if (photos.has(canvas)) filterPhotoStems(model,ctx);
    const rows = [], samples = [], pending = [];
    for (const s of model.staves || []) {
      const g = s.gap;
      if (g < 8 || g > 100 || ![4,6].includes(s.lines.length)) continue;
      for (const line of s.lines) {
        const digits = model.digits.filter(d => d.box && !d.reject && !d.ignored && !d.merged &&
          Math.abs(d.y-line.y) < g*.2 && d.x>=s.x0 && d.x<=s.x1).sort((a,b)=>a.x-b.x);
        if (digits.length) rows.push({s,g,digits});
      }
    }
    for (const {s,g,digits} of rows) for (let k=0; k<digits.length; k++) {
      const a=digits[k], b=digits[k+1];
      if (!/^[12]$/.test(a.label) || a.verified || a.paren || a.twoDigit || a.pairLead || a.vec ||
          (k && a.x-digits[k-1].x < g*.94)) continue;
      const h=a.box[3]-a.box[1]+1;
      if (h<g*.62 || h>g*1.1 || a.box[2]-a.box[0]+1>g*.84) continue;
      const near = b && b.x-a.x <= g*.94;
      if (near && (!/^\d$/.test(b.label) || b.verified || b.paren || b.vec ||
          b.x-a.x < g*.58 || Math.abs(b.y-a.y)>g*.13 ||
          Math.abs(b.box[3]-b.box[1]+1-h)>g*.2 ||
          b.box[0]-a.box[2]-1 > g*.29 || b.box[0]<=a.box[2] ||
          (digits[k+2] && digits[k+2].x-b.x<g*.94))) continue;
      if (!near && (String(a.label)!=='1' || (b && b.x-a.x < g*1.7))) continue;
      const x=a.x,y=a.y,x2=near?b.x:x+.81*g;
      if (x2+g*.45>s.x1 || s.bars.some(v=>v>=x && v<=x2)) continue;
      const left=Math.floor(x-g*.5), top=Math.floor(y-g*1.55), w=Math.ceil(g*2.1), H=Math.ceil(g*3.4);
      const p=ctx.getImageData(left,top,w,H).data;
      const ink=(u,v)=>p[4*((Math.round(v)-top)*w+Math.round(u)-left)+1]<145;
      // 각 숫자에 별도의 기둥이 있거나 그 사이에 줄이 이어지면 두 음을 유지한다.
      const stem=u=>[-1,1].some(sign=>{
        for(let i=-Math.ceil(g*.1);i<=Math.ceil(g*.1);i++){
          let n=0;
          for(let j=8;j<=14;j++) if(ink(u+i,y+sign*j*g/10)) n++;
          if(n>=6)return true;
          if(ink(u+i,y+sign*g*1.55) && n>=5)return true;
        }
        return false;
      });
      if (stem(x)&&stem(x2)) continue;
      const mid=(x+x2)/2;
      let blank=false;
      for(let i=a.box[2]+1; i<(near?b.box[0]:x+g*.55); i++)
        if(!ink(i,y)&&!ink(i,y-1)&&!ink(i,y+1)){blank=true;break;}
      if (!blank) continue;
      const shared=stem(mid);
      if (!shared) continue;
      const shape=[];
      for (let j=-7;j<=7;j++) for (let i=-6;i<=6;i++)
        shape.push(+ink(x2+i*g/18,y+(j+1)*g/18));
      // 2는 아래 가로획이 넓고 가운데 왼쪽은 비어 있다. 7과 혼동할 때 확인한다.
      const rowInk=(j,from,to)=>shape.slice(j*13+from,j*13+to).reduce((sum,v)=>sum+v,0);
      const two = Math.max(rowInk(13,0,13),rowInk(14,0,13))>=10 &&
        rowInk(6,0,4)+rowInk(7,0,4)<=1 && rowInk(5,7,13)>=2 && rowInk(11,1,7)>=2;
      const item={a,b:near?b:null,shape,g,x2,two};
      if (near && +(''+a.label+b.label)<=24) samples.push(item);
      else if (!near && shared && a.score>=.75) pending.push(item);
    }
    function merge({a,b,g,x2},tail) {
      const box=b?b.box:[0,a.box[1],Math.round(x2+.33*g),a.box[3]];
      a.was=a.label;
      a.label=String(a.label)+tail;
      a.box=[a.box[0],Math.min(a.box[1],box[1]),box[2],Math.max(a.box[3],box[3])];
      a.x=(a.box[0]+a.box[2])/2;
      a.twoDigit=true; a.pairLead=true;
      if(b){b.merged=true;b.ignored=true;b.reject=true;}
    }
    // 점이 닿아 뒷자리가 누락된 경우 두 사례의 일치 또는 모양 검증과 기준 표본의 일치를 요구한다.
    for (const sample of samples) {
      sample.tail=String(sample.b.label);
      if (sample.two && sample.tail==='7' && sample.b.score<.8 &&
          samples.some(ref=>ref.two && ref.b.label==='2' &&
            ref.shape.filter((v,i)=>v!==sample.shape[i]).length<=31)) sample.tail='2';
    }
    for (const item of pending) {
      const votes = new Set();
      let count=0;
      for (const sample of samples) {
        if (Math.abs(sample.g-item.g)>item.g*.1) continue;
        let diff=0;
        for (let j=0;j<item.shape.length;j++) if(item.shape[j]!==sample.shape[j])diff++;
        if (diff<=31) { votes.add(sample.tail); count++; }
      }
      if(votes.size===1 && (count>=2 || (item.two && votes.has('2'))))merge(item,[...votes][0]);
    }
    for (const item of samples) merge(item,item.tail);
    for (const {g,digits} of rows) for (const d of digits) checkFretShape(d,g);
    // 0과 9를 혼동한 경우 위쪽 구멍, 가운데 가로획, 왼쪽 아래 열린 획을 함께 확인한다.
    for (const {g,digits} of rows) for (const d of digits) {
      if (String(d.label)!=='0' || d.ignored || d.verified || d.vec || d.paren || d.score>.86) continue;
      const [x,y,right,bottom]=d.box, w=right-x+1, h=bottom-y+1;
      if(w<8 || h<11 || h<g*.63 || h>g*1.15 || w/h<.55 || w/h>1.1) continue;
      const p=ctx.getImageData(x,y,w,h+2).data;
      for (let dy=0;dy<=2;dy++){
        const dark=(u,v)=>p[4*((Math.round(v*(h-1))+dy)*w+Math.round(u*(w-1)))+1]<145;
        const row=(v,l,r)=>{
          let count=0;
          for(let i=l;i<=r;i++)if(dark(i/10,v))count++;
          return count;
        };
        const hole=[.32,.39].every(v=>row(v,4,6)<=1 && dark(.15,v) && dark(.85,v));
        const belt=[.56,.61,.66].some(v=>row(v,2,8)>=6);
        const tail=[.76,.81,.86].filter(v=>row(v,1,4)<=1 && row(v,6,9)>=2).length;
        if(hole && belt && tail>=2 && row(.96,1,6)>=3) {
          d.was=d.label; d.label='9'; break;
        }
      }
    }
    for (const {g,digits,s} of rows) for(const d of digits) {
      if (d.ignored || d.verified || d.vec || d.paren || !/^[59]$/.test(d.label)) continue;
      const [x,y,r,b]=d.box, w=r-x+1, h=b-y+1;
      if(w<5 || h<7 || w>g || h>g*1.25) continue;
      if(String(d.label)==='5' && d.score<.74 &&
         s.rhythm?.stems?.some(t=>Math.abs(t.x-d.x)<g*.4)) {
        // 숫자 밑에는 줄이 끊긴다. 줄이 기둥과 꼬리를 그대로 가로지르면 가짜 5다.
        const p=ctx.getImageData(x-2,y,w+4,h).data;
        for(let j=Math.floor(h*.3);j<h*.7;j++){
          let i=0;
          while(i<w+4 && p[(j*(w+4)+i)*4+1]<150)i++;
          if(i===w+4){ d.ignored=true; break; }
        }
      }
      if(String(d.label)==='9' && d.score>=.75 && (s.rhythm?.stems?.length||0)>=4) {
        const len=Math.round(1.45*g), p=ctx.getImageData(Math.round(d.x)-2,b+Math.round(g*.65),5,len).data;
        for(let i=0;i<5;i++){
          let j=0;
          while(j<len && p[(j*5+i)*4+1]<150)j++;
          if(j===len){d.pixelStem=true;break;}
        }
      }
    }
  }

  function create(reader) {
    async function tiedAnalyzer() {
      await reader.ready();
      const V4 = root.ScoreV4;
      if (!V4 || !V4.analyze || !V4.markTied) return null;
      return function tiedBoxes(r, n) {
        let m = null;
        try { m = V4.analyze(r.canvas, { first: false }); V4.markTied(m); } catch (e) { console.warn('붙임줄 읽기 실패', n, e); return []; }
        const W = r.canvas.width, H = r.canvas.height, out = [];
        for (const d of m.digits) {
          if (!d.tied || d.reject || !d.box) continue;
          const st = m.staves.find(q => d.y >= q.top - 1 && d.y <= q.bot + 1); if (!st) continue;
          const ln = st.lines.reduce((a, b) => Math.abs(b.y - d.y) < Math.abs(a.y - d.y) ? b : a, st.lines[0]);
          // 줄 색: 그 줄의 숫자 옆 자리 밝기
          let ink = 34; try { const xx = Math.max(0, Math.round(d.box[0] - st.gap * .6)), yy = Math.round(ln.y); ink = Math.max(70, Math.min(150, (r.gray[yy * r.W + xx] || 34) + 30)); } catch (e) { /* 기본 */ }
          const ex = Math.max(3, (d.box[2] - d.box[0] + 1) * .3), ey = Math.max(3, (d.box[3] - d.box[1] + 1) * .22);
          out.push({ x0: (d.box[0] - ex) / W, x1: (d.box[2] + ex) / W, y0: (d.box[1] - ey) / H, y1: (d.box[3] + ey) / H, ly: ln.y / H, th: Math.max(1, (ln.b - ln.a + 1 || 1) * 0.4), ink: 'rgb(' + ink + ',' + ink + ',' + ink + ')' });
        }
        return out;
      };
    }

    async function recognize(files, { title, solfa, fresh = false, busy = () => {}, ask = async () => null, fileName, onParts }) {
      const r = await reader.recognize(files, { fretPairs, photoCanvas, title, fresh, solfa, onProgress: (i, n) => busy('악보를 읽는 중… ' + i + ' / ' + n), onStatus: t => busy(t) });
      const helper = root.AIHelp;
      const canReadLines = helper && helper.readTab && (!helper.state || helper.state().claude);
      if (onParts && reader.partTabs) { let P = null;
        try { P = await reader.partTabs(r.models, r.canvases, { repeatChord, printedSharps, melodyTempo, melodyReader, arcReader, endingNumber, alignedBarLines, title, solfa, onStatus: t => busy(t), lineRead: !canReadLines ? null : (imgs, et) => { const H = window.AIHelp; return H && H.readTab ? H.readTab(imgs, et, { title, from: 'viewer-part', fresh: fresh, onStatus: t => busy(t) }) : null; }, melodyRead: !await HOMR.available() ? null : strips => HOMR.read(strips, busy, ask, fileName) });   /* Claude 줄 읽기를 파트마다 — 프로그램이 박자를 못 맞춘 마디에만 쓴다 (12-15 21:48 「아직 못한거 한번에 다 하자''」) */ } catch (e) { console.warn('여러 단 악보', e); P = null; }
        if (P && P.parts && P.parts.length >= 3) { busy(null); const done = await onParts(P); if (done) return null; busy('악보를 읽는 중…'); } }
      let aiNote = '';
      try { const H = window.AIHelp; if (canReadLines && H.lineImages) { const t2 = await H.readTab(H.lineImages(r.canvases, r.models), r.tab, { title, from: 'viewer', fresh: fresh, onStatus: t => busy(t) });
        if (t2) { r.tab = t2; const q = t2.ai7 || {}; aiNote = ' · Claude 가 ' + (q.aiLines || 0) + '줄을 읽음' + (q.offBars ? ' (박자가 안 맞는 마디 ' + q.offBars + '개)' : ''); } } } catch (e) { console.warn('Claude 줄 읽기', e); }
      return { tab: r.tab, summary: reader.summary(r.report) + aiNote };
    }
    return { recognize, tiedAnalyzer };
  }
  root.SoohoRecognition = { create };
})(window);
