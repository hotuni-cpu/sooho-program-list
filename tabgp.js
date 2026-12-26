/* 공용 기타프로(.gp, Guitar Pro 7/8) 파일 엔진 — 수호의 프로그램 1·2·3번이 함께 쓴다.
 * 타브 자료 형식 (2번 MP3 타브 변환기와 같은 형식):
 *   { title, artist, bpm, timeSig:[4,4], tuning:[40,45,50,55,59,64](낮은 줄→높은 줄 MIDI 음높이), capo, instrument:'acoustic',
 *     bars:[{ beats:[{ units(16분음표=1, 4분=4, 온음표=16; 1·2·3·4·6·8·12·16만), notes:[{string(0=가장 낮은 줄), fret, pitch}], chord? }] }] }
 *   마디의 repeatStart:true, repeatEnd:2는 되돌이 시작과 총 연주 횟수.
 *   박의 diagram:{name:'C',frets:[-1,3,2,0,1,0]}은 낮은 줄부터 -1 뮤트, 0 개방현. stroke:'down' 또는 'up'은 실제 치는 박에만 준다.
 * TabGP.writeGp(tab, {instrumentInfo, tabber}) -> Uint8Array (.gp 파일 내용)
 * TabGP.save(bytes, 파일이름) -> 내려받기
 * 2026-11-29: 2번 프로그램 안에 있던 쓰기 코드를 옮겨 와 공용으로 만듦 (Claude). */
(function (root) {
  'use strict';
  const GUITAR_TUNINGS = [['표준 (E A D G B E)', [40, 45, 50, 55, 59, 64]]];
  const INSTRUMENTS = {
    acoustic: { name: '어쿠스틱 기타', family: 'guitar', program: 25, set: ['Steel Guitar', 'steelGuitar'], icon: 1, clef: 'G2', octave: -1, tInst: 'Guitar', maxFret: 20, tunings: GUITAR_TUNINGS },
    electric: { name: '일렉 기타', family: 'guitar', program: 27, set: ['Electric Guitar', 'electricGuitar'], icon: 4, clef: 'G2', octave: -1, tInst: 'Guitar', maxFret: 22, tunings: GUITAR_TUNINGS },
    classical: { name: '클래식 기타', family: 'guitar', program: 24, set: ['Nylon Guitar', 'nylonGuitar'], icon: 23, clef: 'G2', octave: -1, tInst: 'Guitar', maxFret: 19, tunings: GUITAR_TUNINGS },
    bass4: { name: '베이스 (4현)', family: 'bass', program: 33, set: ['Electric Bass', 'electricBass'], icon: 5, clef: 'F4', octave: -1, tInst: 'Bass', maxFret: 20, tunings: [['표준 (E A D G)', [28, 33, 38, 43]]] }
  };
  const pianoStaff = p => (p >= 60 ? 0 : 1);

  const NOTE_VALUES = { 16: ['Whole', 0], 12: ['Half', 1], 8: ['Half', 0], 6: ['Quarter', 1],
    4: ['Quarter', 0], 3: ['Eighth', 1], 2: ['Eighth', 0], 1: ['16th', 0], 0.5: ['32nd', 0] };
  const STEPS = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B'];
  const ACCS = ['', '#', '', '#', '', '', '#', '', '#', '', '#', ''];
  const cdata = s => '<![CDATA[' + String(s).split(']]>').join(']]]]><![CDATA[>') + ']]>';
  const pitchXml = (name, m) =>
    `<Property name="${name}"><Pitch><Step>${STEPS[m % 12]}</Step><Accidental>${ACCS[m % 12]}</Accidental><Octave>${Math.floor(m / 12)}</Octave></Pitch></Property>`;

  // GPIF의 줄 번호는 입력과 같이 가장 굵은 줄이 0이다. 뮤트한 줄은 Fret을 쓰지 않는다.
  function diagramXml(id, name, frets) {
    const label = name.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const high = Math.max(...frets), base = high > 5 && !frets.includes(0) ? Math.min(...frets.filter(f => f > 0)) - 1 : 0;
    const positions = frets.map((f, s) => f < 0 ? '' : `<Fret string="${s}" fret="${f - base}"/>`).join('');
    const flags = ['ShowName', 'ShowDiagram', 'ShowFingering'].map(p => `<Property name="${p}" type="bool" value="${p !== 'ShowFingering'}"/>`).join('');
    // 코드의 구성음이 분명한 경우에만 이름 외에 화음 정보도 넣는다.
    const m = /^([A-G])([#b]?)(m|maj)?(7)?(?:\/([A-G])([#b]?))?$/.exec(name);
    let harmony = '';
    if (m) {
      const key = (tag, step, acc) => `<${tag} step="${step}" accidental="${acc === '#' ? 'Sharp' : acc === 'b' ? 'Flat' : 'Natural'}"/>`;
      const degree = (interval, alteration) => `<Degree interval="${interval}" alteration="${alteration}" omitted="false"/>`;
      harmony = '<Chord>' + key('KeyNote', m[1], m[2]) + key('BassNote', m[5] || m[1], m[6] ?? m[2]) +
        degree('Third', m[3] === 'm' ? 'Minor' : 'Major') + degree('Fifth', 'Perfect') +
        (m[4] ? degree('Seventh', m[3] === 'maj' ? 'Major' : 'Minor') : '') + '</Chord>';
    }
    return `<Item id="${id}" name="${label}"><Diagram stringCount="${frets.length}" fretCount="${Math.max(5, high - base)}" baseFret="${base}" barStates="${frets.map(() => 1).join(' ')}">` +
      positions + '<Fingering/>' + flags + harmony + '</Diagram></Item>';
  }

  function brushXml(beat) {
    const direction = beat.stroke === 'down' ? 'Down' : beat.stroke === 'up' ? 'Up' : '';
    if (!direction || !beat.notes.some(n => !beat.tieDest && !n.tieDest)) return '';
    // GP8은 방향과 줄을 훑는 전체 시간(4분음표 960틱)을 따로 저장한다.
    return `<Properties><Property name="Brush"><Direction>${direction}</Direction></Property></Properties>` +
      '<XProperties><XProperty id="687935489"><Int>60</Int></XProperty></XProperties>';
  }

  function legatoXml(beat) {
    return beat.legatoOrigin || beat.legatoDest
      ? `<Legato origin="${!!beat.legatoOrigin}" destination="${!!beat.legatoDest}"/>` : '';
  }

  function buildGpif(tab, opt) {
    opt = opt || {};
    const o = [];
    const w = s => o.push(s);
    const tuning = tab.tuning;
    const ins = opt.instrumentInfo || INSTRUMENTS[tab.instrument] || INSTRUMENTS.acoustic;
    const diagrams = new Map(), chordIds = new Map();
    let gp8 = false;
    for (const bar of tab.bars) {
      if (bar.repeatStart || bar.repeatEnd) gp8 = true;
      if (ins.family === 'piano') continue;
      for (const beat of bar.beats) {
        if (beat.stroke === 'down' || beat.stroke === 'up') gp8 = true;
        if (!beat.diagram) continue;
        const { name, frets } = beat.diagram;
        if (typeof name !== 'string' || !name.trim() || !Array.isArray(frets) || frets.length !== tuning.length ||
            !frets.every(f => Number.isInteger(f) && f >= -1)) throw new Error('코드 이름과 각 줄의 프렛을 확인해 주세요.');
        const key = JSON.stringify([name, frets]);
        if (!diagrams.has(key)) diagrams.set(key, {id: diagrams.size, name, frets});
        chordIds.set(beat, diagrams.get(key).id);
        gp8 = true;
      }
    }
    w('<?xml version="1.0" encoding="utf-8"?>');
    w('<GPIF>');
    w(gp8 ? '<GPVersion>8.1.3</GPVersion>' : '<GPVersion>7</GPVersion>');
    w(gp8 ? '<GPRevision required="12024" recommended="13000">13007</GPRevision>' : '<GPRevision required="12021" recommended="12023">12025</GPRevision>');
    w(`<Encoding><EncodingDescription>GP${gp8 ? 8 : 7}</EncodingDescription></Encoding>`);
    w('<Score>');
    w(`<Title>${cdata(tab.title)}</Title>`);
    for (const t of ['SubTitle', 'Artist', 'Album', 'Words', 'Music', 'WordsAndMusic', 'Copyright']) w(`<${t}>${cdata(t === 'Artist' ? (tab.artist || '') : '')}</${t}>`);
    w(`<Tabber>${cdata(opt.tabber || tab.tabber || '수호의 프로그램 (자동 채보)')}</Tabber><Instructions>${cdata('')}</Instructions><Notices>${cdata('')}</Notices>`);
    for (const t of ['FirstPageHeader', 'FirstPageFooter', 'PageHeader', 'PageFooter']) w(`<${t}>${cdata('')}</${t}>`);
    const per = Math.max(1, Math.min(16, tab.barsPerLine || 4));
    /* 원본 악보의 줄바꿈(줄마다 마디 수)이 있으면 그대로 기록 — 1번 뷰어 「한 줄에 마디: 원본대로」 (2026-12-01 수호) */
    const sysOk = Array.isArray(tab.systems) && tab.systems.length && tab.systems.every(n => n >= 1 && n <= 16) && tab.systems.reduce((a, b) => a + b, 0) === (tab.bars || []).length;
    const layout = sysOk ? tab.systems.join(' ') : String(per);
    w(`<ScoreSystemsDefaultLayout>${per}</ScoreSystemsDefaultLayout><ScoreSystemsLayout>${layout}</ScoreSystemsLayout>`);
    w('<ScoreZoomPolicy>Value</ScoreZoomPolicy><ScoreZoom>1</ScoreZoom><MultiVoice>0&gt;</MultiVoice>');
    w('</Score>');
    w('<MasterTrack><Tracks>0</Tracks><Automations>');
    const temps = (tab.map && tab.map.mode === 'taps' && tab.barTempos) ? tab.barTempos.map(v => Math.round(v)) : [tab.bpm | 0];
    let lastT = null;
    temps.forEach((v, i) => {
      if (v === lastT) return;
      lastT = v;
      w(`<Automation><Type>Tempo</Type><Linear>false</Linear><Bar>${i}</Bar><Position>0</Position><Visible>true</Visible><Value>${v} 2</Value></Automation>`);
    });
    w('</Automations><RSE><Master/></RSE></MasterTrack>');
    w('<AudioTracks/>');
    w('<Tracks><Track id="0">');
    w(`<Name>${cdata(ins.name)}</Name><ShortName>${cdata(ins.family === 'bass' ? 'bass' : ins.family === 'ukulele' ? 'uke.' : ins.family === 'piano' ? 'pno.' : 'gtr.')}</ShortName><Color>235 152 4</Color>`);
    w(`<SystemsDefautLayout>${per}</SystemsDefautLayout><SystemsLayout>${layout}</SystemsLayout>`);
    const pno = ins.family === 'piano';
    // 기억해 둔 소리(1번 뷰어에서 「이 악보의 소리를 기억」): 악기 종류별로 기타프로 파일의 소리 설정을 그대로 넣는다
    const snd = opt.sound === false ? null : (opt.sound || SOUNDS[ins.family] || null);
    w(pno ? '<PlayingStyle>Default</PlayingStyle><IconId>' + ins.icon + '</IconId>'
      : '<AutoBrush/><PalmMute>0</PalmMute><PlayingStyle>StringedPick</PlayingStyle><UseOneChannelPerString/><IconId>' + ins.icon + '</IconId>');
    if (snd && snd.instrumentSet) w(snd.instrumentSet); else
    w(`<InstrumentSet><Name>${ins.set[0]}</Name><Type>${ins.set[1]}</Type><LineCount>5</LineCount><Elements><Element>` +
      '<Name>Pitched</Name><Type>pitched</Type><SoundbankName></SoundbankName><Articulations><Articulation><Name></Name>' +
      '<StaffLine>0</StaffLine><Noteheads>noteheadBlack noteheadHalf noteheadWhole</Noteheads>' +
      '<TechniquePlacement>outside</TechniquePlacement><TechniqueSymbol></TechniqueSymbol><InputMidiNumbers></InputMidiNumbers>' +
      '<OutputRSESound></OutputRSESound><OutputMidiNumber>0</OutputMidiNumber></Articulation></Articulations></Element></Elements></InstrumentSet>');
    w(`<Transpose><Chromatic>0</Chromatic><Octave>${ins.octave}</Octave></Transpose>`);
    w(snd && snd.rse ? snd.rse : '<RSE><ChannelStrip version="E56"><Parameters>0.5 0.5 0.5 0.5 0.5 0.5 0.5 0.5 0.5 1 0.5 0.5 0.8 0.5 0.5 0.5</Parameters></ChannelStrip></RSE>');
    w(snd && snd.forcedSound ? snd.forcedSound : '<ForcedSound>-1</ForcedSound>');
    w('<MidiConnection><Port>0</Port><PrimaryChannel>0</PrimaryChannel><SecondaryChannel>1</SecondaryChannel><ForeOneChannelPerString>false</ForeOneChannelPerString></MidiConnection>');
    w('<PlaybackState>Default</PlaybackState>' + (snd && snd.audioEngine ? snd.audioEngine : '<AudioEngineState>MIDI</AudioEngineState>'));
    w('<Lyrics dispatched="true">' + `<Line><Text>${cdata('')}</Text><Offset>0</Offset></Line>`.repeat(5) + '</Lyrics>');
    if (pno) w('<Staves><Staff><Properties></Properties></Staff><Staff><Properties></Properties></Staff></Staves>');
    else {
    w('<Staves><Staff><Properties>');
    w(`<Property name="CapoFret"><Fret>${tab.capo | 0}</Fret></Property>`);
    w('<Property name="FretCount"><Fret>24</Fret></Property>');
    const isStd = ins.tunings[0][1].join() === tuning.join();
    w(`<Property name="Tuning"><Pitches>${tuning.join(' ')}</Pitches><Label>${cdata(isStd ? 'Standard' : '')}</Label><LabelVisible>true</LabelVisible><Flat/><Instrument>${ins.tInst}</Instrument></Property>`);
    w('<Property name="PartialCapoFret"><Fret>0</Fret></Property>');
    w(`<Property name="PartialCapoStringFlags"><Bitset>${'0'.repeat(tuning.length)}</Bitset></Property>`);
    w('<Property name="TuningFlat"><Enable/></Property>');
    const items = diagrams.size ? '<Items>' + Array.from(diagrams.values(), d => diagramXml(d.id, d.name, d.frets)).join('') + '</Items>' : '<Items/>';
    w(`<Property name="DiagramCollection">${items}</Property><Property name="DiagramWorkingSet">${items}</Property>`);
    w('</Properties></Staff></Staves>');
    }
    if (snd && snd.sounds && snd.automation) { w(snd.sounds); w('<Automations>' + snd.automation + '</Automations>'); } else {
    w(`<Sounds><Sound><Name>${cdata('Track_0_Initial')}</Name><Label>${cdata('Track_0_Initial')}</Label><Path>${cdata('Midi/' + ins.program)}</Path><Role>${cdata('Factory')}</Role><MIDI><LSB>0</LSB><MSB>0</MSB><Program>${ins.program}</Program></MIDI></Sound></Sounds>`);
    w(`<Automations><Automation><Type>Sound</Type><Linear>false</Linear><Bar>0</Bar><Position>0</Position><Visible>true</Visible><Value>${cdata('Midi/' + ins.program + ';Track_0_Initial;Factory')}</Value></Automation></Automations>`);
    }
    w('</Track></Tracks>');
    const [num, den] = tab.timeSig;
    w('<MasterBars>');
    tab.bars.forEach((bar, i) => {
      const k = bar.printedKey || tab.key;
      const count = bar.repeatEnd === true ? 2 : bar.repeatEnd, end = Number.isInteger(count) && count >= 2;
      const repeat = bar.repeatStart || end ? `<Repeat start="${!!bar.repeatStart}" end="${end}"${end ? ` count="${count}"` : ''}/>` : '';
      w(`<MasterBar><Key><AccidentalCount>${k ? k.accidentals : 0}</AccidentalCount><Mode>${k && k.mode === 'minor' ? 'Minor' : 'Major'}</Mode><Sharps>Sharps</Sharps></Key><Time>${num}/${den}</Time><Bars>${pno ? `${2 * i} ${2 * i + 1}` : i}</Bars>` +
        (i === tab.bars.length - 1 && !end ? '<DoubleBar/>' : '') + repeat + '</MasterBar>');
    });
    w('</MasterBars>');
    const barsX = [], voicesX = [], beatsX = [], notesX = [];
    const rhythm = new Map();
    let beatId = 0, noteId = 0;
    if (pno) {
      // 피아노: 마디마다 높은음자리표 칸(2i)과 낮은음자리표 칸(2i+1)
      tab.bars.forEach((bar, bi) => {
        [0, 1].forEach(st => {
          const id = 2 * bi + st;
          barsX.push(`<Bar id="${id}"><Voices>${id} -1 -1 -1</Voices><Clef>${st ? 'F4' : 'G2'}</Clef></Bar>`);
          const ids = [];
          for (const beat of bar.beats) {
            const [val, dots] = NOTE_VALUES[beat.units];
            const key = val + dots;
            if (!rhythm.has(key)) rhythm.set(key, [rhythm.size, val, dots]);
            const refs = [];
            for (const n of beat.notes.filter(x => pianoStaff(x.pitch) === st).sort((a, b) => a.pitch - b.pitch)) {
              refs.push(noteId);
              const tO = !!(n.tieOrigin || beat.tieOrigin), tD = !!(n.tieDest || beat.tieDest), tie = tO || tD ? `<Tie origin="${tO}" destination="${tD}"/>` : '';
              notesX.push(`<Note id="${noteId}">${tie}<InstrumentArticulation>0</InstrumentArticulation><Properties>` +
                pitchXml('ConcertPitch', n.pitch) + pitchXml('TransposedPitch', n.pitch) +
                `<Property name="Midi"><Number>${n.pitch}</Number></Property></Properties></Note>`);
              noteId++;
            }
            beatsX.push(`<Beat id="${beatId}"><Dynamic>MF</Dynamic>${refs.length ? legatoXml(beat) : ''}<Rhythm ref="${rhythm.get(key)[0]}"/>` +
              (st === 0 && beat.chord ? `<FreeText>${cdata(beat.chord)}</FreeText>` : '') +
              '<ConcertPitchStemOrientation>Undefined</ConcertPitchStemOrientation>' +
              (refs.length ? `<Notes>${refs.join(' ')}</Notes>` : '') + '</Beat>');
            ids.push(beatId++);
          }
          voicesX.push(`<Voice id="${id}"><Beats>${ids.join(' ')}</Beats></Voice>`);
        });
      });
    } else
    tab.bars.forEach((bar, bi) => {
      /* 박이 하나도 없는 마디: 쉼표를 지어 넣지 않고 「목소리 없음(-1)」으로 쓴다 — 기타프로·alphaTab 은 빈 마디로 보여 줌 (2026-12-02 수호: 「추측으로 쉼표를 절대 넣지 않는다」) */
      if (!bar.beats.length) { barsX.push(`<Bar id="${bi}"><Voices>-1 -1 -1 -1</Voices><Clef>${ins.clef}</Clef></Bar>`); return; }
      barsX.push(`<Bar id="${bi}"><Voices>${bi} -1 -1 -1</Voices><Clef>${ins.clef}</Clef></Bar>`);
      const ids = [];
      for (const beat of bar.beats) {
        /* 꾸밈음: 이 박 앞에 시간을 차지하지 않는 8분 꾸밈음 박(BeforeBeat) (2026-12-01 수호: 「꾸밈음을 넣어 줘야지」) */
        if (beat.grace && beat.grace.length) {
          const gk = 'Eighth0'; if (!rhythm.has(gk)) rhythm.set(gk, [rhythm.size, 'Eighth', 0]);
          const grefs = [];
          for (const n of beat.grace.slice().sort((a, b) => a.string - b.string)) {
            grefs.push(noteId);
            notesX.push(`<Note id="${noteId}"><InstrumentArticulation>0</InstrumentArticulation><Properties>` +
              pitchXml('ConcertPitch', n.pitch) + pitchXml('TransposedPitch', n.pitch + 12) +
              `<Property name="String"><String>${n.string}</String></Property><Property name="Fret"><Fret>${n.fret}</Fret></Property>` +
              (n.hopoOrigin ? '<Property name="HopoOrigin"><Enable/></Property>' : '') +
              (n.slide ? `<Property name="Slide"><Flags>${n.slide}</Flags></Property>` : '') +
              `<Property name="Midi"><Number>${n.pitch}</Number></Property></Properties></Note>`);
            noteId++;
          }
          beatsX.push(`<Beat id="${beatId}"><Dynamic>MF</Dynamic><GraceNotes>BeforeBeat</GraceNotes><Rhythm ref="${rhythm.get(gk)[0]}"/><ConcertPitchStemOrientation>Undefined</ConcertPitchStemOrientation><Notes>${grefs.join(' ')}</Notes></Beat>`);
          ids.push(beatId++);
        }
        const [val, dots] = NOTE_VALUES[beat.units];
        const key = val + dots + (beat.triplet ? 'T' : '');
        if (!rhythm.has(key)) rhythm.set(key, [rhythm.size, val, dots, beat.triplet]);
        const refs = [];
        for (const n of beat.notes.slice().sort((a, b) => a.string - b.string)) {
          refs.push(noteId);
          const tO = !!(n.tieOrigin || beat.tieOrigin), tD = !!(n.tieDest || beat.tieDest), tie = tO || tD ? `<Tie origin="${tO}" destination="${tD}"/>` : '';
          /* X~ (X 에 슬라이드 아웃): 기타프로에서 X 는 소리 없는 음(뮤트)이라 미끄러지는 소리를 낼 수 없어 슬라이드 아웃이 사라진다
             (2026-12-02 수호: 「기타프로에서 돌려보니 슬라이드아웃으로 기록이 안 되어 있네」). 수호 설명(11-29)대로 X~ 는 뮤트가 아니라
             그 자리에서 위·아래로 끝까지 미끄러지는 소리(붕~)이므로, 파일에는 뷰어가 소리 낼 때와 같은 음(프렛이 없으면 7프렛) + 슬라이드 아웃으로 적는다.
             1번 뷰어 화면에 올릴 때(opt.keepX)는 X 그대로 두고, 뷰어의 「GP로 저장」이 저장할 때 같은 방식으로 바꾼다 */
          const xs = !!(n.dead && (n.slide & 12) && !(opt && opt.keepX)), fret = xs && !(n.fret > 0) ? 7 : n.fret, pitch = n.pitch + (fret - n.fret);
          notesX.push(`<Note id="${noteId}">${tie}${n.staccato ? '<Accent>1</Accent>' : ''}<InstrumentArticulation>0</InstrumentArticulation><Properties>` +
            pitchXml('ConcertPitch', pitch) + pitchXml('TransposedPitch', pitch + 12) +
            `<Property name="String"><String>${n.string}</String></Property><Property name="Fret"><Fret>${fret}</Fret></Property>` +
            (n.dead && !xs ? '<Property name="Muted"><Enable/></Property>' : '') +
            // GPIF 벤드 값은 반음에 50. TAB 줄과 프렛은 원래 누른 위치다.
            ([1,2].includes(n.bendSemitones) ?
              '<Property name="Bended"><Enable/></Property>' +
              '<Property name="BendOriginOffset"><Float>0</Float></Property><Property name="BendOriginValue"><Float>0</Float></Property>' +
              '<Property name="BendDestinationOffset"><Float>100</Float></Property>' +
              '<Property name="BendDestinationValue"><Float>'+50*n.bendSemitones+'</Float></Property>' : '') +
            (n.slide ? `<Property name="Slide"><Flags>${n.slide}</Flags></Property>` : '') +
            (n.hopoOrigin ? '<Property name="HopoOrigin"><Enable/></Property>' : '') + (n.hopoDest ? '<Property name="HopoDestination"><Enable/></Property>' : '') +
            `<Property name="Midi"><Number>${pitch}</Number></Property></Properties></Note>`);
          noteId++;
        }
        beatsX.push(`<Beat id="${beatId}"><Dynamic>MF</Dynamic>${legatoXml(beat)}<Rhythm ref="${rhythm.get(key)[0]}"/>` +
          (chordIds.has(beat) ? `<Chord>${chordIds.get(beat)}</Chord>` : '') +
          (beat.chord && beat.chord !== beat.diagram?.name ? `<FreeText>${cdata(beat.chord)}</FreeText>` : '') +
          '<ConcertPitchStemOrientation>Undefined</ConcertPitchStemOrientation>' +
          (refs.length ? `<Notes>${refs.join(' ')}</Notes>` : '') +
          brushXml(beat) +
          // 가사: 1줄 = 가사, 2줄 = 계이름 (기타프로 가사는 글자 색을 정할 수 없음)
          (beat.lyric || beat.solfa ? `<Lyrics><Line>${cdata(beat.solfa ? '\u2060' + beat.solfa : '')}</Line><Line>${cdata(beat.lyric || '')}</Line></Lyrics>` : '') + '</Beat>');
        ids.push(beatId++);
      }
      voicesX.push(`<Voice id="${bi}"><Beats>${ids.join(' ')}</Beats></Voice>`);
    });
    w('<Bars>' + barsX.join('') + '</Bars>');
    w('<Voices>' + voicesX.join('') + '</Voices>');
    w('<Beats>' + beatsX.join('') + '</Beats>');
    w('<Notes>' + notesX.join('') + '</Notes>');
    w('<Rhythms>' + [...rhythm.values()].map(([id, val, dots, triplet]) =>
      `<Rhythm id="${id}">${triplet ? '<PrimaryTuplet num="3" den="2"/>' : ''}<NoteValue>${val}</NoteValue>${dots ? `<AugmentationDot count="${dots}"/>` : ''}</Rhythm>`).join('') + '</Rhythms>');
    w('</GPIF>');
    return o.join('\n');
  }

  // ---- 작은 바이너리 설정 파일 ----
  function bytes(arr) { return new Uint8Array(arr); }
  function i32(v) { return [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]; }
  const utf8 = s => new TextEncoder().encode(s);
  function binaryStylesheet(tab) {
    const e = [['StandardNotation/hideDynamics', 0, [1]], ['Global/DisplayTuning', 0, [1]], ['System/barIndexDrawType', 1, i32(1)]];
    if (tab.bars.some(bar=>bar.beats.some(b=>b.diagram))) {
      e.push(['System/drawChordInScore',0,[1]], ['Global/DrawChords',0,[0]]);
    }
    const out = [...i32(e.length)];
    for (const [k, t, v] of e) { const b = utf8(k); out.push(b.length, ...b, t, ...v); }
    return bytes(out);
  }
  const partConfiguration = () => bytes([...i32(2), 0, ...i32(1), 3, 0, ...i32(1), 3, ...i32(1)]);
  const layoutConfiguration = () => bytes([...i32(4), 0, 0, 255, 255]);

  // ---- zip (무압축) ----
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(d) { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function makeZip(files) { // files: [[name, Uint8Array]]
    const le16 = v => [v & 255, (v >>> 8) & 255], le32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    const parts = [], central = [];
    let offset = 0;
    for (const [name, data] of files) {
      const nb = utf8(name), crc = crc32(data);
      const head = bytes([...le32(0x04034b50), ...le16(20), ...le16(0x0800), ...le16(0), ...le16(0), ...le16(0x21),
        ...le32(crc), ...le32(data.length), ...le32(data.length), ...le16(nb.length), ...le16(0)]);
      parts.push(head, nb, data);
      central.push(bytes([...le32(0x02014b50), ...le16(20), ...le16(20), ...le16(0x0800), ...le16(0), ...le16(0), ...le16(0x21),
        ...le32(crc), ...le32(data.length), ...le32(data.length), ...le16(nb.length), ...le16(0), ...le16(0), ...le16(0), ...le16(0),
        ...le32(name.endsWith('/') ? 0x10 : 0), ...le32(offset)]), nb);
      offset += head.length + nb.length + data.length;
    }
    const csize = central.reduce((a, b) => a + b.length, 0);
    const end = bytes([...le32(0x06054b50), 0, 0, 0, 0, ...le16(files.length), ...le16(files.length), ...le32(csize), ...le32(offset), 0, 0]);
    const all = [...parts, ...central, end];
    const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
    let p = 0;
    for (const a of all) { out.set(a, p); p += a.length; }
    return out;
  }

  /* opt.extra: [[zip 안 경로, Uint8Array]] — 기타프로 파일 안에 함께 넣을 것(예: 'Content/sooho-src/곡.pdf' = 원본 PDF. 기타프로는 모르는 파일을 건너뛰고,
     1번 뷰어는 열 때 이 원본을 기억해 「📄 원본 열기」·공유악보 올리기에 쓴다) (2026-12-06) */
  function writeGp(tab, opt) {
    const files = [
      ['VERSION', utf8('7.0')],
      ['Content/', new Uint8Array(0)],
      ['Content/BinaryStylesheet', binaryStylesheet(tab)],
      ['Content/PartConfiguration', partConfiguration()],
      ['Content/LayoutConfiguration', layoutConfiguration()],
      ['Content/score.gpif', opt?.verifiedGpif || utf8(buildGpif(tab, opt))],
    ];
    if (opt && Array.isArray(opt.extra)) opt.extra.forEach(e => { if (e && e[0] && e[1] instanceof Uint8Array) files.push([String(e[0]), e[1]]); });
    return makeZip(files);
  }

  /** 내려받기. 결과: { name, renameNeeded }
   *  claude.ai 화면 안에서는 받을 수 있는 확장자가 정해져 있어 .gp 를 그대로 받을 수 없다.
   *  .gp(기타프로 7)는 원래 zip 형식이므로 내용은 그대로 두고 이름만 "제목.gp.zip" 으로 받는다
   *  → 받은 파일 이름 끝의 ".zip" 만 지우면 기타프로에서 열린다 (1번 뷰어의 GP 저장과 같은 방식). */
  async function save(data, filename, host) {
    filename = String(filename || '악보.gp').replace(/[\\/:*?"<>|]+/g, '_');
    if (!/\.gp$/i.test(filename)) filename += '.gp';
    if (root.claude && typeof root.claude.use === 'function') {
      const dlc = await root.claude.use('downloads');
      if (dlc) {
        await dlc.save({ filename: filename + '.zip', data: new Blob([data]) });
        return { name: filename + '.zip', renameNeeded: filename };
      }
    }
    return download(data,filename,'application/octet-stream',host);
  }
  // WebView는 blob 링크를 내려받지 못한다. 앱이 실제로 돌려준 위치만 성공으로 표시한다.
  async function download(data,name,mime,host){
    const blob=new Blob([data],{type:mime});
    if(!blob.size)throw Error('저장할 파일이 비어 있어요.');
    if(root.SoohoNative?.saveFile){
      const b64=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onerror=()=>reject(reader.error);
        reader.onload=()=>resolve(reader.result.split(',')[1]);
        reader.readAsDataURL(blob);
      });
      const location=await root.SoohoNative.saveFile(name,mime,b64);
      if(!location)throw Error('앱에서 파일을 저장하지 못했어요. 저장 공간과 권한을 확인하세요.');
      return {name,location};
    }
    const url=URL.createObjectURL(blob), a=document.createElement('a');
    a.href=url;a.download=name;a.textContent='다시 받기';
    if(host){
      // 비동기 변환 후 자동 다운로드가 차단되는 브라우저에서 직접 다시 누를 수 있게 둔다.
      const controls=document.createElement('span');
      controls.style.marginLeft='8px';controls.append(a);
      if(typeof root.showSaveFilePicker==='function'){
        const pick=document.createElement('button');
        pick.type='button';pick.textContent='다른 이름으로 저장';pick.style.marginLeft='8px';
        pick.onclick=async()=>{
          try{
            const handle=await root.showSaveFilePicker({suggestedName:name});
            const writer=await handle.createWritable();
            await writer.write(blob);await writer.close();
            host.textContent=handle.name+' 저장 완료';
          }catch(e){if(e.name!=='AbortError')host.textContent='저장 실패: '+e.message;}
        };
        controls.append(pick);
      }
      host._downloadControls?.remove();
      host.after(controls);host._downloadControls=controls;
      const observer=new MutationObserver(()=>{
        if(!controls.isConnected){observer.disconnect();setTimeout(()=>URL.revokeObjectURL(url),60000);}
      });
      observer.observe(controls.parentNode,{childList:true});
    }else document.body.append(a);
    a.click();
    if(!host){a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
    return {name,requested:true};
  }
  /** 저장 결과를 사람이 읽을 안내 문장으로 */
  function savedText(r) {
    if(r.location)return "저장 위치: "+r.location;
    if(r.requested)return "「"+r.name+"」 다운로드를 요청했어요.";
    return r.renameNeeded
      ? `"${r.name}" 을(를) 받았어요. Claude 안에서는 .gp 를 바로 받을 수 없어서 이름 끝에 .zip 이 붙어요. 파일 이름에서 끝의 ".zip" 만 지워 "${r.renameNeeded}" 로 바꾸면 기타프로에서 열려요 (압축 풀기 아님).`
      : `"${r.name}" 을(를) 받았어요. 기타프로에서 바로 열 수 있어요.`;
  }

  /* 저장한 기타프로 파일을 1번 뷰어에서 열기: 뷰어의 '마지막에 보던 악보' 자리(IndexedDB gpv-last)에 넣어 두면 뷰어가 켜질 때 그 파일을 연다.
   * host 에 [🎸 악보 뷰어에서 열기] 버튼을 달고, 일반 웹사이트에서는 새 탭으로 바로 열어 본다(막히면 버튼으로). */
  function handoff(data, filename) {
    return new Promise((res, rej) => {
      const rq = indexedDB.open('gpv-last', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
      rq.onerror = () => rej(rq.error);
      rq.onsuccess = () => { try { const tx = rq.result.transaction('kv', 'readwrite');
        tx.objectStore('kv').put({ at: Date.now(), files: [{ name: filename, type: 'application/octet-stream', blob: new Blob([data]) }] }, 'last');
        tx.oncomplete = () => { try { localStorage.removeItem('gpv.lastPos'); } catch (e) { /* 무시 */ } res(); }; tx.onerror = () => rej(tx.error); } catch (e) { rej(e); } };
    });
  }
  function openInViewer(data, filename, host) {
    const s = document.querySelector('script[src*="tabgp.js"]'), url = (s ? s.src.replace(/tabgp\.js.*$/, '') : '') + 'viewer.html';
    return handoff(data, filename).then(() => {
      if (host) {
        let a = host.querySelector('a[data-toviewer]');
        if (!a) { a = document.createElement('a'); a.setAttribute('data-toviewer', '1'); a.style.cssText = 'display:inline-block;margin:6px 0;padding:8px 14px;border-radius:10px;background:#f4c20d;color:#111;font-weight:800;text-decoration:none'; host.appendChild(a); }
        a.href = url; a.textContent = '🎸 악보 뷰어에서 "' + filename + '" 열기';
      }
      // claude.ai 안에서는 같은 화면에서 넘어가야 해서 버튼으로, 일반 웹사이트에서는 새 탭으로 바로
      if (!root.claude) { try { return !!window.open(url, '_blank'); } catch (e) { return false; } }
      return false;
    }).catch(() => false);
  }

  /* ---------- 소리 기억: 기타프로(.gp) 파일에서 트랙의 소리 설정을 꺼내 다음에 만드는 파일에 그대로 넣는다 ----------
   * (예: 베이스 「Clean Bass - Blues」. 소리 은행·앰프·이펙터 값은 기타프로 프로그램만 알므로 짐작하지 않고 실제 파일에서 가져온다) */
  const SKEY = 'sooho.gpSound';
  let SOUNDS = {};
  try { SOUNDS = JSON.parse(localStorage.getItem(SKEY) || '{}') || {}; } catch (e) { SOUNDS = {}; }
  async function unzipEntry(bytes, wanted) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let e = bytes.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('기타프로 7·8(.gp) 파일이 아니에요');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
    for (let i = 0; i < n; i++) {
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nl));
      if (name === wanted) {
        const ds = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), raw = bytes.subarray(ds, ds + csize);
        if (method === 0) return raw;
        return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      }
      p += 46 + nl + xl + cl;
    }
    throw new Error('파일 안에 악보 내용이 없어요');
  }
  const pick = (t, re) => { const m = re.exec(t); return m ? m[0] : ''; };
  const plain = x => String(x || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').trim();
  /** .gp 파일 -> 트랙별 소리 설정 [{name, family, label, instrumentSet, rse, forcedSound, audioEngine, sounds, automation}] */
  async function extractSounds(bytes) {
    const xml = new TextDecoder().decode(await unzipEntry(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), 'Content/score.gpif'));
    const out = [];
    (xml.match(/<Track id="\d+">[\s\S]*?<\/Track>/g) || []).forEach(t => {
      const sounds = pick(t, /<Sounds>[\s\S]*?<\/Sounds>/), rest = t.replace(sounds, '');
      const autos = pick(rest, /<Automations>[\s\S]*?<\/Automations>/), auto = pick(autos, /<Automation>(?:(?!<\/Automation>)[\s\S])*?<Type>Sound<\/Type>[\s\S]*?<\/Automation>/);
      if (!sounds || !auto) return;
      // 그 자동화가 가리키는 소리 하나만 남김
      const val = plain(pick(auto, /<Value>[\s\S]*?<\/Value>/)), want = val.split(';')[1] || '';
      const all = sounds.match(/<Sound>[\s\S]*?<\/Sound>/g) || [], one = all.find(x => plain(pick(x, /<Name>[\s\S]*?<\/Name>/)) === want) || all[0];
      const pitches = (plain(pick(t, /<Pitches>[\s\S]*?<\/Pitches>/)).split(/\s+/).map(Number).filter(x => x > 0));
      const type = plain(pick(pick(t, /<InstrumentSet>[\s\S]*?<\/InstrumentSet>/), /<Type>[\s\S]*?<\/Type>/));
      const family = /bass/i.test(type) || (pitches.length && pitches.length <= 5 && Math.min(...pitches) <= 31) ? 'bass' : /piano|keyboard/i.test(type) ? 'piano' : /ukulele/i.test(type) ? 'ukulele' : 'guitar';
      const label = plain(pick(one, /<Label>[\s\S]*?<\/Label>/)) || plain(pick(one, /<Name>[\s\S]*?<\/Name>/)), path = plain(pick(one, /<Path>[\s\S]*?<\/Path>/));
      out.push({ name: plain(pick(t, /<Name>[\s\S]*?<\/Name>/)), family, label, path, hasRse: /<RSE>/.test(one),
        instrumentSet: pick(t, /<InstrumentSet>[\s\S]*?<\/InstrumentSet>/), rse: pick(rest, /<RSE>[\s\S]*?<\/RSE>/), forcedSound: pick(rest, /<ForcedSound>[\s\S]*?<\/ForcedSound>/),
        audioEngine: pick(rest, /<AudioEngineState>[\s\S]*?<\/AudioEngineState>/), sounds: '<Sounds>' + one + '</Sounds>',
        automation: auto.replace(/<Bar>\d+<\/Bar>/, '<Bar>0</Bar>').replace(/<Position>[^<]*<\/Position>/, '<Position>0</Position>') });
    });
    return out;
  }
  /** 악기 종류(bass·guitar…)의 기본 소리로 기억. claude.ai 안에서 주인이면 저장소(db)에도 넣어 다른 기기와 나눔 */
  function rememberSound(snd, from) {
    SOUNDS[snd.family] = Object.assign({}, snd, { from: from || '', t: Date.now() });
    try { localStorage.setItem(SKEY, JSON.stringify(SOUNDS)); } catch (e) { /* 무시 */ }
    if (root.claude && root.claude.use) root.claude.use('db').then(db => db && db.doc('state/gpSound').set({ sounds: SOUNDS })).catch(() => {});
    return SOUNDS[snd.family];
  }
  function forgetSound(family) { delete SOUNDS[family]; try { localStorage.setItem(SKEY, JSON.stringify(SOUNDS)); } catch (e) { /* 무시 */ } if (root.claude && root.claude.use) root.claude.use('db').then(db => db && db.doc('state/gpSound').set({ sounds: SOUNDS })).catch(() => {}); }
  // 시작할 때: 저장소의 기본 소리 파일(gp-sounds.json) -> claude.ai db -> 이 기기에 기억한 것 순서로 덮어씀
  (function loadSounds() {
    const s = typeof document !== 'undefined' && document.querySelector('script[src*="tabgp.js"]'), b = s ? s.src.replace(/tabgp\.js.*$/, '') : '';
    const mine = Object.assign({}, SOUNDS);
    (typeof fetch === 'function' ? fetch(b + 'gp-sounds.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null) : Promise.resolve(null))
      .then(f => { if (f && f.sounds) SOUNDS = Object.assign({}, f.sounds, SOUNDS); })
      .then(() => root.claude && root.claude.use ? root.claude.use('db').then(db => db ? db.doc('state/gpSound').get() : null).catch(() => null) : null)
      .then(d => { const v = d && d.exists && d.data(); if (v && v.sounds) Object.keys(v.sounds).forEach(k => { if (!mine[k] || (v.sounds[k].t || 0) > (mine[k].t || 0)) SOUNDS[k] = v.sounds[k]; }); });
  })();

  // 명시된 나레이션과 괄호로 따로 쓴 대사만 분리한다. 노래 중의 괄호, 코드와 지시어는 그대로 둔다.
  function narrationText(raw) {
    let s = String(raw || '').normalize('NFC').replace(/[（]/g,'(').replace(/[）]/g,')')
      .replace(/\s+/g,' ').trim();
    const label = /^(?:\[(?:나레이션|내레이션|narr(?:ation)?\.?)\]|\((?:나레이션|내레이션|narr(?:ation)?\.?)\)|(?:나레이션|내레이션|narr(?:ation)?\.?)(?=[\s:：]))[\s:：]*/i;
    let explicit = label.test(s);
    if (explicit) s = s.replace(label,'');
    const paren = /^\(([^()]+)\)$/.exec(s);
    if (paren) {
      s = paren[1].trim();
      if (label.test(s)) { explicit = true; s = s.replace(label,''); }
    }
    if (!explicit && (!paren || (s.match(/[가-힣]/g) || []).length < 4 ||
        /^(?:전주|간주|후주|반복|코러스|후렴|무한반복|기타\s*솔로|[12]절|다시\s*처음)/.test(s))) return '';
    if (!s || !/[가-힣a-z]/i.test(s) || /[<>\u2060-\u2063]/.test(s)) return '';
    return '(' + s + ')';
  }

  root.TabGP = { unzipEntry, narrationText, writeGp, buildGpif, makeZip, save, download, savedText, openInViewer, extractSounds, rememberSound, forgetSound, sounds: () => SOUNDS, INSTRUMENTS, NOTE_UNITS: [16, 12, 8, 6, 4, 3, 2, 1] };
})(typeof window !== 'undefined' ? window : globalThis);
