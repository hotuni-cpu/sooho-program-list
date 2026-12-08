/* 윈도 마이크 (공용) — 2026-12-09 수호: 「ffmpeg 말고 직접 마이크」 → 「그럼 이제 튜너도 그렇게 고쳐 줘」
   Claude 데스크톱 앱 창은 마이크를 막는다(getUserMedia NotAllowedError, 계정에 마이크 기능이 안 열려 있음).
   그래서 윈도에 원래 있는 녹음 기능(winmm)을 부르는 작은 프로그램 rec-win.cs 를 윈도의 C# 컴파일러(csc.exe)로 한 번 만들어
   (%LOCALAPPDATA%\sooho-rec\soohorec<VER>.exe) 쓴다.
   - SoohoWinMic.ensureExe(dk) : 녹음기 exe 경로(없으면 만든다)
   - SoohoWinMic.devices(dk)   : [{ i, name }] (「커뮤니케이션」 장치 뺌, 이름은 윈도가 31글자로 자름)
   - SoohoWinMic.pick(list)    : 고른 장치(gpv.recFfDev) → 「MAIN L/R」 → 첫 장치
   - SoohoWinMic.liveStream()  : 그 장치의 실시간 소리를 MediaStream 으로(24kHz 모노) — 튜너·마이크 커서가 getUserMedia 처럼 쓴다
   - SoohoWinMic.install()     : navigator.mediaDevices.getUserMedia 가 막히면(데스크톱 앱 창) 오디오 요청을 윈도 마이크로 바꿔 준다
   녹음기를 고치면 rec-win.cs 를 고치고 VER 를 올린다(새 exe 를 만든다). */
(function () {
  'use strict';
  var VER = 3;
  var desk = null;
  function getDesk() {
    if (desk) return desk;
    desk = (async function () { try { if (!(window.claude && window.claude.use)) return null; var d = await window.claude.use('desktop'); return d && d.fs ? d : null; } catch (e) { return null; } })();
    return desk;
  }
  async function deskFs() {
    var d = await getDesk(); if (!d) return null;
    try { var st = await d.permissions.state('full-access'); if (st !== 'granted') st = (await d.permissions.request(['full-access']))['full-access']; if (st !== 'granted') return null; } catch (e) { return null; }
    return d;
  }
  var exeP = null;
  function ensureExe(dk, onBusy) {
    if (exeP) return exeP;
    exeP = (async function () {
      var home = await dk.os.homedir(), dirW = home + '\\AppData\\Local\\sooho-rec', exe = dirW + '\\soohorec' + VER + '.exe';
      try { if (await dk.fs.exists(exe)) return exe; } catch (e) { /* 아래 */ }
      var src = ''; try { var r = await fetch('rec-win.cs?v=' + VER, { cache: 'no-store' }); if (r.ok) src = await r.text(); } catch (e) { src = ''; }
      if (!/class SoohoRec/.test(src)) throw new Error('녹음기 소스(rec-win.cs)를 받지 못했어요');
      var cs = dirW + '\\soohorec' + VER + '.cs';
      await dk.fs.mkdir(dirW, { recursive: true }); await dk.fs.writeFile(cs, src, 'utf8');
      if (onBusy) onBusy('🎙 윈도 녹음기를 준비하는 중… (처음 한 번, 몇 초)');
      try {
        var fws = ['Framework64', 'Framework'];
        for (var k = 0; k < fws.length; k++) {
          var csc = 'C:\\Windows\\Microsoft.NET\\' + fws[k] + '\\v4.0.30319\\csc.exe';
          try { var rr = await dk.childProcess.exec('"' + csc + '" /nologo /optimize /out:"' + exe + '" "' + cs + '"', { timeout: 90000 }); if (await dk.fs.exists(exe)) return exe; console.warn('csc', fws[k], rr && rr.stdout, rr && rr.stderr); } catch (e) { console.warn('csc', fws[k], e); }
        }
      } finally { if (onBusy) onBusy(''); }
      throw new Error('윈도 녹음기를 만들지 못했어요(csc)');
    })();
    exeP.catch(function () { exeP = null; });
    return exeP;
  }
  async function devices(dk, exe) {
    var r = await dk.childProcess.exec('"' + exe + '" list', { timeout: 15000 }), out = (r && r.stdout) || '', all = [];
    out.split(/\r?\n/).forEach(function (l) { var m = /^D\t(\d+)\t(.*)$/.exec(l); if (m) all.push({ i: +m[1], name: m[2].trim() }); });
    return all.filter(function (d) { return !/^커뮤니케이션|^Communications/i.test(d.name); });
  }
  function pick(list) {
    var want = ''; try { want = localStorage.getItem('gpv.recFfDev') || ''; } catch (e) { want = ''; }
    return list.find(function (d) { return d.name === want; }) || list.find(function (d) { return want && (want.indexOf(d.name) === 0 || d.name.indexOf(want) === 0); }) || list.find(function (d) { return /MAIN\s*L\/R/i.test(d.name); }) || list[0] || null;
  }
  /* 실시간 소리: 녹음기 live 모드가 0.01초마다 보내는 24kHz 모노 조각을 Web Audio 로 이어 틀어 MediaStream 을 만든다(지연 약 0.1초) */
  async function liveStream(onBusy) {
    var dk = await deskFs(); if (!dk) throw Object.assign(new Error('데스크톱 앱의 「전체 권한」이 없어요'), { name: 'NotAllowedError' });
    var exe = await ensureExe(dk, onBusy), list = await devices(dk, exe), dev = pick(list);
    if (!dev) throw Object.assign(new Error('녹음할 입력 장치를 찾지 못했어요'), { name: 'NotFoundError' });
    var AC = window.AudioContext || window.webkitAudioContext, ctx = new AC(), dst = ctx.createMediaStreamDestination(), SR = 24000;
    var cp = dk.childProcess.spawn(exe, ['live', String(dev.i)]), buf = '', next = 0, pend = [], pendN = 0, dead = false;
    var flush = function () {
      if (!pendN) return; var ab = ctx.createBuffer(1, pendN, SR), ch = ab.getChannelData(0), o = 0;
      pend.forEach(function (a) { ch.set(a, o); o += a.length; }); pend = []; pendN = 0;
      var s = ctx.createBufferSource(); s.buffer = ab; s.connect(dst);
      var now = ctx.currentTime; if (next < now + 0.03 || next > now + 0.4) next = now + 0.06;   // 밀리거나 너무 앞서면 다시 맞춘다
      s.start(next); next += ab.duration;
    };
    var ready = new Promise(function (res, rej) {
      cp.stdout.on('data', function (chk) {
        buf += String(chk); var k;
        while ((k = buf.indexOf('\n')) >= 0) {
          var l = buf.slice(0, k).replace(/\r$/, ''); buf = buf.slice(k + 1);
          if (l.charCodeAt(0) === 80 && l.charCodeAt(1) === 9) {   // 「P\t」
            var bin = atob(l.slice(2)), n = bin.length >> 1, f = new Float32Array(n);
            for (var j = 0; j < n; j++) { var v = bin.charCodeAt(2 * j) | (bin.charCodeAt(2 * j + 1) << 8); if (v > 32767) v -= 65536; f[j] = v / 32768; }
            pend.push(f); pendN += n; if (pendN >= 960) flush();   // 0.04초씩 모아 튼다
          } else if (l === 'READY') res();
          else if (/^E\t/.test(l)) rej(new Error('윈도 마이크를 열지 못했어요 (' + l.slice(2) + ')'));
        }
      });
      cp.on('error', rej); cp.on('exit', function (code) { dead = true; rej(new Error('윈도 녹음기가 끝났어요 (' + code + ')')); });
      setTimeout(function () { rej(new Error('윈도 녹음기가 응답하지 않아요')); }, 15000);
    });
    var kill = function () { if (dead) return; dead = true; try { cp.stdin.write('x\n').catch(function () {}); } catch (e) { /* 무시 */ } setTimeout(function () { try { cp.kill().catch(function () {}); } catch (e) { /* 무시 */ } }, 1500); try { ctx.close(); } catch (e) { /* 무시 */ } };
    try { await ready; } catch (e) { kill(); throw e; }
    var wake = function () { try { if (ctx.state === 'suspended') ctx.resume(); } catch (e) { /* 무시 */ } };
    wake(); document.addEventListener('pointerdown', wake, true);
    var st = dst.stream; st.getAudioTracks().forEach(function (t) { var o = t.stop.bind(t); t.stop = function () { o(); kill(); document.removeEventListener('pointerdown', wake, true); }; });
    st.__soohoWin = { device: dev.name };
    window.addEventListener('pagehide', kill);
    return st;
  }
  var installed = false;
  function install() {
    if (installed || !navigator.mediaDevices) return; installed = true;
    var orig = navigator.mediaDevices.getUserMedia ? navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices) : null; window.SoohoWinMic.origGUM = orig;   // 녹음(뷰어)은 원래 것을 쓴다 — 녹음은 wav 로 직접 받는 길이 따로 있다
    navigator.mediaDevices.getUserMedia = async function (c) {
      var wantA = c && c.audio && !c.video;
      if (orig) { try { return await orig(c); } catch (e) { if (!wantA || !(e && (e.name === 'NotAllowedError' || e.name === 'SecurityError'))) throw e; if (!(await getDesk())) throw e; } }
      else if (!wantA || !(await getDesk())) throw Object.assign(new Error('마이크를 쓸 수 없어요'), { name: 'NotAllowedError' });
      return liveStream();
    };
  }
  window.SoohoWinMic = { VER: VER, desk: getDesk, deskFs: deskFs, ensureExe: ensureExe, devices: devices, pick: pick, liveStream: liveStream, install: install, available: async function () { return !!(await getDesk()); } };
  install();
})();
