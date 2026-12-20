// Run offline with Playwright, alphaTab 1.8.4 and the bundled guitar presets.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {chromium} = require('playwright');
const dist = process.env.AT_DIST || path.dirname(require.resolve('@coderline/alphatab'));
const root = path.resolve(__dirname, '..');
(async () => {
  const browser = await chromium.launch({args:['--mute-audio','--host-resolver-rules=MAP * ~NOTFOUND']});
  try {
    const page = await browser.newPage({serviceWorkers:'block'});
    const html = fs.readFileSync(root+'/viewer.html','utf8')
      .replace('    createApi();','    createApi(); window.probe={S,AT,loadScore,bmNeed,bmFetch,instPopOpen};')
      .replace('restoreLast().then(ok =>','if(false)restoreLast().then(ok =>')
      .replace('playerMode: PM.EnabledSynthesizer','playerMode: PM.Disabled');
    await page.addInitScript(() => {
      window.__gpvNtfyBase='https://test.invalid/blocked';
      window.__gpvBandWs='ws://127.0.0.1:47999/band/ws';
    });
    await page.routeWebSocket('**/*', ws => ws.close());
    await page.route('**/*', r => {
      const p = new URL(r.request().url()).pathname, headers={'Access-Control-Allow-Origin':'*'};
      if (p.endsWith('/alphaTab.min.js')) return r.fulfill({path:path.join(dist,'alphaTab.min.js'),headers});
      if (p==='/viewer.html') return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
      if (p==='/guitar-more/fb-dist.txt' || p==='/guitar-more/disc-steel.txt' || (/^\/[\w.-]+\.js$/.test(p) && fs.existsSync(root+p))) return r.fulfill({path:root+p,headers});
      return r.fulfill({status:404,headers});
    });
    await page.goto('https://test.invalid/viewer.html',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.probe?.S.api);
    const data = await page.evaluate(async () => {
      const {S,AT,loadScore,bmNeed,bmFetch,instPopOpen} = probe;
      const fresh = () => AT.importer.ScoreLoader.loadAlphaTex(
        '\\tempo 100 . \\track "일렉기타 1" \\staff {tabs} \\tuning E4 B3 G3 D3 A2 E2 \\instrument 27 :4 7.4 5.5 7.4 5.5', S.api.settings);
      const open = async (name='fixture.gp') => {
        const sc = fresh(); loadScore(sc,name,false);
        for(let i=0;i<400 && S.score!==sc;i++) await new Promise(r=>setTimeout(r,10));
        if(S.score!==sc) throw Error('score load timeout');
        instPopOpen(0);
        return S.tracks[0].override;
      };
      const selected = await open(), required = bmNeed();
      const label = document.querySelector('#instPop button[aria-pressed=true]').textContent;
      const preset = await bmFetch(required[0]);
      const midi = new AT.midi.MidiFile(), M = AT.midi;
      const gen = new M.MidiFileGenerator(S.score,S.api.settings,new M.AlphaSynthMidiFileHandler(midi));
      gen.applyTranspositionPitches=false;
      gen.generate();
      const options = new AT.synth.AudioExportOptions();
      options.soundFonts=[preset];
      options.metronomeVolume=0;
      const audio = AT.synth.AlphaSynth.prototype.exportAudio.call({},options,midi,[],new Map());
      const peak = audio.render(950).samples.reduce((a,b)=>Math.max(a,Math.abs(b)),0);
      const choose = c => document.querySelector('#instPop button[data-c="'+c+'"]').click();
      choose('30');
      const remembered = await open(), other = await open('second.gp');
      choose('');
      const original = await open('second.gp'), restored = S.score.tracks[0].playbackInfo.program;
      const firstAgain = await open(), third = await open('third.gp');
      await open('old.gp');
      const oldKey=S.mixKey, id=S.tracks[0].mixId;
      localStorage.setItem(oldKey,JSON.stringify({v:1,tracks:{[id]:{override:5008,volume:.37}}}));
      const migrated=await open('old.gp'), volume=S.tracks[0].volume;
      choose('5008');
      const explicit=await open('old.gp');
      localStorage.setItem('gpv.instByOrig',JSON.stringify({'p27.0':5008}));
      const globalOld=await open('legacy.gp');
      localStorage.removeItem('gpv.instByOrig');
      const score = fresh();
      for (const [name,program,bank,drum] of [['일렉기타 2',29],['통기타',25],['Bass',33],['보컬',52],['Piano',0],['Drums',27,0,true],['Guitar',24,62]]) {
        const t = fresh().tracks[0];
        t.name=name; t.shortName=''; t.playbackInfo.program=program; t.playbackInfo.bank=bank||0;
        t.staves[0].isPercussion=!!drum;
        score.addTrack(t);
      }
      loadScore(score,'band.gp',false);
      return {migrated,volume,explicit,globalOld,selected,required,label,peak,remembered,other,original,restored,firstAgain,third,
        files:bmNeed(), band:S.tracks.map(t=>t.override), bank:score.tracks.at(-1).playbackInfo.bank};
    });
    console.log(data);
    assert.deepEqual([data.migrated,data.volume,data.explicit,data.globalOld],[5264,.37,5008,5264]);
    assert.equal(data.selected,5264);
    assert.equal(data.label,'디스토션 · 팻보이');
    assert.deepEqual(data.required,['guitar-more/fb-dist']);
    assert.ok(data.peak>0.001);
    assert.deepEqual([data.remembered,data.other,data.original,data.restored,data.firstAgain,data.third],[30,5264,null,27,30,5264]);
    assert.deepEqual(data.band,[5264,5264,5008,null,19,null,null,null]);
    assert.ok(data.files.includes('guitar-more/disc-steel'));
    assert.equal(data.bank,62);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
