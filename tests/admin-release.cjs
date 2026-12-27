const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const worker=fs.readFileSync('worker/sound-worker.js','utf8');
const events=[],sockets=[];
const roomClass=worker.slice(worker.indexOf('export class BandRoom')+7,worker.indexOf('export const fullApi',worker.indexOf('export class BandRoom')));
const Room=vm.runInNewContext('('+roomClass+')',{roleOf:k=>'',fetch:async()=>({ok:true,text:async()=>'<meta name="sooho-list" content="2026-12-28 04:49">'})});
const room=new Room({getWebSockets:()=>sockets,storage:Object.assign(new Map(),{put:Map.prototype.set})},{ADMIN_KEY:'a',VIEW_KEY:'v'});
const ctx={roleOf:eval('('+worker.slice(worker.indexOf('function roleOf('),worker.indexOf('\n}',worker.indexOf('function roleOf('))+2)+')')};
const authenticate=vm.runInNewContext('('+roomClass+')',ctx).prototype.webSocketMessage;
for(const key of ['v','a']){
 const ws={data:{release:true},serializeAttachment(d){this.data=d},deserializeAttachment(){return this.data},close(){this.closed=true},send(m){events.push([key,m])}};
 sockets.push(ws);authenticate.call(room,ws,key);
}
assert(sockets[0].closed);
(async()=>{
 await room.checkRelease();await room.checkRelease();
 assert.deepEqual(events,[['a','ready'],['a','released']]);
 for(const role of ['member','admin']){
  const callbacks={},ws=[];
  const win={addEventListener:(e,f)=>callbacks[e]=f,dispatchEvent:()=>{}};
  win.top=win;
  vm.runInNewContext(fs.readFileSync('release-tone.js','utf8'),{window:win,navigator:{onLine:true},document:{addEventListener(){}},localStorage:{getItem:k=>k==='gpv.role'?role:'test'},sessionStorage:{getItem:()=>null},WebSocket:class{constructor(){ws.push(this);this.readyState=0}}});
  callbacks.pageshow();callbacks.focus();assert.equal(ws.length,role==='admin'?1:0);
 }
 console.log('member excluded, admin notified once');
})();
