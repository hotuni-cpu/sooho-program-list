/* 뷰어 독립 인식 모듈. UI, GP 저장, 파트 적용은 호출자가 담당한다. */
(function (root) {
  'use strict';
  // PC에서 읽은 줄은 유지하고 빠진 줄만 웹 엔진에 보낸다. 두 경로가 실패해도 내장 판독은 남는다.
  const HOMR = (() => {
    let pyP = null, pyDesk = null;
    async function desk() {
      try {
        // PC 도우미가 나중에 켜지거나 다시 켜질 수 있어 연결 여부는 매번 갱신한다.
        const d = root.claude?.use ? await root.claude.use('desktop') : await root.SoohoPC?.desktop();
        return d?.fs && d.childProcess ? d : null;
      } catch (_) { return null; }
    }
    const run = async (dk, cmd, timeout=60000) => {
      try { return await dk.childProcess.exec(cmd, {timeout}); }
      catch (_) { return {code:-1, stdout:''}; }
    };
    const installed = async (dk,py) => (await run(dk,py+' -c "import homr, onnxruntime"')).code===0;
    async function findPy(dk) {
      // 기본 파이썬이 지원되지 않거나, 두 번째 파이썬에만 설치한 경우도 있다.
      let first=null;
      const candidates=['py -3.12','py -3.13','py -3.14','py -3.11','python'];
      try {
        const h=await dk.os.homedir();
        if (h && !/["%\r\n]/.test(h)) for (const v of ['312','313','314','311']) {
          const p=h+'\\AppData\\Local\\Programs\\Python\\Python'+v+'\\python.exe';
          if (await dk.fs.exists(p)) candidates.push('"'+p+'"');
        }
      } catch (_) { /* 실행기 경로만 사용 */ }
      for (const py of candidates) {
        const r=await run(dk,py+' -c "import sys;print(sys.version_info[1])"',20000);
        const v=Number(String(r.stdout).trim());
        if (r.code!==0 || !Number.isInteger(v) || v<11 || v>14) continue;
        if (!first) first=py;
        if (await installed(dk,py)) return {py,ready:true};
      }
      return {py:first,ready:false};
    }
    async function prepare(dk,say,viewAsk) {
      let {py,ready}=await findPy(dk);
      if (ready) return py;
      let ok='';
      try { ok=localStorage.getItem('sooho.homr.ok'); } catch (_) {}
      if (ok!=='y') {
        const go=await viewAsk('멜로디를 읽는 HOMR를 이 PC에 설치할까요? 처음 한 번 몇 분 걸려요.\n'+
          (py ? '' : 'winget install Python.Python.3.12\n')+'python -m pip install "homr[cpu]"\n설치하지 않아도 기본 악보 인식은 계속됩니다.',
          [{label:'HOMR 설치하기',value:'y',main:true}]);
        if (go!=='y') return null;
        try { localStorage.setItem('sooho.homr.ok','y'); } catch (_) {}
      }
      if (!py) {
        say('PC에 파이썬 설치 중…');
        await run(dk,'winget install -e --id Python.Python.3.12 --scope user --accept-package-agreements --accept-source-agreements --disable-interactivity',900000);
        ({py,ready}=await findPy(dk));
        if (!py || ready) return py;
      }
      say('PC에 HOMR 설치 중…');
      await run(dk,py+' -m pip install --user --disable-pip-version-check "homr[cpu]"',1800000);
      return await installed(dk,py) ? py : null;
    }
    async function python(dk,say,ask) {
      if (pyP && pyDesk===dk) return pyP;
      pyDesk=dk;
      const pending=pyP=prepare(dk,say,ask).catch(()=>null);
      const py=await pending;
      if (!py && pyP===pending) pyP=null;
      return py;
    }
    async function fromPC(dk,strips,say,viewAsk,fileName) {
      const py=await python(dk,say,viewAsk);
      if (!py) return null;
      const h=await dk.os.homedir();
      if (!h || /["%\r\n]/.test(h)) return null;
      const id=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
      const dir=h+'\\.sooho\\homr\\job'+id, name=i=>dir+'\\s'+String(i).padStart(3,'0');
      const out=Array(strips.length).fill(null), written=[];
      await dk.fs.mkdir(dir,{recursive:true});
      try {
        for (const [i,c] of strips.entries()) {
          try {
            say('멜로디 준비 '+(i+1)+' / '+strips.length);
            // 도우미에서는 긴 줄 이미지를 base64 문자열로 한 번 더 만들지 않는다.
            if (dk.viaHelper && c.toBlob) {
              const png=await new Promise(resolve=>c.toBlob(resolve,'image/png'));
              if (!png) continue;
              await dk.fs.writeFile(name(i)+'.png',new Uint8Array(await png.arrayBuffer()));
            } else await dk.fs.writeFile(name(i)+'.png',c.toDataURL('image/png').split(',')[1],'base64');
            written.push(i);
          } catch (_) { /* 빠진 줄은 null로 남긴다 */ }
        }
        if (!written.length) return null;
        say('HOMR로 멜로디 읽는 중… 첫 실행 시 모델을 받습니다');
        const result=await run(dk,py+' -m homr.main --no-title "'+dir+'"',3600000);
        if (result.code!==0) pyP=null;
        for (const i of written) {
          const file=name(i)+'.musicxml';
          try {
            if (await dk.fs.exists(file)) {
              const xml=await dk.fs.readFile(file,'utf8');
              if (typeof xml==='string' && xml.includes('<score-partwise') && xml.includes('</score-partwise>')) out[i]=xml;
            }
          } catch (_) { /* 정상 완료된 다른 줄은 보존 */ }
        }
      } finally {
        try { await dk.fs.rm(dir,{recursive:true,force:true}); } catch (_) {}
      }
      // 기존의 설치형 AI 학습 기록에만 남긴다. PC 계정 이름이 든 실행 경로는 제외한다.
      const H=root.AIHelp;
      if (H?.docSet) {
        const base={t:Date.now(),file:fileName||'',strips:strips.length,py:py.startsWith('"')?'python':py};
        out.forEach((x,i)=>{
          try {
            const record={...base,i,w:strips[i].width,h:strips[i].height,xml:x?.slice(0,60000)||null};
            Promise.resolve(H.docSet('homrLog/'+id+'_'+String(i).padStart(3,'0'),record)).catch(()=>{});
          } catch (_) {}
        });
      }
      return out.some(Boolean) ? out : null;
    }
    async function read(strips,say,viewAsk,fileName) {
      if (!strips?.length) return null;
      const d=await desk();
      let pc=null;
      if (d) try {
        pc=await fromPC(d,strips,say,viewAsk,fileName);
        if (pc?.every(Boolean)) return pc;
      } catch (_) { pyP=null; }
      const web=root.SoohoHomrWeb;
      if (!web?.read || (web.available && !web.available())) return pc;
      const missing=strips.map((_,i)=>i).filter(i=>!pc?.[i]);
      try {
        const xs=await web.read(missing.map(i=>strips[i]),say);
        if (!xs || xs.length!==missing.length) return pc;
        const out=pc || Array(strips.length).fill(null);
        missing.forEach((i,j)=>{out[i]=xs[j] || null;});
        return out;
      } catch (_) { return pc; }
    }
    return {read,available:async()=>!!root.SoohoHomrWeb?.available?.() || !!(await desk())};
  })();

  // 작은 미리보기에서 긴 오선의 기울기를 찾는다. 보정 효과가 불확실하면 원래 각도를 유지한다.
  function staffAngle(image, tone) {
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
    // 어두운 배경의 흰 악보 후보만 뒤집어서 검사한다. 사진의 테두리와
    // 검은 책상이 판정을 바꾸지 않도록 중앙 영역의 색과 명암을 먼저 본다.
    let dark=0, light=0, total=0, colored=0;
    for (let y=Math.floor(h*.1);y<h*.9;y+=4) for(let x=Math.floor(w*.1);x<w*.9;x+=4) {
      const i=4*(y*w+x), r=data[i], g=data[i+1], b=data[i+2];
      total++;
      if (Math.max(r,g,b)<128) dark++;
      if (Math.min(r,g,b)>155) light++;
      if (Math.max(r,g,b)-Math.min(r,g,b)>38) colored++;
    }
    const reverse=tone && dark>total*.7 && light>total*.002 && light<total*.20 && colored<total*.12;
    if (reverse) {
      const hist=new Uint32Array(256);
      for(let i=1;i<data.length;i+=4) { hist[data[i]]++; data[i]=255-data[i]; }
      // 배경과 가장 밝은 획을 따로 재면 짙은 회색 종이도 흰 종이처럼 읽을 수 있다.
      const quantile=q=>{
        let need=w*h*q;
        for (let v=0;v<256;v++) if ((need-=hist[v])<=0) return v;
        return 255;
      };
      let bg=quantile(.005), ink=quantile(.998);
      if (ink-bg<100) return 0;
      // JPEG 압축으로 밝은 획 가장자리에 튀는 값은 빼고, 어두운 쪽의
      // 미세한 계조는 보존한다. 작은 글씨가 드문 악보도 한 단계까지만 보정한다.
      if (ink<251 && ink-bg>100) {
        ink=Math.max(ink-1,quantile(.995));
        bg=Math.max(bg-1,quantile(.0003));
      }
      tone.bg=bg<5?0:bg; tone.ink=ink>250?255:ink;
    }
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
    if (reverse) {
      // 기울기를 따라 폭의 절반 이상에 걸친 선이 같은 간격으로 넷 이상
      // 반복될 때만 악보로 본다. 밝은 글자나 사진 조명만으로는 바꾸지 않는다.
      score(angle);
      const lines=[];
      for (let y=1;y<rows.length-1;y++) {
        if (rows[y]<w*.12 || rows[y]<rows[y-1] || rows[y]<=rows[y+1] ||
            rows[y-1]+rows[y]+rows[y+1]<w*.25) continue;
        lines.push(y);
      }
      for (let i=0;i+3<lines.length;i++) {
        const gap=(lines[i+3]-lines[i])/3;
        if (gap>=3 && gap<=h*.09 && [1,2].every(k=>
            Math.abs(lines[i+k]-lines[i]-k*gap)<=Math.max(.8,.12*gap))) {
          // 각 선의 잉크가 좌우 여러 구역에 분포해야 한다. 한쪽의
          // 흰 글자와 밝은 테두리는 긴 보표선으로 세지 않는다.
          const coverage=[0,0,0,0],slope=Math.tan(angle*Math.PI/180);
          for(let j=0;j<count;j++) {
            const y=Math.round(py[j]+160-px[j]*slope);
            const line=Math.round((y-lines[i])/gap);
            if (line>=0 && line<4 && Math.abs(y-lines[i+line])<=1)
              coverage[line]|=1<<Math.floor(8*px[j]/w);
          }
          if (coverage.every(bits=>(bits&3) && (bits&12) && (bits&48) && (bits&192))) {
            tone.reverse=true;
            break;
          }
        }
      }
      if (!tone.reverse) return 0;
    }
    // 미세한 기울기는 정수 화소에 반올림한 투영만으로 놓치기 쉽다.
    // 양쪽의 오선 높이를 세 쌍으로 대조한다. 서로 다른 구간이 같은 방향과 크기를
    // 가리킬 때만 원래 각도 대신 두 영역 사이의 이동량을 쓴다.
    if ((Math.abs(angle)<.16 || (Math.abs(angle)<.25 && best<base*1.45)) && w>=520 && image.width>=1000 && best>2*w*w) {
      const offsets=[];
      const step=Math.round(w/10);
      const profile=x0=>{
        const row=new Float32Array(h);
        for(let y=3;y<h-3;y++) for(let x=x0;x<x0+step;x+=2) {
          const i=4*(w*y+x)+1;
          const ink=Math.min(data[i-8*w],data[i+8*w])-data[i];
          if (ink>24) row[y]+=ink;
        }
        const smooth=new Float32Array(h);
        for (let y=1;y<h-1;y++) smooth[y]=row[y-1]+2*row[y]+row[y+1];
        return smooth;
      };
      for (const x of [step,2*step,3*step]) {
        const right=w-step-x, leftInk=profile(x), rightInk=profile(right);
        const shift=Math.ceil((right-x)*.005)+1;
        const scores=[];
        for(let d=-shift;d<=shift;d++) {
          let sum=0,l=0,r=0;
          for(let y=shift;y<h-shift;y++){
            const a=leftInk[y],b=rightInk[y+d];
            sum+=a*b;l+=a*a;r+=b*b;
          }
          scores.push(sum/Math.sqrt(l*r || 1));
        }
        const peak=Math.max(...scores), i=scores.indexOf(peak);
        if (peak<.77 || !i || i===2*shift) continue;
        const curvature=2*peak-scores[i-1]-scores[i+1];
        if (curvature<.15) continue;
        const fine=(scores[i+1]-scores[i-1])/(2*curvature);
        offsets.push((i-shift+fine)*w/(right-x));
      }
      if (offsets.length===3) {
        offsets.sort((a,b)=>a-b);
        const slope=offsets[1]/w;
        if (offsets[2]-offsets[0]<.55 && Math.abs(slope)*image.width>=1.35 &&
            Math.abs(slope)<.0045 && (!angle || angle*slope>0)) return Math.atan(slope);
      }
    }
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

  // 흰빛이 반사돼 검은 인쇄까지 회색으로 뜬 사진에서만 명암 범위를 복원한다.
  // 검은 잉크가 이미 있거나 밝은 종이가 충분하지 않으면 원래 화소를 유지한다.
  function recoverFaintInk(canvas) {
    const w=canvas.width,h=canvas.height;
    if (w<220 || h<90) return;
    const ctx=canvas.getContext('2d'), hist=new Uint32Array(256);
    let n=0, darkPixels=0;
    const enoughDark=Math.ceil(Math.ceil(w/3)*Math.ceil(h/3)*.001);
    for (let top=0;top<h;top+=96) {
      const strip=ctx.getImageData(0,top,w,Math.min(96,h-top)), d=strip.data;
      for(let y=0;y<strip.height;y+=3) for(let x=(Math.floor((top+y)/3)%3);x<w;x+=3) {
        const v=d[4*(y*w+x)+1];
        hist[v]++; n++; if (v<68) darkPixels++;
      }
      // 정상 대비 사진은 전체를 한 번 더 읽지 않고 바로 끝낸다.
      if (darkPixels>=enoughDark) return;
    }
    const quantile=q=>{
      let need=Math.max(1,Math.ceil(q*n));
      for(let i=0;i<256;i++) if((need-=hist[i])<=0) return i;
      return 255;
    };
    const dark=quantile(.001), solid=quantile(.005), paper=quantile(.85);
    if (dark<68 || dark>185 || solid-dark>38 || paper<220 || paper-dark<65 || quantile(.5)<200) return;
    const black=Math.max(0,dark-4), gain=255/(255-black), lut=new Uint8Array(256);
    for(let i=0;i<256;i++) lut[i]=Math.round(Math.max(0,(i-black)*gain));
    for (let top=0;top<h;top+=96) {
      const strip=ctx.getImageData(0,top,w,Math.min(96,h-top)), d=strip.data;
      for(let i=0;i<d.length;i+=4) { d[i]=lut[d[i]]; d[i+1]=lut[d[i+1]]; d[i+2]=lut[d[i+2]]; }
      ctx.putImageData(strip,0,top);
    }
  }

  // 밝은 반사가 한쪽에만 생긴 경우: 여러 구역의 어두운 인쇄 밝기를 비교한다.
  // 밝은 잉크 구역과 정상 잉크 구역이 함께 확인될 때만 국소 보정을 적용한다.
  function recoverLocalGlare(canvas) {
    const w=canvas.width,h=canvas.height;
    if (w<650 || h<320) return;
    const cols=5,rows=7,n=cols*rows,pw=cols*76,ph=rows*82;
    const preview=document.createElement('canvas');preview.width=pw;preview.height=ph;
    const ctx=preview.getContext('2d');ctx.drawImage(canvas,0,0,pw,ph);
    const d=ctx.getImageData(0,0,pw,ph).data;
    preview.width=preview.height=1;
    const hist=new Uint16Array(256),black=new Float32Array(n),valid=new Uint8Array(n),bright=new Uint8Array(n),support=new Uint8Array(n);
    let normal=0,peak=-1;
    for(let j=0;j<rows;j++) for(let i=0;i<cols;i++) {
      hist.fill(0);
      for(let y=j*82;y<(j+1)*82;y++) for(let x=i*76;x<(i+1)*76;x++) hist[d[4*(y*pw+x)+1]]++;
      const q=f=>{let need=Math.ceil(76*82*f);for(let k=0;k<256;k++)if((need-=hist[k])<=0)return k;return 255;};
      const lo=q(.001),ink=q(.005),paper=q(.85),k=j*cols+i;
      if(lo>185 || paper<220 || paper-lo<65 || q(.5)<200) continue;
      if(ink-lo<=85)support[k]=1;
      if(ink-lo>42)continue;
      valid[k]=1;black[k]=lo;
      if(peak<0||lo>black[peak])peak=k;
      if(lo<35) normal++;
      if(lo>=68) bright[k]=1;
    }
    // 하나의 글자나 빈 여백 때문에 대비를 바꾸지 않는다. 인접한 여러 영역이 함께 밝아야 한다.
    let cluster=0;
    for(let j=0;j<rows;j++) for(let i=0;i<cols;i++) {
      const k=j*cols+i;
      if(bright[k] && ((i>0&&bright[k-1])||(i+1<cols&&bright[k+1])||
          (j>0&&bright[k-cols])||(j+1<rows&&bright[k+cols]))) cluster++;
    }
    if(cluster<4 || normal<3) return;
    // 반사 중심의 인접 영역에 인쇄 흔적이 부족하면 과도한 보정을 피한다.
    const py=Math.floor(peak/cols),px=peak%cols;
    const bounded=py>0&&py+1<rows&&px>0&&px+1<cols&&
      support[peak-cols]&&support[peak+cols]&&support[peak-1]&&support[peak+1];
    // 중심 양쪽에서 인쇄 밝기를 충분히 확인한 심한 반사만 강하게 보정한다.
    const severe=bounded&&black[peak]>=102&&px>=2&&px+2<cols&&support[peak-2]&&support[peak+2];
    for(let k=0;k<n;k++) if(valid[k]) black[k]=severe?
      Math.min(180,Math.max(0,(black[k]-3)*1.13)):Math.max(0,(black[k]-8)*(bounded?.78:.45));
    for(let j=0;j<rows;j++) for(let i=0;i<cols;i++) {
      const k=j*cols+i;if(valid[k])continue;
      let sum=0,count=0;
      for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) {
        const x=i+dx,y=j+dy;if(x<0||x>=cols||y<0||y>=rows||!valid[y*cols+x])continue;
        sum+=black[y*cols+x];count++;
      }
      if(count) black[k]=sum/count;
    }
    // 인접한 보정값을 보간해 영역 사이에 인위적인 선이 생기지 않게 한다.
    const target=canvas.getContext('2d'),xs=new Uint8Array(w),xf=new Float32Array(w),rv=new Float32Array(cols);
    for(let x=0;x<w;x++) {const u=Math.min(cols-1,Math.max(0,(x+.5)*cols/w-.5));xs[x]=Math.min(cols-2,Math.floor(u));xf[x]=u-xs[x];}
    for(let top=0;top<h;top+=96) {
      const strip=target.getImageData(0,top,w,Math.min(96,h-top)),pix=strip.data;
      for(let y=0;y<strip.height;y++) {
        const v=Math.min(rows-1,Math.max(0,(top+y+.5)*rows/h-.5)),j=Math.floor(v),j2=Math.min(rows-1,j+1);
        for(let i=0;i<cols;i++)rv[i]=black[j*cols+i]+(black[j2*cols+i]-black[j*cols+i])*(v-j);
        for(let x=0,k=y*w*4;x<w;x++,k+=4) {
          const i=xs[x],b=rv[i]+(rv[i+1]-rv[i])*xf[x],g=255/(255-b);
          pix[k]=(pix[k]-b)*g;pix[k+1]=(pix[k+1]-b)*g;pix[k+2]=(pix[k+2]-b)*g;
        }
      }
      target.putImageData(strip,0,top);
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
      const tone={reverse:false};
      try { a = staffAngle(image,tone); } catch (_) { /* 원본 방향 유지 */ }
      const c = document.createElement('canvas'), cs = Math.cos(a), sn = Math.abs(Math.sin(a));
      const w = image.width * cs + image.height * sn, h = image.height * cs + image.width * sn;
      const k = Math.min(1, 3840 / Math.max(w,h), Math.sqrt(8000000 / (w*h)));
      c.width = Math.max(1, Math.round(w*k)); c.height = Math.max(1, Math.round(h*k));
      const ctx = c.getContext('2d');
      ctx.fillStyle = tone.reverse ? '#000' : '#fff'; ctx.fillRect(0,0,c.width,c.height);
      if (!a) ctx.drawImage(image,0,0,c.width,c.height);
      else {
        ctx.save(); ctx.translate(c.width/2,c.height/2); ctx.rotate(-a); ctx.scale(k,k);
        ctx.drawImage(image,-image.width/2,-image.height/2); ctx.restore();
      }
      // 변환에 쓰는 캔버스만 띠 단위로 처리한다. 빨간 계이름은 기존 지우기 단계로 보낸다.
      if (tone.reverse) {
        const table=new Uint8ClampedArray(256);
        for(let i=0;i<table.length;i++) table[i]=255*(tone.ink-i)/(tone.ink-tone.bg);
        for (let y=0;y<c.height;y+=96) {
          const strip=ctx.getImageData(0,y,c.width,Math.min(96,c.height-y)),p=strip.data;
          for (let i=0;i<p.length;i+=4) {
            if (p[i]>120 && p[i]-Math.max(p[i+1],p[i+2])>45) continue;
            p[i]=table[p[i]];p[i+1]=table[p[i+1]];p[i+2]=table[p[i+2]];
          }
          ctx.putImageData(strip,0,y);
        }
      }
      recoverFaintInk(c);
      balancePhoto(c,a,image.width*k,image.height*k);
      recoverLocalGlare(c);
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
      // 되돌이 겹세로줄은 왼쪽 획을 마디 경계로 쓰므로 2번 괄호가 오른쪽으로 더 밀릴 수 있다.
      const shift = x+x0-edge;
      if (shift < -gap || shift > gap*1.4 || x+g(4.8) >= w) continue;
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
    // 기둥 방향이 바뀌면서 좁게 붙은 16분·8분음표. 두 개의 독립된 머리와
    // 앞뒤의 빔, 머리 사이에 있는 짧은 붙임줄을 모두 확인한다.
    function oppositePair(a,b,left,right) {
      if (a.dots!==1 || a.units!==3 || b.units!==2 || a.rest || b.rest ||
          left?.dir!==-1 || right?.dir!==1 || b.x-a.x<7*g || b.x-a.x>12*g) return;
      const stems=[];
      for (let x=Math.ceil(a.x+1.5*g); x<b.x-1.5*g; x++) {
        if (!stem({x})) continue;
        const last=stems.at(-1);
        if (last && x===last.end+1) last.end=x;
        else stems.push({x,end:x});
      }
      if (stems.length!==2 || stems.some(t=>t.end-t.x>.25*g)) return;
      const [x1,x2]=stems.map(t=>(t.x+t.end)/2);
      if (x2-x1<2.4*g || x2-x1>3.2*g) return;
      const pixel=(x,y)=>ink(Math.round(x),Math.round(y));
      const beam=(x1,x2,s1,s2)=>{
        for (let x=Math.ceil(x1);x<x2;x++) {
          const y=s1.tip+(s2.tip-s1.tip)*(x-x1)/(x2-x1);
          if (!pixel(x,y+s1.dir*.2*g)) return false;
        }
        return true;
      };
      for (let step=-2;step<=10;step++) {
        const y=staff.bot-step*g/2;
        const head=(x,dir)=>[.35,.6,.85].every(u=>[-.2,0,.2].every(v=>pixel(x+dir*u*g,y+v*g)));
        if (!head(x1,1) || !head(x2,-1) || pixel((x1+x2)/2,y)) continue;
        const middle=(x1+x2)/2;
        if (![-.29,0,.29].every(u=>[-.07,0,.07].some(d=>
            pixel(middle+u*g,y+(-1.15+u*u*2+d)*g))) || pixel(middle,y-.75*g)) continue;
        const note=(x,units)=>({x,step,units,head:'fill',acc:false,dots:0,kind:units===1?'16':'8'});
        const n1=note(x1,1), n2=note(x2,2), s1=stem(n1), s2=stem(n2);
        if (s1?.dir!==-1 || s2?.dir!==1 || duration(n1,s1)!==1 || duration(n2,s2)!==2 ||
            !beam(a.x,x1,left,s1) || !beam(x2,b.x,s2,right)) continue;
        return [{...n1,tieStart:true},{...n2,tieEnd:true}];
      }
    }
    // 같은 높이의 짧은 음이 붙으면 가운데 기둥 두 개가 한 덩어리가 된다.
    // 실제로 분리된 두 머리와 각 기둥의 빔 수, 양쪽 빔의 연결을 모두 대조한다.
    function repeatedPair(a,b,left,right) {
      if (a.units!==1 || b.units!==2 || a.step==null || b.step==null || a.acc || b.acc ||
          a.rest || b.rest || left?.dir!==1 || right?.dir!==1 ||
          Math.abs(b.step-a.step)>1 || b.x-a.x<4.5*g || b.x-a.x>7*g) return;
      const groups=[];
      for (let x=Math.ceil(a.x+g);x<b.x-g;x++) {
        if (!stem({x,step:a.step})) continue;
        const t=groups.at(-1);
        if (t && t.end===x-1) t.end=x;
        else groups.push({x,end:x});
      }
      if (groups.length!==2 || groups.some(t=>t.end-t.x>.25*g)) return;
      const y=staff.bot-a.step*g/2;
      const notes=groups.map((t,i)=>({x:(t.x+t.end)/2,step:a.step,units:i+1,
        head:'fill',acc:false,dots:0,kind:i?'8':'16'}));
      const [n,m]=notes;
      if (m.x-n.x<1.3*g || m.x-n.x>2.3*g || Math.abs((n.x-a.x)-(m.x-n.x))>.3*g) return;
      for (const e of notes) {
        const t=stem(e);
        if (t?.dir!==1 || duration(e,t)!==e.units ||
            ![.33,.55,.78].every(u=>[-.15,.15].every(v=>ink(Math.round(e.x-u*g),Math.round(y+v*g))))) return;
        const anchor=e===n ? a : b, tip=e===n ? left.tip : right.tip;
        if (Math.abs(tip-t.tip)>.45*g) return;
        for (let x=Math.ceil(Math.min(anchor.x,e.x));x<Math.max(anchor.x,e.x);x++)
          if (!ink(x,Math.round(tip+(t.tip-tip)*(x-anchor.x)/(e.x-anchor.x)+.23*g))) return;
      }
      return notes;
    }
    // 빔의 마지막 음이 올림표와 맞붙어 빠진 경우. 두 세로선과 두 가로획,
    // 검은 음표 머리, 앞 음부터 이어지는 빔이 모두 있고 후보가 하나일 때만 보충한다.
    function sharpNote(a,b,left,right) {
      if (a.rest || b.rest || b.acc || a.units!==2 || b.units!==2 || b.step==null ||
          left?.dir!==1 || right?.dir!==1 || b.x-a.x<4.5*g || b.x-a.x>6.5*g) return;
      const y=staff.bot-b.step*g/2;
      const mark=(x,v)=>ink(Math.round(x),Math.round(y+v*g));
      let begin,end;
      for (let x=Math.ceil(a.x+1.8*g);x<b.x-1.8*g;x++) {
        if (![-2.3,-1.5,-.9,0].every(v=>mark(x,v))) continue;
        if (end!=null && x>end+1) return;
        begin??=x; end=x;
      }
      if (begin==null || end-begin>.25*g) return;
      const x=(begin+end)/2;
      const n={x,step:b.step,head:'fill',dots:0,acc:true,rest:false,units:2,kind:'8'};
      const t=stem(n);
      if (t?.dir!==1 || Math.abs(t.tip-left.tip)>.45*g || duration(n,t)!==2 ||
          ![.32,.6,.87].every(d=>[-.18,0,.18].every(v=>mark(x-d*g,v)))) return;
      for (let j=Math.ceil(a.x);j<x;j++) if (!ink(j,Math.round(left.tip+.26*g))) return;
      const lines=[];
      for (let j=Math.ceil(x-2.6*g);j<x-1.35*g;j++) {
        if (![-1.1,-.8,-.25,0,.24,.8,1.06].every(v=>mark(j,v))) continue;
        if (!lines.length || j-lines.at(-1)>.2*g) lines.push(j);
      }
      if (lines.length!==2 || Math.abs(lines[1]-lines[0]-.5*g)>.13*g) return;
      const mid=(lines[0]+lines[1])/2;
      if (mark(mid,0) || ![-.5,.5].every(v=>[-.34,0,.34].every(u=>mark(mid+u*g,v-u*.3)))) return;
      return n;
    }
    // 16분음표 바로 뒤에 붙은 같은 높이의 8분음표. 별도 기둥과 머리,
    // 다음 음까지 이어지는 빔과 앞 음에서 온 짧은 붙임줄을 함께 확인한다.
    function closeEighth(a,b,left,right) {
      if (a.units!==1 || b.units!==2 || a.step==null || a.step!==b.step || a.acc || b.acc ||
          left?.dir!==1 || right?.dir!==1 || b.x-a.x<3.6*g || b.x-a.x>5*g) return;
      const y=staff.bot-a.step*g/2;
      let start,end;
      for (let x=Math.ceil(a.x+1.25*g);x<a.x+1.95*g;x++) {
        const st=stem({x,step:a.step});
        if (!st || st.dir!==1 || Math.abs(st.tip-right.tip)>.32*g) continue;
        if (end!=null && x>end+1) return;
        start??=x; end=x;
      }
      if (start==null || end-start>.25*g) return;
      const x=(start+end)/2, note={x,step:a.step,head:'fill',dots:0,acc:false,units:2,kind:'8'};
      const st=stem(note);
      const mark=(u,v)=>ink(Math.round(u),Math.round(y+v*g));
      if (duration(note,st)!==2 || ![.35,.6,.85].every(u=>[-.18,0,.18].every(v=>mark(x-u*g,v))) ||
          mark((x+a.x)/2-.55*g,0)) return;
      for (let i=Math.ceil(x);i<b.x;i++) if (!ink(i,Math.round(st.tip+.23*g))) return;
      const mid=(x+a.x)/2-.55*g;
      if (mark(mid,.8) || ![-1,0,1].some(dx=>[-.27,-.16,0,.16,.27].every(u=>
          [-.09,0,.09].some(d=>mark(mid+dx+u*g,1.17-2.8*u*u+d))))) return;
      return {...note,tieEnd:true};
    }
    // 8분쉼표의 점과 오른쪽 사선, 사선 양쪽 여백을 확인한다.
    function eighthRest(center) {
      for (let x=Math.round(center-g);x<=center+g;x++) {
        const mark=(u,v)=>ink(Math.round(x+u*g),Math.round(staff.top+v*g));
        const near=(u,v)=>[-.08,0,.08].some(d=>mark(u+d,v));
        if ([-.27,-.16,-.06].every(u=>mark(u,1.4) && mark(u,1.64)) &&
            near(.45,1.44) && near(.37,1.78) && near(.22,2.31) && near(.1,2.68) &&
            !mark(.17,1.36) && !mark(-.28,2.32) && !mark(.45,2.68) && !mark(0,3.33))
          return {x,units:2,rest:true,kind:'R8'};
      }
    }
    function quarterRest(center) {
      // 4분쉼표의 꺾인 획과 아래 갈고리. 단순히 빈칸이 있다고 넣지 않는다.
      for (let x=Math.round(center-g);x<=center+g;x++) {
        const mark=(u,v)=>ink(Math.round(x+u*g),Math.round(staff.top+v*g));
        const near=(u,v)=>[-.08,0,.08].some(d=>mark(u+d,v));
        if (near(-.16,.7) && near(.13,1.32) && near(-.17,1.77) && near(.1,2.26) &&
            near(-.31,2.7) && near(.36,2.7) && near(-.22,3.17) &&
            !mark(-.47,1.4) && !mark(.45,1.7) && !mark(-.37,2.26) && !mark(.32,3.2) && !mark(0,3.7))
          return {x,units:4,rest:true,kind:'R4'};
      }
    }
    // 온쉼표는 위에서 둘째 줄에 매달리고 2분쉼표는 가운데 줄에 얹힌다.
    // 원래 쉼표로 분류된 네모만 살핀다. 다른 음까지 줄여서 합을 맞추지 않는다.
    function blockRest(events,unit,left,right) {
      const total=events.reduce((n,e)=>n+e.units,0);
      if (total===unit || ![8,12,16].includes(unit)) return;
      const changes=[];
      for (const [i,e] of events.entries()) {
        if (!e.rest || (e.kind!=='R1' && e.kind!=='R2') || e.dots>1 ||
            e.x-left<g || right-e.x<g) continue;
        const dark=(u,v)=>ink(Math.round(e.x+u*g),Math.round(staff.top+v*g));
        const box=(line,dir)=>{
          // 오선만 있거나 빔이 겹치면 주변의 빈 칸 조건을 만족하지 못한다.
          const at=(x,y)=>dark(x,line+dir*y);
          return [-.34,-.17,0,.17,.34].every(x=>
            [.17,.29].every(y=>at(x,y)) && !at(x,.76) && !at(x,-.31)) &&
            [-.95,.95].every(x=>!at(x,.22) && [-.05,0,.05].some(y=>at(x,y)));
        };
        const full=box(1,1), half=box(2,-1);
        if (full===half || (full && (events.length!==1 || e.dots))) continue;
        const units=full ? unit : e.dots===1 ? 12 : 8;
        if (total-e.units+units!==unit) continue;
        changes.push([i,{...e,kind:full ? 'R1' : 'R2',units}]);
      }
      if (changes.length===1) {
        const [i,event]=changes[0];
        return events.map((e,k)=>k===i ? event : e);
      }
    }
    // 마디 한쪽의 2분쉼표만 남거나 그 옆의 음이 빠진 경우. 먼저 가운데 줄
    // 위의 독립된 사각형을 찾는다. 온쉼표나 단순히 비어 있는 공간은 제외한다.
    function notesBesideRest(events,unit,left,right) {
      if (![12,16,20,24].includes(unit) || events.some(e=>e.dots || (e.rest && !['R1','R2'].includes(e.kind)))) return;
      const rest=events.filter(e=>e.rest);
      if (rest.length>1 || (rest.length && rest[0]!==events[0] && rest[0]!==events.at(-1))) return;
      const total=events.reduce((t,e)=>t+e.units,0);
      if (total===unit && !(events.length===1 && rest.length)) return;
      if (!rest.length && total>unit-8) return;
      left=Math.max(left,staff.headEnd || 0);
      const hit=(x,y)=>ink(Math.round(x),Math.round(y));
      const box=(x,v)=>hit(x,staff.top+(2-v)*g);
      const centers=[];
      let start=null;
      for (let x=Math.ceil(left+.4*g);x<right-.4*g;x++) {
        if (box(x,.21) && box(x,.32)) { start??=x; continue; }
        if (start==null) continue;
        const width=x-start, cx=(start+x-1)/2;
        start=null;
        if (width<.95*g || width>1.75*g || (rest.length && Math.abs(cx-rest[0].x)>.38*g)) continue;
        if ([-.38,0,.38].every(u=> !box(cx+u*g,.78) && !box(cx+u*g,-.35)) &&
            [-1,1].every(s=>!box(cx+s*g,.24) && [-.06,0,.06].some(d=>box(cx+s*g,d)))) centers.push(cx);
      }
      if (centers.length!==1) return;
      const rx=centers[0], columns=[];
      // 오선의 꼭대기부터 시작하는 기둥도 양끝에 머리가 있는지 살핀다.
      // 마디선·빔은 한쪽에만 붙은 타원형 머리와 바깥 여백 조건을 통과하지 못한다.
      for (let x=Math.ceil(left+.55*g);x<right-.55*g;x++) {
        let y0=null;
        for (let y=Math.floor(staff.top-4*g);y<=staff.bot+4*g;y++) {
          if (ink(x,y)) { y0??=y; continue; }
          if (y0==null) continue;
          if (y-y0>=2.7*g && y-y0<=5.8*g) {
            const prev=columns.at(-1);
            if (prev && prev.end===x-1 && Math.abs(prev.y0-y0)<.5*g && Math.abs(prev.y1-y+1)<.5*g) {
              prev.end=x; prev.y0=Math.min(prev.y0,y0); prev.y1=Math.max(prev.y1,y-1);
            } else columns.push({x,end:x,y0,y1:y-1});
          }
          y0=null;
        }
      }
      const notes=[];
      for (const c of columns) {
        if (c.end-c.x>.3*g) continue;
        const x=(c.end+c.x)/2, candidates=[];
        for (const dir of [1,-1]) {
          const end=dir===1 ? c.y1 : c.y0, tip=dir===1 ? c.y0 : c.y1;
          const near=Math.round(2*(staff.bot-end)/g);
          for (let step=near-1;step<=near+1;step++) {
            const y=staff.bot-step*g/2;
            const head=(u,v)=>hit(x-dir*u*g,y+v*g);
            if (Math.abs(y-end)>.55*g ||
                ![.36,.59,.82].every(u=>[-.19,0,.19].every(v=>head(u,v))) ||
                head(.59,.76) || head(.59,-.76) ||
                [-.19,.19].some(v=>head(1.48,v) || head(-.36,v))) continue;
            const note={x,step,head:'fill',rest:false,acc:false,dots:0,units:4};
            note.units=duration(note,{tip,dir});
            note.kind=String(16/note.units);
            candidates.push({note,tip,dir});
          }
        }
        if (candidates.length>1) return;
        if (candidates.length) notes.push(candidates[0]);
      }
      if (notes.length<2 || notes.reduce((t,o)=>t+o.note.units,8)!==unit ||
          !notes.every(o=>o.note.x<rx-g) && !notes.every(o=>o.note.x>rx+g)) return;
      // 짧은 음은 실제 빔으로 연결되어야 한다. 끊긴 기둥이나 단일 꼬리를
      // 임의의 음표로 채우지 않고, 기존에 확정한 음높이와 임시표를 보존한다.
      const joined=new Set();
      for (let i=1;i<notes.length;i++) {
        const a=notes[i-1], b=notes[i], d=b.note.x-a.note.x;
        if (d<1.35*g) return;
        if (a.dir!==b.dir || a.note.units===4 || b.note.units===4 || d>6*g) continue;
        let count=0;
        for (let k=1;k<=11;k++) {
          const t=k/12, y=a.tip+(b.tip-a.tip)*t;
          if ([.16,.31].every(v=>hit(a.note.x+d*t,y+a.dir*g*v))) count++;
        }
        if (count>=10) { joined.add(a); joined.add(b); }
      }
      if (!joined.size || notes.some(o=>o.note.units<4 && !joined.has(o))) return;
      const seen=new Set();
      for (const e of events) {
        if (e.rest) continue;
        const match=notes.find(o=>Math.abs(o.note.x-e.x)<.3*g);
        if (!match || seen.has(match) || (e.step!=null && e.step!==match.note.step) || e.head==='open') return;
        seen.add(match);
        match.note={...e,...match.note,acc:e.acc};
      }
      const out=notes.map(o=>o.note);
      out.push({x:rx,units:8,rest:true,kind:'R2',dots:0});
      return out.sort((a,b)=>a.x-b.x);
    }
    function refine(events,unit,left,right,keyAlt) {
      // 마디선을 지난 첫 음 바로 앞에 임시표가 있다고 판정했지만
      // 그 자리의 줄 사이가 모두 비어 있으면 마디선이나 붙임줄의 조각이다.
      const head=events[0];
      if (head?.acc && (photos.has(canvas) || canvas._vec) && head.head==='fill' && head.step!=null && head.x-left>2.6*g &&
          head.x-left<4.5*g && stem(head)?.dir===1) {
        const y=staff.bot-head.step*g/2;
        let empty=true;
        for (let x=Math.ceil(left+.24*g);x<head.x-1.36*g && empty;x++) {
          for (let j=Math.floor(y-1.2*g);j<=y+.82*g;j++) {
            const row=(j-staff.top)/g;
            if (Math.abs(row-Math.round(row))<.18) continue;
            if (ink(x,j)) {empty=false; break;}
          }
        }
        if (empty) {
          const prev=staff.bars?.flatMap(b=>b.events).filter(e=>e.x<left).sort((a,b)=>b.x-a.x)[0];
          if (prev && prev.step===head.step && !prev.acc && !prev.rest &&
              arcReader(canvas,staff,g)(prev.x,head.x,y,false))
            events=[{...head,acc:false},...events.slice(1)];
        }
      }
      if (!events.length || events.reduce((sum,e)=>sum+e.units,0)===unit) return events;
      const correctedRest=blockRest(events,unit,left,right);
      if (correctedRest) return correctedRest;
      if (events.every(e=>e.rest || e.units===1) && events.reduce((sum,e)=>sum+e.units*(e.rest ? 1 : 2),0)===unit) return events;
      const stems=events.map(e=>e.rest ? null : stem(e));
      const out=[];
      events.forEach((e,i)=>{
        const next=events[i+1];
        // 단 첫 음으로 이어지는 아래쪽 붙임줄이 온음표로 잡힐 수 있다.
        // 곡선의 위치와 다음 기둥, 나머지 음표의 길이가 모두 맞아야 제외한다.
        if (!i && e.head==='open' && e.units===unit && !stems[i] && e.step!=null &&
            e.x-left>6*g && next?.head==='fill' && next.step===e.step+2 &&
            stems[i+1]?.dir===1 && Math.abs(next.x-e.x-2*g)<.25*g &&
            events.slice(1).every((v,k)=>v.head==='fill' && stems[k+1] && duration(v,stems[k+1])===v.units) &&
            events.slice(1).reduce((sum,v)=>sum+v.units,0)===unit &&
            arcReader(canvas,staff,g)(next.x-3*g,next.x-g,staff.bot-next.step*g/2,'edge')) return;
        // 제자리표의 짧은 세로획이 빈 음표로 중복 검출된 경우
        if (e.head==='open' && e.units<=2 && !stems[i] && next?.acc && stems[i+1] &&
            next.x-e.x<1.35*g && Math.abs(next.step-e.step)===1) return;
        const recovered=missingNote(events[i-1],e,stems[i-1],stems[i]);
        if (recovered) {
          out.push(recovered,{...e,acc:false,units:2,kind:'8'});
          return;
        }
        let units=duration(e,stems[i]);
        // 기둥은 있지만 빔과 꼬리가 없는 빈 머리는 2분음표 또는 점2분음표다.
        if (e.head==='open' && !e.acc && stems[i] && e.units<8 &&
            duration({...e,head:'fill',dots:0},stems[i])===4) units=e.dots===1 ? 12 : 8;
        // 점16분으로 읽힌 음이 단일 빔이고 다음 음이 16분일 때 점8분을 재검토한다.
        if (e.dots===1 && e.units===1.5 && e.head==='fill' && stems[i] &&
            next?.units===1 && stems[i+1] && duration(next,stems[i+1])===1 &&
            duration({...e,dots:0},stems[i])===2) units=3;
        // 쉼표 앞의 부점음표가 점8분으로 잡혔어도 실제 기둥에 빔·꼬리가
        // 없고 점4분으로 바꿔야만 마디가 맞는 경우를 아래 합계에서 검산한다.
        if (e.dots===1 && e.units===3 && e.head==='fill' && stems[i] &&
            next?.rest && duration({...e,dots:0},stems[i])===4) units=6;
        out.push(e.rest ? e : {...e,units});
      });
      const missing=unit-out.reduce((sum,e)=>sum+e.units,0);
      // 오선에 사선이 겹치면 8분쉼표를 16분쉼표로 읽는다. 점 하나와 사선이
      // 실제로 보이고 두 번째 점이 없으며, 뒤 음의 기둥과 박자 합도 맞아야 한다.
      if (missing===1 && events.length===out.length) {
        const hits=out.filter((e,i)=>{
          if (!e.rest || e.kind!=='R16' || e.units!==1 || e.dots ||
              !stems[i+1] || out[i+1].units!==2 || out[i+1].x-e.x<2*g) return false;
          const rest=eighthRest(e.x);
          return rest && Math.abs(rest.x-e.x)<.26*g && [-.48,-.33,-.18].every(u=>
            !ink(Math.round(rest.x+u*g),Math.round(staff.top+2.5*g)));
        });
        if (hits.length===1) out[out.indexOf(hits[0])]={...hits[0],units:2,kind:'R8'};
      }
      // 같은 8분음표로 입력됐지만 두 기둥이 모두 4분으로 보이는 경우.
      // 앞의 긴 간격은 꼬리 없는 4분음표, 뒤는 우측으로 굽은 단일 꼬리인지 확인한다.
      if (missing===-2 && events.length===out.length) {
        const hits=[];
        for (let i=2;i<out.length;i++) {
          const p=out[i-2], a=out[i-1], b=out[i], gap=b.x-a.x;
          if (p.units!==2 || gap<3.5*g || gap>7*g || Math.abs(a.x-p.x-gap/2)>.35*g ||
              ![i-1,i].every(j=>events[j].units===2 && events[j].head==='fill' &&
                !events[j].dots && stems[j]?.dir===1 && out[j].units===4)) continue;
          const hit=(j,u,v)=>ink(Math.round(out[j].x+u*g),Math.round(stems[j].tip+v*g));
          const near=(u,v)=>[-.08,0,.08].some(d=>hit(i,u+d,v));
          if ([.7,.85,1.2].some(v=>hit(i-1,.32,v)) || hit(i,.75,.7) || hit(i,.35,1.52) ||
              hit(i,.32,1.75) || hit(i,.5,2.3) || !near(.2,.56) || !near(.37,.85) ||
              !near(.5,1.2) || !near(.7,1.52) || !near(.8,1.75) || !near(.88,2.3)) continue;
          hits.push(i);
        }
        if (hits.length===1) out[hits[0]]={...out[hits[0]],units:2};
      }
      // 짧은 빔과 붙임줄이 맞붙으면 점8분도 점16분으로 보인다.
      // 같은 방향의 온전한 빔과 반대 방향의 두 음이 실제로 있을 때만 복원한다.
      if (missing===4.5 && events.length===out.length) {
        for (let i=1;i<out.length;i++) {
          const e=out[i-1];
          if (e.head!=='fill' || e.units!==1.5 || e.dots!==1 || !stems[i-1] ||
              duration({...e,dots:0},stems[i-1])!==2) continue;
          const dotted={...e,units:3};
          const pair=oppositePair(dotted,out[i],stems[i-1],stems[i]);
          if (pair) { out.splice(i-1,1,dotted,...pair); break; }
        }
      } else if (missing===3 && events.length===out.length) {
        for (let i=1;i<out.length;i++) {
          const pair=oppositePair(out[i-1],out[i],stems[i-1],stems[i]) ||
            repeatedPair(out[i-1],out[i],stems[i-1],stems[i]);
          if (pair) { out.splice(i,0,...pair); break; }
        }
      } else if (missing===2 && events.length===out.length) {
        const candidates=[];
        // 덧줄에 겹친 두 머리를 X 하나로 잘못 읽은 경우. 앞의 16분음표부터
        // 이어지는 이중 빔과 다음 8분음표의 독립된 기둥·머리가 모두 있어야 한다.
        for (let i=1;i+1<out.length;i++) {
          const e=out[i], a=out[i-1], b=out[i+1];
          if (e.head!=='x' || e.step!=null || e.units!==1 || e.dots || e.acc || stems[i]?.dir!==1 ||
              a.head!=='fill' || b.head!=='fill' || a.dots || b.dots) continue;
          const pair=repeatedPair(a,b,stems[i-1],stems[i+1]);
          if (!pair || Math.abs(pair[0].x-e.x)>.17*g) continue;
          const tip=stems[i-1].tip, end=stems[i].tip;
          let beam=true;
          for (let x=Math.ceil(a.x);x<pair[0].x;x++) {
            const y=tip+(end-tip)*(x-a.x)/(pair[0].x-a.x);
            if (![.88,1.08].every(d=>ink(x,Math.round(y+d*g)))) { beam=false; break; }
          }
          if (beam) candidates.push({i,pair});
        }
        for (let i=1;i<out.length;i++) {
          const note=sharpNote(out[i-1],out[i],stems[i-1],stems[i]);
          if (note && keyAlt?.[((note.step+2)%7+7)%7]===0) candidates.push({i,note});
        }
        for (let i=1;i<out.length;i++) {
          const a=out[i-1], b=out[i];
          const e=closeEighth(a,b,stems[i-1],stems[i]);
          if (e) candidates.push({i,note:e});
          if (a.units===4 && b.units===4 && !a.rest && !b.rest && b.x-a.x>6*g && b.x-a.x<10*g) {
            const rest=eighthRest(a.x+(b.x-a.x)*.57);
            if (rest) candidates.push({i,note:rest});
          }
        }
        if (candidates.length===1) {
          const {i,note,pair}=candidates[0];
          if (pair) out.splice(i,1,...pair);
          else {
            if (note.tieEnd) out[i-1]={...out[i-1],tieStart:true};
            out.splice(i,0,note);
          }
        }
      } else if (missing===4 && out.length) {
        const last=out.at(-1);
        const rests=[];
        if (out[0].units===4 && out[0].x-left>6*g && out[0].x-left<10*g) {
          const rest=quarterRest(left+(out[0].x-left)/3);
          if (rest) rests.push({i:0,rest});
        }
        if (last.head==='open' && last.units===8 && right-last.x>7*g) {
          const rest=quarterRest(right-(right-last.x)/3);
          if (rest) rests.push({i:out.length,rest});
        }
        for (let i=1;i<out.length;i++) {
          const a=out[i-1], b=out[i];
          if (a.units!==4 || !b.rest || b.x-a.x<7*g) continue;
          const rest=quarterRest((a.x+b.x)/2);
          if (rest) rests.push({i,rest});
        }
        if (rests.length===1) out.splice(rests[0].i,0,rests[0].rest);
      }
      if (out.reduce((sum,e)=>sum+e.units,0)!==unit) return events;
      return out;
    }
    return (events,unit,left,right,keyAlt) => {
      const byRest=notesBesideRest(events,unit,left,right);
      if (byRest) return byRest;
      if (events.some(e=>!e.rest)) return refine(events,unit,left,right,keyAlt);
      const rests=refine(events,unit,left,right,keyAlt);
      // 단 전체를 읽을 때 음표 묶음이 빠지면 온쉼표로 굳어지기 전에
      // 양쪽 마디선 안의 오선만 다시 읽는다. 빈 마디에 음을 추정해서 넣지 않는다.
      const x0=Math.max(0,Math.ceil(left+.22*g)), x1=Math.min(w,Math.floor(right-.22*g));
      if (rests.length>1 || !root.NoteBeat?.read || !(x1-x0>=6*g)) return rests;
      // 온쉼표만 있는 마디는 별도 그림을 만들지 않는다.
      let first, pair=false;
      for (let x=x0;x<x1;x++) {
        if (!stem({x})) continue;
        if (first==null) first=x;
        if (x-first>1.25*g) { pair=true; break; }
      }
      if (!pair) return rests;
      const width=x1-x0;
      const crop=new Uint8ClampedArray(width*h*4);
      for (let j=0;j<h;j++) crop.set(data.subarray(4*(j*w+x0),4*(j*w+x1)),4*j*width);
      let scan;
      try { scan=root.NoteBeat.read({w:width,h,data:crop}); }
      catch (err) { console.warn('멜로디 마디 재검사 생략',err); return rests; }
      if (!scan?.ok || !scan.staff || Math.abs(top+scan.staff.top-staff.top)>.2*g ||
          Math.abs(top+scan.staff.bot-staff.bot)>.2*g) return rests;
      const local=scan.bars.flatMap(b=>b.events.map(e=>({...e,x:e.x+x0})));
      const notes=local.filter(e=>!e.rest);
      if (notes.length<2 || notes.some(e=>e.head!=='fill' || e.step==null || !stem(e))) return rests;
      const checked=refine(local,unit,left,right,keyAlt);
      if (checked.reduce((sum,e)=>sum+e.units,0)!==unit ||
          checked.some(e=>!e.rest && duration(e,stem(e))!==e.units)) return rests;
      return checked;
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
    return (a,b,y,tab,secondY) => {
      const dist = b-a;
      // 서로 다른 높이의 두 음을 한 음절로 부르는 짧은 이음줄.
      // 두 음표 머리를 지나는 경사선을 기준으로 곡선을 찾는다.
      // 같은 음의 붙임줄과 달리 어느 쪽의 소리도 없애지 않는다.
      if (tab==='slur') {
        const dy=secondY-y;
        if (!Number.isFinite(dy) || Math.abs(dy)<.4*g || Math.abs(dy)>2.1*g ||
            dist<1.75*g || dist>6*g) return false;
        for (const side of [1,-1]) {
          const start=a-side*.56*g;
          if (![0,1].every(t=>[-.18,.18].every(v=>dark(start+dist*t,y+dy*t+v*g)))) continue;
          for (const base of [1,.85,1.15]) for (const rise of [.62,.45,.8]) {
            for (const skew of [.5,0]) {
              let hits=0, clear=0, middle=0;
              for (let i=1;i<=15;i++) {
                const t=i/16, x=start+t*dist;
                const u=t+skew*Math.sign(dy*side)*t*(1-t);
                const cy=y+dy*u+side*g*(base+rise*4*u*(1-u));
                if ([0,-.08,.08].some(v=>dark(x,cy+v*g))) {
                  hits++;
                  if (i>=6 && i<=10) middle++;
                }
                if (!dark(x,cy-.27*g) && !dark(x,cy+.27*g)) clear++;
                if (i-hits>2) break;
              }
              if (hits>=13 && middle===5 && clear>=8 &&
                  [0,1].every(t=>!dark(start+t*dist,y+dy*t+side*(base+rise)*g))) return true;
            }
          }
        }
        return false;
      }
      // 아래로 3도 내려가는 두 8분음표의 짧은 이음줄. y는 뒤 음표의 중심이다.
      // 기둥에서 머리 중심으로 옮긴 뒤 경사가 가파른 왼쪽, 볼록한 배와
      // 오른쪽의 올라가는 끝을 확인한다. 오선 하나나 가사 획은 제외한다.
      if (tab==='slurDown') {
        if (dist<2*g || dist>3.6*g) return false;
        const left=a-.55*g;
        let hits=0, clear=0;
        for (let i=1;i<16;i++) {
          const t=i/16, x=left+t*dist, h=1-(1-t)**3+t*(1-t);
          const ink=d=>dark(x,y+(h+d)*g);
          if (ink(0) || ink(-.1) || ink(.1)) hits++;
          if (!ink(-.28) && !ink(.28)) clear++;
        }
        return hits>=14 && clear>=10;
      }
      // 얇은 곡선이 한 화소 위아래로 번지는 사진에서는 중심 높이를 바꿔
      // 양끝과 중앙의 여백, 두 경사면과 꼭짓점이 모두 남는지 대조한다.
      const shallow=(x0,x1)=>{
        const hit=(t,v)=>dark(x0+(x1-x0)*t,y+v*g);
        for (const peak of [1.18,1.23,1.28]) {
          if (!hit(.5,peak) || [.04,.96].some(t=>hit(t,peak)) || hit(.5,peak-.26) || hit(.5,peak+.26)) continue;
          for (const rise of [.38,.50]) {
            let j=1;
            for (;j<10;j++) {
              const t=j/10, v=peak-rise*(2*t-1)**2;
              if (![-.08,0,.08].some(d=>hit(t,v+d))) break;
            }
            if (j===10) return true;
          }
        }
        return false;
      };
      // 단 끝과 다음 단 첫머리에 짧은 곡선이 각각 인쇄된 경우.
      if (tab==='edge') {
        if (dist<1.7*g || dist>2.2*g) return false;
        if (shallow(a,b)) return true;
        const ink=(t,v)=>dark(a+t*dist,y+v*g);
        // 긴 이음줄 위에 붙임줄이 겹치면 꼭짓점 아래가 검다.
        // 양쪽에서 두 곡선과 그 사이의 흰 틈이 분명한 경우만 허용한다.
        if ([.08,.92].every(t=>ink(t,.9) && !ink(t,1.05) && [1.12,1.26,1.33].some(v=>ink(t,v))) &&
            [.3,.5,.7].every(t=>ink(t,1.18) && ink(t,1.41) && !ink(t,.93) && !ink(t,1.67))) return true;
        if (ink(.05,1.16) || ink(.95,1.16) || ink(.5,.91) || ink(.5,1.34)) return false;
        for (let j=1;j<10;j++) {
          const t=j/10, v=1.16-.39*(2*t-1)**2;
          if (![0,-.075,.075].some(d=>ink(t,v+d))) return false;
        }
        return true;
      }
      // 오선과 겹친 곳은 곡선과 여백을 따로 세고, 양끝과 중심의 높이 차를 검사한다.
      if (!tab && dist>=4*g && dist<=20*g) {
        const [peak,rise]=dist>9*g ? [1.86,1.05] : [1.32,.57];
        for (const side of [-1,1]) {
          const ink=(t,h)=>dark(a-side*.55*g+dist*t,y+side*h*g);
          if ([.05,.95].some(t=>ink(t,peak))) continue;
          let hits=0, clear=0;
          for (let i=1;i<20;i++) {
            const t=i/20, h=peak-rise*(2*t-1)**2;
            if ([0,-.09,.09].some(d=>ink(t,h+d))) hits++;
            if (!ink(t,h+.27) && !ink(t,h-.27)) clear++;
          }
          if (hits>=(dist>9*g ? 17 : 18) && clear>=10) return true;
          // 오선 바로 아래에서 마디선을 지나는 붙임줄은 중앙 여백이 없다.
          // 곡선 전체와 마디선, 양쪽 볼록한 부분의 바깥 여백을 모두 확인한다.
          if (side===1 && dist<7*g && hits===19 && clear>=8 &&
              [.48,.5,.52].some(t=>[-2.5,-1.5,-.5,.5].every(h=>ink(t,h))) &&
              [.38,.62].every(t=>ink(t,1.3) && !ink(t,1.58))) return true;
        }
      }
      if (!tab && dist>2.2*g && dist<3.4*g && [a,b].every(x=>
          [-.18,.18].every(d=>dark(x-.55*g,y+d*g))) && (shallow(a-.2*g,b-.9*g) || shallow(a-.06*g,b-1.04*g))) return true;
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

  // 4/4 TAB 단음과 단음 뒤의 같은 화음 반복. 점과 꾸밈음이 보이는 마디만 다시 읽는다.
  // 글자 간격은 길이의 검산에만 쓴다. 원본의 쉼표 위치와 기둥 판독이 다르면 보류한다.
  function leadRhythm(bar,s,dk,model,previous,first,last) {
    const g=s.gap, [left,right]=bar._x, notes=bar.beats.filter(b=>b.notes.length);
    if (g<12 || s.lines.length!==6 || right-left<10*g || notes.length<3 ||
        bar.beats.some(b=>b.lyric || b.chord || b.grace || b.src?.photoQuarter) ||
        notes.some(b=>!Number.isFinite(b.src?.x) || b.notes.some(n=>n.dead))) return;
    const chords=notes.slice(1);
    const mixed=notes.some(b=>b.notes.length!==1);
    if (mixed && (notes[0].notes.length!==1 || chords.length<3 ||
        chords.some(b=>b.notes.length!==2 || b._u!==2 ||
          !b.notes.every(n=>chords[0].notes.some(m=>n.string===m.string && n.fret===m.fret))))) return;
    if (!mixed) {
      const ending=shortBeforeRest(bar,s,dk,notes);
      if (ending) return ending;
    }
    const line=b=>s.lines[5-b.notes[0].string].y;
    const dot=b=>{
      const y=line(b)-.5*g, x=b.src.x+.81*g;
      for (const shift of [0,-.09,.09]) {
        const cx=x+shift*g;
        if ([0,-.1,.1].every(d=>dk(cx+g*d,y) && dk(cx,y+g*d)) &&
            [-.31,.31].every(d=>!dk(cx+g*d,y) && !dk(cx,y+g*d))) return true;
      }
      return false;
    };
    const graceSlide=(b,next)=>{
      const x=b.src.x, n=b.notes[0], to=next.notes[0], span=(next.src.x-x)/g;
      if (span<1 || span>1.6 || n.string!==to.string || n.fret===to.fret || n.fret>=10 ||
          n.tieOrigin || n.tieDest || n.slide || to.tieDest ||
          !s.rhythm?.flags?.some(f=>f.dir===-1 && f.n===1 && Math.abs(f.x-x)<.22*g) ||
          !s.rhythm.stems?.some(t=>!t.half && Math.abs(t.x-x)<.22*g && Math.abs(t.b-t.a)<1.25*g)) return false;
      const height=bt=>{
        const d=model.digits?.find(d=>d.box && Math.abs(d.x-bt.src.x)<.2*g && Math.abs(d.y-line(bt))<.35*g);
        return d && d.box[3]-d.box[1];
      };
      // 작은 숫자 위의 짧은 꼬리를 가로지르는 빗금까지 확인한다.
      const slash=u=>s.top-(.05+.38*u)*g;
      const small=height(b), large=height(next);
      return (small<.94*large || (small<large && small<.69*g)) && [-.06,0,.06].some(shift=>
        [.68,.85,1,1.14].every(u=>[-1,0,1].some(d=>dk(x+u*g,slash(u)+shift*g+d)))) &&
        !dk(x+g,slash(1)-.24*g);
    };
    // 축소된 사진에서는 숫자의 맨 아래 획과 기둥 사이의 여백 때문에 기둥을 놓칠 수 있다.
    // 숫자보다 한 줄 아래에서 시작해, 줄 사이에 실제로 이어지는 세로획을 확인한다.
    const down=b=>[-2,-1,0,1,2].some(dx=>
      [1.3,1.75,2.4,2.7,3.16,3.35].every(v=>dk(b.src.x+dx,line(b)+v*g)));
    const flag=b=>{
      const ink=(u,v)=>dk(b.src.x+u*g,line(b)+v*g);
      const stroke=(u,v)=>[-.12,-.06,0,.06,.12].some(d=>ink(u+d,v));
      return (stroke(1.05,1.3) || stroke(1.01,1.48)) && stroke(.98,1.7) && stroke(.73,2.25) &&
        stroke(.49,2.52) && stroke(.25,2.8) && !ink(.48,1.5) && !ink(1.06,2.65);
    };
    const timed=[];
    let changed=false, grace;
    for (let i=0;i<notes.length;i++) {
      const b=notes[i], next=notes[i+1];
      if (!mixed && next && !grace && graceSlide(b,next)) {
        const n={...b.notes[0],slide:1};
        // 일반 음표의 박자 초과 보정에서 붙은 스타카토는 꾸밈음에 넘기지 않는다.
        // 실제 기둥 밖 점이 판독된 경우만 보존한다.
        if (n.staccato && !(s.rhythm?.staccato||[]).some(x=>Math.abs(x-b.src.x)<.45*g))
          delete n.staccato;
        grace=[n];
        changed=true;
        continue;
      }
      let u=b._u;
      // 가는 기둥이 숫자에서 떨어져 보여도 양쪽 세로획과 사이의 8분 빔이 모두 남은 경우.
      const prev=timed.at(-1);
      if (grace && (prev?.units===2 || prev?.units===4) && (!u || (u===2 && prev.units===4)) &&
          prev.notes[0].string===b.notes[0].string && b.src.x-prev.src.x<4*g) {
        const height=line(b);
        const joined=v=>{
          for (let x=prev.src.x+3;x<b.src.x-3;x++)
            if (!dk(x,height+v*g) || !dk(x,height+(v+.2)*g)) return false;
          return true;
        };
        if (down(prev) && down(b) && [3.06,3.14,3.22].some(joined)) { prev.units=2; u=2; }
      }
      if (!mixed && !u && down(b)) u=flag(b)?2:4;
      if (u===4 && dot(b)) { u=6; changed=true; }
      const beat={...b,notes:b.notes.map(n=>({...n})),units:u};
      if (grace) { beat.grace=grace; grace=null; }
      timed.push(beat);
    }
    if (!changed) return;
    // 기울어진 8분 빔이 쉼표처럼 분리됐는지 양쪽 기둥과 연결된 굵은 획으로 확인한다.
    const beamAt=(x,y)=>timed.some((a,i)=>{
      const b=timed[i+1];
      if (a.units!==2 || b?.units!==2 || a.notes.length!==1 || b.notes.length!==1 ||
          x<a.src.x || x>b.src.x || b.src.x-a.src.x>4*g) return false;
      for (const t of [a,b]) {
        const h=y-line(t);
        if (h<2*g || h>4.5*g || ![-2,-1,0,1,2].some(dx=>
            [.35,.5,.65,.8].every(v=>dk(t.src.x+dx,line(t)+h*v)))) return false;
      }
      const thick=Math.ceil(.25*g);
      for (let u=a.src.x+3;u<b.src.x-3;u++) {
        let run=0;
        for (let v=-Math.ceil(.52*g);v<=.52*g;v++) {
          run=dk(u,y+v) ? run+1 : 0;
          if (run>=thick) break;
        }
        if (run<thick) return false;
      }
      return true;
    });
    const rests=[];
    for (const r of model.rests || []) {
      const [x0,y0,x1,y1]=r.box, x=(x0+x1)/2, y=(y0+y1)/2;
      if (x<=left || x>=right || y<s.top || y>s.bot) continue;
      if ((r.label==='hrest' || r.label==='wrest') && beamAt(x,y)) continue;
      // 2분·온쉼표보다 좁고 음의 기둥과 겹치는 짧은 빔 조각은 쉼표로 세지 않는다.
      if (r.label==='wrest' && x1-x0<.85*g && timed.some(b=>b.units===2 &&
          Math.abs(b.src.x-x)<.45*g && y-line(b)>2*g && y-line(b)<4*g &&
          [.3,.6,.9].every(v=>[-1,0,1].some(dx=>dk(b.src.x+dx,y-v*g))))) continue;
      if (r.label!=='hrest' && r.label!=='erest') return;
      rests.push({units:r.label==='hrest'?8:2,notes:[],rest:true,src:{mi:notes[0].src.mi,x,g}});
    }
    // 꾸밈음에 바로 붙은 8분쉼표가 빠졌다면 둥근 머리와 사선 꼬리를 함께 찾는다.
    for (const b of timed) if (b.grace && !rests.some(r=>Math.abs(b.src.x-r.src.x)<3*g)) {
      // 쉼표가 걸친 위쪽 두 칸과 전체 줄 간격은 반 픽셀 정도 다를 수 있다.
      // 꼬리 끝의 반올림이 달라지는 경우 실제 위쪽 줄 간격으로 한 번 더 확인한다.
      const findRest=g=>{
        for (let x=b.src.x-2.9*g;x<b.src.x-2.35*g;x++) {
          const ink=(x,u,v)=>dk(x+g*u,s.top+g*v);
          if (![-.12,0,.12].every(d=>ink(x,-.19+d,1.5) && ink(x,-.19,1.5+d)) ||
              ink(x,-.2,1.12) || (ink(x,-.2,1.85) && ink(x,-.36,1.85)) || ink(x,.55,2.4) ||
              ![1.53,1.76,2.25,2.58,2.82].every(v=>[-.12,-.08,0,.08,.12].some(d=>ink(x,.43-(v-1.53)*.32+d,v)))) continue;
          return x;
        }
      };
      const gap=(s.lines[2].y-s.lines[0].y)/2;
      const x=findRest(g) ?? (gap!==g && Math.abs(gap-g)<=.06*g ? findRest(gap) : undefined);
      if (x!=null) rests.push({units:2,notes:[],rest:true,src:{mi:b.src.mi,x,g}});
    }
    const beats=timed.concat(rests).sort((a,b)=>a.src.x-b.src.x);
    const start=beats[0].src.x, step=(right-start)/16;
    if (step<.7*g || start-left<.6*g || start-left>(first?5.5:3.5)*g) return;
    let pos=0;
    for (let i=0;i<beats.length;i++) {
      const b=beats[i], x=b.src.x, end=beats[i+1]?.src.x ?? right;
      if (Math.abs((x-start)/step-pos)>.36) return;
      const length=(end-x)/step;
      // 아래 기둥에 독립된 8분 꼬리와 두 칸 간격이 모두 확인되면,
      // 위쪽 줄에 묻힌 기둥 때문에 붙은 4분 판정을 바로잡는다.
      if (b.units===4 && b.notes.length===1 && Math.abs(length-2)<.36 && down(b) && flag(b)) b.units=2;
      // 서로 다른 줄의 8분음표는 빔이 기울어 가로 탐색에서 끊길 수 있다.
      // 두 기둥과 사이의 굵은 연결선, 박자 간격을 모두 확인한다.
      const next=beats[i+1];
      if (b.units===4 && b.notes.length===1 && Math.abs(length-2)<.36 &&
          next?.units===2 && next.notes.length===1 && !next.grace &&
          Math.abs(line(b)-line(next))<1.2*g && down(b) && down(next)) {
        const base=(line(b)+line(next))/2+3.35*g, width=end-x;
        const joined=rise=>{
          for(let j=1;j<12;j++) {
            const t=j/12, y=base+(t-.5)*rise*g;
            if(![-.12,0,.12].every(v=>dk(x+t*width,y+v*g))) return false;
          }
          return true;
        };
        if ([0,-.5,.5].some(joined)) b.units=2;
      }
      if (b.units===4 && !b.rest && Math.abs(length-8)<.36) {
        // 2분음표를 4분음표와 쉼표로 분할한 경우. 뒤쪽 빈 칸에 다른 기호가 없어야 한다.
        for (let xx=x+step*4;xx<end-g;xx+=2) for (let k=0;k<5;k++)
          if (dk(xx,s.lines[k].y+g*.5)) return;
        b.units=8;
      }
      if (![1,2,3,4,6,8].includes(b.units) || Math.abs(length-b.units)>.39) return;
      if (!b.rest) b._u=b.units;
      pos+=b.units;
    }
    if (pos!==16) return;
    // 같은 줄과 프렛의 이웃한 두 음. 마디선은 지나갈 수 있지만 쉼표와 꾸밈음은 건너뛰지 않는다.
    const arc=(x1,x2,y,side=-1)=>{
      const width=x2-x1;
      if (width<1.8*g || width>10*g) return false;
      for (const [top,rise] of (side>0 ? [[1.48,.68]] : [[1.4,.72],[1.34,.65],[1.46,.7],[1.95,1.32],[2,1.32],[1.87,1.24]])) {
        const ink=(t,h)=>dk(x1+width*t,y+side*h*g);
        const hit=(t,h)=>[0,-.07,.07].some(d=>ink(t,h+d));
        if (![.42,.5,.58].every(t=>hit(t,top) && !ink(t,top+.23) && !ink(t,top-.19))) continue;
        if ([.05,.95].some(t=>hit(t,top))) continue;
        let count=0;
        for (let j=4;j<=16;j++) {
          const t=j/20;
          if (hit(t,top-rise*(2*t-1)**2)) count++;
        }
        if (count>=11) return true;
      }
      return false;
    };
    // 단음 뒤의 겹음은 두 줄에 실제 곡선이 있고 뒤 기둥마다 빗금이 보일 때만 다시 친다.
    if (mixed) {
      if (rests.length || beats[0].units!==6) return;
      const [,a,b,...slashes]=beats;
      if (a.notes.concat(b.notes).some(n=>n.fromStem) ||
          slashes.some(bt=>!bt.notes.every(n=>n.fromStem) ||
            ![0,1,2,3].some(dx=>tabSlash(dk,s,bt.src.x+dx,.12)))) return;
      const x=a.src.x, span=b.src.x-x;
      const ns=a.notes.slice().sort((l,r)=>r.string-l.string);
      if (Math.abs(span-3*g)>.5*g || !arc(x-.1*g,b.src.x-.8*g,s.lines[5-ns[1].string].y,1) ||
          !arc(x+.9*g,b.src.x,s.lines[5-ns[0].string].y)) return;
      for (const n of a.notes) n.tieOrigin=true;
      for (const n of b.notes) { delete n.tieOrigin; n.tied=n.tieDest=true; }
      for (const bt of slashes) for (const n of bt.notes) {
        delete n.tieOrigin; delete n.tied; delete n.tieDest;
      }
    }
    for (let i=0;i<beats.length;i++) {
      const a=i ? beats[i-1] : previous?.at(-1), b=beats[i];
      if (b.notes.length!==1 || b.grace) continue;
      const n=b.notes[0], p=a?.notes[0];
      if (p && a.notes.length===1 && a.src && p.string===n.string && p.fret===n.fret &&
          !p.slide && !n.slide && (arc(a.src.x,b.src.x,line(b)) || arc(a.src.x,b.src.x,line(b),1))) {
        p._start=true;
        n._stop=true;
      }
      // 줄바꿈 양쪽의 반쪽 붙임줄은 각각 확인한 후 되돌이를 펼친 순서에서 연결한다.
      if (first && !i && arc(left,b.src.x,line(b))) n._stop=true;
      if (last && i===beats.length-1 && arc(b.src.x,right,line(b))) n._start=true;
    }
    return beats;
  }

  // 이웃 줄에 닿아 한 덩어리로 검출된 숫자를 줄 간격 안에서 각각 다시 읽는다.
  // 이미 읽은 TAB 화소와 기존 숫자 표본만 쓴다.
  function tabDigit(dk,s,x,string) {
    const E=globalThis.ScoreV3, g=s.gap, y=s.lines[5-string]?.y;
    if (!E || !Number.isFinite(y)) return null;
    let l=Infinity, r=-1, t=Infinity, b=-1;
    for (let j=Math.ceil(y-.43*g);j<=y+.48*g;j++)
      for (let i=Math.ceil(x-.38*g);i<=x+.38*g;i++) if (dk(i,j)) {
        if (Math.abs(j-y)>.14*g) { l=Math.min(l,i); r=Math.max(r,i); }
        t=Math.min(t,j); b=Math.max(b,j);
      }
    const w=r-l+1, h=b-t+1;
    if (w<.35*g || h<.6*g || Math.abs((l+r)/2-x)>.16*g) return null;
    const a=new Float32Array(w*h);
    for (let j=0;j<h;j++) for (let i=0;i<w;i++) a[j*w+i]=+dk(l+i,t+j);
    return E.classify({w,h,a},E.templates().filter(v=>/^\d$/.test(v.label)));
  }

  function printedDot(dk,x,y,g) {
    for (const dx of [0,-1,1]) for (const dy of [0,-1,1]) {
      const u=x+dx,v=y+dy;
      if ([0,-.075,.075].every(d=>dk(u+d*g,v) && dk(u,v+d*g)) &&
          [-.31,.31].every(d=>!dk(u+d*g,v) && !dk(u,v+d*g))) return true;
    }
    return false;
  }

  function tabQuarterRest(dk,s,center) {
    const g=s.gap;
    for (let x=Math.round(center-.5*g);x<=center+.5*g;x++) {
      const ink=(u,v)=>dk(x+u*g,s.top+v*g);
      const near=(u,v)=>[-.1,0,.1].some(d=>ink(u+d,v));
      if (near(-.16,.64) && near(.04,.84) && near(-.16,1.78) &&
          near(.08,2.26) && near(-.26,2.7) && near(.32,2.7) &&
          near(-.16,3.17) && !ink(-.4,1.34) && !ink(.41,1.8) && !ink(-.29,2.26) && !ink(.32,3.25)) return x;
    }
  }

  // 첫 박이 쉼표이고 둘째 박에 짧게 끊는 겹음이 있는 경우.
  function detachedPairs(bar,s,dk,model,tuning,notes,previous) {
    const g=s.gap,[left,right]=bar._x;
    if (!model?.digits || !notes.length || notes.some(b=>!b.src || b.notes.some(n=>
        n.dead || n.hopoDest || n.hopoOrigin || (n.slide && !(b.notes.length===3 && n.string===1 && n.slide===8))))) return;
    const row=str=>model.digits.filter(d=>Math.abs(d.y-s.lines[5-str].y)<.18*g && /^\d$/.test(d.label));
    const beat=(x,units,ns=[])=>({units,notes:ns,rest:!ns.length,src:{...notes[0].src,x}});
    const ink=(x,v)=>dk(x,s.top+g*v);
    const vertical=(x,a,b)=>[-2,-1,0,1,2].some(dx=>{
      for (let y=a;y<=b;y+=.16) if (!ink(x+dx,y)) return false;
      return true;
    });
    const near=(a,b)=>Math.abs(a-b)<.32*g;
    const upper=row(5);
    // 축소 사진에서 한 글자가 두 자리 프렛으로 읽힌 경우. 넓은 상자, 옆 글자나
    // 두 번째 획이 있는 자리, 교정된 숫자는 건드리지 않고 판독 후보만 다시 만든다.
    for (const b of notes) for (const n of b.notes) if (n.fret>=10) {
      const split=model.digits.find(d=>+d.label===n.fret && near(d.x,b.src.x) &&
        Math.abs(d.y-s.lines[5-n.string]?.y)<.18*g);
      if (n.string<4 || !split?.box || split.verified || split.vec || split.paren ||
          !(split.leadOne || split.twoDigit) || split.box[2]-split.box[0]+1>.85*g ||
          split.box[3]-split.box[1]+1<.74*g) return;
      const x=split.x, y=split.y;
      if (!vertical(x,2.25,4.3)) return;
      for (let i=Math.ceil(.46*g);i<=.87*g;i++) for (let j=Math.ceil(.17*g);j<=.38*g;j++)
        if (dk(x-i,y-j) || dk(x+i,y-j) || dk(x-i,y+j) || dk(x+i,y+j)) return;
      const hi=tabDigit(dk,s,x,5), lo=tabDigit(dk,s,x,4);
      if (!hi || !lo || hi.score<.76 || lo.score<.76 || hi.margin<.04 || lo.margin<.035) return;
      const at=upper.findIndex(d=>near(d.x,x));
      const candidate={x,y:s.top,label:hi.label};
      if (at<0) upper.push(candidate);
      else upper[at]=candidate;
    }
    const pair=(d,str,short)=>{
      const x=d.x;
      if (short && (!printedDot(dk,x,s.top+(str===5?-1.25:-.4)*g,g) || !vertical(x,7.2-str,9.3-str))) return;
      const hi=tabDigit(dk,s,x,str);
      let lo=tabDigit(dk,s,x,str-1);
      if (!hi || !lo || hi.score<.695 || lo.score<.71) return;
      // 좁게 잘린 두 글자는 각각 같은 숫자로 재검출되고 아랫획이 넓을 때만 바꾼다.
      // 세로획만 남아 1로 좁게 잘린 4는 별도 판독, 긴 가로획, 아래로 나온 기둥이 모두 있어야 한다.
      const cross=d.label==='1' && hi.label==='4' && hi.score>.71 && hi.margin>.025 &&
        str===5 && !short && !d.verified && !d.taught && !d.learned && !d.ai && !d.voted && vertical(x,2.22,4.35) &&
        [.17,.21,.25].some(v=>[-.32,-.2,-.1,0,.1,.17].every(u=>ink(x+u*g,v))) &&
        [.31,.38].every(v=>ink(x,v) && !ink(x-.28*g,v) && !ink(x+.22*g,v));
      if (hi.label!==d.label && !cross && !(d.label==='1' && hi.label==='2' && lo.label===hi.label && (hi.margin>.025 || hi.margin>.018 && lo.margin>.025) &&
          [0,1].every(y=>[.3,.36,.42].some(v=>[-.19,0,.19].every(u=>ink(x+u*g,y+v)))))) return;
      if (lo.margin<.035) {
        const match=row(str-1).find(r=>near(r.x,x) && r.photoMatch);
        if (match) lo=match;
      }
      if (lo.margin<.02 && lo.label!==hi.label) {
        const independent=row(str-1).find(r=>near(r.x,x) && (r.photoMatch || r.agree && r.score>.8) && r.label===hi.label);
        if (independent) lo=independent;
      }
      if (lo.label!==hi.label && (lo.score<.735 || lo.margin<.02) &&
          !row(str-1).some(r=>near(r.x,x) && r.label===lo.label && r.score>.76)) return;
      return [hi,lo].map((h,i)=>({string:str-i,fret:+h.label,pitch:tuning[str-i]+(+h.label),
        ...(short?{staccato:true}:{})}));
    };
    const aligned=xs=>notes.every(n=>xs.some(x=>near(x,n.src.x)));
    const eighthRest=x=>[-.16,-.08,0,.08,.16].some(dx=>[-1,0,1].some(dy=>{
      const has=(u,v)=>ink(x+(u+dx)*g,v+dy/g);
      return [-.1,0,.1].every(t=>has(-.2+t,1.48) && has(-.2,1.48+t)) &&
        !has(-.22,1.1) && !has(-.3,2.4) && [1.65,2.25,2.58,2.78].every(v=>
          [-2,-1,0,1,2].some(i=>has(.46-(v-1.65)*.32+i/g,v)));
    }));
    if (upper.length===2) for (const d of row(4)) {
      if (upper.some(a=>near(a.x,d.x)) || d.score<.7 || !vertical(d.x,2.25,4.3)) continue;
      const hit=tabDigit(dk,s,d.x,5);
      if (hit?.score>.695 && hit.margin>.065) upper.push({...d,label:hit.label});
    }
    upper.sort((a,b)=>a.x-b.x);
    // 두 8분 겹음 뒤에 스타카토와 2분쉼표. 앞 마디 끝과 두 곡선이 모두 확인되면 각 줄을 잇는다.
    if (upper.length===3 && aligned(upper.map(d=>d.x))) {
      const [a,b,c]=upper, step=(c.x-a.x)/2, half=c.x+2*step;
      const ns=pair(c,5,true);
      if (ns && a.x-left<3.5*g && step>1.7*g && step<5*g && near(b.x,a.x+step) &&
          Math.abs(right-half-4*step)<.7*g && vertical(a.x,2.2,4.2) && vertical(b.x,2.2,4.2) &&
          [-.4,0,.4].every(d=>ink(half+d*g,1.6) && ink(half+d*g,1.83)) &&
          !ink(half,1.24) && !ink(half-g,1.7) && !ink(half+g,1.7)) {
        const beamed=[4.1,4.2,4.3].some(v=>{
          for (let i=a.x+3;i<b.x-3;i++) if (!ink(i,v) || !ink(i,v+.16)) return false;
          return true;
        });
        const p=pair(a,5,false), q=pair(b,5,false);
        if (beamed && p && q) {
          const prior=previous?.at(-1);
          // 마디선 양옆 간격은 서로 다를 수 있으므로 왼쪽 곡선 길이를 앞 음과의 거리로 정한다.
          const reach=(left-prior?.src?.x)/2.9;
          const at=(u,v)=>ink(left+u*(u<0?reach:g),v);
          const arc=(u,v)=>[-.12,-.06,0,.06,.12].some(d=>at(u,v+d));
          if (prior?.units===2 && reach>.55*g && reach<1.35*g && prior.notes.length===2 &&
              p.every(n=>prior.notes.some(o=>o.string===n.string && o.fret===n.fret)) &&
              arc(-1.8,-1.23) && arc(-.4,-1.4) && arc(.5,-1.35) && arc(1.5,-1.14) &&
              !at(-.4,-1.05) && !at(.5,-1.72) && arc(-1.4,2.44) && arc(-.4,2.5) &&
              arc(.5,2.4) && !at(.5,2.8)) {
            for (const n of prior.notes) n._start=true;
            for (const n of p) n._stop=true;
          }
          return [beat(a.x,2,p),beat(b.x,2,q),beat(c.x,4,ns),beat(half,8)];
        }
      }
    }
    for (const str of [4,5]) {
      if (!notes.some(b=>b.notes.some(n=>n.string===str))) continue;
      const ds=str===5?upper:row(str);
      if (notes.some(b=>b.notes.some(n=>n.slide) && !(str===5 && near(b.src.x,upper[1]?.x) &&
          vertical(upper[1].x,2.2,4.35) && model.digits.some(d=>near(d.x,b.src.x) &&
            Math.abs(s.lines[4].y-d.y)<.2*g && d.score<.74)))) continue;
      for (const d of ds) {
        const x=d.x, q=(right-x)/3, start=x-q;
        if (q<3*g || q>10*g || start-left<g || start-left>3.5*g) continue;
        const first=pair(d,str,true);
        if (!first) continue;
        const a=tabQuarterRest(dk,s,start);
        if (a==null) continue;
        const out=[beat(a,4),beat(x,4,first)];
        // 첫 겹음 뒤의 쉼표와 꼬리 달린 겹음이 교대로 인쇄된 경우.
        if (str===5 && upper.length===3 && d===upper[0]) {
          const [,b,c]=upper, step=(c.x-x)/5, r1=b.x-step, r2=c.x-step;
          if (step>1.7*g && step<5*g && near(x+step*3,b.x) && Math.abs(right-c.x-step)<.47*g &&
              aligned([a,x,r1,b.x,r2,c.x]) && eighthRest(r1) && eighthRest(r2) &&
              [b,c].every(e=>vertical(e.x,2.22,4.35) &&
                [.28,.36,.44].some(dx=>[3.5,3.62,3.74].some(v=>ink(e.x+dx*g,v))))) {
            const p=pair(b,str,false), z=pair(c,str,false);
            if (p && z) return [...out,beat(r1,2),beat(b.x,2,p),beat(r2,2),beat(c.x,2,z)];
          }
          // 맞붙은 두 줄을 한 글자로 자른 경우, 숫자 상자 대신 기둥의
          // 실제 중심을 찾는다. 두 꼬리와 세 쉼표가 모두 보여야 다시 읽는다.
          if (!model.digits.some(v=>v.taught || v.learned || v.ai || v.voted || v.verified || v.vec || v.paren)) {
            const stemCenter=d=>{
              const cols=[];
              for (let u=Math.ceil(d.x-.34*g);u<=d.x+.34*g;u++) {
                let v=2.23;
                for (;v<=4.35;v+=.13) if (!ink(u,v)) break;
                if (v>4.35) cols.push(u);
              }
              if (!cols.length || cols.at(-1)-cols[0]>.23*g) return;
              return (cols[0]+cols.at(-1))/2;
            };
            const y=stemCenter(b), z=stemCenter(c), gap=(z-x)/5;
            if (gap>1.7*g && gap<5*g && near(x+3*gap,y) && Math.abs(right-z-gap)<.47*g &&
                aligned([a,x,y-gap,y,z-gap,z]) && eighthRest(y-gap) && eighthRest(z-gap) &&
                [y,z].every(cx=>[.29,.37,.45].some(dx=>[3.5,3.65,3.75].some(v=>ink(cx+dx*g,v))))) {
              const read=cx=>{
                const ns=[];
                for (const string of [5,4]) {
                  const hits=[-1,0,1].map(dx=>tabDigit(dk,s,Math.round(cx)+dx,string));
                  if (hits.some(v=>!v || v.label!==hits[0].label || v.score<.70) ||
                      !hits.some(v=>v.margin>.02 && v.score>.75)) return;
                  const fret=+hits[0].label;
                  ns.push({string,fret,pitch:tuning[string]+fret});
                }
                return ns;
              };
              const p=read(y), q=read(z);
              if (p && q) return [...out,beat(y-gap,2),beat(y,2,p),beat(z-gap,2),beat(z,2,q)];
            }
          }
        }
        const last=ds.find(v=>near(v.x,x+2*q));
        if (last) {
          const rest=tabQuarterRest(dk,s,x+q), second=pair(last,str,true);
          if (rest!=null && second && aligned([a,x,rest,last.x])) return [...out,beat(rest,4),beat(last.x,4,second)];
        }
        // 네 개의 8분음표가 하나의 빔으로 이어진 경우만 뒷부분의 박자를 복구한다.
        const run=notes.filter(n=>n.src.x>x+.5*q).map(b=>{
          if (b.notes.length!==2) return b;
          const [high,low]=b.notes[0].string>b.notes[1].string ? b.notes : [b.notes[1],b.notes[0]];
          if (high.fret!==1 || !vertical(b.src.x,-1.55,4.05-low.string) ||
              !row(high.string).some(d=>near(d.x,b.src.x) && d.narrow1)) return b;
          return {...b,notes:[low]};
        });
        if (run.length!==4 || !aligned([a,x,...run.map(n=>n.src.x)]) ||
            run.some((n,i)=>n.notes.length!==1 || !near(n.src.x,x+q*(1+i/2)))) continue;
        const low=run[0].src.x, high=run[3].src.x;
        const beam=base=>{
          for (let u=low+3;u<high-2;u++) {
            const v=base-.5*(u-low)/(high-low);
            if (!ink(u,v) || !ink(u,v+.17)) return false;
          }
          return run.every((b,i)=>vertical(b.src.x,base-i/6+.18,3.9-b.notes[0].string));
        };
        if ([-2,-1.95,-1.9,-1.85,-1.8].some(beam))
          return out.concat(run.map(b=>({...b,units:2,_u:2})));
      }
    }
  }

  // 도돌이표의 두꺼운 세로줄을 1·2로, 4분쉼표 윗획을 프렛으로 읽은 경우.
  // 8분음표 네 개의 빔과 기둥, 마지막 스타카토와 쉼표를 따로 확인한다.
  function slideRun(bar,s,dk,model,notes) {
    const g=s.gap, [left,right]=bar._x;
    if (notes.length<5 || notes.length>7 || notes.some(b=>!b.src) ||
        model.digits.some(d=>d.taught || d.learned || d.voted || d.ai || d.paren)) return;
    const edge=notes[0].src.x-left<1.25*g ? 1 : 0;
    if (edge) {
      const x=notes[0].src.x;
      if (x-left<.42*g || notes[0].notes.some(n=>n.dead || n.slide || n.tieDest || n.tieOrigin) ||
          ![-.21,.21].some(dir=>[0,dir].every(u=>{
            for (let y=s.top+2;y<s.bot-2;y++) if (!dk(x+u*g,y)) return false;
            return true;
          }))) return;
    }
    const run=notes.slice(edge,edge+5), tail=run[4], extra=notes[edge+5];
    const down=tail?.notes[0]?.slide===4, string=down ? 3 : 1;
    if (!tail || !down && (!edge || tail.notes[0].slide) || notes.length>edge+6 || run.some((b,i)=>
        b._u!==(i===4?4:2) || b.notes.length!==1 || b.notes.some(n=>n.string!==string || n.dead ||
          n.hopoOrigin || n.hopoDest || n.tieOrigin || n.tieDest || i<4 && n.slide))) return;
    const x=tail.src.x, step=(x-run[0].src.x)/4;
    if (step<1.7*g || step>5*g || run[0].src.x-left>3.6*g || Math.abs(right-x-4*step)>.85*g ||
        run.some((b,i)=>Math.abs(b.src.x-x+(4-i)*step)>.23*g) || !printedDot(dk,x,down?s.top+.58*g:s.bot+.6*g,g)) return;
    const rest=tabQuarterRest(dk,s,x+2*step);
    if (rest==null || extra && (Math.abs(extra.src.x-rest)>.28*g ||
        extra.notes.some(n=>n.slide || n.tieDest || n.tieOrigin || n.dead))) return;
    if (model.digits.some(d=>{
      if (edge && Math.abs(d.x-notes[0].src.x)<.2*g) return !d.narrow1 && (d.agree || d.score>=.74);
      if (Math.abs(d.x-rest)<.28*g) return d.agree || d.score>=.74;
      return !run.some(b=>Math.abs(d.x-b.src.x)<.2*g && +d.label===b.notes[0].fret &&
        Math.abs(d.y-s.lines[5-string].y)<.2*g && d.score>=.74);
    })) return;
    const y0=down?s.top+3.15*g:s.top+.75*g, y1=down?s.bot+.3*g:s.top+2.95*g;
    if (!run.every(b=>[-1,0,1].some(dx=>{
      for(let y=y0;y<y1;y++) if (!dk(b.src.x+dx,y)) return false;
      return true;
    }))) return;
    const beam=down?s.bot+.26*g:s.top+.75*g;
    for (let p=run[0].src.x+3;p<run[3].src.x-3;p+=2)
      if (!dk(p,beam-.1*g) || !dk(p,beam+.1*g)) return;
    return [...run.slice(0,4).map(b=>({...b,units:2})),
      {...tail,units:4,notes:[{...tail.notes[0],staccato:true}]},
      {units:4,notes:[],rest:true,src:{...tail.src,x:rest}}];
  }

  // 아래줄의 한 음과 4분쉼표 앞에 같은 줄의 8분음표 네 개가 한 빔으로 묶인 경우.
  function beamedEnding(bar,s,dk,model,tuning,notes) {
    const g=s.gap,[left,right]=bar._x;
    // 쉼표의 윗획과 갈고리가 두 줄의 프렛으로 보일 때가 있다. 낮은 점수의
    // 조각만 보류하고 아래에서 실제 쉼표와 스타카토, 빔을 모두 확인한다.
    let fragment;
    if (notes.length===6 && notes.at(-1).src && notes.at(-1).notes.every(n=>
        (n.string===3 || n.string===4) && model?.digits?.some(d=>
          Math.abs(d.x-notes.at(-1).src.x)<.18*g && Math.abs(d.y-s.lines[5-n.string].y)<.2*g &&
          !d.agree && !d.verified && d.score<.73))) {
      fragment=notes.at(-1);
      notes=notes.slice(0,-1);
    }
    const tail=notes.at(-1);
    if (!model?.digits || !tail?.src || tail._u!==4 || tail.notes.length!==1 ||
        tail.notes[0].string!==1 || notes.length<4 || notes.length>5 ||
        notes.some(b=>!b.src || b.notes.some(n=>n.dead || n.tieDest || n.tieOrigin || n.slide))) return;
    if (!fragment && notes.length===5 && notes.every(n=>n.notes.length===1)) return;
    const x=tail.src.x;
    if (!printedDot(dk,x,s.bot+.6*g,g)) return;
    const row=model.digits.filter(d=>d.x>left && d.x<x-.6*g && !d.ignored && !d.reject &&
      Math.abs(d.y-s.lines[4].y)<.2*g).sort((a,b)=>a.x-b.x);
    if (row.length!==4 || row.some(d=>!/^\d$/.test(d.label) || d.vec || d.verified || d.paren)) return;
    const step=(x-row[0].x)/4;
    if (step<1.7*g || step>5*g || row[0].x-left>3.5*g || Math.abs(right-x-4*step)>.85*g ||
        row.some((d,i)=>Math.abs(d.x-x+(4-i)*step)>.23*g)) return;
    const rest=tabQuarterRest(dk,s,x+2*step);
    if (rest==null || (fragment && Math.abs(fragment.src.x-rest)>.28*g)) return;
    // 숫자 자리를 실제로 가로지르는 기둥만 오인으로 제거한다.
    const stem=d=>[-2,-1,0,1,2].some(dx=>{
      for (let i=.75;i<=3.02;i+=.1) if (!dk(d.x+dx,s.top+i*g)) return false;
      return true;
    });
    if (!row.every(stem) || !notes.slice(0,-1).every(b=>row.some(d=>Math.abs(b.src.x-d.x)<.2*g) &&
        b.notes.every(n=>n.string===1 || (n.string===2 && model.digits.some(d=>
          Math.abs(d.x-b.src.x)<.2*g && Math.abs(d.y-s.lines[3].y)<.2*g && d.score<.74))))) return;
    for (let u=row[0].x+3;u<row[3].x-3;u++)
      if (!dk(u,s.top+.65*g) || !dk(u,s.top+.85*g)) return;
    const out=[];
    for (const d of row) {
      const hit=tabDigit(dk,s,d.x,1);
      if (hit?.label!==d.label || hit.score<.72) return;
      out.push({units:2,_u:2,notes:[{string:1,fret:+d.label,pitch:tuning[1]+(+d.label)}],rest:false,src:{...tail.src,x:d.x}});
    }
    return [...out,{...tail,units:4,notes:[{...tail.notes[0],staccato:true}]},
      {units:4,notes:[],rest:true,src:{...tail.src,x:rest}}];
  }

  // 두 묶음의 8분 빔과 하행 슬라이드, 또는 8분쉼표로 시작하는 스타카토 종지.
  function endingRun(bar,s,dk,model,tuning,notes) {
    const [left,right]=bar._x, g=s.gap, src=notes[0]?.src;
    if (!src || !model?.digits || (notes.length>2 && notes.length<7) ||
        notes.some(b=>b.notes.some(n=>n.dead || n.tieOrigin || n.tieDest || n.hopoOrigin || n.hopoDest))) return;
    const ds=model.digits.filter(d=>{
      // 스타카토가 가장 아랫줄에 닿아 좁은 숫자로 분류된 경우.
      if(!d.box || d.verified || d.agree || d.score>.76 || d.box[2]-d.box[0]>.48*g ||
          Math.abs(d.y-s.bot)>.18*g) return true;
      return !model.digits.some(o=>o.photoMatch && Math.abs(o.x-d.x)<.16*g &&
        Math.abs(o.y+2*g-d.y)<.16*g && printedDot(dk,o.x,o.y+1.62*g,g));
    }).sort((a,b)=>a.x-b.x);
    // 프렛 위로 뻗은 기둥 때문에 숫자가 하나 더 검출되면 끊기지 않은 세로획인지 검사한다.
    const stem=(d,lo,hi)=>[-2,-1,0,1,2].some(dx=>{
      for(let y=Math.round(d.y-hi*g);y<=d.y-lo*g;y++) if(!dk(d.x+dx,y)) return false;
      return true;
    });
    const row=ds.filter(d=>!ds.some(o=>Math.abs(o.x-d.x)<.21*g && o.y>d.y+.7*g &&
      (d.narrow1 || d.score<.74) && stem(o,.99,(o.y-d.y)/g+.44)));
    if ((row.length!==2 && row.length!==8) || row.some(d=>!/^\d$/.test(d.label) || d.paren || d.verified || d.vec)) return;
    const a=row[0], b=row.at(-1), step=(b.x-a.x)/(row.length-1);
    if (step<1.8*g || step>5*g || row.some((d,i)=>Math.abs(d.x-a.x-i*step)>.2*g)) return;
    const ink=(u,v)=>dk(b.x+u*g,b.y+v*g);
    const rest=(x,units)=>({units,rest:true,notes:[],src:{...src,x}});
    if (row.length===8) {
      if (Math.abs(right-b.x-step)>.45*g || a.x-left>step || !row.every(d=>stem(d,1,2.6))) return;
      const beamY=Math.max(...row.map(d=>d.y))-4.25*g;
      for (const i of [0,4]) for (let x=row[i].x+3;x<row[i+3].x-3;x+=2)
        if (![-.16,-.08,0,.08,.16].some(h=>dk(x,beamY+(h-.12)*g)&&dk(x,beamY+(h+.12)*g))) return;
      // 물결 모양의 두 굽이와 사이의 빈 부분을 함께 확인한다.
      if (![.6,1,1.33].some(k=>[1.35,1.65,2.25,2.55,3.38].every((u,i)=>
        [-.07,0,.07].some(h=>ink(u,k*[.36,.36,.5,.74,1.16][i]+h))) &&
        !ink(1.7,.72) && !ink(2.55,1.36))) return;
    } else {
      if (Math.abs(a.y-b.y)>.18*g || Math.abs(right-b.x-step*6)>g ||
          a.x-left<step || a.x-left>2.4*step || !row.every(d=>stem(d,1.1,3.15))) return;
      const r=a.x-step,h=b.x+2*step;
      const mark=(x,u,v)=>dk(x+u*g,s.top+v*g);
      if (![0,-.1,.1].some(d=>mark(r,-.19+d,1.5) && mark(r,.42+d,1.57) && mark(r,.14+d,2.65)) ||
          ![0,-.16,.16].some(t=>[-.37,0,.37].every(u=>mark(h,u+t,1.65) && mark(h,u+t,1.82) && !mark(h,u+t,1.35))) ||
          ![0,-.08,.08].some(v=>[0,-.07,.07].every(d=>ink(d,1.54+v)&&ink(0,1.54+d+v)) &&
            !ink(.34,1.54+v) && !ink(-.34,1.54+v))) return;
    }
    const out=[];
    for (const d of row) {
      const string=Math.round((s.bot-d.y)/g),hit=tabDigit(dk,s,d.x,string);
      if ((!hit || hit.score<.68) && !d.photoMatch &&
          !(d.agree && d.score>.8 && d.margin>.08 && hit?.score>.65 && hit.label===d.label)) return;
      let fret=+d.label;
      if (!d.photoMatch && hit.label!==d.label && !d.agree && hit.score>=.79 && hit.label!=='0' && !(d.label==='8' && hit.label==='6' && hit.margin<.025)) fret=+hit.label;
      if (row.length===2 && d===b && hit?.label===a.label && hit.score>.73 && hit.margin>.025 &&
          d.score<.79 && !d.verified) fret=+hit.label;
      // 9는 왼쪽 아래가 열려 있다. 두 구멍이 모두 닫힌 글자만 8로 다시 읽는다.
      if (fret===9 && !d.photoMatch && d.margin<.03 && hit?.label==='8' && hit.score>.8) {
        const black=(x,y)=>dk(d.x+x*g,d.y+y*g);
        const closed=(v)=>[-.06,0,.06].some(t=>!black(t,v) && !black(t,v+.04) &&
          [-.22,.22].every(x=>black(x,v)) &&
          [-.18,.18].every(dy=>[-.05,0,.05].some(u=>black(t,v+dy+u))));
        if ([-.17,-.13].some(closed) && closed(.23)) fret=8;
      }
      const n={string,fret,pitch:tuning[string]+fret};
      if (d===b) { if (row.length===8) n.slide=4; else n.staccato=true; }
      out.push({units:d===b && row.length===2 ? 4 : 2,rest:false,notes:[n],src:{...src,x:d.x}});
    }
    return row.length===8 ? out : [rest(a.x-step,2),...out,rest(b.x+2*step,8)];
  }

  // 4/4 TAB의 쉼표–화음–쉼표–반복 빗금. 이미 읽은 리듬 검사 영역을 재사용한다.
  // 8분쉼표 뒤의 겹음과 반복 빗금 네 개. 빔과 분리된 두 꼬리, 두 번째 쉼표까지
  // 모두 확인해야 기둥을 1로 읽거나 붙임줄로 보충한 음을 반복 화음으로 바꾼다.
  function beamedSlashes(bar,s,dk,model,notes) {
    const source=notes[0], g=s.gap, [left,right]=bar._x;
    // 점4분음 다음의 두 겹음과 반복 빗금 세 개. 위아래 붙임줄과 세 기둥을
    // 모두 잇는 빔을 확인한 뒤에만 쉼표로 채워진 박자를 다시 만든다.
    if (notes.length===3 && source.notes.length===1 && source.notes[0].string===1 &&
        source._u===4 && notes.slice(1).every(b=>b._u===2 && b.notes.length===2 &&
          b.notes.every(n=>[1,2].includes(n.string))) &&
        notes.every(b=>b.src && b.notes.every(n=>!n.dead && !n.hopoDest && !n.hopoOrigin &&
          !n.slide && !n.fromStem && !n.staccato)) && model.digits.length===5 &&
        model.digits.every(d=>d.agree && !d.taught && !d.learned && !d.ai && !d.voted && !d.paren)) {
      const [,a,b]=notes, x=source.src.x, step=b.src.x-a.src.x;
      if (step<2*g || step>4*g || x-left>3.5*g || Math.abs(a.src.x-x-3*step)>.42*g ||
          Math.abs(right-b.src.x-4*step)>.42*g || !printedDot(dk,x+.81*g,s.lines[4].y-.5*g,g) ||
          !a.notes.every(n=>b.notes.some(m=>n.string===m.string && n.fret===m.fret))) return;
      const mid=(a.src.x+b.src.x)/2, ink=(p,h)=>dk(p,s.top+g*h);
      if (![1,-1].every(sign=>[.1,.4,.68].every(offset=>{
        const p=mid+offset*sign*g, y=sign>0?1.64:5.4;
        return [-.08,0,.08].some(d=>ink(p,y+d)) && !ink(p,y-.29);
      }))) return;
      const stems=[1,2,3].map(i=>{
        const pos=b.src.x+i*step-.58*g;
        for (let p=Math.round(pos-.4*g);p<pos+.4*g;p++) if (tabSlash(dk,s,p,0)) return p;
      });
      if (stems.some((p,i)=>p==null || i>0 && Math.abs(p-stems[i-1]-step)>.24*g)) return;
      for (let p=Math.ceil(b.src.x)+3;p<stems[2]-2;p++) if (!ink(p,7.12) || !ink(p,7.32)) return;
      const beat=(p,tie)=>({units:2,rest:false,src:{...a.src,x:p},
        notes:a.notes.map(({string,fret,pitch})=>({string,fret,pitch,...(tie===1?{tieOrigin:true}:
          tie===2?{tieDest:true,tied:true}:{})}))});
      return [{...source,units:6,_u:6},beat(a.src.x,1),beat(b.src.x,2),...stems.map(p=>beat(p+.58*g))];
    }
    // 점이 두 개인 겹음 뒤에 붙임줄로 이은 두 겹음, 짧은 빗금, 8분쉼표가 이어진다.
    // 빔의 높이를 맨 아래 줄에서 재고 마지막 화음과의 간격도 대조한다.
    if (notes.length===4 && notes.every(b=>b.src && b.notes.length===2 &&
        b.notes.every(n=>[3,4].includes(n.string) && !n.dead && !n.hopoDest && !n.hopoOrigin &&
          !n.slide && !n.fromStem && !n.staccato)) && model.digits.length===8 &&
        model.digits.every(d=>(d.agree || d.photoMatch) && !d.taught && !d.learned && !d.ai && !d.voted && !d.paren)) {
      const [,a,b,last]=notes, x=source.src.x, step=b.src.x-a.src.x, end=last.src.x;
      if (step<1.75*g || step>4*g || x-left>3.5*g || Math.abs(a.src.x-x-3*step)>.42*g ||
          Math.abs(end-b.src.x-3*step)>.42*g || Math.abs(right-end-step)>.5*g ||
          ![1,2].every(i=>printedDot(dk,x+.81*g,s.lines[i].y-.5*g,g)) ||
          !a.notes.every(n=>b.notes.some(m=>n.string===m.string && n.fret===m.fret))) return;
      const mid=(a.src.x+b.src.x)/2, ink=(p,h)=>dk(p,s.top+g*h);
      const arch=(u,h)=>[-.09,0,.09].some(d=>ink(mid+u*g,h+d));
      if (!arch(0,-.38) || !arch(-.54,-.23) || !arch(.54,-.23) || ink(mid,-.65) ||
          !arch(-.4,3.46) || !arch(-.68,3.34) || !arch(0,3.27) || ink(mid,3.66)) return;
      const rest=end-step, near=(u,h)=>[-.15,-.075,0,.075,.15].some(d=>ink(rest+(u+d)*g,h));
      if (!near(-.23,1.5) || !near(.39,1.55) || !near(.15,2.25) || !near(.05,2.67) || near(-.32,2.5)) return;
      const center=b.src.x+step, pos=center-.5*g;
      for (let p=Math.round(pos-.28*g);p<pos+.28*g;p++) {
        if (![2.62,3.4,4.57,5.26].every(h=>ink(p,h)) ||
            ![.06,.27,.48,.72,.94].every(u=>[-.1,0,.1].some(d=>ink(p+(u+d)*g,2.63-u))) ||
            ink(p+.77*g,2.54) || ink(p+.07*g,1.63)) continue;
        const beam=[5.12,5.2,5.27].some(h=>{
          for (let u=Math.ceil(b.src.x)+3;u<p-2;u++) if (!ink(u,h) || !ink(u,h+.14)) return false;
          return true;
        });
        if (!beam) continue;
        const beat=(x,tie)=>({units:2,rest:false,src:{...a.src,x},notes:a.notes.map(({string,fret,pitch})=>
          ({string,fret,pitch,...(tie===1?{tieOrigin:true}:tie===2?{tieDest:true,tied:true}:{})}))});
        return [{...source,units:6,_u:6},beat(a.src.x,1),beat(b.src.x,2),beat(center),
          {units:2,rest:true,notes:[],src:{...a.src,x:rest}},{...last,units:2,_u:2}];
      }
      return;
    }
    if (source?.notes.length!==2 || !source.src || source._u!==2 ||
        source.notes.some(n=>![3,4].includes(n.string) || n.dead || n.slide || n.tieDest ||
          n.hopoOrigin || n.hopoDest || n.fromStem)) return;
    // 첫 겹음부터 8분 빔 하나에 반복 빗금 셋이 붙고 2분쉼표가 이어지는 경우.
    const x=source.src.x, short=Math.abs(x-left-(right-x)/8)<=.65*g, step=(right-x)/(short?8:7);
    if (step<1.6*g || step>3.4*g || Math.abs(x-left-(short?1:2)*step)>.65*g) return;
    const slash=k=>{
      const target=x+k*step-.58*g;
      for (let p=Math.round(target-.5*g);p<=target+.5*g;p++)
        if (tabSlash(dk,s,p,0,short) || short && tabSlash(dk,s,p,.12,true)) return p;
    };
    const stems=(short?[1,2,3]:[1,2,4,5]).map(slash), [a,b,c,d]=stems;
    if (stems.some(v=>v==null) || (short?[b-a,c-b]:[b-a,(c-b)/2,d-c]).some(v=>Math.abs(v-step)>.22*g)) return;
    if (model.digits.some(v=>v.taught || v.learned || v.ai || v.voted || v.paren ||
        (Math.abs(v.x-x)<.25*g ? !(v.agree || v.photoMatch) :
          !(v.narrow1 && stems.some(p=>Math.abs(v.x-p)<.2*g))))) return;
    if (notes.slice(1).some(o=>!o.src || !stems.some(p=>Math.abs(o.src.x-p)<.2*g) ||
        o.notes.some(n=>!n.fromStem && (n.fret!==1 || n.slide || n.dead)))) return;
    if (short) {
      if (source.notes.some(n=>n.tieOrigin)) return;
      for (let p=x+2;p<c-2;p++) if (!dk(p,s.bot+.16*g) || !dk(p,s.bot+.36*g)) return;
      const r=x+4*step, rest=printedHalfRest(dk,s,r-.65*g,r+.65*g);
      if (rest==null || printedDot(dk,rest+1.3*g,s.top+1.5*g,g)) return;
      const src=x=>({...source.src,x});
      return [{...source,units:2},...stems.map(p=>({units:2,rest:false,src:src(p+.58*g),
        notes:source.notes.map(({string,fret,pitch})=>({string,fret,pitch}))})),
        {units:8,rest:true,notes:[],src:src(rest)}];
    }
    if (source.notes.some(n=>n.tieOrigin) && !notes[1]?.notes.every(n=>n.fromStem && n.tieDest)) return;
    const mark=(p,u,v)=>dk(p+u*g,s.top+v*g);
    const near=(p,u,v)=>[-.09,0,.09].some(t=>mark(p,u+t,v));
    const rest=p=>[0,-.1,.1,-.2,.2].map(t=>p+t*g).find(q=>
      near(q,-.26,1.45) && near(q,.38,1.52) && near(q,.2,2.22) && near(q,.05,2.68) &&
      !mark(q,-.35,2.45) && !mark(q,.46,2.64) && !mark(q,0,3.4));
    const r1=rest(x-step), r2=rest((b+c)/2+.58*g);
    const flag=(p,v)=>near(p,1,v+.65) && near(p,.96,v+1.32) &&
      near(p,.64,v+1.77) && near(p,.3,v+2.12) && !mark(p,.45,v+1.1);
    if (r1==null || r2==null || !flag(x,2.5) || !flag(c,3.5) || flag(d,3.5)) return;
    for (let p=a+3;p<b-2;p++) if (!mark(p,0,6.14) || !mark(p,0,6.33)) return;
    const end=d+.58*g;
    if (!printedDot(dk,end,s.top+.55*g,g)) return;
    const beat=(p,rest=false,units=2)=>({units,rest,src:{...source.src,x:p},
      notes:rest ? [] : source.notes.map(({string,fret,pitch})=>({string,fret,pitch,...(units===4?{staccato:true}:{})}))});
    return [beat(r1,true),beat(x),beat(a+.58*g),beat(b+.58*g),beat(r2,true),beat(c+.58*g),beat(end,false,4)];
  }
  // 셋째 줄 위의 검은 직사각형과 그 위·아래 빈 공간을 함께 검사한다.
  function printedHalfRest(dk,s,from,to) {
    const g=s.gap,line=s.lines[2].y;
    for(let x=Math.round(from);x<to;x++) {
      const p=(u,v)=>dk(x+u*g,line+v*g);
      if ([-.52,-.26,0,.26,.52].every(u=>p(u,-.22)&&p(u,-.35)&&!p(u,-.66)&&!p(u,.26)) &&
          !p(-.75,-.25)&&!p(.75,-.25)) return x;
    }
  }

  // 점이 없는 2분쉼표 뒤에 두 X와 아래로 나가는 물결선이 있는 경우.
  // X의 양 대각선과 기둥, 첫 기둥의 꼬리, 쉼표 두 개를 직접 대조한다.
  function slideEnding(bar,s,dk,model,notes,tuning) {
    const [left,right]=bar._x, g=s.gap;
    if (notes.length>1 || notes.some(b=>!b.src || b.notes.length>2) ||
        bar.beats.some(b=>b.grace || b.lyric || b.chord)) return;
    const half=model?.rests?.find(r=>r.label==='hrest' && r.box[0]>left && r.box[2]<left+4*g &&
      r.box[1]>s.top && r.box[3]<s.bot);
    let start=half && (half.box[0]+half.box[2])/2;
    if (!half) start=printedHalfRest(dk,s,left+1.1*g,left+3.8*g);
    if (start==null) return;
    const step=(right-start)/8;
    if (step<1.65*g || step>3.2*g || printedDot(dk,start+1.3*g,s.top+1.5*g,g)) return;
    const y=s.lines[4].y, mark=(x,u,v)=>dk(x+u*g,y+v*g);
    const near=(x,u,v)=>[-1,0,1].some(d=>mark(x+d,u,v));
    const findX=center=>{
      let first,last;
      for (let x=Math.round(center-.65*g);x<=center+.65*g;x++) {
        if (![-.44,-.27,.27,.44].every(d=>near(x,d,d) && near(x,-d,d)) ||
            mark(x,0,.33) || mark(x,0,-.33) || mark(x,-.58,.23) || mark(x,.58,-.23)) continue;
        if (![-1,0,1].some(dx=>[-3.28,-2.66,-2.3,-1.7,-1.25].every(h=>mark(x+dx,0,h)))) continue;
        first??=x; last=x;
      }
      if (first!=null && last-first<.36*g) return (first+last)/2;
    };
    const a=findX(start+step*5), b=findX(start+step*6);
    if (a==null || b==null || Math.abs(b-a-step)>.28*g) return;
    // 8분쉼표의 점과 사선, 첫 X의 꼬리, 둘째 X의 독립된 기둥.
    const rest=a-step;
    if (![0,-1,1,-2,2].some(dx=>near(rest+dx,-.17,-2.48) && near(rest+dx,.38,-2.48) &&
        near(rest+dx,.17,-1.63) && !mark(rest+dx,-.35,-1.65))) return;
    if (!near(a,.46,-2.6) || !near(a,.9,-1.5) || mark(b,.46,-2.6) || mark(b,.9,-1.5)) return;
    // X 사이의 물결과 마지막 X 뒤의 하강을 모두 확인한다.
    const wave=(x,u,v)=>[-.09,0,.09].some(d=>near(x,u,v+d));
    if (!wave((a+b)/2,0,-.2) || !wave((a+b)/2,.36,.2) ||
        ![[1.3,.24],[1.8,.45],[2.5,.68],[3.25,.91],[3.8,1.18]].every(([u,v])=>wave(b,u,v))) return;
    const onStem=d=>Math.abs(d.x-a)<.2*g && [2,3].some(j=>Math.abs(d.y-s.lines[j].y)<.2*g) &&
      (d.narrow1 || !d.agree && d.score<.75) &&
      [-.55,-.3,0,.3,.55].every(t=>[-1,0,1].some(dy=>dk(d.x+t*g,d.y+dy)));
    if (model.digits?.some(d=>!d.ignored && !d.reject && d.x>left && d.x<right &&
        d.y>=s.top-.2*g && d.y<=s.bot+.2*g && (d.verified || d.taught || d.learned ||
          d.vec || d.ai || d.voted || (!onStem(d) &&
          (d.agree || d.score>.75 || Math.abs(d.x-a)>.45*g || Math.abs(d.y-s.lines[1].y)>.3*g))))) return;
    const beat=(x,units,note)=>({units,rest:!note,notes:note?[note]:[],src:{mi:bar.at?.page,x,g,low:s.bot}});
    const n={string:1,fret:0,pitch:tuning[1],dead:true,xSlide:true};
    return [beat(start,8),beat(rest,2),beat(a,2,n),beat(b,4,{...n,slide:4})];
  }

  // 4분음표 뒤의 점2분쉼표. 점·직사각형·그 아래의 빈 공간과 실제
  // 기둥을 확인해, 마지막 음을 온음표로 늘리거나 쉼표에서 점을 빼지 않는다.
  function dottedHalfRest(bar,s,dk) {
    const [left,right]=bar._x, g=s.gap, [first,rest]=bar.beats;
    if (bar.beats.length>2 || first?.notes.length!==1 || first._u!==4 || !first.src ||
        first.grace || first.notes[0].dead || first.src.x-left>3.8*g ||
        (rest && (!rest.rest || rest.units!==8 || rest.lyric || rest.chord))) return;
    const x=first.src.x, pos=x+(right-x)/4, y=s.lines[2].y;
    for (let cx=Math.round(pos-.65*g);cx<=pos+.65*g;cx++) {
      const mark=(u,v)=>dk(cx+u*g,y+v*g);
      if (![-.5,-.25,0,.25,.5].every(u=>mark(u,-.2) && mark(u,-.36) &&
            !mark(u,.24) && !mark(u,-.68)) || mark(-.8,-.3) || mark(.8,-.3) ||
          !printedDot(dk,cx+1.29*g,y-.5*g,g)) continue;
      return [{...first,units:4},{rest:true,notes:[],units:12,src:{...first.src,x:cx}}];
    }
  }

  // 아래쪽 8분 꼬리에서 위쪽 빔으로 넘어가는 붙임줄. 꼬리와 기둥이
  // TAB 맨 아랫줄과 만나면 프렛 숫자와 슬라이드로 잘못 묶일 수 있다.
  function tiedEighthRun(bar,s,dk,digits,notes,unit) {
    const g=s.gap, [left,right]=bar._x;
    if (unit!==16 || s.lines.length!==6 || g<12 || notes.length<3 || notes.length!==bar.beats.length ||
        notes.some(b=>!Number.isFinite(b.src?.x) || !b.notes.length || b.notes.length>2 || b.notes.some(n=>
          !Number.isInteger(n.string) || n.string<0 || n.string>5 ||
          n.dead || n.hopoOrigin || n.hopoDest || n.tieOrigin || n.tieDest || n.fromStem)) ||
        digits.some(d=>d.learned || d.taught)) return;
    for (let i=0;i+2<notes.length;i++) {
      const ns=notes[i].notes, to=notes[i+1].notes[0];
      const from=ns.find(n=>n.string===to.string && n.fret===to.fret), extra=ns.find(n=>n!==from);
      if (!from || from.slide || notes.some((b,k)=>k!==i && (b.notes.length!==1 || b.notes[0].slide)) ||
          digits.length!==notes.length+Number(!!extra)) continue;
      const find=(n,x)=>digits.find(d=>d.label===String(n.fret) && Math.abs(x-d.x)<.27*g &&
        Math.abs(d.y-s.lines[5-n.string].y)<.18*g);
      const heads=notes.map((b,k)=>find(k===i ? from : b.notes[0],b.src.x));
      if (!heads.every(d=>d?.agree && d.score>.74)) continue;
      const [a,b,c]=heads.slice(i), span=b.x-a.x, width=c.x-b.x;
      if ([span,width].some(w=>w<1.9*g || w>3.4*g) || Math.abs(c.y-b.y)>1.2*g) continue;
      const ink=(u,v)=>dk(a.x+u*g,a.y+v*g);
      if (extra) {
        const d=find(extra,notes[i].src.x);
        if (extra.string!==0 || extra.slide!==8 || !d || d.verified || d.vec || d.agree || d.score>=.73 ||
            Math.abs((d.y-a.y)/g-3)>.14 ||
            [-.3,-.21].some(u=>[2.72,2.84,3.18,3.3].some(v=>ink(u,v)))) continue;
      }
      // 곡선의 양쪽 어깨와 중앙이 모두 있고 위아래와 양끝이 비어야 한다.
      const arc=(t,h)=>dk(a.x+span*t,a.y-h*g);
      if ([.12,.88].some(t=>arc(t,1.3)) || ![.27,.34,.42,.5,.58,.66,.73].every(t=>{
        const h=1.36-2.7*(t-.5)**2;
        return [0,-.07,.07].some(v=>arc(t,h+v)) && !arc(t,h+.22) && (h<1.3 || !arc(t,h-.19));
      })) continue;
      // 곡선 아래의 독립된 꼬리와 뒤의 두 기둥에 걸린 한 줄짜리 빔을 따로 검사한다.
      if (![[1.03,1.28],[.96,1.72],[.73,2.22],[.5,2.5],[.27,2.79]].every(([u,v])=>
          [-.12,-.06,0,.06,.12].some(dx=>ink(u+dx,v))) || ink(.48,1.5) || ink(1,2.65)) continue;
      const stem=(d,dir)=>[-2,-1,0,1,2].some(dx=>
        [1.22,1.62,2.32,2.68,3.19].every(h=>dk(d.x+dx,d.y+dir*h*g)));
      if (!stem(a,1) || !stem(b,-1) || !stem(c,-1)) continue;
      const beam=s.rhythm?.stems?.filter(t=>t.dir===-1 && t.beam && t.x>b.x-.25*g && t.x<c.x+.25*g);
      if (beam?.length!==2 || ![b,c].every((d,k)=>Math.abs(beam[k].x-d.x)<.2*g)) continue;
      const linked=t=>{
        const x=b.x+t*width, y=beam[0].far+(beam[1].far-beam[0].far)*t;
        return [.12,.32].every(v=>dk(x,y+g*v)) && !dk(x,y-.22*g) && !dk(x,y+.74*g);
      };
      if (![.12,.25,.4,.55,.7,.85].every(linked)) continue;
      // 나머지 음은 판독한 길이를 보존한다. 기둥만 남은 4분은 간격과 꼬리 여백까지 대조한다.
      const step=(right-heads[0].x)/16;
      if (step<.7*g || heads[0].x-left>3.5*g) continue;
      const beats=notes.map((bt,k)=>{
        const d=heads[k], n={...(k===i ? from : bt.notes[0])};
        let units=k>=i && k<=i+2 ? 2 : bt._u;
        if (!units && stem(d,1) && [.3,.6,.9].every(u=>[1.5,2.4,2.75].every(v=>!dk(d.x+u*g,d.y+v*g)))) units=4;
        if (![2,4].includes(units) || Math.abs(((heads[k+1]?.x ?? right)-d.x)/step-units)>.35) return;
        if (k===i) n._start=true;
        if (k===i+1) n._stop=true;
        return {...bt,src:{...bt.src,x:d.x},notes:[n],units,_u:units};
      });
      if (beats.every(Boolean) && beats.reduce((u,t)=>u+t.units,0)===16) return beats;
    }
  }

  function repeatChord(bar,s,dk,canvas,tuning,previous,model,unit) {
    const g=s.gap, left=bar._x[0], right=bar._x[1];
    if (s.lines.length!==6 || g<12 || !tuning || tuning.length!==6 || right-left<10*g) return;
    const notes=bar.beats.filter(b=>b.notes.length);
    if (unit===16 && photos.has(canvas) && notes.length<=1) {
      const ending=slideEnding(bar,s,dk,model,notes,tuning);
      if (ending) return ending;
      const dotted=dottedHalfRest(bar,s,dk);
      if (dotted) return dotted;
    }
    if ((!notes.length && !previous) || bar.beats.some(b=>b.lyric || b.chord || b.grace)) return;
    if (model?.digits && notes.length) {
      // 마디 안의 후보만 한 번 추려서 여러 검사에서 공유한다.
      const digits=model.digits.filter(d=>!d.ignored && !d.reject && d.x>left && d.x<right &&
        d.y>=s.top-.2*g && d.y<=s.bot+.2*g);
      if (digits.length && !digits.some(d=>d.verified || d.vec)) {
        const local={digits};
        const result=tiedEighthRun(bar,s,dk,digits,notes,unit) ||
          (unit===16 && photos.has(canvas) && (beamedSlashes(bar,s,dk,local,notes) ||
          slideRun(bar,s,dk,local,notes))) ||
          endingRun(bar,s,dk,local,tuning,notes) ||
          beamedEnding(bar,s,dk,local,tuning,notes) ||
          detachedPairs(bar,s,dk,local,tuning,notes,previous);
        if (result) return result;
      }
    }
    const dotted=dottedRepeats(bar,s,dk,previous,notes,tuning,model);
    if (dotted) return dotted;
    if (notes.length>4) return;
    // 낮은 두 줄의 화음 한 번, 반복 한 번 뒤에 2분쉼표가 인쇄된 경우.
    const first=notes[0];
    if (notes.length===1 && first.src && first._u===4 && first.notes.length===2 &&
        first.notes.every(n=>n.string<2 && !n.dead && !n.tieOrigin && !n.tieDest) &&
        bar.beats.length===2 && bar.beats[1].rest && bar.beats[1].units===8) {
      const x=first.src.x;
      const rests=(model?.rests || []).filter(r=>r.box[0]>left && r.box[2]<right &&
        r.box[1]>=s.top && r.box[3]<=s.bot);
      if (rests.length!==1 || rests[0].label!=='hrest') return;
      const box=rests[0].box, end=(box[0]+box[2])/2, middle=(x+end)/2;
      if (x-left>3.5*g || Math.abs((right-end)-(end-x))>.8*g) return;
      for (let stem=Math.round(middle-.8*g);stem<middle-.38*g;stem++) {
        if (!tabSlash(dk,s,stem,0)) continue;
        return [first,{...first,src:{...first.src,x:stem+.59*g},notes:first.notes.map(n=>({...n}))},bar.beats[1]];
      }
      return;
    }
    // 쉼표 사이에 음 하나만 남았다면 아래줄 글자를 다른 위치에서 세 번 읽는다.
    // 실제 세로 기둥과 두 쉼표, 반복 빗금까지 맞아야 이 임시 후보가 최종 결과로 간다.
    if (unit===16 && photos.has(canvas) && notes.length===1 && first.src && first.notes.length===1 &&
        first.notes[0].string===4 && !first.notes[0].dead && !first._u && model?.digits?.some(d=>d.agree &&
          d.photoMatch && !d.verified && !d.vec && !d.taught && !d.learned && Math.abs(d.x-first.src.x)<.2*g && Math.abs(d.y-s.lines[1].y)<.2*g)) {
      const x=first.src.x, hit=tabDigit(dk,s,x,3);
      if (hit?.score>.79 && hit.margin>.05 && [-1,1].every(dx=>{
        const n=tabDigit(dk,s,x+dx,3);
        return n?.label===hit.label && n.score>.76 && n.margin>.04;
      }) && [-1,0,1].some(dx=>{
        for(let y=Math.ceil(s.top+3.1*g);y<s.top+5.38*g;y++) if(!dk(x+dx,y)) return false;
        return true;
      })) notes[0]={...first,_u:4,notes:[...first.notes,{string:3,fret:+hit.label,pitch:tuning[3]+(+hit.label)}]};
    }
    const chord=notes.find(b=>b.src && b.notes.some(n=>n.string===5) &&
      b.notes.every(n=>n.string>=4 && !n.dead && !n.tieDest && !n.tieOrigin)) ||
      // 사진에서 한 줄 아래의 두 음도 양쪽 4분쉼표와 반복 빗금까지 확인한다.
      (unit===16 && photos.has(canvas) && notes.find(b=>b.src && b._u===4 && b.notes.length===2 &&
        b.notes.every(n=>[3,4].includes(n.string) && !n.dead && !n.tieDest && !n.tieOrigin &&
          !n.hopoOrigin && !n.hopoDest && !n.slide)));
    if (chord && chord.notes.length>2) return;
    const ink=(cx,u,v)=>dk(cx+u*g,s.top+v*g);
    const near=(cx,u,v)=>[-.09,0,.09].some(d=>ink(cx,u+d,v));
    const rest=cx=>near(cx,.16,1.36) && near(cx,-.16,1.78) && near(cx,.1,2.27) &&
      near(cx,-.24,2.7) && near(cx,.29,2.7) && !ink(cx,-.43,1.38) && !ink(cx,.4,1.75) && !ink(cx,0,3.65);
    const slashAt=stem=>tabSlash(dk,s,stem,0);
    const findRest=c=>[0,-.1,.1,-.2,.2].map(d=>c+d*g).find(rest);
    const makeBeats=(chord,ns,a,x,b,slash,repeat,extra)=>{
      // 기둥 위의 독립된 점은 음을 짧게 친다는 표시다. 두 박을 각각 확인한다.
      const dot=(cx,level)=>{
        for (let dx=-.16;dx<=.17;dx+=.08) for (let dy=-.16;dy<=.17;dy+=.08) {
          const u=cx+dx*g, v=level+dy;
          if ([0,.07,-.07].every(d=>ink(u,d,v) && ink(u,0,v+d)) &&
              [.36,-.36].every(d=>!ink(u,d,v) && !ink(u,0,v+d))) return true;
        }
        // 줄이 바로 아래에 있는 빗금은 점 둘레의 흰 부분을 한 칸 안에서 검사한다.
        return level>0 && [.55,.62,.68].some(h=>[-.08,0,.08].some(dx=>
          [0,.075,-.075].every(t=>ink(cx,dx+t,h) && ink(cx,dx,h+t)) &&
          [-.28,.28].every(t=>!ink(cx,dx+t,h)&&!ink(cx,dx,h+t))));
      };
      const beat=(x,play,short,units=4)=>({units,rest:!play,
        notes:play?ns.map(n=>({string:n.string,fret:n.fret,pitch:n.pitch,...(short?{staccato:true}:{})})):[],
        src:{...chord.src,x}});
      const out=[beat(a,false),beat(x,true,dot(x,repeat ? .5 : ns.some(n=>n.string===3) ? -.5 : -1.3))];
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
      // 같은 숫자로 읽은 두 줄을 따로 자른다. 3은 가운데 왼쪽과
      // 아랫부분이 열려 있고 2와 달리 오른쪽 아래까지 획이 이어진다.
      const lower=ns.find(n=>n.string===4 && n.fret===2);
      if (lower && ns.some(n=>n.string===5 && n.fret===2) &&
          model?.digits?.some(d=>d.label==='2' && !d.verified && !d.agree && !d.vec && !d.photoMatch &&
            d.margin<.03 && Math.abs(d.x-x)<.2*g && Math.abs(d.y-s.lines[1].y)<.2*g)) {
        const hit=tabDigit(dk,s,x,4);
        if (hit?.label==='3' && hit.score>.76 && hit.margin>.03 &&
            [.18,.24].every(v=>!ink(x,-.12,1+v) && ink(x,.19,1+v)) &&
            [-.21,-.25].some(u=>!ink(x,u,1)) && ink(x,.08,1)) {
          lower.fret=3; lower.pitch=tuning[4]+3;
        }
      }
      // 두 줄에 붙어 7로 오인한 2는 분리한 숫자와 아래 가로획을 함께 확인한다.
      const topNote=ns.find(n=>n.string===5 && n.fret===7);
      if (topNote && model?.digits?.some(d=>d.label==='7' && !d.verified && !d.agree && d.score<.79 &&
          Math.abs(d.y-s.top)<.2*g && Math.abs(d.x-x)<.2*g)) {
        const hit=tabDigit(dk,s,x,5);
        if (hit?.label==='2' && hit.score>.73 && hit.margin>.02 &&
            [.33,.38,.43].some(v=>[-.24,-.12,0,.12,.24].every(u=>ink(x,u,v)))) {
          topNote.fret=2; topNote.pitch=tuning[5]+2;
        }
      }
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

  // 두 줄 화음에 찍힌 점 두 개와 반복 빗금 사이의 짧은 붙임줄을 함께 읽는다.
  // 줄을 넘겨 화음을 추정하지 않고, 이어지는 마디는 직전의 확정된 화음만 참조한다.
  function dottedRepeats(bar,s,dk,previous,notes,tuning,model) {
    const [left,right]=bar._x, g=s.gap;
    let first=notes[0];
    let inferred=notes[1]?.notes.length===2 && notes[1].notes.every(n=>n.fromStem);
    // 화음의 아래 숫자가 누락됐어도 두 줄 모두 점이 있고 빗금과 붙임줄을 확인해야 적용한다.
    if (first?.notes.length===1 && first.src && first.notes[0].string===1 &&
        first.src.x-left<3.6*g && [3.5,4.5].every(h=>printedDot(dk,first.src.x+.81*g,s.top+h*g,g))) {
      const hit=tabDigit(dk,s,first.src.x,0);
      // 여백 한 픽셀에 따라 약하게 읽힌 숫자는 양쪽으로 옮긴 네 판독까지 모두 같아야 한다.
      const stable=hit?.score>.78 && hit.margin>.015 && hit.margin<=.025 &&
        [-2,-1,1,2].every(dx=>{
          const v=tabDigit(dk,s,first.src.x+dx,0);
          return v?.label===hit.label && v.score>.72;
        });
      if ((hit?.score>.76 && hit.margin>.025) || stable) {
        // 아래 음이 빠진 채 기둥만 보고 이어 붙인 단음도 같은 프렛일 때만 다시 대조한다.
        const dest=notes[1]?.notes;
        if (dest?.length===1 && dest[0].fromStem && dest[0].tieDest &&
            dest[0].string===1 && dest[0].fret===first.notes[0].fret) inferred=true;
        first={...first,notes:[first.notes[0],{string:0,fret:+hit.label,pitch:tuning[0]+(+hit.label)}]};
      }
    }
    const explicit=first?.notes.length===2 && first.src && first.notes.every(n=>
      n.string<=2 && !n.dead && (!n.tieOrigin || inferred) && !n.tieDest && !n.slide && !n.fromStem);
    const carry=!explicit && previous?.[0]?.units===6 && previous[0].notes.length===2 &&
      previous[1]?.notes.every(n=>n.tieOrigin) && previous[2]?.notes.every(n=>n.tieDest);
    if (!explicit && !carry) return;
    const source=explicit ? first : previous[0];
    const ink=(x,v)=>dk(x,s.top+g*v);
    const near=(x,v)=>[-1,0,1].some(dx=>ink(x+dx,v));
    const dot=(x,v)=>[-.08,0,.08].some(offset=>{
      const h=v+offset;
      return [0,-.07,.07].every(d=>near(x,h+d) && ink(x+d*g,h)) &&
        [-.32,.32].every(d=>!ink(x+d*g,h) && !ink(x,h+d));
    });
    const slash=(where,radius)=>{
      for(let x=Math.round(where-radius*g);x<=where+radius*g;x++)
        if (tabSlash(dk,s,x,0) || tabSlash(dk,s,x,.12)) return x;
    };
    let origin, start;
    if (explicit) {
      origin=first.src.x;
      if (origin-left<g || origin-left>5.5*g ||
          !first.notes.every(n=>[.76,.84,.92].some(d=>dot(origin+g*d,4.5-n.string)))) return;
    } else {
      start=slash(left+2*g,1.1);
      if (start==null || ![1.8,1.9,2].some(d=>dot(start+g*d,1.5))) return;
      origin=start+.58*g;
    }
    const step=(right-origin)/16;
    if (step<.8*g || step>2.7*g) return;
    const at=u=>slash(origin+step*u-.58*g,.5);
    const a=at(6), b=at(8), extra=at(10), last=at(12);
    if (a==null || b==null || Math.abs(b-a-2*step)>.28*g) return;
    // 짧은 곡선의 안쪽이 비고 윗부분만 볼록해야 한다.
    const curve=mid=>!ink(mid,.8) && !ink(mid,.18) && [0,-.08,.08].some(shift=>
      [0,-.18,.18,-.3,.3].every(t=>[-1,0,1].some(d=>ink(mid+(b-a)*t,.46+shift+1.9*t*t+d/g))));
    const tiedCurve=()=>[.61,.63,.65,.68,.70,.72,.75].some(dx=>curve((a+b)/2+dx*g));
    const beat=(units,x,tie)=>({units,rest:false,src:{...source.src,x},notes:source.notes.map(n=>({
      string:n.string,fret:n.fret,pitch:n.pitch,...(tie===1 ? {tieOrigin:true} : tie===2 ? {tieDest:true,tied:true} : {})
    }))});
    // 사진의 좁은 곡선 끝이 흐릴 때도 가운데와 양 어깨의 높이 차가 함께 남는다.
    const arch=()=>[.6,.65,.7].some(dx=>{
      const mid=(a+b)/2+dx*g;
      if (ink(mid,.18) || ink(mid,.8)) return false;
      const roof=t=>{
        for (let j=Math.ceil(.23*g);j<=.79*g;j++) if (dk(mid+(b-a)*t,s.top+j)) return j/g;
        return NaN;
      };
      const m=roof(0);
      return m<=.55 && [-1,1].every(d=>{
        const i=roof(d*.12),o=roof(d*.24);
        return i>=m-.08 && o>=m+.11 && o>=i+.04;
      });
    });
    // 반복 빗금 세 개 뒤에 실제 프렛 두 개가 이어지는 경우. 빗금의 기둥이나
    // 꼬리를 프렛으로 읽어도 숫자 자리의 줄이 끊기지 않으면 그 후보를 제외한다.
    // 직전의 확인된 화음, 점·붙임줄·꼬리, 뒤의 두 실제 숫자까지 독립적으로 확인한다.
    if (!explicit && last==null && extra==null && model?.digits) {
      if (!tiedCurve() && !arch()) return;
      const sameChord=bt=>bt?.notes.length===source.notes.length && source.notes.every(n=>
        bt.notes.some(v=>v.string===n.string && v.fret===n.fret));
      if (![previous[1],previous[2],previous.at(-1)].every(sameChord)) return;
      const digits=model.digits.filter(d=>!d.ignored && !d.reject && !d.merged &&
        d.x>left && d.x<right && d.y>=s.top-.22*g && d.y<=s.bot+.22*g);
      if (digits.some(d=>d.verified || d.vec || d.taught || d.learned || d.ai || d.voted || d.paren)) return;
      const density=(x,y,u0,u1,v0,v1,skipLines=false)=>{
        let n=0,total=0;
        for (let u=u0;u<=u1;u+=.08) for (let v=v0;v<=v1;v+=.08) {
          const yy=y+v*g;
          if (skipLines && s.lines.some(l=>Math.abs(l.y-yy)<.16*g)) continue;
          total++; if (dk(x+u*g,yy)) n++;
        }
        return total ? n/total : 0;
      };
      const downFlag=x=>density(x,s.top,.25,.85,5.55,6.33);
      if (downFlag(start)>.06 || downFlag(a)<.12 || downFlag(b)<.12) return;
      const actual=[];
      for (const pos of [10,12]) {
        const expected=origin+step*pos;
        const candidates=digits.filter(d=>Math.abs(d.x-expected)<.33*g);
        if (candidates.length!==1) return;
        const d=candidates[0];
        if (!/^\d$/.test(d.label) || d.narrow1 || d.twoDigit || d.score<.74) return;
        const row=s.lines.reduce((best,l,i)=>Math.abs(l.y-d.y)<Math.abs(s.lines[best].y-d.y)?i:best,0);
        const y=s.lines[row].y,string=5-row,hit=tabDigit(dk,s,d.x,string);
        if (!hit || hit.label!==d.label || hit.score<.74 || hit.margin<.025) return;
        const prior=notes.filter(bt=>bt.src && Math.abs(bt.src.x-d.x)<.32*g);
        const n=prior[0]?.notes[0];
        // 실제 숫자에 이미 연결된 연주 기호는 덮어쓰지 않는다.
        if (prior.length!==1 || prior[0].notes.length!==1 || n.string!==string || n.fret!==+d.label ||
            n.dead || n.slide || n.hopoOrigin || n.hopoDest || n.tieOrigin || n.tieDest || n.tied) return;
        // 음표 기둥은 끝까지 이어져야 하며 8분음의 독립된 꼬리와 4분음의 빈 오른쪽을 구별한다.
        const stem=[-2,-1,0,1,2].some(dx=>{
          let n=0,total=0;
          for (let v=-2.8;v<=-.7;v+=.1) { total++; if (dk(d.x+dx,y+v*g)) n++; }
          return n>=total*.88;
        });
        const flag=density(d.x,y,.22,.95,-2.9,-1.25,true);
        if (!stem || (pos===10 ? flag<.12 : flag>.06)) return;
        const short=printedDot(dk,d.x,y+1.5*g,g);
        if (pos===10 ? short : !short) return;
        actual.push({d,beat:{units:pos===10?2:4,rest:false,src:{...source.src,x:d.x},
          notes:[{string,fret:+d.label,pitch:tuning[string]+(+d.label),...(short?{staccato:true}:{})}]}});
      }
      for (const d of digits) {
        if (actual.some(v=>v.d===d)) continue;
        if (![start,a,b].some(x=>d.x>=x-.35*g && d.x<=x+2.1*g)) return;
        const y=s.lines.reduce((best,l)=>Math.abs(l.y-d.y)<Math.abs(best-d.y)?l.y:best,s.top);
        for (let x=d.x-.65*g;x<=d.x+.65*g;x++)
          if (![0,-1,1].some(dy=>dk(x,y+dy))) return;
      }
      return [beat(6,origin),beat(2,a+.58*g,1),beat(2,b+.58*g,2),...actual.map(v=>v.beat)];
    }
    if (last==null) return;
    const hits=[start,a,b,extra,last].filter(x=>x!=null);
    const extras=explicit ? notes.slice(1) : notes;
    if (extras.some(bt=>!bt.src || !hits.some(x=>{
        if (bt.notes.length===2) return Math.abs(bt.src.x-x)<.32*g && (bt.notes.every(n=>
          n.fromStem && source.notes.some(o=>o.string===n.string && o.fret===n.fret)) ||
          (bt.notes.every(n=>!n.fromStem && n.string>=1 && n.string<=3) &&
            [2.88,3.36,3.6,4.31,4.6,5.33].every(h=>near(x,h))));
        return bt.notes.length===1 && (Math.abs(bt.src.x-x)<.32*g ||
          (bt.notes[0].string===4 && bt.notes[0].fret===1 && bt.notes[0].slide===4 &&
           Math.abs(bt.src.x-x-1.24*g)<.19*g));
    }))) return;
    if (!tiedCurve() && !arch()) return;
    if (extra!=null) {
      // 8분 빔이 실제로 두 기둥을 연결할 때만 중간 빗금을 인정한다.
      for (let x=b+3;x<extra-2;x++) if (![6.14,6.28,6.42].some(h=>ink(x,h)&&ink(x,h+.14))) return;
    }
    const beats=[beat(6,origin),beat(2,a+.58*g,1),beat(extra==null?4:2,b+.58*g,2)];
    if (extra!=null) beats.push(beat(2,extra+.58*g));
    beats.push(beat(4,last+.58*g));
    return beats;
  }

  // 마지막 박에서 4분쉼표의 꺾임·갈고리와 바로 앞 스타카토 점을 확인한다.
  function shortBeforeRest(bar,s,dk,notes) {
    const [left,right]=bar._x, g=s.gap, tail=notes.at(-1);
    if (notes.length<4 || tail._u!==4 || tail.notes[0].string!==1 ||
        notes.reduce((n,b)=>n+b._u,0)!==12) return;
    const start=notes[0].src.x, step=(tail.src.x-start)/8;
    if (step<.8*g || start-left>3.5*g || Math.abs((right-tail.src.x)/step-8)>.45) return;
    let pos=0;
    for (const b of notes) {
      if (Math.abs((b.src.x-start)/step-pos)>.3) return;
      pos+=b._u;
    }
    const x=tail.src.x, y=s.bot+.6*g;
    if (![0,.09,-.09].every(d=>dk(x+d*g,y) && dk(x,y+d*g)) ||
        ![-.36,.36].every(d=>!dk(x+d*g,y) && !dk(x,y+d*g))) return;
    const cx=tabQuarterRest(dk,s,x+step*4);
    if (cx!=null) return [...notes.map(b=>({...b,units:b._u,notes:b===tail ? [{...b.notes[0],staccato:true}] : b.notes})),
      {units:4,notes:[],rest:true,src:{mi:tail.src.mi,x:cx,g}}];
  }

  function tabSlash(dk,s,stem,shift,short=false) {
    const ink=(u,v)=>dk(stem+u*s.gap,s.top+v*s.gap);
    const end=short ? dk(stem,s.bot+.3*s.gap) : ink(0,5.7) && ink(0,6.15);
    if (!end || !ink(0,4.5) || !ink(0,3.5) || ink(0,1.6)) return false;
    return [.04,.22,.42,.62,.8,1].every(u=>[-.09,0,.09].some(d=>ink(u+d,2.58+shift-u))) &&
      !ink(.78,2.54) && !ink(.07,1.63) && !ink(-.4,2.44);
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
      const px=ctx.getImageData(0,y0,w,Math.ceil(s.bot+1.5*g-y0)).data;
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
      // 사진의 세로획은 같은 가로 위치에서 이어지는지 확인한다. 줄이 숫자 뒤에서
      // 끊기지 않으면 기둥이나 꼬리일 수 있으므로 실제 프렛과 연결된 경우만 제외한다.
      const stem=(x,y,lo,hi)=>{
        for (let dx=-2;dx<=2;dx++) {
          let count=0, total=0;
          for (let i=Math.ceil(lo*g);i<=hi*g;i++) { total++; if (ink(x+dx,y+i)) count++; }
          if (count>=total*.95) return true;
        }
        return false;
      };
      const usable=d=>!d.ignored && !d.verified && !d.vec && !d.paren && !d.twoDigit && !d.pairLead;
      // 맨 아래 줄을 관통하는 짧은 기둥. 바로 위에 세 숫자가 같은 위치에
      // 따로 인쇄되고 숫자 1 자리의 가로줄도 끊기지 않을 때만 지운다.
      for (const d of ones) {
        if (!usable(d) || d.taught || d.learned || d.ai || d.voted || !line(d) ||
            Math.abs(d.y-s.bot)>.2*g || d.box[2]-d.box[0]>.3*g || !stem(d.x,d.y,-1.04,.35)) continue;
        if ([1,2,3].every(i=>ds.some(a=>!a.ignored && !a.narrow1 && a.agree &&
            a.score>.75 && Math.abs(a.x-d.x)<.14*g && Math.abs(a.y-s.lines[i].y)<.14*g &&
            !line(a)))) d.ignored=true;
      }
      // 반복 빗금의 세로획이 1처럼 보이는 경우. 대각선과 긴 기둥,
      // 끊기지 않은 가로줄을 모두 확인하고 사용자가 확정한 음은 남긴다.
      for (const d of ones) {
        if (!usable(d) || d.taught || d.learned || d.ai || d.voted || !line(d) ||
            d.y<s.top+2.8*g || d.y>s.bot+.2*g || d.box[2]-d.box[0]>.44*g) continue;
        if ([-1,0,1].some(dx=>tabSlash(ink,s,d.x+dx,0) || tabSlash(ink,s,d.x+dx,.12))) d.ignored=true;
      }
      // 겹음 옆 부점이 작은 숫자로 보인 경우 같은 줄 위의 점 둘을 확인한다.
      for (const d of ds) {
        if (!usable(d) || d.taught || d.learned || d.ai || d.voted || d.score>.79 ||
            d.box[2]-d.box[0]>.58*g || d.box[3]-d.box[1]>.64*g || d.box[3]>d.y+.22*g) continue;
        const base=ds.find(a=>!a.ignored && a.agree && a.score>.8 &&
          Math.abs(a.y-d.y)<.16*g && Math.abs(d.x-a.x-.8*g)<.14*g);
        if (!base || !ds.some(a=>!a.ignored && a.agree && a.score>.8 &&
            Math.abs(a.y-d.y+g)<.16*g && Math.abs(a.x-base.x)<.16*g)) continue;
        if ([.5,1.5].every(v=>printedDot(ink,base.x+.81*g,d.y-v*g,g))) d.ignored=true;
      }
      // 점화음의 왼쪽이 잘려 연속한 세 줄 모두 약한 1로 읽힌 경우.
      // 네 점과 아래 기둥을 확인하고, 세 위치에서 네 글자가 모두 일치해야 복구한다.
      for (const d of ds) {
        if (!usable(d) || d.label!=='1' || d.agree || d.score>.75 || Math.abs(d.y-s.lines[1].y)>.16*g) continue;
        const group=ds.filter(v=>!v.ignored && Math.abs(v.x-d.x)<.48*g);
        if (group.length!==3 || ![1,2,3].every(i=>group.some(v=>usable(v) &&
            !v.taught && !v.learned && !v.ai && !v.voted && !v.agree && v.score<.75 &&
            v.label==='1' && Math.abs(v.y-s.lines[i].y)<.16*g && Math.abs(v.x-d.x)<.14*g))) continue;
        const x=d.x-.17*g, rows=[0,1,2,3];
        if (!stem(x,s.top,4.1,5.36) ||
            !rows.every(i=>printedDot(ink,x+.81*g,s.top+(i-.5)*g,g))) continue;
        const hits=rows.map(i=>tabDigit(ink,s,x,5-i));
        if (!hits.every((hit,i)=>hit?.score>.72 && hit.label!=='1' &&
            [-1,1].every(dx=>{
              const other=tabDigit(ink,s,x+dx,5-i);
              return other?.label===hit.label && other.score>.72;
            }))) continue;
        group.forEach(v=>{v.ignored=true;});
        hits.forEach((hit,i)=>{
          const y=s.lines[i].y;
          model.digits.push({kind:'digit',label:hit.label,x,y,score:hit.score,margin:hit.margin,
            box:[x-.32*g,y-.4*g,x+.32*g,y+.4*g].map(Math.round),photoMatch:true});
        });
      }
      // 한 단의 두 자리 프렛은 합친 뒤의 중심을 쓴다.
      for (const d of ds) {
        if (!usable(d)) continue;
        // 기둥 위의 작은 조각은 가로줄이 통과하고, 위 프렛부터 조각 너머까지
        // 세로획이 이어져야 한다. 실제 프렛은 그대로 둔다.
        const width=(d.box[2]-d.box[0]+1)/g;
        const faintFive=d.label==='5' && d.score<.74;
        const narrowFour=d.label==='4' && !d.agree && d.score<.75 && width<.48;
        const weakStroke=!d.agree && (faintFive || (d.label==='7' && width<.42 && d.score<.8) ||
          (d.label==='4' && width<.65 && d.score<.72));
        if (!(weakStroke || d.narrow1 || faintFive || narrowFour) || !line(d)) continue;
        if (weakStroke) {
          const anchor=ds.find(a=>!a.ignored && !a.narrow1 && a.score>.78 &&
            Math.abs(a.x-d.x)<.24*g && d.y-a.y>.78*g && d.y-a.y<3.2*g &&
            (!line(a) || (a.agree && a.score>.8)) && stem(a.x,a.y,.9,3.18));
          if (anchor) { d.ignored=true; continue; }
        }
        if (!(d.narrow1 || faintFive || narrowFour)) continue;
        const upper=ds.find(a=>!a.ignored && !a.narrow1 && a.score>.73 &&
          Math.abs(a.x-d.x)<(d.narrow1 ? .24 : .4)*g && Math.abs(d.y-a.y-3*g)<.22*g && (!line(a) || a.pixelStem || a.twoDigit));
        if (upper && (!narrowFour || upper.twoDigit) && stem(upper.x,upper.y,1,3.18)) d.ignored=true;
      }
      // 숫자를 관통하는 선과 다른 줄 프렛에서 내려온 기둥이 함께 남은 작은 조각을 제외한다.
      for (const d of ds) {
        if(!usable(d) || !line(d) || !/^[1457]$/.test(d.label) ||
           (!d.narrow1 && (d.score>.8 || d.box[2]-d.box[0]>.72*g))) continue;
        const anchor=ds.find(a=>!a.ignored && !a.narrow1 && a.score>.74 &&
          Math.abs(a.x-d.x)<.24*g && Math.abs(d.y-a.y)>=.8*g && Math.abs(d.y-a.y)<3.4*g &&
          (!line(a) || a.pixelStem || a.twoDigit));
        if(!anchor) continue;
        const above=anchor.y<d.y;
        if (stem(anchor.x,anchor.y,above ? .88 : -3.12,above ? 3.12 : -.88)) d.ignored=true;
      }
      // 두 자리 숫자의 공통 기둥 중간에 가는 픽셀 조각만 남은 경우.
      for (const d of ds) {
        if (!usable(d) || d.agree || d.label!=='2' || d.score>.76 || d.box[2]-d.box[0]>.36*g ||
            d.box[3]-d.box[1]>.72*g || !line(d)) continue;
        if(ds.some(a=>a.twoDigit && !a.ignored && Math.abs(a.x-d.x)<.2*g &&
            d.y-a.y>1.6*g && d.y-a.y<3.3*g && stem(a.x,a.y,1,3.12)))d.ignored=true;
      }
      for (const d of ds) if (d.photoMatch && (stem(d.x,d.y,1,3) || stem(d.x,d.y,-3,-1))) {
        d.pixelStem=true;
      }
      // 줄과 숫자가 겹치면 같은 프렛을 두 번 놓칠 수 있다. 독립된 두
      // 기둥과 실제 곡선이 확인된 두 숫자만 보존한다. 부호를 추측하지 않는다.
      let arc;
      // 맨 윗줄에 걸친 숫자는 가로선이 끊기지 않아도 글꼴 대조와 아래 기둥이 일치하면 검사한다.
      const upper=d=>(d.photoMatch || d.agree) && Math.abs(d.y-s.top)<.15*g && stem(d.x,d.y,1,3.18);
      const candidates=ds.filter(d=>usable(d) && !d.taught && !d.learned && !d.ai && !d.voted &&
        d.score>.75 && /^\d$/.test(d.label) && !d.narrow1 &&
        (upper(d) || (!d.agree && !d.photoMatch && !line(d) && (stem(d.x,d.y,-3,-1) || stem(d.x,d.y,1,3))))).sort((a,b)=>a.x-b.x);
      for (let i=1;i<candidates.length;i++) {
        const a=candidates[i-1], b=candidates[i];
        if (a.label!==b.label || Math.abs(a.y-b.y)>.15*g || b.x-a.x<1.8*g || b.x-a.x>3.6*g ||
            ds.some(d=>!d.ignored && d.x>a.x+.4*g && d.x<b.x-.4*g)) continue;
        if ((arc || (arc=arcReader(ctx.canvas,s,g)))(a.x+.35*g,b.x-.35*g,(a.y+b.y)/2,true)) {
          a.pixelStem=b.pixelStem=true;
          a.pairedArc ||='start'; b.pairedArc='end';
          // 붙임줄이 확인된 프렛 세 줄 아래에서 가로선을 관통하는 가는 기둥만 제외한다.
          for (const d of ones) if (usable(d) && !d.taught && !d.learned && !d.ai && !d.voted &&
              [a,b].some(f=>upper(f) && Math.abs(d.x-f.x)<.15*g && Math.abs(d.y-f.y-3*g)<.16*g) &&
              line(d)) d.ignored=true;
        }
      }
      // 타브 숫자의 두 줄 위에 '1'이 하나 더 잡히는 경우. 숫자 자리 뒤의
      // 가로선이 온전하고 실제 프렛까지 세로획이 이어져야 기둥으로 본다.
      for (const d of ds) if (usable(d) && !d.agree && !d.taught && !d.learned && !d.ai && !d.voted && d.label==='1' && d.score<.75 && line(d) &&
          ds.some(f=>!f.ignored && f.agree && f.score>.8 && !line(f) && Math.abs(f.x-d.x)<.16*g &&
            Math.abs(f.y-d.y-2*g)<.18*g && stem(f.x,f.y,-3,-1))) d.ignored=true;
      const flags=s.rhythm?.flags || [];
      // 작은 숫자와 교차 꼬리가 있으면 그 아래 빔에 붙은 폭이 좁은 1은 보류한다.
      for (const f of flags) {
        if(f.n!==1 || f.dir!==-1)continue;
        const grace=ds.find(d=>usable(d) && !d.narrow1 && d.score>.76 &&
          Math.abs(d.x-f.x)<.2*g && d.box[3]-d.box[1]<.72*g);
        if (!grace || !ds.some(d=>d!==grace && !d.ignored && Math.abs(grace.y-d.y)<.2*g &&
            Math.abs(d.x-grace.x-1.28*g)<.18*g && stem(d.x,d.y,1,2.5))) continue;
        for (const d of ones) if (!d.ignored && d.thin && line(d) && Math.abs(d.x-grace.x)<.2*g &&
            d.y-grace.y>1.4*g && d.y-grace.y<2.7*g) d.ignored=true;
      }
      // 꾸밈음 옆에서 기둥만 남았거나 다른 숫자로 읽힌 자리를 같은 줄의 확실한 표본과 대조한다.
      const samples=ds.filter(d=>!d.ignored && !d.narrow1 && !d.twoDigit && d.score>.78 &&
        /^\d$/.test(d.label) && (!line(d) || (d.agree && d.pixelStem)) && stem(d.x,d.y,1,2.5));
      const match=(x,y,ref,tolerance=.085)=>{
        const w=Math.floor(.34*g), h=Math.floor(.4*g);
        for (const dy of [0,-1,1]) for (const dx of [0,-1,1]) {
          let bad=0;
          for (let j=-h;j<=h;j++) for (let i=-w;i<=w;i++)
            if (ink(x+i+dx,y+j+dy)!==ink(ref.x+i,ref.y+j)) bad++;
          if (bad<=(2*w+1)*(2*h+1)*tolerance) return true;
        }
        return false;
      };
      for (const d of ds) {
        if (!usable(d) || d.narrow1 || d.agree || d.photoMatch || d.margin>.025 || !/^[02]$/.test(d.label) ||
            !stem(d.x,d.y,1,2.5)) continue;
        const row=samples.filter(r=>r!==d && Math.abs(r.y-d.y)<.2*g);
        const refs=row.filter(r=>r.label==='9');
        if (refs.some(r=>match(d.x,d.y,r)) ||
            (d.margin<.01 && refs.filter(r=>r.agree && match(d.x,d.y,r,.13)).length>=2 &&
             !row.some(r=>r.label!=='9' && match(d.x,d.y,r,.13)))) {
          d.was=d.label; d.label='9'; d.pixelStem=true;
        }
      }
      for (const f of flags) {
        if (f.n!==1 || f.dir!==-1) continue;
        const small=ds.find(d=>usable(d) && !d.narrow1 && Math.abs(d.x-f.x)<.2*g &&
          d.box[3]-d.box[1]<.71*g && d.score>.74);
        if (!small) continue;
        const center=small.x+1.28*g;
        const one=ones.find(o=>!o.ignored && line(o) && Math.abs(o.x-center)<.22*g &&
          Math.min(Math.abs(o.y-small.y-g),Math.abs(o.y-small.y-2*g))<.23*g);
        const x=one?.x ?? Math.round(center), y=small.y;
        if (!stem(x,y,1,3) || model.digits.some(d=>!d.ignored && !d.reject &&
            Math.abs(d.x-x)<g*.6 && Math.abs(d.y-y)<.35*g)) continue;
        // 숫자 후보가 통째로 빠졌다면 일치하는 표본이 두 개 이상이어야 한다.
        const refs=samples.filter(r=>Math.abs(r.y-y)<.2*g && Math.abs(small.x-r.x)<48*g && match(x,y,r));
        if (refs.length<(one?1:2) || !refs.every(r=>r.label===refs[0].label)) continue;
        const ref=refs[0];
        const box=ref.box.map((v,i)=>Math.round(v+(i%2?y-ref.y:x-ref.x)));
        model.digits.push({x,y,box,kind:'digit',label:ref.label,score:ref.score,
          margin:ref.margin,pixelStem:true});
        if (one) one.ignored=true;
      }
      for (const d of ds) {
        if (!d.ignored && d.x<s.x0+15*g && !d.narrow1 && d.score>.74 && (!line(d) || (d.agree && d.score>.8)) &&
            (stem(d.x,d.y,-3,-1) || stem(d.x,d.y,1,3))) d.pixelStem=true;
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

  // 같은 페이지에서 확실히 읽은 프렛을 글꼴 표본으로 쓴다. 줄 간격에 맞춰
  // 명암을 다시 뽑고 한 화소씩 평행 이동해 축소로 달라진 획의 위치를 맞춘다.
  function matchFretInk(model,ctx) {
    const cells=[], refs=new Map();
    for(const s of model.staves || []){
      const g=s.gap;
      if (!(g>=11 && g<=100) || s.lines.length!==6 || !(s.x1>s.x0)) continue;
      const left=Math.max(0,Math.floor(s.x0-g)),top=Math.max(0,Math.floor(s.top-g));
      const w=Math.ceil(s.x1-left+g),h=Math.ceil(s.bot+g-top);
      const px=ctx.getImageData(left,top,w,h).data;
      const value=(x,y)=>{
        x-=left;y-=top;
        const col=Math.floor(x),row=Math.floor(y),p=4*(row*w+col)+1;
        const u=x-col,v=y-row;
        return ((1-v)*((1-u)*px[p]+u*px[p+4])+v*((1-u)*px[p+4*w]+u*px[p+4*w+4]))/255;
      };
      const read=(d,dx=0,dy=0)=>{
        const a=new Float32Array(13*15);
        let n=0;
        for(let j=-7;j<=7;j++) for(let i=-6;i<=6;i++)
          a[n++]=value(d.x+dx+i*g/18,d.y+dy+(j+.75)*g/18);
        return a;
      };
      for(const d of model.digits){
        if(!d.box || d.ignored || d.reject || d.vec || d.paren || d.merged || d.narrow1 || d.twoDigit || d.pairLead ||
           !/^\d$/.test(d.label) || d.x<s.x0 || d.x>s.x1 || d.y<s.top-.2*g || d.y>s.bot+.2*g) continue;
        const height=(d.box[3]-d.box[1]+1)/g, width=(d.box[2]-d.box[0]+1)/g;
        if(height<.72 || height>1.08 || width<.55 || width>.93)continue;
        const a=read(d);
        // 2로 읽혔지만 9처럼 위가 닫히고 오른쪽 아래까지 이어진
        // 글자는 다른 숫자를 판정하는 표본에서 뺀다. 원래 글자는
        // 나머지 표본 두 개 이상이 일치해야만 변경한다.
        const ink=(x,y)=>a[y*13+x]<.58;
        const loop=d.label==='2' && d.margin<.025 &&
          [4,5,6].every(y=>ink(2,y) && ink(10,y) && !ink(6,y)) &&
          [11,12].every(y=>!ink(3,y) && ink(10,y)) && ink(6,9);
        if (!loop && (d.agree || d.pixelStem || d.was) && d.score>.76) {
          if(!refs.has(d.label))refs.set(d.label,[]);
          const pool=refs.get(d.label);
          if(pool.length<12) pool.push({g,d,a});
        }
        if(!d.verified && (d.margin<.035 || d.score<.78))
          cells.push({d,g,offsets:[a,read(d,1,0),read(d,-1,0),read(d,0,1),read(d,0,-1),
            read(d,1,1),read(d,-1,-1),read(d,-1,1),read(d,1,-1)]});
      }
    }
    for(const {d,g,offsets} of cells){
      // 최소 두 글자가 지지하고 다른 숫자가 섞이지 않을 때에만 고친다.
      let winner, matches=0, conflict=false;
      for(const [label,pool] of refs){
        for(const ref of pool){
          if(d===ref.d || Math.abs(ref.g-g)>g*.09)continue;
          const limit=ref.a.length*.12**2;
          if(!offsets.some(t=>{
            let sum=0;
            for(let i=0;i<t.length;i++){
              sum+=(ref.a[i]-t[i])**2;
              if(!(sum<=limit)) return false;
            }
            return true;
          })) continue;
          if(winner && winner!==label) conflict=true;
          winner=label;
          matches++;
        }
      }
      if(!conflict && matches>=2) {
        if (d.label!==winner) d.was=d.label;
        d.label=winner;
        d.photoMatch=true;
      }
    }
  }

  // 기존 분류기가 만든 16×24 명암 특징을 재사용한다. 5는 오른쪽 위와 왼쪽 아래가
  // 열리고 8은 양쪽이 닫힌다. 중앙의 줄과 겹치는 부분만으로는 판단하지 않는다.
  function checkFretShape(d,g) {
    if (d.ignored || d.reject || d.verified || d.vec || d.paren || d.merged ||
        d.twoDigit || d.pairLead || !/^[5678]$/.test(d.label) || d.z?.length!==384) return;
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
    // 흐린 6과 8은 위 고리의 오른쪽 벽, 두 고리 내부의 빈칸과 왼쪽 허리로 구별한다.
    if (String(d.label)==='6' && d.margin<.035 && !d.taught && !d.learned && !d.voted && !d.ai &&
        ul>.65 && ur>.65 && ll>.65 && lr>.65 && ink(11,7,14,9)>.65 &&
        ink(8,6,9,7)<.27 && ink(7,15,9,17)<.27 && ink(5,10,10,12)>.73 && ink(2,10,3,11)<.68)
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
      const near = b && b.x-a.x <= g*(photos.has(canvas) ? .96 : .94);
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
    // 축소한 사진에서 중심이 한 칸 밀린 2는 테두리를 제외한 11×13 영역도 대조한다.
    const shiftedTwo=(shape,ref)=>{
      for (let dy=-1;dy<=1;dy++) for (let dx=-1;dx<=1;dx++) {
        let bad=0;
        for (let j=1;j<14 && bad<=21;j++) for (let i=1;i<12;i++)
          if (shape[13*j+i]!==ref[13*(j+dy)+i+dx]) bad++;
        if (bad<=21) return true;
      }
      return false;
    };
    for (const sample of samples) {
      sample.tail=String(sample.b.label);
      const weakOne=photos.has(canvas) && sample.tail==='1' && !sample.b.agree && sample.b.score<.76;
      const weakSeven=photos.has(canvas) && sample.tail==='7' && !sample.b.agree && sample.b.margin<.035;
      if (sample.two && (weakOne || sample.tail==='7') && sample.b.score<.8 &&
          samples.some(ref=>ref.two && ref.b.label==='2' &&
            (ref.shape.filter((v,i)=>v!==sample.shape[i]).length<=(weakOne?34:31) ||
              (weakOne && shiftedTwo(sample.shape,ref.shape)) ||
              // 7로 읽힌 낮은 확신의 2도 한 칸 밀린 모양을 별도로 확인한다.
              (weakSeven && ref.shape.filter((v,i)=>v!==sample.shape[i]).length<=34 &&
                shiftedTwo(sample.shape,ref.shape))))) sample.tail='2';
    }
    // 점이 닿아 뒷자리가 누락된 경우 두 사례의 일치 또는 모양 검증과 기준 표본의 일치를 요구한다.
    for (const item of pending) {
      const votes = new Set();
      let count=0, shifted=0;
      for (const sample of samples) {
        if (Math.abs(sample.g-item.g)>item.g*.1) continue;
        let diff=0;
        for (let j=0;j<item.shape.length;j++) if(item.shape[j]!==sample.shape[j])diff++;
        if (photos.has(canvas) && item.two && sample.two && sample.tail==='2' &&
            shiftedTwo(item.shape,sample.shape)) shifted++;
        if (diff<=31 || (photos.has(canvas) && diff<=34 && item.two && sample.two && sample.tail==='2')) {
          votes.add(sample.tail); count++;
        }
      }
      // 축소 · 기울기 보정으로 아랫획이 한 칸 어긋난 경우 두 표본 이상으로 재확인한다.
      if (!votes.size && shifted>=2) votes.add('2');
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
    if (photos.has(canvas)) {
      matchFretInk(model,ctx);
      filterPhotoStems(model,ctx);
    }
  }

  function create(reader, loadStrum) {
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
      // 첫 쪽에 운지표와 빗금 단이 함께 있을 때만 전용 판독기를 쓴다.
      // 일반 악보에서는 이미 펼친 PDF와 사진을 그대로 넘겨 두 번 그리지 않는다.
      const cache = new Map();
      if (loadStrum && reader.pages && files.length) {
        const sheet = await loadStrum().catch(e=>{ console.warn('스트로크 모듈',e); return null; });
        if (sheet) {
          files = await reader.pages(files,busy);
          const parts = [];
          let firstPage;
          for (const f of files) {
            const c = f.getContext ? f : await photoCanvas(f);
            if (c!==f) cache.set(f,c);
            firstPage ||= c;
            let page;
            try { page = sheet.readPage(c); }
            catch (e) { console.warn('스트로크 판독 생략',e); break; }
            if (!page) break;
            parts.push(page);
          }
          if (parts.length && parts.length===files.length) {
            const bpm=root.SoohoDrums?.sheetTempo?.(firstPage);
            const found = sheet.build(parts,title,bpm||undefined);
            if(found && bpm)found.tab.report={...found.tab.report,printedBpm:bpm};
            if (found) { busy(null); return found; }
          }
        }
      }
      const r = await reader.recognize(files, { fretPairs, photoCanvas: f=>cache.get(f) || photoCanvas(f), title, fresh, solfa, onProgress: (i, n) => busy('악보를 읽는 중… ' + i + ' / ' + n,{phase:'page',page:i,pages:n}), onStatus: busy });
      const helper = root.AIHelp;
      const canReadLines = helper && helper.readTab && (!helper.state || helper.state().claude);
      if (onParts && reader.partTabs) { let P = null;
        try { P = await reader.partTabs(r.models, r.canvases, { printedBpm:r.report?.printedBpm||0, photoCanvases:photos, fretPairs, repeatChord, leadRhythm, printedSharps, melodyTempo, melodyReader, arcReader, endingNumber, alignedBarLines, title, solfa, onStatus: busy, lineRead: !canReadLines ? null : (imgs, et) => { const H = window.AIHelp; return H && H.readTab ? H.readTab(imgs, et, { title, from: 'viewer-part', fresh: fresh, onStatus: t => busy(t) }) : null; }, melodyRead: !await HOMR.available() ? null : strips => HOMR.read(strips, busy, ask, fileName) });   /* Claude 줄 읽기를 파트마다 — 프로그램이 박자를 못 맞춘 마디에만 쓴다 (12-15 21:48 「아직 못한거 한번에 다 하자''」) */ } catch (e) { console.warn('여러 단 악보', e); P = null; }
        if (P && P.parts && (P.parts.length >= 3 || (P.bassMelody && P.parts.length===2) || (P.solo && P.parts.length))) { busy(null); const done = await onParts(P, r.models, r.canvases); if (done) return null; busy('악보를 읽는 중…'); } }
      let aiNote = '';
      try { const H = window.AIHelp; if (canReadLines && H.lineImages) { const t2 = await H.readTab(H.lineImages(r.canvases, r.models), r.tab, { title, from: 'viewer', fresh: fresh, onStatus: t => busy(t) });
        if (t2) { r.tab = t2; const q = t2.ai7 || {}; aiNote = ' · Claude 가 ' + (q.aiLines || 0) + '줄을 읽음' + (q.offBars ? ' (박자가 안 맞는 마디 ' + q.offBars + '개)' : ''); } } } catch (e) { console.warn('Claude 줄 읽기', e); }
      try {
        const count = root.ScoreLearn?.tabFeedback?.review(r.tab, r.models, [[title + '.gp', 0]], fresh);
        if (count) aiNote += ' · 직접 고친 프렛 ' + count + '개 반영';
      } catch (e) { console.warn('기기 프렛 학습 생략', e); }
      if(r.report?.printedBpm && !r.tab.report?.printedBpm){
        r.tab.report={...r.tab.report,printedBpm:r.report.printedBpm};
        r.tab.bpm=r.report.printedBpm;
      }
      return { tab:r.tab, models:r.models, canvases:r.canvases, summary:reader.summary(r.report)+aiNote };
    }
    return { recognize, tiedAnalyzer };
  }
  root.SoohoRecognition = { create };
})(window);
