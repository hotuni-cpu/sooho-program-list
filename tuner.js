/* ===== 튜너 (2026-12-07 수호) — 1번 뷰어와 8번 튜너가 같이 쓰는 파일 =====
   줄을 고르지 않는 튜너: 마이크 소리의 높이를 재서 가장 가까운 음 이름·옥타브, 헤르츠, 센트(100센트 = 반음)를 보여 준다. 27Hz(5현 베이스 낮은 B 아래)~1400Hz.
     높이 재기: 소리를 약 12kHz 로 줄인 뒤 YIN 방식(자기 자신과 밀어 견주기)으로 주기를 찾는다. 화면: 지나간 소리가 흰 선 하나로 이어져 아래로 흘러내리고, 가운데 띠(±5센트)에 들어오면 판이 형광 초록으로 바뀐다.
     바깥을 누르거나 닫기·Esc 로 닫으면 마이크도 끈다. 뷰어의 다른 코드와 섞이지 않게 따로 둔다 */
/* 핸드폰 마이크로 듣기 (2026-12-09 수호: 「이어폰 마이크를 쓰면 안 돼, 핸드폰 마이크로 녹음해야 돼」) — 녹음·튜너·마이크 커서·합주 카운트가 같이 쓴다.
   안드로이드에서 블루투스 이어폰이 연결돼 있으면 이어폰 마이크(블루투스) 대신 핸드폰 마이크를 고른다. 녹음 목록의 「마이크」에서 고른 것(gpv.recMic)이 있으면 그것.
   한계(실험): 크롬·삼성 인터넷은 마이크를 열면 늘 「통화 모드」로 바꾸고, 장치를 고르면 나가는 소리 길도 같이 바뀔 수 있다 — 음악이 이어폰 대신 핸드폰 스피커로 나올 수 있음.
   그래서 이것으로 안 되면 안드로이드 앱(SoohoNative)으로 듣는다 */
/* 안드로이드 앱(수호의 프로그램 앱, android/)에서 열렸으면 마이크는 앱이 직접 연다 — 핸드폰 마이크, 통화 모드 없음 (2026-12-09).
   앱이 0.02초마다 보내는 소리(16비트 모노)를 이어 붙여 보통 MediaStream 처럼 만들어 준다 → 튜너·녹음 코드는 그대로 쓴다. 트랙을 멈추면(stop) 앱 마이크도 끈다. */
window.soohoNativeMic = function (N0) {
  var N = N0 || window.SoohoNative;   /* N0: 브라우저에서 앱 마이크 문(웹소켓)으로 받을 때의 대역 (12-15 ㄱ-2) */
  return new Promise(function (res, rej) {
    var L = function (a, b) { try { window.__soohoRecLog && window.__soohoRecLog(a, b); } catch (e) { /* 무시 */ } };
    var permT = 0;
    var start = function () {
      var r = String(N.micStart(48000)); L('nat', r);
      if (r === 'perm') { clearTimeout(permT); permT = setTimeout(function () { if (window.__soohoMicPerm) { window.__soohoMicPerm = null; var e = new Error('마이크 허락 창에 답이 없어요 — 핸드폰 설정 → 애플리케이션 → 이 앱 → 권한 → 마이크를 「허용」으로 바꿔 주세요'); e.name = 'NotAllowedError'; rej(e); } }, 25000); }
      if (r === 'perm') { window.__soohoMicPerm = function (ok) { window.__soohoMicPerm = null; clearTimeout(permT); L('perm', ok); if (ok) start(); else { var e = new Error('마이크 권한이 꺼져 있어요 — 핸드폰 설정 → 애플리케이션 → 「수호의 프로그램」 → 권한 → 마이크를 「허용」으로 바꿔 주세요'); e.name = 'NotAllowedError'; rej(e); } }; return; }
      if (!/^ok\|/.test(r)) { rej(new Error(r.replace(/^error\|/, '') || '마이크를 열지 못했어요')); return; }
      var parts = r.split('|'), rate = +parts[1] || 48000, name = parts[2] || '핸드폰 마이크 (앱)';
      var AC = window.AudioContext || window.webkitAudioContext, ctx;
      try { ctx = new AC({ sampleRate: rate }); } catch (e) { ctx = new AC(); }
      /* 찌직·퍽 막기 (2026-12-09 21:56·22:28 수호: 「마이크는 아직도 찢어져」 「2초 주기로 퍽퍽」):
         기록을 보니 앱이 보낸 소리 자체는 깨끗했다(빈 곳·넘침 없음). 소리를 내보내던 ScriptProcessor 는 화면 일꾼(메인 스레드)에서 돌아
         악보를 그리느라 바쁜 순간마다 제때 못 돌아 퍽 소리가 났다 → 소리 일꾼(AudioWorklet, 오디오 스레드)이 0.16초를 모아 두고 내보낸다.
         화면이 0.16초 넘게 멈춰도 소리는 끊기지 않는다. 오디오 일꾼을 못 쓰는 곳만 예전 ScriptProcessor */
      window.__soohoMicStats = { chunks: 0, under: 0, drop: 0, peak: 0, clip: 0, maxGap: 0, lastT: 0, rate: rate, dev: name, wk: 0 };   // 녹음 단계 기록(RLOG)에 남겨 원인을 본다
      var PRE = Math.round(rate * 0.16), LAT = 0.16;
      var decode = function (b64) {
        if (typeof b64 !== 'string') {   /* 앱 마이크 문(웹소켓): 16비트 조각 그대로 */
          var n2 = b64.length, f2 = new Float32Array(n2), S2 = window.__soohoMicStats; S2.chunks++;
          var t2 = performance.now(); if (S2.lastT && t2 - S2.lastT > S2.maxGap) S2.maxGap = Math.round(t2 - S2.lastT); S2.lastT = t2;
          for (var k2 = 0; k2 < n2; k2++) { var v2 = b64[k2]; f2[k2] = v2 / 32768; var a2 = v2 < 0 ? -v2 : v2; if (a2 > S2.peak) S2.peak = a2; if (a2 >= 32000) S2.clip++; }
          return f2;
        }
        var bin = atob(b64), n = bin.length >> 1, f = new Float32Array(n), ST = window.__soohoMicStats; ST.chunks++;
        var nowT = performance.now(); if (ST.lastT && nowT - ST.lastT > ST.maxGap) ST.maxGap = Math.round(nowT - ST.lastT); ST.lastT = nowT;
        for (var i = 0; i < n; i++) { var v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v & 0x8000) v -= 0x10000; f[i] = v / 32768; var a = v < 0 ? -v : v; if (a > ST.peak) ST.peak = a; if (a >= 32000) ST.clip++; }
        return f;
      };
      /* 2026-12-10 04:37 (늦음 줄이기 3번 1단계): 앱이 조각마다 「실제로 녹음된 시각」(cap, 화면 시각 ms)을 같이 보낸다. 일꾼은 몇 번째 표본을 내보내는지 세어(wa·ra)
         0.1초마다 「지금 내보내는 표본의 녹음된 시각」과 소리 판 시각(ct)을 알려 준다 → 화면이 마이크 늦음(내보낸 때 − 녹음된 때)을 정확히 안다 */
      var WK = "class SoohoMic extends AudioWorkletProcessor{constructor(o){super();var p=o.processorOptions||{};this.N=p.cap||96000;this.b=new Float32Array(this.N);this.r=0;this.w=0;this.n=0;this.pre=p.pre||7680;this.T=this.pre;this.H=this.T+(p.slack||3840);this.on=false;this.u=0;this.d=0;this.t=0;this.k=0;this.q=0;this.wa=0;this.ra=0;this.m=[];this.sr=p.sr||48000;"
        + "this.port.onmessage=e=>{var x0=e.data,f=x0&&x0.f?x0.f:x0;if(!f||!f.length)return;if(x0&&x0.f&&x0.cap>0){this.m.push([this.wa,f.length,x0.cap]);if(this.m.length>400)this.m.shift();}"
        + "if(this.n+f.length>this.N){var k=this.n+f.length-this.N;this.r=(this.r+k)%this.N;this.n-=k;this.d+=k;this.ra+=k;}for(var i=0;i<f.length;i++){this.b[this.w]=f[i];this.w=(this.w+1)%this.N;}this.n+=f.length;this.wa+=f.length;if(!this.on&&this.n>=this.pre)this.on=true;"
        + "if(this.on&&this.n>this.H){var x=this.n-this.T;this.r=(this.r+x)%this.N;this.n-=x;this.ra+=x;this.t++;this.port.postMessage({u:this.u,d:this.d,t:this.t,l:this.n});}};}"
        + "capAt(a){var m=this.m;while(m.length&&m[0][0]+m[0][1]<=a&&m.length>1)m.shift();for(var i=0;i<m.length;i++){var z=m[i];if(a>=z[0]&&a<z[0]+z[1])return z[2]+(a-z[0])/this.sr*1000;}return 0;}"
        + "process(i,o){var c=o[0][0];if(!c)return true;if(++this.k>=375){this.k=0;this.port.postMessage({u:this.u,d:this.d,t:this.t,l:this.n});}if(!this.on){c.fill(0);return true;}var L=c.length;if(this.n<L){c.fill(0);this.on=false;this.pre=Math.max(2400,Math.round(this.pre*0.75));this.u++;this.port.postMessage({u:this.u,d:this.d});return true;}"
        + "if(++this.q>=38){this.q=0;var cp=this.capAt(this.ra);if(cp>0)this.port.postMessage({ct:currentTime,cap:cp});}"
        + "for(var j=0;j<L;j++){c[j]=this.b[this.r];this.r=(this.r+1)%this.N;}this.n-=L;this.ra+=L;return true;}}registerProcessor('sooho-mic',SoohoMic);";
      var dest = ctx.createMediaStreamDestination(), mute = ctx.createGain(); mute.gain.value = 0;
      var finish = function (node, lat) {
        node.connect(dest); node.connect(mute); mute.connect(ctx.destination);
        var st = dest.stream, tr = st.getAudioTracks()[0], stop0 = tr.stop.bind(tr);
        try { Object.defineProperty(tr, 'label', { value: name }); } catch (e) {}
        st._soohoCtx = ctx; st._soohoNode = node;   // 녹음은 같은 소리 판에서 이 마디를 바로 이어 쓴다(판을 건너면 퍽 소리) — viewer recStart
        try { var gs0 = tr.getSettings ? tr.getSettings.bind(tr) : function () { return {}; }; tr.getSettings = function () { var o = gs0() || {}; o.latency = lat; return o; }; } catch (e) {}
        tr.stop = function () { try { N.micStop(); } catch (e) {} window.__soohoMicData = null; try { node.disconnect(); mute.disconnect(); ctx.close(); } catch (e) {} stop0(); };
        try { ctx.resume(); } catch (e) {}
        res(st);
      };
      var useSP = function () {
        var q = [], cur = null, qi = 0, ready = false, P = 8;
        window.__soohoMicData = function (b64) { var f = decode(b64); q.push(f); if (q.length > 60) { window.__soohoMicStats.drop += q.length - 12; q.splice(0, q.length - 12); } if (!ready && q.length >= P) ready = true; };
        var sp = ctx.createScriptProcessor(2048, 1, 1);
        sp.onaudioprocess = function (e) {
          var out = e.outputBuffer.getChannelData(0), o = 0;
          if (!ready) { out.fill(0); return; }
          while (o < out.length) {
            if (!cur || qi >= cur.length) { cur = q.shift(); qi = 0; if (!cur) { out.fill(0, o); ready = false; P = 6; window.__soohoMicStats.under++; return; } }
            var k = Math.min(out.length - o, cur.length - qi); out.set(cur.subarray(qi, qi + k), o); o += k; qi += k;
          }
        };
        finish(sp, LAT + 2048 / rate);
      };
      if (ctx.audioWorklet && window.AudioWorkletNode && window.Blob && window.URL) {
        var url = URL.createObjectURL(new Blob([WK], { type: 'application/javascript' }));
        ctx.audioWorklet.addModule(url).then(function () {
          var node = new AudioWorkletNode(ctx, 'sooho-mic', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { cap: rate * 2, pre: PRE, slack: Math.round(rate * 0.08), sr: rate } });   /* 밀린 소리가 0.24초를 넘으면 0.16초로 잘라 늘 같은 늦음 (2026-12-10 03:27 수호: 「유선 이어폰이 뭔 783이야」 — 화면이 멈췄다 풀리면 쌓인 소리가 그대로 남아 마이크 늦음이 0.67~0.78초로 커지고 그때그때 달라졌다) */

          /* 마이크 늦음: 소리 판이 「이 시각에 녹음된 소리」를 알려 줄 때마다(약 0.1초) 두 시계를 견줘 가운데값을 쓴다. 되묻는 시계와 함께 지워져 늘 비어 있었다. (2026-12-29 22:53 수호: 「이벤트 형식으로 최대한 원래 기능을 되살린다」) */
          var CQ = [], LQ = [], mid = function (q) { var a = q.slice().sort(function (x, y) { return x - y; }); return a[a.length >> 1]; };
          window.__soohoMicLat = function () { return LQ.length ? mid(LQ) : null; };
          node.port.onmessage = function (e) { var d = e.data || {}; if (d.ct != null) { CQ.push(performance.now() - ctx.currentTime * 1000); if (CQ.length > 60) CQ.shift(); if (CQ.length > 4) { var lat = d.ct * 1000 + mid(CQ) - d.cap; if (lat > 0 && lat < 3000) { LQ.push(lat); if (LQ.length > 30) LQ.shift(); window.__soohoMicStats.capLat = Math.round(lat); } } return; } window.__soohoMicStats.under = d.u || 0; window.__soohoMicStats.drop = d.d || 0; window.__soohoMicStats.trim = d.t || 0; if (d.l != null) window.__soohoMicStats.lvl = Math.round(d.l / rate * 1000); };
          window.__soohoMicStats.wk = 1;
          window.__soohoMicData = function (b64, capWall) { var f = decode(b64); if (capWall > 0) { window.__soohoMicStats.cap = 1; node.port.postMessage({ f: f, cap: capWall - performance.timeOrigin }, [f.buffer]); } else node.port.postMessage(f, [f.buffer]); };   // 새 앱: 녹음된 시각(벽시계) → 화면 시각
          finish(node, LAT + 128 / rate);
        }).catch(function (e) { L('worklet-err', e && e.message); useSP(); });
      } else useSP();
    };
    try { start(); } catch (e) { rej(e); }
  });
};
/* 안드로이드 앱: 내려받기(blob:·data: 주소에 download 이름이 붙은 링크)를 앱이 핸드폰의 다운로드·음악 폴더에 저장 */
(function () {
  if (!window.SoohoNative || window.__soohoDlHook) return; window.__soohoDlHook = true;
  var click0 = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    var href = this.href || '';
    if (this.download != null && this.download !== undefined && this.hasAttribute('download') && /^(blob:|data:)/.test(href)) {
      var name = this.download || '수호 파일';
      fetch(href).then(function (r) { return r.blob(); }).then(function (b) {
        return new Promise(function (ok) { var fr = new FileReader(); fr.onload = function () { ok({ b64: String(fr.result).split(',')[1] || '', type: b.type }); }; fr.readAsDataURL(b); });
      }).then(function (x) { window.SoohoNative.saveFile(name, x.type || '', x.b64); }).catch(function (e) { console.warn('앱 저장', e); });
      return;
    }
    return click0.apply(this, arguments);
  };
})();
/* 화면은 브라우저 그대로, 마이크만 앱이 (2026-12-15 03:23 수호 「2」 = ㄱ-2): 노란 앱이 브라우저를 열 때 주소 끝에 #soohoapp 을 붙인다 → 이 탭에서만 기억(sessionStorage).
   그 탭에서 마이크를 열 때 먼저 앱의 마이크 문(이 기기 안 ws://127.0.0.1:47615, android MicService)을 두드려 보고, 열리면 앱이 보내는 소리(가공 안 함·통화 모드 없음)를 쓴다.
   안 열리면(앱이 꺼졌거나 브라우저가 막음) 예전처럼 브라우저 마이크. 결과는 녹음 기록(appmic)에 남는다. 앱에서 열지 않은 탭은 두드리지 않는다 */
try { if (/[#&]soohoapp\b/.test(location.hash || '')) sessionStorage.setItem('sooho.appMic', '1'); var m=/[#&]pkg=(kr\.sooho\.(?:app|claude))\b/.exec(location.hash||'');if(m)sessionStorage.setItem('sooho.appPkg',m[1]);var q=/[#&]aid=([0-9a-f]{16})\b/.exec(location.hash||'');if(q)sessionStorage.setItem('sooho.appId',q[1]); } catch (e) { /* 무시 */ }
window.soohoAppMicTry = function () {
  var L = function (b) { try { window.__soohoRecLog && window.__soohoRecLog('appmic', b); } catch (e) { /* 무시 */ } };
  return new Promise(function (res) {
    var done = false, ws = null, fin = function (v) { if (done) return; done = true; res(v); };
    try { ws = new WebSocket((navigator.userAgent.includes('SoohoLocal/1') ? window.prompt('sooho-local', 'mic') || 'invalid:' : 'ws://127.0.0.1:47615/mic')); } catch (e) { L('new-err ' + ((e && e.message) || e)); fin(null); return; }
    ws.binaryType = 'arraybuffer';
    /* 한 번 안 붙은 탭에서는 1.2초만 기다린다 (12-15 05:27 수호 T70: 「튜너가 안 돼」「아무것도 없어」 — 기록: 크롬이 아닌 브라우저에서 켤 때마다 4초씩 답 없이 기다림) */
    var bad = false; try { bad = sessionStorage.getItem('sooho.appMicBad') === '1'; } catch (e) { bad = false; }
    var markBad = function () { try { sessionStorage.setItem('sooho.appMicBad', '1'); } catch (e) { /* 무시 */ } };
    var t = setTimeout(function () { L('timeout' + (bad ? ' 1.2s' : '')); markBad(); try { ws.close(); } catch (e) { /* 무시 */ } fin(null); }, bad ? 1200 : 4000);
    ws.onerror = function () { clearTimeout(t); if (!done) { L('error'); markBad(); } fin(null); };
    ws.onclose = function (e) { clearTimeout(t); if (!done) L('closed ' + (e && e.code)); fin(null); };
    ws.onmessage = function (e) {
      if (typeof e.data === 'string') { clearTimeout(t); L(e.data); if (/^ok\|/.test(e.data)) { try { sessionStorage.removeItem('sooho.appMicBad'); } catch (x) { /* 무시 */ } fin({ hello: e.data, ws: ws }); } else { try { ws.close(); } catch (x) { /* 무시 */ } fin(null); } return; }
      var fn = window.__soohoMicData; if (!fn || !e.data || e.data.byteLength < 10) return;
      try { fn(new Int16Array(e.data, 8), new DataView(e.data).getFloat64(0, true)); } catch (x) { /* 무시 */ }
    };
  });
};
window.soohoPhoneMic = function (audio, gum, noApp) {
  if (window.SoohoNative && window.SoohoNative.micStart) return window.soohoNativeMic();
  if (!noApp) { var af = false;   /* 기기 이름표(UA)는 보지 않는다 — T70 크롬은 「데스크톱 사이트」라 Android 가 안 적혀 있어 문을 두드리지도 않았다(12-15 03:40 기록) */ try { af = sessionStorage.getItem('sooho.appMic') === '1'; } catch (e) { af = false; }
    if (af) return window.soohoAppMicTry().then(function (r) { if (!r) return window.soohoPhoneMic(audio, gum, true);
      return window.soohoNativeMic({ micStart: function () { return r.hello; }, micStop: function () { try { r.ws.close(); } catch (e) { /* 무시 */ } } }); }); }   // 앱: 앱이 직접 연 핸드폰 마이크(통화 모드 없음)
  var BT = /bluetooth|블루투스|\bbt\b|sco|hands-?free|airpods|buds/i;
  gum = gum || function (c) { return navigator.mediaDevices.getUserMedia(c); };
  var want = ''; try { want = localStorage.getItem('gpv.recMic') || ''; } catch (e) {}
  var mk = function (id) { var a = Object.assign({}, audio || {}); if (id) a.deviceId = { exact: id }; return { audio: a }; };
  var list = function () { return navigator.mediaDevices.enumerateDevices().then(function (ds) { return ds.filter(function (d) { return d.kind === 'audioinput'; }); }).catch(function () { return []; }); };
  var phoneOf = function (ds) { return ds.find(function (d) { return d.label && !BT.test(d.label) && d.deviceId !== 'default' && d.deviceId !== 'communications'; }); };
  var android = /Android/i.test(navigator.userAgent || '');
  return list().then(function (ds) {
    var pick = '';
    if (want && ds.some(function (d) { return d.deviceId === want; })) pick = want;
    else if (android && ds.some(function (d) { return d.label && BT.test(d.label); })) { var ph = phoneOf(ds); if (ph) pick = ph.deviceId; }   // 이미 허락한 기기: 블루투스 마이크를 한 번도 열지 않고 바로 핸드폰 마이크
    return gum(mk(pick)).catch(function (e) { if (!pick) throw e; return gum(mk('')); }).then(function (st) {
      var tr = st.getAudioTracks()[0];
      if (pick || !android || !tr || !BT.test(tr.label || '')) return st;
      return list().then(function (ds2) { var ph2 = phoneOf(ds2); if (!ph2) return st; st.getTracks().forEach(function (t) { t.stop(); }); return gum(mk(ph2.deviceId)); });   // 처음 허락: 열어 보니 블루투스면 핸드폰 마이크로 다시
    });
  });
};
(function () {
  var CSS = "#tunerOv{position:fixed;inset:0;z-index:90;background:#0f1318;display:flex;align-items:stretch;justify-content:center;box-sizing:border-box}   /* 전체 화면 (2026-12-07 수호: 「전체화면으로 해줘」) */\n#tunerOv[hidden]{display:none}\n#tunerCard{width:100%;height:100%;background:#0f1318;display:flex;flex-direction:column;color:#f2f5f8;font-family:system-ui,sans-serif;overflow:hidden;touch-action:manipulation;user-select:none;-webkit-user-select:none}\n#tunerCard .hd{display:flex;align-items:center;justify-content:space-between;padding:14px 16px 4px;font-weight:700;font-size:17px}\n#tunerCard .hd button{height:38px;min-width:64px;border-radius:11px;border:1px solid #3a4452;background:#1b222b;color:#f2f5f8;font:700 15px system-ui,sans-serif;cursor:pointer}\n#tunerMic{flex:1 1 auto;min-width:0;max-width:62%;margin:0 10px;height:38px;border-radius:11px;border:1px solid #3a4452;background:#1b222b;color:#f2f5f8;font:600 14px system-ui,sans-serif;padding:0 8px}   /* 입력(마이크) 고르기 (2026-12-15 07:28 수호: 「튜너를 켜면 튜너안에 입력/마이크 선택창을 만든다」) */\n#tunerInst{display:flex;justify-content:center;gap:8px;padding:8px 16px 2px}#tunerInst button{flex:0 1 120px;height:42px;border-radius:11px;border:1px solid #3a4452;background:#1b222b;color:#c9d1da;font:700 15px system-ui,sans-serif;cursor:pointer}#tunerInst button[aria-pressed=true]{background:#86c93a;border-color:#86c93a;color:#10160a}\n#tunerCard .top{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:6px 18px 2px}\n#tunerCard .side{text-align:center}#tunerCard .side b{display:block;font-size:clamp(26px,4.6vmin,48px);font-weight:800;font-variant-numeric:tabular-nums}#tunerCard .side span{font-size:12px;color:#aeb8c4}\n#tunerNote{font-size:clamp(92px,16vmin,170px);font-weight:500;line-height:1;min-width:140px;text-align:center}#tunerNote sub{font-size:34px;vertical-align:baseline;margin-left:2px;color:#d5dbe2}\n#tunerCard .lab{display:flex;justify-content:space-between;padding:8px 22px 4px;font-size:12.5px;color:#aeb8c4;font-weight:600}\n#tunerCv{flex:1 1 0;height:0;min-height:120px;margin:0 14px;border-radius:12px;background:#3a4630;display:block;width:calc(100% - 28px)}\n#tunerMsg{flex:none;padding:10px 16px 18px;text-align:center;font-size:15px;line-height:1.45;color:#c9d1da;min-height:22px}";
  var HTML = "<div id=\"tunerOv\" hidden role=\"dialog\" aria-label=\"튜너\">\n  <div id=\"tunerCard\">\n    <div class=\"hd\"><span>튜너</span><select id=\"tunerMic\" aria-label=\"입력(마이크) 고르기\"><option value=\"\">입력: 자동</option></select><button type=\"button\" id=\"tunerClose\">닫기</button></div>\n    <div id=\"tunerInst\" role=\"group\" aria-label=\"악기 고르기\"><button type=\"button\" data-inst=\"\">둘 다</button><button type=\"button\" data-inst=\"gtr\">기타</button><button type=\"button\" data-inst=\"bass\">베이스</button></div>\n    <div class=\"top\"><div class=\"side\"><b id=\"tunerHz\">–</b><span>헤르츠</span></div><div id=\"tunerNote\">–</div><div class=\"side\"><b id=\"tunerCt\">–</b><span>센트</span></div></div>\n    <div class=\"lab\"><span>낮음</span><span>정확</span><span>높음</span></div>\n    <canvas id=\"tunerCv\"></canvas>\n    <div id=\"tunerMsg\" aria-live=\"polite\"></div>\n  </div>\n</div>";
  /* 화면(모양·틀)도 여기서 만든다 — 1번 뷰어(viewer.html)와 8번 튜너(tuner.html)가 이 파일 하나를 같이 쓴다 */
  var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  var holder = document.createElement('div'); holder.innerHTML = HTML; document.body.appendChild(holder.firstElementChild);
  var FROM_CLAUDE = /[#&]fromclaude\b/.test(location.hash || '');
  var ONLY = !!window.SOOHO_TUNER_ONLY;   // 8번 튜너: 튜너만 나오는 화면 (2026-12-07 수호: 「8번 튜너는 튜너만 나오면 돼」)
  var btn = document.getElementById('btnTuner') || document.createElement('button'), ov = document.getElementById('tunerOv');
  var elHz = document.getElementById('tunerHz'), elNote = document.getElementById('tunerNote'), elCt = document.getElementById('tunerCt'), cv = document.getElementById('tunerCv'), msg = document.getElementById('tunerMsg');
  var NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  var T = { on: false, ctx: null, stream: null, an: null, buf: null, raf: 0, last: 0, hist: [], recent: [], shown: null, quiet: 0, inst: '' };
  var HIST = 80, STEP = 20, OK = 5, SPAN = 50;   // 띠 그림: 지나간 80칸, 한 칸 = 20ms(전에는 60ms) → 위에서 아래까지 약 1.6초 (2026-12-07 수호: 「튜너 속도 지금의 3배로」 — 두 번째. 처음 약 14초 → 5초 → 1.6초), 정확 ±5센트, 좌우 끝 ±50센트
  /* 높이 재기(YIN). x: 약 12kHz 로 줄인 소리, sr: 그 빠르기 → 헤르츠 또는 0 */
  function pitchOf(x, sr) {
    var n = x.length, maxLag = Math.min(Math.floor(sr / 27), Math.floor(n / 2)), minLag = Math.max(2, Math.floor(sr / 1400)), W = n - maxLag, d = new Float32Array(maxLag + 1), tau, j, s, run = 0, best = -1, thr = 0.14;
    for (tau = 1; tau <= maxLag; tau++) { s = 0; for (j = 0; j < W; j += 2) { var q = x[j] - x[j + tau]; s += q * q; } d[tau] = s; }
    d[0] = 1; for (tau = 1; tau <= maxLag; tau++) { run += d[tau]; d[tau] = run > 0 ? d[tau] * tau / run : 1; }
    for (tau = minLag; tau < maxLag; tau++) { if (d[tau] < thr) { while (tau + 1 < maxLag && d[tau + 1] < d[tau]) tau++; best = tau; break; } }
    if (best < 0) { var mn = 1, mi = -1; for (tau = minLag; tau < maxLag; tau++) if (d[tau] < mn) { mn = d[tau]; mi = tau; } if (mi < 0 || mn > 0.3) return 0; best = mi; }
    var a = d[best - 1] != null ? d[best - 1] : d[best], b = d[best], c = d[best + 1] != null ? d[best + 1] : d[best], den = a - 2 * b + c, sh = den ? 0.5 * (a - c) / den : 0; if (!(Math.abs(sh) < 1)) sh = 0;
    return sr / (best + sh);
  }
  /* 높은 음(350Hz 위)은 줄인 소리로는 주기가 몇 칸 안 돼 3~7센트 어긋난다 → 줄이지 않은 원래 소리로, 찾은 높이의 ±8% 안에서만 한 번 더 정밀하게 */
  function refine(x, sr, f) {
    var lo = Math.max(2, Math.floor(sr / (f * 1.08))), hi = Math.ceil(sr / (f * 0.92)), W = Math.min(4096, x.length - hi - 1), d = [], tau, j, s, best = -1, mn = Infinity; if (W < 256) return f;
    for (tau = lo - 1; tau <= hi + 1; tau++) { s = 0; for (j = 0; j < W; j++) { var q = x[j] - x[j + tau]; s += q * q; } d[tau] = s; if (tau >= lo && tau <= hi && s < mn) { mn = s; best = tau; } }
    if (best < 0) return f; var a = d[best - 1], b = d[best], c = d[best + 1], den = a - 2 * b + c, sh = den ? 0.5 * (a - c) / den : 0; if (!(Math.abs(sh) < 1)) sh = 0; return sr / (best + sh);
  }
  /* 기타·베이스 골라 듣기 (2026-12-30 11:03 수호: 「베이스 튜너에서 기타 소리가 같이 옆에 있는데 베이스만 정확하게 잡아주는 버튼」 「기타 베이스 선택해서 고정」)
     낮은 소리만 남기는 것으로는 안 된다: 기타 6번 줄(82Hz)이 베이스 음역 안에 있고, 작은 마이크는 베이스의 밑소리보다 배음을 더 크게 듣는다.
     그래서 소리를 주파수로 펼쳐 봉우리를 찾고, 1·2·3…배 자리가 한 줄로 맞는 베이스 음을 고른다. 짝수 배만 있으면 기타로 보고 버린다.
     베이스는 낮은 B부터 높은 C현 24프렛까지 감지한다. 기타 모드의 베이스 제거 범위는 그대로 둔다. 기타: 찾은 베이스의 배음 봉우리를 지우고 남은 것에서 고른다.
     음원 분리 모델(stems.js)도 견줬다: 7.8초 조각 하나에 몇 초가 걸려 바늘이 못 따라오고, 한 음씩 튕기는 소리에서는 덜 정확했다. 진짜 악기 녹음을 섞어 잰 값은 tests/tuner-inst.cjs 머리말.
     화면이 바뀔 때마다 하던 높이 재기 자리에서 대신 돌 뿐, 새로 도는 일은 없다 */
  var BF = null;
  function pickOf(b, sr, gtr) {
    var D = Math.max(1, Math.round(sr / 3000)), fs = sr / D, N = 1024, M = 4096, i, j, h, k;
    if (!BF) { BF = { w: new Float32Array(N), re: new Float32Array(M), im: new Float32Array(M), mg: new Float32Array(M / 2), c: new Float32Array(M / 2), s: new Float32Array(M / 2), rv: new Uint16Array(M) };
      for (i = 0; i < N; i++) BF.w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / N);
      for (i = 0; i < M / 2; i++) { BF.c[i] = Math.cos(2 * Math.PI * i / M); BF.s[i] = -Math.sin(2 * Math.PI * i / M); }
      for (i = 0; i < M; i++) { k = 0; for (j = 0; j < 12; j++) if (i >> j & 1) k |= 1 << (11 - j); BF.rv[i] = k; } }
    var re = BF.re, im = BF.im, mg = BF.mg, w = BF.w, n = Math.min(N, Math.floor(b.length / D) - 1), o = b.length - (n + 1) * D;
    re.fill(0); im.fill(0);
    for (i = 0; i < n; i++) { var s = 0, p = o + i * D; for (j = 0; j < D; j++) s += b[p + j] * (j + 1) + b[p + D + j] * (D - j); re[BF.rv[i]] = s / (D * D) * w[n === N ? i : Math.floor(i * N / n)]; }
    for (var L = 2; L <= M; L <<= 1) for (i = 0; i < M; i += L) for (j = 0; j < L / 2; j++) { k = j * (M / L); var a = i + j, q = a + L / 2, xr = re[q] * BF.c[k] - im[q] * BF.s[k], xi = re[q] * BF.s[k] + im[q] * BF.c[k]; re[q] = re[a] - xr; im[q] = im[a] - xi; re[a] += xr; im[a] += xi; }
    var hz = fs / M, lo = Math.floor(26 / hz), hi = Math.min(M / 2 - 2, Math.ceil((gtr ? 1000 : 640) / hz)), mx = 0, all = [];
    for (i = lo - 1; i <= hi + 1; i++) { mg[i] = Math.sqrt(re[i] * re[i] + im[i] * im[i]); if (mg[i] > mx) mx = mg[i]; }
    for (i = lo; i <= hi; i += 4) all.push(mg[i]); all.sort(function (x, y) { return x - y; });
    var th = Math.max(mx * 0.006, all[all.length >> 1] * 3), P = [];
    for (i = lo; i <= hi; i++) if (mg[i] > th && mg[i] >= mg[i - 1] && mg[i] > mg[i + 1]) { var A = Math.log(mg[i - 1]), B = Math.log(mg[i]), C = Math.log(mg[i + 1]); P.push({ f: (i + 0.5 * (A - C) / (A - 2 * B + C)) * hz, a: mg[i] }); }
    P = P.filter(function (x) { return !P.some(function (y) { return y.a > x.a * 20 && Math.abs(y.f - x.f) < 16; }); });
    var best = 0, bs = 0;
    P.forEach(function (p0) { for (var d = 1; d <= 3; d++) { var f = p0.f / d; if (gtr ? !(f >= 28 && f < 78 || f > 91.5 && f < 104.5) : !(f >= 27 && f <= 560)) continue;
      var m = [], sc = 0, H; for (H = 1; H <= 7 && H * f < 630; H++) { var bp = null, bd = Math.max(1.2, H * f * 0.012); P.forEach(function (x) { var e = Math.abs(x.f - H * f); if (e < bd) { bd = e; bp = x; } }); m[H] = bp; if (bp) sc += Math.sqrt(bp.a / mx) / Math.pow(H, 0.25); else if (H < 5) sc -= 0.12; }
      if (f > 56 && f < 66 && [1.5, 2.5, 3.5].filter(function (r) { return P.some(function (x) { return Math.abs(x.f - r * f) < 1.8; }); }).length > 1) continue;
      var one = m[1] && m[1].a > mx * 0.012;
      if (!one) { if (f > 60 || !(m[2] && m[3] && (m[5] || m[4]))) continue;
        if (P.some(function (x) { return x.f < 3.5 * f && x.a > m[3].a * 0.15 && Math.abs(x.f / f - Math.round(x.f / f)) * f > 2.5; })) continue; }
      if (sc > bs) { var v = [], tw = 0; for (H = 1; H <= 7; H++) if (m[H]) { var wt = Math.sqrt(m[H].a); v.push([m[H].f / H, wt, m[H].a * H]); tw += wt; }
        v.sort(function (x, y) { return x[0] - y[0]; }); var acc = 0, md = v[0][0], z; for (z = 0; z < v.length; z++) { acc += v[z][1]; if (acc >= tw / 2) { md = v[z][0]; break; } }
        if (m[1] && m[1].f > 50 && m[1].a > mx * 0.05) md = m[1].f; var u = 0, uw = 0; P.forEach(function (x) { var hh = Math.round(x.f / md), g = x.f / hh; if (hh >= 1 && hh <= 16 && Math.abs(g / md - 1) < 0.007) { var ww = x.a * x.a * hh * hh; u += g * ww; uw += ww; } }); if (uw) md = u / uw;
        bs = sc; best = md; } } });
    if (!gtr) return best;
    if (!best) return -1;   // 베이스가 안 들린다 → 부르는 쪽이 전처럼 읽는다
    var R = P.filter(function (x) { var hh = Math.round(x.f / best); return Math.abs(x.f / hh / best - 1) > Math.min(0.009 + 0.00006 * hh * hh, 0.3 / hh); }), gb = 0, gs = 0;
    R.forEach(function (p0) { var f = p0.f; if (f < 70 || f > 700 || p0.a < mx * 0.12) return; var sc = 0, u = 0, uw = 0, H; for (H = 1; H <= 5 && H * f < 980; H++) { var bp = null, bd = Math.max(1.5, H * f * 0.009); R.forEach(function (x) { var e = Math.abs(x.f - H * f); if (e < bd) { bd = e; bp = x; } }); if (bp) { sc += Math.sqrt(bp.a / mx) / Math.pow(H, 0.25); var ww = bp.a * bp.a * H * H; u += bp.f / H * ww; uw += ww; } else if (H < 3) sc -= 0.1; }
      if (sc > gs) { gs = sc; gb = u / uw; } });
    return gb || (best > 70 && best < 78 ? best : 0);
  }
  /* 고른 악기에 맞춰 읽기. x: 줄인 소리(sr/D), 원래 소리는 T.buf */
  function readAs(x, sr, D) {
    var f; if (T.inst === 'bass') return pickOf(T.buf, sr);
    if (T.inst === 'gtr') { f = pickOf(T.buf, sr, true); if (f >= 0) return f; }
    f = pitchOf(x, sr / D); if (T.inst === 'gtr' && f < 62) return 0;
    return f > 350 && D > 1 ? refine(T.buf, sr, f) : f;
  }
  window.__tunerPick = pickOf; window.__tunerPitch = pitchOf; window.__tunerRefine = refine;   // 시험용
  function noteOf(f) { var m = 69 + 12 * Math.log(f / 440) / Math.LN2, r = Math.round(m); return { name: NAMES[((r % 12) + 12) % 12], oct: Math.floor(r / 12) - 1, cents: (m - r) * 100 }; }
  function show(f) {
    if (!f) { T.quiet++; if (T.quiet > 36) { elHz.textContent = '–'; elCt.textContent = '–'; elNote.innerHTML = '<span style="opacity:.35;font-size:.45em">소리 없음</span>'; elNote.style.color = ''; T.shown = null; }
      /* 2026-12-07 수호: 「왜 그래프 줄이 끊기지? 소리가 약할 때도 끊기지 말고 계속 선을 그려야 해」 — 소리를 못 읽은 칸은 비우지 않고 마지막 자리(T.held)를 그대로 이어 그린다 */
      T.hist.unshift(T.held != null ? T.held : null); }
    else { T.quiet = 0; var o = noteOf(f); T.shown = o; elHz.textContent = f.toFixed(1); elCt.textContent = (o.cents > 0 ? '+' : o.cents < 0 ? '−' : '') + Math.abs(o.cents).toFixed(1);
      elNote.innerHTML = o.name + '<sub>' + o.oct + '</sub>'; elNote.style.color = Math.abs(o.cents) <= OK ? '#35c98a' : ''; T.held = o.cents; T.lastF = f; T.hist.unshift(o.cents); }
    if (T.hist.length > HIST) T.hist.length = HIST; draw();
  }
  /* 띠 그림 (2026-12-07 수호: 「연결된 선이 계속 움직여, 가운데 들어오면 형광색으로 변해」)
     지나간 소리를 흰 선 하나로 이어서 그린다(맨 위가 지금, 아래로 흘러내림). 지금 소리가 정확(±5센트) 안이면 판 전체가 밝은 초록, 가운데 띠가 형광색이 된다.
     frac: 다음 칸까지 얼마나 왔는지(0~1) — 칸 단위로 뚝뚝 끊기지 않고 매 화면마다 조금씩 흘러가게 */
  function draw(frac) {
    var r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, w = Math.max(10, Math.round(r.width * dpr)), h = Math.max(10, Math.round(r.height * dpr)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    var g = cv.getContext('2d'), cx = w / 2, k = (w / 2) / SPAN, row = h / (HIST - 2), i, off = (frac > 0 ? Math.min(1, frac) : 0) - 1;
    var now = null; for (i = 0; i < 10 && i < T.hist.length; i++) if (T.hist[i] != null) { now = T.hist[i]; break; }   // 지금 소리(잠깐 끊긴 것은 넘어간다)
    var good = now != null && Math.abs(now) <= OK && T.quiet < 15;   // 이어 그리는 중(소리가 없는 동안)에는 형광색을 켜지 않는다
    g.fillStyle = good ? '#5c7836' : '#333d2b';   /* 2026-12-07 수호: 「형광색이 너무 밝아 … 어둡게 해」 — 전에는 판 #9bbb5c · 띠 #b4ff5e */
     g.fillRect(0, 0, w, h);                              // 판
    g.fillStyle = good ? '#86c93a' : '#4a5a35'; g.fillRect(cx - OK * k, 0, OK * 2 * k, h);           // 가운데 띠: 맞으면 형광색
    g.fillStyle = good ? 'rgba(255,255,255,.75)' : 'rgba(255,255,255,.35)'; g.fillRect(cx - dpr * 0.75, 0, dpr * 1.5, h);   // 가운데 줄
    /* 선: 3칸까지의 짧은 끊김은 이어 주고, 더 길게 조용하면 선을 끊는다. 점 사이는 둥글게 */
    var runs = [], cur = null, gap = 99;
    for (i = 0; i < T.hist.length; i++) { var c = T.hist[i]; if (c == null) { gap++; continue; } if (!cur || gap > 9) { cur = []; runs.push(cur); } gap = 0; cur.push([cx + Math.max(-SPAN, Math.min(SPAN, c)) * k, (i + off) * row]); }
    g.lineWidth = Math.max(2, 3.2 * dpr); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#ffffff';
    for (i = 0; i < runs.length; i++) { var p = runs[i], j; g.beginPath();
      if (p.length === 1) { g.arc(p[0][0], p[0][1], g.lineWidth / 2, 0, 6.2832); g.fillStyle = '#ffffff'; g.fill(); continue; }
      g.moveTo(p[0][0], p[0][1]); for (j = 1; j < p.length - 1; j++) g.quadraticCurveTo(p[j][0], p[j][1], (p[j][0] + p[j + 1][0]) / 2, (p[j][1] + p[j + 1][1]) / 2);
      g.lineTo(p[p.length - 1][0], p[p.length - 1][1]); g.stroke(); }
  }
  function tick(ts) {
    if (!T.on) return; T.raf = requestAnimationFrame(tick); if (ts - T.last < STEP) { draw((ts - T.last) / STEP); return; } T.last = ts;
    T.an.getFloatTimeDomainData(T.buf); var sr = T.ctx.sampleRate, D = Math.max(1, Math.round(sr / 12000)), n = Math.floor(T.buf.length / D), x = new Float32Array(n), i, j, s, e = 0;
    for (i = 0; i < n; i++) { s = 0; for (j = 0; j < D; j++) s += T.buf[i * D + j]; x[i] = s / D; e += x[i] * x[i]; }
    /* 얼마나 작은 소리까지 들을지 (2026-12-07 수호: 「마이크 센서가 너무 둔한 것 같아 더 민감하게」): 전에는 크기 0.006 아래를 모두 버렸다.
       이제는 방의 바닥 잡음 크기(T.floor)를 계속 재서 그 2.2배만 넘으면 듣는다(아주 조용한 방이면 0.0012 까지). 잡음뿐인 소리는 높이 재기(YIN)가 스스로 걸러 낸다 */
    var rms = Math.sqrt(e / n); if (!(T.floor > 0)) T.floor = 0.003; T.floor = rms < T.floor ? rms : T.floor + (rms - T.floor) * 0.001; T.rms = rms;
    var f = 0; /* 2026-12-07 수호: 「마이크 감도도 3배로 올려」 — 가장 낮은 문턱 0.0012 → 0.0004, 바닥 잡음의 2.2배 → 1.5배. 마이크 뒤에 거르개(24Hz 아래·1600Hz 위를 깎음)를 달아 잡음을 줄였다 */
    if (rms > Math.max(0.0004, T.floor * 1.5)) f = readAs(x, sr, D);
    /* 줄 소리가 잦아들어 문턱 아래로 내려가도, 조금 전(1초 안)에 읽던 음과 반음 안쪽이면 계속 읽는다 — 선이 끝까지 이어지게 */
    else if (T.lastF && T.quiet < 50 && rms > 0.00008) { f = readAs(x, sr, D); if (f && Math.abs(1200 * Math.log(f / T.lastF) / Math.LN2) > 80) f = 0; }
    /* 튀는 값 거르기: 최근 5번(0.1초)의 가운데값. 한 옥타브씩 튀는 것도 여기서 걸러진다 */
    if (f) { T.recent.push(f); if (T.recent.length > 5) T.recent.shift(); var a = T.recent.slice().sort(function (p, q) { return p - q; }); f = a[Math.floor(a.length / 2)]; } else T.recent = [];
    show(f);
  }
  /* 고른 악기는 기억한다: 다음에 열어도 그대로 (1번·8번 같이) */
  var instBtns = [].slice.call(document.querySelectorAll('#tunerInst button'));
  function goMsg() { return T.inst === 'bass' ? '🎤 베이스 저음부터 높은 C현까지 감지해요. 한 줄씩 튕겨 보세요.' : T.inst === 'gtr' ? '🎤 기타만 들어요. 옆의 베이스 소리는 걸러요. 줄을 하나씩 튕겨 보세요.' : '🎤 마이크가 켜졌어요. 줄을 하나씩 튕겨 보세요. 흰 선이 가운데로 들어와 형광색이 되면 맞는 거예요.'; }
  function setInst(v) {
    T.inst = v === 'bass' || v === 'gtr' ? v : ''; T.recent = []; T.lastF = 0; T.held = null; T.hist = []; T.quiet = 99;
    instBtns.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.inst === T.inst)); });
  }
  try { setInst(localStorage.getItem('gpv.tunerInst')); } catch (e) { setInst(''); }
  instBtns.forEach(function (b) { b.addEventListener('click', function () { setInst(b.dataset.inst); try { localStorage.setItem('gpv.tunerInst', T.inst); } catch (e) {} show(0); if (T.on) msg.textContent = goMsg(); }); });
  /* 입력(마이크) 고르기 (2026-12-15 07:28 수호) — 이 기기의 소리 입력을 늘어놓고, 고르면 그 입력으로 다시 듣는다. 고른 것은 녹음 목록의 「마이크」와 같은 자리(gpv.recMic)에 기억 — 녹음·튜너가 같은 입력을 쓴다.
     「입력: 자동」 = 고르지 않음(전과 같음: 안드로이드는 블루투스 이어폰 마이크 대신 핸드폰 마이크). 입력 이름은 마이크를 허락한 뒤에야 보여서, 마이크가 켜진 뒤와 장치가 바뀔 때 다시 채운다 */
  var selMic = document.getElementById('tunerMic');
  function micList() {
    try { if (!selMic || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
      navigator.mediaDevices.enumerateDevices().then(function (ds) {
        var want = ''; try { want = localStorage.getItem('gpv.recMic') || ''; } catch (e) {}
        var a = ds.filter(function (d) { return d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications' && d.label; });
        selMic.textContent = ''; var o0 = document.createElement('option'); o0.value = ''; o0.textContent = '입력: 자동'; selMic.appendChild(o0);
        a.forEach(function (d) { var o = document.createElement('option'); o.value = d.deviceId; o.textContent = d.label; selMic.appendChild(o); });
        selMic.value = want && a.some(function (d) { return d.deviceId === want; }) ? want : '';
      }).catch(function () {}); } catch (e) {}
  }
  function micOff() {
    T.on = false; cancelAnimationFrame(T.raf); try { if (T.stream) T.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} try { if (T.ctx) T.ctx.close(); } catch (e) {}
    T.stream = null; T.ctx = null; T.an = null;
  }
  if (selMic) { selMic.addEventListener('change', function () { try { if (selMic.value) localStorage.setItem('gpv.recMic', selMic.value); else localStorage.removeItem('gpv.recMic'); } catch (e) {} if (ov.hidden) return; micOff(); start(); });
    try { navigator.mediaDevices.addEventListener('devicechange', function () { if (!ov.hidden) micList(); }); } catch (e) {} }
  function stop() {
    micOff();
    /* 클로드 버전에서 띄운 튜너(#fromclaude)는 닫으면 이 창을 닫아 Claude 로 돌아간다 (2026-12-15 05:47 수호: 「닫기를 한 번 눌렀다고」「한 번 눌렀는데 목록으로 간다고」 — 전에는 깃허브 버전 목록으로 갔다).
       브라우저가 창을 못 닫게 하면 뒤로, 그것도 안 되면 예전처럼 목록 */
    if (ONLY && FROM_CLAUDE) { try { window.close(); } catch (e) { /* 무시 */ } setTimeout(function () { try { if (history.length > 1) history.back(); else location.href = './'; } catch (e) { location.href = './'; } }, 400); return; }
    if (ONLY) { location.href = './'; return; }   // 튜너만 있는 화면에서는 닫으면 프로그램 리스트로
    ov.hidden = true; btn.setAttribute('aria-pressed', 'false');
  }
  function start() {
    ov.hidden = false; btn.setAttribute('aria-pressed', 'true'); T.hist = []; T.recent = []; T.held = null; T.lastF = 0; T.quiet = 99; show(0); micList();
    if (window.__tunerFake) { msg.textContent = ''; T.on = true; return; }   // 시험: 마이크 없이 화면만
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.isSecureContext) { msg.textContent = '이 화면에서는 마이크를 쓸 수 없어요.'; return; }
    /* 마이크가 막힌 화면이면(권한 정책·차단) 바로 알려 준다 (2026-12-07 수호: 「마이크 사용 허가를 안 묻는데?」). 주의: Claude 안에서 늘 막히는 것은 아니다 — 수호: 「클로드 버전도 시작 카운트는 됐잖아」. 이미 허용해 둔 화면은 다시 묻지 않고 바로 켜진다 */
    var blocked = false; try { var fp = document.permissionsPolicy || document.featurePolicy; if (fp && fp.allowsFeature && !fp.allowsFeature('microphone')) blocked = true; } catch (e) {}
    var NOMIC = '이 화면에서는 마이크가 막혀 있어서 튜너를 쓸 수 없어요. Claude 안에서 여는 화면은 마이크 사용이 꺼져 있어요 — 깃허브 주소로 연 프로그램에서는 돼요.';
    /* 클로드 버전에서 마이크가 막혀 있으면 깃허브 버전 튜너를 새 창으로 띄운다 (2026-12-15 05:30 수호: 「클로드 버전에서 1번 프로그램에서 튜너 버튼을 누르면 깃허브 버전으로 띄워주면 안 되나?」)
       — 목록의 8번 튜너와 같은 주소·같은 방식(새 창 링크). 깃허브 버전·내 컴퓨터 주소에서는 하지 않는다. 데스크톱 앱 창은 윈도 마이크가 있어 그대로 */
    var GH_TUNER = 'https://hotuni-cpu.github.io/sooho-program-list/tuner.html#fromclaude';   /* 클로드 버전에서 띄운 튜너 표시 — 닫기를 누르면 목록으로 가지 않고 창을 닫는다 */
    var notGh = !/github\.io$/.test(location.hostname) && !/^(localhost|127\.)/.test(location.hostname);
    var openGh = function () { if (!notGh || window.SoohoNative) return false;
      try { var a = document.createElement('a'); a.href = GH_TUNER; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); } catch (e) { return false; }
      msg.textContent = '여기(Claude 안)는 마이크가 막혀 있어서 깃허브 버전 튜너를 새 창으로 열었어요.'; return true; };
    if (blocked && !window.SoohoWinMic) { if (!openGh()) msg.textContent = NOMIC; return; }   /* winmic.js 가 실린 화면(뷰어)은 아래에서 마이크를 못 켰을 때 본다 */   // 데스크톱 앱 창: 막혀 있어도 윈도 마이크(winmic.js)로 (2026-12-09 수호: 「튜너도 그렇게 고쳐 줘」)
    msg.textContent = '마이크를 켜는 중이에요…'; var t0 = Date.now(); var TL = function (b) { try { window.__soohoRecLog && window.__soohoRecLog('tuner', b); } catch (e) { /* 무시 */ } }; TL('start');
    window.soohoPhoneMic({ echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 }   /* 작은 소리를 기기가 스스로 키우게(autoGainControl) — 소리 크기만 바뀌고 높이는 그대로라 튜너에는 해가 없다 */).then(function (stream) {
      if (ov.hidden) { TL('closed-before-mic'); stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      var AC = window.AudioContext || window.webkitAudioContext, ctx = new AC(), src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser(); an.fftSize = 16384; an.smoothingTimeConstant = 0;
      var hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 24; hp.Q.value = 0.7; lp.type = 'lowpass'; lp.frequency.value = 1600; lp.Q.value = 0.7; src.connect(hp); hp.connect(lp); lp.connect(an);   // 악기 소리 높이(27~1400Hz) 밖의 웅웅·쉬익 잡음을 깎는다
      T.stream = stream; T.ctx = ctx; T.an = an; T.buf = new Float32Array(an.fftSize); T.on = true; T.last = 0; T.floor = 0; TL('ok ' + (Date.now() - t0) + 'ms ' + ((stream.getAudioTracks()[0] || {}).label || '') + ' ctx ' + ctx.state); msg.textContent = goMsg();
      try { if (ctx.state === 'suspended') { ctx.resume(); setTimeout(function () { if (T.ctx === ctx && ctx.state === 'suspended') msg.textContent = '화면을 한 번 눌러 주세요. 그러면 튜너가 소리를 듣기 시작해요.'; }, 700); } } catch (e) {} T.raf = requestAnimationFrame(tick); micList();
    }).catch(function (er) { TL('err ' + (Date.now() - t0) + 'ms ' + ((er && (er.name + ' ' + er.message)) || er)); var showErr = function () { msg.textContent = Date.now() - t0 < 400 && (!er || er.name === 'NotAllowedError' || er.name === 'SecurityError') ? NOMIC + ' 브라우저나 앱의 마이크 권한이 「차단」으로 되어 있는지 봐 주세요.' : '마이크를 켜지 못했어요. 마이크 사용을 허용해 주세요.'; };
      /* 데스크톱 앱 창(윈도 마이크를 쓸 수 있음)이면 그대로 알리고, 아니면(핸드폰·브라우저의 Claude 화면) 깃허브 버전 튜너를 연다 */
      var W = window.SoohoWinMic; if (W && W.available) { W.available().then(function (ok) { if (ok || !openGh()) showErr(); }, function () { if (!openGh()) showErr(); }); return; }
      if (!openGh()) showErr(); });
  }
  window.__tunerShow = show;   // 시험용
  btn.addEventListener('click', function () { if (ov.hidden) start(); else stop(); });
  document.getElementById('tunerClose').addEventListener('click', stop);
  ov.addEventListener('pointerdown', function (e) { if (e.target === ov) { stop(); return; }
    /* 목록에서 바로 열면(#tuner) 누른 적이 없어 소리 장치가 잠들어 있을 수 있다 → 화면을 누르면 깨운다 */
    try { if (T.ctx && T.ctx.state === 'suspended') T.ctx.resume().then(function () { if (T.on) msg.textContent = goMsg(); }); } catch (er) {} });   // 바깥(어두운 곳)을 누르면 닫힘
  /* ESC 로 닫기 (2026-12-24 06:19 수호: 「튜너 ESC 키로 닫기」) — 8번 튜너·새 창으로 띄운 튜너도 「닫기」와 똑같이. 튜너만 닫고 뒤 화면의 고른 것·전체화면은 그대로 둔다 */
  window.addEventListener('keydown', function (e) { if (e.key !== 'Escape' || e.isComposing || ov.hidden) return; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) stop(); }, true);
  window.addEventListener('resize', function () { if (!ov.hidden) draw(); });
  /* 프로그램 리스트의 「튜너」로 들어오면(주소 끝 #tuner) 바로 튜너를 연다 (2026-12-07 수호: 「수호의 프로그램 리스트에 넣어줘」) */
  if (ONLY) { document.getElementById('tunerClose').textContent = '✕ 닫기';   /* 2026-12-15 05:52 수호: 「목록으로를 닫기로 바꿔줘」 */ start(); }
  else if (/(^#|&)tuner\b/.test(location.hash)) { var openTuner = function () { if (ov.hidden) start(); }; if (document.readyState === 'complete') openTuner(); else window.addEventListener('load', openTuner, { once: true }); }
})();
