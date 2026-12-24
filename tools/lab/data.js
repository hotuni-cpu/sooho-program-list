const fs=require('fs'),A='/tmp/mdb/MDBDrums/MDB Drums/annotations/';
const rd=f=>fs.readFileSync(f,'utf8').trim().split('\n').map(l=>l.trim().split(/\s+/));
exports.load=()=>fs.readdirSync(A+'beats').map(f=>{
  const id=f.replace('_MIX.beats',''),B=rd(A+'beats/'+f).map(r=>[+r[0],+r[1]]),H=rd(A+'class/'+id+'_class.txt').map(r=>[+r[0],r[1]]);
  const d0=B.findIndex(b=>b[1]===1);let d1=B.length-1;while(B[d1][1]!==1)d1--;
  const beats=B.slice(d0,d1+1),t=beats.map(b=>b[0]),bars=[];beats.forEach((b,i)=>{if(b[1]===1)bars.push(i);});
  const notes=[];
  for(const [s,c] of H){const cls={KD:'k',SD:'s',HH:'h',CY:'c',TT:'t'}[c];if(!cls||s<t[0]-.04||s>=t.at(-1)-.04)continue;
    let i=0;while(i<t.length-2&&s>=t[i+1]-.04)i++;const fr=(s-t[i])/(t[i+1]-t[i]);
    let q=null,bd=9;for(const g of [4,3]){const v=Math.round(fr*g)/g,d=Math.abs(v-fr)+(g===3?.03:0);if(d<bd){bd=d;q=v;}}
    notes.push({b:i+q,c:cls,t:s});}
  notes.sort((a,b)=>a.b-b.b);
  const pcm=k=>{const u=fs.readFileSync('/tmp/lab/pcm/'+id+'.'+k);return new Float32Array(u.buffer,u.byteOffset,u.length>>2);};
  return {id:id.replace('MusicDelta_',''),t,bars,notes,mix:pcm('mix'),drum:pcm('drum'),sr:44100};
});
