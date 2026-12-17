// node tests/strum-gp-check.js — 외부 음원이나 서버 없이 GP 파일과 MIDI를 실제로 읽어 검사한다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const at = require(process.env.ALPHATAB_PATH || '../alphatab-sooho.js');
const context = { TextEncoder, Uint8Array };
vm.runInNewContext(fs.readFileSync(require.resolve('../tabgp.js'), 'utf8'), context);
const { TabGP } = context;
const tuning = [40, 45, 50, 55, 59, 64];
const shapes = {
  C: [-1, 3, 2, 0, 1, 0],
  Cmaj7: [-1, 3, 2, 0, 0, 0],
  C7: [-1, 3, 2, 3, 1, 0]
};
const names = ['C', 'Cmaj7', 'C7', 'Cmaj7'];
const tab = {
  title: '스트로크 시험', bpm: 120, timeSig: [4, 4], instrument: 'acoustic', tuning,
  bars: names.map((name, i) => {
    const frets = shapes[name];
    const notes = frets.flatMap((fret, string) => fret < 0 ? [] : [{ string, fret, pitch: tuning[string] + fret }]);
    return {
      repeatStart: i === 0, repeatEnd: i === 3 ? 2 : 0,
      beats: [
        { units: 4, notes, stroke: 'down', diagram: { name, frets }, chord: name },
        { units: 4, notes, stroke: 'up' },
        { units: 4, notes, stroke: 'down', tieOrigin: true },
        { units: 4, notes, tieDest: true }
      ]
    };
  })
};
const settings = new at.Settings();
const load = data => at.importer.ScoreLoader.loadScoreFromBytes(TabGP.writeGp(data), settings);
assert.equal(load(tab).stylesheet.globalDisplayChordDiagramsInScore,true);
assert.equal(load(tab).stylesheet.globalDisplayChordDiagramsOnTop,false);
const xml = TabGP.buildGpif(tab);
assert.match(xml, /<GPVersion>8\./);
assert.match(xml, /<EncodingDescription>GP8<\/EncodingDescription>/);
const items = xml.match(/<Property name="Diagram(?:Collection|WorkingSet)"><Items>.*?<\/Items><\/Property>/g);
assert.equal(items.length, 2);
assert.equal(items[0].replace('DiagramCollection', 'DiagramWorkingSet'), items[1]);
assert.equal(items[0].match(/<Item id=/g).length, 3);
assert.doesNotMatch(xml, /<FreeText>/);

const score = load(tab);
assert.equal(score.masterBars.length, 4);
assert.equal(score.masterBars[0].isRepeatStart, true);
assert.equal(score.masterBars[3].repeatCount, 2);
assert.equal(score.masterBars[3].isDoubleBar, false);
const staff = score.tracks[0].staves[0];
assert.equal(staff.chords.size, 3);
const { BrushDown, BrushUp, None } = at.model.BrushType;
staff.bars.forEach((bar, i) => {
  const beats = bar.voices[0].beats;
  const chord = beats[0].chord;
  assert.equal(chord.name, names[i]);
  assert.equal(chord.showName && chord.showDiagram, true);
  assert.deepEqual(chord.strings.slice().reverse(), shapes[names[i]]);
  assert.deepEqual(beats.map(b => b.brushType), [BrushDown, BrushUp, BrushDown, None]);
  assert.deepEqual(beats.map(b => b.brushDuration), [60, 60, 60, 0]);
  assert.deepEqual(beats.map(b => b.playbackStart), [0, 960, 1920, 2880]);
  beats[2].notes.forEach((note, k) => {
    assert.ok(note.tieDestination === beats[3].notes[k]);
    assert.ok(beats[3].notes[k].tieOrigin === note);
  });
});

// 두 번 연주한 모든 음의 시각과 음높이를 검사한다. 붙임줄 뒤에는 현을 다시 치지 않는다.
const file = new at.midi.MidiFile();
new at.midi.MidiFileGenerator(score, settings, new at.midi.AlphaSynthMidiFileHandler(file)).generate();
const attacks = file.events.filter(e => e instanceof at.midi.NoteOnEvent).map(e => [e.tick, e.noteKey]);
const expected = [];
for (let i = 0; i < 8; i++) {
  const pitches = tab.bars[i % 4].beats[0].notes.map(n => n.pitch);
  for (let j = 0; j < 3; j++) {
    const order = j === 1 ? pitches.slice().reverse() : pitches;
    order.forEach((pitch, k) => expected.push([i * 3840 + j * 960 + k * 15, pitch]));
  }
}
assert.deepEqual(attacks, expected);

// 기존 문자 코드·가사만 있는 악보는 기존 형식을 유지한다.
const beat = { units: 16, notes: tab.bars[0].beats[0].notes, chord: 'C', lyric: '도', solfa: '미' };
const plain = { ...tab, bars: [{ beats: [beat] }] };
const original = TabGP.buildGpif(plain);
assert.match(original, /<GPVersion>7<\/GPVersion>/);
assert.match(original, /<DoubleBar\/><\/MasterBar>/);
assert.doesNotMatch(original, /<Repeat |<Chord>|name="Brush"|<XProperties>/);
const single = load(plain);
const first = single.tracks[0].staves[0].bars[0].voices[0].beats[0];
assert.equal(first.text, 'C');
assert.deepEqual(first.lyrics, ['\u2060미', '도']);
assert.equal(first.brushType, None);
assert.equal(single.masterBars[0].repeatCount, 0);
console.log('GP8 코드 3종, 업·다운, 붙임줄, 2회 반복, MIDI 120음과 기본 악보 확인');
