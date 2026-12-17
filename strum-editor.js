// 수정 패드에서만 불러온다. 그립 배열은 6번 줄부터, alphaTab.Chord.strings는 1번 줄부터다.
(function(root) {
  'use strict';
  const grips = {
    C:'x32010', Cmaj7:'x32000', C7:'x32310', D:'xx0232', Dm:'xx0231', D7:'xx0212',
    E:'022100', Em:'022000', E7:'020100', F:'133211', G:'320003', G7:'320001',
    A:'x02220', Am:'x02210', A7:'x02020', Bm:'x24432', B7:'x21202', Bb:'x13331'
  };
  function notes(AT,bt,frets,tied) {
    for (const note of [...bt.notes]) bt.removeNote(note);
    bt.isEmpty=false;
    frets.forEach((fret,i)=>{
      if (fret<0) return;
      const n=new AT.model.Note();
      n.string=i+1; n.fret=fret; n.isTieDestination=tied;
      bt.addNote(n);
    });
  }
  function direction(AT,bt,stroke) {
    const T=AT.model.BrushType;
    bt.brushType=stroke==='down'?T.BrushDown:stroke==='up'?T.BrushUp:T.None;
    bt.brushDuration=bt.brushType ? 60 : 0;
  }
  function newDiagram(AT,bt,name,frets) {
    const staff=bt.voice.bar.staff, chord=new AT.model.Chord();
    if (!staff.chords?.size || [...staff.chords.values()].every(c=>c.strings.length===6)) {
      staff.track.score.stylesheet.globalDisplayChordDiagramsInScore=true;
      staff.track.score.stylesheet.globalDisplayChordDiagramsOnTop=false;
    }
    chord.strings=frets.slice().reverse(); chord.name=name;
    chord.firstFret=Math.max(...frets)>5 ? Math.min(...frets.filter(f=>f>0)) : 1;
    chord.showFingering=false;
    //  같은 코드를 공유하던 다른 마디에 수정이 번지지 않게 한다.
    for (const [key,old] of staff.chords || []) {
      if (old.uniqueId===chord.uniqueId && old.showDiagram && old.showName) {bt.chordId=key;return;}
    }
    let id=String(staff.chords?.size || 0);
    while (staff.hasChord(id)) id=String(+id+1);
    staff.addChord(id,chord); bt.chordId=id;
  }
  function plan(bt,scope) {
    if (scope==='label') return [];
    if (bt.notes.some(n=>n.isTieDestination)) throw Error('붙임줄이 시작되는 앞 음을 선택해 주세요.');
    const list=bt.voice.beats, targets=[bt];
    for (let i=bt.index+1;i<list.length;i++) {
      const b=list[i];
      if (b.chordId!=null || b.text || b.graceType) break;
      if (scope==='one' && !(b.notes.length && b.notes.every(n=>n.isTieDestination))) break;
      if (b.isRest || b.isEmpty) { if (scope==='one') break; continue; }
      targets.push(b);
    }
    const set=new Set(targets);
    if (targets.some(b=>b.notes.some(n=>n.tieDestination && !set.has(n.tieDestination.beat) ||
      n.isTieDestination && n.tieOrigin && !set.has(n.tieOrigin.beat))))
      throw Error('선택 범위 밖으로 붙임줄이 이어집니다. 운지표만 바꿀 수 있어요.');
    return targets;
  }
  function open(AT,bt,api,commit) {
    if (document.getElementById('strumEditor')) return;
    const st=bt.voice.bar.staff;
    const shape=bt.chord, standard=String(st.tuning)==='64,59,55,50,45,40';
    const nameOf=f=>standard ? root.StrumDiagrams.nameOf(f) : '';
    const title=(shape?.name || bt.text || '').trim();
    let frets=shape?.strings.length===6 ? shape.strings.slice().reverse() :
      Array.from({length:6},(_,i)=>{const n=bt.getNoteOnString(i+1);return n&&!n.isDead?n.fret:-1;});
    if (standard && Object.hasOwn(grips,title) && frets.filter(f=>f>=0).length<2) frets=decode(title);
    function decode(n) { return [...grips[n]].map(f=>f==='x'?-1:+f); }
    const dlg=document.createElement('dialog'); dlg.id='strumEditor'; dlg.setAttribute('aria-labelledby','strumTitle');
    dlg.innerHTML=`<style>
#strumEditor{width:min(380px,96vw);box-sizing:border-box;max-height:95dvh;overflow:auto;padding:16px;margin:auto;background:#fff;color:#14253e;border:1px solid #d5dfea;border-radius:17px;box-shadow:0 12px 48px #18294244;font:15px/1.4 system-ui,sans-serif;touch-action:manipulation}
#strumEditor::backdrop{background:#0c1e345e}
#strumEditor *{box-sizing:border-box}
#strumEditor .row{display:flex;gap:8px;align-items:center;margin:8px 0;flex-wrap:wrap}
#strumEditor button,#strumEditor select,#strumEditor input{border:1px solid #bdcce0;background:#f4f8fc;color:#1e3656;min-height:38px;border-radius:9px;padding:5px 10px;font:600 15px system-ui,sans-serif;min-width:0;cursor:pointer}
#strumEditor input{background:#fff;user-select:text;cursor:text;font-size:18px}
#strumEditor button:hover{background:#e6efff}
#strumEditor button:focus-visible{outline:2px solid #1c65d7}
#strumEditor .wide{flex:1}
#strumEditor button.go{background:#125fca;color:#fff;border-color:#125fca}
#strumEditor .board{display:grid;grid-template-columns:24px repeat(6,1fr);text-align:center;align-items:center;max-width:322px;margin:auto}
#strumEditor .board button{position:relative;min-height:0;height:35px;background:transparent;padding:0;border:0;border-radius:0;font-size:15px}
#strumEditor .board .f{background:linear-gradient(90deg,transparent 48%,#71849b 48% 52%,transparent 52%);border-bottom:1px solid #778ca7}
#strumEditor .board .nut{border-top:3px solid #25384e}
#strumEditor .board .f:hover{background-color:#dfeeff}
#strumEditor .board .f[aria-pressed=true]::after{display:block;margin:auto;content:'';width:21px;height:21px;background:#1364ce;border-radius:50%}
#strumEditor small{color:#49617f;font-size:13px}
#strumEditor [role=alert]{color:#a7340b;font-size:14px}
#strumEditor .top{display:flex;justify-content:space-between;align-items:center;font-size:18px}
#strumEditor .mini{color:#4e6683;font:600 12px system-ui}
</style>
<div class="top"><strong id="strumTitle">코드 운지표</strong><small id="strumBar"></small></div>
<div class="row"><input id="strumName" class="wide" aria-label="코드 이름" maxlength="36" placeholder="코드 이름" autocomplete="off"><select id="strumPreset" aria-label="기본 운지"><option value="">기본 운지</option></select></div>
<div class="board"></div>
<div class="row"><small class="wide">○ 개방현 · × 치지 않는 줄</small><button id="strumBack" aria-label="낮은 프렛">−</button><button id="strumNext" aria-label="높은 프렛">＋</button></div>
<div class="row"><label for="strumDir">첫 스트로크</label><select id="strumDir" class="wide"><option value="down">↓ 다운</option><option value="up">↑ 업</option><option value="">동시에</option></select><button id="strumHear">들어보기</button></div>
<div class="row"><label for="strumScope">적용 범위</label><select class="wide" id="strumScope"><option value="one">선택한 음과 붙임줄</option><option value="bar">마디 안 다음 코드 전까지</option><option value="label">운지표만 표시</option></select></div>
<div role="alert"></div>
<div class="row"><button id="strumCancel">취소</button><button id="strumApply" class="wide go">적용</button></div>`;
    const q=s=>dlg.querySelector(s), input=q('#strumName'), preset=q('#strumPreset'), board=q('.board');
    const dir=q('#strumDir'), scope=q('#strumScope'), error=q('[role=alert]');
    q('#strumBar').textContent=(bt.voice.bar.index+1)+'마디 · '+(bt.index+1)+'번째 음';
    input.value=title || nameOf(frets);
    let customName=false;
    input.oninput=()=>{ customName=!!input.value.trim(); preset.value=''; };
    let first=Math.max(1,Math.min(20,Math.max(...frets)-4));
    const count=st.tuning.length;
    const T=AT.model.BrushType;
    dir.value=bt.brushType===T.BrushUp?'up':bt.brushType===T.BrushDown?'down':'';
    if (bt.notes.some(n=>n.isTieDestination)) scope.value='label';
    else if (shape && dir.value && bt.voice.beats.some(b=>b!==bt&&b.brushType)) scope.value='bar';
    scope.onchange=()=>{dir.disabled=scope.value==='label';};scope.onchange();
    if (standard) for (const n of Object.keys(grips)) preset.add(new Option(n,n));
    else preset.hidden=true;
    const make=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;board.appendChild(e);return e;};
    function draw() {
      error.textContent=''; board.replaceChildren();make('span','');
      for (let i=0;i<count;i++) make('span',(6-i)+'번').className='mini';
      for (let k=0;k<=5;k++) {
        const f=k?first+k-1:0;
        make('span',f||'').className='mini';
        frets.forEach((v,i)=>{
          const b=make('button',k?'':v<0?'×':v===0?'○':String(v));
          b.dataset.string=String(6-i);b.dataset.fret=String(f);
          b.setAttribute('aria-label',(6-i)+'번 줄 '+(k?f+'프렛':'개방 또는 뮤트'));
          if (k) { b.className='f'+(k===1?' nut':''); b.setAttribute('aria-pressed',String(f===v)); }
          b.onclick=()=>{
            frets[i]=k ? (v===f?0:f) : v===0?-1:0;
            if (!customName) input.value=nameOf(frets);
            preset.value='';draw();
            board.querySelectorAll('button')[k*count+i].focus({preventScroll:true});
          };
        });
      }
      q('#strumBack').disabled=first===1;q('#strumNext').disabled=first===20;
    }
    preset.onchange=()=>{if(preset.value){customName=false;input.value=preset.value;frets=decode(preset.value);first=1;draw();}};
    q('#strumBack').onclick=()=>{first--;draw();};
    q('#strumNext').onclick=()=>{first++;draw();};
    function valid() {
      if (frets.every(v=>v<0)) throw Error('소리 낼 줄을 한 개 이상 선택해 주세요.');
      const low=Math.min(...frets.filter(f=>f>0));
      if (Math.max(...frets)-low>4) throw Error('누르는 프렛은 다섯 칸 안에 놓아 주세요.');
    }
    q('#strumHear').onclick=()=>{
      try {
        valid();
        if (!api.player?.isReadyForPlayback) throw Error('악기 소리가 준비되면 다시 눌러 주세요.');
        const sample=new AT.model.Beat();sample.voice=bt.voice;sample.duration=4;sample.playbackDuration=960;
        notes(AT,sample,frets,false); direction(AT,sample,dir.value);
        api.playBeat(sample);error.textContent='';
      } catch(e) {error.textContent=e.message;}
    };
    q('#strumApply').onclick=()=>{
      try {
        valid();
        const name=input.value.trim().replace(/♭/g,'b').replace(/♯/g,'#');
        if (!name) throw Error('코드 이름을 적어 주세요.');
        const targets=plan(bt,scope.value);
        const ok=commit(()=>{
          newDiagram(AT,bt,name,frets);
          if (bt.text===shape?.name || (!shape && /^[A-G][#b♯♭]?(?:maj|min|m|dim|aug|sus|add)?[0-9]*(?:\/[A-G][#b♯♭]?)?$/.test(title))) bt.text=null;
          for (const b of targets) {
            const tied=b.notes.length>0 && b.notes.every(n=>n.isTieDestination);
            notes(AT,b,frets,tied);
            if (b===bt || tied) direction(AT,b,tied?'':dir.value);
          }
        });
        if (ok) dlg.close(); else error.textContent='악보의 선택 위치를 확인해 주세요.';
      } catch(e) {error.textContent=e.message;}
    };
    q('#strumCancel').onclick=()=>dlg.close();
    dlg.addEventListener('keydown',e=>e.stopPropagation());
    dlg.addEventListener('close',()=>dlg.remove(),{once:true});
    draw();document.body.appendChild(dlg);dlg.showModal();
  }
  root.StrumEditor={open};
})(window);
