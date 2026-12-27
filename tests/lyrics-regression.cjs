// Run with Playwright and Chromium available, as for tests/viewer-browser.js.
const {spawnSync}=require('node:child_process');
const path=require('node:path');
let failures=0;
for(const name of ['lyric-display-spans','lyric-vocal-attacks','lyrics-repeat-band','lyrics-check-click',
                   'lyric-review-sync','lyrics-web-check','lyrics-web-gaps','lyrics-browser-resume']){
  const result=spawnSync(process.execPath,[path.join(__dirname,name+'.cjs')],{
    cwd:path.resolve(__dirname,'..'),stdio:'inherit',timeout:90000
  });
  if(result.status!==0){console.error('FAIL',name,result.error||result.signal||result.status);failures++;}
}
process.exitCode=failures?1:0;
