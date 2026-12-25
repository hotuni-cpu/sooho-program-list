/* 뮤트 X 는 음높이 없이 짧게 「착」 (2026-12-25 15:12 수호: 「기타프로의 x와 같은거야 뮤팅」). 배포판 alphaTab 으로 소리를 만들어 잰다 */
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),root=path.resolve(__dirname,'..');
const dist=process.env.AT_DIST||path.dirname(require.resolve('@coderline/alphatab')),A=require(dist+'/alphaTab.min.js'),D=require('../dead-note.js'),st=new A.Settings();
const html=fs.readFileSync(path.join(root,'viewer.html'),'utf8'),base=new Uint8Array(Buffer.from(html.match(/soundfont:"([^"]+)"/)[1].replace(/^data:[^,]*,/,''),'base64'));
const tex='\\tempo 120 . \\track "g" \\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27 '+'r.4 x.F 5.3.4 x.F | r.4 x.F 5.3.4 x.F';
const load=f=>A.importer.ScoreLoader.loadAlphaTex(tex.replace('x.F','x.'+f[0]+'.4').replace('x.F','(x.2 x.3 x.4 x.5).4').replace('x.F','x.'+f[1]+'.4').replace('x.F','x.1.4'),st);
function render(sc,fix,tp=0){const midi=new A.midi.MidiFile(),h=new A.midi.AlphaSynthMidiFileHandler(midi),old=fix?D.mark(sc):[];new A.midi.MidiFileGenerator(sc,st,h).generate();for(const [o,k,v] of old)o[k]=v;
 const o=new A.synth.AudioExportOptions();o.soundFonts=fix?[base,D.font()]:[base];o.sampleRate=44100;o.metronomeVolume=0;const out=[],m=new Map(tp?[[0,tp],[1,tp]]:[]);const a=A.synth.AlphaSynth.prototype.exportAudio.call({},o,midi,[],m);
 for(let i=0;i<20;i++){const c=a.render(250);if(!c)break;for(let j=0;j<c.samples.length;j+=2)out.push((c.samples[j]+c.samples[j+1])/2);}return Float32Array.from(out);}
const at=(x,b)=>x.slice(b*22050,b*22050+19000),peak=x=>x.reduce((m,v)=>Math.max(m,Math.abs(v)),0),late=x=>peak(x.slice(6600)),diff=(a,b)=>{let m=0;for(let i=0;i<a.length;i++)m=Math.max(m,Math.abs(a[i]-b[i]));return m;};
const s1=load([3,6]),before=render(s1,false),frets=JSON.stringify(s1.tracks[0].staves[0].bars.map(b=>b.voices[0].beats.map(v=>v.notes.map(n=>[n.fret,n.isDead]))));
D.patch(A.midi.AlphaSynthMidiFileHandler);assert(D.has(s1));const x=render(s1,true);
assert.equal(JSON.stringify(s1.tracks[0].staves[0].bars.map(b=>b.voices[0].beats.map(v=>v.notes.map(n=>[n.fret,n.isDead])))),frets,'악보는 그대로');
for(const b of [1,3,5,7]){const p=peak(at(x,b));assert(p>.03&&p<.6,'들린다 '+b+' '+p);assert(late(at(x,b))<p*.02,'0.15초 뒤에는 없다 '+b);}
assert(diff(at(x,2),at(before,2))<.02,'보통 음은 그대로');
// 음높이가 없다: 조옮김을 해도 X 소리는 같고 보통 음은 달라진다
const up=render(s1,true,12);assert(peak(at(up,1))>.03);assert(diff(at(up,2),at(x,2))>.05);
const none=A.importer.ScoreLoader.loadAlphaTex('\\track "d" \\instrument percussion :4 36 38 36 38',st);assert(!D.has(none));
assert(/<script src="dead-note\.js/.test(html)&&/DeadNote\.mark\(S\.score\)/.test(html)&&/DeadNote\.mark\(sheet\)/.test(html));
console.log('PASS 뮤트 X: 짧은 소리, 음높이 없음, 악보 그대로');
