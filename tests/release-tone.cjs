const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const code=fs.readFileSync(require('node:path').join(__dirname,'../release-tone.js'),'utf8');
let count=0,role='member',playing=false,heard;
const noop=()=>{},events={};
const win={addEventListener:(n,f)=>events[n]=f};
const ctx={window:win,document:{querySelector:s=>s.startsWith('body')&&playing,querySelectorAll:()=>[]},
 localStorage:{getItem:k=>k==='gpv.role'?role:heard,setItem:(_,v)=>heard=v},navigator:{userActivation:{hasBeenActive:true}},
 AudioContext:class {state='running';currentTime=0;createOscillator(){return {frequency:{},start(){count++},stop:noop,connect:g=>g}}
 createGain(){return {gain:{setValueAtTime:noop,linearRampToValueAtTime:noop,exponentialRampToValueAtTime:noop},connect:noop}}}};
vm.runInNewContext(code,ctx);
const v='2026-12-27 08:',check=t=>win.soohoRelease('<meta name="sooho-list" content="'+v+t+'">',v+'00');
check('01');assert.equal(count,0);
role='admin';check('00');assert.equal(count,0);
playing=true;check('01');assert.equal(count,0);
playing=false;check('01');assert.equal(count,1);
check('01');check('00');assert.equal(count,1);
ctx.document.hidden=true;check('02');assert.equal(count,1);
ctx.document.hidden=false;events.visibilitychange();assert.equal(count,2);
ctx.navigator.userActivation.hasBeenActive=false;check('03');assert.equal(count,2);
ctx.navigator.userActivation.hasBeenActive=true;events.pointerup();assert.equal(count,3);
win.soohoRelease("url: 'viewer.html', upgraded: '"+v+"04'",v+'00');assert.equal(count,4);
console.log('PASS admin only, pause, duplicate, stale, background, first touch, viewer version');
