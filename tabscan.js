/* 공용 악보 인식 엔진 — 수호의 프로그램 1·2·3번이 함께 쓴다 (2026-11-29, Claude).
 * 악보 그림(사진·캡처) -> V4 인식(score-v3.js + score-v4.js + learn.js) -> 타브 자료(tabgp.js 형식) -> 기타프로 파일
 *
 *   TabScan.ready()                      인식 엔진 파일을 불러온다 (이미 있으면 그대로)
 *   TabScan.recognize(그림들, opt)        그림/파일 목록 -> { models, tab, report }
 *   TabScan.toTab(models, opt)           V4 인식 결과(모델 목록, 위에서 아래 순서) -> 타브 자료
 *   TabScan.mount(상자, opt)              "악보 사진 → 기타프로" 작은 화면을 붙인다 (1·2번에서 사용)
 *
 * 박자: 기둥에 붙은 빔·꼬리 개수로 음 길이를 정한다 (없음=4분, 1개=8분, 2개=16분). 기둥이 없으면 4분음표로 보고,
 * 마디가 박자표보다 짧아도 쉼표를 지어 넣지 않고(쉼표는 그림에서 찾은 것만, 2026-12-02), 길면 음 길이를 반씩 줄여 맞춘다. 줄 번호: 맨 위 줄 = 가장 높은 줄. */
(function (root) {
  'use strict';
  const STD = { 6: [40, 45, 50, 55, 59, 64], 4: [28, 33, 38, 43] };
  const REST_UNITS = { wrest: 16, hrest: 8, qrest: 4, erest: 2, srest: 1, trest: 1 };
  const ALLOWED = [16, 12, 8, 6, 4, 3, 2, 1];

  function base() {
    const s = document.querySelector('script[src*="tabscan.js"]');
    return s ? s.src.replace(/tabscan\.js.*$/, '') : '';
  }
  function load(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error(src + ' 을(를) 불러오지 못했어요'));
      document.head.appendChild(s);
    });
  }
  // 독립된 파일은 함께 받는다. V4는 V3가 준비된 뒤에만 실행한다.
  // 한번 실패한 선택 기능은 다음 변환에서 다시 시도한다.
  let readyP = null;
  function ready() {
    if (readyP) return readyP;
    if (root.ScoreV3 && root.ScoreV4 && root.ScoreLearn && root.TabGP && root.NoteBeat) return Promise.resolve();
    const b = base();
    const need = (name, src) => root[name] ? Promise.resolve() : load(b + src);
    const score = need('ScoreV3', 'score-v3.js?v=39919a7e7ad7').then(() => need('ScoreV4','score-v4.js?v=9e3a25b0e9ad'));
    const jobs = [score, need('TabGP','tabgp.js?v=e698160b46f4'),
      need('ScoreLearn','learn.js?v=3ca1c9a85b02').catch(() => null),
      need('NoteBeat','notebeat.js?v=d9dbc822ec95').catch(() => null)];
    readyP = Promise.allSettled(jobs).then(results => {
      const failed = results.find(result => result.status === 'rejected');
      if (failed) throw failed.reason;
    }).finally(() => { readyP = null; });
    return readyP;
  }

  // ---------- 조성 찾기 (Krumhansl 조성 윤곽) ----------
  const KK_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const KK_MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  // 장조 으뜸음 -> 조표 개수(+샵, -플랫)
  const ACC_OF = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: 6, 5: -1, 10: -2, 3: -3, 8: -4, 1: -5 };
  const MAJ_NAME = { 0: 'C', 1: 'G', 2: 'D', 3: 'A', 4: 'E', 5: 'B', 6: 'F#', 7: 'C#', '-1': 'F', '-2': 'Bb', '-3': 'Eb', '-4': 'Ab', '-5': 'Db', '-6': 'Gb', '-7': 'Cb' };
  const MIN_NAME = { 0: 'A', 1: 'E', 2: 'B', 3: 'F#', 4: 'C#', 5: 'G#', 6: 'D#', 7: 'A#', '-1': 'D', '-2': 'G', '-3': 'C', '-4': 'F', '-5': 'Bb', '-6': 'Eb', '-7': 'Ab' };
  function chordRoot(c) {
    const m = /^([A-G])([b#]?)(m(?!aj))?/.exec(String(c || '').replace(/♭/g, 'b').replace(/♯/g, '#'));
    if (!m) return null;
    return { pc: (PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? 11 : 0)) % 12, minor: !!m[3], flat: m[2] === 'b', sharp: m[2] === '#' };
  }
  /* 조성 찾기 (결과: {tonic, mode, accidentals, name, korean, doPc})
   * 1) 쓰인 음(길이 가중)·코드 음이 가장 많이 들어가는 장음계 7음 -> 조표(샵·플랫 개수) 결정
   * 2) 그 장조와 나란한조 단조 중: 조성 윤곽(Krumhansl) + 첫·끝 코드 + 마지막 박의 가장 낮은 음으로 고름 */
  function estimateKey(bars) {
    const h = new Array(12).fill(0); let flats = 0, sharps = 0, n = 0;
    const chords = [], lastLow = [];
    bars.forEach(b => b.beats.forEach(bt => {
      bt.notes.forEach(nt => { h[nt.pitch % 12] += bt.units; n++; });
      if (bt.notes.length) lastLow.push(Math.min(...bt.notes.map(x => x.pitch)) % 12);
      const r = chordRoot(bt.chord);
      if (r) { chords.push(r); h[r.pc] += 6; h[(r.pc + (r.minor ? 3 : 4)) % 12] += 3; h[(r.pc + 7) % 12] += 3; if (r.flat) flats++; if (r.sharp) sharps++; n++; }
    }));
    if (!n) return null;
    const MAJ = [0, 2, 4, 5, 7, 9, 11], total = h.reduce((a, b) => a + b, 0) || 1;
    const corr = (prof, t) => { let mx = 0, my = 0; for (let i = 0; i < 12; i++) { mx += h[i]; my += prof[i]; } mx /= 12; my /= 12; let a = 0, b = 0, c = 0; for (let i = 0; i < 12; i++) { const x = h[(i + t) % 12] - mx, y = prof[i] - my; a += x * y; b += x * x; c += y * y; } return a / (Math.sqrt(b * c) || 1); };
    // 1) 장음계 맞춤 (같으면 조성 윤곽이 높은 쪽)
    let doPc = 0, bestFit = -1, bestR = -2;
    for (let k = 0; k < 12; k++) {
      const fit = MAJ.reduce((a, d) => a + h[(k + d) % 12], 0) / total, r = Math.max(corr(KK_MAJ, k), corr(KK_MIN, (k + 9) % 12));
      if (fit > bestFit + 1e-6 || (Math.abs(fit - bestFit) <= 1e-6 && r > bestR)) { doPc = k; bestFit = fit; bestR = r; }
    }
    // 2) 장조 / 나란한조 단조
    const minT = (doPc + 9) % 12;
    let vMaj = corr(KK_MAJ, doPc), vMin = corr(KK_MIN, minT);
    const vote = (r, w) => { if (!r) return; if (r.pc === doPc && !r.minor) vMaj += w; if (r.pc === minT && r.minor) vMin += w; };
    vote(chords[0], .15); vote(chords[chords.length - 1], .3);
    if (lastLow.length) { const z = lastLow[lastLow.length - 1]; if (z === doPc) vMaj += .1; if (z === minT) vMin += .1; }
    const mode = vMin > vMaj ? 'minor' : 'major', tonic = mode === 'major' ? doPc : minT;
    let acc = ACC_OF[doPc];
    if (doPc === 6 && flats > sharps) acc = -6;
    if (doPc === 1 && sharps > flats) acc = 7;
    const name = mode === 'major' ? MAJ_NAME[acc] : MIN_NAME[acc];
    return { tonic, mode, accidentals: acc, name, korean: name.replace('b', '♭').replace('#', '♯') + (mode === 'major' ? '장조' : '단조'), doPc, fit: +bestFit.toFixed(2) };
  }
  const SOLFA_S = ['도', '도#', '레', '레#', '미', '파', '파#', '솔', '솔#', '라', '라#', '시'];
  const SOLFA_F = ['도', '레b', '레', '미b', '미', '파', '솔b', '솔', '라b', '라', '시b', '시'];
  /** 계이름 (이동 도: 장조 으뜸음 = 도, 단조는 나란한조 장조 으뜸음 = 도) */
  function solfa(pitch, key) { return key ? (key.accidentals < 0 ? SOLFA_F : SOLFA_S)[((pitch - key.doPc) % 12 + 12) % 12] : ''; }

  // 가사 글자 나누기: 한글은 한 글자씩, 영어는 단어씩
  // X 에 슬라이드 아웃 꼬리가 붙으면 높이를 알 수 없는 음이라 가운데쯤(7프렛)에서 시작하는 것으로 적는다
  const X_SLIDE_FRET = 7;
  function syllables(v) { return String(v || '').match(/[가-힣]|[A-Za-z']+|\d+/g) || []; }

  // ---------- 그림 준비 ----------
  function toCanvas(src) {
    if (src && src.getContext) return Promise.resolve(src);
    return createImageBitmap(src).then(bm => {
      const k = Math.min(1, 3840 / Math.max(bm.width, bm.height), Math.sqrt(8000000 / (bm.width * bm.height)));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k));
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bm, 0, 0, c.width, c.height);
      if (bm.close) bm.close();
      return c;
    });
  }

  // PDF 악보: 쪽마다 폭 2400px 그림으로 (1번 뷰어·3번과 같은 pdf.js 3.11.174)
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/';
  let pdfP = null;
  function pdfjs() {
    if (root.pdfjsLib) return Promise.resolve(root.pdfjsLib);
    if (!pdfP) pdfP = load(PDFJS + 'pdf.min.js').then(() => { root.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; return root.pdfjsLib; }).catch(e => { pdfP = null; throw e; });
    return pdfP;
  }
  const isPdf = f => f && !f.getContext && (f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''));
  // 한 곡의 각 기타를 차례로 인쇄한 영상/사진 PDF. 줄 왼쪽의 세로 악기명과
  // 분리된 번호를 검사한다. 마디 수, 페이지 중간, 곡명으로 자르지 않는다.
  function guitarLabel(ink,x0,y0,g){
    if(g<9 || x0<1.6*g)return 0;
    const col=(u,v)=>ink(Math.round(x0+u*g),Math.round(y0+v*g));
    const rows=[];
    for(let j=0;j<5*g;j++){
      let n=0;
      for(let x=Math.round(-1.6*g);x<-.34*g;x++)if(col(x/g,j/g))n++;
      if(n)rows.push(j);
    }
    if(!rows.length || rows[0]<.25*g || rows[0]>1.3*g || rows.at(-1)<4*g || rows.at(-1)>4.9*g)return 0;
    const cut=rows.findIndex((v,i)=>i && v-rows[i-1]>.25*g);
    if(cut<2 || rows[cut]<1.25*g || rows[cut]>2*g || rows[cut-1]-rows[0]>.68*g)return 0;
    // 회전된 숫자 중심부의 폭. 1의 세로획과 2의 대각선/아랫획을 구분.
    let lo=Infinity,hi=-Infinity;
    for(let x=Math.ceil(-1.17*g);x<=-.6*g;x++)for(let j=0;j<cut;j++)
      if(col(x/g,rows[j]/g)){lo=Math.min(lo,rows[j]);hi=Math.max(hi,rows[j]);}
    if(hi<lo)return 0;
    return hi-lo<g*.38 ? 1 : 2;
  }

  function captureRows(c){
    if(!c.getContext || c._printedBars?.length || c._vec?.glyphs?.length)return [];
    const w=c.width,h=c.height,d=c.getContext('2d').getImageData(0,0,w,h).data;
    const gray=(x,y)=>d[(y*w+x)*4+1], peaks=[], rows=[];
    for(let y=0;y<h;y++){
      let n=0;
      for(let x=0;x<w;x+=3)if(gray(x,y)<241)n++;
      if(n<w*.30/3)continue;
      const a=peaks.at(-1);
      if(a && y-a.end<=2){a.end=y;if(n>a.n){a.n=n;a.y=y;}}
      else peaks.push({y,end:y,n});
    }
    for(let i=0;i+5<peaks.length;i++){
      const lines=peaks.slice(i,i+6).map(a=>a.y),top=lines[0],bot=lines[5],g=(bot-top)/5;
      if(Math.min(...peaks.slice(i,i+6).map(a=>a.n))<Math.max(...peaks.slice(i,i+6).map(a=>a.n))*.5 || g<9 || g>w/32 || lines.some((v,k)=>Math.abs(v-top-k*g)>g*.16))continue;
      const ends=[];
      for(let x=0;x<w;x++){
        let count=0;
        for(const y of lines)if(gray(x,y)<241)count++;
        if(count>=5)ends.push(x);
      }
      if(ends.length<w*.30)continue;
      const x0=ends[0], x1=ends.at(-1), bars=[];
      for(let x=Math.ceil(x0+3*g);x<x1-g;x++){
        let n=0;
        for(let y=top;y<=bot;y++)if(gray(x,y)<215)n++;
        if(n<g*4.5)continue;
        // 박자 기둥은 타브 아래까지 내려가므로 마디선에서 제외한다.
        let below=0;
        for(let y=bot+2;y<bot+g;y++)if(gray(x,y)<215)below++;
        if(below>g*.45)continue;
        if(!bars.length || x-bars.at(-1)>g*.55)bars.push(x);
      }
      rows.push({top,bot,g,x0,x1,lines,bars,label:guitarLabel((x,y)=>gray(x,y)<166,x0,top,g)});
      i+=5;
    }
    return rows;
  }

  function scrollTab(pages,groups){
    // Only continuous, numbered six-line strips with overlapping windows.
    if(groups.some(rows=>!rows.length)||groups.flat().length<4)return;
    const tmp=document.createElement('canvas');tmp.width=80;tmp.height=40;
    const ctx=tmp.getContext('2d',{willReadFrequently:true});
    function glyph(ink,x0,x1,y0,y1){
      let l=x1,r=x0,t=y1,b=y0;
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)if(ink(x,y)>.32){
        l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
      }
      if(r<=l||b<=t)return;
      const values=new Float32Array(12*16);
      for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
        const u=Math.floor(12*(x-l+.5)/(r-l+1)),v=Math.floor(16*(y-t+.5)/(b-t+1));
        values[v*12+u]+=ink(x,y);
      }
      for(let j=0,v=values.slice();j<v.length;j++) values[j]+=((v[j-12]||0)+(v[j+12]||0)+(j%12?v[j-1]:0)+(j%12<11?v[j+1]:0))*.6;
      const norm=Math.hypot(...values);
      return {v:values.map(x=>x/norm),w:r-l+1,h:b-t+1};
    }
    const refs=[];
    for(let n=0;n<10;n++){
      ctx.clearRect(0,0,80,40);ctx.font='24px "Times New Roman"';ctx.fillText(String(n),4,29);
      const data=ctx.getImageData(0,0,80,40).data;
      refs.push(glyph((x,y)=>data[(y*80+x)*4+3]/255,0,79,0,39));
    }
    const rows=[],starts=new Set(),ends=new Set();
    let closed=false;
    for(const [i,group] of groups.entries()){
      const c=pages[i],pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      const ink=(x,y)=>1-pixels[(y*c.width+x)*4+1]/255;
      for(const r of group){
        const g=r.g,edges=[];
        for(const x of r.bars){
          if(edges.length&&x-edges.at(-1)<g){edges[edges.length-1]=(x+edges.at(-1))/2;continue;}
          edges.push(x);
        }
        if(edges.length<3)return;
        function read(x){
          const top=Math.round(r.top-.96*g),bot=Math.round(r.top-.16*g);
          const left=Math.round(x-.66*g),right=Math.round(x+.56*g);
          const parts=[];let start=null;
          for(let j=left;j<=right+1;j++){
            let dark=false;
            if(j<=right)for(let y=top;y<=bot;y++)if(ink(j,y)>.32){dark=true;break;}
            if(dark&&start==null)start=j;
            if(!dark&&start!=null){
              const f=glyph(ink,start,j-1,top,bot);start=null;
              if(!f||f.h<.39*g||f.w>.45*g||f.w<.09*g)continue;
              parts.push(refs.map(ref=>f.v.reduce((s,v,k)=>s+v*ref.v[k],0)-.3*Math.abs(f.w/f.h-ref.w/ref.h)));
            }
          }
          return parts;
        }
        const marks=edges.map(read),votes=[];
        for(let n=1;n<=99;n++){
          let score=0;
          for(const [k,parts] of marks.entries()){
            const label=String(n+k);
            if(label.length===parts.length)score+=parts.reduce((s,p,j)=>s+p[label[j]],0)/parts.length;
          }
          votes.push({n,score});
        }
        votes.sort((a,b)=>b.score-a.score);
        const prev=rows.at(-1),next=prev?prev.first+prev.edges.length-1:2;
        let best=votes.find(v=>v.n<=next&&v.n>=next-3);
        if(best&&best.score>votes[0].score-.24)votes.unshift(best);
        const first=votes[0].n;
        if(votes[0].score/edges.length<.57||first+edges.length-1>99)return;
        const dark=(x,k)=>ink(Math.round(x),Math.round(r.top+k*g))>.45;
        // Require two aligned dots beside a heavy barline. A number reset alone is insufficient.
        for(const [k,x] of edges.entries()){
          let weight=0;
          for(let off=-Math.floor(.6*g);off<=.6*g;off++)if(dark(x+off,2.5))weight++;
          if(weight<g*.31)continue;
          for(const side of [-1,1]){
            let dots=0;
            for(let off=Math.ceil(.53*g);off<1.33*g;off++){
              const px=x+side*off;
              if(dark(px,1.5)&&dark(px,3.5)&&!dark(px,2.5)&&!dark(px,.5)&&!dark(px,4.5))dots++;
            }
            if(dots>=g*.11)(side>0?starts:ends).add(first+k-(side<0?1:0));
          }
        }
        let width=0;
        for(let x=r.x1-Math.floor(g);x<=r.x1;x++)if([.5,1.5,2.5,3.5,4.5].every(k=>dark(x,k)))width++;
        closed=width>.25*g;
        rows.push({i,r,edges,first});
      }
    }
    if(rows[0].first!==2||!closed||rows[0].edges[0]-rows[0].r.x0<7*rows[0].r.g)return;
    let next=1,overlaps=0;
    const gaps=[];
    const selected=groups.map(()=>[]);
    for(const [k,{i,r,edges,first}] of rows.entries()){
      const cuts=edges.slice(),start=k?first:1;
      if(!k)cuts.unshift(r.x0);
      if(k===rows.length-1)cuts.push(r.x1);
      if(start>next){gaps.push([next,start-1]);next=start;}
      if(start<next)overlaps++;
      const offset=next-start;
      if(offset>=cuts.length-1)continue;
      const range=cuts.slice(offset);
      if(range.some((x,j)=>j&&x-range[j-1]<3*r.g))return;
      selected[i].push({...r,first:next,x0:range[0],x1:range.at(-1),bars:range.slice(1,-1),scroll:true});
      next+=range.length-1;
    }
    if((overlaps<3&&!gaps.length)||next!==rows.at(-1).first+rows.at(-1).edges.length)return;
    const from=[...starts].sort((a,b)=>a-b),to=[...ends].sort((a,b)=>a-b);
    if(from.length!==to.length||from.some((n,j)=>n>=to[j]||to[j]>=next||j&&n<=to[j-1]))return;
    // A long backward jump must be corroborated by the repeat signs.
    if(rows.some(({first},k)=>k&&first<rows[k-1].first&&!starts.has(first)))return;
    const result=[];
    for(const [i,group] of selected.entries())if(group.length){
      const c=pages[i];c._guitarRows=group;c._scrollRepeats={starts,ends,gaps};result.push(c);
    }
    return result;
  }

  // 가로로 인쇄된 파트명이 있는 캡처 책자. 오선과 TAB 사이를 잇는 마디선만 센다.
  function pairedCaptureBook(pages,groups){
    const all=groups.flat();
    if(all.length<4 || !all.every(r=>r.g>=9))return;
    const left=Math.min(...all.map(r=>r.x0));
    const heads=all.filter(r=>r.x0-left>1.7*r.g);
    if(heads.length!==2 || heads[0]!==all[0])return;
    const layouts=[];
    for(const [i,c] of pages.entries()){
      const w=c.width,h=c.height,d=c.getContext('2d').getImageData(0,0,w,h).data;
      const ink=(x,y)=>d[(y*w+x)*4+1]<230;
      const rows=groups[i],out=[];
      if(!rows.length)return;
      function vertical(top,bot,x0,x1,g){
        const marks=[];
        for(let x=Math.ceil(x0);x<x1;x++){
          let n=0;for(let y=top;y<=bot;y++)if(ink(x,y))n++;
          if(n>(bot-top)*.87 && (!marks.length||x-marks.at(-1)>g*.6))marks.push(x);
        }
        return marks;
      }
      for(const r of rows){
        const g=r.g;
        const bars=vertical(Math.round(r.top-4*g),r.bot,r.x0+3*g,r.x1-g,g);
        if(!bars.length || bars.length>12)return;
        const label=heads.indexOf(r)+1;
        if(label){
          let above=0,side=0;
          for(let y=r.top-Math.round(12*g);y<r.top-9*g;y++)for(let x=r.x0;x<w*.55;x++)if(ink(x,y))above++;
          for(let y=r.top-Math.round(4*g);y<r.top;y++)for(let x=0;x<r.x0-g;x++)if(ink(x,y))side++;
          if(above<g*g || side<g*.3)return;
        }
        out.push({...r,bars,label});
      }
      // 타브 없이 그려진 온쉼표 줄은 실제 마디선과 각 칸의 쉼표를 확인해 남긴다.
      const peaks=[];
      for(let y=0;y<h;y++){
        let n=0;
        for(let x=0;x<w;x+=4)if(ink(x,y))n++;
        if(n<w*.14)continue;
        const a=peaks.at(-1);
        if(a && y-a.end<=2){a.end=y;if(n>a.n){a.y=y;a.n=n;}}
        else peaks.push({y,end:y,n});
      }
      for(let j=0;j+4<peaks.length;j++){
        const lines=peaks.slice(j,j+5).map(a=>a.y),top=lines[0],bot=lines[4],g=(bot-top)/4;
        if(g<5||g>rows[0].g*.78||lines.some((y,k)=>Math.abs(y-top-k*g)>.19*g))continue;
        if(rows.some(r=>r.top>top && r.top-bot<r.g*8))continue;
        let x0=0;while(x0<w && !lines.every(y=>ink(x0,y)))x0++;
        const edges=vertical(top,bot,x0+6*g,w,g);
        if(edges.length<2 || edges.at(-1)<w*.84)continue;
        if(!edges.every((x,k)=>{
          const start=(k?edges[k-1]:x0+7*g)+g;
          let dark=0,other=0;
          for(let xx=Math.ceil(start);xx<x-g;xx++){
            if(ink(xx,Math.round(top+1.35*g)))dark++;
            if(ink(xx,Math.round(top+2.6*g)))other++;
          }
          return dark>.6*g && dark<2.8*g && other<.5*g;
        }))continue;
        const x1=edges.pop();
        out.push({top,bot,lines,g,x0,x1,bars:edges,restOnly:true,label:0});
        j+=4;
      }
      layouts.push(out.sort((a,b)=>a.top-b.top));
    }
    return layouts;
  }
  // 줄 맨 앞에 찍힌 마디 번호의 숫자 모양(글꼴 넷, 가로 8 × 세로 12). 앞 두 글자는 가로 ÷ 세로 × 30.
  const NUM_SHAPES=['14003aaca102e300c90aa0009d1f40008e6f10009d9c0000bcca0000d9d90001f6e80005f1c9000b908d005e101abaa30011000027d30039bfe000411fb000004f8000007f600000af300000de000001fb000005f8000008f400000cf100689ff98516009cbca200c000ca0150008d0000009c000000d8000004e100001d300002b400003c300005a100007c555540efffffa015009cbca200c000db0160009e000000ad000002e60009bb4000025ca0000003f6000000f7a00002f4b2000ab08cbab81016000003f700000bf4000097f2000595e0002b17c000c209a009400c7059000e40dffffffc33336f4300006d0000008a001500dffffc00c5555403900000056000000840000009bacc50000007f3000002f6000002f6800005f2b1001d909dbbb700150007bbd900ba002b07d100051e6000006f1121009e9abe80cb0006f3d90003f5d90004f4ab0007e14f201e7006cab700160dfffffb1b5555d4250004a000000c10000068000001d100000b5000005b000001d20000078000001d100000a600000015003babc302e500ac07f0008e09d000ac06f103e500cdbe601ca21ac08d0003f4d90003f5e90005f2ac000ca02acab81015007cac6009d102f41f6000ba5f30009d5f3000ad2f7000bc07eba8e9001211f6000005e140000c70b1008b009cbb8100',
    '1302baba201e6009d07f1002f5ad0000eadc0000cceb0000cdeb0000cddc0000ccad0000ea6f1002f51d700ac002baba20100039e0003abee000410de000000de000000de000000de000000de000000de000000de000000de000000de000689ef987135ccbcb4087000af3620004f9000003f9000005f600000ad100006e200005c300005c100007a10000ac555555effffffd135ccbcb3076000be1520006f4000006f300001cb0008cea1000013bc1000001ea000000cda00000dbc20006f48cbbcb401600001d5000009f500004af50000b2f5000761f5002b01f500b201f5076001f50edddefec66667f9600001f5000001f50136fffffe0695555406600000066000000660000005cabcc50000006f6000000fc000000eda00001fbc20007f38dbbcb3013008cbcc10bb100a25f300021ae000000db012100edabaea1ea0002f8eb0000ddbd0000cd6f2000db1d9003f402abac6013dffffffdd65555b7a00001d10000087000001d10000078000001e10000098000002e100000a8000002e10000098000001305cabc404f5007f28f2002f78f1002f73f5007e205ebcf403e7119d1bd0000dada0000bddb0000cc8f2003f608caac701405cabb205f4008e1be0002f7dc0000eacd0000cc7f5001dd08fccadd001210dc000001f9310006f365002d905dbbc700',
    '1502beeb200dc45cc06e1001f5ab0000c9c90000acd800009dd800009dc90000acab0000c95f1002f40cc45dc002beea1013007ec0003cdec000981cc000100cc000000cc000000cc000000cc000000cc000000cc000000cc000444dd444ffffffff1405cffc605fa44af5cc0000ea220000cb000002f700001cd10003dd20005eb10005f800003f700000cd444444fffffffe1404cffc403fa44bf39d0001f8120000f8000006f4002bcd5000278dc2000001db330000aebc0000cc4fa54af605cffc501600005f600001df600008ae60003e2e6000c80e6006d10e601e500e608b000e60dedddfec55555e9500000e6000000e60153ffffff44f5444415f0000005e0000006e5ab8207fd89ee2350002ea000000ae000000aeab0001eb5f944bf306cfeb3014019efc500bd54af35f300084ac000000d939b820ecd88de2fd1001dbea0000adbb0000ad7f2000da1dd54bf302aefc4014fffffffe444444cb000005f300001d8000009e100002f7000009f100000e9000004f4000008f000000ad000000cc00001404cfeb404f933af3ae0001f9ad0000e94f6006f305eeee504e8339e4cb0000cce90000aedc0000cc6f8338f605cffc501404bfea103fb45dc0ae1003f6da0000dada0000ccad0001ed3ec67dcd03ada3bb000000e8590005f34f946ea006dfd800',
    '14002aeea103eb18f90bf404fe2fe004ff7fa005feaf7006fcdf4009faef200bf7ff100ef2df205f909f71cd101beea20011000039fa003afff700969ff40000aff20000dfd00001ffa00004ff600007ff30000afe00000dfc00001ff9009ceffeda17009ddea100d109fa02a004fd000006fc00000af700003fd00001de20001bd30000bc20001b910000afddddb0dfffffb01600bddea202d109fb048005fe000006fd00000cf6002bed500015afa000000ef410000cf6b3000ef4d4008fb0beddd70016000002ec00000cfa00009ef70005c9f5002d2bf200b60ef008a02fd04d326fb2cffffffc8888dfb60000cf400000ef201500dffffd01fcccc903d0000006a00000088220000becee7001002ff400000cf710000cf7a4001ff3c500afa0beddc700150006cdeb009e405c06f6003a1ee000006f925300afdcef90df403ff3ff300ef5ef300ef4cf402fe16f908f6008edc600160dfffffd0fccccf73a0004d012000d7000008e100002f700000bd000004f500000dc000007f500001ed00000af50000015004cdeb204fc05fb09f804fd0af606fb06f70cf401dfef502de35fc0af700df3ef300df4ef201ff1af608f901aedd80015005cdd6005f90af50df305fb2ff103fe3ff103ff1ef304fe06fecefb002528f700000df285005f80a602eb00aedd7000'].flatMap(s=>Array.from({length:10},(_,n)=>{
    const t=s.slice(n*98,n*98+98);
    return {n,ratio:parseInt(t.slice(0,2),16)/30,v:softShape(Array.from(t.slice(2),c=>parseInt(c,16)))};
  }));
  // 획 굵기와 기울기가 달라도 견줄 수 있게 옆 칸으로 번지게 한 뒤 길이를 1로 맞춘다.
  function softShape(a){
    const v=Array.from(a,(x,i)=>x+.6*((i%8?a[i-1]:0)+(i%8<7?a[i+1]:0)+(a[i-8]||0)+(a[i+8]||0)));
    const norm=Math.hypot(...v)||1;return v.map(x=>x/norm);
  }
  // 줄 왼쪽 위에 찍힌 번호의 자리별 숫자 점수. 번호가 없으면 null.
  function rowNumber(c,r,from,g){
    const X0=Math.max(0,Math.round(r.x0-1.2*g)),W=Math.min(c.width,Math.round(r.x0+3*g))-X0;
    const Y0=Math.max(0,Math.round(Math.max(from,r.top-15*g))),H=Math.round(r.top-.3*g)-Y0;
    if(W<g||H<g)return null;
    const px=c.getContext('2d').getImageData(X0,Y0,W,H).data,seen=new Uint8Array(W*H),marks=[];
    const ink=i=>255-px[i*4+1];
    for(let i=0;i<W*H;i++){
      if(seen[i]||ink(i)<110)continue;
      const stack=[i],own=[];seen[i]=1;let l=W,right=0,t=H,b=0;
      while(stack.length){
        const p=stack.pop(),x=p%W,y=(p-x)/W;own.push(p);
        l=Math.min(l,x);right=Math.max(right,x);t=Math.min(t,y);b=Math.max(b,y);
        for(let yy=Math.max(0,y-1);yy<=Math.min(H-1,y+1);yy++)for(let xx=Math.max(0,x-1);xx<=Math.min(W-1,x+1);xx++){
          const q=yy*W+xx;if(!seen[q]&&ink(q)>=110){seen[q]=1;stack.push(q);}
        }
      }
      const w=right-l+1,h=b-t+1;
      if(h<.65*g||h>1.5*g||w<.12*g||w>h*1.1)continue;
      const v=new Float32Array(96),area=w*h/96;
      for(const p of own){
        const x=p%W-l,y=(p-p%W)/W-t;
        v[Math.min(11,Math.floor(12*y/h))*8+Math.min(7,Math.floor(8*x/w))]+=ink(p)/255/area;
      }
      const soft=softShape(v),score=Array(10).fill(0);
      for(const s of NUM_SHAPES)score[s.n]=Math.max(score[s.n],s.v.reduce((n,a,k)=>n+a*soft[k],0)-.35*Math.abs(w/h-s.ratio));
      if(Math.max(...score)>.7)marks.push({l,right,b,h,score});
    }
    // 같은 높이에 나란히 선 숫자만. 줄 시작에서 시작해야 한다.
    const groups=[];
    for(const a of marks.sort((a,b)=>a.l-b.l)){
      const q=groups.find(q=>{const z=q.at(-1);return Math.abs(z.b-a.b)<.22*g&&Math.abs(z.h-a.h)<.25*g&&a.l-z.right<.4*g&&a.l>z.l;});
      if(q)q.push(a);else groups.push([a]);
    }
    const good=groups.filter(q=>q.length<=3&&Math.abs(X0+q[0].l-r.x0)<1.15*g);
    return good.length===1?good[0].map(a=>a.score):null;
  }
  /* 찍힌 번호가 건너뛰면 그 사이는 원본에 없는 마디다. 숫자 하나씩 믿지 않고, 모든 줄의 번호를 한꺼번에 가장 잘 설명하는 흐름을 고른다.
     건너뛸 때마다 벌점이 있어 한 줄을 잘못 읽은 것만으로는 비우지 않는다. */
  function numberRows(rows){
    const MAX=64,JUMP=.7;
    let count=1;
    const at=rows.map(r=>{const n=count;count+=r.bars.length+1;return n;});
    const fit=(r,n)=>{
      if(!r.number)return 0;
      const label=String(n);
      return label.length===r.number.length?Math.max(-.6,r.number.reduce((s,v,k)=>s+v[label[k]]-Math.max(...v),0)*3):-.6;
    };
    let best=null;const back=[];
    rows.forEach((r,i)=>{
      const next=[],from=[];let top=-Infinity,arg=0;
      for(let d=0;d<=MAX;d++){
        const stay=best?best[d]:d?-Infinity:0,jump=top-JUMP;
        from[d]=jump>stay?arg:d;
        next[d]=Math.max(stay,jump)+fit(r,at[i]+d);
        if(best&&best[d]>top){top=best[d];arg=d;}
      }
      best=next;back.push(from);
    });
    let d=best?best.indexOf(Math.max(...best)):0;
    // 흐린 악보: 고른 흐름과 그대로 맞는 번호가 적으면 비우지 않고 순서대로 센다.
    const path=[];
    for(let i=rows.length-1,k=d;i>=0;i--){path[i]=k;k=back[i][k];}
    const seen=rows.map((r,i)=>[r,i]).filter(([r])=>r.number);
    const exact=seen.filter(([r,i])=>r.number.map(v=>v.indexOf(Math.max(...v))).join('')===String(at[i]+path[i])).length;
    const sure=exact>=2&&exact>=seen.length*.5;
    for(let i=rows.length-1;i>=0;i--){
      const prev=sure?back[i][d]:(d=0);
      rows[i].first=at[i]+d;
      if(i&&d>prev)rows[i].missing=d-prev;
      d=prev;
    }
    return rows;
  }
  async function guitarPages(pages,part,choose){
    let groups=pages.map(captureRows);
    if(!groups.flat().some(r=>r.label))groups=pairedCaptureBook(pages,groups)||groups;
    const all=groups.flat();
    if(!all.length)return pages;
    if(!all.some(r=>r.label)){
      const strips=scrollTab(pages,groups);
      if(strips)return strips;
    }
    if(!all[0].label){
      // 그림 PDF의 오선과 타브가 같은 마디선을 공유할 때만 한 쌍씩 읽는다.
      // 빈 전주 마디와 페이지 안쪽의 옅은 타브도 원래 마디 위치를 유지한다.
      if(!root.NoteBeat?.readAll || groups.some(g=>!g.length) || all.some(r=>r.label))return pages;
      const pairs=[];
      for(const [i,rows] of groups.entries()){
        const page=pages[i];
        let systems;
        try{systems=root.NoteBeat.readAll(page)?.systems||[];}catch(_){return pages;}
        if(systems.length!==rows.length)return pages;
        for(const [j,r] of rows.entries()){
          const q=systems[j],prev=rows[j-1],gap=r.top-q.bot;
          if(gap<q.g || gap>16*q.g || (prev && prev.bot>=q.top) || !r.bars.length ||
            !r.bars.every(x=>q.bars.some(b=>Math.abs(b.x1-x)<r.g*.5)))return pages;
          const y=Math.max(0,Math.floor(q.top-9*q.g),prev?Math.round((prev.bot+q.top)/2):0);
          const end=Math.min(page.height,Math.ceil(r.bot+2*r.g),systems[j+1]?Math.round((r.bot+systems[j+1].top)/2):page.height);
          const c=document.createElement('canvas');
          c.width=page.width;c.height=end-y;
          c.getContext('2d').drawImage(page,0,-y);
          c._pairedRow={...r,top:r.top-y,bot:r.bot-y,lines:r.lines.map(v=>v-y)};
          pairs.push(c);
        }
      }
      return pairs;
    }
    const labels=[...new Set(all.map(r=>r.label).filter(Boolean))];
    if(labels.length>1 && !part)part=await choose(labels);
    else if(!part)part=labels[0];
    if(!part)return null;
    if(!labels.includes(part))throw Error('이 PDF에서 기타 '+part+' 시작 표시를 찾지 못했어요.');
    const out=[],tabGap=all.filter(r=>!r.restOnly).map(r=>r.g).sort((a,b)=>a-b);
    const chosen=[];
    {
      let on=0;
      for(const [i,rows] of groups.entries())for(const [j,r] of rows.entries()){
        on=r.label||on;
        if(on!==part)continue;
        r.number=rowNumber(pages[i],r,j?rows[j-1].bot+2:0,r.restOnly?tabGap[tabGap.length>>1]:r.g);
        chosen.push(r);
      }
      numberRows(chosen);
    }
    // 기타 2만 남기기 전에 첫 장의 공통 빠르기를 읽는다.
    const printedBpm=root.SoohoDrums?.sheetTempo?.(pages[0]);
    let active=0;
    for(const [i,rows] of groups.entries()){
      const c=pages[i],ctx=c.getContext('2d'),selected=[];
      for(const r of rows){
        active=r.label||active;
        if(active===part)selected.push(r);
      }
      if(!selected.length)continue;
      ctx.save();ctx.fillStyle='#fff';
      for(const [j,r] of rows.entries()){
        if(selected.includes(r))continue;
        const y=j?(rows[j-1].bot+r.top)/2:0;
        const end=rows[j+1]?(r.bot+rows[j+1].top)/2:c.height;
        ctx.fillRect(0,y,c.width,end-y);
      }
      ctx.restore();
      // 옅은 가로선만 판독용으로 진하게 한다. 숫자 주변의 빈칸은 유지한다.
      for(const r of selected)for(const y of r.lines){
        const strip=ctx.getImageData(r.x0,y,r.x1-r.x0+1,1),d=strip.data;
        for(let k=0;k<d.length;k+=4)if(d[k+1]<241 && d[k+1]>155)d[k]=d[k+1]=d[k+2]=150;
        ctx.putImageData(strip,r.x0,y);
      }
      c._guitarRows=selected;
      if(!out.length && printedBpm)c._printedBpm=printedBpm;
      out.push(c);
    }
    return out;
  }
  function captureEdges(c,m){
    if(!c._guitarRows&&!c._pairedRow)return;
    const rows=c._guitarRows||[c._pairedRow];
    m.staves=rows.map(r=>{
      if(r.restOnly)return {...r,gap:r.g,lines:r.lines.map(y=>({y})),partEdges:[r.x0,...r.bars,r.x1]};
      const s=m.staves.find(s=>s.lines.length===6 && Math.abs(s.top-r.top)<r.g*.4);
      if(!s)throw Error('기타 여섯 줄을 모두 확인할 수 없어 변환을 멈췄어요. 원본 크기를 확인해 주세요.');
      if(r.first!=null)s.printedFirst=r.first;
      if(r.missing)s.missing=r.missing;
      if(r.scroll){
        s.partHead=r.x0+(r.first===1?4:.1)*r.g;
        s.partEdges=[r.x0,...r.bars,r.x1];s.bars=r.bars;
        return s;
      }
      s.bars=r.bars;s.partEdges=[r.x0,...r.bars,r.x1];if(!c._pairedRow)s.partHead=r.x0+r.g*(r.label?5.6:2.1);
      return s;
    });
  }

  // 인쇄된 마디 번호가 연속이고 실제 여섯 줄을 가로지르는 세로선과 일치할 때만 사용한다.
  // 벤딩이 마디선을 지나거나 프렛을 하나도 읽지 못해도 다음 마디가 당겨지지 않게 한다.
  function numberedTabEdges(c,m){
    const labels=c._printedBars;
    if(!labels?.length || !m?.staves)return;
    for(const s of m.staves){
      if(s.lines.length!==6 || s.partEdges)continue;
      const g=s.gap;
      const marks=labels.filter(t=>t.y<s.top-.5*g&&t.y>s.top-5.5*g&&t.x>=s.x0-g&&t.x<s.x1-g).sort((a,b)=>a.x-b.x);
      if(marks.length<2 || marks[0].x>s.x0+9*g ||
        marks.some((t,j)=>j&&(t.n!==marks[j-1].n+1 || t.x-marks[j-1].x<4*g || Math.abs(t.y-marks[0].y)>g*.3)))continue;
      const inside=(s.bars||[]).filter(x=>x>s.x0+2*g&&x<s.x1-2*g);
      if(!inside.length || inside.some(x=>!marks.slice(1).some(t=>Math.abs(t.x-x)<g)))continue;
      const edges=[s.x0];
      for(const t of marks.slice(1)){
        let bx=inside.find(x=>Math.abs(x-t.x)<g);
        if(!bx){
          const x0=Math.floor(t.x-g),w=Math.ceil(2*g),h=Math.floor(s.bot-s.top);
          const pix=c.getContext('2d').getImageData(x0,Math.ceil(s.top),w,h).data;
          let best=h*.86;
          for(let x=0;x<w;x++){
            let n=0;
            for(let y=0;y<h;y++)if(pix[(y*w+x)*4+1]<185)n++;
            if(n>best){best=n;bx=x0+x;}
          }
        }
        if(!bx)break;
        edges.push(bx);
      }
      if(edges.length===marks.length && s.x1-edges.at(-1)>g*3){
        s.partEdges=edges.concat(s.x1);
        s.printedFirst=marks[0].n;
      }
    }
  }
  function pdfPages(f, onStatus) {
    return Promise.all([pdfjs(), f.arrayBuffer()]).then(r => r[0].getDocument({ data: new Uint8Array(r[1]) }).promise).then(pdf => {
      const out = [], book = { cls: [] }; let p = Promise.resolve();
      for (let n = 1; n <= Math.min(pdf.numPages, 40); n++) p = p.then(() => { if (onStatus) onStatus('PDF ' + n + ' / ' + pdf.numPages + '쪽 그리는 중…',{phase:'pdf',pages:Math.min(pdf.numPages,40),item:n,count:Math.min(pdf.numPages,40)}); return pdf.getPage(n); }).then(pg => {
        const v1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 2400 / v1.width }), c = document.createElement('canvas');
        c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
        return pg.render({ canvasContext: x, viewport: vp }).promise.then(() => vecRead(pg, vp, book).then(v => { c._vec = v; }).catch(() => {})).then(async () => {
          try {
            const items=(await pg.getTextContent()).items;
            c._partText=items.filter(t=>t.transform && /[a-z가-힣]/i.test(t.str)).map(t=>{
              const [x,y]=vp.convertToViewportPoint(t.transform[4],t.transform[5]);
              return {x,y,str:t.str};
            });
            c._printedBars=items.filter(t=>/^\d{1,4}$/.test(t.str?.trim())).map(t=>{
              const [x,y]=vp.convertToViewportPoint(t.transform[4],t.transform[5]);
              return {x,y,n:+t.str};
            });
          } catch (_) { /* 사진과 글자 정보가 없는 PDF는 기존 방식 */ }
          out.push(c);
        });
      });
      return p.then(() => { try { pdf.destroy(); } catch (e) { /* 무시 */ } return out; });
    });
  }
  /* ---------- PDF 의 글자·기호 도형을 직접 읽기 (2026-12-15 21:48 수호: 「아직 못한거 한번에 다 하자''」 — 아이디어 「PDF 선을 직접 읽기」) ----------
     글자가 살아 있지 않은 PDF 도(그 PDF: Microsoft Print To PDF — 글꼴 0개, 글자가 모두 「칠한 도형」) 같은 글자는 같은 도형으로 들어 있다.
     vecRead: 쪽의 그리기 명령에서 작은 칠한 도형(글자·기호)마다 「도형 모양(명령 차례 + 점 자리)」과 화면 자리를 모은다. 모양이 같은(점 자리 차이 0.45 안 — 인쇄기가 글자를 조금씩 다르게 다듬음) 도형은 한 「모양 묶음」.
       흰 바탕 딱지: 타브 숫자는 줄을 가리려고 숫자 밑에 흰 도형을 먼저 칠한다(그 PDF: 숫자마다 15×15 흰 딱지) → 딱지 위의 도형만 타브 숫자다. 쉼표·박자 기호·꼬리에는 딱지가 없다.
     vecAll: 그림으로 읽은 숫자·쉼표가 자기 자리의 모양 묶음에 표를 던진다(이 모양 = 3, 이 모양 = 8분쉼표 …). 묶음마다 다수결로 이름이 정해지면
       ① 다른 값으로 읽힌 숫자를 그 이름으로 고치고 ② 딱지 없는 자리의 「숫자」(쉼표·박자 기호·꼬리·기둥 토막을 숫자로 읽은 것)는 버리며(쉼표 모양과 겹치면 쉼표로) ③ 그림에서 놓친 숫자(줄 위 딱지에 숫자 모양이 있는데 읽은 것이 없음)를 채운다.
     딱지를 안 쓰는 PDF 는: 숫자 모양은 한 글꼴에서 키가 같다 → 키가 숫자들의 가운데값과 15% 넘게 다른 묶음은 숫자가 아니고, 같은 숫자 이름의 두 묶음 중 읽기 점수가 뚜렷이 낮은 쪽도 숫자가 아니다.
     사진·그림만 든 PDF 는 도형이 없어 아무 일도 안 한다 */
  // 같은 붙임줄도 PDF 저장 방식에 따라 한 쌍의 곡선 또는 수십 개의
  // 선분이 된다. 실제 경로를 따라 양끝과 가운데의 높이, 휘는 방향을 잰다.
  function tieCurve(ops,co,O,m) {
    if (ops.length<5 || ops.length>96 || ops[0]!==O.moveTo || ops.at(-1)!==O.closePath) return 0;
    let x=co[0], y=co[1], k=2;
    const pts=[];
    const add=(a,b)=>pts.push([a*m[0]+b*m[2],a*m[1]+b*m[3]]);
    add(x,y);
    for (let i=1;i<ops.length-1;i++) {
      if (ops[i]===O.lineTo) { x=co[k++]; y=co[k++]; add(x,y); }
      else if (ops[i]===O.curveTo) {
        const a=co[k++],b=co[k++],c=co[k++],d=co[k++],r=co[k++],s=co[k++];
        for (let j=1;j<=8;j++) {
          const t=j/8,u=1-t;
          add(u**3*x+3*u*u*t*a+3*u*t*t*c+t**3*r,u**3*y+3*u*u*t*b+3*u*t*t*d+t**3*s);
        }
        x=r; y=s;
      } else return 0;
    }
    if (pts.length<8 || k!==co.length) return 0;
    const xs=pts.map(p=>p[0]), ys=pts.map(p=>p[1]);
    const l=Math.min(...xs), w=Math.max(...xs)-l, top=Math.min(...ys), h=Math.max(...ys)-top;
    if (!(w>0 && h>0 && w/h>.62 && w/h<6)) return 0;
    // 끝이 뾰족하고 양쪽 높이가 같아야 한다. 점·타원·빔·깃발은 제외한다.
    const edges=[[],[],[]];
    for (const [px,py] of pts) {
      const t=(px-l)/w, u=(py-top)/h;
      if (t<.09) edges[0].push(u);
      if (t>.91) edges[2].push(u);
      if (Math.abs(t-.5)<.17) edges[1].push(u);
    }
    if (edges.some(a=>!a.length)) return 0;
    const [a,b,c]=edges.map(v=>v.reduce((s,x)=>s+x,0)/v.length);
    if (Math.abs(a-c)>.25 || Math.min(Math.abs(b-a),Math.abs(b-c))<.36) return 0;
    return b>a ? 1 : -1;
  }
  function vecRead(pg, vp, book) {
    return pg.getOperatorList().then(ol => { const O = root.pdfjsLib.OPS, T = vp.transform, mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
      let ctm = [1, 0, 0, 1, 0, 0], last = null, white = false; const st = [], glyphs = [], lines = [], masks = [], wst = [], beams = [];
      const boxOf = mm => { const M = mul(T, ctm), xs = [], ys = []; [[mm[0], mm[2]], [mm[1], mm[2]], [mm[0], mm[3]], [mm[1], mm[3]]].forEach(q => { xs.push(M[0] * q[0] + M[2] * q[1] + M[4]); ys.push(M[1] * q[0] + M[3] * q[1] + M[5]); }); return [Math.min.apply(null, xs), Math.min.apply(null, ys), Math.max.apply(null, xs), Math.max.apply(null, ys)]; };
      /* 도형의 범위는 점들에서 직접 잰다(pdf.js 가 주는 범위는 굽은 선이 많은 도형에서 틀릴 때가 있다 — 그 PDF 의 숫자 0) */
      const mmOf = (ops, co) => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, k = 0; const pt = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }; for (const op of ops) { if (op === O.moveTo || op === O.lineTo) { pt(co[k], co[k + 1]); k += 2; } else if (op === O.curveTo) { pt(co[k], co[k + 1]); pt(co[k + 2], co[k + 3]); pt(co[k + 4], co[k + 5]); k += 6; } else if (op === O.curveTo2 || op === O.curveTo3) { pt(co[k], co[k + 1]); pt(co[k + 2], co[k + 3]); k += 4; } else if (op === O.rectangle) { pt(co[k], co[k + 1]); pt(co[k] + co[k + 2], co[k + 1] + co[k + 3]); k += 4; } } return x1 < x0 ? null : [x0, x1, y0, y1]; };
      const clsOf = (ops, co) => { const key = ops.join(','), n = co.length, x0 = co[0] || 0, y0 = co[1] || 0; for (const c of book.cls) { if (c.key !== key || c.co.length !== n) continue; let ok = true; for (let i = 0; i < n && ok; i++) if (Math.abs((co[i] - (i & 1 ? y0 : x0)) - c.co[i]) > .45) ok = false; if (ok) { c.n++; return c; } } const c = { id: book.cls.length, key, co: Array.from(co, (v, i) => v - (i & 1 ? y0 : x0)), n: 1, votes: {}, sc: {} }; book.cls.push(c); return c; };
    // 묶음 빔이 한 경로의 여러 사각형으로 저장될 수 있다. 기존 TAB용
    // 윤곽 상자와 분리하고 양 끝 높이를 남겨 기울어진 빔도 따로 센다.
    const staffBeams=[];
    function readBeams(ops,co) {
      if (!ops.length || ops.length%5 || ops.length>20 || co.length!==ops.length/5*8) return;
      for (let i=0;i<ops.length;i+=5) {
        if (ops[i]!==O.moveTo || ops[i+1]!==O.lineTo || ops[i+2]!==O.lineTo ||
            ops[i+3]!==O.lineTo || ops[i+4]!==O.closePath) return;
      }
      for (let j=0;j<co.length && staffBeams.length<20000;j+=8) {
        const quad=boxOf(mmOf(ops.slice(0,5),co.slice(j,j+8)));
        if (quad[2]-quad[0]<6 || quad[3]-quad[1]<2 || quad[3]-quad[1]>85) continue;
        const m=mul(T,ctm), pts=[];
        for (let i=j;i<j+8;i+=2) pts.push([m[0]*co[i]+m[2]*co[i+1]+m[4],m[1]*co[i]+m[3]*co[i+1]+m[5]]);
        const [a,b,c,d]=pts.sort((p,q)=>p[0]-q[0]);
        const h=Math.abs(a[1]-b[1]);
        if (b[0]-a[0]<1 && d[0]-c[0]<1 && h>2 && Math.abs(h-Math.abs(c[1]-d[1]))<1)
          staffBeams.push({x:a[0],r:d[0],y:(a[1]+b[1])/2,z:(c[1]+d[1])/2,h});
      }
    }
      for (let i = 0; i < ol.fnArray.length; i++) { const f = ol.fnArray[i], a = ol.argsArray[i];
        if (f === O.save) { st.push(ctm.slice()); wst.push(white); } else if (f === O.restore) { if (st.length) { ctm = st.pop(); white = wst.pop(); } last = null; } else if (f === O.setFillRGBColor) white = a && a[0] >= 250 && a[1] >= 250 && a[2] >= 250; else if (f === O.transform) ctm = mul(ctm, a);
        else if (f === O.constructPath) last = a;
        else if ((f === O.fill || f === O.eoFill) && last && last[0] && last[1] && mmOf(last[0], last[1])) { const b = boxOf(mmOf(last[0], last[1])), w = b[2] - b[0], h = b[3] - b[1]; if (!white) readBeams(last[0],last[1]); if (white) { if (w >= 5 && h >= 5 && w <= 80 && h <= 60 && masks.length < 20000) masks.push(b); } else if (last[0].length <= 6 && h >= 2 && h <= 22 && w >= 8 && w >= h * 1.5) { if (beams.length < 20000) beams.push(b); } else if (w >= 2 && h >= 4 && w <= 90 && h <= 90 && last[0].length >= 4 && last[1].length <= 1200 && glyphs.length < 20000) {
          const cls=clsOf(last[0],last[1]), glyph={cls,box:b,cx:(b[0]+b[2])/2,cy:(b[1]+b[3])/2};
          if (w>.55*h && w<6.1*h && cls.key.includes(',14,') && !cls.key.includes(',13,'))
            glyph.curve=tieCurve(last[0],last[1],O,mul(T,ctm));
          glyphs.push(glyph);
        } last = null; }
        else if (f === O.stroke && last && last[0] && last[1] && mmOf(last[0], last[1])) { if (lines.length < 20000) lines.push(boxOf(mmOf(last[0], last[1]))); last = null; }
        else if (f === O.endPath) last = null; }
      glyphs.forEach(g => { g.mk = masks.findIndex(b => g.cx >= b[0] - 1 && g.cx <= b[2] + 1 && g.cy >= b[1] - 1 && g.cy <= b[3] + 1); g.mask = g.mk >= 0; }); book.masks = (book.masks || 0) + glyphs.filter(g => g.mask).length;
      return { glyphs, lines, beams, staffBeams, book, masks: masks.length }; });
  }
  // 숫자 4로도 분류되는 X 윤곽. 여러 줄에 수직으로 정렬된 경우에만 뮤트로 확정한다.
  function printedCross(h,g) {
    return h.mask && /^13,(14,){12}18$/.test(h.cls?.key) &&
      Math.abs(h.box[2]-h.box[0]-.91*g)<.15*g && Math.abs(h.box[3]-h.box[1]-1.06*g)<.16*g;
  }
  function strumDigits(ds,marks,s,g) {
    if(s.lines.length!==6 || ds.length<3 || ds.some(d=>d.verified || d.taught || d.ai || d.slideOut))return;
    const crosses=marks.filter(h=>Math.abs(h.cx-ds[0].x)<.2*g);
    if(crosses.length!==ds.length || !ds.every(d=>crosses.some(h=>Math.abs(h.cy-d.y)<.23*g)))return;
    for(const d of ds){d.label='X';d.vecX=true;}
  }
  function vecAll(models, canvases, rep) {
    const E3 = root.ScoreV3, c0 = canvases.find(c => c && c._vec), book = c0 && c0._vec.book; if (!book) return 0;
    const st = rep.vec = { glyphs: 0, masks: book.masks || 0, classes: 0, named: 0, fixed: 0, dropped: 0, toRest: 0, added: 0, revived: 0, unknown: 0 }, MK = (book.masks || 0) >= 10, dg = gs => MK ? gs.filter(g => g.mask) : gs;
    const each = fn => models.forEach((m, mi) => { const v = canvases[mi] && canvases[mi]._vec; if (!m || !m.staves || !v || !v.glyphs.length) return; m.staves.forEach(s => { const G = s.gap, gl = v.glyphs.filter(g => g.cy >= s.top - G * .6 && g.cy <= s.bot + G * .6 && g.cx >= s.x0 - G && g.cx <= s.x1 + G && g.box[3] - g.box[1] <= G * 3.6); fn(m, s, G, gl, b => gl.filter(g => g.cx >= b[0] - 1.5 && g.cx <= b[2] + 1.5 && g.cy >= b[1] - G * .25 && g.cy <= b[3] + G * .25).sort((p, q) => p.cx - q.cx), (v.masks || 0) >= 5, v, mi); }); });
    const inS = (d, s, G) => d.box && d.y >= s.top - G * .3 && d.y <= s.bot + G * .3 && d.x >= s.x0 - G && d.x <= s.x1 + G;
    /* ① 표 모으기 */
    each((m, s, G, gl, under) => { st.glyphs += gl.length;
      m.digits.forEach(d => { if (d.reject || d.ignored || !inS(d, s, G)) return; const ch = String(d.label), gs = dg(under(d.box)); if (!gs.length || gs.length !== ch.length) return; const w = (!E3 || !E3.eligible || E3.eligible(d)) ? 1 : .4; gs.forEach((g, i) => { const c = g.cls; c.votes[ch[i]] = (c.votes[ch[i]] || 0) + w; c.sc[ch[i]] = (c.sc[ch[i]] || 0) + w * (d.score || .8); c.hs = c.hs || []; c.hs.push((g.box[3] - g.box[1]) / G); }); });
      (m.rests || []).forEach(r => { if (!r.box || !REST_UNITS[r.label]) return; const y = (r.box[1] + r.box[3]) / 2; if (y < s.top - G || y > s.bot + G) return; const gs = gl.filter(g => g.cx >= r.box[0] - 1.5 && g.cx <= r.box[2] + 1.5 && g.cy >= r.box[1] - 1.5 && g.cy <= r.box[3] + 1.5); if (gs.length !== 1) return; const c = gs[0].cls; c.votes[r.label] = (c.votes[r.label] || 0) + 1; c.hs = c.hs || []; c.hs.push((gs[0].box[3] - gs[0].box[1]) / G); }); });
    /* ② 묶음 이름 정하기 */
    const voted = book.cls.filter(c => c.hs && c.hs.length), isD = L => /^\d$/.test(L) || L === 'x' || L === 'X';
    voted.forEach(c => { const e = Object.keys(c.votes).map(k => [k, c.votes[k]]).sort((a, b) => b[1] - a[1]), tot = e.reduce((n, q) => n + q[1], 0); c.h = c.hs.slice().sort((a, b) => a - b)[c.hs.length >> 1]; c.top = e[0][0]; c.share = e[0][1] / tot; c.tot = tot; c.rest = (e.find(q => REST_UNITS[q[0]]) || [])[0] || null; c.name = c.share >= .7 && tot >= (MK ? .9 : 1.5) ? c.top : null; });
    /* 이름을 못 얻은 숫자 모양: 인쇄기가 같은 글자를 조금 다르게 다듬은 것 → 명령 차례가 같고 점 자리가 가장 가까운(둘째보다 두 배 넘게 가까운) 이름 있는 묶음의 이름을 물려받는다 */
    if (MK) { const named = voted.filter(c => c.name && /^\d$/.test(c.name) && c.tot >= 3); book.cls.forEach(c => { if (c.name || c.heir) return; const cand = named.filter(q => q.key === c.key && q.co.length === c.co.length).map(q => { let mx = 0; for (let i = 0; i < c.co.length; i++) mx = Math.max(mx, Math.abs(c.co[i] - q.co[i])); return [mx, q]; }).sort((a, b) => a[0] - b[0]); if (cand.length && cand[0][0] <= 1.2 && (!cand[1] || cand[1][0] >= cand[0][0] * 2)) { c.name = cand[0][1].name; c.heir = 1; } }); }
    /* X 모양: 딱지 위의 이름 없는 도형 중 곧은 선만으로 된 꼭짓점 12개짜리(덧셈표를 45도 돌린 꼴), 가로세로가 비슷한 것 = X(소리 없는 음). 그림 읽기가 X 로 읽은 표가 있으면 그것이 먼저 */
    if (MK) { const O = root.pdfjsLib && root.pdfjsLib.OPS; if (O) book.cls.forEach(c => { if (c.name) return; const ops = c.key.split(',').map(Number), nL = ops.filter(o => o === O.lineTo).length, curve = ops.some(o => o === O.curveTo || o === O.curveTo2 || o === O.curveTo3); if (curve || nL !== 12 || ops.filter(o => o === O.moveTo).length !== 1) return; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < c.co.length; i += 2) { x0 = Math.min(x0, c.co[i]); x1 = Math.max(x1, c.co[i]); y0 = Math.min(y0, c.co[i + 1]); y1 = Math.max(y1, c.co[i + 1]); } const r = (x1 - x0) / Math.max(1e-6, y1 - y0); if (r >= .7 && r <= 1.45) c.name = 'X'; }); }
    const dh = []; voted.forEach(c => { if (c.name && /^\d$/.test(c.name) && c.tot >= 3) dh.push(c.h); }); dh.sort((a, b) => a - b); const Hd = dh.length >= 3 ? dh[dh.length >> 1] : 0;
    voted.forEach(c => { if (MK || !c.name || !isD(c.name) || !Hd) return; if (Math.abs(c.h - Hd) > Hd * .15) { c.was = c.name; c.name = c.rest || '-'; } });
    if (!MK) { const by = {}; voted.forEach(c => { if (c.name && /^\d$/.test(c.name)) (by[c.name] = by[c.name] || []).push(c); }); Object.keys(by).forEach(k => { const a = by[k]; if (a.length < 2) return; a.forEach(c => { c.avg = (c.sc[k] || 0) / (c.votes[k] || 1); }); a.sort((p, q) => q.avg - p.avg); a.slice(1).forEach(c => { if (a[0].avg - c.avg >= .06 && a[0].tot >= 2) { c.was = c.name; c.name = c.rest || '-'; } }); }); }
    /* 이름 없는 쉼표 모양(딱지를 쓰는 PDF 만): 타브 단 한가운데에, 딱지 없이, 여러 번 나오고 키가 줄 간격의 2.2~3.5배·폭 0.5~1.5배인 모양 = 4분쉼표로 본다(그 PDF: 그림 읽기가 4분쉼표를 한 번도 쉼표로 못 읽고 숫자 「4」로 읽었다).
       길이는 어림(guess)이라, 파트 악보에서는 partRhythm 이 한 마디 합으로 다시 맞춘다 */
    if (MK) { const cnt = new Map(); each((m, s, G, gl, under, pgMask, v) => { const mid = (s.top + s.bot) / 2, H = s.bot - s.top;
        /* 기둥: 가는 세로 선(마디선처럼 단 높이를 다 채우는 선은 빼고)이 도형에 닿아 있고 도형 밖으로 반 칸 넘게 나감 */
        const stems = v.lines.filter(L => L[2] - L[0] < 3 && L[3] - L[1] > G * .8 && L[3] > s.top - G * 4 && L[1] < s.bot + G * 4 && !(L[3] - L[1] >= H * .95 && L[1] >= s.top - G * .2 && L[3] <= s.bot + G * .2));
        gl.forEach(g => { if (g.mask || g.cx < s.x0 + G * 3) return; const h = (g.box[3] - g.box[1]) / G, w = (g.box[2] - g.box[0]) / G; if (h < 1.2 || h > 3.6 || w < .5 || w > 1.6 || Math.abs(g.cy - mid) > G * 1.3) return;
          const tch = stems.filter(L => L[0] >= g.box[0] - 2.5 && L[0] <= g.box[2] + 2.5 && L[1] <= g.box[3] + 2.5 && L[3] >= g.box[1] - 2.5), sm = tch.find(L => L[3] > g.box[3] + G * .5 || L[1] < g.box[1] - G * .5); g.stemX = sm ? (sm[0] + sm[2]) / 2 : null;
          const q = cnt.get(g.cls) || { n: 0, st: 0, fl: 0, h: 0 }; q.n++; if (sm) q.st++; else if (tch.length) q.fl++; q.h += h; cnt.set(g.cls, q); });
        /* 점음표의 점: 딱지 없는 작은 점이 타브 숫자 바로 오른쪽(칸 0.9 안)에 있다 → 그 숫자 자리를 적어 둔다(partRhythm 이 길이를 1.5배로) */
        s.vecDots = []; gl.forEach(g => { if (g.mask || g.box[2] - g.box[0] > G * .5 || g.box[3] - g.box[1] > G * .5) return; const d = gl.find(q => q.mask && g.box[0] - q.box[2] > -1 && g.box[0] - q.box[2] < G * .9 && Math.abs(g.cy - q.cy) < G * .65); if (d) s.vecDots.push(d.cx); }); });
      cnt.forEach((q, c) => { if (q.n < 3) return; if (q.st >= q.n * .7) { if (!c.name || c.guess) { c.name = 'slash'; c.guess = 0; } } else if (!c.name && q.fl >= q.n * .7) c.name = 'flag'; else if (!c.name && q.st + q.fl <= q.n * .15 && q.h / q.n >= 2.2) { c.name = 'qrest'; c.guess = 1; } }); }
    /* 박 길이 재료(빔·기둥·꼬리)를 단마다 붙여 둔다 → partRhythm 이 그림 대신 이것으로 센다 */
    each((m, s, G, gl, under, pgMask, v) => { const H = s.bot - s.top; s.vec = { stems: v.lines.filter(L => L[2] - L[0] < 3 && L[3] - L[1] > G * .8 && L[3] > s.top - G * 5 && L[1] < s.bot + G * 5 && !(L[3] - L[1] >= H * .95 && L[1] >= s.top - G * .2 && L[3] <= s.bot + G * .2)), beams: (v.beams || []).filter(b => b[3] > s.top - G * 5 && b[1] < s.bot + G * 5), flags: gl.filter(g => g.cls.name === 'flag').map(g => g.box) }; });
    st.classes = voted.length; st.named = book.cls.filter(c => c.name && c.name !== '-').length; st.notDigit = voted.filter(c => c.was).map(c => c.was + '→' + c.name + '(' + c.n + ')');
    /* ③ 고치기 */
    each((m, s, G, gl, under, pgMask) => { const used = new Set();
      m.digits.forEach(d => { if (!inS(d, s, G) || d.ignored || !/^\d+$/.test(String(d.label))) return; /* X(소리 없는 음)는 선으로 그린 도형이라 딱지가 없다 — 건드리지 않음 */ const gs = under(d.box); gs.forEach(g => used.add(g)); const gm = dg(gs); if (d.ai || (d.verified && !(MK && pgMask && !gm.length))) return;
        if (MK ? !gm.length : !gs.length) { /* 딱지를 쓰는 쪽인데 이 「숫자」 자리에는 딱지 위 도형이 없다 → 숫자가 아님. 쉼표 모양과 겹치면 쉼표로 */ if (MK && pgMask && !d.reject) { d.reject = true; st.dropped++; const rg = gl.find(g => REST_UNITS[g.cls.name] && g.box[0] <= d.box[2] && g.box[2] >= d.box[0] && g.box[1] <= d.box[3] && g.box[3] >= d.box[1]); d.vecDrop = rg ? rg.cls.name : '-'; } return; }
        if (d.reject) { /* 숫자가 아니라고 버렸는데 그 자리 도형은 숫자 모양 하나 → 되살림(묶인 두 자리의 뒷자리·괄호·붙임줄 뒤 음은 그대로) */ if (d.merged || d.pairTail || d.paren || d.tied) return; if (gm.length === 1 && gm[0].cls.name && /^\d$/.test(gm[0].cls.name) && Math.abs(gm[0].cy - d.y) < G * .2 && !m.digits.some(e => e !== d && !e.reject && e.box && Math.abs(e.y - d.y) < G * .2 && e.box[0] <= gm[0].cx && e.box[2] >= gm[0].cx)) { d.reject = false; d.was = d.label; d.label = gm[0].cls.name; d.score = .97; d.margin = .2; d.vec = 2; st.revived++; } return; }
        const names = gm.map(g => g.cls.name);
        if (!MK && names.every(nm => nm && !isD(nm))) { d.reject = true; d.vecDrop = names[0]; st.dropped++; const rl = names.find(nm => REST_UNITS[nm]); if (rl) { (m.rests = m.rests || []).push({ label: rl, score: .95, margin: .2, box: gm[0].box.map(Math.round), kind: 'rest', vec: 1 }); st.toRest++; } return; }
        if (names.every(nm => nm && /^\d$/.test(nm))) { const nl = names.join(''); if (nl !== String(d.label) && +nl <= 24 && (nl.length === 1 || nl[0] !== '0')) { d.was = d.label; d.label = nl; d.vec = 1; st.fixed++; } if (String(d.label) === nl) { d.score = Math.max(d.score || 0, .97); d.margin = Math.max(d.margin || 0, .2); } } });
      /* 두 자리 숫자: 흰 딱지 하나 위에 숫자 모양 둘 → 한 숫자(그 PDF 기타 2: 「10」을 「1」·「0」 두 음으로 읽었다) */
      if (pgMask) { const byM = new Map(); gl.forEach(g => { if (g.mk >= 0 && g.cls.name && /^\d$/.test(g.cls.name)) { if (!byM.has(g.mk)) byM.set(g.mk, []); byM.get(g.mk).push(g); } });
        byM.forEach(a => { if (a.length !== 2) return; a.sort((p2, q2) => p2.cx - q2.cx); const lab = a[0].cls.name + a[1].cls.name; if (+lab > 24 || a[0].cls.name === '0') return; const own = g => m.digits.find(d => !d.reject && !d.ignored && d.box && d.box[0] - 1.5 <= g.cx && d.box[2] + 1.5 >= g.cx && Math.abs(d.y - g.cy) < G * .45);
          const d1 = own(a[0]), d2 = own(a[1]); if (!d1 || !d2 || d1 === d2) return; d1.was = d1.label; d1.label = lab; d1.box = [Math.min(d1.box[0], d2.box[0]), Math.min(d1.box[1], d2.box[1]), Math.max(d1.box[2], d2.box[2]), Math.max(d1.box[3], d2.box[3])]; d1.x = (d1.box[0] + d1.box[2]) / 2; d1.score = .97; d1.margin = .2; d1.vec = 3; d1.twoDigit = true; d2.reject = true; d2.merged = true; st.pair = (st.pair || 0) + 1; }); }
      /* X(소리 없는 음): 선 두 개가 같은 가운데에서 엇갈린 도형(대각선 둘). 줄 위에 있고 그 자리에 읽은 것이 없으면 X 로 넣는다 */
      if (pgMask) { const vv = canvases[models.indexOf(m)]._vec, xs = vv.lines.filter(L => { const w = L[2] - L[0], h = L[3] - L[1]; return w >= G * .35 && w <= G * 1.2 && h >= G * .35 && h <= G * 1.2 && L[1] < s.bot + G * .5 && L[3] > s.top - G * .5; });
        for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) { const A = xs[i], B = xs[j], ax = (A[0] + A[2]) / 2, ay = (A[1] + A[3]) / 2, bx2 = (B[0] + B[2]) / 2, by = (B[1] + B[3]) / 2; if (Math.abs(ax - bx2) > 2.5 || Math.abs(ay - by) > 2.5) continue;
          const l = s.lines.reduce((a, b) => Math.abs(a.y - ay) < Math.abs(b.y - ay) ? a : b); if (Math.abs(l.y - ay) > G * .3 || ax < s.x0 + G * 3) continue;
          if (m.digits.some(d => d.box && !d.reject && Math.abs(d.y - l.y) < G * .3 && Math.abs(d.x - ax) < G * .5)) continue;
          m.digits.push({ label: 'X', x: ax, y: l.y, box: [Math.round(Math.min(A[0], B[0])), Math.round(Math.min(A[1], B[1])), Math.round(Math.max(A[2], B[2])), Math.round(Math.max(A[3], B[3]))], score: .97, margin: .2, vecNew: true, vecX: true }); st.xAdd = (st.xAdd || 0) + 1; } }
      /* 놓친 숫자: 줄 위에 숫자 모양이 있는데 읽은 숫자가 없다 */
      const head = s.x0 + G * 3; gl.forEach(g => { if (MK && !g.mask) return; if (used.has(g) || g.cx < head) return; const l = s.lines.reduce((a, b) => Math.abs(a.y - g.cy) < Math.abs(b.y - g.cy) ? a : b); if (Math.abs(l.y - g.cy) > G * .22) return;
        if ([s.header && s.header.tab, s.header && s.header.time].some(t => t && t.box && g.cx >= t.box[0] - 2 && g.cx <= t.box[2] + 2)) return;
        if (m.digits.some(d => d.box && Math.abs(d.y - l.y) < G * .3 && g.cx >= d.box[0] - G * .15 && g.cx <= d.box[2] + G * .15)) return;
        if (!g.cls.name || !/^(\d|X)$/.test(g.cls.name)) { st.unknown++; return; } if (g.cls.name === 'X') st.xAdd = (st.xAdd || 0) + 1;
        m.digits.push({ label: g.cls.name, x: g.cx, y: l.y, box: g.box.map(Math.round), score: .97, margin: .2, vecNew: true }); st.added++; }); });
    /* ④ 쉼표 모양인데 그림 읽기가 쉼표로 못 읽은 자리 → 쉼표로 넣는다(딱지를 쓰는 PDF 만) */
    if (MK) each((m, s, G, gl, under, pgMask) => { if (!pgMask) return; gl.forEach(g => { if (g.mask || !REST_UNITS[g.cls.name] || g.cx < s.x0 + G * 3 || g.cy < s.top - G * .3 || g.cy > s.bot + G * .3) return; if ((m.rests || []).some(r => r.box && r.box[0] - 2 <= g.cx && r.box[2] + 2 >= g.cx && r.box[1] - G <= g.cy && r.box[3] + G >= g.cy)) return; (m.rests = m.rests || []).push({ label: g.cls.name, score: .95, margin: .2, box: g.box.map(Math.round), kind: 'rest', vec: 1, guess: !!g.cls.guess }); st.toRest++; }); });
    /* ⑤ 박자 빗금(/ 모양 머리에 기둥이 달린 음 — 「앞의 코드를 이 박자로 친다」): 그 파트의 바로 앞 코드(숫자 묶음)를 빗금 자리에 그대로 한 번 더 넣는다. 빗금이 코드보다 먼저 나오면 넣지 않는다.
       파트 = 한 줄(시스템) 안에서 몇 번째 타브 단인지(partLayout). 줄·쪽이 바뀌어도 같은 파트의 앞 코드를 이어 쓴다 */
    if (MK && book.cls.some(c => c.name === 'slash')) { st.slash = 0; const L = partLayout(models), lastOf = {};
      models.forEach((m, mi) => { const v = canvases[mi] && canvases[mi]._vec; if (!m || !m.staves || !v) return; m.staves.slice().sort((a, b) => a.top - b.top).forEach(s => { const G = s.gap; let part = 0; if (L.multi) { const sy = L.systems.find(q => q.mi === mi && q.tabs.indexOf(s) >= 0); part = sy ? sy.tabs.indexOf(s) : 0; }
          const sl = v.glyphs.filter(g => !g.mask && g.cls.name === 'slash' && g.stemX != null && g.cy >= s.top - G * .6 && g.cy <= s.bot + G * .6 && g.cx >= s.x0 + G * 3 && g.cx <= s.x1 + G).map(g => ({ x: g.stemX, g }));
          /* 빗금 오른쪽 옆(빗금 높이 안)의 작은 점 = 점음표(위쪽 밖의 점은 스타카토) */ s.vecDots = s.vecDots || []; sl.forEach(o => { const g = o.g; if (v.glyphs.some(q => !q.mask && q !== g && q.box[2] - q.box[0] <= G * .5 && q.box[3] - q.box[1] <= G * .5 && q.box[0] >= g.box[2] - 1 && q.box[0] <= g.box[2] + G * .9 && q.cy >= g.box[1] + 1 && q.cy <= g.box[3])) s.vecDots.push(o.x); });
          const ds = m.digits.filter(d => !d.reject && !d.ignored && d.box && inS(d, s, G) && d.x > (s.partHead || 0)).sort((a, b) => a.x - b.x), items = []; ds.forEach(d => { const c = items[items.length - 1]; if (c && !c.g && d.x - c.x < G * .6) c.ds.push(d); else items.push({ x: d.x, ds: [d] }); }); sl.forEach(o => items.push(o)); items.sort((a, b) => a.x - b.x);
          const crosses=sl.length ? v.glyphs.filter(h=>h.cy>=s.top-.4*G && h.cy<=s.bot+.4*G && printedCross(h,G)) : [];
          for(const it of items){
            if(!it.g){
              // 뮤트는 해당 위치에서 한 번만 친다. 다음 빗금은 직전의 실제 운지를 다시 연주한다.
              strumDigits(it.ds,crosses,s,G);
              if(it.ds.every(d=>d.label==='X'))continue;
              lastOf[part]=it.ds.map(d=>({label:d.label,li:s.lines.reduce((bi,l,i)=>
                Math.abs(l.y-d.y)<Math.abs(s.lines[bi].y-d.y)?i:bi,0)}));
              continue;
            }
            const last=lastOf[part];
            if(!last?.length)continue;
            for(const o of last){
              const l=s.lines[o.li];
              if(!l)continue;
              m.digits.push({label:o.label,x:it.x,y:l.y,
                box:[Math.round(it.x-G*.3),Math.round(l.y-G*.4),Math.round(it.x+G*.3),Math.round(l.y+G*.4)],
                score:.97,margin:.2,vecNew:true,slash:true});
            }
            st.slash++;
          }
        });
      });
    }
    return st.fixed + st.dropped + st.added + st.revived + st.toRest + (st.slash || 0);
  }
  /** 파일(사진·PDF)·캔버스 목록 -> 쪽 그림 목록 */
  function pages(list, onStatus) {
    const out = []; let p = Promise.resolve();
    Array.from(list || []).forEach(f => { p = p.then(() => isPdf(f) ? pdfPages(f, onStatus).then(cs => cs.forEach(c => out.push(c))) : out.push(f)); });
    return p.then(() => out);
  }

  // ---------- 음 길이 ----------
  function fitUnits(u) { for (const a of ALLOWED) if (a <= u + 1e-6) return a; return 1; }

  /* 기둥만 있는 2분음표 (2026-12-02 자습, 저장된 원본 12마디): 어떤 그림체는 2분음표도 4분음표와 같은 기둥(꼬리·빔 없음)으로 그리고 뒤 간격만 넓게 둔다
     (그 악보: 8분 약 52, 4분 약 75, 2분 약 117 화소). 마디가 정확히 4분 하나만큼 모자라고, 꼬리 없는 기둥 음 가운데 뒤 간격이
     같은 줄 8분음표 간격(가운데값)의 1.85배 이상인 음이 딱 하나면 그 음을 2분음표로 본다. 추측으로 쉼표를 넣는 것이 아니라 그림의 간격이 근거. */
  /* 박자가 오선보에만 있는 악보 (2026-12-06 수호: 「엔진이 박자를 셀 수 있도록 업그레이드 해 줘」):
     타브에 박자 기둥이 하나도 없는 마디는 위 오선보의 음표·쉼표 길이(notebeat.js 가 읽은 것)를 가져온다.
     조건(틀린 박자를 넣지 않게): 오선보 마디의 합이 박자표와 정확히 같고, 타브의 음이 모두 오선보 음표와 가로 자리로 하나씩 짝지어질 때만.
     오선보에만 있고 타브 숫자가 없는 음표는 앞 음에서 이어지는 음(붙임줄 뒤 음 — 타브는 숫자를 안 적는다)으로, 쉼표는 오선보에 그려진 것만 넣는다. */
  /* 오선보 음높이로 타브 숫자 검산 (2026-12-06 수호가 고른 인식률 아이디어 1번):
     오선보 음표 머리가 놓인 자리(줄·칸)와 타브 숫자가 내는 음을 가로 자리로 짝지어 견준다.
     음자리표는 읽지 않는다 — 곡 전체에서 가장 잘 맞는 「맨 아랫줄의 음이름」과 옥타브를 통계로 정한다(85% 넘게 맞을 때만 믿음).
     음이름이 안 맞는(2반음 넘게 다른) 숫자는 같은 줄에서 오선보 음이 나는 프렛으로 고친다. 임시표(♯♭♮)가 붙은 음표는 반음이 달라질 수 있어 고치지 않고 세기만 한다. */
  /* 괄호 친 타브 숫자 「(8)」 찾기 (2026-12-06 수호: 「이음표를 잘 표현해 봐」): 기타프로식 악보는 붙임줄로 이어지는 음을 괄호 숫자로 적는다.
     숫자 왼쪽에 「(」, 오른쪽에 「)」 — 숫자 키만큼 길고 가늘며 가운데가 바깥으로 휜 획 — 이 둘 다 있으면 d.paren. (곧은 획은 1 이므로 휜 정도로 가른다) */
  function markParens(c, m) {
    if (!m || !m.digits || !m.digits.length) return 0;
    const W = c.width, H = c.height, d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const dark = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return false; const p = (y * W + x) * 4; return (d[p] * 77 + d[p + 1] * 150 + d[p + 2] * 29) >> 8 < 120; };
    const arc = (xa, xb, y0, y1, left) => {
      const h = y1 - y0 + 1, xs = []; let rows = 0;
      for (let y = y0; y <= y1; y++) { let a = -1, b = -1; for (let x = xa; x <= xb; x++) if (dark(x, y)) { if (a < 0) a = x; b = x; } if (a < 0) { xs.push(null); continue; } if (b - a + 1 > h * 0.34) return false; xs.push((a + b) / 2); rows++; }
      if (rows < h * 0.72) return false;
      const pick = (f0, f1) => { const v = xs.slice(Math.floor(h * f0), Math.ceil(h * f1)).filter(q => q != null); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null; };
      const t = pick(0, 0.2), mid = pick(0.4, 0.6), bt = pick(0.8, 1); if (t == null || mid == null || bt == null) return false;
      const bow = left ? (t + bt) / 2 - mid : mid - (t + bt) / 2;     // 「(」는 가운데가 왼쪽으로, 「)」는 오른쪽으로
      return bow >= h * 0.07;
    };
    let n = 0;
    m.digits.forEach(g => {
      if (g.ignored || g.reject || !g.box) return;
      const x0 = Math.round(g.box[0]), y0 = Math.round(g.box[1]), x1 = Math.round(g.box[2]), y1 = Math.round(g.box[3]), h = y1 - y0 + 1, r = Math.max(4, Math.round(h * 0.62)), pad = Math.round(h * 0.12);
      if (h < 7) return;
      if (arc(x0 - r, x0 - 1, y0 - pad, y1 + pad, true) && arc(x1 + 1, x1 + r, y0 - pad, y1 + pad, false)) { g.paren = true; n++; }
    });
    return n;
  }
  function notationPitch(bars, models, report) {
    const NAT = [0, 2, 4, 5, 7, 9, 11], pairs = [];
    bars.forEach(b => {
      const m = models[b.mi], nbAll = m && m.noteBeat; if (!nbAll || !nbAll.systems || !nbAll.systems.length) return;
      const sys = nbAll.systems.filter(q => q.bot < b.sTop).sort((p, q) => q.bot - p.bot)[0]; if (!sys || b.sTop - sys.bot > sys.g * 16) return;
      const tol = Math.max(sys.g * 1.6, b.sG * 0.9), nb = sys.bars.find(q => Math.abs(q.x1 - b.edge) <= tol && (Math.abs(q.x0 - b.x0) <= tol || q === sys.bars[0])); if (!nb) return;
      const N = nb.events.filter(e => !e.rest && e.step != null), lim = Math.max(sys.g * 1.2, b.sG * 0.7);
      b.evs.forEach(t => {
        if (t.notes.length !== 1) return; const n = t.notes[0]; if (n.dead || n.tieDest || n.fret == null || n.pitch == null) return;
        let best = null, bd = 1e9; N.forEach(e => { const d = Math.abs(e.x - t.x); if (d < bd) { bd = d; best = e; } });
        if (best && bd <= lim) pairs.push({ n, step: best.step, acc: best.acc });
      });
    });
    if (pairs.length < 12) return;
    const natOf = (base, step) => { const k = base + step; return 12 * Math.floor(k / 7) + NAT[((k % 7) + 7) % 7]; };
    const agree = (base, p) => { const d = (((p.n.pitch - natOf(base, p.step)) % 12) + 12) % 12; return d === 0 || d === 1 || d === 11; };
    let base = 0, top = -1; for (let b0 = 0; b0 < 7; b0++) { const c = pairs.filter(p => agree(b0, p)).length; if (c > top) { top = c; base = b0; } }
    report.pitchPairs = pairs.length; report.pitchAgree = top;
    if (top < pairs.length * 0.85) return;
    /* 옥타브: 맞는 짝에서 (타브 음 − 오선 자리의 제자리음)을 12로 묶은 값의 가장 흔한 것. 음이름별 보통 변화(조표): 그 음이름의 맞는 짝에서 가장 흔한 반음 차 */
    const octC = {}, altC = {};
    pairs.forEach(p => { if (!agree(base, p)) return; const d = p.n.pitch - natOf(base, p.step), o = Math.round(d / 12) * 12; octC[o] = (octC[o] || 0) + 1; if (!p.acc) { const L = (((base + p.step) % 7) + 7) % 7; (altC[L] = altC[L] || {})[d - o] = ((altC[L] || {})[d - o] || 0) + 1; } });
    const modeOf = o => { let k0 = null, c0 = -1; Object.keys(o || {}).forEach(k => { if (o[k] > c0) { c0 = o[k]; k0 = +k; } }); return k0; };
    const oct = modeOf(octC); if (oct == null) return;
    let fixed = 0, left = 0; const maxFix = Math.max(2, Math.round(pairs.length * 0.15));
    pairs.forEach(p => {
      if (agree(base, p)) return;
      if (p.acc || fixed >= maxFix) { left++; return; }
      const L = (((base + p.step) % 7) + 7) % 7, alt = modeOf(altC[L]) || 0, want = natOf(base, p.step) + oct + alt, open = p.n.pitch - p.n.fret, fret = want - open;
      if (fret < 0 || fret > 24 || fret === p.n.fret) { left++; return; }
      p.n.fretWas = p.n.fret; p.n.fret = fret; p.n.pitch = want; p.n.byNotation = true; fixed++;
    });
    report.pitchFixed = fixed; report.pitchDoubt = left;
  }
  function notationBeats(bars, models, barUnits, report) {
    let lastNote = null; const why = k => { (report.nbWhy = report.nbWhy || {})[k] = (report.nbWhy[k] || 0) + 1; };
    const pieces = u => { const out = []; let left = u, guard = 0; while (left > 1e-6 && guard++ < 6) { const a = ALLOWED.find(v => v <= left + 1e-6); if (!a) return null; out.push(a); left -= a; } return left > 1e-6 ? null : out; };
    bars.forEach(b => {
      const keep = () => { const ne = b.evs.filter(e => e.notes.length); if (ne.length) lastNote = ne[ne.length - 1]; };
      const m = models[b.mi], nbAll = m && m.noteBeat;
      if (!nbAll || !nbAll.systems || !nbAll.systems.length || !b.evs.length || b.evs.some(e => e.timed) || b.evs.some(e => !e.notes.length)) { why('pre:' + (!nbAll ? 'nonb' : !b.evs.length ? 'empty' : b.evs.some(e => e.timed) ? 'timed' : 'rest')); return keep(); }
      const sys = nbAll.systems.filter(q => q.bot < b.sTop).sort((p, q) => q.bot - p.bot)[0];
      if (!sys || b.sTop - sys.bot > sys.g * 16) { why('nosys'); return keep(); }
      const tol = Math.max(sys.g * 1.6, b.sG * 0.9), nb = sys.bars.find(q => Math.abs(q.x1 - b.edge) <= tol && (Math.abs(q.x0 - b.x0) <= tol || q === sys.bars[0]));
      // 원래 박자와 맞는 판독을 우선하고, 다른 박자표에 4/4 후보를 쓰지 않는다.
      const rhythm=nb?.units!==barUnits && nb?.pairedRhythm?.units===barUnits ? nb.pairedRhythm : nb;
      if (!rhythm || rhythm.full || rhythm.units !== barUnits) { why(!nb ? 'nobar' : nb.full ? 'full' : 'units' + nb.units); return keep(); }
      const T = b.evs.slice().sort((p, q) => p.x - q.x), N = rhythm.events.slice().sort((p, q) => p.x - q.x), used = new Map();
      let from = 0, ok = true;
      T.forEach(t => {
        let best = -1, bd = 1e9;
        for (let k = from; k < N.length; k++) { if (N[k].rest) continue; const d = Math.abs(N[k].x - t.x); if (d < bd) { bd = d; best = k; } }
        if (best < 0 || bd > Math.max(sys.g * 1.5, b.sG * 0.8)) { ok = false; return; }
        used.set(best, t); from = best + 1;
      });
      if (!ok) { why('pair' + T.length + '/' + N.filter(e => !e.rest).length); return keep(); }
      const out = [];
      let prev = lastNote, bad = false;
      N.forEach((n, k) => {
        const ps = pieces(n.units); if (!ps) { bad = true; return; }
        ps.forEach((u, pi) => {
          if (n.rest) { out.push({ x: n.x + pi, notes: [], units: u, timed: true, dot: false }); return; }
          const t = pi === 0 ? used.get(k) : null;
          if (t) { t.units = u; t.timed = true; t.dot = false; out.push(t); prev = t; return; }
          if (!prev) { bad = true; return; }
          prev.notes.forEach(z => { z.tieOrigin = true; });
          const e = { x: n.x + pi, notes: prev.notes.map(z => ({ string: z.string, fret: z.fret, pitch: z.pitch, dead: z.dead, tied: true, tieDest: true, fromNotation: true })), units: u, timed: true, dot: false, tieDest: true, src: prev.src };
          out.push(e); prev = e; report.notationTies = (report.notationTies || 0) + 1;
        });
      });
      if (bad || out.reduce((a, e) => a + e.units, 0) !== barUnits) { T.forEach(t => { t.timed = false; }); return keep(); }
      b.evs = out; report.notationBars = (report.notationBars || 0) + 1; report.timedBeats += out.length; report.guessedBeats = Math.max(0, report.guessedBeats - T.length);
      lastNote = prev;
    });
  }
  function halfByGap(bars, barUnits, report) {
    const gapsOf = b => { const ev = b.evs.slice().sort((p, q) => p.x - q.x); return ev.map((e, i) => ({ e, gap: i + 1 < ev.length ? ev[i + 1].x - e.x : null })); };
    const e8 = {};
    bars.forEach(b => gapsOf(b).forEach(({ e, gap }) => { if (gap && e.timed && e.units === 2 && !e.dot) (e8[b.sid] = e8[b.sid] || []).push(gap); }));
    bars.forEach(b => {
      const sum = b.evs.reduce((a, e) => a + e.units, 0); if (barUnits - sum !== 4) return;
      const g8 = (e8[b.sid] || []).slice().sort((p, q) => p - q); if (g8.length < 3) return;
      const med = g8[g8.length >> 1];
      const cand = gapsOf(b).filter(({ e, gap }) => gap && e.timed && e.units === 4 && !e.dot && e.notes.length && gap >= med * 1.85);
      if (cand.length !== 1) return;
      cand[0].e.units = 8; report.halfByGap = (report.halfByGap || 0) + 1;
    });
    /* 2026-12-06 수호: 「타브에 박이 안 맞을 때는 기둥이 4분음표가 아니라 2분음표일 수 있어, 그러면 2분음표로 표기해야 해」
       위 규칙(딱 4분 하나 모자람 + 후보 하나)을 넓힘: 마디가 4분음표 몇 개만큼(4·8·12칸) 모자라면, 꼬리·빔 없는 기둥 음 가운데 「뒤 간격이 넓은 것」부터 그 수만큼 2분음표로.
       근거는 그림의 간격: 마지막 음은 마디선까지의 거리. 후보가 필요한 수보다 많으면 고른 것의 간격이 남는 것보다 1.35배 넘게 넓을 때만(애매하면 그대로 둠). */
    bars.forEach(b => {
      if (!b.evs.length || b.evs.some(e => !e.timed)) return;
      const sum = b.evs.reduce((a, e) => a + e.units, 0), lack = barUnits - sum; if (lack <= 0 || lack % 4) return;
      const need = lack / 4, ev = b.evs.slice().sort((p, q) => p.x - q.x);
      const cand = ev.map((e, i) => ({ e, gap: i + 1 < ev.length ? ev[i + 1].x - e.x : (b.edge != null ? b.edge - e.x : 0) })).filter(({ e, gap }) => gap > 0 && e.units === 4 && !e.dot && e.notes.length && !e.grace);
      if (cand.length < need) return;
      cand.sort((p, q) => q.gap - p.gap);
      const pick = cand.slice(0, need), rest = cand.slice(need);
      const g8 = (e8[b.sid] || []).slice().sort((p, q) => p - q), q4 = g8.length >= 3 ? g8[g8.length >> 1] * 2 : 0;
      if (rest.length && pick[pick.length - 1].gap < rest[0].gap * 1.35) return;
      if (q4 && pick[pick.length - 1].gap < q4 * 1.35) return;
      pick.forEach(c => { c.e.units = 8; }); report.halfByGap = (report.halfByGap || 0) + need;
    });
  }

  // 한 마디 안의 사건(음·쉼표)들을 박자표 길이에 맞춘다
  function settle(evs, barUnits) {
    /* 쉼표는 그림에서 찾은 것만 (2026-12-02 수호: 「악보 만들 때 박자가 안 맞아도 추측으로 쉼표를 절대 넣지 않는다」):
       빈 마디를 온쉼표로 채우거나, 모자란 마디 끝을 쉼표로 채우던 것을 없앰. 모자란 마디는 그대로 두고(기타프로·alphaTab 은 마디 길이대로 재생), 넘칠 때만 아래에서 줄인다 */
    if (!evs.length) return [];
    const known = evs.some(e => e.timed);
    // 박자 정보가 하나도 없으면 마디를 고르게 나눈다
    if (!known) { const u = fitUnits(barUnits / evs.length); evs.forEach(e => { e.units = u; }); }
    let sum = evs.reduce((a, e) => a + e.units, 0), guard = 0;
    /* 마디가 넘치면 먼저 「꼬리 없는 기둥 하나 = 4분음표」로 읽은 것 중 박의 중간(엇박)에서 시작하는 것을 8분음표로 줄인다.
       (실제 악보: 4분·8분쉼표·8분·8분·8분·4분 에서 쉼표 뒤 8분음표의 꼬리를 못 읽어 4분으로 봄 → 전에는 마디 전체를 반으로 줄여 16분음표가 됐다)
       그래도 넘칠 때만 전체를 반으로 줄인다. */
    /* 점이 스타카토였던 경우(2026-12-01 수호: 「스타카토인데 인식을 못하고 있어 — 스타카토는 음표 최대 거리를 넘지 말고, 음 길이를 쪼개서(짧게)」):
       기둥 옆 점을 점음표로 읽어 마디가 넘치면, 그 점은 늘리는 점이 아니라 스타카토다 → 길이를 원래대로(1.5배 취소) 두고 스타카토 표시(소리는 짧게 끊김). */
    for (let k = 0; k < 8 && sum > barUnits; k++) {
      const e = evs.find(o => o.dot && o.notes.length && o.units % 3 === 0); if (!e) break;
      const u = e.units / 1.5; sum -= e.units - u; e.units = u; e.dot = false; e.dotStaccato = true;
      e.notes.forEach(nt => { if (!nt.dead) nt.staccato = true; });
    }
    let fix = 0;
    while (sum > barUnits && fix++ < 8) {
      let pos = 0, cand = null;
      for (const e of evs) { if (e.units === 4 && e.notes.length && pos % 4 !== 0) { cand = e; break; } pos += e.units; }
      if (!cand) cand = evs.find(e => !e.timed && e.units >= 4);
      if (!cand) break;
      cand.units = 2; sum -= 2;
    }
    while (sum > barUnits && guard++ < 3) { evs.forEach(e => { e.units = Math.max(1, fitUnits(e.units / 2)); }); sum = evs.reduce((a, e) => a + e.units, 0); }
    const out = evs.map(e => ({ units: e.units, notes: e.notes, chord: e.chord, rest: !e.notes.length, lyric: e.lyric, src: e.src, grace: e.grace,
      ...(e.legatoOrigin || e.legatoDest ? {legatoOrigin:!!e.legatoOrigin,legatoDest:!!e.legatoDest} : {}) }));   // 붙임줄은 음마다(n.tieOrigin / n.tieDest) 들어 있음
    return out;
  }

  // ---------- 인식 결과 -> 타브 자료 ----------
  /* models: ScoreV4.analyze 결과 목록 (위에서 아래 순서). opt: { title, artist, bpm, edits(행별 교정 목록, 3번용) } */
  // 영상 캡처의 박자표가 1/4·3/4 등으로 잘못 잡혀도 모든 박을 일괄 축소하지 않는다.
  // 맨 앞에 위아래로 같은 4가 있고, 마디 경계와 실제 기둥의 4박 합까지 일치해야 한다.
  function captureFour(c,s){
    if(!c || !s || s.lines?.length!==6 || !s.partEdges)return false;
    const g=s.gap,x0=Math.round(s.partEdges[0]),y0=Math.round(s.top),w=Math.ceil(7*g),h=Math.ceil(5*g);
    if(!(g>=10 && g<=100))return false;
    const raw=c.getContext('2d').getImageData(x0,y0,w,h).data;
    const dark=(x,y)=>{const k=(Math.round(y)*w+Math.round(x))*4;return raw[k+3]>120 && raw[k+1]<145;};
    const four=(x,y)=>{
      const at=(a,b)=>dark(x+a*g,y+b*g);
      return [-.37,-.2,.04,.28,.44].every(a=>at(a,0)||at(a,.045)) &&
        [-.31,-.12,.14,.28].every(b=>at(.2,b)) &&
        at(-.17,-.43) && at(-.04,-.7) && !at(-.34,.22) && !at(-.04,-.25) && !at(.38,-.46);
    };
    for(let x=Math.round(3*g);x<6*g;x++)for(let y=Math.round(1.82*g);y<2.22*g;y++){
      if(!four(x,y))continue;
      for(let d=Math.round(1.17*g);d<1.47*g;d++)if(four(x,y+d))return true;
    }
    return false;
  }
  function verifiedMeter(bars,timeSig,explicit,four,report){
    if(explicit || timeSig[0]===timeSig[1] || bars.length<8 || !bars.every((b,i)=>b.printed===i+1))return timeSig;
    const half=timeSig[0]*2===timeSig[1];
    if(!half && !four)return timeSig;
    const counts=bars.filter(b=>b.evs.length>=3 && b.evs.every(e=>e.timed)).map(b=>b.evs.reduce((n,e)=>n+e.units,0));
    const full=counts.filter(u=>u===16).length;
    if(full<6 || full<=counts.length/2 || full<3*counts.filter(u=>u===16*timeSig[0]/timeSig[1]).length)return timeSig;
    report.headerMeter=timeSig;
    return [4,4];
  }

  function toTab(models, opt) {
    opt = opt || {};
    const E3 = root.ScoreV3;
    const bars = [], systems = [], report = { staves: 0, measures: 0, notes: 0, uncertain: 0, timedBeats: 0, guessedBeats: 0, rests: 0 };
    let nLines = 0, timeSig = Array.isArray(opt.timeSig) ? opt.timeSig.slice() : null, bpm = +opt.bpm || 0;   // opt.timeSig: 여러 단 악보(partTabs)가 정해 준 박자표
    const lastOn = {};   // 기타 줄(string)별 마지막 음 — 지워진 붙임줄 뒤 음의 프렛을 앞 음에서 가져온다(악보 줄이 바뀌어도 이어짐)
    models.forEach((m, mi) => {
      if (!m || !m.staves) return;
      /* REVIEW_SHARED_BASS_STEM_PROTECT_BEGIN */
      // markTied may recalculate ties. Remember protective input flags for review triage only.
      const reviewFlags=['verified','ownerConfirmed','ai','gptAccepted','learned','taught','tied','ghost','paren'];
      const reviewProtected=m.staves.some(s=>s.gap===14&&s.lines.length===4)?
        new Set((m.digits||[]).filter(d=>reviewFlags.some(k=>d[k]))):null;
      /* REVIEW_SHARED_BASS_STEM_PROTECT_END */
      // 붙임줄 뒤 숫자(다시 치지 않는 음) 표시
      try { if (root.ScoreV4 && root.ScoreV4.markTied) root.ScoreV4.markTied(m); } catch (e) { /* 무시 */ }
      if (!bpm && m.tempo && +m.tempo.value) bpm = +m.tempo.value;
      const staves = m.staves.slice().sort((a, b) => a.top - b.top);
      staves.forEach(s => {
        const G = s.gap, lines = s.lines.map(l => l.y);
        if(s.missing){
          // 원본에 인쇄되지 않은 마디: 자리만 비워 두어 다음 줄이 찍힌 번호의 자리에 오게 한다. 좌표가 없으므로 AI 대조에서도 빠진다.
          const next=s.printedFirst??s.first;
          for(let k=0;k<s.missing;k++){
            bars.push({evs:[{x:0,notes:[],units:16,timed:true,wholeRest:true}],edge:s.partEdges[0],sG:G,sid:report.staves,mi});
            (report.missingBars ||= []).push(next-s.missing+k);
          }
          systems.push(s.missing);
        }
        if(s.restOnly){
          report.staves++;
          for(const [j,edge] of s.partEdges.slice(1).entries()){
            const x0=s.partEdges[j];
            bars.push({evs:[{x:(x0+edge)/2,notes:[],units:16,timed:true,wholeRest:true}],edge,x0,sTop:s.top,sG:G,sid:report.staves,mi});
            report.restBars=(report.restBars||0)+1;
          }
          systems.push(s.partEdges.length-1);return;
        }
        if (!nLines) nLines = lines.length;
        report.staves++;
        if (!timeSig && s.header && s.header.time && +s.header.time.n && +s.header.time.d) timeSig = [+s.header.time.n, +s.header.time.d];
        const inStaff = d => d.y >= s.top - G * .3 && d.y <= s.bot + G * .3;
        /* 오선보의 음자리표·조표·박자표 아래 자리(= 타브의 「TAB」 글자 자리)에 있는 숫자는 음이 아니다 — 음표가 없는 줄에서 TAB 글자를 1·8 로 읽던 것 */
        const hdSys = m.noteBeat && m.noteBeat.systems && m.noteBeat.systems.filter(q => q.bot < s.top && s.top - q.bot < q.g * 16).sort((p, q) => q.bot - p.bot)[0], hdEnd = s.partHead != null ? s.partHead : (hdSys && hdSys.headEnd || 0);   // partHead: 여러 단 악보(partTabs)가 정해 준 머리글 끝
        const digits = (m.digits || []).filter(d => !d.ignored && !d.reject && !d.merged && inStaff(d) && /^(\d{1,2}|X)$/.test(String(d.label)) && !(hdEnd && d.box && (d.box[0] + d.box[2]) / 2 <= hdEnd));
        const rests = (m.rests || []).filter(r => { const y = (r.box[1] + r.box[3]) / 2; return y >= s.top - G && y <= s.bot + G; });
        const chords = (m.texts || []).filter(t => !t.sharedTab && t.kind === 'chord' && !t.section && (t.value || t.guess) &&
          /* 줄 맨 앞(4선 시작 바로 옆)의 글자는 마디 번호다 — 「39」를 「B9」로 읽어 코드로 넣던 실수 (2026-12-01, 퇴사할게여 39·87·95·101마디) */
          !(t.box[0] < s.x0 + G * .8 && t.box[2] < s.x0 + G * 2.2) && !/^\d+$/.test(String(t.value || t.guess)) &&   /* 네모 안 글자(리허설 마크 A·B·E…)는 코드로 읽지 않음 (2026-12-01 수호: 「네모 안의 영어를 모두 인식하지 말자」) */
          t.box[3] <= s.top + G * .2 && t.box[3] >= s.top - G * 4.5);
        const rh = s.rhythm || { stems: [], beams: [], flags: [] };
        // 계이름을 쓸 높이: 줄 아래로 내려간 기둥·빔 끝 중 가장 낮은 곳 (가사가 없는 박용)
        let low = s.bot;
        rh.stems.forEach(t => { if (t.far > low && t.far < s.bot + G * 6) low = t.far; });
        rh.beams.forEach(b => { if (b.y > low && b.y < s.bot + G * 6) low = b.y; });
        // 같은 세로줄(한 박)에 있는 숫자 묶기
        const cols = [], slideXs = [], graces = [];   // slideXs: 음이 아닌 것으로 본 「확신 없는 글자」 자리 = 슬라이드 표시일 가능성 (V4.4.39)
        digits.slice().sort((a, b) => a.x - b.x).forEach(d => {
          const c = cols.find(c => Math.abs(c.x - d.x) < G * .55);
          if (c) { c.ds.push(d); c.x = (c.x * (c.ds.length - 1) + d.x) / c.ds.length; } else cols.push({ x: d.x, ds: [d] });
        });
        /* 리듬(기둥)이 있는 줄에서, 기둥이 없는 숫자 칸은 음이 아닐 가능성이 높다 (실제 악보에서 본 실수):
         *  - 첫 기둥보다 왼쪽·줄 시작 근처 칸 = 박자표(4/4)나 TAB 글자를 숫자로 읽은 것 -> 버림 (위아래로 겹친 두 숫자는 박자표로 읽음)
         *  - 그 밖의 기둥 없는 한 글자 칸이 '1' 이거나 확실하지 않으면 = 쉼표나 마디선을 숫자로 읽은 것 -> 버림 (예전에는 4분쉼표로 바꿨지만, 쉼표는 그림에서 찾은 것만 — 2026-12-02 수호: 「추측으로 쉼표를 절대 넣지 않는다」) */
        const stemXs = rh.stems.map(t => t.x).sort((a, b) => a - b);
        /* 온음표는 기둥이 없다. 마디 안에 또렷한 숫자 칸이 그것 하나뿐이고 기둥·쉼표도 없으면 음으로 남긴다
           (2026-12-29 자습, gpbench 「온음표 섞임」: 아래에서 「쉼표·박자표를 잘못 읽은 것」으로 버려 마디가 통째로 사라지고 뒤 마디가 모두 한 칸씩 밀림).
           세로줄을 1 로 읽은 것이 살아나지 않게 마디선에서 0.6칸 넘게 떨어진 것만, 첫 마디는 TAB·박자표 자리를 지난 것만 본다 */
        const tabHd = s.header && s.header.tab && s.header.tab.box, firstRow = report.staves === 1, headX = tabHd ? tabHd[2] + G * (firstRow ? 2.5 : 1) : s.x0 + G * 6;
        const digHs = digits.filter(d => d.box && E3 && E3.eligible && E3.eligible(d)).map(d => d.box[3] - d.box[1]).sort((a, b) => a - b), digMid = digHs.length ? digHs[digHs.length >> 1] : 0;
        const wholeEdges = [s.x0, ...(s.bars || []), s.x1].sort((a, b) => a - b);
        const loneWhole = c => {
          const d = c.ds[0]; if (c.ds.length !== 1 || !d.box || c.x < headX) return false;
          if (!(E3 && E3.eligible && E3.eligible(d)) && !(d.score >= .7 && d.margin >= .07)) return false;
          /* 둘째 줄부터는 박자표가 없어 TAB 바로 뒤가 첫 음 자리다. 박자표 숫자(더 큼)가 섞이지 않게 키가 이 줄의 다른 숫자와 같은 것만 */
          if (tabHd && c.x < tabHd[2] + G * 2.5 && !(digMid && Math.abs((d.box[3] - d.box[1]) - digMid) <= Math.max(1, digMid * .12))) return false;
          let l = s.x0, r = s.x1; wholeEdges.forEach(x => { if (x <= c.x) l = x; }); r = wholeEdges.find(x => x > c.x) ?? s.x1;
          if (r - l < G * 2.5 || d.box[0] - l < G * .6 || r - d.box[2] < G * .6) return false;
          const inBar = x => x > Math.max(l, headX - G * .5) && x < r;
          return !stemXs.some(inBar) && !rests.some(q => inBar((q.box[0] + q.box[2]) / 2)) && !cols.some(o => o !== c && inBar(o.x));
        };
        if (stemXs.length >= 4) {
          for (let i = cols.length - 1; i >= 0; i--) {
            const c = cols[i];
            if (loneWhole(c)) { report.wholeKept = (report.wholeKept || 0) + 1; continue; }
            if (stemXs.some(x => Math.abs(x - c.x) < G * .6)) {
              /* 기둥이 가까이 있어도, 그 기둥에 더 가까운 확신한 숫자 칸이 따로 있으면 그 기둥은 그 칸의 것이다.
                 남은 「확신 없는 글자 하나」는 음이 아니라 슬라이드·꾸밈 표시 (2026-12-01 실제 PDF 94마디: 5 와 7 사이의 슬라이드 표시가 4? 로 음이 됨) */
              const d0 = c.ds[0];
              if (c.ds.length === 1 && E3 && E3.eligible && !E3.eligible(d0) && !d0.verified && !d0.pairLead) {
                const sx = stemXs.slice().sort((p, q) => Math.abs(p - c.x) - Math.abs(q - c.x))[0];
                if (cols.some(o => o !== c && Math.abs(o.x - sx) < Math.abs(c.x - sx) - 1 && o.ds.some(e => E3.eligible(e)))) { slideXs.push(c.x); cols.splice(i, 1); report.junkNearStem = (report.junkNearStem || 0) + 1; }
              }
              continue;
            }
            if (c.x < stemXs[0] - G && c.x < s.x0 + G * 6 && !c.ds.some(d=>d.pixelStem)) {
              if (c.ds.length === 2 && !timeSig) { const o = c.ds.slice().sort((a, b) => a.y - b.y); if (/^[248]$/.test(o[1].label) && /^\d{1,2}$/.test(o[0].label)) timeSig = [+o[0].label, +o[1].label]; }
              report.headerJunk = (report.headerJunk || 0) + c.ds.length; cols.splice(i, 1); continue;
            }
            const d = c.ds[0];
            if (rh.beams.some(b => c.x >= b.l - G * .35 && c.x <= b.r + G * .35)) {
              /* 빔 아래에 있으면 기둥을 못 찾았어도 음이다(실제 악보: 빔 아래 1 이 쉼표로 바뀜). 다만 엔진이 확신하지 못한 글자 하나뿐이면 음이 아니라 슬라이드·꾸밈 표시다
                 (2026-12-01 「퇴사할게여」 64마디: 10 뒤의 슬라이드 표시를 4? 로 읽어 음이 하나 늘고 마디가 넘쳐 16분음표 줄이 됨) */
              if (c.ds.length === 1 && E3 && E3.eligible && !E3.eligible(d) && !d.verified && !d.pairLead && !(d.pixelStem && (d.photoMatch || d.pairedArc))) { slideXs.push(c.x); cols.splice(i, 1); report.junkUnderBeam = (report.junkUnderBeam || 0) + 1; }
              continue;
            }
            if (c.ds.length === 1 && (String(d.label) === '1' || (E3 && E3.eligible && !E3.eligible(d))) && !d.verified && !d.pairLead && !d.pixelStem && !rests.some(r => Math.abs((r.box[0] + r.box[2]) / 2 - c.x) < G)) {
              report.stemlessDropped = (report.stemlessDropped || 0) + 1; cols.splice(i, 1);
            }
          }
        }
        // 슬라이드 아웃 꼬리가 붙은 숫자·X 찾기. 꼬리 달린 X 와 붙임줄로 이어진 앞의 X 도 같은 음(뮤트 아님)으로 본다
        const outs = (m.ornaments || []).filter(o => o.kind === 'slide' && o.out && o.near);
        const hasOut = d => outs.find(o => Math.abs(o.near.x - d.x) < 1.5 && Math.abs(o.near.y - d.y) < 1.5);
        const slideOf = d => {
          const o = hasOut(d); if (o) return o;
          if (String(d.label) !== 'X') return null;
          const linked = (m.ties || []).some(t => Math.abs((t.box[1] + t.box[3]) / 2 - d.y) < G * 1.1 && t.box[0] >= d.box[2] - 2 && t.box[0] - d.box[2] < G * .8 &&
            cols.some(c2 => c2.ds.some(e => e !== d && String(e.label) === 'X' && hasOut(e) && Math.abs(e.y - d.y) < 1.5 && e.box[0] >= t.box[2] - 2 && e.box[0] - t.box[2] < G * .8)));
          return linked ? {} : null;
        };
        /* 꾸밈음(2026-11-30 자습, 저장된 원본): 작은 숫자 + 다른 기둥의 절반도 안 되는 짧은 기둥. 박을 차지하지 않으므로 음으로 세지 않는다(세면 마디가 넘쳐 전체 길이가 반으로 줄어듦) */
        const med = a => { const v = a.slice().sort((p, q) => p - q); return v.length ? v[v.length >> 1] : 0; };
        const stemLen = med(rh.stems.map(t => Math.abs(t.b - t.a))), digH = med(cols.reduce((a, c) => a.concat(c.ds.filter(d => d.box).map(d => d.box[3] - d.box[1])), []));
        if (rh.stems.length >= 4 && stemLen && digH) for (let i = cols.length - 1; i >= 0; i--) {
          // (확인된 숫자여도 꾸밈음일 수 있다 — 「확인」은 숫자가 무엇인지에 대한 것이지 박을 차지하는지와는 상관없다. 실제 악보 52마디에서 확인된 꾸밈음 2 가 박으로 세어져 마디가 넘쳤음)
          const c = cols[i], d = c.ds[0]; if (c.ds.length !== 1 || !d.box) continue;
          const st = rh.stems.filter(t => Math.abs(t.x - c.x) < G * .45).sort((a, b) => Math.abs(a.x - c.x) - Math.abs(b.x - c.x))[0];
          // 숫자 키 기준은 0.88배(전에는 0.8배: 쪽 그림을 0.99배로 줄였을 뿐인데 꾸밈음 키가 0.80배로 걸려 박으로 세어짐 — 실제 악보 52마디)
          if (st && !st.half && Math.abs(st.b - st.a) < stemLen * .55 && d.box[3] - d.box[1] < digH * .88) {
            cols.splice(i, 1); report.grace = (report.grace || 0) + 1;
            /* 꾸밈음을 버리지 않고 뒤 음 앞의 꾸밈음으로 붙인다 (2026-12-01 수호: 「이 부분은 인식이 잘못됐어, 꾸밈음을 넣어 줘야지」 — 퇴사할게여 18마디 [2]→4) */
            if (String(d.label) !== 'X' && /^\d+$/.test(String(d.label))) { let li = 0; lines.forEach((y, k) => { if (Math.abs(y - d.y) < Math.abs(lines[li] - d.y)) li = k; }); const string = lines.length - 1 - li, fret = +d.label; graces.push({ x: c.x, notes: [{ string, fret, pitch: (STD[lines.length] || STD[6])[string] + fret }] }); }
          }
        }
        // 기둥 하나의 길이(16분 = 1): 빔/꼬리 개수로 4분·8분·16분, 옆에 점이 있으면 1.5배 (점4분 = 6, 점8분 = 3)
        const stemUnits = st => {
          /* 줄에서 멀리 떨어진 박자 줄(score-v4 ext, 2026-12-08 수호: 「짧은 기둥은 2분음표였네」): 짧은 기둥 = 2분음표(점이 있으면 점2분), 그 줄에서 기둥이 아예 없는 숫자 = 온음표 */
          if (!st) return rh.ext ? { units: 16, timed: true, dot: false } : { units: 4, timed: false, dot: false };
          if (st.half) { const d2 = !!st.dot || (rh.dotted || []).some(x => Math.abs(x - st.x) < G * .25); if (d2) report.dotted = (report.dotted || 0) + 1; report.halfStem = (report.halfStem || 0) + 1; return { units: d2 ? 12 : 8, timed: true, dot: d2 }; }
          const fl = rh.flags.find(f => Math.abs(f.x - st.x) < G * .25 && f.dir === st.dir);
          const nb = rh.beams.filter(b => st.x >= b.l - G * .22 && st.x <= b.r + G * .22 && b.dir === st.dir && Math.abs(b.y - st.far) < G * 1.1).length;
          const n = fl ? fl.n : nb; let units = n >= 2 ? 1 : n === 1 ? 2 : 4, dot = false;
          if (units >= 2 && (rh.dotted || []).some(x => Math.abs(x - st.x) < G * .25)) { units = units * 1.5; report.dotted = (report.dotted || 0) + 1; dot = true; }
          return { units, timed: true, dot };
        };
        const events = cols.map(c => {
          const notes = [], used = {};
          c.ds.forEach(d => {
            let li = 0; lines.forEach((y, i) => { if (Math.abs(y - d.y) < Math.abs(lines[li] - d.y)) li = i; });
            const string = lines.length - 1 - li; if (used[string]) return; used[string] = 1;
            const so = slideOf(d), isX = String(d.label) === 'X';
            const dead = isX && !so, fret = isX ? (so ? X_SLIDE_FRET : 0) : +d.label;
            if (d.gptAccepted || (E3 && E3.eligible && !E3.eligible(d))) report.uncertain++;
            if (so) {   // 슬라이드 아웃: X 여도 뮤트가 아니라 소리 나는 음 (GP 슬라이드 4=아래로 나감, 8=위로 나감)
              /* 2026-12-01 수호: 「X 에 슬라이드 아웃이 붙으면 뮤팅이 아니야, 아무 음이야」 → 악보에는 X 그대로 두고(dead 표시 + 슬라이드), 1번 뷰어가 소리를 만들 때 소리 나는 음으로 바꿔 낸다 */
              const nt = isX ? { string, fret: 0, pitch: (STD[lines.length] || STD[6])[string], dead: true, xSlide: true } : { string, fret, pitch: (STD[lines.length] || STD[6])[string] + fret };
              if (so.out) { nt.slide = so.out === 'down' ? 4 : 8; report.slideOut = (report.slideOut || 0) + 1; }
              notes.push(nt); return;
            }
            notes.push(dead ? { string, fret, pitch: (STD[lines.length] || STD[6])[string], dead: true } : { string, fret, pitch: (STD[lines.length] || STD[6])[string] + fret });
            if (d.slideInto && !dead) { notes[notes.length - 1].slide = (notes[notes.length - 1].slide || 0) | (d.slideInto === 'above' ? 32 : 16); report.slideIn = (report.slideIn || 0) + 1; }   /* 슬라이드 인 (V4.4.49) */
            if ((d.tied || d.paren || d.pairedArc==='end') && !dead) { notes[notes.length - 1].tied = true; if (d.paren) notes[notes.length - 1].paren = true; }   // 붙임줄 뒤 숫자, 괄호 친 숫자 (8) = 앞 음에서 이어지는 음
            if (d.hopo && !dead && !d.tied) notes[notes.length - 1].hopo = true;   // 해머온·풀오프 호 뒤 숫자 (자습 2026-12-03)
            if (dead) report.dead = (report.dead || 0) + 1;
          });
          // 음 길이: 가장 가까운 기둥 + 빔/꼬리 개수
          const st = rh.stems.filter(t => Math.abs(t.x - c.x) < G * .45).sort((a, b) => Math.abs(a.x - c.x) - Math.abs(b.x - c.x))[0];
          const su = stemUnits(st), units = su.units, timed = su.timed, dotFlag = su.dot;
          timed ? report.timedBeats++ : report.guessedBeats++;
          // 스타카토: 이 칸의 기둥 위에 점이 있으면 음마다 표시
          if (st && (rh.staccato || []).some(x => Math.abs(x - st.x) < G * .25)) { notes.forEach(nt => { if (!nt.dead) nt.staccato = true; }); report.staccato = (report.staccato || 0) + 1; }
          /* REVIEW_SHARED_BASS_STEM_BEGIN
             14px 4줄 베이스에서 한 실제 기둥에 숫자 두 칸이 같은 박으로 잡히는 경우
             검수 근거만 남긴다. 프렛·길이·음수·기존 확정/학습 값은 변경하지 않는다. */
          const d0 = c.ds[0];
          const reviewStem = G===14 && lines.length===4 && notes.length===1 && c.ds.length===1 &&
            /^\d$/.test(String(d0.label)) && !reviewProtected?.has(d0) && !reviewFlags.some(k=>d0[k]) &&
            st && st.dir===-1 && !st.inner && !st.recovered && st.anchor!=null && st.near<=s.top && st.far<s.top-G*.7 ? st : null;
          if(reviewStem)return { x: c.x, notes, units, timed, dot: dotFlag, src: { mi, x: c.x, g: G, low }, reviewStem };
          /* REVIEW_SHARED_BASS_STEM_END */
          /* REVIEW_ADJACENT_UNTIMED_BASS_BEGIN
             14px 4줄 베이스의 분리 숫자 중 한쪽만 기둥과 연결되는 사례(괄호 그림 포함).
             동일 기둥 보류 판단에 필요한 표식만 남기고 기존 프렛·길이는 그대로 둔다. */
          if(G===14 && lines.length===4 && !st && !timed && notes.length===1 && c.ds.length===1 &&
            (/^\d$/.test(String(d0.label)) || (d0.label==='11' && d0.leadOne)) &&
            !reviewProtected?.has(d0) && !reviewFlags.some(k=>d0[k]))
            return { x: c.x, notes, units, timed, dot: dotFlag, src: { mi, x: c.x, g: G, low }, reviewUntimedFragment:true };
          /* REVIEW_ADJACENT_UNTIMED_BASS_END */
          return { x: c.x, notes, units, timed, dot: dotFlag, src: { mi, x: c.x, g: G, low } };
        });
        /* 지워진 붙임줄 뒤 음(2026-12-01 수호: 「연음일 때 숫자를 지운 음을 프로그램이 인식을 못하네 … 그 음은 연음이다 라고 알려줘서 gp 로 바꿀 때 실수하지 않도록」).
           3번이 만든 악보는 붙임줄 뒤 숫자를 지우고 흰 빈칸으로 둔다. 전에는 숫자가 없으니 그 박을 통째로 빼먹어 뒤 음들이 앞으로 당겨지고 마디 끝에 쉼표가 붙었다
           (그림: 점4분 4 · [꾸밈음 2] 4 · ⌣(4) 4 4 2 → 점4분 4 · 4 · 4 4 · 2 · 쉼표 로 틀림).
           score-v4 lineGaps 가 찾은 「줄만 끊긴 빈칸」 자리에 기둥이 있으면(리듬이 없는 줄이면 빈칸만으로) 그 줄의 앞 음에 이어지는 음을 넣는다. 프렛은 아래에서 앞 음을 보고 정한다. */
        (s.gaps || []).forEach(gp => {
          const string = lines.length - 1 - gp.line;
          const st = rh.stems.filter(t => Math.abs(t.x - gp.x) < G * .6).sort((a, b) => Math.abs(a.x - gp.x) - Math.abs(b.x - gp.x))[0] || gp.stem;   // 숫자가 지워진 음의 기둥은 빈칸 찾기에서 직접 찾음 (V4.4.49)
          if (rh.stems.length >= 4 && !st) return;                              // 리듬이 있는 줄인데 기둥이 없으면 음 자리가 아니다(줄의 얼룩)
          if (st && !st.half && stemLen && Math.abs(st.b - st.a) < stemLen * .55) return;   // 꾸밈음 기둥
          const x = st ? st.x : gp.x;
          if (slideXs.some(q => Math.abs((typeof q === 'number' ? q : q.x) - x) < G * .5)) return;
          let e = events.find(o => Math.abs(o.x - x) < G * .55);
          if (e && e.notes.some(n => n.string === string)) return;
          if (!e) { const su = st && st.gapStem && !rh.stems.includes(st) ? { units: st.n >= 2 ? 1 : st.n === 1 ? 2 : 4, timed: true, dot: false } : stemUnits(st); e = { x, notes: [], units: su.units, timed: su.timed, dot: su.dot, src: { mi, x, g: G, low } }; events.push(e); su.timed ? report.timedBeats++ : report.guessedBeats++; }
          e.notes.push({ string, fret: -1, pitch: 0, tied: true, ghost: true });
        });
        events.sort((a, b) => a.x - b.x);
        const st0bar = (x0, x1) => (s.bars || []).some(bx => bx > x0 && bx < x1);
        /* 점8분 + 16분(2026-12-01 수호 보고, 「퇴사할게여」 64마디): 16분의 둘째 빔은 짧은 토막이라 빔으로 잡히지 않아 8분으로 읽혔고,
           점을 읽게 된 뒤로는 마디가 넘쳐 전체가 반으로 줄어 16분음표 줄로 바뀌었다. 점8분 바로 뒤의 8분은 16분으로 본다(둘이 합쳐 한 박). */
        /* 슬라이드(2026-12-01 수호: 「슬라이드 기호가 빠져서 아쉽다」): 두 음 사이에서 숫자가 아닌 비스듬한 표시를 찾았으면, 바로 앞 음에 「다음 음으로 미끄러짐」을 단다.
           앞 음과 다음 음이 모두 3칸 안에 있어야 하고, 사이에 마디선이 없어야 한다. */
        { const ne3 = events.filter(e => e.notes && e.notes.length).sort((a, b) => a.x - b.x);
          // 슬라이드 선이 닿아 있던 숫자(score-v4 leadOne 의 slideIn): 그 숫자 바로 왼쪽을 슬라이드 자리로 본다
          cols.forEach(c => { if (c.ds.some(d => d.slideIn)) slideXs.push({ x: c.x - G * .6, lead: true }); });
          slideXs.forEach(q => { const x = typeof q === 'number' ? q : q.x, lead = typeof q !== 'number'; let a = null, b = null; ne3.forEach(e => { if (e.x < x && (!a || e.x > a.x)) a = e; if (e.x > x && (!b || e.x < b.x)) b = e; });
            if (!a || !b || x - a.x > G * 3 || b.x - x > G * 3 || (s.bars || []).some(bx => bx > a.x && bx < b.x)) return;
            if (b.notes.some(n => (n.slide || 0) & 48)) return;   // 뒤 음에 슬라이드 인이 있으면 그 선은 앞 음에서 미끄러지는 선이 아님
            /* 앞 음과 같은 줄·같은 프렛이면 미끄러짐이 아니라 붙임줄(12⌣12)이다 → 뒤 음을 붙임줄 뒤 음으로 */
            const same = b.notes.filter(m2 => a.notes.some(n => n.string === m2.string && n.fret === m2.fret && !n.dead));
            if (same.length) { if (lead) { same.forEach(m2 => { m2.tied = true; }); report.tieFromTouch = (report.tieFromTouch || 0) + 1; } return; }
            let did = false; a.notes.forEach(n => { if (!n.dead && !n.slide) { n.slide = 1; did = true; } }); if (did) report.slide = (report.slide || 0) + 1; }); }
        { const ne2 = events.filter(e => e.notes && e.notes.length).sort((a, b) => a.x - b.x);
          for (let i = 0; i + 1 < ne2.length; i++) { const a = ne2[i], b = ne2[i + 1]; if (a.dot && a.units === 3 && b.units === 2 && !b.dot && b.x - a.x < G * 6 && !st0bar(a.x, b.x)) { b.units = 1; report.dotPair = (report.dotPair || 0) + 1; } } }
        /* 쉼표 정리 (2026-12-01, gpbench 「16분·화음」): ① 숫자 칸과 같은 자리(0.6칸 안)의 쉼표는 숫자를 쉼표로도 읽은 것 → 버림
           ② 한 쉼표를 두 번 찾은 것(1.4칸 안의 같은 종류) → 하나만. 쉼표가 하나 더 생기면 마디가 넘쳐 마디 전체 길이가 반으로 줄었음 */
        { const keep = [];
          rests.slice().sort((p, q) => p.box[0] - q.box[0]).forEach(r => {
            const x = (r.box[0] + r.box[2]) / 2;
            if (cols.some(c => Math.abs(c.x - x) < G * .6)) return;
            const dup = keep.find(k => k.label === r.label && Math.abs((k.box[0] + k.box[2]) / 2 - x) < G * 1.4);
            if (dup) { if ((r.box[3] - r.box[1]) * (r.box[2] - r.box[0]) > (dup.box[3] - dup.box[1]) * (dup.box[2] - dup.box[0])) keep[keep.indexOf(dup)] = r; return; }
            keep.push(r);
          });
          rests.length = 0; keep.forEach(r => rests.push(r)); }
        rests.forEach(r => { const u = REST_UNITS[r.label]; if (!u) return; report.rests++; events.push({ x: (r.box[0] + r.box[2]) / 2, notes: [], units: u, timed: true, reviewRest:!!(r.guess || r.photoQuarter || r.inferred || (Number.isFinite(r.score) && r.score < .83)), src:r.photoQuarter ? {x:(r.box[0]+r.box[2])/2,mi,g:G,photoQuarter:true} : undefined }); });
        events.sort((a, b) => a.x - b.x);
        // 꾸밈음: 바로 뒤(4칸 안, 마디선 넘지 않음)의 음에 붙임
        /* 숫자가 지워진 붙임줄 뒤 음 (2026-12-01 수호: 「여기서 생략된 2 를 찾아내야 함」 — 퇴사할게여 23마디 4번째 박): 3번이 만든 악보는 붙임줄로 이어지는 음의 숫자를 지운다.
           줄 끊김(lineGaps)을 못 찾았어도, 숫자도 쉼표도 없는 보통 길이 기둥이 있으면 바로 앞 음(8칸 안)이 이어지는 음으로 본다 */
        if (rh.stems.length >= 4 && stemLen) rh.stems.forEach(st => {
          if (Math.abs(Math.abs(st.b - st.a) - stemLen) > stemLen * .2) return;   // 보통 길이 기둥만 (빔 토막·점 기둥 아님)
          if (events.some(o => Math.abs(o.x - st.x) < G * .55) || graces.some(gq => Math.abs(gq.x - st.x) < G * .55) || slideXs.some(q => Math.abs((typeof q === 'number' ? q : q.x) - st.x) < G * .4)) return;
          const prev = events.filter(o => o.notes && o.notes.length && o.x < st.x && st.x - o.x < G * 8).sort((a, b) => b.x - a.x)[0]; if (!prev) return;
          if (events.some(o => !o.notes.length && o.x > prev.x && o.x < st.x)) return;   // 사이에 쉼표가 있으면 이어지는 음이 아님
          const ns = prev.notes.filter(n => !n.dead && n.fret >= 0); if (!ns.length) return;
          const su = stemUnits(st);
          events.push({ x: st.x, notes: ns.map(n => ({ string: n.string, fret: n.fret, pitch: n.pitch, tied: true, tieDest: true, fromStem: true })), units: su.units, timed: su.timed, dot: su.dot, src: { mi, x: st.x, g: G, low } });
          ns.forEach(n => { n.tieOrigin = true; }); report.tieStem = (report.tieStem || 0) + 1; su.timed ? report.timedBeats++ : report.guessedBeats++;
        });
        events.sort((a, b) => a.x - b.x);
        graces.forEach(gr => { const e = events.find(o => o.notes && o.notes.length && o.x > gr.x && o.x - gr.x < G * 4 && !(s.bars || []).some(bx => bx > gr.x && bx < o.x)); if (e) { e.grace = (e.grace || []).concat(gr.notes); report.graceKept = (report.graceKept || 0) + 1; } });
        // 지워진 붙임줄 뒤 음의 프렛: 같은 줄(string)의 바로 앞 음과 같다. 앞 음을 모르면 그 음은 넣지 않는다(박은 쉼표로 남아 뒤가 밀리지 않음)
        const prevOn = Object.assign({}, lastOn);   // 이 줄을 읽기 전, 앞 줄까지의 줄별 마지막 음 (줄 첫머리 괄호 음 잇기용)
        events.forEach(e => {
          e.notes = e.notes.filter(n => {
            if (!n.ghost) return true;
            const o = lastOn[n.string]; if (!o || o.dead) return false;
            n.fret = o.fret; n.pitch = o.pitch; n.tieDest = true; o.tieOrigin = true; if (o.staccato) n.staccato = true;
            report.tieGhost = (report.tieGhost || 0) + 1; return true;
          });
          e.notes.forEach(n => { lastOn[n.string] = n; });
        });
        // 붙임줄: 뒤 음은 앞 음에 이어지는 음(기타프로 Tie) — 숫자를 다시 쓰지 않고 계이름도 붙이지 않음
        { const ne = events.filter(e => e.notes.length);
          ne.forEach((e, i) => e.notes.forEach(n => { if (!n.tied) return;
            // 앞 음: 같은 줄에서 가장 가까운 앞 음이 같은 숫자여야 함 (사이에 다른 줄의 음이 끼어 있어도 됨)
            let found = false;
            for (let k = i - 1; k >= 0 && k >= i - 8; k--) { const o = ne[k].notes.find(z => z.string === n.string); if (!o) continue; found = true; if (o.fret === n.fret && !o.dead) { n.tieDest = true; o.tieOrigin = true; } break; }
            /* 줄 첫머리의 괄호 숫자 「(4)」 (자습 2026-12-06 오후): 붙임줄이 앞 줄 끝에서 넘어온 음 — 이 줄에 앞 음이 없으면 앞 줄의 같은 기타 줄 마지막 음과 잇는다 */
            if (!found && n.paren) { const o = prevOn[n.string]; if (o && o.fret === n.fret && !o.dead) { n.tieDest = true; o.tieOrigin = true; report.parenTie = (report.parenTie || 0) + 1; } }
          }));
          // 해머온·풀오프: 호로 이어진 뒤 음은 같은 줄의 바로 앞 음과 프렛이 달라야 함 (기타프로 HopoOrigin / HopoDestination)
          ne.forEach((e, i) => e.notes.forEach(n => { if (!n.hopo) return; delete n.hopo;
            for (let k = i - 1; k >= 0 && k >= i - 8; k--) { const o = ne[k].notes.find(z => z.string === n.string); if (!o) continue; if (o.fret !== n.fret && !o.dead && !n.dead) { n.hopoDest = true; o.hopoOrigin = true; report.hopo = (report.hopo || 0) + 1; } break; }
          }));
          ne.forEach(e => { if (e.notes.every(n => n.tieDest)) e.tieDest = true; }); }
        // 코드 이름: 왼쪽부터 차례로, 그 자리(또는 바로 뒤)의 박에 붙인다. 그 박에 이미 코드가 있으면 다음 박에(한 마디에 코드가 둘 이상인 경우를 버리지 않음)
        chords.slice().sort((p, q) => p.box[0] - q.box[0]).forEach(t => {
          const v = String(t.value || t.guess).replace(/♭/g, 'b').replace(/♯/g, '#');
          const cand = events.filter(e => e.x >= t.box[0] - G * .6);
          // 마지막 박 뒤의 가사 조각을 코드로 오인해 앞 음까지 거슬러 붙이지 않는다.
          // 직접 읽은 값은 보존하고, 긴 글과 같은 줄에 붙은 낮은 확률의 추정만 제외한다.
          if (!cand.length && !t.value && !t.verified && t.score<.7 && (m.texts || []).some(h=>
              h.kind==='header' && h.box[2]-h.box[0]>5*G && Math.abs(h.box[1]-t.box[1])<.25*G &&
              Math.abs(h.box[3]-t.box[3])<.25*G && Math.abs(h.box[2]-t.box[0])<1.5*G)) return;
          const e = cand.find(e => !e.chord) || (cand.length ? null : events[events.length - 1]);
          if (e && !e.chord) { e.chord = v; report.chords = (report.chords || 0) + 1; }
        });
        // 가사: 이 줄 바로 아래(다음 줄 위)에 있는 가사 글자를, 글자 위치에서 가장 가까운 음에 하나씩 붙임
        const edges = s.partEdges ? s.partEdges.slice() : [s.x0].concat((s.bars || []).filter(x => x > s.x0 + G * .3 && x < s.x1 - G * .3).sort((a, b) => a - b), [s.x1]);
        let lyRow = 0;
        if (opt.lyrics !== false) {
          const next = staves.find(t => t.top > s.bot);
          const lys = (m.texts || []).filter(t => t.kind === 'lyric' && !t.section && t.value && !t.deleted &&
            (t.box[1] + t.box[3]) / 2 > s.bot && (t.box[1] + t.box[3]) / 2 < (next ? next.top : s.bot + G * 9) &&
            t.box[2] > s.x0 && t.box[0] < s.x1).sort((a, b) => a.box[0] - b.box[0]);
          const noteEvs = events.filter(e => e.notes.length);
          // 음 사이 보통 간격 (가사가 음마다 한 글자씩 놓인 악보인지, 말하듯 한 덩어리로 붙여 쓴 악보인지 가름)
          const gaps = noteEvs.slice(1).map((e, i) => e.x - noteEvs[i].x).filter(d => d > 0).sort((a, b) => a - b);
          const noteGap = gaps.length ? gaps[gaps.length >> 1] : G * 3;
          const put = (e, text, sx, t) => {
            e.lyric = text; e.src.lyric = { x: sx, y: t.box[3], h: t.box[3] - t.box[1], g: G }; report.lyrics = (report.lyrics || 0) + syllables(text).length;
            if (t.box[3] > lyRow) lyRow = t.box[3];
          };
          // 반주가 쉬는 동안에도 노래는 시작할 수 있다. 이때 줄 끝의 첫 음을
          // 찾지 말고, 원본 글자 위치가 속하는 마디의 쉼표에도 가사를 둔다.
          const restPhrase = t => {
            const text = String(t.value).trim(), left = t.box[0], width = t.box[2] - left;
            if (!text || !events.length || !(width > 0)) return false;
            const byX = x => {
              const k = edges.findIndex((edge, i) => i && x <= edge);
              if (k < 1) return [];
              return events.filter(e => e.x > edges[k-1] && e.x <= edges[k]);
            };
            const first = byX(left + width * .5 / text.length);
            if (!first.length || first.some(e => e.notes.length && !e.notes.every(n => n.dead))) return false;
            if (!first.some(e => !e.notes.length)) return false;
            // 띄어쓰기가 있으면 단어를 보존한다. 붙여 쓴 한글은 마디선에서만 나눈다.
            const joined = /^[가-힣]+$/.test(text);
            const pieces = [...text.matchAll(joined ? /[가-힣]/g : /\S+/g)];
            const groups = new Map();
            for (const p of pieces) {
              const x = left + (p.index + p[0].length / 2) * width / text.length;
              const slots = byX(x);
              if (!slots.length) return false;
              const target = slots.reduce((a,b) => Math.abs(a.x-x) <= Math.abs(b.x-x) ? a : b);
              if (!groups.has(target)) groups.set(target, { x, parts: [] });
              groups.get(target).parts.push(p[0]);
            }
            for (const [e, group] of groups) {
              const val = group.parts.join(joined ? '' : ' ');
              if (!e.src) e.src = { mi, x:e.x, g:G, low };
              if (!e.lyric) put(e, val, group.x, t);
              else {
                e.lyric += ' ' + val;
                report.lyrics = (report.lyrics || 0) + syllables(val).length;
              }
            }
            return true;
          };
          lys.forEach(t => {
            if (restPhrase(t)) return;
            const syl = syllables(t.value); if (!syl.length) return;
            const w = t.box[2] - t.box[0];
            if (syl.length >= 2 && w / syl.length < noteGap * .7) {
              // 붙여 쓴 가사(예: 「퇴사할게요」가 음 두세 개 폭 안에): 글자를 음마다 나누면 대부분 버려지므로,
              // 띄어쓰기 낱말째로 그 자리에서 가장 가까운 빈 음에(없으면 오른쪽 다음 빈 음에) 붙여 글자를 하나도 버리지 않는다
              const words = String(t.value).trim().split(/\s+/).filter(x => syllables(x).length);
              const total = words.reduce((n, x) => n + x.length, 0) + Math.max(0, words.length - 1);
              let pos = 0, lastIdx = -1;
              words.forEach(wd => {
                const sx = t.box[0] + (pos + wd.length / 2) / Math.max(1, total) * w; pos += wd.length + 1;
                const free = noteEvs.map((e, i) => [e, i]).filter(([e, i]) => !e.lyric && i > lastIdx);
                let pick = free.filter(([e]) => Math.abs(e.x - sx) < Math.max(G * 2.5, noteGap)).sort((a, b) => Math.abs(a[0].x - sx) - Math.abs(b[0].x - sx))[0];
                if (!pick) pick = free.filter(([e]) => e.x >= sx)[0];
                if (!pick) {   // 줄 끝이라 빈 음이 없으면 앞 낱말 뒤에 이어 붙임
                  const prev = lastIdx >= 0 ? noteEvs[lastIdx] : noteEvs[noteEvs.length - 1];
                  if (prev) { prev.lyric = (prev.lyric ? prev.lyric + ' ' : '') + wd; report.lyrics = (report.lyrics || 0) + syllables(wd).length; }
                  return;
                }
                put(pick[0], wd, sx, t); lastIdx = pick[1];
              });
              return;
            }
            syl.forEach((ch, i) => {
              const sx = t.box[0] + (i + .5) * w / syl.length;
              const e = noteEvs.filter(e => !e.lyric && Math.abs(e.x - sx) < Math.max(G * 1.6, w / syl.length)).sort((a, b) => Math.abs(a.x - sx) - Math.abs(b.x - sx))[0];
              if (!e) return;
              put(e, ch, sx, t);
            });
          });
        }
        // 이 줄의 가사 줄 높이(가사가 있으면 계이름을 모두 그 아래 한 줄로 맞춤)
        if (lyRow) events.forEach(e => { if (e.src) e.src.row = lyRow; });
        // 마디 나누기: 마디선 사이. 첫 마디선 앞(머리글 칸)에 아무것도 없으면 건너뜀
        /* 여러 단 악보(partTabs): 한 줄의 모든 단이 같이 쓰는 마디선(partEdges = [시작, 마디 끝…])을 받는다 — 빈 마디도 버리지 않고 온쉼표 마디로 둔다(파트끼리 마디가 밀리면 안 됨) */
        let inSys = 0;
        for (let i = 1; i < edges.length; i++) {
          const evs = events.filter(e => e.x > edges[i - 1] && e.x <= edges[i]);
          if (!evs.length && s.partEdges) { if(s.printedFirst!=null)(report.unreadBars ||= []).push(s.printedFirst+i-1); bars.push({ evs: [{ x: (edges[i - 1] + edges[i]) / 2, notes: [], units: 16, timed: true, wholeRest: true, inferredRest: true }], edge: edges[i], x0: edges[i - 1], sTop: s.top, sG: G, sid: report.staves, mi }); inSys++; report.restBars = (report.restBars || 0) + 1; continue; }
          if (!evs.length) {
            /* 타브는 비었지만 오선보에 온쉼표가 그려진 마디(전주의 쉬는 마디)는 버리지 않는다 — 버리면 마디 번호가 밀린다 */
            const nbA = m.noteBeat, sy = nbA && nbA.systems && nbA.systems.filter(q => q.bot < s.top).sort((p, q) => q.bot - p.bot)[0];
            const tl = sy ? Math.max(sy.g * 1.6, G * 0.9) : 0, nbB = sy && s.top - sy.bot < sy.g * 16 && sy.bars.find(q => Math.abs(q.x1 - edges[i]) <= tl && (Math.abs(q.x0 - edges[i - 1]) <= tl || q === sy.bars[0]));
            if (!nbB || !nbB.full) continue;
            bars.push({ evs: [{ x: (edges[i - 1] + edges[i]) / 2, notes: [], units: 16, timed: true, wholeRest: true }], edge: edges[i], x0: edges[i - 1], sTop: s.top, sG: G, sid: report.staves, mi }); inSys++; report.restBars = (report.restBars || 0) + 1;
            continue;
          }
          /* 끝 마디선(굵은 선)을 숫자 1 → 쉼표로 읽어 생긴 헛마디 (gpbench: 마디 수가 맞는 악보 11/22 의 주원인): 줄 끝의 좁은 칸(2.5칸 미만)에 쉼표만 있으면 마디가 아님 */
          if (!s.partEdges && i === edges.length - 1 && edges[i] - edges[i - 1] < G * 2.5 && evs.every(e => !e.notes.length)) continue;
          bars.push({ evs, edge: edges[i], x0: edges[i - 1], sTop: s.top, sG: G, sid: report.staves, mi }); inSys++;
        }
        // 공통 코드 띠는 마디를 나눈 다음 적용한다. 비어 있는 마디의 코드를
        // 다음 마디로 옮기지 않고, 연주가 쉬는 마디의 코드 변경도 모두 보존한다.
        if(inSys)for(const q of (m.texts||[]).filter(q=>q.sharedTab && !q.deleted && (q.value||q.guess) &&
            q.box[3]<s.top && q.box[3]>s.top-5.6*G).sort((a,b)=>a.box[0]-b.box[0])){
          const x=(q.box[0]+q.box[2])/2;
          const bar=bars.slice(-inSys).find(b=>x>=b.x0 && x<b.edge);
          if(!bar || !bar.evs.length)continue;
          const v=chordText(q.value||q.guess);
          if(!CHORD_OK.test(v))continue;
          const list=bar.evs;
          const e=list.reduce((a,b)=>Math.abs(b.x-x)<Math.abs(a.x-x)?b:a);
          if(e.chord && !e.sharedTab)continue;
          e.chord=e.chord ? e.chord+' '+v : v;
          e.sharedTab=true;
          report.chords=(report.chords||0)+1;
        }
        if (inSys && s.printedFirst!=null && inSys===edges.length-1 && lines.length===6)
          for(let j=0;j<inSys;j++)bars[bars.length-inSys+j].printed=s.printedFirst+j;
        if (inSys) systems.push(inSys);   // 원본 악보 한 줄의 마디 수 (2026-12-01 수호: 「원본 악보와 비교하려고 한 줄에 몇 마디인지 원본대로」)
      });
    });
    timeSig = timeSig || [4, 4];
    timeSig=verifiedMeter(bars,timeSig,opt.timeSig,models[0]?.captureFour,report);
    const barUnits = 16 * timeSig[0] / timeSig[1];
    bars.forEach(b => { if (b.evs.length === 1 && b.evs[0].wholeRest) b.evs[0].units = ALLOWED.includes(barUnits) ? barUnits : 16; });
    // 같은 위치에서 마디가 끝나는 오선과 여섯 줄 타브만 한 악기의 두 단으로 본다.
    const aligned=bars.filter(b=>{
      const m=models[b.mi],tab=m?.staves?.find(s=>s.top===b.sTop);
      if(tab?.lines?.length!==6)return false;
      return m.noteBeat?.systems?.some(q=>q.bot<b.sTop && b.sTop-q.bot<16*q.g &&
        q.bars?.some(v=>Math.abs(v.x1-b.edge)<=Math.max(1.6*q.g,b.sG*.9)));
    }).length;
    if(aligned>=Math.max(2,bars.length*.45))report.scoreTab=true;
    notationPitch(bars, models, report);
    notationBeats(bars, models, barUnits, report);
    halfByGap(bars, barUnits, report);
    /* at: 이 마디가 어느 그림(page)의 어디(edge = 오른쪽 마디선)에 있었고, 맞추기 전 읽은 길이(raw, 16분음표 단위)가 얼마였나 — 7번 「이어 붙인 곳 박자 검사」가 씀 */
    const tabBars = bars.map(b => {
      const raw = b.evs.reduce((a, e) => a + (e.units || 0), 0), timed = b.evs.filter(e => e.timed).length;
      const before = b.evs.map(e => ({units:e.units, guess:!e.timed, rest:!!(e.reviewRest||e.inferredRest), tie:e.notes.some(n=>n.ghost||n.fromStem||(n.tied&&!n.tieDest))}));
      const beats = settle(b.evs, barUnits);
      const reasons=[], flexible=[];
      if (raw !== barUnits) reasons.push('meter-mismatch');
      before.forEach((v,i)=>{
        if(v.guess&&!reasons.includes('untimed'))reasons.push('untimed');
        if(v.rest&&!reasons.includes('inferred-rest'))reasons.push('inferred-rest');
        if(v.tie&&!reasons.includes('inferred-tie'))reasons.push('inferred-tie');
        if(beats[i]&&v.units!==beats[i].units&&!reasons.includes('settled-duration'))reasons.push('settled-duration');
        if(v.guess||v.rest||(beats[i]&&v.units!==beats[i].units))flexible.push(i);
      });
      const at={page:b.mi,edge:b.edge,left:b.x0,top:b.sTop,gap:b.sG,raw,timed,n:b.evs.length};
      if(b.printed!=null)at.printed=b.printed;
      if(reasons.length)at.review={reasons,flexible,before:before.map(x=>x.units),after:beats.map(x=>x.units)};
      /* REVIEW_SHARED_BASS_STEM_BAR_BEGIN
         기존 검수 마디에만 기둥 충돌 이유와 박 번호를 보탠다.
         기존 flexible(자동 길이 보정 허용 범위), 우선순위·호출 수는 늘리지 않는다.
         12-29: 한쪽 기둥 미연결 후보도 같은 순회에서 확인하고 별도 근거를 표시한다. */
      if(at.review && b.sG===14){
        const staff=models[b.mi]?.staves?.find(s=>s.top===b.sTop), stems=staff?.rhythm?.stems||[], sharedStemPairs=[], adjacentUntimedStemPairs=[];
        if(staff?.lines?.length===4)for(let i=0;i+1<b.evs.length;i++){
          const a=b.evs[i],z=b.evs[i+1],dx=z.x-a.x;
          if(a.notes.length!==1||z.notes.length!==1||a.notes[0].string!==z.notes[0].string||dx<b.sG*.55||dx>b.sG*.95)continue;
          const shared=a.timed&&z.timed&&a.reviewStem&&z.reviewStem===a.reviewStem;
          const untimed=a.reviewUntimedFragment?a:z.reviewUntimedFragment?z:null;
          const st=shared?a.reviewStem:untimed===a?z.reviewStem:untimed===z?a.reviewStem:null;
          if(!st||st.x<=a.x||st.x>=z.x||(!shared&&(!untimed||a.timed===z.timed||Math.abs(st.x-untimed.x)>b.sG*.7))||
            stems.filter(t=>t.x>=a.x-b.sG*.12&&t.x<=z.x+b.sG*.12).length!==1)continue;
          (shared?sharedStemPairs:adjacentUntimedStemPairs).push([i,i+1]);
        }
        if(sharedStemPairs.length){reasons.push('shared-rhythm-stem');at.review.sharedStemPairs=sharedStemPairs;}
        if(adjacentUntimedStemPairs.length){reasons.push('adjacent-untimed-stem');at.review.adjacentUntimedStemPairs=adjacentUntimedStemPairs;}
      }
      /* REVIEW_SHARED_BASS_STEM_BAR_END */
      return {beats,at};
    });
    if (!tabBars.length) tabBars.push({ beats: settle([], barUnits) });
    tabBars.forEach(b => b.beats.forEach(bt => { report.notes += bt.notes.length; }));
    // 조성 찾기 -> opt.solfa 를 켰을 때만, 가사가 없어도 음이 있는 모든 박에 멜로디(가장 높은 음)의 계이름
    const key = estimateKey(tabBars);
    if (key) {
      report.key = key.korean;
      if (opt.solfa) tabBars.forEach(b => b.beats.forEach(bt => { if (bt.notes.length && !bt.notes.every(n => n.tieDest)) { bt.solfa = solfa(Math.max(...bt.notes.filter(n => !n.tieDest).map(n => n.pitch)), key); report.solfa = (report.solfa || 0) + 1; } }));
    }
    report.measures = tabBars.length;
    report.systems = systems.slice();
    const tuning = (STD[nLines] || STD[6]).slice();
    return {
      title: opt.title || '인식한 악보', artist: opt.artist || '', bpm: bpm || 90, timeSig, tuning, capo: 0,
      instrument: nLines === 4 ? 'bass4' : 'acoustic', bars: tabBars, key, report, systems: systems.slice(),   // 원본 줄마다 마디 수 → 기타프로 파일의 SystemsLayout
      // 2번 프로그램 화면에서 재생할 때 쓰는 시간표 (16분음표 하나의 초)
      map: { mode: 'fixed', shift: 0, offset: 0, spu: 60 / (bpm || 90) / 4 }, noteCount: report.notes, dropped: 0, simplified: 0, piano: false
    };
  }

  /** 빨간 계이름을 그릴 자리: 모델(줄)별 [{x, y, size, text}] (모델 좌표)
   *  가사가 있는 줄은 가사 줄 아래 한 줄에, 가사가 없는 줄은 기둥·빔 아래에 모든 음표의 계이름을 씀 */
  function solfaMarks(tab, nModels) {
    const out = Array.from({ length: nModels }, () => []);
    tab.bars.forEach(b => b.beats.forEach(bt => {
      const s = bt.src; if (!bt.solfa || !s || out[s.mi] == null) return;
      const l = s.lyric, g = (l && l.g) || s.g || 10;
      const y = s.row ? s.row + g * .75 : (s.low || 0) + g * 1.1;
      /* 가로 자리는 가사 글자가 아니라 음표(숫자) 바로 아래 (2026-11-30 수호 요청) */
      out[s.mi].push({ x: s.x, y, size: g * .9, text: bt.solfa });
    }));
    return out;
  }

  // ---------- 가사 글자 읽기 (3번과 같은 ocr/ 폴더의 Tesseract 한국어) ----------
  // 같은 사진 안에서 코드·가사·마디 번호가 같은 OCR 파일을 요청한다.
  // 첫 요청이 실패했을 때 줄마다 긴 네트워크 대기를 반복하지 않는다.
  // 연결이 돌아오거나 15초가 지나면 새로 시도한다.
  let ocrEngine = null, ocrRetryAt = 0, ocrFailure = null;
  function loadOcrEngine(url) {
    if (root.Tesseract) return Promise.resolve(root.Tesseract);
    if (ocrEngine) return ocrEngine;
    if (Date.now() < ocrRetryAt && ocrFailure) return Promise.reject(ocrFailure);
    ocrEngine = load(url).then(() => {
      if (!root.Tesseract) throw new Error('글자 인식 엔진이 열리지 않았어요.');
      ocrFailure = null;
      return root.Tesseract;
    }).catch(e => {
      ocrFailure = e;
      ocrRetryAt = Date.now() + 15000;
      throw e;
    }).finally(() => { ocrEngine = null; });
    return ocrEngine;
  }
  if (root.addEventListener) root.addEventListener('online', () => { ocrRetryAt = 0; });
  // 성공과 실패 양쪽에서 타이머를 해제한다. 같은 작업자가 이미 시간 초과된 경우
  // 나머지 줄을 또 25초씩 기다리지 않는다. 나중에 준비되면 다음 줄에서 다시 쓸 수 있다.
  const workerWaits = new WeakMap();
  function waitForOcr(worker) {
    if (workerWaits.has(worker)) return workerWaits.get(worker);
    let timer;
    const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(null), 25000); });
    const result = Promise.race([worker,timeout]).finally(() => clearTimeout(timer));
    workerWaits.set(worker,result);
    const clear = () => workerWaits.delete(worker);
    worker.then(clear,clear);
    return result;
  }
  let ocrP = null;
  function ocrWorker() {
    if (ocrP) return ocrP;
    const b = base() + 'ocr/';
    ocrP = loadOcrEngine(b + 'tesseract.min.js')
      .then(() => root.Tesseract.createWorker('kor', 1, { workerPath: b + 'worker-wrap.js', corePath: b, langPath: b, gzip: false, workerBlobURL: false }))
      .catch(e => { ocrP = null; throw e; });
    return ocrP;
  }
  function crop(src, b) {
    const w = Math.max(1, Math.round(b[2] - b[0] + 1)), h = Math.max(1, Math.round(b[3] - b[1] + 1)), k = Math.max(1, Math.min(12, Math.ceil(72 / h), Math.floor(3000 / w))), p = 16;
    const c = document.createElement('canvas'); c.width = w * k + 2 * p; c.height = h * k + 2 * p;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(src, b[0], b[1], w, h, p, p, w * k, h * k);
    return c;
  }
  /* 가사 글자의 ㅇ↔ㅁ 바로잡기 (자습 2026-12-05). 한글 글자 읽기가 굵은 글꼴의 ㅇ 을 ㅁ 으로 자주 읽음(어→며, 억→먹, 상→삼, 강→감 —
     수호가 고친 가사 8번, 원본 줄 6개에서 5번). 글자 칸마다 닫힌 빈칸(구멍)을 찾아 구멍 상자의 네 모서리가 구멍에 들어가는지 센다:
     네모(ㅁ)는 2~4개, 동그라미(ㅇ)는 0개. 1개는 애매해서 그대로 둔다. 읽은 글자 수와 그림의 글자 칸 수가 같을 때만 바꾼다. */
  function lyricMO(src, b, text) {
    const s = String(text || ''), chars = Array.from(s.replace(/\s+/g, ''));
    if (!chars.length || chars.some(ch => !/[가-힣]/.test(ch)) || !chars.some(ch => { const c = ch.charCodeAt(0) - 0xAC00, i = Math.floor(c / 588), j = c % 28; return i === 6 || i === 11 || j === 16 || j === 21; })) return s;
    const x0 = Math.max(0, Math.floor(b[0])), y0 = Math.max(0, Math.floor(b[1])), W = Math.min(src.width - x0, Math.ceil(b[2] - b[0] + 1)), H = Math.min(src.height - y0, Math.ceil(b[3] - b[1] + 1));
    if (W < 4 || H < 8) return s;
    let d; try { d = src.getContext('2d').getImageData(x0, y0, W, H).data; } catch (e) { return s; }
    const ink = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) ink[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3 < 140 ? 1 : 0;
    let top = H, bot = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (ink[y * W + x]) { if (y < top) top = y; if (y > bot) bot = y; }
    if (bot - top < 6) return s; const gh = bot - top + 1;
    // 잉크 열로 토막을 나누고, 한 글자 폭(≈ 글자 높이)을 넘지 않는 이웃 토막(예: 「이」의 ㅇ 과 ㅣ)은 합친다
    const col = []; for (let x = 0; x < W; x++) { let n = 0; for (let y = top; y <= bot; y++) n += ink[y * W + x]; col.push(n); }
    const segs = []; let st = -1; for (let x = 0; x <= W; x++) { const on = x < W && col[x] > 0; if (on && st < 0) st = x; if (!on && st >= 0) { segs.push([st, x - 1]); st = -1; } }
    for (let k = 0; k + 1 < segs.length;) { const a = segs[k], c = segs[k + 1]; if (c[1] - a[0] + 1 <= gh * 1.12 && c[0] - a[1] - 1 < gh * 0.3) segs.splice(k, 2, [a[0], c[1]]); else k++; }
    if (segs.length !== chars.length) return s;
    const out = chars.slice();
    segs.forEach((sg, ci) => {
      const code = chars[ci].charCodeAt(0) - 0xAC00; let cho = Math.floor(code / 588); const jung = Math.floor(code % 588 / 28); let jong = code % 28;
      if (cho !== 6 && cho !== 11 && jong !== 16 && jong !== 21) return;
      const sx = sg[0], sw = sg[1] - sg[0] + 1, pw = sw + 2, ph = gh + 2, lab = new Int32Array(pw * ph).fill(-1);
      const isInk = (px, py) => px > 0 && py > 0 && px <= sw && py <= gh && ink[(top + py - 1) * W + sx + px - 1] === 1;
      const holes = []; let id = 0;
      for (let py = 0; py < ph; py++) for (let px = 0; px < pw; px++) {
        if (lab[py * pw + px] >= 0 || isInk(px, py)) continue;
        const q = [py * pw + px]; lab[q[0]] = id; let n = 0, edge = false, mnx = 1e9, mxx = -1, mny = 1e9, mxy = -1;
        while (q.length) {
          const v = q.pop(), vx = v % pw, vy = (v / pw) | 0; n++;
          if (vx === 0 || vy === 0 || vx === pw - 1 || vy === ph - 1) edge = true;
          if (vx < mnx) mnx = vx; if (vx > mxx) mxx = vx; if (vy < mny) mny = vy; if (vy > mxy) mxy = vy;
          for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = vx + ax, ny = vy + ay; if (nx < 0 || ny < 0 || nx >= pw || ny >= ph) continue; const u = ny * pw + nx; if (lab[u] < 0 && !isInk(nx, ny)) { lab[u] = id; q.push(u); } }
        }
        if (!edge && mxx - mnx >= 2 && mxy - mny >= 2 && n >= gh * gh * 0.012) {
          let cn = 0; for (const [qx, qy] of [[mnx, mny], [mxx, mny], [mnx, mxy], [mxx, mxy]]) if (lab[qy * pw + qx] === id) cn++;
          holes.push({ cn, big: mxx - mnx >= 3 && mxy - mny >= 3, cy: (mny + mxy) / 2 / ph, cx: (mnx + mxx) / 2 / pw });
        }
        id++;
      }
      if (!holes.length) return;
      const shape = h => h.cn >= 2 && h.big ? 'M' : h.cn === 0 ? 'O' : '';   // 너무 작은 구멍(3칸 이하)은 네모로 보이기 쉬워 ㅁ 으로는 안 바꿈
      if (jong === 16 || jong === 21) { const h = holes.slice().sort((a, c) => c.cy - a.cy)[0]; if (h.cy > 0.6) { const k = shape(h); if (k) jong = k === 'M' ? 16 : 21; } }
      if (cho === 6 || cho === 11) { const h = holes.filter(o => o.cy < 0.6).sort((a, c) => a.cy - c.cy || a.cx - c.cx)[0]; if (h) { const k = shape(h); if (k) cho = k === 'M' ? 6 : 11; } }
      out[ci] = String.fromCharCode(0xAC00 + cho * 588 + jung * 28 + jong);
    });
    let k = 0; return Array.from(s).map(ch => /\s/.test(ch) ? ch : out[k++]).join('');
  }
  /** 악보 그림의 가사 칸(model.texts kind 'lyric')을 한국어로 읽어 value 에 넣는다. 실패해도 조용히 넘어감 */
  const lyricJunk = s => /www|https?:|\.(com|net|org|kr|co)\b|\bcom\b|@|©|copyright|all rights|musicsheet|coverskills/i.test(String(s || ''));
  function readLyrics(canvas, m, onStatus) {
    const lys = (m.texts || []).filter(t => t.kind === 'lyric' && !t.section && !t.value);
    if (!lys.length) return Promise.resolve(0);
    return waitForOcr(ocrWorker()).then(w => {
      if (!w) return 0;
      let n = 0, p = w.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '' });
      lys.forEach((t, i) => {
        p = p.then(() => { if (onStatus) onStatus(i + 1, lys.length); return w.recognize(crop(canvas, t.box)); }).then(r => {
          const v = String(r.data.text || '').replace(/[^가-힣A-Za-z' ]+/g, ' ').replace(/\s+/g, ' ').trim();
          /* 사이트 주소·저작권 같은 글(악보 사이 「www.mymusicsheet.com/coverskills」 워터마크)은 가사가 아님 — 빼고 다시 묻지도 않음 (12-14 02:00 수호: 「이런 것은 좀 빼 줘」) */
          if (lyricJunk(String(r.data.text || '')) || lyricJunk(v)) { t.deleted = true; t.junk = true; return; }
          if (v && (+r.data.confidence || 0) >= 30) {
            let fixed = v;
            try { t.raw = v; fixed = lyricMO(canvas, t.box, v); if (fixed !== v) m.lyricMO = (m.lyricMO || 0) + 1; } catch (e) { fixed = v; }
            if (m.melody) t.narration = root.TabGP?.narrationText?.(r.data.text) || '';
            t.value = fixed; n++;
          }
        }).catch(() => {});
      });
      return p.then(() => n);
    }).catch(() => 0);
  }

  // ---------- 코드 이름 읽기 (영어 글자 인식 + 흔한 오독 보정). 3번의 v4Chord 와 같은 규칙 ----------
  let engP = null;
  function songLyrics() { return 0; } // 편집 가사는 새 판독에 사용하지 않는다.
  function engWorker() {
    if (engP) return engP;
    const b = base() + 'ocr/';
    engP = loadOcrEngine(b + 'tesseract.min.js')
      .then(() => root.Tesseract.createWorker('eng', 1, { workerPath: b + 'worker-wrap.js', corePath: b, langPath: b, gzip: false, workerBlobURL: false }))
      .catch(e => { engP = null; throw e; });
    return engP;
  }
  const CHORD_OK = /^[A-G](?:b|#)?(?:m|maj|min|dim|aug|sus|add|M|o|[+])?(?:\d{1,2})?(?:(?:sus|add|maj|b|#)\d{1,2})?(?:\/[A-G](?:b|#)?)?$/;
  function chordFix(raw) {
    let v = String(raw || '').replace(/\s/g, '').replace(/♭/g, 'b').replace(/♯/g, '#').replace(/^([A-G])(?:in|rn)$/, '$1m').replace(/^([A-G])>$/, '$1b');
    // 샵(♯)이 H·4·t 로 읽히는 흔한 오독
    v = v.replace(/^([A-G])[H4t](?=m|7|\/|$)/, '$1#').replace(/\/([A-G])[H4t]$/, '/$1#');
    return CHORD_OK.test(v) ? v : null;
  }
  /* 코드 이름 속의 샵(♯) 찾기 (2026-12-01 수호: 「한 마디에 코드가 두 개 … 둘째 코드 C#7/G# 가 기록이 안 된 게 많아」).
     영어 글자 인식기는 음악용 샵 기호를 못 읽는다(실제 악보에서 F♯m → 「F2m」「Fim」, C♯m → 「Cm」「CEm」, C♯7/G♯ → 「C27/GE」 — 그래서 버려지거나 샵이 빠짐).
     그래서 코드 칸을 글자 덩어리로 나눠 샵 모양(세로 막대 둘 + 가로 막대 둘 = 위·아래 끝이 두 갈래, 가운데 구멍 하나)을 직접 찾고,
     샵을 뺀 나머지 글자만 따로 읽어 그 자리에 '#' 을 끼운다.  돌려주는 것: { W, H, ink, lab, sharps:[덩어리], others:[덩어리] } 또는 null */
  function chordParts(canvas, box) {
    const x0 = Math.max(0, Math.floor(box[0] - 2)), y0 = Math.max(0, Math.floor(box[1] - 2)), W = Math.min(canvas.width - x0, Math.ceil(box[2] - box[0] + 5)), H = Math.min(canvas.height - y0, Math.ceil(box[3] - box[1] + 5));
    if (W < 6 || H < 8 || W > 900) return null;
    const d = canvas.getContext('2d').getImageData(x0, y0, W, H).data, ink = new Uint8Array(W * H), lab = new Int32Array(W * H), comps = [];
    for (let i = 0; i < W * H; i++) ink[i] = (d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114) < 150 ? 1 : 0;
    for (let i = 0; i < W * H; i++) {
      if (!ink[i] || lab[i]) continue;
      const id = comps.length + 1, st = [i], c = { id, x0: W, y0: H, x1: -1, y1: -1, n: 0 }; lab[i] = id;
      while (st.length) { const q = st.pop(), px = q % W, py = (q / W) | 0; c.n++; if (px < c.x0) c.x0 = px; if (px > c.x1) c.x1 = px; if (py < c.y0) c.y0 = py; if (py > c.y1) c.y1 = py;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = px + dx, ny = py + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const r = ny * W + nx; if (ink[r] && !lab[r]) { lab[r] = id; st.push(r); } } }
      comps.push(c);
    }
    if (!comps.length) return null;
    /* 위아래로 포개진 조각은 한 글자로 합친다: 이 크기에서는 샵의 가는 세로 막대가 끊겨 가로 막대 둘이 따로 떨어진 덩어리가 되곤 한다(F♯m7·C♯·D♯ 를 못 읽던 원인) */
    { const cap0 = Math.max.apply(null, comps.map(c => c.y1 - c.y0 + 1)); let again = true, guard = 0;
      while (again && guard++ < 40) { again = false;
        for (let i = 0; i < comps.length && !again; i++) for (let j = 0; j < comps.length && !again; j++) {
          const A = comps[i], B = comps[j]; if (i === j || B.n > A.n) continue;
          const ov = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0) + 1, gap = Math.max(A.y0, B.y0) - Math.min(A.y1, B.y1);
          if (ov < Math.min(A.x1 - A.x0 + 1, B.x1 - B.x0 + 1) * .6 || gap > cap0 * .25 || Math.max(A.x1, B.x1) - Math.min(A.x0, B.x0) + 1 > cap0 * .62) continue;
          for (let y = B.y0; y <= B.y1; y++) for (let x = B.x0; x <= B.x1; x++) if (lab[y * W + x] === B.id) lab[y * W + x] = A.id;
          A.x0 = Math.min(A.x0, B.x0); A.x1 = Math.max(A.x1, B.x1); A.y0 = Math.min(A.y0, B.y0); A.y1 = Math.max(A.y1, B.y1); A.n += B.n; comps.splice(j, 1); again = true;
        } } }
    const cap = Math.max.apply(null, comps.map(c => c.y1 - c.y0 + 1));
    /* 샵 모양(실제 악보 「퇴사할게여」 글꼴에서 확인): 굵고 조금 비스듬한 가로 막대 두 개 + 그 사이와 위·아래로 삐져나온 가는 세로 막대.
       이 크기(글자 높이 30화소쯤)에서는 세로 막대가 1화소라 한쪽이 끊겨 보이기도 하고 가운데 구멍도 새기 때문에, 믿을 수 있는 것은
       「폭을 거의 다 가로지르는 행의 묶음이 딱 두 곳, 그 사이와 바깥 행은 가는 선뿐」이다. 0·O·D 는 구멍이 크고, H·t·f 는 막대가 하나, B·8·E 는 셋, F·Z·2 는 폭이 넓거나 바깥으로 삐져나온 가는 선이 없다. */
    const isSharp = c => {
      const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
      if (w < 6 || h < 12 || h < cap * .5 || h > cap * 1.15 || w / h < .3 || w / h > .62) { c.why = 'size'; return false; }
      const rowInfo = y => { let n = 0, on = false, lo = W, hi = -1, cnt = 0; for (let x = c.x0; x <= c.x1; x++) { const v = lab[y * W + x] === c.id; if (v) { cnt++; if (x < lo) lo = x; if (x > hi) hi = x; if (!on) n++; } on = v; } return { n, span: hi - lo + 1, cnt }; };
      const rows = []; for (let y = c.y0; y <= c.y1; y++) rows.push(rowInfo(y));
      const wide = r => r.span >= w * .75 && r.cnt >= w * .55, thin = r => r.n >= 1 && r.n <= 2 && r.cnt <= Math.max(2, w * .34);
      const groups = []; let cur = null;
      rows.forEach((r, i) => { if (wide(r)) { if (!cur) { cur = { a: i, b: i }; groups.push(cur); } else cur.b = i; } else cur = null; });
      if (groups.length !== 2) { c.why = 'groups' + groups.length; return false; }
      let mid = 0, midN = 0, out = 0;
      rows.forEach((r, i) => { if (i > groups[0].b && i < groups[1].a) { midN++; if (thin(r)) mid++; } else if ((i < groups[0].a || i > groups[1].b) && thin(r)) out++; });
      if (midN < 2 || mid < Math.max(2, midN * .4) || out < 2) { c.why = 'mid' + mid + '/' + midN + ' out' + out; return false; }
      // 가운데 구멍이 온전히 있으면 작아야 한다(0·O 와 가름). 둘 이상이면 샵이 아니다
      const bw = w + 2, bh = h + 2, seen = new Uint8Array(bw * bh);
      const solid = (x, y) => x >= 1 && y >= 1 && x <= w && y <= h && lab[(c.y0 + y - 1) * W + c.x0 + x - 1] === c.id;
      const fill = start => { let area = 0; const st2 = [start]; seen[start] = 1; while (st2.length) { const q = st2.pop(), px = q % bw, py = (q / bw) | 0; area++; for (const dd of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = px + dd[0], ny = py + dd[1]; if (nx < 0 || ny < 0 || nx >= bw || ny >= bh) continue; const r = ny * bw + nx; if (seen[r] || solid(nx, ny)) continue; seen[r] = 1; st2.push(r); } } return area; };
      fill(0);
      let holes = 0, holeArea = 0;
      for (let i = 0; i < bw * bh; i++) { if (seen[i] || solid(i % bw, (i / bw) | 0)) continue; holes++; holeArea += fill(i); }
      return holes === 0 || (holes === 1 && holeArea <= w * h * .22);
    };
    // 사선(/): 키가 크고 가늘며, 위는 오른쪽·아래는 왼쪽으로 기운 한 줄
    const isSlash = c => {
      const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
      if (h < cap * .7 || w < 4 || w / h < .18 || w / h > .7 || c.n > h * Math.max(3, w * .45)) return false;
      let top = null, bot = null, bad = 0;
      for (let y = c.y0; y <= c.y1; y++) { let lo = W, hi = -1, cnt = 0, n = 0, on = false; for (let x = c.x0; x <= c.x1; x++) { const v = lab[y * W + x] === c.id; if (v) { cnt++; if (x < lo) lo = x; if (x > hi) hi = x; if (!on) n++; } on = v; }
        if (!cnt) continue; if (n !== 1 || cnt > Math.max(3, w * .5)) bad++; const cx = (lo + hi) / 2; if (top == null) top = cx; bot = cx; }
      return bad <= h * .15 && top != null && top - bot >= w * .5;
    };
    comps.sort((a, b) => a.x0 - b.x0);
    comps.forEach(c => { c.kind = (c.n < 6 || c.y1 - c.y0 + 1 < H * .2) ? 'bit' : isSharp(c) ? 'sharp' : isSlash(c) ? 'slash' : 'glyph'; });
    // 한 칸에 코드가 둘 이상 붙어 잡힌 경우(예: 「G♯m F♯m」, 「D D♯ E」): 글자 사이가 크게 벌어진 곳에서 나눈다
    const groups = [[]]; let right = -1;
    comps.forEach(c => { if (c.kind === 'bit') return; if (right >= 0 && c.x0 - right > cap * .62) groups.push([]); groups[groups.length - 1].push(c); right = Math.max(right, c.x1); });
    comps.forEach(c => { if (c.kind !== 'bit') return; const g = groups.find(g2 => g2.length && c.x1 >= g2[0].x0 - 2 && c.x0 <= Math.max.apply(null, g2.map(q => q.x1)) + 2); if (g) g.push(c); });
    groups.forEach(g => g.sort((a, b) => a.x0 - b.x0));
    return { x0, y0, W, H, lab, cap, groups: groups.filter(g => g.length), sharps: comps.filter(c => c.kind === 'sharp') };
  }
  // 고른 덩어리만 검게 그린 그림(글자 인식용으로 키우고 여백을 둠)
  function partsCanvas(P, list) {
    const xa = Math.min.apply(null, list.map(c => c.x0)), xb = Math.max.apply(null, list.map(c => c.x1)), w = xb - xa + 1, ids = {}; list.forEach(c => { ids[c.id] = 1; });
    const small = document.createElement('canvas'); small.width = w; small.height = P.H;
    const sx = small.getContext('2d'), im = sx.createImageData(w, P.H);
    for (let y = 0; y < P.H; y++) for (let x = 0; x < w; x++) { const on = ids[P.lab[y * P.W + xa + x]], o = (y * w + x) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = on ? 0 : 255; im.data[o + 3] = 255; }
    sx.putImageData(im, 0, 0);
    const k = Math.max(1, Math.min(12, Math.ceil(72 / P.H))), pd = 16, c = document.createElement('canvas'); c.width = w * k + 2 * pd; c.height = P.H * k + 2 * pd;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(small, 0, 0, w, P.H, pd, pd, w * k, P.H * k);
    return c;
  }
  const CH_WHITE = 'ABCDEFGabcdefgmajinsuSUSdimDIMOaugADD#b0123456789+()/♭♯';
  // 변화 전 모양 판독과 OCR 원문/신뢰도를 분리: 원본을 읽지 못한 코드부터 GPT가 확인한다.
  const chordText=v=>String(v||'').replace(/\s/g,'').replace(/♭/g,'b').replace(/♯/g,'#');
  function chordReadInfo(t,raw,v,confidence,method,extra={}) {
    const previous=t.chordReview||{};
    t.chordReview={shape:previous.shape??chordText(t.guess||t.value),raw:String(raw||'').slice(0,100),ocr:v||null,confidence:Number.isFinite(confidence)?Math.max(0,Math.min(1,confidence/100)):null,method,
      transformed:!!v&&chordText(raw)!==v,...extra};
  }
  // 7번이 오선에서 옮긴 파란 코드명. 타브 위 주법(P.M., H P)과 구분하고
  // 글씨 형태가 분명하지 않은 경우 일반 코드 OCR에 맡긴다.
  let sharedShapes;
  function sharedChordShapes(){
    if(sharedShapes)return sharedShapes;
    const c=document.createElement('canvas');c.width=156;c.height=56;
    const ctx=c.getContext('2d'),E=root.ScoreV3,out=[];
    for(const font of ['"Times New Roman",serif','Arial,sans-serif']){
      for(const note of 'ABCDEFG')for(const tail of ['','m','♭','b','#','7','m7','maj7','6','9','sus4','dim','aug','add9','bm','#m']){
        ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
        ctx.fillStyle='#000';ctx.font='bold 36px '+font;
        if(tail==='♭'){
          ctx.fillText(note,3,40);
          const u=ctx.measureText(note).width+4;
          ctx.beginPath();
          ctx.moveTo(u,18);ctx.lineTo(u+3,18);ctx.lineTo(u+3,29);
          ctx.bezierCurveTo(u+10,25,u+15,32,u,40);
          ctx.closePath();ctx.moveTo(u+3,31);ctx.lineTo(u+3,36);
          ctx.bezierCurveTo(u+8,31,u+6,29,u+3,31);ctx.fill('evenodd');
        }else ctx.fillText(note+tail,3,40);
        const g=E.gray(c);let l=c.width,r=-1,t=c.height,b=-1;
        for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(g[y*c.width+x]<150){
          l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
        }
        if(r<=l||b<=t)continue;
        const p=E.crop(g,c.width,c.height,[l,t,r,b]);
        out.push({label:note+tail.replace('♭','b'),ratio:p.w/p.h,z:E.feature(p.a,p.w,p.h)});
      }
    }
    return sharedShapes=out;
  }
  function sharedChords(canvas,m){
    const E=root.ScoreV3;
    if(!E?.classify || !m.staves || !m.texts)return;
    for(const s of m.staves){
      if(s.lines.length!==6)continue;
      const g=s.gap,y0=Math.max(0,Math.floor(s.top-g*5.5)),w=canvas.width,h=Math.floor(s.top-.6*g)-y0;
      if(h<g || g<4)continue;
      const d=canvas.getContext('2d').getImageData(0,y0,w,h).data;
      const ink=new Uint8Array(w*h).fill(255),cols=new Uint8Array(w),rows=new Uint32Array(h);
      for(let i=0;i<w*h;i++){
        const r=d[4*i],green=d[4*i+1],b=d[4*i+2];
        if(b-r>45 && b-green>24 && green<165 && r<138){ink[i]=r;rows[Math.floor(i/w)]++;}
      }
      // JPEG 색 번짐으로 검은 주법 표시 옆에 생긴 점은 코드 줄에서 제외한다.
      for(let y=0;y<h;y++)if(rows[y]>=Math.max(3,g*.32)){
        for(let x=0;x<w;x++)if(ink[y*w+x]<180)cols[x]=1;
      }
      const found=[];
      for(let x=0;x<w;x++){
        if(!cols[x])continue;
        let l=x,r=x,t=h,b=-1;
        for(;x<w && x-r<=Math.max(2,g*.42);x++)if(cols[x]){
          r=x;
          for(let y=0;y<h;y++)if(rows[y]>=Math.max(3,g*.32) && ink[y*w+x]<180){t=Math.min(t,y);b=Math.max(b,y);}
        }
        x--;
        if(r-l<g*.26 || r-l>g*7 || b-t<g*.46 || b-t>g*1.7 || r<s.x0 || l>s.x1)continue;
        const p=E.crop(ink,w,h,[l,t,r,b]);
        const hit=E.classify(p,sharedChordShapes());
        // B와 D가 비슷할 때에는 근음의 중앙 가로획을 확인한다.
        if(/^[BD]b$/.test(hit.label) && hit.margin<.10 && hit.score>.74){
          const z=E.feature(p.a,p.w,p.h);
          let mid=0;
          for(let j=9;j<=14;j++)mid=Math.max(mid,(z[j*16+4]+z[j*16+5]+z[j*16+6])/3);
          if(mid>.54)hit.label='Bb';
          else if(mid<.16)hit.label='Db';
        }
        const reliable=hit.score>=.64 && (hit.margin>.025 || (hit.score>.77 && /^[BD]b$/.test(hit.label)));
        found.push({kind:'chord',box:[l,y0+t,r,y0+b],sharedTab:true,sharedShape:reliable,guess:reliable?hit.label:'',score:hit.score,margin:hit.margin});
      }
      if(!found.some(q=>q.sharedShape))continue;
      // 코드 띠가 있으면 그 아래 검은 P.M. 등의 주법은 일반 코드 OCR에서 제외한다.
      const baseline=found[0].box[3];
      m.texts=m.texts.filter(t=>t.kind!=='chord' || t.confirmed || t.verified || t.value || !t.box ||
        t.box[3]<=baseline+g*.4 || t.box[3]>s.top);
      for(const q of found) {
        const close=t=>t.box && t.box[2]>=q.box[0]-g*.2 && t.box[0]<=q.box[2]+g*.2 &&
          t.box[3]>=q.box[1]-g*.2 && t.box[1]<=q.box[3]+g*.2;
        if(m.texts.some(t=>close(t) && (t.confirmed||t.verified)))continue;
        m.texts=m.texts.filter(t=>!close(t));
        m.texts.push(q);
      }
    }
  }
  function readChords(canvas, m, onStatus) {
    sharedChords(canvas,m);
    const cs = (m.texts || []).filter(t => t.kind === 'chord' && !t.section && t.box && !t.confirmed && !t.sharedShape);
    if (!cs.length) return Promise.resolve(0);
    cs.forEach(t=>{if(!t.chordReview)chordReadInfo(t,'',null,null,'shape-only');});
    return waitForOcr(engWorker()).then(w => {
      if (!w) return 0;
      let n = 0, mode = '', p = Promise.resolve();
      const psm = v => (mode === v ? Promise.resolve() : w.setParameters({ tessedit_pageseg_mode: v, tessedit_char_whitelist: CH_WHITE }).then(() => { mode = v; }));
      cs.forEach((t, i) => {
        p = p.then(() => { if (onStatus) onStatus(i + 1, cs.length); let P = null; try { P = chordParts(canvas, t.box); } catch (e) { P = null; }
          if (P && (P.sharps.length || P.groups.length > 1) && P.groups.length <= 4) {
            // 코드(묶음)마다: 샵·사선 사이의 글자 묶음을 따로 읽어 '#', '/' 로 잇는다. 샵이 없는 묶음은 그 부분만 잘라 통째로 읽는다
            const vals = []; let q = Promise.resolve();
            P.groups.forEach((g, gi) => { q = q.then(() => {
              const gx0 = P.x0 + Math.min.apply(null, g.map(c => c.x0)), gx1 = P.x0 + Math.max.apply(null, g.map(c => c.x1)), sub = [gx0 - 1, t.box[1], gx1 + 1, t.box[3]];
              if (!g.some(c => c.kind === 'sharp')) return psm('8').then(() => w.recognize(crop(canvas, sub))).then(r => { vals[gi] = { v: chordFix(r.data.text), raw:r.data.text, confidence:+r.data.confidence||0, box: sub }; });
              // 위로 올려 쓴 작은 글자(F♯m⁷ 의 7)는 글자 인식기가 놓치므로 따로 읽는다
              const baseY = Math.max.apply(null, g.filter(c => c.kind === 'glyph').map(c => c.y1).concat([0]));
              g.forEach(c => { c.sup = c.kind === 'glyph' && baseY - c.y1 >= P.cap * .22 && c.y1 - c.y0 + 1 <= P.cap * .8; });
              const toks = []; let run = [], lastSup = null;
              g.forEach(c => { if (c.kind === 'sharp' || c.kind === 'slash') { toks.push(run); toks.push(c.kind === 'sharp' ? '#' : '/'); run = []; lastSup = null; return; }
                if (c.kind === 'glyph') { if (lastSup != null && lastSup !== c.sup && run.some(q => q.kind === 'glyph')) { toks.push(run); toks.push(''); run = []; } lastSup = c.sup; }
                run.push(c); }); toks.push(run);
              let q2 = Promise.resolve(); const out = [],confidences=[];
              toks.forEach((tk, k) => { q2 = q2.then(() => { if (typeof tk === 'string') { out[k] = tk; return null; } const real = tk.filter(c => c.kind === 'glyph'); if (!real.length) { out[k] = ''; return null; }
                return psm(real.length === 1 ? '10' : '8').then(() => w.recognize(partsCanvas(P, tk))).then(r => { out[k] = String(r.data.text || '').replace(/\s/g, ''); confidences.push(+r.data.confidence||0); }); }); });
              return q2.then(() => {
                const j = out.join('').replace(/^([A-G][#b]?)(?:in|rn|nn|rm)(?=\d|\/|$)/, '$1m');
                if (root.__chordDbg) root.__chordDbg.push(j + ' @' + Math.round(gx0) + ',' + Math.round(t.box[1]));
                // 사선을 못 찾았는데 뒤에 또 근음이 붙어 있으면(「C#7G#」) 사선 코드로 본다
                vals[gi] = { v: chordFix(j) || chordFix(j.replace(/([A-G][#b]?)$/, '/$1')), box: sub, sharp: true, raw:out.join(''),confidence:confidences.length?Math.min(...confidences):0 };
              });
            }); });
            return q.then(() => {
              const good = vals.filter(o => o && o.v);
              if (!good.length) return psm('8').then(() => w.recognize(crop(canvas, t.box))).then(r => { const v2 = chordFix(r.data.text), conf = +r.data.confidence || 0; chordReadInfo(t,r.data.text,v2,conf,'fallback',{partial:true,sourceBox:t.box.slice()}); if (v2 && (conf >= 55 || !t.value)) { t.value = v2; t.ocr = true; n++; } });
              const originalBox=t.box.slice();
              good.forEach((o, k) => {
                if (k === 0) { chordReadInfo(t,o.raw,o.v,o.confidence,'segmented',{partial:good.length<P.groups.length,sourceBox:good.length<P.groups.length?originalBox:o.box.slice()}); t.value = o.v; t.ocr = true; if (o.sharp) t.sharp = 1; if (P.groups.length > 1) t.box = o.box; n++; }
                else { const item={ kind: 'chord', box: o.box, value: o.v, guess: '', ocr: true, split: true }; chordReadInfo(item,o.raw,o.v,o.confidence,'segmented',{shape:'',partial:false});m.texts.push(item); n++; }
              });
              return null;
            });
          }
          return psm('8').then(() => w.recognize(crop(canvas, t.box))).then(r => {
            const v = chordFix(r.data.text), conf = +r.data.confidence || 0;
            chordReadInfo(t,r.data.text,v,conf,'ocr');
            // 글자 인식이 믿을 만하면 그것을, 아니면 모양 비교 추측을 그대로 둠
            if (v && (conf >= 55 || !t.value)) { t.value = v; t.ocr = true; n++; }
          });
        }).catch(() => {});
      });
      return p.then(() => n);
    }).catch(() => 0);
  }

  /** 그림 목록 -> 인식 -> 타브 자료. onProgress(i, n). opt.lyrics === false 면 가사를 읽지 않음. opt.solfa 면 모든 음표에 계이름 */
  /* 빨간 글자 지우기(2026-11-30 수호 보고: 3번이 만든 PDF 를 다시 읽으면 거기 찍힌 빨간 계이름을 가사로 읽어 계이름이 두 번 나옴).
     이 프로그램이 넣는 계이름은 빨간색이므로, 읽기 전에 빨간 잉크를 흰색으로 지운다. 악보의 검은 잉크는 그대로다. 지운 화소 수를 돌려준다. */
  function stripRed(c) {
    const x = c.getContext('2d'), im = x.getImageData(0, 0, c.width, c.height), d = im.data; let n = 0;
    for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2]; if (r > 120 && r - (g > b ? g : b) > 45) { d[i] = d[i + 1] = d[i + 2] = 255; n++; } }
    if (n) x.putImageData(im, 0, 0);
    return n;
  }
  function recognize(list, opt) {
    opt = opt || {};
    let files = [];
    const canvases = [];
    return ready().then(() => pages(list, opt.onStatus)).then(fs => { files = fs; }).then(() => {
      const models = [];
      let p = Promise.resolve();
      files.forEach((f, i) => {
        p = p.then(() => opt.photoCanvas && f && !f.getContext ? opt.photoCanvas(f) : toCanvas(f)).then(c => new Promise(r => setTimeout(() => r(c), 0))).then(c => {
          if (opt.onProgress) opt.onProgress(i + 1, files.length);
          try { const nr = stripRed(c); if (nr) opt.redRemoved = (opt.redRemoved || 0) + nr; } catch (e) { /* 무시 */ }
          const settings={first:i===0,tempo:opt.bpm||0,photo:!!(opt.photoCanvas && f && !f.getContext)};
          let m=root.ScoreV4.analyze(c,settings);
          const row=c._pairedRow;
          if(row&&!m.staves.some(s=>s.lines.length===6 && Math.abs(s.top-row.top)<row.g*.4)){
            // 오선의 마디선과 맞는 여섯 줄을 별도로 찾은 경우에만 연한 선의 대비를 높여 다시 판독.
            const tmp=document.createElement('canvas');
            tmp.width=c.width;tmp.height=c.height;
            const ctx=tmp.getContext('2d');ctx.drawImage(c,0,0);
            for(const y of row.lines){
              const line=ctx.getImageData(row.x0,y,row.x1-row.x0+1,1);
              for(let k=0;k<line.data.length;k+=4)if(line.data[k+1]<241)
                for(let ch=k;ch<k+3;ch++)line.data[ch]=Math.min(line.data[ch],130);
              ctx.putImageData(line,row.x0,y);
            }
            m=root.ScoreV4.analyze(tmp,settings);
          }
          /* 오선보의 박자(notebeat.js): 타브에 박자 기둥이 없는 악보용 */
          captureEdges(c,m);
          numberedTabEdges(c,m);
          if(i===0)m.captureFour=captureFour(c,m.staves?.[0]);
          try { markParens(c, m); } catch (e) { /* 무시 */ }
          if (root.NoteBeat && opt.noteBeat !== false) { try { m.noteBeat = root.NoteBeat.readAll(c); } catch (e) { m.noteBeat = null; } }
          models.push(m); canvases.push(c);
          // 7번 영상의 오선과 TAB 짝은 코드·가사·AI 판독 전 확정한다.
          if(opt.capturePair)opt.capturePair(m,c);
          const multi=partLayout([m]).multi;
          let q = Promise.resolve();
          if (opt.chords !== false) q = q.then(() => readChords(c, m, (k, n) => { if (opt.onStatus) opt.onStatus('코드 이름 읽는 중… ' + (i + 1) + '쪽 ' + k + ' / ' + n, {phase:'chord',page:i + 1,item:k,count:n,multi}); }));
          if (opt.lyrics !== false) q = q.then(() => readLyrics(c, m, (k, n) => { if (opt.onStatus) opt.onStatus('가사 읽는 중… ' + (i + 1) + '쪽 ' + k + ' / ' + n, {phase:'lyric',page:i + 1,item:k,count:n,multi}); }));
          return q;
        });
      });
      if (opt.vector !== false) p = p.then(() => { try { opt.vecInfo = {}; vecAll(models, canvases, opt.vecInfo); } catch (e) { opt.vecInfo = { error: String(e && e.message || e) }; } });
      // AI 도우미(aihelp.js): 주인의 Claude·ChatGPT 가 있으면 확실하지 않은 숫자·가사를 묻고 배움, 없으면 기록만
      if (root.AIHelp && opt.ai !== false) p = p.then(() => root.AIHelp.improve(models, canvases, { title: opt.title, onStatus: opt.onStatus, compare: opt.compare, fresh: !!opt.fresh }).then(r => { opt.aiResult = r; }).catch(() => {}));
      return p.then(() => {
        // 반복 마디끼리 맞춰 보고 확신 없는 숫자를 다수 쪽으로 고침
        try { if (root.ScoreV4.repeatFix) opt.repeatFixed = root.ScoreV4.repeatFix(models); } catch (e) { /* 무시 */ }
        // 그림체 사전: 확신한 기호 모양을 저장하고, 확신 못 한 숫자를 저장된 모양과 견주어 읽음
        try { if (root.ScoreLearn && root.ScoreLearn.styleHarvest) { const hv = root.ScoreLearn.styleHarvest(models, opt.title || '', canvases); opt.styleInfo = { added: hv.added, fixed: root.ScoreLearn.styleApply(models, opt.title || '', root.ScoreV3 && root.ScoreV3.eligible) }; } } catch (e) { /* 무시 */ }
        if (opt.fretPairs) models.forEach((m,i) => {
          try { opt.fretPairs(m,canvases[i]); } catch (err) { console.warn('두 자리 프렛 검증 생략',err); }
        });
        const printedBpm = !+opt.bpm && (canvases[0]?._printedBpm || root.SoohoDrums?.sheetTempo?.(canvases[0]) || +models[0]?.tempo?.value);
        const tab = toTab(models, printedBpm ? {...opt,bpm:printedBpm} : opt);
        const repeats=canvases[0]?._scrollRepeats;
        if(repeats){
          const expected=canvases.flatMap(c=>c._guitarRows.flatMap(r=>Array.from({length:r.bars.length+1},(_,i)=>r.first+i)));
          if(tab.bars.length!==expected.length||!tab.bars.every((b,j)=>b.at?.printed===expected[j]))throw Error('캡처 마디 번호와 GP 순서가 다릅니다. 원본을 확인해 주세요.');
          const positions=new Map(expected.map((n,i)=>[n,tab.bars[i]]));
          const ends=[...repeats.ends].sort((a,b)=>a-b);
          [...repeats.starts].sort((a,b)=>a-b).forEach((n,i)=>{
            if(positions.has(n)&&positions.has(ends[i])){
              positions.get(n).repeatStart=true;positions.get(ends[i]).repeatEnd=2;
            }
          });
          if(repeats.gaps?.length)tab.report.skippedMeasures=repeats.gaps;
          tab.report.scrollMeasures=tab.bars.length;
        }
        if(printedBpm){
          tab.report.printedBpm=printedBpm;
          if(models[0]?.tempo)models[0].tempo.value=printedBpm;
        }
        /* 한 단짜리 악보에도 파트 악보의 박자 읽기(줄 안 기둥·빔·꼬리, PDF 도형)를 쓴다 (12-15 21:48 수호: 「아직 못한거 한번에 다 하자''」 — 「엔진 본체·한 단 악보에 같은 박자 읽기」).
           한 마디 합이 박자표와 안 맞는 마디에만 — 이미 맞은 마디는 건드리지 않는다 */
        if (opt.rhythmFix !== false) {
          rhythmFix(models, canvases, tab);
          printedRhythm(tab, canvases);
          shortTies(tab, canvases);
        }
        if (opt.vecInfo) tab.report.vec = opt.vecInfo.vec || opt.vecInfo;
        if (opt.aiResult) { tab.report.ai = opt.aiResult; if (opt.aiResult.compare) tab.report.aiCompare = opt.aiResult.compare; }
        if (!partLayout(models).multi && tab.timeSig){
          const unit=16*tab.timeSig[0]/tab.timeSig[1];
          strumRhythm(tab,canvases,unit);
          if(opt.repeats!==false)expandSimiles(tab,canvases,unit);
        }
        // 관리자 검토: 엔진이 박자를 추정하거나 수학적으로 맞춘 마디/추정 쉼표/붙임줄 우선.
        // 원본 조각과 후보를 보관하되, 실제 원본에서 읽지 못한 기호를 자동 삽입하지 않는다.
        return Promise.resolve(root.AIHelp && opt.ai !== false && opt.measureReview !== false && root.AIHelp.reviewMeasures && !partLayout(models).multi ?
          root.AIHelp.reviewMeasures(tab, models, canvases, {title:opt.title, onStatus:opt.onStatus,fresh:!!opt.fresh,chords:opt.chords!==false,tempoOverride:+opt.bpm>0}).catch(()=>null) : null).then(review=>{
        if(review)tab.report.measureReview=review;
        // 악보 보관함: 원본 쪽 그림과 변환 결과를 같이 저장 (시작할 때마다 다시 읽어 비교)
        if (root.AIHelp && root.AIHelp.archive && opt.archive !== false) { try { root.AIHelp.archive(canvases, tab, { title: opt.title, ai: opt.aiResult && opt.aiResult.compare ? { engine: root.ScoreV4.version, at: Date.now(), fixed: opt.aiResult.compare.fixed } : null }); } catch (e) { /* 무시 */ } }
        return { models, tab, report: tab.report, canvases };
        });
      });
    });
  }


  /* ---------- 여러 단 악보를 파트별로 (2026-12-15 19:24 수호, 퇴사할게여기타.pdf: 「젤 윗줄 기준으로 멜로디 악보가 있고 2단은 기타1 악보고 3단은 기타2 악보야
       이 세 악보를 동시에 파트를 그려줘야해 마디앞 숫자도 인식해야 하고 … 3가지 파트가 맞는지 질문을 먼저하고 맞다고 하면 3가지 파일이 나와야해」, 19:28 「초록 테두리로 해'고고'」) ----------
     전에는 타브 단을 위에서부터 차례로 읽어 한 트랙으로 이었다(그 PDF: 타브 34단 → 156마디 한 트랙. 맞는 것은 파트마다 같은 마디 수).
     partLayout: 쪽마다 오선(noteBeat 가 찾은 5선) 하나와 그 아래 다음 오선 전까지의 타브 단들을 한 줄(시스템)로 묶는다. 한 줄에 타브가 둘 이상인 악보면 「멜로디 + 타브 파트들」로 본다.
     partTabs: ① 줄 앞의 마디 번호를 읽어(영어 글자 인식기, 숫자만) 줄마다 마디 수를 안다 ② 한 줄의 단들이 찾은 마디선을 모아 같이 쓰는 마디선을 정한다(한 단이 놓친 선은 다른 단이 채움)
       ③ 타브 파트마다 그 파트의 단만 남긴 모델로 toTab 을 돌린다 — 오선(멜로디)의 박자·음높이를 타브에 빌려 주던 것은 끈다(멜로디는 기타 음이 아님), 가사도 타브에는 안 붙인다
       ④ 그 줄에 그 파트의 단이 없으면(쉬는 줄은 단을 안 그리는 악보) 온쉼표 마디로 채운다 ⑤ 멜로디 파트는 1단계로 마디마다 쉼표 + 가사 + 코드(음은 2단계) */
  // Match the two five-line staves above each four-string TAB. The lower
  // staff doubles the bass, so only the upper staff supplies melody notes.
  function bassMelodySystems(models) {
    const systems=[];
    for(const [mi,m] of (models||[]).entries()){
      const rows=(m?.noteBeat?.systems||[]).slice().sort((a,b)=>a.top-b.top);
      const tabs=(m?.staves||[]).filter(t=>!t.restOnly && !rows.some(r=>
        Math.min(t.bot,r.bot)-Math.max(t.top,r.top)>(r.bot-r.top)*.5)).sort((a,b)=>a.top-b.top);
      if(!tabs.length || rows.length!==2*tabs.length)return null;
      for(const [i,t] of tabs.entries()){
        const nb=rows[2*i], bass=rows[2*i+1];
        if(t.lines?.length!==4 || !(nb.bot<bass.top && bass.bot<t.top) ||
            (i && tabs[i-1].bot>=nb.top))return null;
        systems.push({mi,nb,bass,tabs:[t]});
      }
    }
    return systems.length?systems:null;
  }
  function partLayout(models) {
    const bass=bassMelodySystems(models);
    if(bass)return {systems:bass,tabParts:1,melody:true,bassMelody:true,multi:true};
    const systems = []; let maxTabs = 0, withNb = 0;
    (models || []).forEach((m, mi) => { if (!m || !m.staves) return;
      const nbs = ((m.noteBeat && m.noteBeat.systems) || []).slice().sort((a, b) => a.top - b.top), tabs = m.staves.filter(s=>!s.restOnly).sort((a, b) => a.top - b.top);
      const head = tabs.filter(t => !nbs.length || t.top < nbs[0].top); if (head.length) systems.push({ mi, nb: null, tabs: head });
      nbs.forEach((q, k) => { const nx = nbs[k + 1], ts = tabs.filter(t => t.top > q.bot && (!nx || t.top < nx.top)); systems.push({ mi, nb: q, tabs: ts }); withNb++; if (ts.length > maxTabs) maxTabs = ts.length; }); });
    const multi=withNb > 0 && maxTabs >= 2 && withNb >= systems.length * 0.6;
    // 오선만 있는 멜로디 악보. 오선을 타브로 잘못 본 단은 오선과 겹치므로 빼고 센다.
    if(!multi && withNb>=3 && systems.every(sy=>sy.nb)){
      const over=t=>systems.some(({mi,nb})=>models[mi].staves.includes(t) && Math.min(t.bot,nb.bot)-Math.max(t.top,nb.top)>(nb.bot-nb.top)*.5);
      if(systems.every(sy=>sy.tabs.every(over)))
        return {systems:systems.map(sy=>({...sy,tabs:[]})),tabParts:0,melody:true,solo:true,multi:true};
    }
    return { systems, tabParts: maxTabs, melody: withNb > 0, multi };
  }
  // Guitar 2는 인쇄 순서다. 실제 악기는 각 TAB 위의 음색 표기로 구분한다.
  function guitarTone(label) {
    const s=String(label||'').toLowerCase().replace(/\s+/g,' ');
    const acoustic=/통\s*기타|어쿠스틱|\bacoustic\b|\b(?:a\.|ac\.?)\s*(?:gt|gtr|guitar)\b/.test(s);
    const electric=/일렉|\b(?:electric|over\s*drive|distortion)\b|\be\.\s*(?:gt|gtr|guitar)\b/.test(s);
    return acoustic===electric ? '' : acoustic ? 'acoustic' : 'electric';
  }
  async function partTones(canvases,L) {
    const sy=L.systems.find(s=>s.nb && s.tabs.length===L.tabParts);
    const c=sy && canvases[sy.mi], types=[];
    if(!c) return types;
    let worker;
    for(const [k,t] of sy.tabs.entries()){
      const g=t.gap;
      if(t.lines?.length!==6 || !(g>0))continue;
      const box=[t.x0,Math.floor(t.top-2.65*g),Math.floor(t.x0+18*g),Math.round(t.top-.38*g)];
      const text=(c._partText||[]).filter(p=>p.x>=box[0] && p.x<=box[2] && p.y>=box[1] && p.y<=box[3])
        .sort((a,b)=>a.x-b.x).map(p=>p.str).join(' ');
      types[k]=guitarTone(text);
      if(types[k] || !root.document)continue;
      try{
        if(worker===undefined){
          worker=await waitForOcr(engWorker());
          if(worker)await worker.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:''});
        }
        if(worker){
          const r=await worker.recognize(crop(c,box));
          types[k]=guitarTone(r.data.text);
        }
      }catch(_){ /* 표기를 읽지 못하면 기존 번호를 유지 */ }
    }
    return types;
  }
  function partEdgeList(xs, D) { const a = xs.slice().sort((p, q) => p - q), out = []; a.forEach(x => { if (out.length && x - out[out.length - 1] <= D) out[out.length - 1] = x; else out.push(x); }); return out; }
  function partNumbers(canvases, models, L, onStatus) {
    const jobs = []; L.systems.forEach((sy, k) => { sy.no = null; if (!sy.nb) return; const m = models[sy.mi], q = sy.nb, g = q.g || 17, left = sy.tabs.length ? Math.min.apply(null, sy.tabs.map(t => t.x0)) : 140;
      const c = (m.texts || []).filter(t => t.box && t.box[2] < left + g * 6 && t.box[3] <= q.top - 2 && t.box[3] >= q.top - g * 5.5 && t.box[3] - t.box[1] <= g * 2.4 && t.box[2] - t.box[0] <= g * 4).sort((a, b) => b.box[3] - a.box[3])[0];
      if (c) jobs.push({ k, box: [c.box[0] - 4, c.box[1] - 4, c.box[2] + 4, c.box[3] + 4], mi: sy.mi });
      /* 빠르기(♩= 120): 첫 줄의 코드 줄 위, 왼쪽에 있는 숫자 */
      if (!L.bpm && !L.tempoAsked) { L.tempoAsked = 1; (m.texts || []).filter(t => t.box && t.box[3] <= q.top - g * 4.2 && t.box[3] >= q.top - g * 9 && t.box[0] < left + g * 16 && t.box[0] > left + g * 6 && t.box[2] - t.box[0] <= g * 6 && t.box[3] - t.box[1] <= g * 2.4).forEach(t => jobs.push({ tempo: 1, box: [t.box[0] - 4, t.box[1] - 4, t.box[2] + 4, t.box[3] + 4], mi: sy.mi, review:{box:[Math.max(0,t.box[0]-g*4),Math.max(0,t.box[1]-g),t.box[2]+g,t.box[3]+g],geometry:'header-number',value:null} })); } });
    L.reviewTempo=jobs.filter(j=>j.tempo).map(j=>({page:j.mi,type:'tempo',item:j.review}));
    if (!jobs.length) return Promise.resolve(0);
    return waitForOcr(engWorker()).then(w => { if (!w) return 0; let p = w.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789' }), n = 0;
      jobs.forEach((j, i) => { p = p.then(() => { if (onStatus) onStatus('마디 번호 읽는 중… ' + (i + 1) + ' / ' + jobs.length,{phase:'number',multi:true,item:i+1,count:jobs.length}); return w.recognize(crop(canvases[j.mi], j.box)); }).then(r => { const v = /\d{1,3}/.exec(String(r.data.text || '').replace(/\s/g, '')); if (j.tempo) {j.review.raw=String(r.data.text||'').slice(0,60);j.review.confidence=(+r.data.confidence||0)/100;j.review.value=v?+v[0]:null;} if (!v) return; if (j.tempo) { if (+v[0] >= 40 && +v[0] <= 260 && !L.bpm) L.bpm = +v[0]; return; } L.systems[j.k].no = +v[0]; n++; }).catch(() => {}); });
      return p.then(() => n); }).catch(() => 0).then(n => {
      /* 앞뒤가 안 맞는 번호는 버린다: 앞 번호보다 커야 하고 한 줄에 12마디를 넘지 않는다. 첫 줄은 번호가 없으면 1 */
      let prev = null; L.systems.forEach((sy, k) => { if (k === 0 && sy.no == null) sy.no = 1; if (sy.no != null) { if (prev != null && !(sy.no > prev.no && sy.no - prev.no <= 12 * (k - prev.k))) sy.no = null; else prev = { no: sy.no, k }; } });
      return n; });
  }
  /* 되돌이표 찾기: 오선의 마디선 옆, 셋째 줄 위·아래 칸에 점 두 개가 있으면 되돌이표(선 오른쪽 = 시작, 왼쪽 = 끝). 점 = 칸 높이의 0.45배쯤 되는 검은 덩어리이고 둘레가 비어 있어야 한다(음표 머리는 더 크고 줄에 붙음) */
  function partDots(canvas, q, xa, xb) {
    const g = q.g || (q.bot - q.top) / 4, x0 = Math.max(0, Math.floor(xa - g)), x1 = Math.min(canvas.width, Math.ceil(xb + g)), y0 = Math.max(0, Math.floor(q.top)), W = x1 - x0, H = Math.min(canvas.height - y0, Math.ceil(q.bot - q.top) + 1); if (W < 4 || H < 8) return false;
    const d = canvas.getContext('2d').getImageData(x0, y0, W, H).data, dk = (x, y) => { x = Math.round(x) - x0; y = Math.round(y) - y0; return x >= 0 && y >= 0 && x < W && y < H && (d[(y * W + x) * 4] * .299 + d[(y * W + x) * 4 + 1] * .587 + d[(y * W + x) * 4 + 2] * .114) < 128; };
    const r = g * .17, blob = (xc, yc) => { let a = 0, an = 0, b = 0, bn = 0; for (let y = yc - r * 2.2; y <= yc + r * 2.2; y++) for (let x = xc - r * 2.2; x <= xc + r * 2.2; x++) { const inn = Math.abs(x - xc) <= r && Math.abs(y - yc) <= r, mid = Math.abs(x - xc) <= r * 1.5 && Math.abs(y - yc) <= r * 1.5; if (inn) { an++; if (dk(x, y)) a++; } else if (!mid) { bn++; if (dk(x, y)) b++; } } return an && a / an >= .5 && b / bn <= .12; };
    // 두 점 사이에는 가운데 오선 외에 흰 여백이 있다. 이어진 음표 기둥을
    // 되돌이표로 오인하면 앞의 마디가 모두 두 번 재생된다.
    function stem(xc) {
      for (let dx=-Math.ceil(.2*g); dx<=Math.ceil(.2*g); dx++) {
        let hits=0;
        for (let i=0;i<=10;i++) if (dk(xc+dx,q.top+g*(1.5+i*.1))) hits++;
        if (hits>=10) return true;
      }
      return false;
    }
    for (let xc = xa; xc <= xb; xc++) if (blob(xc, q.top + g * 1.5) && blob(xc, q.top + g * 2.5) && !stem(xc)) return true;
    return false;
  }
  /* 연주 순서(되돌이표·1번 2번 끝을 푼 마디 순서). st[i] = 되돌이 시작, en[i] = 되돌이 끝, alt[i] = 몇 번째에 치는 마디인지(비트: 1 = 첫 번째만, 2 = 두 번째만, 0 = 늘) */
  function partOrder(n, st, en, alt) { const order = []; let i = 0, rs = 0, it = 1, fin = false, guard = 0;
    while (i < n && guard++ < 20000) { if (fin && !alt[i]) { fin = false; it = 1; rs = i; } if (st[i] && rs !== i) { rs = i; it = 1; fin = false; }
      const skip = alt[i] && !((alt[i] >> (it - 1)) & 1); if (!skip) order.push(i);
      if (en[i]) { if (!skip && it < 2) { it++; i = rs; continue; } if (alt[i] || skip) fin = true; else { it = 1; rs = i + 1; } } i++; }
    return order; }
  /* 타브 파트의 박자 다시 읽기 (12-15 21:24 수호: 「악보를 읽는 엔진부터 고쳐야해」, 21:26 「엔진+아이디어'」).
     그 PDF 의 기타 1: 엔진이 기둥 0 · 빔 0 을 찾았다 — 이 그림체는 기둥·빔·꼬리를 타브 줄 「안」(숫자 바로 위)에 그리는데 엔진은 줄 밖만 본다.
     여기서는 숫자(박)마다 그 가로 자리에서 숫자 위·아래로 이어진 세로 획(기둥)을 그림에서 직접 찾고, 기둥 끝에서 옆으로 뻗은 굵은 가로 획(빔 — 한 줄 8분, 두 줄 16분)이나 꼬리(8분)를 본다. 기둥만 있으면 4분.
     한 마디의 합이 박자표와 딱 맞을 때만 그 길이로 바꾼다(아이디어 5 「한 마디 길이로 검산」). 쉼표 길이를 몰라 안 맞으면 남는 길이를 쉼표들이 똑같이 나눠 가져 맞는지 본다.
     기둥이 없는 한 음짜리 「3」·「7」은 쉼표를 숫자로 읽은 것일 수 있어(그 PDF: 8분쉼표 → 3), 쉼표로 바꾸면 합이 맞을 때 쉼표로 바꾼다 */
  function partRhythm(canvas, s, bars, unit, st, readers, tuning, repairs, model) {
    if (!canvas || !s || !bars.length) return;
    const G = s.gap, ys = s.lines.map(l => l.y), nL = ys.length, y0 = Math.max(0, Math.floor(s.top - G * 5)), y1 = Math.min(canvas.height, Math.ceil(s.bot + G * 5)), W = canvas.width, H = y1 - y0; if (H < 10) return;
    const d = canvas.getContext('2d').getImageData(0, y0, W, H).data, dk = (x, y) => { x = Math.round(x); y = Math.round(y) - y0; return x >= 0 && y >= 0 && x < W && y < H && (d[(y * W + x) * 4] * .299 + d[(y * W + x) * 4 + 1] * .587 + d[(y * W + x) * 4 + 2] * .114) < 140; };
    const col = (x, y) => dk(x - 1, y) || dk(x, y) || dk(x + 1, y);
    const stemAt = (bx, yFrom, dir) => { let best = null; for (let x = bx - 5; x <= bx + 5; x++) { let y = yFrom, gap = 0, len = 0, end = yFrom, started = false; for (let k = 0; k < G * 5; k++, y += dir) { if (col(x, y)) { len++; gap = 0; end = y; started = true; } else if (started && ++gap > 2) break; else if (!started && k > G * .9) break; } if (len >= G * 1.1 && (!best || len > best.len)) best = { x, len, end }; } return best; };
    const hrun = (x, y, dir) => { let n = 0, gap = 0; for (let k = 0; k < G * 6; k++) { const xx = x + dir * (3 + k); if (dk(xx, y) || dk(xx, y + 1) || dk(xx, y - 1)) { n = k + 1; gap = 0; } else if (++gap > 1) break; } return n; };
    const thick = (x, y) => { let n = 0; for (let k = -Math.ceil(G * .4); k <= Math.ceil(G * .4); k++) if (dk(x, y + k)) n++; return n; };
    bars.forEach(bar => { const bts = bar.beats || []; if (!bts.length || bts.some(b => !b.src && b.notes.length)) return; st.bars++;
      const info = bts.map(bt => { if (!bt.notes.length) return { rest: true, u: bt.units };
        const top = Math.min.apply(null, bt.notes.map(n => ys[nL - 1 - n.string] != null ? ys[nL - 1 - n.string] : s.top)), bot = Math.max.apply(null, bt.notes.map(n => ys[nL - 1 - n.string] != null ? ys[nL - 1 - n.string] : s.bot)), bx = Math.round(bt.src.x);
        /* PDF 도형으로 세기: 숫자에 닿은 기둥(선) → 그 기둥을 가로지르는 빔 줄 수(같은 높이는 한 줄) · 꼬리 도형 → 길이 */
        if (s.vec && s.vec.stems.length) { const V = s.vec, L0 = V.stems.filter(L => Math.abs((L[0] + L[2]) / 2 - bx) < G * .45 && L[3] > top - G * 1.3 && L[1] < bot + G * 1.3).sort((p2, q2) => (q2[3] - q2[1]) - (p2[3] - p2[1]))[0];
          if (L0) { const lx = (L0[0] + L0[2]) / 2, ys2 = V.beams.filter(b => b[0] - 2 <= lx && b[2] + 2 >= lx && b[1] <= L0[3] + 3 && b[3] >= L0[1] - 3).map(b => (b[1] + b[3]) / 2).sort((p2, q2) => p2 - q2); let nb = 0, ly = -1e9; ys2.forEach(y => { if (y - ly > G * .3) nb++; ly = y; });
            const fl = !nb && V.flags.some(f => f[0] >= lx - 3 && f[0] <= lx + G && f[1] <= L0[3] + 3 && f[3] >= L0[1] - 3);
            let u = nb >= 2 ? 1 : nb === 1 ? 2 : fl ? 2 : 4; st.vecRh = (st.vecRh || 0) + 1;
            if (s.vecDots && s.vecDots.some(x => Math.abs(x - bx) < G * .5) && ALLOWED.includes(u * 1.5)) { u = u * 1.5; st.vdot = (st.vdot || 0) + 1; }
            bt._u = u; return { rest: false, u, stem: 1 }; } }
        let up = stemAt(bx, top - G * .55, -1), dn = stemAt(bx, bot + G * .55, 1);
        /* 기둥이 안 보이는데 맨 위 숫자가 3·7 이고 그 아래에 다른 음이 있으면: 위 숫자는 옆 음의 꼬리·쉼표를 숫자로 읽은 것일 수 있다 → 그 숫자를 빼고 다시 찾아 기둥이 나오면 그 숫자를 지운다 (그 PDF 1마디: 4 위의 「3」) */
        if (!up && !dn && bt.notes.length >= 2) { const hi = bt.notes.slice().sort((a, b) => b.string - a.string)[0]; if (hi.fret === 3 || hi.fret === 7) { const rest2 = bt.notes.filter(n => n !== hi), top2 = Math.min.apply(null, rest2.map(n => ys[nL - 1 - n.string] != null ? ys[nL - 1 - n.string] : s.top)), up2 = stemAt(bx, top2 - G * .55, -1); if (up2) { bt.notes = rest2; up = up2; st.rest3++; } } }
        const sm = up && dn ? (up.len >= dn.len ? up : dn) : (up || dn), dir = sm === up ? -1 : 1; if (!sm) { if (st.dbg && st.dbg.length < 40) st.dbg.push({ x: bx, top: Math.round(top), none: 1, fr: bt.notes.map(n => n.fret).join('+') }); return { rest: false, u: 0 }; }
        /* 기둥 끝: 빔(옆으로 길게 뻗은 굵은 띠) 몇 줄인지 · 꼬리. 띠는 기둥 옆 칸 0.9 자리의 세로줄을 기둥 끝에서 숫자 쪽으로 훑어 굵기 4화소 넘는 검은 토막을 센다(타브 줄은 가늘어서 안 세어짐) */
        const ye = sm.end, r1 = Math.max(hrun(sm.x, ye, 1), hrun(sm.x, ye - dir, 1), hrun(sm.x, ye - 2 * dir, 1)), l1 = Math.max(hrun(sm.x, ye, -1), hrun(sm.x, ye - dir, -1), hrun(sm.x, ye - 2 * dir, -1));
        const bands = sd => { const xp = sm.x + sd * Math.round(G * .9), minT = Math.max(4, Math.round(G * .22)); let n = 0, run = 0; for (let k = -3; k <= G * 1.7; k++) { const y = ye - dir * k; if (dk(xp, y) && dk(xp + sd * 3, y)) run++; else { if (run >= minT) n++; run = 0; } } if (run >= minT) n++; return n; };
        const nb = Math.max(r1 >= G * 1.2 ? bands(1) : 0, l1 >= G * 1.2 ? bands(-1) : 0);
        let u = 4; if (nb >= 2) u = 1; else if (nb === 1) u = 2;
        else { let ink = 0, tot = 0; for (let yy = 0; yy < G * 1.3; yy++) { const yq = ye - dir * yy; if (ys.some(ly => Math.abs(ly - yq) <= 3)) continue;   /* 타브 줄 자체는 꼬리 잉크로 세지 않는다(기둥 끝이 줄 가까이에서 끝나는 4분음표를 8분으로 읽었다 — 그 PDF 21마디 코드) */ for (let xx = 3; xx < G * .9; xx++) { tot++; if (dk(sm.x + xx, yq)) ink++; } } if (tot && ink / tot >= .16) u = 2; }
        if (st.dbg && st.dbg.length < 40) st.dbg.push({ x: bx, top: Math.round(top), sx: sm.x, len: sm.len, end: Math.round(sm.end), dir, r1, l1, nb, u, fr: bt.notes.map(n => n.fret).join('+') });
        if (s.vecDots && s.vecDots.some(x => Math.abs(x - bx) < G * .5) && ALLOWED.includes(u * 1.5)) { u = u * 1.5; st.vdot = (st.vdot || 0) + 1; }
        bt._u = u; return { rest: false, u, stem: 1 }; });
      // 작은 숫자와 본음에 각각 짧은 기둥과 긴 기둥이 있고 꾸밈음의 빗금,
      // 해머링 곡선, 다음 같은 음까지의 붙임줄이 모두 인쇄된 경우만 복원한다.
      if (readers?.photoCanvases?.has(canvas) && G>=12 && !s.vec && model?.digits &&
          info.every(o=>o.u>0) && bts.every(b=>!b.grace)) {
        const excess=info.reduce((n,o)=>n+o.u,0)-unit;
        if (excess===0 || excess===2) for (let i=1;i<bts.length-1;i++) {
          const a=bts[i], b=bts[i+1], prev=bts[i-1], n=a.notes[0], to=b.notes[0];
          if (a.notes.length!==1 || b.notes.length!==1 || n.string!==to.string || n.fret!==to.fret ||
              n.dead || to.dead || n.tieDest || n.slide || to.slide || info[i].u!==2 || info[i+1].u!==2) continue;
          const x=a.src.x, end=b.src.x, y=ys[nL-1-n.string], span=end-x;
          if (span<1.9*G || span>3*G) continue;
          const ds=model.digits.filter(d=>!d.ignored && !d.reject && d.box && d.score>=.74 &&
            Math.abs(d.y-y)<.2*G && d.x>=x-1.3*G && d.x<=x+.15*G);
          if (ds.length!==2) continue;
          const [small,big]=ds.sort((p,q)=>p.x-q.x), u=small.x, fret=+small.label;
          if (x-u<.85*G || Math.abs(x-big.x)>.15*G || +big.label!==n.fret || !/^\d$/.test(small.label) ||
              fret===n.fret || small.box[3]-small.box[1]>.92*(big.box[3]-big.box[1])) continue;
          const seen=prev.notes.length===1 && Math.abs(prev.src.x-u)<.15*G &&
            prev.notes[0].string===n.string && prev.notes[0].fret===fret && info[i-1].u===2;
          if (seen ? excess!==2 || prev.lyric || prev.chord || prev.notes[0].slide || prev.notes[0].dead :
              excess!==0 || prev.notes.length && prev.src.x>u-G) continue;
          const hit=(xx,v)=>[-.07,0,.07].some(off=>col(xx,y+(v+off)*G));
          if (![1.3,1.65,2.2,2.65].every(v=>hit(u,-v)&&hit(x,-v)) ||
              hit(u,-3.32) || !hit(x,-3.32) || !hit(u+.67*G,-2.3) || !hit(u+.76*G,-1.5) ||
              !hit(u+.2*G,1.59) || !hit((u+x)/2,1.7) || !hit(x-.2*G,1.59) ||
              !hit(x+.3*span,1.39) || !hit(x+.5*span,1.45) || !hit(x+.7*span,1.39) ||
              hit((u+x)/2,1.38) || hit(x+.5*span,1.2)) continue;
          a.grace=[{string:n.string,fret,pitch:n.pitch+fret-n.fret,hopoOrigin:true}];
          // 짧은 곡선의 바닥을 붙임줄 시작음의 스타카토로 읽기도 한다.
          if (!s.rhythm?.staccato?.some(p=>Math.abs(p-x)<.14*G)) delete n.staccato;
          n.hopoDest=n.tieOrigin=to.tieDest=to.tied=true;
          if (seen) { bts.splice(i-1,1); info.splice(i-1,1); }
          break;
        }
      }
      // 숫자와 아래 기둥 사이의 여백 때문에 기둥을 놓친 8분음표.
      // 연속된 세로획과 구부러진 꼬리, 마디에서 부족한 길이가 모두 일치해야 한다.
      if (readers?.photoCanvases?.has(canvas) && G>=12 && !s.vec &&
          info.filter(o=>!o.rest && !o.stem).length===1 && info.reduce((n,o)=>n+o.u,0)===unit-2) {
        const j=info.findIndex(o=>!o.rest && !o.stem), b=bts[j];
        if (b.notes.length===1 && !b.notes[0].dead && !b.grace) {
          const x=b.src.x,y=ys[nL-1-b.notes[0].string];
          const hit=(u,v)=>col(x+G*u,y+G*v);
          if ([-1,0,1].some(dx=>{
            for (let d=G*1.14;d<G*3.3;d++) if (!dk(x+dx,y+d)) return false;
            return true;
          }) && hit(.93,.76) && hit(1,1.36) && hit(.75,2.12) && hit(.4,2.58) &&
              !hit(.45,1.38) && !hit(1.12,2.47)) {
            info[j].u=b._u=2; info[j].stem=1;
          }
        }
      }
      // 좁은 두 기둥에서는 한쪽 빔을 기둥 바깥에서 찾다가 16분을 4분으로 읽을 수 있다.
      // 인접한 두 기둥 사이에 굵은 띠 둘이 이어지고 두 음의 실제 길이로 마디 합이 맞아야 한다.
      if (readers?.photoCanvases?.has(canvas) && G>=12 && !s.vec && info.every(o=>o.rest || o.stem)) {
        const excess=info.reduce((n,o)=>n+o.u,0)-unit;
        if ([1,2,3,4,6].includes(excess)) {
          const candidates=new Set();
          for (let i=1;i<bts.length;i++) {
            const a=bts[i-1], b=bts[i];
            if (a.notes.length!==1 || b.notes.length!==1 || a.grace || b.grace ||
                a.notes[0].dead || b.notes[0].dead || a.notes[0].string!==b.notes[0].string) continue;
            const shorter=Math.min(info[i-1].u,info[i].u), longer=Math.max(info[i-1].u,info[i].u);
            if (![1,2,4].includes(shorter) || ![2,4].includes(longer) || shorter+longer-2!==excess) continue;
            const x=a.src.x, end=b.src.x, span=end-x, y=ys[nL-1-a.notes[0].string];
            if (span<G || span>1.8*G) continue;
            for (const dir of [-1,1]) {
              if (![x,end].every(cx=>[1,1.4,1.8,2.2].every(d=>col(cx,y+dir*d*G)))) continue;
              let count=0, run=0;
              for (let h=Math.round(2*G);h<=4.25*G;h++) {
                const row=y+dir*h;
                if ([.22,.4,.6,.78].every(t=>dk(x+span*t,row))) run++;
                else {
                  if (run>=.26*G && run<.76*G) count++;
                  run=0;
                }
              }
              if (count===2) candidates.add(i);
            }
          }
          if (candidates.size===1) {
            const j=[...candidates][0];
            info[j-1].u=bts[j-1]._u=info[j].u=bts[j]._u=1;
          }
        }
      }
      const tryFit = (inf, exact) => { let notes = 0, k = 0, rs = 0, ok = true; inf.forEach(o => { if (o.rest) { k++; rs += o.u; } else if (!o.u) ok = false; else notes += o.u; }); if (!ok) return null; if (notes + rs === unit) return inf.map(o => o.u); if (!exact && k && notes < unit) { const each = (unit - notes) / k; if ([1, 2, 4, 8, 16].includes(each)) /* 쉼표들이 3·6·12(점 길이)씩 나눠 갖는 일은 거의 없다 — 그 PDF 12마디가 「점16분 쉼표 넷」이 됐다 */ return inf.map(o => o.rest ? each : o.u); } return null; };
      let fit = tryFit(info, true), asRest = [];
      // 사진에서 복원한 4분쉼표의 폭을 기준으로 박 간격을 재검사한다.
      // 간격과 기둥이 한 음에서만 다르고 합이 정확할 때만 박 길이를 바꾼다.
      if (!fit && bts.length>=4 && bts.every(bt=>bt.src?.x!=null)) {
        const ri=bts.findIndex((bt,i)=>bt.src.photoQuarter && i+1<bts.length);
        if (ri>=0) {
          const step=(bts[ri+1].src.x-bts[ri].src.x)/4;
          if (step>G*.55) {
            const lengths=bts.map((bt,i)=>i===bts.length-1 ? info[i].u :
              (bts[i+1].src.x-bt.src.x)/step);
            const rounded=lengths.map(Math.round);
            if (lengths.every((v,i)=>[1,2,4,8].includes(rounded[i]) && Math.abs(v-rounded[i])<.24 &&
                (!info[i].rest || (bts[i].src.photoQuarter && rounded[i]===4))) &&
                rounded.reduce((a,b)=>a+b,0)===unit &&
                info.filter((o,i)=>!o.rest && o.u!==rounded[i]).length<=1) fit=rounded;
          }
        }
      }
      if (!fit && tryFit(info) && false) fit = null;
      const lateShare = () => { if (!fit) { /* 기둥 없는 한 음짜리 3·7 → 쉼표로 보면 맞는지 */ const cand = info.map((o, i) => (!o.rest && !o.stem && bts[i].notes.length === 1 && (bts[i].notes[0].fret === 3 || bts[i].notes[0].fret === 7)) ? i : -1).filter(i => i >= 0);
        if (cand.length && cand.length <= 3) { const inf2 = info.map((o, i) => cand.indexOf(i) >= 0 ? { rest: true, u: 2 } : o); fit = tryFit(inf2); if (!fit) { const inf3 = inf2.map((o, i) => cand.indexOf(i) >= 0 ? { rest: true, u: 0 } : o), notes = inf3.reduce((n, o) => n + (o.rest ? 0 : o.u), 0), kk = inf3.filter(o => o.rest).length; if (inf3.every(o => o.rest || o.u) && kk && [1, 2, 4, 8, 16].includes((unit - notes) / kk)) fit = inf3.map(o => o.rest ? (unit - notes) / kk : o.u); } if (fit) asRest = cand; } } };
      /* 쉼표를 엔진이 놓친 마디: 박 사이 가로 간격이 길이에 견줘 남는 자리에 쉼표를 넣어 한 마디가 딱 맞으면 그렇게 (그 PDF 1마디: 5 5 [쉼표] 5 4 4 — 첫 쉼표를 엔진이 못 찾음) */
      let ins = null;
      if (!fit && info.every(o => o.rest || o.u) && bts.length >= 3) { const us = info.map(o => o.u), tot = us.reduce((a2, b2) => a2 + b2, 0);
        if (tot < unit) { const xs = bts.map(b => (b.src && b.src.x != null ? b.src.x : null)); for (let i = 0; i < xs.length; i++) if (xs[i] == null) { let p0 = i - 1, n0 = i + 1; while (n0 < xs.length && xs[n0] == null) n0++; const xa = p0 >= 0 ? xs[p0] : (bar.at && bar.at.edge ? null : null), xb = n0 < xs.length ? xs[n0] : (bar.at && bar.at.edge ? bar.at.edge - G : null); xs[i] = xa != null && xb != null ? xa + (xb - xa) / (n0 - p0) : xa != null ? xa + G * 2.3 : xb != null ? xb - G * 2.3 : 0; }
          const rate = []; for (let i = 0; i + 1 < xs.length; i++) if (us[i] > 0 && xs[i + 1] > xs[i]) rate.push((xs[i + 1] - xs[i]) / us[i]); rate.sort((a2, b2) => a2 - b2);
          const per = rate.length ? rate[0] : 0; let miss = unit - tot; const add = [];
          if (per > 2) { const gaps = []; for (let i = 0; i < xs.length; i++) { const nx = i + 1 < xs.length ? xs[i + 1] : (bar.at && bar.at.edge ? bar.at.edge - G * .8 : xs[i] + per * us[i]); gaps.push({ i, sur: (nx - xs[i]) / per - us[i], x: xs[i] + per * us[i] }); }
            gaps.sort((a2, b2) => b2.sur - a2.sur); for (const g2 of gaps) { if (miss <= 0) break; const want = Math.round(g2.sur); if (want < 1) continue; const u2 = ALLOWED.find(v => v <= Math.min(miss, want)); if (!u2) continue; add.push({ after: g2.i, u: u2, x: g2.x }); miss -= u2; } }
          if (miss === 0 && add.length) { ins = add; fit = us.slice(); } } }
      if (!fit) fit = tryFit(info);   /* 간격으로도 안 맞으면: 남는 길이를 쉼표들이 똑같이 나눠 가져 맞는지 */
      if (!fit) lateShare();
      if (!fit) { st.miss++; return; }
      bar._fit = 1;
      if (ins) { ins.sort((a2, b2) => b2.after - a2.after).forEach(o => { bts.splice(o.after + 1, 0, { units: o.u, notes: [], rest: true, src: { mi: (bts[o.after].src || {}).mi, x: o.x, g: G } }); fit.splice(o.after + 1, 0, o.u); st.restAdd = (st.restAdd || 0) + 1; }); }
      let chg = !!ins; bts.forEach((bt, i) => { if (asRest.indexOf(i) >= 0) { bt.notes = []; bt.rest = true; st.rest3++; chg = true; } if (bt.units !== fit[i]) { bt.units = fit[i]; chg = true; } }); st.fit++; if (chg) st.changed++; });
    if (readers?.repeatChord) for (let i=0;i<bars.length;i++) {
      const bar=bars[i];
      if (!bar._x) continue;
      const beats=readers.repeatChord(bar,s,dk,canvas,tuning,repairs.get(bars[i-1]),model,unit);
      if (beats) repairs.set(bar,beats);
    }
    if (readers?.leadRhythm) for (const [i,bar] of bars.entries()) {
      if (!bar._x || repairs.has(bar)) continue;
      const beats=readers.leadRhythm(bar,s,dk,model,repairs.get(bars[i-1]),i===0,i===bars.length-1);
      if (beats) repairs.set(bar,beats);
    }
    if (readers?.photoCanvases) try { retryStaff(canvas,s,bars,readers,tuning,repairs,model); }
    catch(e) { console.warn('TAB 재검사 생략',e); }
    // 앞마디 끝과 다음 마디의 첫 겹음이 같고, 마디선을 넘는 두 곡선이
    // 각각 확인되어야 한다. 실제 연결은 반복 순서를 펼친 뒤 resolveTies에서 한다.
    if (readers?.photoCanvases?.has(canvas) && !s.vec && G>=12 && nL===6 && repairs) {
      for (let i=1;i<bars.length;i++) {
        const a=(repairs.get(bars[i-1]) || bars[i-1].beats).at(-1), b=repairs.get(bars[i])?.[0];
        if (!a?.src || !b?.src || a.grace || b.grace || a.notes.length!==2 || b.notes.length!==2 ||
            (a._u??a.units)!==2 || b.units!==2 || ![3,4].every(k=>a.notes.some(n=>n.string===k && !n.dead &&
              !n.slide && !n.staccato && b.notes.some(v=>v.string===k && v.fret===n.fret && !v.dead)))) continue;
        const x=a.src.x, span=b.src.x-x;
        if (span<3.5*G || span>5.5*G) continue;
        const ink=(t,y)=>[-.08,0,.08].some(v=>dk(x+span*t,y+v*G));
        if (![.23,.35,.5,.65,.77].every(t=>ink(t,s.top-G*(.38-2.6*(t-.5)**2))) ||
            ![.15,.29,.41,.56,.68].every(t=>ink(t,ys[3]+G*(.49-3*(t-.42)**2))) ||
            [.11,.89].some(t=>ink(t,s.top-.38*G) || ink(t,ys[3]+.49*G))) continue;
        for (const n of a.notes) n._start=true;
        for (const n of b.notes) n._stop=true;
      }
    }
  }
  // 사진 전체 대신 흔들린 TAB 한 단만 다른 배율에서 다시 판독한다.
  // 이미 읽은 마디선·박자표는 고정한다. 검산을 통과한 기호만 원래 좌표로 돌려준다.
  function retryStaff(canvas,staff,bars,readers,tuning,repairs,model) {
    const g=staff.gap;
    if (!readers.photoCanvases.has(canvas) || staff.lines.length!==6 || g<10 || g>24 || !bars.length) return;
    const needed=Math.max(2,Math.ceil(bars.length/2));
    if (bars.filter(b=>repairs.has(b) || b._fit===1).length<needed) return;
    const strong=bars.filter(b=>repairs.has(b)).length>=needed;
    const inferred=b=>b.beats.some(bt=>bt.notes.some(n=>n.fromStem));
    const incomplete=b=>!b._fit && b.at?.raw>0 && b.at.raw!==16;
    // 프렛의 일부가 잘리면 붙임줄 양쪽의 같은 화음이 서로 다른 프렛으로
    // 읽혀 해머링으로 판정된다. 이때 두 마디를 한 쌍으로만 재검사한다.
    const linked=new Map();
    if (strong) for(let i=1;i<bars.length;i++) {
      const first=bars[i-1],second=bars[i];
      if (repairs.has(first) || repairs.has(second) || linked.has(i-1) ||
          inferred(first) || inferred(second)) continue;
      const a=first.beats.at(-1),b=second.beats[0];
      if (a?.notes.length!==2 || b?.notes.length!==2 || !a.src || !b.src ||
          !a.notes.every(n=>n.hopoOrigin && !n.hopoDest &&
            b.notes.some(v=>v.string===n.string && v.hopoDest && !v.hopoOrigin)) ||
          first.beats.slice(0,-1).concat(second.beats.slice(1)).some(bt=>
            bt.notes.some(n=>n.hopoOrigin || n.hopoDest))) continue;
      const glyph=(bt,n)=>model.digits.find(d=>!d.ignored && !d.reject &&
        Math.abs(d.x-bt.src.x)<.22*g && Math.abs(d.y-staff.lines[5-n.string]?.y)<.22*g);
      if (!a.notes.every(n=>glyph(a,n)?.narrow1) ||
          !b.notes.every(n=>glyph(b,n)?.agree)) continue;
      linked.set(i-1,i); linked.set(i,i-1);
    }
    const pending=bars.map((b,i)=>i).filter(i=>{
      const b=bars[i];
      return !repairs.has(b) && b._x && b.beats.length>=2 &&
        ((strong && !inferred(b)) || incomplete(b)) &&
        !b.beats.some(bt=>bt.lyric || bt.chord || bt.grace || bt.notes.some(n=>n.dead || (!linked.has(i) && (n.hopoOrigin || n.hopoDest)))) &&
        !model.digits.some(d=>d.x>b._x[0] && d.x<b._x[1] && d.y>=staff.top-g*.3 && d.y<=staff.bot+g*.3 &&
          (d.verified || d.learned || d.taught || d.ai || d.vec || d.voted));
    });
    // 한 단에서 여러 마디의 기둥과 길이를 원래 해상도에서 확인한 경우에만 재검사한다.
    if (!pending.length) return;
    const repeats=pending.some(i=>inferred(bars[i]));
    const top=Math.max(0,Math.floor(staff.top-5*g)), ht=Math.min(canvas.height,Math.ceil(staff.bot+5*g))-top;
    const strip=document.createElement('canvas');
    try {
      for (const gap of [g===18?16:18, repeats && g!==18 && g!==16 ? 16 : g===19?17:19]) {
        const scale=gap/g;
        if (canvas.width*scale>4400 || canvas.width*ht*scale*scale>1750000) continue;
        strip.width=Math.round(canvas.width*scale);strip.height=Math.round(ht*scale);
        const ctx=strip.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(canvas,0,top,canvas.width,ht,0,0,strip.width,strip.height);
        const m=root.ScoreV4.analyze(strip,{photo:true,first:false});
        const sx=strip.width/canvas.width,sy=strip.height/ht;
        const s=m.staves.find(o=>o.lines.length===6 && Math.abs(o.top-(staff.top-top)*sy)<gap*.27 &&
          Math.abs(o.bot-(staff.bot-top)*sy)<gap*.27);
        if (!s) continue;
        m.staves=[s];s.partHead=bars[0]._x[0]*sx;
        s.partEdges=[s.partHead,...bars.map(b=>b._x[1]*sx)];
        readers.photoCanvases.add(strip);
        readers.fretPairs(m,strip);
        const tab=toTab([m],{timeSig:[4,4],lyrics:false});
        if (tab.bars.length!==bars.length) continue;
        tab.bars.forEach((b,i)=>b._x=bars[i]._x.map(x=>x*sx));
        const trial=new Map();
        partRhythm(strip,s,tab.bars,16,{bars:0,fit:0,changed:0,miss:0,rest3:0},
          {leadRhythm:readers.leadRhythm,repeatChord:readers.repeatChord},tuning,trial,m);
        // 원래의 연주 표시는 양쪽 길이가 맞고, 다시 읽은 두 줄의 붙임줄이
        // 모두 같은 프렛을 이으며 뒷마디 첫 화음과도 일치할 때만 교체한다.
        const confirmed=new Set();
        for(const [i,j] of linked) {
          if (j<i || !pending.includes(i) || !pending.includes(j)) continue;
          const a=trial.get(tab.bars[i]), b=trial.get(tab.bars[j]);
          if (![a,b].every(seq=>seq && seq.reduce((n,bt)=>n+bt.units,0)===16)) continue;
          const end=a.at(-1).notes,start=b[0].notes;
          if (end.length===2 && start.length===2 && end.every(n=>n._start &&
              start.some(v=>v._stop && v.string===n.string && v.fret===n.fret) &&
              bars[j].beats[0].notes.some(v=>v.string===n.string && v.fret===n.fret))) {
            confirmed.add(i); confirmed.add(j);
          }
        }
        for (const i of pending) {
          if (linked.has(i) && !confirmed.has(i)) continue;
          const b=bars[i],beats=trial.get(tab.bars[i]);
          if (!beats || repairs.has(b) || beats.reduce((n,a)=>n+a.units,0)!==16) continue;
          // 기둥에서 추측한 반복 화음은 첫 화음, 끝이 잘린 마디는 마지막 실음을 대조한다.
          if (inferred(b) || !strong) {
            const anchor=seq=>seq.filter(bt=>bt.notes.length).at(inferred(b)?0:-1);
            const old=anchor(b.beats), next=anchor(beats);
            if (!old || !next || old.notes.length!==next.notes.length ||
                old.notes.some(n=>n.fromStem || !next.notes.some(v=>v.string===n.string && v.fret===n.fret))) continue;
            if (inferred(b) && (old.notes.length<2 || !beats.some(bt=>bt.notes.some(n=>n.tieOrigin)))) continue;
          }
          for(const a of beats) if(a.src) a.src={...a.src,x:a.src.x/sx,g,low:staff.bot,mi:b.at.page};
          repairs.set(b,beats);
          b.rechecked=gap;
        }
        // 한쪽 마디만 새로 읽어도 양쪽 끝음이 일치해야 경계의 붙임줄을 잇는다.
        const at=(map,seq,i,last)=>map.get(seq[i])?.at(last?-1:0);
        const same=(a,b)=>a && b && a.string===b.string && a.fret===b.fret && !a.dead && !b.dead;
        for (let i=1;i<bars.length;i++) {
          if (!bars[i-1].rechecked && !bars[i].rechecked) continue;
          const a=at(trial,tab.bars,i-1,true),b=at(trial,tab.bars,i,false);
          const l=at(repairs,bars,i-1,true),r=at(repairs,bars,i,false);
          if (!l || !r || !a || !b || r.grace || b.grace) continue;
          for(const u of a.notes) if (u._start && b.notes.some(v=>v._stop && same(u,v))) {
            const left=l.notes.find(v=>same(v,u)),right=r.notes.find(v=>same(v,u));
            if(left && right) {left._start=true;right._stop=true;}
          }
        }
        if(pending.every(i=>repairs.has(bars[i])))break;
      }
    } finally {strip.width=strip.height=1;}
  }
  // 인쇄 번호와 마디선이 함께 검증된 6선 PDF. 마디의 실제 기둥·빔을 다시 확인한다.
  function printedRhythm(tab, canvases) {
    if(tab.tuning?.length!==6 || !tab.bars.length)return;
    const size=16*tab.timeSig[0]/tab.timeSig[1], report=tab.report;
    const numbered=tab.bars.every((b,i)=>b.at?.printed===i+1);
    if(numbered)report.numberedBars=tab.bars.length;
    if(size!==16)return;
    for(const [bi,bar] of tab.bars.entries()){
      const at=bar.at, beats=bar.beats;
      if(!at?.printed || at.gap<13 || !canvases[at.page] || !beats.length)continue;
      const g=at.gap, x0=Math.floor(at.left), y0=Math.floor(at.top-g), w=Math.ceil(at.edge-x0), h=Math.ceil(11*g);
      if(!(w>4*g && w<150*g))continue;
      let data;
      try{data=canvases[at.page].getContext('2d').getImageData(x0,y0,w,h).data;}catch(_){continue;}
      const ink=(x,y)=>{
        const dx=Math.round(x)-x0,dy=Math.round(y)-y0,k=(dy*w+dx)*4;
        return dx>=0&&dx<w&&dy>=0&&dy<h&&data[k+3]>125&&data[k+1]<150;
      };
      const top=at.top, low=beats.find(t=>t.src?.low)?.src.low;
      const patch=(x,y,rx=.07,ry=.07)=>{
        for(let j=Math.round(y-ry*g);j<=y+ry*g;j++)for(let k=Math.round(x-rx*g);k<=x+rx*g;k++)if(ink(k,j))return true;
        return false;
      };
      const vertical=(x,a,b)=>{
        for(let u=Math.round(x-.12*g);u<=x+.12*g;u++){
          let n=0;for(let j=Math.round(a);j<=b;j++)if(ink(u,j))n++;
          if(n>(b-a)*.82)return u;
        }
        return null;
      };
      const pitch=(string,fret)=>({string,fret,pitch:tab.tuning[string]+fret});
      const setSolfa=bt=>{if(report.solfa)bt.solfa=solfa(bt.notes[0].pitch,tab.key);};
      const held=(prev,x,units)=>{
        const notes=prev.notes.map(n=>{n.tieOrigin=true;return {...pitch(n.string,n.fret),tieDest:true,tied:true,fromStem:true};});
        return {notes,units,rest:false,src:{...prev.src,x}};
      };
      // 온쉼표로 대체된 자리에서 원 둘레와 안쪽 숫자 7의 윗획·사선·빈칸을 따로 검사.
      if(beats.length===1 && beats[0].rest && report.unreadBars?.includes(at.printed)){
        const found=[];
        for(let line=0;line<6;line++){
          const y=top+line*g;
          for(let x=x0+Math.ceil(g);x<at.edge-g;x++){
            // 테두리가 번질 때 획은 넓게 찾되 숫자 속 빈칸은 중심에서만 본다.
            const dot=(a,b)=>patch(x+a*g,y+b*g,.073,.078);
            const open=(a,b)=>!patch(x+a*g,y+b*g,.053,.053);
            if(!dot(0,-.55)||!dot(0,.50)||!dot(-.51,-.16)||!dot(.52,.14))continue;
            if(![-1,1].every(k=>dot(k*.4,-.38)&&dot(k*.4,.33)) || !dot(-.16,-.33)||!dot(.18,-.33)||
               !dot(.10,-.14)||!dot(-.06,.20)||!dot(-.09,.34)||!open(-.26,.15)||!open(.24,.20)||!open(-.22,-.15))continue;
            found.push({x,string:5-line});x+=g;
          }
        }
        if(found.length===1){
          const {x,string}=found[0];
          const bt={units:16,notes:[pitch(string,7)],src:{x,g,mi:at.page,circled:true},rest:false};
          if(beats[0].chord)bt.chord=beats[0].chord;
          setSolfa(bt);beats[0]=bt;
          report.unreadBars=report.unreadBars.filter(n=>n!==at.printed);
          report.restBars--; (report.circledFrets ||= []).push(bi+1);
        }
        continue;
      }
      if(!Number.isFinite(low) || low<top+6.6*g || low>top+8.6*g)continue;
      // 빔의 끄트머리나 괄호를 가짜 붙임줄 기둥으로 더해 마디 전체가 반으로 줄어든 경우.
      const raw=at.review?.before;
      if(at.raw>size && raw?.length===beats.length){
        const remove=beats.map(t=>t.notes.length && t.notes.every(n=>n.fromStem) && t.src &&
          vertical(t.src.x,low-1.65*g,low-.35*g)==null);
        if(remove.some(Boolean) && raw.reduce((n,u,i)=>n+(remove[i]?0:u),0)===size){
          for(let j=beats.length-1;j>=0;j--){
            if(remove[j]){
              if(j>0)for(const n of beats[j-1].notes)if(!beats[j+1]?.notes.some(o=>o.tieDest&&o.string===n.string&&o.fret===n.fret))delete n.tieOrigin;
              beats.splice(j,1);
            }else beats[j].units=raw[j];
          }
          (report.removedFalseStems ||= []).push(bi+1);
        }
      }
      // 음표가 줄 위에 남아 있는데 긴 공백을 쉼표로 메운 경우, 짧은 기둥과 모든 음의 붙임줄을 확인한다.
      const arc=(t,x)=>t.notes.length && t.notes.every(n=>{
        const y=top+(5-n.string)*g, start=t.src.x;
        return [1,-1].some(dir=>[.36,.55,.74].every((q,j)=>patch(start+(x-start)*q,y+dir*g*(j===1 ? .46 : .3),.13,.16)));
      });
      if(at.raw===8 && at.timed===at.n && raw?.length===at.n && raw.every(u=>u<=2)){
        const notes=beats.filter(t=>t.notes.length);
        if(notes.length===at.n && notes.every(t=>t.src && !t.notes.some(n=>n.dead||n.fromStem)) && beats.at(-1).rest){
          const last=notes.at(-1),step=(last.src.x-notes[0].src.x)/(4-raw.at(-1)/2);
          const x=vertical(last.src.x+step,low-.88*g,low-.1*g);
          if(x && step>g && step<4*g && !ink(x,low-1.42*g) && arc(last,x)){
            notes.forEach((t,j)=>t.units=raw[j]);
            bar.beats=[...notes,held(last,x,8)];
            (report.shortTies ||= []).push({bar:bi+1,x,writtenUnits:8,units:8});
            continue;
          }
        }
      }
      // 11의 가는 두 획이 한쪽만 읽히거나 빈 기둥으로 잡힌 경우. 아래 중앙 기둥까지 확인.
      if(at.raw===12 && beats.every(t=>t.notes.length===1 && t.src)){
        for(const [i,t] of beats.entries()){
          const n=t.notes[0];
          if(!(n.fret===1 || n.fromStem))continue;
          const x=vertical(t.src.x+(n.fret===1 ? .29 : 0)*g,low-1.58*g,low-.33*g);
          if(!x)continue;
          for(let l=0;l<6;l++){
            const y=top+l*g;
            if(![-1,1].every(d=>vertical(x+d*.26*g,y-.31*g,y+.29*g)!=null &&
              patch(x+d*.26*g-.14*g,y-.23*g,.09,.07) && !patch(x+d*.26*g+.17*g,y+.21*g,.04,.05)) ||
              patch(x,y-.12*g,.04,.04) || patch(x,y+.2*g,.04,.04) || patch(x-.57*g,y+.21*g) || patch(x+.57*g,y+.21*g))continue;
            if(n.fromStem){
              const prev=(i?beats[i-1]:tab.bars[bi-1]?.beats.at(-1));
              for(const p of prev?.notes||[])if(p.string===n.string&&p.fret===n.fret)delete p.tieOrigin;
            }
            t.notes=[pitch(5-l,11)];t.src.x=x;setSolfa(t);break;
          }
        }
      }
      // 괄호 속 앞 음이 짧은 점 기둥이고 다음 음까지 긴 호로 이어질 때.
      const short=x=>vertical(x,low-.85*g,low-.24*g)!=null && !patch(x,low-1.4*g,.08,.12);
      const compactArc=(t,x)=>{
        const y=top+(5-t.notes[0].string)*g;
        return [1,-1].some(d=>[.50,.63,.74].every(q=>patch(t.src.x+(x-t.src.x)*q,y+d*.39*g,.12,.13)));
      };
      if(at.raw===8 && beats.length===2 && beats.every(t=>t.notes.length===1&&t.src&&t.units===4)){
        const [a,b]=beats,n=a.notes[0],m=b.notes[0],x=a.src.x,z=b.src.x;
        if(n.paren&&n.tieDest&&m.fret===n.fret&&m.string===n.string&&short(x)&&patch(x+.44*g,low-.39*g,.09,.09)&&arc(a,z)){
          a.units=12;n.tieOrigin=m.tieDest=m.tied=true;delete b.solfa;continue;
        }
        // 벤딩 중간 기둥과 마지막 괄호 속 두 자리 프렛이 모두 이어진 경우.
        const mid=vertical((x+z)/2-.20*g,low-1.55*g,low-.3*g);
        if(mid && m.paren && m.string===n.string && n.fret>=10 && n.fret%10===m.fret &&
           short(z-.28*g) && compactArc(a,mid)){
          const y=top+(5-n.string)*g;
          if([-.26,.2].every(d=>patch(z-.53*g,y+d*g,.1,.08)) && patch(mid+.79*g,y+.40*g,.13,.1)){
            bar.beats=[a,held(a,mid,4),held(a,z,8)];bar.beats[1].notes[0].tieOrigin=true;continue;
          }
        }
      }
      // 한 쌍의 8분음표 뒤 짧은 기둥의 원 안 숫자. 기둥 간격과 원의 크기·내부 획을 모두 검사한다.
      if(at.raw<16 && beats.length>=3 && beats.length<=5 && beats[0].src && beats[1].src && beats.at(-1).src){
        const start=beats[0],second=beats[1],last=beats.at(-1),step=(last.src.x-start.src.x)/7;
        const x=vertical(start.src.x+2*step-.08*g,low-.88*g,low-.15*g);
        const z=vertical(last.src.x-step-.08*g,low-1.54*g,low-.35*g);
        if(step>1.7*g && step<3*g && x && z && short(x) && Math.abs(second.src.x-start.src.x-step)<.18*g &&
           beats.slice(2,-1).every(t=>t.rest || t.src && Math.min(Math.abs(t.src.x-x),Math.abs(t.src.x-z))<.5*g) &&
           patch(x-1.5*step,low-.16*g,.1,.2) && patch(z+step/2,low-.16*g,.12,.2)){
          for(let l=0;l<6;l++){
            const y=top+l*g,dot=(u,v)=>patch(x+u*g,y+v*g,.082,.08);
            const circle=r=>[1,-1].every(k=>dot(k*r,.14)&&dot(k*r,-.2)&&dot(k*r*.71,-r*.71)&&dot(k*r*.71,r*.66));
            let f;
            if(circle(.54)&&dot(.12,-.33)&&dot(-.10,.2)&&!dot(-.26,-.18)&&!patch(x+.18*g,y+.14*g,.04,.04))f=7;
            else if(circle(.83)&&[-.27,-.12,.12,.25].every(j=>dot(-.26,j))){
              if(dot(.48,-.26)&&dot(.12,-.31)&&dot(.13,.23)&&dot(.40,.31)&&!dot(.46,.12))f=12;
              else if(dot(.06,-.39)&&dot(.41,-.36)&&dot(.2,.25)&&!dot(.06,-.18)&&!dot(.44,.24))f=17;
            }
            if(!f)continue;
            const t={notes:[pitch(5-l,f)],units:8,src:{...start.src,x,circled:true},rest:false};
            if(!arc(t,z))continue;
            const chord=beats.slice(2,-1).find(q=>q.chord)?.chord;
            if(chord)t.chord=chord;
            setSolfa(t);start.units=second.units=last.units=2;
            bar.beats=[start,second,t,held(t,z,2),last];
            (report.circledFrets ||= []).push(bi+1);break;
          }
          if(bar.beats!==beats)continue;
        }
      }
      if(at.raw===12 && beats.length===6 && beats.at(-1).units===4 && beats.every(t=>t.src && t.notes.length===1)){
        const last=beats.at(-1),x=last.src.x-.13*g,y=top+(5-last.notes[0].string)*g;
        if(short(x) && [1,-1].every(d=>patch(x+.81*d*g,y+.16*g,.12,.1)&&patch(x+.6*d*g,y-.61*g,.12,.12))){
          last.units=8;
          const pen=beats.at(-2),pn=pen.notes[0],px=vertical(pen.src.x,low-1.54*g,low-.46*g);
          if(px && pn.fret===18 && pn.tieDest && pn.string===last.notes[0].string &&
             x-px>1.2*g && x-px<1.6*g && patch(px+.39*g,y-.34*g) && patch(px+.25*g,y+.21*g) &&
             !patch(px+.1*g,y+.20*g,.04,.06) && !patch(px+.28*g,y-.29*g,.035,.045)){
            delete beats.at(-3).notes[0].tieOrigin;pen.notes=[pitch(pn.string,17)];setSolfa(pen);
          }
          // 앞 마디에서 넘어온 괄호 속 음은 같은 줄의 앞 10번대 프렛과 왼쪽 1의 세로획을 대조.
          const prev=tab.bars[bi-1]?.beats.at(-1)?.notes[0];
          if(prev && prev.fret>=10 && prev.fret<20 && beats.slice(0,2).every(t=>{
            const n=t.notes[0],y=top+(5-n.string)*g;
            return n.paren && n.string===prev.string && n.fret+10===prev.fret &&
              vertical(t.src.x-.51*g,y-.26*g,y+.21*g)!=null;
          })){
            for(const t of beats.slice(0,3))if(t.notes[0].string===prev.string && t.notes[0].fret+10===prev.fret){
              Object.assign(t.notes[0],pitch(prev.string,prev.fret));if(!t.notes[0].tieDest)setSolfa(t);
            }
          }
          (report.circledFrets ||= []).push(bi+1);
        }
      }
      // 짧은 호와 빈 기둥이 모두 선명하고 앞뒤 기둥 간격에 맞는 경우만 이은음 추가.
      if(at.raw===12 && beats.every(t=>t.src && t.notes.length===1) && beats.reduce((u,t)=>u+t.units,0)===12){
        for(let i=0;i<beats.length-1;i++){
          const a=beats[i],b=beats[i+1],step=(b.src.x-a.src.x)/3;
          if(a.notes[0].string===5 || a.units!==2 || step<1.9*g || step>3.2*g)continue;
          const x=vertical(a.src.x+step-.06*g,low-1.5*g,low-.24*g);
          if(x && compactArc(a,x)){
            beats.splice(i+1,0,held(a,x,4));break;
          }
        }
      }
      // 아주 좁은 빔에서는 10번대 프렛의 1이 옆 숫자와 붙는다. 기둥을 중심으로
      // 두 자리의 획을 독립적으로 대조한다. 연속 기둥과 실제 빔을 먼저 확인한 경우만 사용한다.
      const stems=[];
      const checkPairs=beats.some(t=>t.notes.some(n=>n.slide || n.fret>=10));
      if(canvases[at.page]._guitarRows && (at.raw!==size || checkPairs) && at.raw>=8 && (!beats.some(t=>t.triplet)||beats.some(t=>t.triplet&&t.notes.some(n=>n.fromStem)))){
        for(let x=x0+Math.round(g);x<at.edge-.7*g;x++){
          let hit=0;
          for(let y=Math.round(low-1.47*g);y<low-.46*g;y++)if(ink(x,y))hit++;
          if(hit<.87*g)continue;
          const a=stems.at(-1);
          if(a && x-a.end<.17*g){a.end=x;a.x=(a.start+x)/2;}
          else stems.push({start:x,end:x,x});
        }
      }
      const xs=stems.map(t=>t.x);
      // 숫자 획을 작은 격자에서 비교한다. 타브 가로선과 접하는 한가운데는 제외한다.
      const forms=[
        '0eeeeeee0/ee00000ee/ee00000ee/ee00000ee/ee00000ee/ee00000ee/ee00000ee/ee00000ee/0eeeeeee0',
        '0000ee000/00eeee000/eee0ee000/0000ee000/0000ee000/0000ee000/0000ee000/0000ee000/0000ee000',
        '0eeeeeee0/ee00000ee/e000000ee/0000000ee/00000eee0/0000ee000/00eee0000/0ee000000/eeeeeeeee',
        '0eeeeeee0/ee00000ee/0000000ee/00000eee0/0000eeee0/0000000ee/0000000ee/ee00000ee/0eeeeeee0',
        '00000ee00/0000eee00/000eeee00/00ee0ee00/0ee00ee00/ee000ee00/eeeeeeeee/00000ee00/00000ee00',
        '0eeeeeeee/0ee000000/0ee000000/ee0eeeee0/ee00000ee/0000000ee/0000000ee/ee00000ee/0eeeeeee0',
        '00eeeeee0/0ee0000ee/ee0000000/eeeeeeee0/ee00000ee/ee00000ee/ee00000ee/0ee0000ee/00eeeeee0',
        'eeeeeeeee/0000000ee/000000ee0/00000ee00/0000ee000/000ee0000/000ee0000/00ee00000/00ee00000',
        '00eeeee00/0ee0000ee/0ee0000ee/00eeeee00/0ee0000ee/ee00000ee/ee00000ee/ee00000ee/00eeeee00',
        '0eeeeee00/ee00000ee/ee00000ee/ee00000ee/0eeeeeeee/0000000ee/0000000ee/ee0000ee0/0eeeeee00'
      ];
      const teen=(x,l)=>{
        const y=top+l*g;
        if(!vertical(x-.26*g,y-.29*g,y+.30*g))return;
        let best=0,digit=-1;
        for(let dy=-.12;dy<=.1;dy+=.045)for(let dx=.18;dx<=.38;dx+=.042){
          let dots=0;
          const a=[];
          for(let j=0;j<9;j++){
            if(j===4)continue;
            for(let i=0;i<9;i++){
              const on=ink(x+g*(dx+(i-4)*.054),y+g*(dy+(j-4)*.092));
              if(on)dots++;
              a.push(on?1:0);
            }
          }
          if(dots<9||dots>49)continue;
          for(let n=0;n<forms.length;n++){
            let k=0,total=0,match=0;
            for(let j=0;j<9;j++)if(j!==4)for(let i=0;i<9;i++){
              if(forms[n][j*10+i]==='e'){total++;match+=a[k];}k++;
            }
            const score=2*match/(dots+total);
            if(score>best){best=score;digit=n;}
          }
        }
        // 윗획과 아랫획 사이에 왼쪽이 열렸는지로 5와 8을 구별한다.
        const width=(v,lo=.06,hi=.49)=>{
          let count=0;
          for(let j=Math.round(x+lo*g);j<=x+hi*g;j++)if(ink(j,y+v*g))count++;
          return count;
        };
        if([0,5,6,8].includes(digit) && [-.14,-.09,-.04,.02].some(v=>width(v)>.28*g)){
          digit=[.025,.07,.11].some(v=>!width(v,.055,.19)) ? 5 : 8;
        }
        if([1,4].includes(digit)){
          if([.04,.09,.135,.18].some(v=>width(v)>.34*g))digit=4;
          else if([.04,.09,.14,.19].every(v=>width(v)<.20*g)&&vertical(x+.23*g,y-.14*g,y+.25*g))digit=1;
        }
        return best>.76?{fret:10+digit,best}:null;
      };
      const readPair=x=>{
        const hits=[];
        for(let l=0;l<6;l++){
          const hit=teen(x,l);
          if(hit)hits.push({l,...hit});
        }
        if(hits.length!==1)return;
        const h=hits[0], t={notes:[pitch(5-h.l,h.fret)],units:1,rest:false,src:{mi:at.page,g,x,low,compactPair:true}};
        setSolfa(t);return t;
      };
      const eq=(v,r)=>Math.abs(v-r)<.2*g;
      const spans=(a,b,n)=>{
        if(b-a<.55*g||b-a>3.7*g)return false;
        // 기둥 중간에 검은 빔이 몇 줄 지나가는지 빈 공간을 포함해 센다.
        let bands=0,len=0;
        for(let y=Math.round(low-1.05*g);y<=low+.18*g;y++){
          if([.32,.5,.68].every(q=>ink(a+q*(b-a),y)))len++;
          else {if(len>=g*.16)bands++;len=0;}
        }
        return bands+(len>=g*.16?1:0)===n;
      };
      const stepOK=(a,b)=>b-a>.59*g&&b-a<1.18*g;
      const compact=(a,b,c)=>stepOK(a,b)&&stepOK(b,c)&&Math.abs(b-a-(c-b))<.27*g&&spans(a,b,2)&&spans(b,c,2);
      const bracket=(a,b,c)=>compact(a,b,c) &&
        [a,c].every(x=>patch(x,low+.76*g,.14,.24)&&patch(x,low+1.03*g,.14,.21)) &&
        [.67,1.08,1.4].every(d=>patch(b,low+d*g,.19,.2));
      const commit=list=>{
        // 별도 코드와 가사의 원래 가로 위치를 유지한다.
        for(const t of beats)if(!list.includes(t) && t.src && (t.chord||t.lyric)){
          const q=list.filter(v=>v.src).sort((a,b)=>Math.abs(a.src.x-t.src.x)-Math.abs(b.src.x-t.src.x))[0];
          if(q){if(t.chord&&!q.chord)q.chord=t.chord;if(t.lyric&&!q.lyric)q.lyric=t.lyric;}
        }
        bar.beats=list;
        (report.captureRepairs ||= []).push(bi+1);
        if(list.some(q=>q.triplet) && !report.tripletBars?.includes(bi+1))(report.tripletBars ||= []).push(bi+1);
      };
      // 마디 합이 맞아도 세로 기둥이 낮은 줄의 1로 섞이거나 17이 7로 읽힐 수 있다.
      // 인접한 네 기둥이 실제 16분 빔으로 연결되고 원래 자리에 두 자리 숫자가
      // 한 줄에서만 확인될 때만 음을 교체한다. 프렛과 관계없는 박·가사·코드는 보존한다.
      if(checkPairs && xs.length===beats.length && xs.length>=12 && at.raw===size){
        for(let j=0;j+3<xs.length;j++){
          if(![0,1,2].every(k=>spans(xs[j+k],xs[j+k+1],2)))continue;
          const group=beats.slice(j,j+4);
          if(!group.every((t,k)=>t.units===1 && !t.triplet && !t.rest && t.src &&
              Math.abs(t.src.x-xs[j+k])<.45*g && t.notes.length &&
              t.notes.every(n=>!n.dead && !n.tieDest && !n.fromStem)))continue;
          const pairs=xs.slice(j,j+4).map(readPair);
          if(!pairs.every(Boolean))continue;
          for(let k=0;k<4;k++){
            const q=pairs[k].notes[0], t=group[k];
            const match=t.notes.find(n=>n.string===q.string && (n.fret===q.fret || n.fret===q.fret%10));
            if(!match || !t.notes.every(n=>n===match || (n.fret===1 && n.string<match.string && !n.tieOrigin)))continue;
            if(match.fret!==q.fret || t.notes.length>1){
              Object.assign(match,q); t.notes=[match]; setSolfa(t);
              (report.pairRepairs ||= []).push({bar:bi+1,beat:j+k+1});
            }
            t.src.x=xs[j+k];
          }
          j+=3;
        }
      }
      // 겹음 두 줄에서 동시에 빠진 십의 자리. 같은 운지가 반복되고
      // 각 줄의 숫자 두 개와 아래 기둥이 모두 일치해야 한다.
      if(xs.length>=3 && beats.some(t=>t.notes.some(n=>n.slide===8))){
        const chords=[];
        for(const t of beats){
          if(t.notes.length!==2 || !t.src || t.notes.some(n=>n.dead || n.fret>=10))continue;
          const x=xs.find(x=>Math.abs(x-t.src.x)<.42*g);
          if(!x || !t.notes.every(n=>teen(x,5-n.string)?.fret===10+n.fret))continue;
          chords.push({t,x});
        }
        if(chords.length>=3 && chords.length===beats.filter(t=>!t.rest).length &&
          chords.every(({t})=>t.notes.every(n=>chords[0].t.notes.some(m=>m.fret===n.fret && m.string===n.string)))){
          for(const {t,x} of chords){
            t.src.x=x;
            for(const n of t.notes)Object.assign(n,pitch(n.string,n.fret+10));
            setSolfa(t);
          }
          (report.chordRepairs ||= []).push(bi+1);
        }
      }
      // 세 기둥 아래의 3과 괄호를 직접 확인한다. 여러 음이 한 화음으로 뭉친 경우도 포함.
      const bundles=[];
      for(let j=0;j+2<xs.length;j++){
        const a=xs.slice(j,j+3);
        if(!bracket(...a))continue;
        const notes=a.map(readPair);
        if(notes.every(Boolean) && notes.every(t=>t.notes[0].string===notes[0].notes[0].string)){
          notes.forEach(t=>t.triplet=true);bundles.push({j,notes});
        }
        j+=2;
      }
      const readOne=(x,u)=>{
        const t=beats.find(t=>t.src && Math.abs(t.src.x-x)<g*.46 && t.notes.length===1 &&
          t.notes[0].fret>=10 && !t.notes[0].fromStem && !t.notes[0].tieDest);
        const q=t||readPair(x);if(q)return {...q,units:u};
      };
      if(bundles.length){
        const table=new Map(bundles.map(v=>[v.j,v.notes]));
        const rs=beats.filter(t=>t.rest);
        // 16분 빔이 끝난 후 단독 기둥과 쉼표를 반복하는 빠른 구절.
        if(rs.length && rs.every(t=>t.units===1) && xs.length+rs.length-bundles.length===size){
          const list=[];let k=0;
          for(let j=0;j<xs.length;j++){
            if(table.has(j)){list.push(...table.get(j));j+=2;continue;}
            const one=readOne(xs[j],1); if(!one)break;
            list.push(one);
            if(k<rs.length && (j===xs.length-1 || xs[j+1]-xs[j]>2.4*g))list.push(rs[k++]);
          }
          if(k===rs.length && list.length===xs.length+k){commit(list);continue;}
        }
        // 한 빔의 8분음표 사이에 들어간 16분 셋잇단음표 한 묶음.
        if(!rs.length && bundles.length===1 && (xs.length-2)*2===size){
          const list=[];
          for(let j=0;j<xs.length;j++){
            if(table.has(j)){list.push(...table.get(j));j+=2;continue;}
            const x=xs[j],p=list.at(-1);
            let q=readOne(x,2);
            if(!q && p && !p.triplet && compactArc(p,x))q=held({...p,notes:p.notes.map(n=>({...n}))},x,2);
            if(!q)break;
            list.push(q);
          }
          if(list.length===xs.length){
            for(let j=1;j<list.length;j++)if(list[j].notes[0].fromStem)list[j-1].notes[0].tieOrigin=true;
            commit(list);continue;
          }
        }
      }
      // 연속한 두 줄 빔과 뒤의 4분음표·4분쉼표. 작은 숫자들이 겹쳐 빈 기둥이 된 경우.
      if(xs.length===9 && beats.at(-1).rest && beats.at(-1).units===4 && !bundles.length &&
          [0,4].every(j=>compact(...xs.slice(j,j+3))&&spans(xs[j+2],xs[j+3],2)) &&
          !spans(xs[3],xs[4],2) && !spans(xs[7],xs[8],2)){
        const list=xs.map((x,i)=>readOne(x,i===8?4:1));
        if(list.every(Boolean)){commit([...list,beats.at(-1)]);continue;}
      }
      // 11의 양쪽 세로획이 이전 마디의 이은음으로 분류된 경우.
      if(xs.length===5 && at.raw<=12 && beats.at(-1).units===4 &&
         eq(xs[2]-xs[1],2*(xs[1]-xs[0])) && eq(xs[3]-xs[2],xs[1]-xs[0]) && eq(xs[4]-xs[3],2*(xs[1]-xs[0]))){
        const a=readPair(xs[0]),b=readPair(xs[1]),q=readOne(xs[2],2),end=readOne(xs[4],4);
        if(a?.notes[0].fret===11 && b?.notes[0].fret===11 && q && end && compactArc(q,xs[3])){
          a.units=2;b.units=4;
          if(beats[0].notes[0]?.fromStem)for(const n of tab.bars[bi-1]?.beats.at(-1)?.notes||[])
            if(n.string===beats[0].notes[0].string && n.fret===beats[0].notes[0].fret)delete n.tieOrigin;
          commit([a,b,q,held(q,xs[3],4),end]);continue;
        }
      }
      // 첫 음이 벤딩된 뒤 짧은 기둥 두 개와 괄호 속 같은 프렛이 보이는 경우.
      if(at.raw===8 && beats.length===2 && xs.length===2 && beats[1].notes[0]?.paren){
        const [a,b]=beats,n=a.notes[0],m=b.notes[0],x=b.src?.x-.13*g;
        if(n && n.string===m.string && n.fret===m.fret && short(x) && eq(x-xs[1],xs[1]-xs[0]) && compactArc(a,xs[1])){
          const middle=held(a,xs[1],4);middle.notes[0].tieOrigin=true;
          const last=held(a,x,8);delete last.notes[0].tieOrigin;
          commit([a,middle,last]);continue;
        }
      }
      // 8분 붙임음 다음의 세 기둥. 아래로 휜 호를 옆 줄의 화음으로 잘못 읽었을 때.
      if(xs.length>=6 && at.raw===15 && beats.length===xs.length-1){
        const j=xs.length-4,[a,b,c]=xs.slice(j),prev=beats[j-2],three=beats.slice(j-1,j+2);
        if(prev?.src && prev.notes.length===1 && bracket(a,b,c) && compactArc(prev,xs[j-1]) &&
            three.every((t,i)=>t.src&&eq(t.src.x,[a,b,c][i])) && three[0].notes.length===1 && three[2].notes.length===1 &&
            three[1].notes.length===2 && three[1].notes.some(t=>t.fret===4) &&
            three.every(q=>q.notes.some(t=>t.string===prev.notes[0].string)) && beats.at(-1).units===4 &&
            beats.slice(0,j-1).every(t=>t.units===2) && j===5){
          const trip=three.map(t=>({...t,triplet:true,units:1,notes:t.notes.filter(n=>n.string===prev.notes[0].string)}));
          trip.forEach(setSolfa);
          commit([...beats.slice(0,j-1),held(prev,xs[j-1],2),...trip,beats.at(-1)]);continue;
        }
      }
      // 괄호 안의 10번대 이은음, 빔 끝의 두 자리 프렛, 마지막 원의 짧은 기둥.
      if(xs.length===5 && at.raw===8 && beats.length===5 && beats[0].notes[0]?.paren &&
         beats[1].notes[0]?.paren && beats[3].notes[0]?.fret===18 && spans(xs[3],xs[4],2)){
        const q=readPair(xs[4]),str=beats[3].notes[0].string, y=top+(5-str)*g;
        const x=vertical(xs[4]*2-xs[3],low-.83*g,low-.24*g);
        if(x && short(x) && q?.notes[0].fret===17 && q.notes[0].string===str &&
           [1,-1].every(d=>patch(x+d*.81*g,y,.14,.12)&&patch(x+d*.57*g,y-.6*g,.14,.15)) &&
           vertical(x-.28*g,y-.29*g,y+.25*g) && patch(x+.26*g,y-.08*g,.08,.06) && patch(x+.26*g,y+.32*g,.09,.075) &&
           beats.slice(0,3).every(t=>t.notes[0]?.fret===8 && t.notes[0].string===str)){
          for(const t of beats.slice(0,3)){
            Object.assign(t.notes[0],pitch(str,18));if(!t.notes[0].tieDest)setSolfa(t);
          }
          delete beats[3].notes[0].tieOrigin;
          const last={units:8,notes:[pitch(str,18)],rest:false,src:{mi:at.page,g,x,low,circled:true}};
          setSolfa(last);commit([...beats.slice(0,4),q,last]);continue;
        }
      }

      // 실제 두 줄 빔, 세 기둥, 아래 양쪽 괄호와 중앙 숫자가 일치한 경우만 셋잇단음표.
      const group=(a,b,c)=>{
        const s=(c-a)/2;
        if(!(s>.55*g && s<1.6*g && Math.abs(b-a-s)<.17*g))return false;
        if(![a,b,c].every(x=>vertical(x,low-1.55*g,low-.62*g)!=null))return false;
        if(![a+s/2,b+s/2].every(x=>patch(x,low-.24*g,.08,.14)&&patch(x,low-.70*g,.08,.13)&&[.36,.4,.45,.5,.55,.60].some(d=>!ink(x,low-d*g))))return false;
        return [a,c].every(x=>patch(x,low+.73*g,.12,.17)&&patch(x,low+1.02*g,.12,.16)) &&
          [0.7,1.04,1.44].every(d=>patch(b,low+d*g,.20,.22));
      };
      // 7-8-7의 가운데 8과 끝 7이 한 숫자로 합쳐지고 아래의 호가 프렛이 된 경우.
      for(let j=2;j+2<beats.length;j++){
        const [prev,r,a,m,end]=beats.slice(j-2,j+3);
        if(!r.rest || !prev.src || !a.src || !m.src || !end.src || a.notes.length!==1 || a.notes[0].fret!==7 ||
          !m.notes.some(n=>n.fret===17) || prev.notes.length!==1 || prev.notes[0].fret!==8)continue;
        const first=a.src.x, step=(end.src.x-first)/3, x=first+step, z=x+step;
        const str=a.notes[0].string,y=top+(5-str)*g;
        if(prev.notes[0].string!==str || !group(first,x,z) || !arc(prev,(prev.src.x+first)/2))continue;
        if(![-.36,0,.34].every(d=>patch(x,y+d*g,.12,.08)) || !patch(z,y-.35*g,.17,.07) || !patch(z-.10*g,y+.25*g,.13,.08))continue;
        const trip=[a,...[8,7].map((fret,k)=>({units:1,notes:[pitch(str,fret)],rest:false,src:{...a.src,x:k?z:x}}))];
        trip.forEach(t=>{t.units=1;t.triplet=true;setSolfa(t);});
        beats.splice(j-1,3,held(prev,(prev.src.x+first)/2,2),...trip);
        (report.splitTriplet ||= []).push(bi+1);break;
      }
      for(let j=0;j+2<beats.length;j++){
        const three=beats.slice(j,j+3);
        if(three.every(t=>t.notes.length===1&&t.src&&!t.triplet&&t.units<=2) &&
           group(...three.map(t=>t.src.x))){
          for(const t of three){
            t.triplet=true;t.units=1;
            const n=t.notes[0],x=t.src.x,y=top+(5-n.string)*g;
            // 축소된 15의 두 번째 글자에서 윗가로획, 왼쪽 위와 오른쪽 아래 곡선, 안쪽 공백 확인.
            if(n.fret===11 && patch(x+.29*g,y-.34*g,.05,.05) && patch(x+.09*g,y-.22*g,.05,.05) &&
               patch(x+.31*g,y+.16*g,.05,.05) && patch(x+.12*g,y+.26*g,.05,.05) &&
               !patch(x+.27*g,y-.23*g,.04,.04) && !patch(x+.18*g,y+.13*g,.045,.045)){
              Object.assign(n,pitch(n.string,15));setSolfa(t);
            }else if(n.fret===11 && patch(x+.29*g,y-.23*g,.04,.06) && patch(x+.05*g,y-.34*g,.05,.06) &&
              !patch(x+.27*g,y+.20*g,.025,.04) && !patch(x+.1*g,y-.17*g,.04,.04)){
              const base=patch(x+.28*g,y+.34*g,.05,.05);
              if((base && patch(x+.08*g,y+.18*g,.04,.04)) ||
                (!base && patch(x+.155*g,y+.25*g,.055,.05) && patch(x+.29*g,y-.32*g,.04,.04))){
                Object.assign(n,pitch(n.string,base?12:17));setSolfa(t);
              }
            }
          }
          j+=2;
        }
      }

      const triplets=beats.filter(t=>t.triplet).length/3;
      if(!triplets)continue;
      (report.tripletBars ||= []).push(bi+1);
      if(raw?.length===beats.length && raw.reduce((a,b)=>a+b,0)-triplets===size)
        beats.forEach((bt,j)=>{if(!bt.triplet)bt.units=raw[j];});
      const missing=size+triplets-beats.reduce((n,t)=>n+t.units,0);
      if(missing===2){
        for(let j=1;j<beats.length;j++){
          const a=beats[j-1],b=beats[j];
          if(!b.triplet || a.triplet || a.units!==2 || !a.src || a.notes.length!==1)continue;
          const x=vertical((a.src.x+b.src.x)/2,low-1.5*g,low-.3*g);
          if(x && x-a.src.x>1.8*g && compactArc(a,x)){
            beats.splice(j,0,held(a,x,2));break;
          }
        }
      }
      // 가사가 없는 짧은 이은음 뒤에 4분쉼표가 있는 경우.
      const prev=beats.at(-2), before=beats.at(-3);
      if(missing===4 && beats.at(-1).rest && prev.src && before.src && prev.notes.length===1){
        const x=vertical(2*prev.src.x-before.src.x,low-1.52*g,low-.2*g);
        if(x && arc(prev,x)){
          beats.splice(beats.length-1,0,held(prev,x,4));
          (report.shortTies ||= []).push({bar:bi+1,x,writtenUnits:8,units:4});
        }
      }
    }
    printedGuitarEffects(tab,canvases);
    if(report.solfa)report.solfa=tab.bars.reduce((n,b)=>n+b.beats.filter(t=>t.solfa).length,0);
    tab.noteCount=report.notes=tab.bars.reduce((n,b)=>n+b.beats.reduce((k,t)=>k+t.notes.length,0),0);
  }

  // 영상 TAB의 1·7과 기둥은 슬라이드가 아니다. GP로 쓰기 전 인접한 두 프렛 사이를 확인한다.
  function printedGuitarEffects(tab,canvases){
    const report=tab.report;
    for(const [i,{at,beats}] of tab.bars.entries()){
      if(!at?.printed || at.gap<13 || !canvases[at.page]?._guitarRows ||
         !beats.some(t=>t.triplet || t.notes.some(n=>n.slide || n.fret>=10)))continue;
      const g=at.gap, top=at.top, left=Math.floor(at.left), y0=Math.max(0,Math.floor(top-3.7*g));
      const w=Math.ceil(at.edge-left),h=Math.ceil(top+5.6*g-y0);
      if(!(w>4*g && w<150*g))continue;
      let data;
      try{data=canvases[at.page].getContext('2d').getImageData(left,y0,w,h).data;}catch(_){continue;}
      const ink=(x,y)=>{
        x=Math.round(x)-left;y=Math.round(y)-y0;
        const j=(y*w+x)*4;
        return x>=0&&y>=0&&x<w&&y<h&&data[j+3]>125&&data[j+1]<150;
      };
      const count=(x,y,dx,dy)=>{
        let c=0;
        for(let u=Math.round(x-dx*g);u<=x+dx*g;u++)for(let v=Math.round(y-dy*g);v<=y+dy*g;v++)if(ink(u,v))c++;
        return c;
      };
      const noteY=n=>top+(5-n.string)*g;
      for(const [k,a] of beats.entries()){
        const b=beats[k+1],x=a.src?.x,z=b?.src?.x;
        if(!x || a.rest)continue;
        const n=a.notes[0],m=b?.notes[0];
        if(n && m && z && a.notes.length===1 && b.notes.length===1 && !n.dead && !m.dead){
          const mid=(x+z)/2, y=noteY(n), same=n.string===m.string;
          // 다음 숫자에 닿는 짧은 빗금은 음역 밖으로 나가는 슬라이드가 아니다.
          if(same && n.slide===8 && !n.tieOrigin && m.fret>n.fret && z-x<3*g &&
             count(mid,y-.22*g,.27,.15) && count(mid-.22*g,y+.18*g,.22,.15)){
            n.slide=1;
          }
          if(n.slide===1){
            const space=(z-x)/g-(n.fret>=10?.55:.3)-(m.fret>=10?.55:.3);
            const center=mid+((n.fret>=10?1:0)-(m.fret>=10?1:0))*.125*g;
            const clear=space>.28 && [-1,1].every(d=>!count(center,y+d*.21*g,Math.min(.23,space*.32),.115));
            if(!same || n.fret===m.fret || clear){
              delete n.slide;
              report.rejectedSlides=(report.rejectedSlides||0)+1;
            }
          }
          // H/P 글자와 같은 줄의 연결 호를 함께 확인. 표시 없는 일반 음은 그대로 둔다.
          if(same && !n.slide && !n.tieOrigin && !m.tieDest && n.fret!==m.fret &&
            z-x>.7*g && z-x<2.2*g && (a.triplet || a.units===1) &&
            count(mid,top-.96*g,.32,.33)>.065*g*g &&
            [-1,1].some(d=>count(mid,y+d*.77*g,.15,.32)>.012*g*g)){
            n.hopoOrigin=m.hopoDest=true;
          }
        }
        // 수직 화살표와 그 위 full 또는 ½ 표시를 확인한 경우만 벤딩으로 바꾼다.
        // 같은 음에 이어지는 짧은 기둥에 다시 피킹하지 않는다.
        if(!n || !a.notes.some(q=>q.slide===8) && !(a.notes.length===2 && n.fret>=10))continue;
        const q=a.notes.reduce((p,v)=>p.string<v.string?p:v);
        if(q.dead || q.string>4 || a.src.circled || q.fromStem)continue;
        const limit=Math.min(at.edge-2,z||x+7*g);
        for(let u=Math.round(x+1.1*g);u<limit;u++){
          const dot=(dx,dy,rx=.065,ry=.10)=>count(u+dx*g,top+dy*g,rx,ry)>0;
          if(!dot(0,-.57)||!dot(0,-.92)||!dot(0,-1.24))continue;
          const full=dot(0,-1.74)&&[-.45,.35,.61].every(d=>dot(d,-3.13,.1)&&dot(d,-2.64,.1))&&
            !dot(0,-2.24,.08,.09);
          const half=!full&&dot(-.26,-2.74,.1)&&dot(0,-2.54,.09)&&dot(.23,-2.24,.10)&&!dot(.33,-2.92,.06);
          if(!full&&!half)continue;
          // 곡선의 출발점과 화살표가 서로 다른 음에 속하지 않도록 검사한다.
          if(!count(x+.77*g,noteY(q)-.18*g,.20,.17) || !dot(-.32,.9,.56,.18))continue;
          delete q.slide;
          q.bendSemitones=full?2:1;
          (report.tabBends ||= []).push({bar:i+1,beat:k+1,semitones:q.bendSemitones});
          break;
        }
        if(n?.slide===8 && a.notes.length===1 && (n.tieOrigin || b?.notes[0]?.paren ||
            !b && tab.bars[i+1]?.beats[0]?.notes[0]?.paren)){
          const y=noteY(n);
          // 잘린 벤드 곡선에는 높이를 임의로 정하지 않는다. 16반음 슬라이드 아웃 방지.
          if(count(x+.81*g,y-.16*g,.23,.17) && count(x+1.77*g,y-.49*g,.44,.16)){
            delete n.slide;
            (report.bendReview ||= []).push({bar:i+1,beat:k+1});
          }
        }
      }
    }
  }

  // 6선 TAB에서 프렛 숫자 없이 나온 짧은 기둥. 위쪽 붙임줄과 아래쪽 독립된
  // 세로선을 모두 확인한다. 기보는 2분음표로 기록하고 다음 음의 시작을 넘기지 않는다.
  function shortTies(tab, canvases) {
    if(tab.tuning?.length!==6 || !tab.timeSig)return;
    const size=16*tab.timeSig[0]/tab.timeSig[1];
    tab.bars.forEach(({beats,at},i)=>{
      if(!at || beats.length<4 || !canvases[at.page])return;
      const missing=size-beats.reduce((n,b)=>n+b.units,0);
      if(missing!==4 && missing!==8)return;
      const [a,b,c,d]=beats.slice(-4), note=c.notes[0], g=at.gap;
      if(!(g>=10) || ![a,b,c].every(t=>t.units===2 && t.src && t.notes.length===1) ||
         !d.src || d.notes.length!==1 || d.units!==4 || note.string!==5 || d.notes[0].string!==5 ||
         note.dead || note.tieOrigin || note.slide || note.fret==null || d.notes[0].tieDest)return;
      const x=c.src.x, step=(x-a.src.x)/2, low=c.src.low;
      if(!Number.isFinite(low) || !(step>1.65*g && step<3*g) || Math.abs(x-b.src.x-step)>.15*step ||
        Math.abs(d.src.x-x-(1+missing/2)*step)>.28*step)return;
      const left=Math.floor(x), top=Math.floor(at.top-g), w=Math.ceil(step+g), h=Math.ceil(low-top+g*.25);
      if(!(h>7*g && h<11*g))return;
      let px;
      try{px=canvases[at.page].getContext('2d').getImageData(left,top,w,h).data;}catch(_){return;}
      const ink=(u,v)=>{const k=4*((Math.round(v)-top)*w+Math.round(u)-left);
        return px[k+3]>110 && px[k]<165 && px[k+1]<165 && px[k+2]<165;};
      let stem=0;
      for(let u=Math.round(x+step-.22*g);u<=x+step+.22*g;u++){
        let count=0;
        for(let v=Math.round(low-1.6*g);v<low-.18*g;v++)if(ink(u,v))count++;
        if(count>1.2*g && !ink(u,low-2.15*g) && !ink(u-.32*g,low-g) && !ink(u+.32*g,low-g)){stem=u;break;}
      }
      if(!stem)return;
      const arc=[];
      for(let u=Math.ceil(x+.58*g);u<stem-.18*g;u++){
        for(let v=Math.ceil(at.top-.87*g);v<at.top-.09*g;v++)if(ink(u,v)){arc.push([u,v]);break;}
      }
      if(arc.length<.72*g)return;
      const mid=arc[Math.floor(arc.length/2)][1];
      if(mid>Math.min(arc[0][1],arc.at(-1)[1])-.09*g || mid<at.top-.78*g)return;
      note.tieOrigin=true;
      const held={units:missing,rest:false,src:{...c.src,x:stem,writtenUnits:8},
        notes:[{string:note.string,fret:note.fret,pitch:note.pitch,tieDest:true,tied:true,fromStem:true}]};
      beats.splice(beats.length-1,0,held);
      (tab.report.shortTies ||= []).push({bar:i+1,x:stem,writtenUnits:8,units:missing});
    });
  }
  function rhythmFix(models, canvases, tab) { try { const unit = 16 * tab.timeSig[0] / tab.timeSig[1], rst = { bars: 0, fit: 0, changed: 0, miss: 0, rest3: 0 }, grp = new Map();
      tab.bars.forEach(b => { if (!b.at || b.at.top == null) return; if (b.beats.reduce((n, bt) => n + bt.units, 0) === unit) return; const k = b.at.page + ':' + b.at.top; if (!grp.has(k)) grp.set(k, []); grp.get(k).push(b); });
      grp.forEach((bs, k) => { const mi = +k.split(':')[0], top = +k.split(':')[1], m = models[mi], s = m && m.staves && m.staves.find(q => Math.abs(q.top - top) < .5); if (s && canvases[mi]) partRhythm(canvases[mi], s, bs, unit, rst); });
      tab.report.rhythmFix = rst; return rst; } catch (e) { return null; /* 그림을 못 읽으면 엔진이 읽은 대로 */ } }
  function linkParts(systems, canvases, raw, parts, readArc) {
    let offset = 0;
    for (const sy of systems) {
      const q = sy.nb, c = canvases[sy.mi];
      if (q && c && readArc) {
        const g = q.g || (q.bot-q.top)/4;
        const arc = readArc(c,q,g);
        const steps = new Map(q.bars.flatMap(b => b.events.filter(e => e.step != null).map(e => [e.x,e.step])));
        let prev = null;
        const first=raw[offset]?.evs[0], last=raw[offset+sy.count-1]?.evs.at(-1);
        for (const bar of raw.slice(offset,offset+sy.count)) for (const e of bar.evs) {
          const n = e.notes[0];
          // 복원한 음표는 최초 검출 목록에 없으므로 재검사한 위치를 우선한다.
          const detected = e.staffStep ?? steps.get(e.x);
          let step = detected;
          if (step == null && e.unknownHead && prev && e.x-prev.x < 2.1*g) step = prev.step;
          if (!n || n.dead || step == null || e.xg) { prev = null; continue; }
          // 마디선 뒤의 같은 음에 임시표가 생략된 경우도 곡선은 기록해 둔다.
          // 실제 음높이는 반복을 펼치고 양쪽 끝이 이웃한 뒤에만 물려준다.
          const carry=prev && prev.bar!==bar && prev.n._altered && n._plain &&
            Math.abs(prev.n.pitch-n.pitch)===1;
          if (prev && !e.grace && prev.step === step && (prev.n.pitch===n.pitch || carry) && arc(prev.x,e.x,q.bot-step*g/2,false)) {
            prev.n._start = true; n._stop = true;
          }
          // 서로 다른 높이의 이음줄은 두 음을 모두 소리 내고 음절만 이어 부른다.
          if (prev && prev.bar===bar && detected!=null && prev.step!==step && prev.n.pitch!==n.pitch &&
              !prev.n._start && !n._stop && !prev.e.unknownHead && !e.unknownHead &&
              ((prev.step-step===2 && prev.n.pitch>n.pitch && prev.e.units===2 && e.units===2 &&
                arc(prev.x,e.x,q.bot-step*g/2,'slurDown')) ||
                arc(prev.x,e.x,q.bot-prev.step*g/2,'slur',q.bot-step*g/2))) {
            prev.e.legatoOrigin=true;
            e.legatoDest=true;
          }
          // 양쪽 곡선을 각각 표시하고, 반복을 펼친 뒤 같은 높이의 이웃음끼리만 잇는다.
          if (detected!=null && e===last && arc(e.x-.15*g,sy.edges[sy.count]-.14*g,q.bot-step*g/2,'edge')) n._start=true;
          if (detected!=null && e===first && arc(e.x-3*g,e.x-g,q.bot-step*g/2,'edge')) n._stop=true;
          // 추정한 음높이를 다음 음으로 전파하지 않는다.
          prev = detected == null ? null : {n,step,x:e.x,bar,e};
        }
      }
      if (c && readArc) sy.tabs.forEach((staff,k) => {
        const g = staff.gap;
        let arc;
        for (const bar of parts[k].tab.bars.slice(offset,offset+sy.count)) {
          let prev = null;
          for (const [idx,beat] of bar.beats.entries()) {
            const n = beat.notes[0];
            if (!n || beat.notes.length !== 1 || !beat.src || n.dead || beat.grace?.length) { prev=null; continue; }
            const x = beat.src.x;
            // 10·12 등의 두 자리가 분리된 후보에는 새 주법을 붙이지 않는다.
            const closeDigit = (other, pos) => other && Math.abs(other.src?.x-pos) < .95*g &&
              other.notes.some(m => m.string === n.string);
            if (prev && prev.n.string === n.string && prev.n.fret !== n.fret &&
                !closeDigit(bar.beats[idx-2],prev.x) && !closeDigit(bar.beats[idx+1],x) &&
                !prev.n.slide && !n.slide && !n.hopoDest && !prev.n.hopoOrigin &&
                !prev.n.tieOrigin && !n.tieDest && x-prev.x <= 3.6*g) {
              const line = staff.lines[staff.lines.length-1-n.string];
              if (line && (arc || (arc=readArc(c,staff,g)))(prev.x,x,line.y,true)) {
                prev.n.hopoOrigin = true; n.hopoDest = true;
              }
            }
            prev = {n,x};
          }
        }
      });
      offset += sy.count;
    }
  }

  // 반복을 펼친 뒤 실제로 이웃한 두 음만 연결한다. 쉼표·다른 음·건너뛴 엔딩은 끊는다.
  function resolveTies(bars, order, tab=false) {
    let prev = null, count = 0;
    bars.forEach((bar,i) => {
      if (!bar.beats.length || (i && order && order[i] !== order[i-1]+1)) prev = null;
      for (const beat of bar.beats) {
        if (!beat.notes.length) { prev=null; continue; }
        // 화음도 줄별로 검사한다. 같은 높이라도 다른 줄이나 쉼표를 건너서는 잇지 않는다.
        let starts=null;
        for (const n of beat.notes) {
          const origin=n._stop && !n.dead && prev?.find(o=>!o.dead && (
            (o.pitch===n.pitch && (!tab || (o.string===n.string && o.fret===n.fret && !beat.grace))) ||
            (!tab && (beat===bar.beats[0] || o._carried) && o._altered && n._plain &&
              o._step!=null && o._step===n._step && Math.abs(o.pitch-n.pitch)===1)));
          if (origin) {
            if (origin.pitch!==n.pitch) {
              n.pitch=origin.pitch; n.fret=origin.fret; n.string=origin.string;
              n._altered=n._carried=true;
            }
            if (tab) n.tied=true;
            origin.tieOrigin=true; n.tieDest=true; count++;
          }
          if (n._start) (starts ||= []).push(n);
          delete n._start; delete n._stop;
        }
        prev=starts;
      }
    });
    if (!tab) for (const bar of bars) for (const beat of bar.beats) for (const n of beat.notes) {
      delete n._step; delete n._altered; delete n._plain; delete n._carried;
    }
    return count;
  }

  // HOMR가 돌려준 한 줄에서 첫 성부만 읽는다. 잘못된 음을 그냥 빼면
  // 나머지 음의 합이 한 마디로 맞아 보일 수 있어 그 마디 전체를 기각한다.
  function musicXmlBars(xml) {
    try {
      const d = new DOMParser().parseFromString(String(xml), 'application/xml');
      if (d.getElementsByTagName('parsererror').length || d.getElementsByTagName('part').length > 1) return null;
      const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
      const value = (el, tag) => el.getElementsByTagName(tag)[0]?.textContent.trim();
      let div = 1;
      return Array.from(d.getElementsByTagName('measure'), m => {
        const evs = [];
        for (const el of m.children) {
          if (el.tagName === 'attributes') {
            const dv = value(el,'divisions');
            if (dv !== undefined) div = Number(dv);
            continue;
          }
          if (el.tagName === 'backup') break;
          if (el.tagName === 'forward') return [];
          if (el.tagName !== 'note' || el.getElementsByTagName('chord').length || el.getElementsByTagName('grace').length) continue;
          const units = Number(value(el,'duration')) * 4 / div;
          if (!(div > 0 && units > 0 && Number.isFinite(units))) return [];
          const ps = el.getElementsByTagName('pitch')[0];
          if (el.getElementsByTagName('rest').length) {
            if (ps) return [];
            evs.push({ units, rest:true }); continue;
          }
          if (!ps) return [];
          const st = value(ps,'step'), oct = value(ps,'octave'), alt = value(ps,'alter') ?? '0';
          if (!/^[A-G]$/.test(st) || !/^[0-9]$/.test(oct) || !alt || !Number.isInteger(+alt) || Math.abs(+alt) > 2) return [];
          const ties = [...el.getElementsByTagName('tie'), ...el.getElementsByTagName('tied')].map(x => x.getAttribute('type'));
          evs.push({ units, rest:false, pitch:12 * (+oct+1) + STEP[st] + (+alt),
            start:ties.includes('start') || ties.includes('continue'), stop:ties.includes('stop') || ties.includes('continue') });
          if (/^(?:x|cross|circle-x)$/i.test(value(el,'notehead') || '')) evs.at(-1).dead=true;
        }
        return evs;
      });
    } catch (_) { return null; }
  }

  // 기호가 일치하면 웹 엔진의 실제 위치를 보존한다. 박자 합만 맞는 다른 음열은
  // 채택하지 않는다. 판단이 갈리는 곳은 기존의 초록색 확인 마디로 넘긴다.
  function compareMelody(mr, hb, unit, tuning) {
    const local = mr.evs, notes = local.filter(e => e.notes.length), ext = hb.filter(e => !e.rest);
    const differences = [];
    const keep = (reason, review = false) => ({choice:'web', reason, review, differences});
    const use = (reason, review = false) => ({choice:'homr', reason, review, differences});
    if (!hb.length) return keep('외부 마디를 읽을 수 없음');
    if (hb.some(e => !ALLOWED.includes(e.units)) || hb.reduce((n,e) => n+e.units,0) !== unit) {
      differences.push('박자');
      return keep('외부 박자 합 또는 음 길이가 맞지 않음');
    }
    if (ext.some(e => !Number.isInteger(e.pitch) || !tuning.some(p => e.pitch >= p && e.pitch <= p+24))) {
      differences.push('음높이');
      return keep('외부 음높이가 연주 범위를 벗어남', true);
    }
    // 마디 경계의 붙임줄은 반복을 펼친 뒤 확인한다. 같은 마디 안에선
    // 시작과 끝 양쪽이 같은 음높이를 가리킬 때에만 받아들인다.
    for (let k=1;k<hb.length;k++) {
      const a=hb[k-1], b=hb[k];
      if ((a.start || b.stop) && !(a.start && b.stop && a.pitch===b.pitch)) {
        differences.push('붙임줄');
        return keep('외부 붙임줄의 양 끝이 맞지 않음',true);
      }
    }
    const rhythm = local.length === hb.length && local.every((e,i) => e.units === hb[i].units && (e.notes.length === 0) === hb[i].rest);
    if (!rhythm) differences.push('박자·쉼표');
    const even = notes.length === ext.length;
    if (!even) differences.push('음 개수');
    // 웹의 발화음 X를 외부에서 보통 음표로 쓰거나, 반대로 맑은 음을 X로 읽은 경우.
    // 박 위치가 바뀌면 어느 음이 X였는지 특정할 수 없으므로 마디째로 갈아 끼우지 않는다.
    if (notes.some(e=>e.notes[0].dead) || ext.some(e=>e.dead)) {
      if (!rhythm || !even || notes.some((e,i)=>!!e.notes[0].dead!==!!ext[i].dead ||
          (ext[i].dead && (ext[i].start || ext[i].stop)))) {
        differences.push('X 음표');
        return keep('발화음과 가사 위치 보존',true);
      }
    }
    const ds = even ? notes.map((e,i) => ext[i].pitch - e.notes[0].pitch) : [];
    if (ds.some(d => d !== 0)) differences.push('음높이');
    const ties = even && notes.every((e,i) => !!e.notes[0]._start === ext[i].start && !!e.notes[0]._stop === ext[i].stop);
    if (even && !ties) differences.push('붙임줄');
    if (!differences.length) return {...keep('두 엔진 일치'), same:true};
    if (!ext.length) return keep('외부에서 쉼표만 감지', !!notes.length && !mr.bad);
    if (!notes.length) {
      // 2분쉼표만 읽은 마디에서 쉼표의 길이와 인쇄 방향이 모두 맞고
      // 비어 있던 쪽에 실제 가사가 있으면 외부의 온전한 음열을 사용한다.
      if (mr.badR && local.length===1 && local[0].units===unit/2 && ext.length>=2 &&
          hb.length===ext.length+1 && mr.printed?.some(w=>
            (hb[0].rest && hb[0].units===local[0].units && w.x>local[0].x+mr.gap) ||
            (hb.at(-1).rest && hb.at(-1).units===local[0].units && w.x<local[0].x-mr.gap)))
        return use('인쇄된 쉼표와 가사 위치에 맞는 누락 음 복원',true);
      if (local.some(e => e.wholeRest) && (mr.badP || ext.length > 1)) return use('웹에서 놓친 음 후보', true);
      return keep('웹 쉼표와 외부 음이 다름', true);
    }
    const known = notes.filter(e => e.staffStep != null && !e.unknownHead).map(e => e.notes[0].pitch);
    // 음 개수가 다르면 차례대로 짝짓지 않는다. 두 음역이 통째로 분리된 경우만 거른다.
    if (ds.some(d => Math.abs(d) >= 12) ||
        (known.length && (Math.max(...known) <= Math.min(...ext.map(e=>e.pitch))-12 ||
                          Math.min(...known) >= Math.max(...ext.map(e=>e.pitch))+12))) {
      return keep('한 옥타브 이상 차이', true);
    }
    if (!even && Math.min(notes.length,ext.length)*2 < Math.max(notes.length,ext.length)) {
      return keep('두 엔진이 읽은 음 개수 차이가 큼', true);
    }
    if (even && ds.every(d=>!d) && rhythm) {
      const lostTie = notes.some((e,i) => (e.notes[0]._start && !ext[i].start) || (e.notes[0]._stop && !ext[i].stop));
      return lostTie ? keep('웹에서 읽은 붙임줄 보존',true) : use('외부 붙임줄 보완');
    }
    // 음높이가 의심스러워도 정확히 읽힌 다른 음과 정상 박자는 그대로 지킨다.
    const unsure=e=>!e.notes[0].dead && (e.pitchUncertain || e.staffStep==null || e.unknownHead);
    if (even && mr.badP && (rhythm || mr.badR) &&
        ds.every((d,i) => d===0 || (unsure(notes[i]) &&
          (Math.abs(d) <= 1 || notes[i].staffStep == null || notes[i].unknownHead)))) {
      return use('불확실한 음높이 보완');
    }
    if (mr.badR) {
      // 음이 빠진 경우도 고려해 두 음열의 공통 부분을 순서대로 확인한다.
      const match=melodyMatches(notes,ext), hits=match.length;
      const kept=new Set(match.map(([k])=>k));
      if (notes.some((e,k)=>!kept.has(k) && (!unsure(e) || e.notes[0]._start || e.notes[0]._stop)))
        return keep('외부 박자 적용 시 확인된 음이나 붙임줄이 사라짐',true);
      if (hits*2 >= Math.max(notes.length, ext.length)) return use('음 진행과 대조해 박자 보완', hits < Math.max(notes.length, ext.length));
    }
    return keep('두 엔진의 판독이 달라 웹 결과 유지', true);
  }

  // 가장 긴 공통 음열로 누락 전후의 실제 좌표를 찾는다. 음이 하나 빠져도
  // 뒤의 모든 가사와 박자 기준점이 한 칸씩 밀리지 않도록 한다.
  function melodyMatches(notes,ext) {
    const P=notes.map(e=>e.notes[0].pitch), Q=ext.map(e=>e.pitch);
    const M=Array.from({length:P.length+1},()=>new Uint16Array(Q.length+1));
    for (let x=P.length-1; x>=0; x--) for (let y=Q.length-1; y>=0; y--) {
      M[x][y]=P[x]===Q[y] ? 1+M[x+1][y+1] : Math.max(M[x+1][y],M[x][y+1]);
    }
    const matches=[];
    for (let x=0,y=0; x<P.length && y<Q.length;) {
      if (P[x]===Q[y]) matches.push([x++,y++]);
      else if (M[x+1][y]>=M[x][y+1]) x++;
      else y++;
    }
    return matches;
  }

  function applyMelody(mr,hb,place,sy,i,unit) {
    const a=sy.edges[i], b=sy.edges[i+1], old=mr.evs;
    let t=0;
    const nv=hb.map(e=>{
      const notes=e.rest ? [] : [{...place(e.pitch), _start:e.start, _stop:e.stop}];
      const out={units:e.units,notes,timed:true,t};
      t+=e.units;
      return out;
    });
    const oldN=old.filter(e=>e.notes.length), newN=nv.filter(e=>e.notes.length);
    const sameSlots=nv.length===old.length && nv.every((e,k)=>
      e.notes.length===old[k].notes.length && e.units===old[k].units);
    const matches=sameSlots ?
      oldN.flatMap((e,k)=>e.notes[0].pitch===newN[k].notes[0].pitch ? [[k,k]] : []) :
      melodyMatches(oldN,hb.filter(e=>!e.rest));
    for (const [x,y] of matches) {
      newN[y].x=oldN[x].x;
      newN[y].staffStep=oldN[x].staffStep;
      const before=oldN[x].notes[0], after=newN[y].notes[0];
      newN[y].notes[0]={...before,_start:before._start || after._start,_stop:before._stop || after._stop};
    }
    // 박자와 쉼표 순서가 같을 때 음높이만 고친 음도 인쇄된 위치를 그대로 쓴다.
    if (sameSlots) {
      nv.forEach((e,k)=>{ e.x=old[k].x; });
    } else {
      // 연결된 두 음 사이에서만 쉼표를 옮긴다.
      const oldR=old.filter(e=>!e.notes.length), newR=nv.filter(e=>!e.notes.length);
      if (oldR.length===newR.length) newR.forEach((e,k)=>{
        const x=oldR[k].x;
        if (nv.every(q=>q.x==null || (q.t<e.t ? q.x<x : q.x>x))) e.x=x;
      });
    }
    const known=[{t:-.5,x:a},...nv.filter(e=>e.x!=null),{t:unit,x:b}];
    for (const e of nv) {
      if (e.x==null) {
        const k=known.findIndex(p=>p.t>e.t), lo=known[k-1], hi=known[k];
        e.xg=1;
        e.x=lo.x+(hi.x-lo.x)*(e.t-lo.t)/(hi.t-lo.t);
      }
    }
    const attacks=newN.filter(e=>!e.notes[0]._stop);
    const lyricSlots=attacks.length ? attacks : newN;
    let lyricIndex=0;
    for (const e of old) {
      // 웹에서 한 음도 못 읽었을 때 임시 쉼표에 달린 가사까지 순서대로 옮긴다.
      if (e.lyric) {
        while (lyricIndex+1<lyricSlots.length &&
            Math.abs(lyricSlots[lyricIndex+1].x-e.x)<Math.abs(lyricSlots[lyricIndex].x-e.x)) lyricIndex++;
        const dest=lyricSlots[lyricIndex];
        dest.lyric=(dest.lyric || '')+e.lyric;
      }
    }
    // 빠진 첫 음을 복원하면 임시 쉼표에 붙여 둔 코드도 인쇄된 자리로 옮긴다.
    for (const c of mr.symbols) {
      const dest=nv.find(q=>q.x>=c.x-mr.gap*.6 && !q.chord) || nv.at(-1);
      dest.chord=dest.chord ? dest.chord+' '+c.v : c.v;
    }
    nv.forEach(e=>{ delete e.t; });
    mr.evs=nv; mr.badR=mr.badP=mr.bad=false; mr.homr=1;
    return newN.length-oldN.length;
  }

  // 마디 합이 틀린 멜로디는 타브에 맞춰 다시 놓기 전에 인쇄된 쉼표도 박 기준으로 쓴다.
  // 원래 길이와 일치하는 마디는 건드리지 않고, 모든 박의 가로 위치를 함께 검산한다.
  function melodyRestGrid(src,unit,g,left,right,head) {
    if (unit!==16 || !(g>=10) || src.length<2) return src;
    const sum=src.reduce((t,e)=>t+e.units,0);
    if (sum===unit || src.some(e=>!Number.isFinite(e.x))) return src;
    const [a,b]=src;
    // 첫 단의 박자 기호 C가 작은 쉼표로 읽혀도 가운데 온쉼표 하나는 그대로 남긴다.
    if (head>left+4*g && src.length===2 && a.rest && a.units<=2 &&
        b.rest && b.units===unit && Math.abs(a.x-head)<2.6*g &&
        Math.abs(b.x-(right+head)/2)<2.25*g && b.x-a.x>8*g) return [b];
    // 빈 음표 머리와 겹치는 헛쉼표. 이를 제외한 박이 정확히 맞을 때만 제외한다.
    if (sum>unit && sum<=unit+2) {
      const i=src.findIndex((e,j)=>e.rest && e.units===sum-unit &&
        src[j+1]?.head==='open' && src[j+1].units>=8 && src[j+1].x-e.x<g);
      if (i>=0) {
        const clean=src.filter((e,j)=>j!==i);
        let t=0;
        if (clean.every(e=>{
          const miss=Math.abs((e.x-clean[0].x)*unit/(right-clean[0].x)-t);
          t+=e.units;
          return miss<.45;
        })) return clean;
      }
    }
    // 8분쉼표가 16분쉼표로 읽히고 그 뒤 묶인 음표가 반으로 짧아진 경우.
    // 기둥이 위로 난 음은 왼쪽, 아래로 난 음은 오른쪽의 머리 중심을 쓴다.
    if (sum>=unit || src.length<5 || !src.some(e=>e.kind==='R16') ||
        !src.every(e=>e.rest || (e.head==='fill' && e.step!=null && !e.dots))) return src;
    const x=src.map(e=>e.x+(e.rest?0:(e.step>=4 ? .59 : -.59)*g)), step=(right-x[0])/unit;
    if (step<.85*g || step>1.9*g) return src;
    const pos=x.map(p=>(p-x[0])/step), t=pos.map(v=>2*Math.round(v/2));
    t.push(unit);
    const lengths=src.map((_,i)=>t[i+1]-t[i]);
    if (src.some((e,i)=>{
      const u=lengths[i];
      if (Math.abs(pos[i]-t[i])>.35 || !ALLOWED.includes(u)) return true;
      if (e.rest) return e.kind==='R16' ? u!==2 : u!==e.units;
      return !(u===e.units || u===2*e.units || (u===4 && e.units===1));
    })) return src;
    return src.map((e,i)=>({...e,units:lengths[i]}));
  }

  // 도돌이표 옆의 가짜 X와 실제 발화음 X를 마디선·기둥·음표 머리로 구분한다.
  // 보컬의 X 머리는 가사를 발음하는 박이다. 일반 음표나 겹친 빔을 X로
  // 바꾸지 않도록 보표 사이의 빈 삼각형과 양쪽 대각선, 우측 기둥을 검산한다.
  function printedVocalX(canvas,staff,g,e) {
    if (e.head!=='x' || e.step!=null || e.rest || e.acc || e.units!==4 || e.dots) return;
    const x0=Math.floor(e.x-1.4*g), w=Math.ceil(2*g);
    const y0=Math.floor(staff.top-4*g), h=Math.ceil(staff.bot+g-y0);
    if (x0<0 || x0+w>canvas.width || y0<0 || y0+h>canvas.height) return;
    const data=canvas.getContext('2d').getImageData(x0,y0,w,h).data;
    const dark=(x,y)=>data[((Math.round(y)-y0)*w+Math.round(x)-x0)*4+1]<155;
    const candidates=[];
    for (let step=1;step<8;step+=2) {
      const y=staff.bot-step*g/2;
      for (let x=Math.round(e.x)-1;x<=Math.round(e.x)+1;x++) {
        const ink=(u,v)=>dark(x+u*g,y+v*g);
        if (![-.74,-1.02,-1.28,-1.86,-2.16,-2.73,-3.08].every(v=>ink(0,v))) continue;
        const hit=(u,v)=>[-.065,0,.065].some(d=>ink(u+d-.46,v));
        if (!hit(0,0) || ![.18,.27,.35].every(d=>[1,-1].every(k=>hit(d,k*d)&&hit(-d,k*d)))) continue;
        if ([-.27,.27].some(v=>ink(-.46,v)) || ink(-.83,0) || ink(-.11,0)) continue;
        candidates.push(step);
        break;
      }
    }
    if (candidates.length===1) return {...e,step:candidates[0],printedX:true};
  }

  function melodyXGrid(src,unit,g,left,right,canvas,staff) {
    if (unit!==16 || !(g>=10) || !canvas || !staff) return src;
    if (src.some(e=>e.head==='x' && e.step==null) && src.reduce((n,e)=>n+e.units,0)===unit) {
      const verified=src.map(e=>printedVocalX(canvas,staff,g,e) || e);
      if (verified.some((e,i)=>e!==src[i])) return verified;
    }
    const [a,b,c,d]=src;
    if (src.length===4 && a.head==='x' && a.step==null && a.x-left<1.6*g &&
        b.head==='fill' && b.step!=null && b.units<=4 && c.kind==='R4' && d.kind==='R2' &&
        partDots(canvas,staff,left-2.6*g,left-.4*g)) {
      const quarter=(right-d.x)/2;
      if (quarter>3*g && quarter<7*g && Math.abs(c.x-d.x+quarter)<.35*g &&
          Math.abs(b.x-.58*g-c.x+quarter)<.4*g)
        return [{...b,units:4,kind:'4'},c,d];
    }
    if (src.length!==2 || a.kind!=='R4' || b.kind!=='R2') return src;
    const quarter=(right-b.x)/2, center=a.x-quarter;
    if (quarter<3*g || quarter>7*g || Math.abs(a.x-b.x+quarter)>.4*g ||
        center-left<1.6*g || center-left>4*g) return src;
    // 첫 박의 X에는 양 대각선과 그 사이의 여백, 오른쪽 위 기둥이 모두 필요하다.
    const x0=Math.floor(center-1.6*g), y0=Math.floor(staff.bot-4*g), w=Math.ceil(3.2*g);
    if (x0<0 || y0<0 || x0+w>canvas.width || y0+5*g>canvas.height) return src;
    const pixels=canvas.getContext('2d').getImageData(x0,y0,w,Math.ceil(5*g)).data;
    const dark=(x,y)=>pixels[4*((Math.round(y)-y0)*w+Math.round(x)-x0)+1]<155;
    for(let x=Math.round(center+.12*g);x<center+.95*g;x++) {
      const hit=(u,v)=>dark(x+u*g,staff.bot+g*v);
      if (![.56,.82,1.32,1.68,2.3,2.68,3.32].every(h=>hit(0,-h))) continue;
      const diag=(u,v)=>[-.07,0,.07].some(d=>hit(u+d,v));
      if (![.2,.31,.39].every(d=>[1,-1].every(t=>diag(-.46+t*d,d) && diag(-.46+t*d,-d))) ||
          [.29,-.29].some(d=>hit(-.46,d)) || hit(-.84,-.74)) continue;
      return [{x,step:0,units:4,kind:'4',head:'x',printedX:true},a,b];
    }
    return src;
  }

  // 작은 가로획이 제자리표와 겹치거나 점2분음표의 빈 곳이 닫힌 경우.
  function melodyShapeGrid(src,unit,g,left,right,canvas,staff) {
    if (unit!==16 || !canvas || !staff || !(g>=10)) return src;
    const [a,b,c]=src;
    const natural=src.length===9 && a.kind==='R16' && b.head==='open' && b.units===2 &&
      c.acc && c.step===b.step+1 && c.x-b.x<1.35*g && src.slice(2).every(e=>e.head==='fill' && e.units===2);
    const dotted=src.length===3 && a.units===2 && b.units===2 && c.units===6 && c.dots===1 &&
      c.head==='fill' && c.step===b.step && c.step!=null && Math.abs((right-c.x)/6-(c.x-b.x))<.35*g;
    if (!natural && !dotted) return src;
    const x=natural?b.x:c.x,y=staff.bot-c.step*g/2;
    const x0=Math.floor(x-2*g), y0=Math.floor(y-2*g), w=Math.ceil(4*g);
    if (x0<0 || y0<0 || x0+w>canvas.width || y0+w>canvas.height) return src;
    const pixels=canvas.getContext('2d').getImageData(x0,y0,w,w).data;
    const ink=(u,v)=>pixels[4*((Math.round(y+v*g)-y0)*w+Math.round(x+u*g)-x0)+1]<155;
    if (natural) {
      const stem=(u,start)=>[-.06,0,.06].some(d=>[0,.4,.8,1.2].every(h=>ink(u+d,start+h)));
      if (stem(0,-.84) && stem(.54,-.36) && ink(.22,.52) && !ink(.25,0))
        return [{...a,units:2,kind:'R8'},...src.slice(2)];
    } else {
      const empty=[-.13,0,.13].every(v=>!ink(-.58-v,v));
      if (empty && [-.08,.08].every(v=>ink(-1,v) && ink(-.07,v) && ink(.76,v)))
        return [a,b,{...c,units:12,head:'open',kind:'2'}];
    }
    return src;
  }

  // 음표 머리 왼쪽의 임시표를 읽는다. 오선이 가로획을 대신하지 못하도록
  // 줄 위아래로 비스듬한 두 획, 가운데 여백과 두 세로획의 길이를 따로 본다.
  function melodyAccidental(canvas,staff,g,e,left) {
    if (!canvas || !staff || !(g>=10) || e.head!=='fill' || e.step==null) return;
    const x0=Math.floor(e.x-2.8*g), y=staff.bot-e.step*g/2, y0=Math.floor(y-1.6*g);
    const w=Math.ceil(4*g), h=Math.ceil(3.2*g);
    if (x0<0 || y0<0 || x0+w>canvas.width || y0+h>canvas.height) return;
    const data=canvas.getContext('2d').getImageData(x0,y0,w,h).data;
    const ink=(x,v)=>data[4*((Math.round(y+v*g)-y0)*w+Math.round(x)-x0)+1]<155;
    const column=(x,lo,hi)=>{
      for(let k=Math.ceil(y+lo*g);k<=Math.floor(y+hi*g);k++)
        if (data[4*((k-y0)*w+x-x0)+1]>=155) return false;
      return true;
    };
    const found=new Set();
    // 기둥이 위·아래를 향하는 경우의 음표 머리 중심.
    for (const center of [e.x-.58*g,e.x+.58*g]) {
      if (![-.22,.22].every(u=>[-.14,.14].every(v=>ink(center+u*g,v)))) continue;
      for (let a=Math.ceil(Math.max(left+.2*g,center-1.82*g));a<=center-1.4*g;a++) {
        if (!column(a,-1.1,.57)) continue;
        for (let b=Math.ceil(a+.43*g);b<=a+.61*g;b++) {
          if (!column(b,-.57,1.1)) continue;
          const mid=(a+b)/2;
          if ([-.19,.19].some(v=>ink(mid,v))) continue;
          const cross=v=>ink(a+.16*g,v+.12) && ink(b-.16*g,v-.12);
          if (!cross(-.5) || !cross(.5)) continue;
          const tails=[-.09,0,.09].every(d=>!ink(b,-1+d) && !ink(a,1+d));
          if (tails && [-.5,.5].every(v=>!ink(a-.16*g,v+.17) && !ink(b+.16*g,v-.17))) found.add(0);
          if (column(a,.57,1.1) && column(b,-1.1,-.57) &&
              [-.5,.5].every(v=>ink(a-.12*g,v+.17) && ink(b+.12*g,v-.17))) found.add(1);
        }
      }
    }
    if (found.size===1) return found.values().next().value;
  }

  // 같은 문서의 오선에서 이미 읽은 16분쉼표와 빈 머리만 대조한다.
  function vocalShapes(systems,canvases) {
    const rests=new Map(), open=new Set();
    for (const {mi,nb:q} of systems) {
      const v=canvases?.[mi]?._vec, g=q?.g;
      if (!v?.staffBeams?.length || !(g>=8)) continue;
      const marks=v.glyphs.filter(o=>!o.mask && o.cy>q.top-3*g && o.cy<q.bot+2*g);
      for (const b of q.bars || []) for (const e of b.events || []) {
        if (e.rest && e.kind==='R16') {
          const o=marks.find(h=>Math.abs(h.cx-e.x)<.18*g && Math.abs(h.cy-q.top-2.6*g)<.3*g &&
            Math.abs(h.box[3]-h.box[1]-2.9*g)<.2*g && Math.abs(h.box[2]-h.box[0]-1.3*g)<.15*g);
          if (o) rests.set(o.cls,(rests.get(o.cls)||0)+1);
        } else if (e.head==='open' && e.step!=null) {
          const o=marks.find(h=>Math.abs(Math.abs(h.cx-e.x)-.55*g)<.15*g &&
            Math.abs(h.cy-q.bot+e.step*g/2)<.15*g && Math.abs(h.box[3]-h.box[1]-g)<.14*g &&
            Math.abs(h.box[2]-h.box[0]-1.3*g)<.15*g);
          if (o) open.add(o.cls);
        }
      }
    }
    return {rests,open};
  }

  // 겹보표의 보컬에서 짧은 음이 붙거나 아래 화음만 잡힌 경우를 복원한다.
  // PDF의 반복된 검은 머리, 실제 기둥, 끝에 닿은 빔을 각각 확인한다.
  function vocalGroups(v,q,g,form,counts,shapes) {
    if (!v.staffBeams?.length) return;
    const close=(a,b,d)=>Math.abs(a-b)<=d*g;
    const marks=v.glyphs.filter(h=>!h.mask && h.cy>q.top-3*g && h.cy<q.bot+3*g);
    const width=h=>(h.box[2]-h.box[0])/g, height=h=>(h.box[3]-h.box[1])/g;
    const vertical=v.lines.filter(([x,y,r,b])=>r-x<.18*g && b-y>1.9*g && b-y<7*g &&
      b>=q.top-g && y<=q.bot+g);
    const beams=v.staffBeams.filter(t=>t.h>.35*g && t.h<.65*g && t.y>=q.top-4*g && t.y<=q.bot+4*g);
    const ornaments=marks.filter(h=>width(h)>.55 && width(h)<.73 && height(h)>.44 && height(h)<.60 &&
      /^13,(15,){12,20}18$/.test(h.cls.key));
    const candidates=[];
    for (const h of form) {
      if (width(h)<1.19 || height(h)<.96 || (!counts.has(h.cls) && !shapes.open.has(h.cls))) continue;
      const step=Math.round((q.bot-h.cy)*2/g);
      if (!close(q.bot-step*g/2,h.cy,.15)) continue;
      const match=[];
      for (const [x,y,,b] of vertical) {
        if (close(x,h.box[0],.16) && (close(y,h.cy,.31) ||
            (close(h.cy-y,.8*g,.15) && form.some(o=>o!==h && width(o)<width(h)-.05 &&
             close(o.box[0],x,.16) && close(o.cy,y,.31))))) match.push({x,tip:b,up:false});
        if (close(x,h.box[2],.16) && (close(b,h.cy,.31) ||
            (close(b-h.cy,.8*g,.15) && form.some(o=>o!==h && width(o)<width(h)-.05 &&
             close(o.box[2],x,.16) && close(o.cy,b,.31))))) match.push({x,tip:y,up:true});
      }
      // 일부 인쇄 PDF는 기둥 끝만 점으로 남긴다. 기존 기둥 검출과
      // 독립적으로 빔 끝 높이까지 일치할 때만 아래에서 사용한다.
      if (!match.length) for (const [x,y,r,b] of v.lines) {
        if (x===r && y===b && close(x,h.box[0],.16) && y-h.cy>2*g && y-h.cy<6*g)
          match.push({x,tip:y,up:false,point:true});
      }
      candidates.push({h,step,open:shapes.open.has(h.cls) && h.cls.key.split(',').filter(n=>n==='13').length>1,stem:match.length===1?match[0]:null});
    }
    if (candidates.length<3) return;
    return (events,left,right,unit)=>{
      const heads=candidates.filter(n=>n.h.cx>left && n.h.cx<right).sort((a,b)=>a.h.cx-b.h.cx);
      if (heads.length<3 || heads.length>32 || heads.some(n=>!n.stem) ||
          events.some(e=>e.printedX || e.tieStart || e.tieEnd)) return;
      const natural=o=>width(o)>.53 && width(o)<.78 && height(o)>2.6 && height(o)<3.3 &&
        /^13,14,14,14,14,18,13,(14,){8}18$/.test(o.cls.key);
      const notes=events.filter(e=>!e.rest && !(e.head==='open' && e.acc && e.units<1 &&
        marks.some(o=>natural(o) && e.x>=o.box[0] && e.x<=o.box[2])));
      if (!notes.length || notes.some(e=>!heads.some(n=>close(n.stem.x,e.x,.35)))) return;
      const out=events.filter(e=>e.rest);
      if (out.some(e=>heads.some(n=>close(n.stem.x,e.x,.55)))) return;
      for (const o of marks) if (o.cx>left && o.cx<right && shapes.rests.get(o.cls)>=2 &&
          close(o.cy,q.top+2.6*g,.3) && !events.some(e=>close(e.x,o.cx,.65))) {
        out.push({x:o.cx,rest:true,kind:'R16',units:1});
      }
      let linked=0;
      for (const [i,{h,step,stem,open}] of heads.entries()) {
        const {x,up,tip}=stem;
        if (x<=left || x>=right || (i && x-heads[i-1].stem.x<.5*g)) return;
        const levels=[];
        for (const t of beams) {
          if (x<t.x-.12*g || x>t.r+.12*g || t.r-t.x<.5*g) continue;
          const y=t.y+(t.z-t.y)*(x-t.x)/(t.r-t.x);
          const d=(y-tip)*(up?1:-1)/g;
          if (d>-.19 && d<1.72) levels.push(d);
        }
        levels.sort((a,b)=>a-b);
        if (levels.length>2 || levels[0]>.2 || (levels.length===2 && Math.abs(levels[1]-.75)>.2)) return;
        const flags=marks.filter(o=>close(o.box[0],x,.14) && close(up?o.box[1]:o.box[3],tip,.39) &&
          height(o)>2.7 && height(o)<3.6 && width(o)>.86 && width(o)<1.36);
        if (flags.length>1 || (flags.length && levels.length) || (!levels.length && !flags.length &&
            !notes.some(e=>close(e.x,x,.25)) && !close(Math.abs(h.cy-tip),3.5*g,.45))) return;
        if (stem.point && (!levels.length || !notes.some(e=>close(e.x,x,.15) && e.step===step))) return;
        if (open && (levels.length || flags.length || !notes.some(e=>close(e.x,x,.15) && e.step===step))) return;
        if (levels.length) linked++;
        const dots=marks.filter(o=>width(o)>.3 && width(o)<.51 && height(o)>.3 && height(o)<.51 &&
          o.cx>h.box[2]+.15*g && o.cx<h.box[2]+1.1*g && close(o.cy,h.cy,.63));
        if (dots.length>1) return;
        const duration=open ? 8 : 4/2**(levels.length+flags.length);
        const units=duration*(dots.length?1.5:1);
        if (!ALLOWED.includes(units)) return;
        const symbol=marks.find(o=>height(o)>1.7 && height(o)<3.6 && width(o)>.43 && width(o)<1.38 &&
          o.box[2]<=h.box[0]+.04*g && o.box[2]>=h.box[0]-.86*g && close(o.cy,h.cy,.55) &&
          !out.some(e=>close(e.x,o.cx,.4)));
        const note={x,step,head:open?'open':'fill',rest:false,acc:!!symbol,printedNatural:!!symbol && natural(symbol),
          dots:dots.length,units,kind:String(16/duration)};
        // 작은 검은 머리와 그 오른쪽 위의 짧은 꼬리가 모두 있는 앞꾸밈음.
        // 같은 박의 화음과 구분하고, 본음의 박과 가사는 나누지 않는다.
        const small=ornaments.filter(o=>o.cls.key===h.cls.key && o.cx>left &&
          h.cx-o.cx>1.2*g && h.cx-o.cx<2.3*g && (!i || o.cx>heads[i-1].h.cx+.76*g) &&
          close(o.cy,h.cy,1.5) && close(Math.round((q.bot-o.cy)*2/g)*g/2,q.bot-o.cy,.12) &&
          marks.some(f=>close(f.box[0],o.box[2],.13) && close(f.cy,o.cy-1.08*g,.22) &&
            height(f)>1.5 && height(f)<2 && width(f)>.4 && width(f)<.75 && f.cls.key.includes('15,15,15')));
        if (small.length===1 && !symbol) note.graceStep=Math.round((q.bot-small[0].cy)*2/g);
        out.push(note);
      }
      if ((!linked && !heads.some(n=>n.open)) || linked===1 || out.reduce((n,e)=>n+e.units,0)!==unit) return;
      out.sort((a,b)=>a.x-b.x);
      // 같은 음의 두 머리 사이에 따로 그려진 짧은 호. 작은 화음용
      // 붙임줄을 포함하되 다른 높이의 이음줄은 재발음을 막지 않는다.
      const at=new Map(heads.map(n=>[n.stem.x,n.h]));
      for (let i=1;i<out.length;i++) {
        const a=out[i-1], b=out[i];
        if (a.rest || b.rest || a.step!==b.step || b.acc || b.graceStep!=null) continue;
        const ha=at.get(a.x), hb=at.get(b.x);
        const span=hb.cx-ha.cx;
        if (span<1.15*g || span>3.8*g) continue;
        if (marks.some(o=>o.curve && close(o.cx,(ha.cx+hb.cx)/2,.18) &&
            width(o)>.38 && close(span-width(o)*g,.84*g,.34) && height(o)>.32 && height(o)<1.1 &&
            (o.cy-ha.cy)*o.curve>.7*g && (o.cy-ha.cy)*o.curve<2.6*g)) {
          a.tieStart=true; b.tieEnd=true;
        }
      }
      if (out.length===events.length && out.every((e,i)=>e.units===events[i].units &&
          (e.rest ? events[i].rest : (!e.tieEnd && e.graceStep==null && e.step===events[i].step && !!e.acc===!!events[i].acc)))) return;
      return out;
    };
  }

  // 단독 오선은 타브의 마디선을 빌릴 수 없다. PDF에서 오선 양 끝까지
  // 이어진 선을 먼저 찾는다. 중간에서 음표 머리에 닿는 기둥은 제외한다.
  function melodyVectorStaff(canvas,q,shapes) {
    const v=canvas?._vec, g=q?.g;
    if (!(g>=8) || !v?.lines?.length || !v.glyphs?.length) return;
    const near=(a,b,d)=>Math.abs(a-b)<=d*g;
    const lines=v.lines.filter(([x,y,r,b])=>r-x<.2*g && b-y>=2.65*g &&
      b-y<=5.5*g && y<=q.bot && b>=q.top);
    const form=v.glyphs.filter(h=>!h.mask && h.cy>=q.top-2*g && h.cy<=q.bot+2*g &&
      near(h.box[2]-h.box[0],1.27*g,.17) && near(h.box[3]-h.box[1],g,.15));
    // 반드시 이 단에서 검은 머리로 여러 번 판독한 도형만 쓴다.
    const counts=new Map();
    for (const b of q.bars || []) for (const e of b.events || []) {
      if (e.rest || e.head!=='fill' || e.step==null) continue;
      const head=form.find(h=>near(Math.abs(h.cx-e.x),g*.55,.21) && near(h.cy,q.bot-e.step*g/2,.18));
      if (head) counts.set(head.cls,(counts.get(head.cls)||0)+1);
    }
    const grouped=vocalGroups(v,q,g,form,counts,shapes);
    const heads=form.filter(h=>counts.get(h.cls)>=2);
    const bars=[], stems=[];
    for (const [x,y,r,b] of lines) {
      const touching=heads.filter(h=>(near(h.box[2],x,.18) && near(b,h.cy,.35)) ||
        (near(h.box[0],x,.18) && near(y,h.cy,.35)));
      if (near(y,q.top,.16) && near(b,q.bot,.16) && !touching.length) bars.push(x);
      if (touching.length!==1 || touching[0].cx>=x) continue;
      const h=touching[0], step=Math.round((q.bot-h.cy)*2/g);
      if (near(h.cy,q.bot-step*g/2,.14)) stems.push({x,y,step});
    }
    stems.sort((a,b)=>a.x-b.x);
    // 긴 쉼표 앞의 묶인 음이 사라졌을 때 실제 머리·기둥·빔으로 박자를 복원한다.
    // 2분쉼표는 가운데 줄 위에 놓인 네모여야 한다. 기둥이 수직인 한 성부만 다룬다.
    function restore(events,left,right,unit) {
      if (unit!==16 || !stems.length || !v.beams?.length ||
          events.some(e=>e.acc || e.dots || e.head==='x' || e.head==='open')) return events;
      const notes=stems.filter(s=>s.x>left+g && s.x<right-g);
      if (notes.length<2 || notes.length>4 ||
          notes.some((s,i)=>i && s.x-notes[i-1].x<g*1.45)) return events;
      const last=notes.at(-1);
      const rests=v.beams.filter(([x,y,r,b])=>x>last.x+g && r<right-g &&
        near(b,q.top+2*g,.14) && near(b-y,.5*g,.14) && near(r-x,1.3*g,.18));
      if (rests.length!==1) return events;
      const rx=(rests[0][0]+rests[0][2])/2;
      if (events.some(e=>e.rest ? !near(e.x,rx,.42) : !notes.some(n=>near(n.x,e.x,.32) && n.step===e.step))) return events;
      if (events.length===notes.length+1 && events.reduce((a,e)=>a+e.units,0)===unit) return events;
      const beams=v.beams.filter(([x,y,r,b])=>x>=left && r<rx && r-x>=1.55*g &&
        b-y>=.3*g && b-y<=1.5*g && y>=q.top-4*g && b<=q.bot+g);
      if (beams.length!==1) return events;
      const [x,y,r,b]=beams[0], linked=notes.filter(s=>s.x>=x-.2*g && s.x<=r+.2*g);
      if (linked.length<2 || !near(linked[0].x,x,.2) || !near(linked.at(-1).x,r,.2) ||
          linked.some(s=>s.y<y-.15*g || s.y>b+.15*g)) return events;
      const out=notes.map(s=>{
        const e=events.find(o=>!o.rest && near(o.x,s.x,.32));
        const units=linked.includes(s)?2:4;
        return {...e,rest:false,head:'fill',step:s.step,x:s.x,units,kind:units===2?'8':'4'};
      });
      if (out.reduce((n,e)=>n+e.units,0)!==8) return events;
      // 빔이 끊긴 자리에 꼬리가 있는지, 임시표·부점·다른 머리가 있는지도 본다.
      if (v.glyphs.some(h=>h.cx>left && h.cx<rx && h.cy>=q.top-1.1*g && h.cy<=q.bot+.4*g &&
          !heads.includes(h) && h.box[3]-h.box[1]>.2*g)) return events;
      return [...out,{x:rx,rest:true,units:8,kind:'R2'}];
    }
    return {bars,restore:(...args)=>grouped?.(...args) || restore(...args)};
  }

  // 인식된 한 줄의 글상자가 마디선을 넘을 수 있다. 한글은 인쇄된 글자 중심을
  // 먼저 찾고 글자 수가 맞지 않을 때만 상자를 균등하게 나눈다.
  function melodyWords(boxes,canvas) {
    const out=[];
    for (const t of boxes) {
      const chars=syllables(t.value), [a,y,b,z]=t.box, h=z-y;
      if (!chars.length) continue;
      let centers=[];
      if (chars.length>1 && chars.every(ch=>/^[가-힣]$/.test(ch))) {
        const glyphs=(canvas?._vec?.glyphs || []).filter(o=>!o.mask && o.cx>=a && o.cx<=b && o.cy>=y && o.cy<=z &&
          o.box[3]-o.box[1]>=.52*h && o.box[2]-o.box[0]>=.32*h);
        if (glyphs.length===chars.length) centers=glyphs.map(o=>o.cx).sort((x,y)=>x-y);
      }
      chars.forEach((ch,j)=>out.push({ch,x:centers[j] ?? a+(j+.5)*(b-a)/chars.length,box:t}));
    }
    return out.sort((a,b)=>a.x-b.x);
  }

  // 모든 음절을 순서대로 배치한다. 이음줄로 늘인 음은 건너뛰되 시작음과
  // 끝음 모두에 글자가 인쇄된 경우는 각각의 발음을 보존한다.
  function putMelodyWords(evs,words,g) {
    if (!words?.length) return;
    const notes=evs.filter(e=>e.notes.length);
    const attacks=notes.filter(e=>!e.notes[0]._stop);
    const onset=attacks.filter(e=>!e.legatoDest);
    const slots=onset.length>=words.length ? onset : attacks.length ? attacks : notes.length ? notes : evs;
    if (!slots.length) return;
    for (const e of evs) delete e.lyric;
    const x=slots.map(e=>e.x + (e.xg || e.staffStep==null ? 0 : e.staffStep>=4 ? .55 : -.55)*g);
    const m=words.length,n=slots.length;
    const add=(j,w)=>{ slots[j].lyric=(slots[j].lyric || '')+w.ch; };
    if (m>n || m*n>65536) {
      let j=0;
      for (const w of words) {
        while (j+1<n && Math.abs(w.x-x[j+1])<Math.abs(w.x-x[j])) j++;
        add(j,w);
      }
      return;
    }
    const take=new Uint8Array((m+1)*(n+1));
    let prev=new Float64Array(n+1), curr=new Float64Array(n+1);
    for (let i=1;i<=m;i++) {
      curr.fill(Infinity);
      for (let j=i;j<=n;j++) {
        const cost=prev[j-1]+Math.abs(words[i-1].x-x[j-1]);
        if (cost<curr[j-1]) { curr[j]=cost; take[i*(n+1)+j]=1; }
        else curr[j]=curr[j-1];
      }
      [prev,curr]=[curr,prev];
    }
    for (let i=m,j=n;i && j;j--) if (take[i*(n+1)+j]) add(j-1,words[--i]);
  }

  // 두 기타의 같은 진입 박을 비교한다. 앞 꾸밈음을 4분음으로 잘못 읽으면
  // 첫 쉼표가 짧아지고 마지막 두 음 사이에 가짜 16분쉼표가 생긴다.
  function alignSlidePickups(parts) {
    const guitars=parts.filter(p=>p.kind==='tab' && p.tab.instrument!=='bass4');
    let count=0;
    for (const g of guitars) g.tab.bars.forEach((bar,i)=>{
      const b=bar.beats;
      if (b.map(x=>x.units).join()!=='4,1,4,2,2,1,2' ||
          b.map(x=>x.notes.length).join()!=='0,0,1,1,1,0,1' ||
          b.some(x=>x.grace?.length || x.lyric) || b[5].chord) return;
      const [half,rest,small,main,second,,last]=b;
      const n=small.notes[0], to=main.notes[0];
      if (n.string!==to.string || n.dead || to.dead || ![1,2].includes(Math.abs(to.fret-n.fret))) return;
      const paired=guitars.map(p=>p.tab.bars[i]?.beats).find(a=>a?.length===4 &&
        a.map(x=>x.units).join()==='8,2,2,4' && !a[0].notes.length && !a[1].notes.length &&
        a.slice(2).every(x=>x.notes.length===1 && x.notes[0].dead));
      if (!paired) return;
      const exact=[n,to,second.notes[0],last.notes[0]].map(x=>x.fret).join()==='7,9,10,12';
      if (!exact && !(n.slide===1 && paired[3].notes[0].slide===4)) return;
      if (exact) {
        paired[2].notes[0].slide ||= 8;
        paired[3].notes[0].slide ||= 4;
        if (main.chord==='B') delete main.chord;
      }
      main.grace=[{...n,slide:1}];
      half.units=8; rest.units=2;
      bar.beats=[half,rest,main,second,last];
      count++;
    });
    return count;
  }
  // 같은 TAB 안의 한 마디·두 마디 반복. 곡 전체를 돌리는 도돌이표와 구분한다.
  // PDF 경로에서 빗금과 서로 반대쪽의 둥근 점 두 개를 모두 확인한다.
  function simileCount(h) {
    if (!h?.cls || h.mask) return 0;
    const ops=h.cls.key.split(',').map(Number), co=h.cls.co;
    let p=0, start=0;
    const dots=[], slashes=[];
    for (let i=0;i<ops.length;i++) {
      if (ops[i]!==13) return 0;
      const x=[],y=[]; let curves=0;
      start=i;
      for (;i<ops.length && ops[i]!==18;i++) {
        const op=ops[i];
        if (op===15) curves++;
        else if (op!==14 && i!==start) return 0;
        for (let j=0;j<(op===15?3:1);j++) { x.push(co[p++]); y.push(co[p++]); }
      }
      const w=Math.max(...x)-Math.min(...x), d=Math.max(...y)-Math.min(...y);
      if (!(d>0 && w>0)) return 0;
      const shape={x:Math.min(...x)+w/2,y:Math.min(...y)+d/2,w,d};
      if (curves>=3 && w/d>.72 && w/d<1.35) dots.push(shape);
      else if (!curves && x.length>=4 && x.length<=5 && w/d>.72 && w/d<1.45 &&
          x.some((a,j)=>j && Math.abs(a-x[j-1])>.52*w && (a-x[j-1])*(y[j]-y[j-1])<0)) slashes.push(shape);
      else return 0;
    }
    if (dots.length!==2 || ![1,2].includes(slashes.length)) return 0;
    const [a,b]=dots.sort((u,v)=>u.x-v.x), s=slashes[0];
    if (b.x-a.x<.55*s.d || b.y-a.y<.28*s.d || dots.some(o=>o.d<.12*s.d || o.d>.39*s.d) ||
        slashes.some(o=>Math.abs(o.y-s.y)>.15*s.d || o.x<=a.x || o.x>=b.x)) return 0;
    return slashes.length;
  }

  // 원본 스트로크의 기둥과 빔을 대조한다. 박자가 온전히 확인될 때만
  // 인식 과정에서 끼어든 위치 없는 쉼표를 빼고 뮤트 X를 제자리로 돌린다.
  function strumSource(bar,v,unit) {
    const at=bar.at, g=at.gap, y=at.top, beats=bar.beats.filter(e=>e.notes.length);
    if (!v?.staffBeams?.length || !v?.lines?.length || beats.length<4 || beats.some(e=>!e.src || e.notes.length<2) ||
        bar.beats.some(e=>!e.notes.length && (e.src || e.chord || e.lyric))) return;
    const within=(x,z)=>Math.abs(x-z)<.18*g;
    const marks=v.glyphs.filter(h=>h.cx>at.left && h.cx<at.edge && h.cy>y-.5*g && h.cy<y+5.5*g);
    const slashes=marks.filter(h=>!h.mask && h.cls.key==='13,14,14,14,14,18' &&
      Math.abs(h.box[2]-h.box[0]-1.13*g)<.16*g && Math.abs(h.box[3]-h.box[1]-1.49*g)<.18*g);
    if (slashes.length<2) return;
    const stems=v.lines.filter(([x,a,z,b])=>x>at.left && x<at.edge && z-x<.2*g &&
      a>y-2*g && b<y+9*g && (b-a>g || (a>y+4.5*g && b-a>.65*g)));
    const out=[];
    for (const e of beats) {
      const x=e.src.x, lines=stems.filter(l=>within(l[0],x));
      if (lines.length!==1) return;
      const tip=lines[0][3];
      const level=v.staffBeams.filter(t=>x>=t.x-.1*g && x<=t.r+.1*g &&
        t.h>.31*g && t.h<.59*g && Math.abs(t.y+(t.z-t.y)*(x-t.x)/(t.r-t.x)-tip)<.82*g);
      if (level.length>2 || (!level.length && slashes.some(h=>within(h.box[0],x)))) return;
      const cross=marks.filter(h=>within(h.cx,x) && printedCross(h,g));
      const mute=cross.length>=3 && cross.length===e.notes.length &&
        cross.every(h=>e.notes.some(n=>within(h.cy,y+(5-n.string)*g)));
      const units=4/2**level.length;
      const b={...e,units,_u:units};
      if (mute) {
        b.notes=e.notes.map(n=>({...n,dead:true,fret:0,pitch:n.pitch-n.fret}));
        delete b.solfa;
      }
      out.push(b);
    }
    if (out.reduce((n,b)=>n+b.units,0)===unit) return out;
  }

  // 반복 기호가 없는 마디에서도 빗금 사이의 X와 보표 아래 빔을 직접 확인한다.
  function strumRhythm(tab,canvases,unit){
    if(tab.tuning?.length!==6)return;
    for(const bar of tab.bars){
      const at=bar.at,v=at && canvases?.[at.page]?._vec;
      if(!v?.glyphs || !bar.beats.some(e=>e.notes.length>=3 && e.notes.every(n=>n.dead && !n.xSlide)))continue;
      const beats=strumSource(bar,v,unit);
      if(!beats)continue;
      bar.beats=beats;
      bar._fit=1;
      Object.assign(at,{n:beats.length,raw:unit,timed:beats.length});
      delete at.review;
    }
  }
  function expandSimiles(tab,canvases,unit) {
    const bars=tab.bars, byPage=new Map(), changed=new Set();
    const usable=b=>b?.beats?.length && b.beats.some(e=>e.notes.length) &&
      b.beats.reduce((n,e)=>n+e.units,0)===unit;
    const blank=b=>b?.at && !b.beats.some(e=>e.notes.length || e.chord || e.lyric) && !b.simileOf;
    for (let i=1;i<bars.length;i++) {
      const dest=bars[i];
      if (!blank(dest)) continue;
      const {page,top,gap:g,edge,left}=dest.at, v=canvases?.[page]?._vec;
      if (!v?.glyphs || !(g>=6 && edge-left>3*g)) continue;
      if (!byPage.has(page)) {
        const signs=[];
        for (const h of v.glyphs) {
          if (h.mask || !h.cls?.key || !h.cls.co || h.box[2]-h.box[0]<g*1.3) continue;
          const count=simileCount(h);
          if (count) signs.push({h,count});
        }
        byPage.set(page,signs);
      }
      const signs=byPage.get(page).filter(({h,count})=>
        Math.abs(h.cy-top-2*g)<g && Math.abs(h.cx-(count===2?edge:(left+edge)/2))<g*(count===2 ? .35 : 1) &&
        Math.abs(h.box[3]-h.box[1]-1.75*g)<.58*g);
      if (signs.length!==1) continue;
      const n=signs[0].count, next=bars[i+1]?.at;
      if (i<n || (n===2 && (!blank(bars[i+1]) || next.page!==page || Math.abs(next.top-top)>.4*g ||
          Math.abs(next.left-edge)>.4*g))) continue;
      const sources=bars.slice(i-n,i);
      const plan=sources.map(b=>!b.simileOf && b.at && tab.tuning?.length===6 ?
        strumSource(b,canvases[b.at.page]?._vec,unit) : null);
      if (!sources.every((b,k)=>plan[k] || usable(b))) continue;
      for (let k=0;k<n;k++) {
        const src=sources[k], dst=bars[i+k], from=i-n+k;
        if (plan[k]) { src.beats=plan[k]; src._fit=1; changed.add(from); }
        // 복사본을 고쳐도 원 마디와 다음 반복에 영향이 없도록 좌표와 객체를 분리한다.
        dst.beats=JSON.parse(JSON.stringify(src.beats));
        for (const e of dst.beats) { delete e.src; delete e.lyric; }
        dst.simileOf=from+1; dst._fit=1; changed.add(i+k);
        dst.at={...dst.at,raw:unit,n:dst.beats.length,timed:dst.beats.length,simileOf:from+1};
        delete dst.at.review;
      }
      i+=n-1;
    }
    if (!changed.size) return;
    tab.report.similes=bars.flatMap((b,i)=>b.simileOf?[{bar:i+1,from:b.simileOf}]:[]);
    tab.report.notes=bars.reduce((total,b)=>total+b.beats.reduce((s,e)=>s+e.notes.length,0),0);
    if (tab.doubt) {
      tab.doubt=tab.doubt.filter(i=>!changed.has(i) || bars[i]._chordOff);
      tab.report.doubt=tab.doubt.length;
    }
  }

  // 타브가 없는 멜로디 악보: 조표는 여러 줄이 같을 때만 쓴다.
  function soloTab(L,ts,opt,canvases) {
    const votes=new Map();
    for(const sy of L.systems){
      let n=0;
      try{n=opt.printedSharps?.(canvases[sy.mi],sy.nb)||0;}catch(_){}
      votes.set(n,(votes.get(n)||0)+1);
    }
    const [n,count]=[...votes].sort((a,b)=>b[1]-a[1])[0]||[0,0];
    const names=['C','G','D','A','E','B','F#','C#'],pcs=[0,7,2,9,4,11,6,1];
    const acc=count*2>L.systems.length?n:0,name=names[acc];
    return {title:opt.title||'',bpm:L.bpm||0,timeSig:ts,tuning:STD[6].slice(),strings:6,instrument:'electric',
      key:{tonic:pcs[acc],mode:'major',accidentals:acc,name,korean:name.replace('#','♯')+'장조',doPc:pcs[acc],fit:1},bars:[],report:{}};
  }
  function partTabs(models, canvases, opt) {
    opt = opt || {}; const L = partLayout(models); if (!L.multi) return Promise.resolve(null);
    if(L.bassMelody)opt={...opt,lineRead:null,melodyRead:null,measureReview:false};
    const shapes=vocalShapes(L.systems,canvases);
    const first = L.systems.find(s=>s.nb && s.tabs.length);
    const printed=opt.printedBpm ?? root.SoohoDrums?.sheetTempo?.(canvases[0]);
    if (+opt.bpm > 0) L.bpm = +opt.bpm;
    else if (printed) L.printedBpm=L.bpm=printed;
    else if (first && opt.melodyTempo) {
      try { L.printedBpm = L.bpm = opt.melodyTempo(canvases[first.mi], first.nb, Math.min(...first.tabs.map(t=>t.x0))); }
      catch (err) { console.warn('빠르기 문자 인식으로 전환',err); }
    }
    /* 오선 둘레의 글자는 엔진이 「머리글」로 보고 읽지 않는다(코드·가사는 타브 둘레 것만 읽음) → 오선 위(코드)·오선 바로 아래(가사) 글자를 여기서 따로 읽는다. 원래 글자 목록은 건드리지 않고 복사본을 읽힌다 */
    const readMel = () => { let p = Promise.resolve(); const pages = {}; L.reviewChords=[];
      L.systems.forEach(sy => { sy.chT = []; sy.lyT = []; if (!sy.nb) return; const m = models[sy.mi], q = sy.nb, g = q.g || 17, left = sy.tabs.length ? Math.min.apply(null, sy.tabs.map(t => t.x0)) : 140;
        const yHi = Math.min(q.bot + g * 5.5, sy.tabs.length ? sy.tabs[0].top - g * 2 : 1e9);
        (m.texts || []).forEach(t => { if (!t.box || t.web || t.junk) return; const cy = (t.box[1] + t.box[3]) / 2, wd = t.box[2] - t.box[0];
          if (t.box[3] <= q.top - 2 && t.box[3] >= q.top - g * 6 && !(t.box[2] < left + g * 6 && wd <= g * 4 && t.box[0] < left + g * 3)) sy.chT.push({ kind: 'chord', box: t.box.slice() });
          else if (cy > q.bot + g * 1.2 && cy < yHi && t.box[3] - t.box[1] >= g * .9) sy.lyT.push({ kind: 'lyric', box: t.box.slice() }); });
        const pg = pages[sy.mi] = pages[sy.mi] || { ch: [], ly: [] }; sy.chT.forEach(t => pg.ch.push(t)); sy.lyT.forEach(t => pg.ly.push(t)); });
      Object.keys(pages).forEach(mi => { const pg = pages[mi], c = canvases[+mi]; if (!c) return;
        p = p.then(() => readChords(c, { texts: pg.ch }, (k, n) => { if (opt.onStatus) opt.onStatus('멜로디 코드 읽는 중… ' + (+mi + 1) + '쪽 ' + k + ' / ' + n, {phase:'mc',page:+mi + 1,item:k,count:n}); })).catch(() => 0).then(()=>{pg.ch.forEach(item=>L.reviewChords.push({page:+mi,type:'chord',item,partKind:'melody',partIndex:0}));})
             .then(() => readLyrics(c, { texts: pg.ly, melody:true }, (k, n) => { if (opt.onStatus) opt.onStatus('멜로디 가사 읽는 중… ' + (+mi + 1) + '쪽 ' + k + ' / ' + n, {phase:'ml',page:+mi + 1,item:k,count:n}); })).catch(() => 0); });
      return p; };
    return partTones(canvases,L).then(types=>{
      L.guitarTypes=types;
      return partNumbers(canvases, models, L, opt.onStatus);
    }).then(nRead => opt.melodyText === false ? nRead : readMel().then(() => nRead)).then(nRead => {
      opt.onStatus?.('파트별 음표와 박자 맞추는 중…',{phase:'pack'});
      const info = { systems: L.systems.length, tabParts: L.tabParts, numbers: nRead, bad: [], fixed: 0, counts: [] };
      L.systems.forEach((sy, k) => {
        const G = sy.tabs.length ? sy.tabs[0].gap : (sy.nb.g || 17), D = G * 2.5, nx = L.systems[k + 1];
        let exp = sy.no != null && nx && nx.no != null ? nx.no - sy.no : 0;
        const left0 = sy.tabs.length ? Math.min.apply(null, sy.tabs.map(t => t.x0)) : 0, hEnd = sy.nb ? (sy.nb.headEnd || 0) : left0 + G * 6;
        // 사진 왼쪽 그림자가 마디선으로 잡혀도, 내용이 없는 잘린 여백은 첫 마디에 넣지 않는다.
        const margin = sy.nb?.bars?.[0];
        const emptyLeft = !hEnd && margin?.cutL && !margin.units && !margin.events?.length &&
          margin.x1 < canvases?.[sy.mi]?.width*.18 && sy.tabs.some(t =>
            (t.bars || []).some(x => Math.abs(x-margin.x1)<G));
        const startEdge = emptyLeft ? margin.x1 : hEnd;
        const lists = []; if (sy.nb) { const nbB = (sy.nb.bars || []).slice(); while (nbB.length > 1 && !nbB[nbB.length - 1].units && !(nbB[nbB.length - 1].events || []).length) nbB.pop();   /* 끝 마디선 뒤의 빈 여백은 마디가 아님 */ lists.push(partEdgeList(nbB.map(b => b.x1).filter(x => x > 0), D)); }
        sy.tabs.forEach(t => { const xs = (t.bars || []).slice(); if (!xs.some(x => Math.abs(x - t.x1) <= D)) xs.push(t.x1); lists.push(partEdgeList(xs, D)); });
        /* 줄 맨 앞의 마디선(되돌이 시작 등)은 마디 끝이 아니라 첫 마디의 시작 */
        let left = left0; const body = lists.map(a => a.filter(x => { if (x <= startEdge + D) { if (x > left) left = x; return false; } return true; }));
        const pool = []; body.forEach((a, si) => a.forEach(x => pool.push({ x, si }))); pool.sort((a, b) => a.x - b.x);
        const cl = []; pool.forEach(o => { const c = cl[cl.length - 1]; if (c && o.x - c.x0 <= G * 1.3) { c.xs.push(o.x); c.st.add(o.si); } else cl.push({ x0: o.x, xs: [o.x], st: new Set([o.si]) }); });
        cl.forEach(c => { c.xs.sort((a, b) => a - b); c.x = c.xs[c.xs.length >> 1]; });
        const strong = lists.length >= 2 ? cl.filter(c => c.st.size >= 2) : cl;
        let use = strong.slice();
        const vec=sy.nb && melodyVectorStaff(canvases?.[sy.mi],sy.nb,shapes);
        if (vec) {
          sy.vectorNotes=vec.restore;
          if (!sy.tabs.length && exp>0) {
            const edges=partEdgeList(vec.bars.filter(x=>x>startEdge+D),D);
            const same=edges.length===use.length && edges.every((x,i)=>Math.abs(x-use[i].x)<G*.45);
            if (!same && edges.length===exp && edges.every((x,i)=>x-(i?edges[i-1]:startEdge)>4*G) &&
                use.length && Math.abs(edges.at(-1)-use.at(-1).x)<G*1.3) {
              (info.barRepairs || (info.barRepairs=[])).push({page:sy.mi+1,line:k+1,before:use.length,after:exp,x:edges,source:'pdf'});
              use=edges.map(x=>({x,st:new Set([0])}));
            }
          }
        }
        // 기존 합의에서 빠진 후보만 확인한다. 번호로 이미 맞은 줄은 변경하지 않는다.
        if (opt.alignedBarLines && sy.nb && sy.tabs.length >= 2 && (!exp || use.length < exp) &&
            cl.length > strong.length && use.length) {
          try {
            const pixels = opt.alignedBarLines(canvases[sy.mi], [sy.nb, ...sy.tabs], G);
            const ends = [Math.max(left, hEnd), ...strong.map(c => c.x)];
            const accepted = cl.filter(c => c.st.size === 1 &&
              c.x < ends[ends.length - 1] && ends.every(x => Math.abs(x - c.x) > G * 4) &&
              pixels.some(x => Math.abs(x - c.x) <= Math.max(2, G * .3)));
            const separated = accepted.every((c, i) => !i || c.x - accepted[i-1].x > G * 4);
            if (accepted.length && separated && (!exp || use.length + accepted.length <= exp)) {
              use = use.concat(accepted).sort((a,b) => a.x - b.x);
              (info.barRepairs || (info.barRepairs = [])).push({
                page: sy.mi + 1, line: k + 1, before: strong.length, after: use.length,
                x: accepted.map(c => c.x)
              });
            }
          } catch (err) { console.warn('마디선 교차 검증 생략', err); }
        }
        // Ignore a misread row number when melody and TAB independently agree on every boundary.
        if(L.bassMelody && exp && use.length!==exp && strong.length===body[1].length && strong.length>=2){
          info.numberConflicts??=[];info.numberConflicts.push(k+1);
          nx.no=sy.no+strong.length; exp=strong.length;
        }
        if (exp && use.length !== exp) {   /* 마디 번호로 안 마디 수와 다르면: 모자라면 한 단만 찾은 선 중 마디를 가장 고르게 나누는 선을 더하고, 남으면 가장 덜 믿을 선(찾은 단이 적고 좁은 마디를 만드는 선)을 뺀다 */
          const weak = cl.filter(c => use.indexOf(c) < 0), xsOf = a => [left].concat(a.map(c => c.x));
          while (use.length < exp && weak.length) { let bi = -1, bw = -1; weak.forEach((c, i) => { const xs = xsOf(use.concat([c]).sort((p, q) => p.x - q.x)), j = xs.indexOf(c.x), w = Math.min(c.x - xs[j - 1], (xs[j + 1] != null ? xs[j + 1] : c.x + 1e9) - c.x); if (w > bw) { bw = w; bi = i; } }); if (bi < 0 || bw < G * 3) break; use.push(weak.splice(bi, 1)[0]); use.sort((p, q) => p.x - q.x); }
          while (use.length > exp && use.length > 1) { let bi = -1, bs = 1e9; for (let i = 0; i < use.length - 1; i++) { const xs = xsOf(use), w = Math.min(use[i].x - xs[i], use[i + 1].x - use[i].x), sc = use[i].st.size * 1e6 + w; if (sc < bs) { bs = sc; bi = i; } } if (bi < 0) break; use.splice(bi, 1); }
          if (use.length !== exp) info.bad.push({ line: k + 1, no: sy.no, want: exp, got: use.length });
        }
        /* 박자 기호(C) 조각이 숫자로 읽힌 것 (그 PDF 첫 줄: 두 타브 단의 같은 자리 x=364 에 8·0): TAB 글자가 있는 줄에서, 머리글 바로 뒤(칸 4개 안)에 모든 타브 단이 같은 가로 자리에 「숫자」를 가지면 음이 아니라 박자 기호 → 머리글 끝을 그 뒤로 민다 */
        let head = hEnd; if (sy.tabs.length >= 2 && sy === L.systems.find(q => q.tabs.length) /* 박자 기호는 타브가 처음 나오는 줄에만 */ && sy.tabs.every(t => t.header && t.header.tab)) { const m = models[sy.mi], zone = t => (m.digits || []).filter(d => !d.ignored && !d.reject && d.y >= t.top - G * .3 && d.y <= t.bot + G * .3 && d.x > hEnd && d.x <= hEnd + G * 4);
          // 한 쪽만 찍은 사진의 첫 합주음도 같은 가로 위치에 온다. 서로 다른 줄에서
          // 실제 기둥이 확인된 음을 공통 박자표로 지우지 않는다.
          const zones=sy.tabs.map(zone);
          for (const d of zones[0]) {
            const aligned=zones.map(z=>z.filter(e=>Math.abs(e.x-d.x)<=3));
            if (aligned.some(z=>!z.length) || d.x+G*.6<=head) continue;
            const stems=aligned.flatMap((z,i)=>z.filter(e=>e.pixelStem).map(e=>(e.y-sy.tabs[i].top)/sy.tabs[i].gap));
            if (stems.length>=2 && Math.max(...stems)-Math.min(...stems)>1.5) continue;
            head=d.x+G*.6;
          }
        }
        sy.edges = [left].concat(use.map(c => c.x)); sy.count = use.length; sy.head = head; info.counts.push(sy.count);
        body.forEach((a, si) => { if (a.length !== use.length) info.fixed++; });
      });
      /* 박자표: 이 그림체는 타브의 박자 기호(C)를 숫자로 못 읽는다(그 PDF: 1/8 로 읽음) → 오선에서 박자가 다 읽힌 마디들의 길이(16분음표 수)가 가장 흔한 값으로 정한다. 그것도 없으면 타브가 읽은 값(분자가 2 이상일 때만), 아니면 4/4 */
      let ts = null; { const cnt = {}; L.systems.forEach(sy => { if (sy.nb) (sy.nb.bars || []).forEach(b => { if (b.full && b.units > 0) cnt[b.units] = (cnt[b.units] || 0) + 1; }); }); const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0], u = +top || 0;
        if (u && cnt[top] >= 3) ts = u === 16 ? [4, 4] : u === 12 ? [3, 4] : u === 8 ? [2, 4] : u === 24 ? [6, 4] : u === 20 ? [5, 4] : null;
        // 뒤쪽 줄의 숫자 하나로 첫 박자표를 바꾸지 않는다. 뒤쪽 후보는 여러 단의 합의가 필요하다.
        const meters = new Map();
        for (const sy of L.systems) for (const t of sy.tabs) {
          const tm=t.header?.time, n=+tm?.n, d=+tm?.d;
          if (!(n>=2 && [2,4,8].includes(d))) continue;
          const key=n+'/'+d, vote=meters.get(key) || {sig:[n,d],first:false,count:0};
          if (sy===first) vote.first=true;
          vote.count++; meters.set(key,vote);
        }
        const m=[...meters.values()].filter(v=>v.first || v.count>=2)
          .sort((a,b)=>Number(b.first)-Number(a.first) || b.count-a.count)[0];
        if (m && (!ts || (m.first && m.sig[0]===2 && m.sig[1]===2 && u===16 && m.count>=2))) ts=m.sig;
        if (!ts) ts=[4,4];
      }
      // 단독 오선에서 기둥이 오선 높이와 일치하면 마디선으로 오인할 수 있다.
      // 번호로 확인된 줄은 유지하고, 검은 머리와 4분음표 한 개 분량의 빈 박을 함께 확인한다.
      L.systems.forEach((sy,k)=>{
        const q=sy.nb, canvas=canvases?.[sy.mi];
        if (!q || sy.tabs.length || !canvas || sy.no!=null || !q.bars || !(q.g>=10)) return;
        const g=q.g, unit=16*ts[0]/ts[1];
        for (let i=1;i<sy.edges.length-1;i++) {
          const x=sy.edges[i], j=q.bars.findIndex(b=>b.x1===x);
          const a=q.bars[j], b=q.bars[j+1];
          if (!a || !b || a.x0!==sy.edges[i-1] || b.x1!==sy.edges[i+1] ||
              !a.units || !b.units || a.units+b.units+4!==unit ||
              !b.events[0]?.rest || b.events[0].x-x<2*g ||
              !a.events.some(e=>!e.rest) || a.events.some(e=>x-e.x<1.5*g)) continue;
          const left=Math.floor(x-1.5*g), y=Math.floor(q.bot-g), size=Math.ceil(2*g);
          if (left<0 || y<0 || x+g>canvas.width) continue;
          const px=canvas.getContext('2d').getImageData(left,y,size,size).data;
          const ink=(dx,dy)=>px[4*((Math.round(q.bot+dy*g)-y)*size+Math.round(x+dx*g)-left)+1]<155;
          if (![-.66,-.5,-.34].every(d=>[-.8,-.55,-.3,0].every(u=>ink(u,d)) &&
              !ink(-1.35,d) && !ink(.4,d))) continue;
          sy.extraNotes=(sy.extraNotes||[]).concat({x,step:1,units:4,head:'fill',rest:false});
          sy.edges.splice(i,1); sy.count--; info.counts[k]--; info.fixed++;
        }
      });
      info.timeSig = ts; info.bpm = L.bpm || 0; info.printedBpm=L.printedBpm || 0;
      /* 타브 파트 */
      const parts = [], repairs = new Map();
      const run = (k) => { const ms = models.map((m, mi) => !m || !m.staves ? m : Object.assign({}, m, { noteBeat: null, staves: L.systems.filter(sy => sy.mi === mi && sy.tabs[k]).map(sy => Object.assign({}, sy.tabs[k], { partEdges: sy.edges, partHead: sy.head })) }));
        const tab = toTab(ms, Object.assign({}, opt, { lyrics: false, timeSig: ts, bpm: L.bpm || opt.bpm || 0 })), unit = 16 * tab.timeSig[0] / tab.timeSig[1], out = []; let ptr = 0;
        const rst = { bars: 0, fit: 0, changed: 0, miss: 0, rest3: 0 }; if (opt.rhythmDebug) rst.dbg = [];
        L.systems.forEach(sy => { if (sy.tabs[k]) { const mine = []; for (let i = 0; i < sy.count; i++) { const b = tab.bars[ptr++] || { beats: settle([], unit) }; b._x = [i === 0 ? Math.max(sy.edges[0], sy.head || 0) : sy.edges[i], sy.edges[i + 1]]; out.push(b); mine.push(b); } if (opt.rhythm !== false) { try { partRhythm(canvases[sy.mi], sy.tabs[k], mine, unit, rst, ts[0]===4 && ts[1]===4 && opt, tab.tuning, repairs, ms[sy.mi]); } catch (e) { /* 그림을 못 읽으면 엔진이 읽은 대로 */ } } } else for (let i = 0; i < sy.count; i++) out.push({ beats: [{ units: ALLOWED.includes(unit) ? unit : 16, notes: [], rest: true }], at: { page: sy.mi, edge: sy.edges[i + 1], raw: unit, timed: 1, n: 1 } }); });
        tab.report.rhythm = rst; tab.report.notes = out.reduce((a, b) => a + b.beats.reduce((c, bt) => c + bt.notes.length, 0), 0);
        tab.bars = out; tab.systems = info.counts.slice(); tab.report.measures = out.length; tab.report.systems = info.counts.slice(); return tab; };
      for (let k = 0; k < L.tabParts; k++) parts.push({ kind: 'tab', index: k + 1, guitarType: L.guitarTypes[k] || '', tab: run(k), lines: L.systems.filter(sy => sy.tabs[k]).length });
      /* 멜로디 파트 (2단계, 12-15 21:02 수호: 「보컬 멜로디 악보를 만들지 못했어」 — 19:51 판은 마디마다 쉼표 + 가사 + 코드뿐이었다):
         오선 읽기(notebeat.js)가 찾은 음표·쉼표를 그대로 옮긴다 — 음높이 = 자리(step, 맨 아랫줄 = 0 = 높은음자리표의 미) + 조표, 길이 = 읽은 길이.
         확실하지 않은 마디(doubt)는 읽은 대로 그리고 초록 테두리로 알린다(19:28 수호: 「초록 테두리로 해」): 길이의 합이 한 마디와 다름 · 못 쓰는 길이(32분 등) · 임시표(♯인지 ♮인지 모름 → 조표에 걸린 음이면 제자리, 아니면 반음 올림으로 봄) · x 표 음(높이 없음) · 가사는 있는데 음을 하나도 못 읽음.
         가사는 글자마다 가장 가까운 음에, 코드는 그 자리(또는 바로 뒤)의 박에 붙인다. 붙임줄은 반복 전개 뒤 확인한다. */
      const t0 = L.bassMelody ? {...parts[0].tab,tuning:STD[6].slice(),strings:6,instrument:"electric"} : parts[0]?.tab || soloTab(L,ts,opt,canvases), unit = 16 * t0.timeSig[0] / t0.timeSig[1], whole = ALLOWED.includes(unit) ? unit : 16, mel = [], melRaw = [], doubt = new Set(); let words = 0, chordsN = 0, melNotes = 0, melFix = 0;
      let melodyKey=t0.key;
      const keys=parts.map(p=>p.tab.key).filter(Boolean);
      if (opt.printedSharps && keys.some(k=>k.accidentals!==melodyKey?.accidentals)) {
        const votes=[];
        for (const sy of L.systems) {
          if (!sy.nb || !sy.nb.headEnd) continue;
          try {
            const n=opt.printedSharps(canvases[sy.mi],sy.nb);
            if (n) votes.push(n);
          } catch (_) { break; }
          if (votes.length>=4) break;
        }
        if (votes.length>=2 && votes.every(n=>n===votes[0])) {
          melodyKey=keys.find(k=>k.accidentals===votes[0]) || melodyKey;
        }
      }
      // Use matching printed flat signs on *both* clefs. A chord's b is not a key change.
      if(L.bassMelody)for(const sy of L.systems){
        const x0=sy.tabs[0].x0,g=sy.nb.g;
        const marks=q=>(canvases[sy.mi]?._partText||[]).filter(t=>t.str==='b' &&
          t.x>x0+3*g && t.x<x0+12*g && t.y>=q.top-.3*g && t.y<=q.bot+.3*g).map(t=>t.x).sort((a,b)=>a-b);
        const u=marks(sy.nb),v=marks(sy.bass);
        if(u.length && u.length<=7 && u.length===v.length &&
          u.every((x,i)=>Math.abs(x-v[i])<.3*g && (!i||Math.abs(x-u[i-1]-g)<.38*g))){
          const name=['C','F','Bb','Eb','Ab','Db','Gb','Cb'][u.length], tonic=(5*u.length)%12;
          sy.printKey={name,mode:'major',tonic,doPc:tonic,accidentals:-u.length,korean:name+'장조',fit:1};
        }
      }
      if(L.systems[0]?.printKey)melodyKey=parts[0].tab.key=L.systems[0].printKey;
      const tun = (t0.tuning || STD[6]).slice(), place = p => { let sI = 0; for (let k = 0; k < tun.length; k++) if (tun[k] <= p && p - tun[k] <= 24) sI = k; return { string: sI, fret: Math.max(0, p - tun[sI]), pitch: p }; };
      let lastP = 71;
      L.systems.forEach(sy => { const q = sy.nb, g = q ? q.g || 17 : 17;
      const NATP = [0, 2, 4, 5, 7, 9, 11], kAcc = ((sy.printKey||melodyKey)?.accidentals) || 0, keyAlt = [0, 0, 0, 0, 0, 0, 0];
      [3, 0, 4, 1, 5, 2, 6].slice(0, Math.max(0, kAcc)).forEach(L2 => { keyAlt[L2] = 1; }); [6, 2, 5, 1, 4, 0, 3].slice(0, Math.max(0, -kAcc)).forEach(L2 => { keyAlt[L2] = -1; });
        if(sy.printKey)for(let n=0;n<sy.count;n++)parts[0].tab.bars[mel.length+n].printedKey=sy.printKey;
        const lys = (sy.lyT || []).filter(t => t.value && !t.deleted), chs = (sy.chT || []).filter(t => t.value), allEv = (sy.extraNotes || []).slice(); if (q) (q.bars || []).forEach(nbB => (nbB.events || []).forEach(e => allEv.push(e)));
        // 괄호 대사는 해당 마디의 별도 문구다. 음절 수나 음표 자리 계산에는 넣지 않는다.
        const spoken=lys.filter(t=>t.narration);
        const printed=melodyWords(lys.filter(t=>!t.narration),canvases[sy.mi]);
        let readMelody;
        try { if (q && opt.melodyReader) readMelody = opt.melodyReader(canvases[sy.mi], q, g); }
        catch (err) { console.warn('멜로디 재검사 생략',err); }
        for (let i = 0; i < sy.count; i++) { const a = sy.edges[i], b = sy.edges[i + 1], bi = mel.length, barAlt = {}; let bad = false, badR = false, badP = false;
          const uncertainAlt=new Set();
          const original = allEv.filter(e => e.x > a + 1 && e.x <= b - 1).sort((p2, q2) => p2.x - q2.x);
          const raw = readMelody ? readMelody(original, unit, a, b, kAcc>=0 ? keyAlt : null) : original;
          const timed = melodyRestGrid(raw,unit,g,a,b,bi===0 ? sy.head : 0);
          const checked = melodyXGrid(timed,unit,g,a,b,canvases[sy.mi],q);
          const shaped = melodyShapeGrid(checked,unit,g,a,b,canvases[sy.mi],q);
          const src = sy.vectorNotes ? sy.vectorNotes(shaped,a,b,unit) : shaped;
          if (src!==shaped) (info.vectorMelody || (info.vectorMelody=[])).push(bi+1);
          // 기존 TAB 정렬에는 재검사 전에도 박자가 맞았던 기준점만 사용한다.
          let tabTiming = null;
          if (src !== original) {
            const doubled = original.map(e => ({ x:e.x, units:e.rest ? e.units : 2*e.units }));
            tabTiming = doubled.every(e=>ALLOWED.includes(e.units)) &&
              doubled.reduce((n,e)=>n+e.units,0)===unit ? doubled : [];
          }
          // 보컬만 다시 읽을 때 두 기타의 기존 정렬 기준을 바꾸지 않는다.
          if (src!==shaped && shaped===original) {
            if (original.every(e=>ALLOWED.includes(e.units)) && original.reduce((n,e)=>n+e.units,0)===unit)
              tabTiming=original;
            else if (original.some(e=>!ALLOWED.includes(e.units))) tabTiming=[];
          }
          const evs = src.map(e => { let u = e.units; if (!ALLOWED.includes(u)) { bad = true; badR = true; u = fitUnits(Math.max(1, u)); }
            if (e.rest) return { x: e.x, units: u, notes: [], timed: true };
            let p, altered=false;
            if (e.step == null) { p = lastP; bad = true; badP = true; }
            else {
              const k = 2 + e.step, L2 = ((k % 7) + 7) % 7;
              let alt = barAlt[e.step] ?? keyAlt[L2];
              if (e.acc) {
                const printed = e.printedNatural ? 0 : melodyAccidental(canvases[sy.mi],q,g,e,a);
                if (printed == null) {
                  alt = keyAlt[L2] ? 0 : (kAcc < 0 ? -1 : 1);
                  uncertainAlt.add(e.step);
                  bad = true; badP = true;
                } else {
                  alt = printed;
                  uncertainAlt.delete(e.step);
                }
                barAlt[e.step] = alt;
              }
              altered=alt!==keyAlt[L2];
              p = 60 + 12 * Math.floor(k / 7) + NATP[L2] + alt;
            }
            lastP = p; melNotes++;
            const note=place(p);
            if (e.printedX) note.dead=true;
            const pitchUncertain=e.step==null || uncertainAlt.has(e.step);
            if (!pitchUncertain && e.head!=='x') {
              note._step=e.step;
              if (altered) note._altered=true;
              else if (!e.acc) note._plain=true;
            }
            if (e.tieStart) note._start=true;
            if (e.tieEnd) note._stop=true;
            const evt={ x: e.x, units: u, notes: [note], timed: true, staffStep:e.step, pitchUncertain, unknownHead:e.head==='x' };
            if (e.graceStep!=null && !uncertainAlt.has(e.graceStep)) {
              const k=e.graceStep+2, degree=(k%7+7)%7;
              evt.grace=[place(60+12*Math.floor(k/7)+NATP[degree]+(barAlt[e.graceStep]??keyAlt[degree]))];
            }
            return evt; });
          const C = chs.filter(t => t.box[0] >= a - g * .8 && t.box[0] < b - g * .8).sort((p2, q2) => p2.box[0] - q2.box[0]).map(t => ({ x: t.box[0], v: String(t.value || t.guess).replace(/♭/g, 'b').replace(/♯/g, '#') }));
          const W = printed.filter(w=>w.x>a && w.x<=b);
          const noPrintedEvent=!evs.length,preAdjust=evs.map(e=>e.units);
          if (!evs.length) { evs.push({ x: (a + b) / 2, units: whole, notes: [], timed: true, wholeRest: true }); if (W.length) { bad = true; badP = true; } }
          else { const sum0 = evs.reduce((n, e) => n + e.units, 0);
            /* 이 그림체는 오선 읽기가 묶인 8분음표를 16분음표로 읽을 때가 있다(그 PDF 4·6마디: 쉼표는 맞고 음표만 절반 길이). 음표 길이를 모두 두 배로 하면 한 마디가 딱 맞을 때만 그렇게 고친다 — 맞지 않으면 읽은 대로 두고 초록 */
            if (sum0 !== unit) { const nt = evs.filter(e => e.notes.length), dbl = sum0 + nt.reduce((n, e) => n + e.units, 0); if (nt.length && dbl === unit && nt.every(e => ALLOWED.includes(e.units * 2))) { nt.forEach(e => { e.units *= 2; }); melFix++; } else { bad = true; badR = true; } } }
          C.forEach(c => { const cand = evs.filter(e => e.x >= c.x - g * .6), e = cand.find(e2 => !e2.chord) || evs[evs.length - 1]; e.chord = e.chord ? e.chord + ' ' + c.v : c.v; chordsN++; });
          words+=new Set(W.map(w=>w.box)).size;
          putMelodyWords(evs,W,g);
          const narration=spoken.filter(t=>{ const x=(t.box[0]+t.box[2])/2; return x>a && x<=b; })
            .map(t=>t.narration).join(' ');
          melRaw.push({ evs, narration, printed:W, symbols:C, gap:g, tabTiming, bad, badR, badP, at: { page: sy.mi, left:a, edge: b, top:q?.top, raw: evs.reduce((n, e) => n + e.units, 0), timed: evs.length, n: evs.length,
            review:{reasons:[...(badR?['melody-rhythm']:[]),...(badP?['melody-pitch']:[]),...(noPrintedEvent&&q?['inferred-rest']:[]),...(preAdjust.length&&preAdjust.some((u,k)=>u!==evs[k]?.units)?['settled-duration']:[]),...(src!==original?['melody-rechecked']:[])]} } }); mel.push(null); } });
      /* 같은 줄의 단끼리 박 자리 맞추기 (아이디어 2, 12-15 21:44 수호: 「나머지도 한번에 시작해'」): 한 줄의 단들은 같은 박이 같은 가로 자리에 그려진다.
         박자가 한 마디 딱 맞게 읽힌 단(타브: partRhythm 이 맞춘 마디, 멜로디: 길이 합이 맞은 마디)의 「가로 자리 → 마디 안 시각」을 모아, 안 맞은 단의 박을 그 시각에 놓는다.
         박 사이의 칸이 그 박의 길이가 되고(기둥으로 읽은 길이가 더 짧으면 그 길이 + 쉼표), 합은 늘 한 마디가 된다 */
      // 인쇄된 마디 번호로 두 결과를 대조한다. 반복을 펼친 뒤에는 기존 초록 마디
      // 매핑으로 모든 연주 위치에서 같은 확인 표시를 볼 수 있다.
      const melStep = async () => {
        const rows = [];
        let at = 0;
        L.systems.forEach((sy,i) => {
          if (sy.nb) rows.push({sy, start:at, line:i+1});
          at += sy.count;
        });
        const audit = info.homr = { missing:0, status:'unavailable', lines:rows.length, read:0, bars:0, kept:0,
          lineMiss:0, compared:0, same:0, review:0, decisions:[] };
        if (typeof opt.melodyRead !== 'function' || !rows.length) return;
        let xs;
        const strips = [];
        try {
          for (const [j,{sy}] of rows.entries()) {
            const q = sy.nb, g = q.g || 17, c = canvases[sy.mi], prev = rows[j-1]?.sy;
            const prevBot = prev?.mi === sy.mi ? (prev.tabs.at(-1)?.bot ?? prev.nb.bot) + g : 0;
            const y0 = Math.max(0,Math.round(Math.max(prevBot,q.top-g*5.2)));
            const y1 = Math.min(c.height,Math.round(Math.min(sy.tabs.length ? sy.tabs[0].top-g : Infinity,q.bot+g*8)));
            if (y1 <= y0) throw new Error('멜로디 줄 범위가 잘못되었습니다.');
            const o = document.createElement('canvas');
            o.width = c.width; o.height = Math.max(8,y1-y0);
            const x = o.getContext('2d');
            x.fillStyle = '#fff'; x.fillRect(0,0,o.width,o.height);
            x.drawImage(c,0,y0,c.width,y1-y0,0,0,c.width,y1-y0);
            strips.push(o);
          }
          xs = await opt.melodyRead(strips);
        } catch (_) { xs = null; }
        finally { for (const o of strips) o.width = o.height = 1; }
        // 중간 줄이 누락되어 인덱스가 이동한 배열은 한 줄도 덮어쓰지 않는다.
        const aligned = Array.isArray(xs) && xs.length === rows.length;
        for (const [j,{sy,start,line}] of rows.entries()) {
          const H = aligned && xs[j] ? musicXmlBars(xs[j]) : null;
          if (H?.length) audit.read++;
          const match = !!H?.length && H.length === sy.count;
          if (!match) audit.lineMiss++;
          for (let i = 0; i < sy.count; i++) {
            const bi = start+i, mr = melRaw[bi];
            if (!mr) continue;
            if (match && H[i].length) audit.compared++;
            else audit.missing++;
            const result = match ? compareMelody(mr,H[i],unit,tun) :
              {choice:'web',reason:H?.length ? '한 줄의 마디 수 불일치' : '외부 결과 없음',review:false,differences:[]};
            audit.decisions.push({bar:bi+1,line,...result});
            if (result.same) {
              audit.same++;
              // 인쇄된 음의 추정 높이를 두 엔진이 독립적으로 확인했다.
              if (!mr.badR && mr.evs.some(e=>e.notes.length) && !mr.evs.some(e=>e.unknownHead)) mr.badP=mr.bad=false;
            }
            if (result.review) { audit.review++; doubt.add(bi); }
            if (result.choice === 'web') { audit.kept++; continue; }
            melNotes += applyMelody(mr,H[i],place,sy,i,unit);
            audit.bars++;
          }
        }
        audit.status = audit.missing || audit.lineMiss ? (audit.compared ? 'partial' : 'failed') : 'ok';
        if (audit.status === 'failed') audit.error = 1;
      };
      return melStep().then(() => {
      const cross = { tab: 0, mel: 0, skip: 0 };
      if (opt.cross !== false) { const pieces = u => { const o = []; let left = u, gd = 0; while (left > 0 && gd++ < 8) { const a2 = [16, 8, 4, 2, 1].find(v => v <= left); if (!a2) break; o.push(a2); left -= a2; } return left > 0 ? null : o; };
        for (let bi = 0; bi < melRaw.length; bi++) { const A = [], src0 = { k: '' }, addA = (x, t) => { if (x == null) return; const q2 = A.find(o => Math.abs(o.x - x) <= 4); if (q2) { if (Math.abs(q2.t - t) > .01) q2.bad = 1; } else A.push({ x, t, k: src0.k }); };
          const mr = melRaw[bi]; src0.k = 'm'; const anchors = mr.tabTiming || mr.evs; if (!mr.badR && anchors.length > 1) { let t = 0; anchors.forEach(e => { if (!e.xg) addA(e.x, t); t += e.units; }); }   /* homr 로 바꾼 마디의 어림한 자리(xg)는 기준으로 쓰지 않음 */
          src0.k = 't'; parts.forEach(pt => { const b = pt.tab.bars[bi]; if (!b || !b._fit || !b._x) return; let t = 0; b.beats.forEach(bt => { if (bt.src && bt.src.x != null && bt.notes.length) addA(bt.src.x, t); t += bt.units; }); });
          const mono = a2 => { for (let i = 1; i < a2.length; i++) if (a2[i].t <= a2[i - 1].t) return false; return true; }; let An = A.filter(o => !o.bad).sort((p2, q2) => p2.x - q2.x); if (!mono(An)) { const tt = An.filter(o => o.k === 't'), mm = An.filter(o => o.k === 'm'); An = tt.length >= 2 && mono(tt) ? tt : mm.length >= 2 && mono(mm) ? mm : []; }   /* 멜로디·타브 기준점이 어긋나면 한쪽만으로 */
          if (An.length < 2) continue;
          const tOf = x => { const n = An.length; if (x <= An[0].x) { const per = (An[1].x - An[0].x) / (An[1].t - An[0].t); return Math.max(0, An[0].t - (An[0].x - x) / per); } if (x >= An[n - 1].x) { const per = (An[n - 1].x - An[n - 2].x) / (An[n - 1].t - An[n - 2].t); return Math.min(unit - 1, An[n - 1].t + (x - An[n - 1].x) / per); } for (let i = 1; i < n; i++) if (x <= An[i].x) return An[i - 1].t + (x - An[i - 1].x) / (An[i].x - An[i - 1].x) * (An[i].t - An[i - 1].t); return 0; };
          const lay = (items) => { /* items: [{x, u(읽은 길이, 0 = 모름), make(units) → 박}] → 새 박 목록 또는 null */ const ts = items.map(o => Math.round(tOf(o.x))); for (let i = 1; i < ts.length; i++) if (ts[i] <= ts[i - 1]) ts[i] = ts[i - 1] + 1; if (!ts.length || ts[ts.length - 1] >= unit || ts[0] < 0) return null;
            const out = []; if (ts[0] > 0) { const pc = pieces(ts[0]); if (!pc) return null; pc.forEach(u => out.push({ units: u, notes: [], rest: true })); }
            for (let i = 0; i < items.length; i++) { const slot = (i + 1 < ts.length ? ts[i + 1] : unit) - ts[i]; let u = items[i].u && items[i].u <= slot ? items[i].u : slot; if (!(items[i].u && items[i].u <= slot) && ![16, 8, 4, 2, 1].includes(u)) u = [16, 8, 4, 2, 1].find(v => v <= slot);   /* 읽은 길이가 없으면 점 길이는 만들지 않는다 */ out.push(items[i].make(u)); const rem = slot - u; if (rem > 0) { const pc = pieces(rem); if (!pc) return null; pc.forEach(u2 => out.push({ units: u2, notes: [], rest: true })); } }
            return out; };
          parts.forEach(pt => { const b = pt.tab.bars[bi]; if (!b || b._fit || !b._x || (b.beats.reduce((n2, bt) => n2 + bt.units, 0) === unit && An.filter(o => o.k === 't').length < 2)) return; /* 길이 합이 이미 한 마디인 마디는 다른 타브 단의 확실한 박 자리가 2개 넘게 있을 때만 다시 놓는다(멜로디 기준만으로는 안 함 — homr 멜로디와 함께 67마디가 틀려졌다) */ const nts = b.beats.filter(bt => bt.notes.length); if (!nts.length || nts.some(bt => !bt.src || bt.src.x == null)) return;
            const nb2 = lay(nts.map(bt => ({ x: bt.src.x, u: bt._u || 0, make: u => ({...bt,units:u}) }))); if (nb2) { b.beats = nb2; b._fit = 2; cross.tab++; pt.tab.report.rhythm.cross = (pt.tab.report.rhythm.cross || 0) + 1; } else cross.skip++; });
          // 쉼표에 붙은 코드나 가사가 재배치 중 사라지면 안 된다.
          if (mr.badR && mr.evs.length && !mr.evs[0].wholeRest &&
              !mr.evs.some(e=>!e.notes.length && (e.chord || e.lyric))) { const ne2 = mr.evs.filter(e => e.notes.length); if (ne2.length) { const nb2 = lay(ne2.map(e => ({ x: e.x, u: 0, make: u => ({...e,units:u}) }))); if (nb2) { mr.evs = nb2.map(o => o.timed ? o : Object.assign({ timed: true, x: 0 }, o)); mr.badR = false; mr.bad = mr.badP; cross.mel++; } } } } }
      info.cross = cross;
      /* Claude 줄 읽기를 파트마다 (아이디어 7, 12-15 21:48 수호: 「아직 못한거 한번에 다 하자''」): 파트의 단만 줄마다 잘라 opt.lineRead(줄 그림들, 그 파트의 엔진 결과)에 넘긴다(뷰어: aihelp.js readTab).
         Claude 가 읽은 줄의 마디 수가 엔진과 같을 때만, 엔진이 박자를 못 맞춘 마디(한 마디 합이 틀리거나 그림·도형으로 맞추지 못한 마디)를 Claude 것으로 바꾼다. 이미 맞은 마디는 그대로 */
      const aiStep = () => { if (typeof opt.lineRead !== 'function') return Promise.resolve(); let chain = Promise.resolve(); info.ai = { lines: 0, used: 0 };
        parts.forEach((pt, k) => { const sysI = [], starts = []; let at = 0; L.systems.forEach((sy, si) => { if (sy.tabs[k]) { sysI.push(si); starts.push(at); } at += sy.count; }); if (!sysI.length) return;
          const imgs = sysI.map(si => { const sy = L.systems[si], t = sy.tabs[k], g = t.gap, c = canvases[sy.mi], above = k > 0 ? sy.tabs[k - 1].bot : (sy.nb ? sy.nb.bot : t.top - g * 6), below = sy.tabs[k + 1] ? sy.tabs[k + 1].top : t.bot + g * 6;
            const y0 = Math.max(0, Math.round(Math.max(above + g, t.top - g * 4))), y1 = Math.min(c.height, Math.round(Math.min(below - g, t.bot + g * 4))), o = document.createElement('canvas'); o.width = c.width; o.height = Math.max(8, y1 - y0); const x = o.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, y0, c.width, y1 - y0, 0, 0, c.width, y1 - y0); return o; });
          const counts = sysI.map(si => L.systems[si].count), sub = []; sysI.forEach((si, j) => { for (let i = 0; i < counts[j]; i++) sub.push(pt.tab.bars[starts[j] + i]); });
          chain = chain.then(() => Promise.resolve(opt.lineRead(imgs, Object.assign({}, pt.tab, { bars: sub, systems: counts.slice() }), k)).catch(() => null)).then(t2 => { if (!t2 || !Array.isArray(t2.bars) || !Array.isArray(t2.systems)) return; let p2 = 0;
            t2.systems.forEach((n, j) => { const line = t2.bars.slice(p2, p2 + n); p2 += n; if (j >= counts.length || n !== counts[j]) return; info.ai.lines++;
              line.forEach((cb, i) => { const eb = pt.tab.bars[starts[j] + i]; if (!eb || !cb || !Array.isArray(cb.beats)) return; const ok = eb._fit && eb.beats.reduce((a, bt) => a + bt.units, 0) === unit; if (ok || cb.beats.reduce((a, bt) => a + (bt.units || 0), 0) !== unit) return; eb.beats = cb.beats; eb._fit = 4; info.ai.used++; }); }); }); });
        return chain; };
      return aiStep().then(() => {
      // 같은 음열에도 여러 리듬이 있을 수 있다. 인쇄된 박자가 서로 다른
      // 경우 먼저 찾은 한 마디를 모든 반복에 복사하지 않는다.
      const rep6={tab:0,mel:0,conflicts:0};
      const sumU=b=>b.beats.reduce((n,bt)=>n+bt.units,0);
      function rhythmBank(melody) {
        const patterns=new Map();
        const signature=beats=>beats.filter(b=>b.notes.length).map(b=>{
          const key=n=>melody ? (n.dead ? 'x' : n.pitch) : n.string+':'+(n.dead ? 'x' : n.fret);
          const grace=b.grace?.length ? '('+b.grace.map(key).join(',')+')' : '';
          return grace+b.notes.map(key).sort().join('+');
        }).join('|');
        function add(beats) {
          if (beats.reduce((s,b)=>s+b.units,0)!==unit || beats.some(b=>!ALLOWED.includes(b.units))) return;
          const key=signature(beats);
          if (!key.includes('|')) return;
          const rhythm=beats.map(b=>(b.notes.length ? 'n':'r')+b.units).join('|');
          if (!patterns.has(key)) patterns.set(key,{rhythm,beats});
          else if (patterns.get(key) && patterns.get(key).rhythm!==rhythm) {
            patterns.set(key,null);
            rep6.conflicts++;
          }
        }
        function copy(own) {
          const pattern=patterns.get(signature(own));
          if (!pattern) return;
          const notes=own.filter(e=>e.notes.length);
          // 원래 가사·코드·주법·기둥 좌표는 대상 마디에 속한다.
          // 쉼표에 붙은 글자가 다른 박으로 이동하거나 사라지면 보류한다.
          const same=own.length===pattern.beats.length &&
            own.every((e,i)=>!!e.notes.length===!!pattern.beats[i].notes.length);
          if (!same && own.some(e=>!e.notes.length && (e.chord || e.lyric))) return;
          let j=0;
          return pattern.beats.map((e,k)=>{
            if (e.notes.length) return {...notes[j++],units:e.units};
            if (same) return {...own[k],units:e.units};
            return melody ? {units:e.units,notes:[],timed:true,xg:1} : {units:e.units,notes:[],rest:true};
          });
        }
        return {add,copy};
      }
      for (const pt of parts) {
        const bank=rhythmBank(false);
        for (const b of pt.tab.bars) {
          if (repairs.has(b) && b._fit!==4) bank.add(repairs.get(b));
          else if (b._fit===1) bank.add(b.beats);
        }
        for (const b of pt.tab.bars) {
          if (b._fit===4 || repairs.has(b) || (b._fit===1 && sumU(b)===unit)) continue;
          const beats=bank.copy(b.beats);
          if (beats) { b.beats=beats; b._fit=3; rep6.tab++; }
        }
      }
      const melodyBank=rhythmBank(true);
      melRaw.forEach((mr,i)=>{
        if (!mr.badR && !mr.badP && !doubt.has(i)) melodyBank.add(mr.evs);
      });
      for (const mr of melRaw) {
        if (!mr.badR || mr.badP) continue;
        const events=melodyBank.copy(mr.evs);
        if (events) { mr.evs=events; mr.badR=mr.bad=false; rep6.mel++; }
      }
      info.repeatRhythm = rep6;
      // 다른 파트의 박자 추정에 영향을 주지 않도록 공통 정렬을 마친 뒤 적용한다.
      if (repairs.size) for (const pt of parts) for (const bar of pt.tab.bars) {
        const beats=repairs.get(bar);
        if (!beats || bar._fit===4) continue;
        const count=list=>list.reduce((n,b)=>n+b.notes.length,0);
        pt.tab.report.notes+=count(beats)-count(bar.beats);
        bar.beats=beats;
        bar._fit=1;
      }
      for(const pt of parts)strumRhythm(pt.tab,canvases,unit);
      /* 코드 이름 검산 (아이디어 5): 그 마디의 코드(멜로디 위 코드 이름) 구성음과 타브 음을 견준다. 소리 나는 음(3개 이상)의 절반 넘게가 코드 밖이면 그 마디는 「확인할 마디」.
         지나가는 음이 많은 리프도 있어 고치지는 않고 표시만 한다(초록 테두리 — 그 파트 파일과 공용 파일에만) */
      const chordTones = c => { const r = chordRoot(c); if (!r) return null; const q = String(c).replace(/♭/g, 'b').replace(/♯/g, '#').replace(/^[A-G][b#]?/, ''), t = new Set([r.pc]); let third = r.minor ? 3 : 4, fifth = 7;
          if (/dim|°/.test(q)) { third = 3; fifth = 6; } if (/aug|\+/.test(q)) fifth = 8; if (/sus4/.test(q)) third = 5; else if (/sus2/.test(q)) third = 2; t.add((r.pc + third) % 12); t.add((r.pc + fifth) % 12);
          if (/maj7|M7|Δ/.test(q)) t.add((r.pc + 11) % 12); else if (/7|9|11|13/.test(q)) t.add((r.pc + (/dim7/.test(q) ? 9 : 10)) % 12); if (/6/.test(q)) t.add((r.pc + 9) % 12); if (/9|add2/.test(q)) t.add((r.pc + 2) % 12); if (/11|add4/.test(q)) t.add((r.pc + 5) % 12);
          const sl = /\/([A-G][b#]?)/.exec(q); if (sl) { const b2 = chordRoot(sl[1]); if (b2) t.add(b2.pc); } return t; };
      const chk = { bars: 0, off: 0 };
      parts.forEach(pt => { const dd = new Set(); pt.tab.bars.forEach((b, bi) => { if (sumU(b) !== unit) dd.add(bi); const mr = melRaw[bi]; if (!mr) return; const cs = []; mr.evs.forEach(e => { if (e.chord) String(e.chord).split(' ').forEach(c => cs.push(c)); }); if (!cs.length) return; const T = new Set(); let okc = false; cs.forEach(c => { const t = chordTones(c); if (t) { okc = true; t.forEach(v => T.add(v)); } }); if (!okc) return;
          const ps = []; b.beats.forEach(bt => bt.notes.forEach(n => { if (!n.dead && !n.tieDest && n.pitch != null) ps.push({ v: ((n.pitch % 12) + 12) % 12, u: bt.units }); })); if (ps.length < 3) return; chk.bars++; const near = v => T.has((v + 1) % 12) || T.has((v + 11) % 12), out = ps.filter(o => !T.has(o.v) && !(o.u <= 2 && near(o.v))).length;   /* 8분음표 이하의 반음 이웃음은 지나가는 음으로 봄 */ if (out / ps.length > .5) { chk.off++; dd.add(bi); b._chordOff = 1; } });
        pt.tab.doubt = Array.from(dd).sort((a, b) => a - b); pt.tab.report.doubt = pt.tab.doubt.length; });
      info.chordCheck = chk;
      try { linkParts(L.systems,canvases,melRaw,parts,opt.arcReader); } catch (err) { console.warn('곡선 보정 생략',err); }
      if (opt.repeats!==false) for (const pt of parts) expandSimiles(pt.tab,canvases,unit);
      melRaw.forEach((mr,bi)=>{
        // 외부 엔진이 채운 음이나 뒤늦게 판독한 이음줄에도 인쇄 좌표를 다시 적용한다.
        if (mr.homr || mr.evs.some(e=>e.legatoDest || e.notes[0]?._stop))
          putMelodyWords(mr.evs,mr.printed,mr.gap);
        if (mr.bad) doubt.add(bi);
        mel[bi]={beats:settle(mr.evs,unit),at:mr.at};
        const reasons=mr.at.review?.reasons;
        if(reasons){if(mr.badR&&!reasons.includes('melody-rhythm'))reasons.push('melody-rhythm');if(mr.badP&&!reasons.includes('melody-pitch'))reasons.push('melody-pitch');
          if(mel[bi].beats.length!==mr.evs.length||mel[bi].beats.some((bt,k)=>bt.units!==mr.evs[k]?.units)){if(!reasons.includes('settled-duration'))reasons.push('settled-duration');}}
        if (mr.narration) mel[bi].narration=mr.narration;
      });
      const melTab = Object.assign({}, t0, { bars: mel, systems: info.counts.slice(), key: melodyKey, report: { staves: L.systems.filter(sy => sy.nb).length, measures: mel.length, notes: melNotes, lyrics: words, chords: chordsN, doubt: doubt.size, doubled: melFix, systems: info.counts.slice() }, noteCount: melNotes, doubt: Array.from(doubt).sort((a,b)=>a-b) });
      if(L.bassMelody)mel.forEach((bar,i)=>{bar.printedKey=t0.bars[i].printedKey;});
      parts.unshift({ kind: 'melody', index: 0, tab: melTab });
      info.measures = mel.length; info.lines = L.systems.map(sy => ({ page: sy.mi + 1, no: sy.no, bars: sy.count, tabs: sy.tabs.length, melody: !!sy.nb }));
      /* 되돌이표·1번 2번 끝 (12-15 07:19 수호: 「되돌이표가 있는 악보는 기타파일로 풀때 되돌이표 없는 악보로 변환한다」): 오선 마디선 옆의 점으로 되돌이 시작·끝을 찾고, 마디선 바로 오른쪽 위의 작은 숫자 1·2 를 읽는다 → 연주 순서대로 마디를 늘어놓는다 */
      const N0 = mel.length, st = new Uint8Array(N0), en = new Uint8Array(N0), alt = new Uint8Array(N0), vj = []; let base = 0;
      L.systems.forEach(sy => { const q = sy.nb, c = canvases[sy.mi]; if (q && c && opt.repeats !== false) { const g = q.g || 17;
          try { for (let e = 0; e <= sy.count; e++) { const x = sy.edges[e]; if (e < sy.count && partDots(c, q, x + g * .3, x + g * 1.5)) st[base + e] = 1; if (e >= 1 && partDots(c, q, x - g * 2.6, x - g * .4)) en[base + e - 1] = 1; } } catch (e2) { /* 그림을 못 읽으면 되돌이 없음으로 */ }
          (sy.chT || []).forEach(t => { if (t.value) return; const w = t.box[2] - t.box[0], h = t.box[3] - t.box[1]; if (w > g * 1.6 || h > g * 2.2 || h < g * .7) return; for (let e = 0; e < sy.count; e++) { const dx = t.box[0] - sy.edges[e]; if (dx >= -g * .3 && dx <= g * 2.2) { vj.push({ bar: base + e, mi: sy.mi, box: [t.box[0] - 4, t.box[1] - 4, t.box[2] + 4, t.box[3] + 4] }); break; } } }); }
        base += sy.count; });
      const readV = !vj.length ? Promise.resolve([]) : waitForOcr(engWorker()).then(w => { if (!w) return []; const out = []; let p = w.setParameters({ tessedit_pageseg_mode: '10', tessedit_char_whitelist: '123' });
          vj.forEach(j => { p = p.then(() => w.recognize(crop(canvases[j.mi], j.box))).then(r => { const v = /^[123]$/.exec(String(r.data.text || '').replace(/[\s.]/g, '')); if (v) out.push({ bar: j.bar, n: +v[0] }); }).catch(() => {}); }); return p.then(() => out); }).catch(() => []);
      return readV.then(V => {
        const ends = []; for (let i = 0; i < N0; i++) if (en[i]) ends.push(i);
        // OCR이 완전한 한 쌍을 못 찾을 때만 그림에서 확인한 1·2번을 사용한다.
        if (opt.endingNumber && ends.length) {
          const marks = new Map();
          let offset = 0;
          for (const sy of L.systems) {
            const q = sy.nb, c = canvases[sy.mi];
            if (q && c) for (let j = 0; j < sy.count; j++) {
              try {
                const n = opt.endingNumber(c, sy.edges[j], q.top, q.g || (q.bot-q.top)/4);
                if (n) marks.set(offset+j,n);
              } catch (_) { /* 원본 픽셀을 읽을 수 없으면 OCR만 사용 */ }
            }
            offset += sy.count;
          }
          let start = 0;
          for (const end of ends) {
            for (let i=start; i<=end; i++) if (st[i]) start=i;
            const first = [...marks.keys()].filter(i => i>start && i<=end && marks.get(i)===1);
            if (first.length === 1 && marks.get(end+1)===2) {
              const pair = [{bar:first[0],n:1},{bar:end+1,n:2}];
              const conflict = V.some(v => v.bar >= start && v.bar <= end+1 &&
                !pair.some(u => u.bar===v.bar && u.n===v.n));
              if (!conflict) for (const v of pair) if (!V.some(u => u.bar===v.bar)) V.push(v);
            }
            start = end+1;
          }
        }
        /* 1번 끝: 숫자 1 이 있는 마디부터 그 뒤 첫 되돌이 끝까지. 2번 끝: 그 되돌이 끝 다음에 있는 숫자 2 의 마디 */
        V.filter(v => v.n === 1).forEach(v => { const e = ends.find(x => x >= v.bar); if (e == null) return; const v2 = V.find(u => u.n === 2 && u.bar > e && u.bar <= e + 2); if (!v2) return; for (let i = v.bar; i <= e; i++) alt[i] = 1; alt[v2.bar] = 2; });
        const order = ends.length ? partOrder(N0, st, en, alt) : null;
        info.repeat = { starts: Array.from(st).map((v, i) => v ? i + 1 : 0).filter(Boolean), ends: ends.map(i => i + 1), voltas: V.map(v => v.n + '번=' + (v.bar + 1) + '마디'), from: N0, to: order ? order.length : N0 };
        if (order && order.length > N0 && order.length <= 2000) { parts.forEach(x => { const src = x.tab.bars; if (x.tab.doubt) { const dS = new Set(x.tab.doubt); x.tab.doubt = order.map((j, p2) => dS.has(j) ? p2 : -1).filter(v => v >= 0); } x.tab.bars = order.map(j => JSON.parse(JSON.stringify(src[j]))); const n = x.tab.bars.length, sys = []; for (let k = 0; k < n; k += 4) sys.push(Math.min(4, n - k)); x.tab.systems = sys; x.tab.report.measures = n; x.tab.report.systems = sys.slice(); x.tab.report.notes = x.tab.bars.reduce((a, b) => a + b.beats.reduce((c, bt) => c + bt.notes.length, 0), 0); });
          info.measures = order.length; info.order = order.map(j => j + 1); }
        info.slidePickups=alignSlidePickups(parts);
        info.melodyTies = resolveTies(melTab.bars,info.order);
        if (repairs.size) for (const pt of parts) if (pt.tab!==melTab) resolveTies(pt.tab.bars,info.order,true);
        // 여러 파트는 되돌이 전개의 원본 번호 기준으로 의심 마디만 한 번 묻는다.
        // 한 파트의 길이를 바꾸면 합주 시점도 바뀔 수 있으므로 제안/기록 전용.
        return Promise.resolve(root.AIHelp?.reviewParts&&opt.ai!==false&&opt.measureReview!==false?
          root.AIHelp.reviewParts(parts,models,canvases,{title:opt.title,order:info.order,fresh:!!opt.fresh,chords:opt.chords!==false,tempoOverride:+opt.bpm>0,symbols:[...(L.reviewChords||[]),...(L.reviewTempo||[])]}).catch(()=>null):null).then(review=>{
          if(review)info.measureReview=review;
          return { layout: info, parts, solo:!!L.solo, bassMelody:!!L.bassMelody };
        });
      });
      });
      });
    });
  }

  function summary(r) {
    return (r.unreadBars?.length ? '원본 확인 필요 · '+r.unreadBars.join(', ')+'마디는 음을 읽지 못해 자리를 비워 뒀어요. ' : '') + (r.key ? r.key + ' · ' : '') + `${r.staves}줄 · ${r.measures}마디 · 음 ${r.notes}개` + (r.lyrics ? ` · 가사 ${r.lyrics}개` : '') + (r.solfa ? ` · 계이름 ${r.solfa}개` : '') + (r.rests ? ` · 쉼표 ${r.rests}` : '') +
      (r.bendReview?.length ? " · 벤딩 높이 확인 필요 "+[...new Set(r.bendReview.map(v=>v.bar))].join(", ")+"마디" : "") +
      (r.guessedBeats ? ` · 박자를 못 읽은 박 ${r.guessedBeats}개(4분음표로 둠)` : '') + (r.uncertain ? ` · 확실하지 않은 숫자 ${r.uncertain}개` : '') +
      (r.ai && r.ai.memory ? ` · 전에 고친 답 적용 ${r.ai.memory}개` : '') +
      (r.ai && r.ai.mode === 'ai' ? ` · AI가 고친 숫자 ${r.ai.fixed} · 배운 모양 ${r.ai.taught}` + (r.ai.lyricRead ? ` · AI가 읽은 가사 ${r.ai.lyricRead}줄` : '') : r.ai && r.ai.mode === 'recorded' ? ' · 확실하지 않은 부분은 기록해 뒀어요(나중에 AI가 검사)' : '');
  }

  /* 작은 화면: 사진 고르기 -> 인식 -> [기타프로 파일 저장] (+ opt.actions: [{label, run(tab, bytes, name)}]) */
  function mount(host, opt) {
    opt = opt || {};
    const box = document.createElement('div');
    box.className = 'tabscan';
    box.style.cssText = 'border:1px solid #cfd8e3;border-radius:12px;padding:10px 12px;margin:8px 0;background:#f7fafd;color:#111;font:14px/1.5 system-ui,sans-serif';
    box.innerHTML = '<b>📷 악보 사진 → 기타프로 파일</b> <span style="color:#596579">' + (opt.hint || '타브 악보 사진(여러 장 가능)이나 PDF를 고르면 숫자·마디·박자·가사를 읽어 .gp 파일로 만들어요.') + '</span>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px">' +
      '<label style="display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:8px;background:#1565c0;color:#fff;cursor:pointer;font-weight:700">사진·PDF 고르기<input type="file" accept="image/*,.pdf,application/pdf" multiple hidden data-f></label>' +
      '<input data-t type="text" placeholder="곡 제목" style="padding:7px;border:1px solid #bbb;border-radius:8px;width:150px">' +
      '<input data-b type="number" min="20" max="300" placeholder="템포" style="padding:7px;border:1px solid #bbb;border-radius:8px;width:80px">' +
      '<span data-acts style="display:inline-flex;gap:8px;flex-wrap:wrap"></span></div>' +
      '<label style="display:flex;align-items:center;gap:6px;margin-top:6px;font-weight:600"><input data-solfa type="checkbox"> 모든 음표에 멜로디 계이름 넣기 <span style="color:#d32f2f">(빨간 글씨)</span> <span style="font-weight:400;color:#596579">· 가사가 없어도 넣어요. 체크하지 않으면 넣지 않아요.</span></label>' +
      '<div data-s role="status" style="margin-top:6px;color:#2e4a66;min-height:20px"></div>';
    host.appendChild(box);
    const $ = q => box.querySelector(q), status = t => { $('[data-s]').textContent = t; };
    let last = null;
    // 계이름 체크: 1·2번이 같은 설정(sooho.solfa)을 씀, 처음엔 켜짐(끄면 꺼짐)
    try { $('[data-solfa]').checked = localStorage.getItem('sooho.solfa') !== '0'; } catch (e) { $('[data-solfa]').checked = true; }
    $('[data-solfa]').addEventListener('change', e => { try { localStorage.setItem('sooho.solfa', e.target.checked ? '1' : '0'); } catch (er) { /* 무시 */ } });
    const acts = [{ label: '💾 기타프로 파일 저장', run: (tab, bytes, name) => root.TabGP.save(bytes, name).then(r => { status(root.TabGP.savedText(r)); if (opt.viewer !== false) root.TabGP.openInViewer(bytes, name, box); }).catch(e => { if (!e || e.code !== 'declined') throw e; status('저장을 취소했어요.'); }) }].concat(opt.actions || []);
    const btns = acts.map(a => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = a.label; b.disabled = true;
      b.style.cssText = 'padding:7px 12px;border-radius:8px;border:1px solid #1565c0;background:#fff;color:#1565c0;font-weight:700;cursor:pointer';
      b.onclick = () => { if (!last) return; Promise.resolve(a.run(last.tab, last.bytes, last.name)).catch(e => status('실패: ' + (e && e.message || e))); };
      $('[data-acts]').appendChild(b); return b;
    });
    $('[data-f]').addEventListener('change', e => {
      const files = Array.from(e.target.files || []); e.target.value = '';
      if (!files.length) return;
      const title = $('[data-t]').value.trim() || files[0].name.replace(/\.[^.]+$/, '');
      status('인식 엔진을 준비하는 중…'); btns.forEach(b => { b.disabled = true; });
      recognize(files, { title, bpm: +$('[data-b]').value || 0, solfa: $('[data-solfa]').checked, onProgress: (i, n) => status(`악보를 읽는 중… ${i} / ${n}`), onStatus: t => status(t) }).then(r => {
        const bytes = root.TabGP.writeGp(r.tab), name = title.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80) + '.gp';
        last = { tab: r.tab, bytes, name };
        btns.forEach(b => { b.disabled = false; });
        status('다 읽었어요: ' + summary(r.report));
        if (opt.onResult) opt.onResult(r.tab, bytes, name);
      }).catch(err => { console.error(err); status('읽지 못했어요: ' + (err && err.message || err)); });
    });
    return box;
  }

  root.TabScan = { rowNumber, numberRows, scrollPages:pages=>scrollTab(pages,pages.map(captureRows)), engine: '4.4.136', shortTies, printedRhythm, verifiedMeter, captureFour, guitarPages, guitarLabel, partLayout, partTabs, rhythmFix, musicXmlBars, ready, recognize, readChords, pages, toTab, mount, summary, estimateKey, solfa, solfaMarks, readLyrics, lyricMO, chordParts, songLyrics };
})(typeof window !== 'undefined' ? window : globalThis);

