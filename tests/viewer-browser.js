// Playwright + Chromium. CHROMIUM_PATH, ALPHATAB_PATH 는 선택 사항.
// 브라우저 안에서만 시험용 악보를 열고, 합주·공유 등 모든 외부 요청은 차단한다.
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const engine = process.env.ALPHATAB_PATH || path.join(root, 'alphatab-sooho.js');
const viewer = fs.readFileSync(path.join(root, 'viewer.html'), 'utf8').replace('const last=a.at(-1).x;', 'window.ksBefore=a.map(v=>v.x);const last=a.at(-1).x;').replace('g.width-=last*.3;', 'g.width-=last*.3;window.ksAfter=a.map(v=>v.x);').replace('const common=m.timeSignatureCommon;', '(window.tsDraws??=[]).push([m.index,m.timeSignatureNumerator,m.timeSignatureDenominator]);const common=m.timeSignatureCommon;').replace('      async function playItem(it) {','      window.recTest={REC,playItem,stopPlay,recSave,finishSave,syncNudge,recBtLat,latMode,get box(){return box}}; async function playItem(it) {').replace('  function loadSample() {',
  '  window.viewerTest = { Core,metModel,tapBar,GPV_BOOST,meterBoxes,meterHit,neScale,chooseMeter,setLoop,clearLoop,protoProbe,graceStyle,meterTicks,recMeter,recProject,recMeterRate,applyTempoMode,auxWarpPlan0,neStoredBars,neSave,neLoad,neTimeSig,finishScoreEdit,shMineSet,shGpName,SHA,neEdit,ciCancel,MET,auxRestore,rememberTempo,sourceBpms,loadTempo,audioTempoKey,stemLook,sixReadyOnDisk,sixRecord,sharedSound,shHash,BOX,audioByTitle,audioTitleMatch,linkedSongAudio,keepConfirmedClock,OPENING,openBegin,openTick,openHold,chooseFill,fillInfo,firstPlaybackEntry,fillStartTick,applyLoop,songSelectionHold,renderGuests,SNDC,SR,VParts,PCMS,audioIdle,fillSeen,scheduleFillOption,painted,viewAsk,shCompleteDrums, mockUpload(c,get,put){shCatalog=c;shGet=get;soundPut=put;PCF.uploaded=async()=>{};dailyMusic.upload=()=>{};},fillPreview,fillReset,repairCountClock,stpMap,drumMixTiming,neRender,firstHitReady,partSheet,S, el, AT, AUX, lyricJobs:()=>lyricTasks, loadScore, entries, drawCursor, cursorFast, openFiles, viewerRecognition, neSelectAt, neMode, neUndo, neRedo, NE, NEB, neTrack, neBarStruct, neBarStructUndo, gpExportBytes, completedSignature, scopeCompleted, syncSigOf, LAST, SYN, partGrid: writePartGrid, askBacking, isBacking, muteBacking, auxKey, LIVE, seekTick, togglePlay, auxSave,auxApply,syncFirstPosition,auxRerender,togglePlay, CLK, playerStalled, showPage, syncGo, auxBarAt, dbKey, dbGet, dbApply, auxScoreTimes, DBT };\n  function loadSample() {').replace('    S.partVocal = (redo)', '    window.viewerTest.part = PART; window.viewerTest.partAdd = partAdd;\n    S.partVocal = (redo)');

async function viewerPage(browser, canvas = false, beforeLoad, origin = 'http://127.0.0.1:47777') {
  const page = await browser.newPage({ viewport: { width: 1250, height: 820 }, serviceWorkers: 'block' });
  if(!['http://127.0.0.1:47777','https://hotuni-cpu.github.io'].includes(origin))throw Error('test origin');
  await page.context().routeWebSocket('**/*', socket => socket.close());
  await page.context().route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.endsWith('/alphaTab.min.js'))
      return route.fulfill({ path: engine, headers: { 'access-control-allow-origin': '*' } });
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/viewer.html') return route.fulfill({ contentType: 'text/html', body: viewer });
    const file = path.join(root, url.pathname);
    if (/^\/[\w-]+\.js$/.test(url.pathname) && fs.existsSync(file)) return route.fulfill({ path: file });
    return route.abort();
  });
  await page.route('https://ntfy.sh/**', route => route.abort());
  await page.addInitScript(canvas => {
    window.__gpvNtfyBase = 'http://127.0.0.1:1';
    window.__gpvBandWs = 'ws://127.0.0.1:1';
    const prefs = { myInst: '모든 파트', lite: '0', canvas: canvas ? '1' : '0', staves: 'scoretab', barsMode: '4', hl: 'red' };
    for (const [k, v] of Object.entries(prefs)) localStorage.setItem('gpv.' + k, v);
  }, canvas);
  if (beforeLoad) await beforeLoad(page);
  await page.goto(origin + '/viewer.html');
  await page.waitForFunction(() => window.viewerTest?.S.layoutReady);
  return page;
}
module.exports = { chromium, viewerPage };
