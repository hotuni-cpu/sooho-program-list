/* 악기별 소리(줄기)를 mp3 로 바꾸는 일을 화면과 따로 한다 — 바꾸는 동안 악보·커서가 멈추지 않게 (2026-12-04)
   받는 것: { id, pcm: Int16Array(스테레오, 번갈아), sr }  돌려주는 것: { id, parts: [Uint8Array…] } 또는 { id, err } */
importScripts('lame.min.js');
self.onmessage = e => {
  const { id, pcm, sr, kbps } = e.data || {};   // kbps: 5번 수호 뮤직만 악기마다 다르게 준다. 없으면 전과 같은 128
  try {
    const n = pcm.length >> 1, L = new Int16Array(n), R = new Int16Array(n);
    for (let i = 0; i < n; i++) { L[i] = pcm[i * 2]; R[i] = pcm[i * 2 + 1]; }
    const enc = new lamejs.Mp3Encoder(2, sr || 44100, kbps || 128), parts = [], B = 1152;
    for (let i = 0; i < n; i += B) { const b = enc.encodeBuffer(L.subarray(i, i + B), R.subarray(i, i + B)); if (b.length) parts.push(new Uint8Array(b)); }
    const f = enc.flush(); if (f.length) parts.push(new Uint8Array(f));
    self.postMessage({ id, parts }, parts.map(p => p.buffer));
  } catch (err) { self.postMessage({ id, err: String((err && err.message) || err) }); }
};
