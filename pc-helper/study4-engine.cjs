// Offline TAB recognition: only rendered input PDF pages, never the reference GP.
'use strict';
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const {createCanvas, loadImage, Path2D}=require('@napi-rs/canvas');
async function main(){
  const [root, pages, output, part] = process.argv.slice(2);
  if(!root || !pages || !output || !['bass','guitar'].includes(part)) throw Error('arguments');
  const ctx=vm.createContext({console:{log(){},warn(){},error(){}},performance,TextEncoder,TextDecoder,Blob,URL,Path2D,btoa,atob,structuredClone,setTimeout,clearTimeout,document:{createElement:t=>t==='canvas'?createCanvas(1,1):{},querySelector:()=>null},location:{pathname:'/study4-engine.html',href:'file:///study4-engine.html'},navigator:{},localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},fetch:async()=>{throw Error('network disabled');}});
  ctx.window=ctx;ctx.globalThis=ctx;
  for(const f of ['score-v3.js','score-v4.js','tabgp.js','tabscan.js']) vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),ctx,{filename:f});
  const models=[];
  for(const f of fs.readdirSync(pages).filter(x=>/^page-\d{4}\.png$/.test(x)).sort()){
    const img=await loadImage(path.join(pages,f));
    const c=createCanvas(img.width,img.height);c.getContext('2d').drawImage(img,0,0);
    const m=ctx.ScoreV4.analyze(c,{first:models.length===0});
    if(!m.staves?.length || m.staves.some(s=>s.lines.length!==(part==='bass'?4:6)))throw Error('unsupported or unrecognized TAB page');
    models.push(m);
  }
  if(!models.length)throw Error('no pages');
  const tab=ctx.TabScan.toTab(models,{});
  if(!tab.bars?.length || !tab.tuning || tab.tuning.length!==(part==='bass'?4:6))throw Error('no supported TAB result');
  fs.writeFileSync(output,Buffer.from(ctx.TabGP.writeGp(tab,{keepX:true})),{flag:'wx'});
  process.stdout.write(JSON.stringify({engine:ctx.ScoreV4.version,v3:ctx.ScoreV3.version,measures:tab.bars.length,uncertain:tab.report.uncertain,guessedBeats:tab.report.guessedBeats,missingBars:tab.report.missingBars||[]}));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
