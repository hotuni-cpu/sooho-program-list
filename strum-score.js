// 코드 운지와 빗금 리듬을 연결한다. 그림은 마디 안의 코드 변경 위치를 찾을 때만 쓴다.
(function (root) {
  'use strict';
  const tuning = [40, 45, 50, 55, 59, 64];
  function readPage(canvas) {
    const data = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
    const lines = root.StrumRhythm.read(data);
    if (!lines.length) return null;
    const diagrams = root.StrumDiagrams.read(data);
    if (!diagrams.length) return null;
    return place(lines,diagrams);
  }
  function place(lines,diagrams) {
    // 각 운지표는 바로 아래 단에만 배정. 줄 맨 왼쪽은 박자표·도돌이표만큼 비어 있을 수 있다.
    const out = [];
    let prevBottom = -1;
    for (const line of lines) {
      const marks = diagrams.filter(d=>d.top>prevBottom && d.bottom<=line.top &&
        d.right>=line.left && d.left<=line.right).sort((a,b)=>a.left-b.left);
      prevBottom = line.bottom;
      const slots = [];
      for (const source of line.bars) {
        const beats = source.beats.map(b=>({...b}));
        if (!beats.length || beats.some(b=>![1,2,3,4,6,8,12,16].includes(b.units)) ||
            beats.reduce((total,b)=>total+b.units,0)!==16) return null;
        out.push({beats,repeatStart:!!line.repeatStart && source===line.bars[0],
          repeatEnd:line.repeatEnd && source===line.bars.at(-1) ? 2 : 0});
        slots.push(...beats);
      }
      if (!slots.length) return null;
      for (const mark of marks) {
        const frets = mark.frets;
        if (!Array.isArray(frets) || frets.length!==6 || frets.filter(n=>n>=0).length<2 ||
            frets.some(n=>!Number.isInteger(n)||n < -1||n>24)) return null;
        // 왼쪽에 맞춰 그린 운지표는 폭이 두 음보다 길 수 있다. 마디 안에서 시작점이 가장 가까운 빗금을 쓴다.
        const x = mark.left, center = (x+mark.right)/2;
        const bar = line.bars.find(b=>center>=b.left && center<b.right);
        const near = bar ? slots.filter(b=>b.x>=bar.left && b.x<bar.right) : slots;
        if (!near.length) return null;
        const hit = near.reduce((a,b)=>Math.abs(x-a.x)<=Math.abs(x-b.x)?a:b);
        if (hit.diagram || hit.tieDest) return null;
        hit.diagram = {frets:frets.slice(), name:mark.name || frets.map(f=>f<0?'x':f).join('-')};
      }
    }
    return out.length ? out : null;
  }
  function build(pages, title, bpm=90) {
    const bars = [], changes = [];
    let chord, prev, strikes = 0;
    for (const page of pages) for (const source of page) {
      const bar = {repeatStart:source.repeatStart,repeatEnd:source.repeatEnd,beats:[]};
      for (const b of source.beats) {
        if (b.diagram) { chord=b.diagram; changes.push(chord.name); }
        if (!chord || (b.tieDest && (!prev || b.diagram))) return null;
        const beat = {units:b.units,notes:[]};
        if (b.diagram) beat.diagram = chord;
        if (b.tieDest) prev.notes.forEach(n=>n.tieOrigin=true);
        else {
          if (b.stroke==='down'||b.stroke==='up') beat.stroke=b.stroke;
          strikes++;
        }
        chord.frets.forEach((fret,string)=>{
          if (fret<0) return;
          const n={string,fret,pitch:tuning[string]+fret};
          if (b.tieDest) n.tieDest=true;
          beat.notes.push(n);
        });
        bar.beats.push(beat); prev=beat;
      }
      bars.push(bar);
    }
    if (!strikes) return null;
    return {tab:{title,bpm,instrument:'acoustic',tuning:tuning.slice(),timeSig:[4,4],bars},
      summary:'기타 스트로크 '+bars.length+'마디 · 운지표 '+changes.length+'개 · '+bpm+' BPM'};
  }
  const api = {readPage,place,build};
  if (typeof module!=='undefined') module.exports=api;
  root.StrumScore=api;
})(typeof window!=='undefined' ? window : globalThis);
