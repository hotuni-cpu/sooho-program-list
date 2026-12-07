import {__VF,__BB,__HY} from '/home/claude/work/at184/node_modules/@coderline/alphatab/dist/dbg.mjs';
import fs from 'fs';
// SF3 안의 샘플마다 alphaTab 의 Vorbis 풀기로 풀어 본다 → 길이·크기. 사용: node vchk.mjs a.sf3 ...
for(const f of process.argv.slice(2)){
  const b=fs.readFileSync(f);const find=(id)=>{const i=b.indexOf(id);return [i+8,b.readUInt32LE(i+4)];};
  const [so,sl]=find('smpl');const [ho,hl]=find('shdr');const bad=[];let n=0;
  for(let o=ho;o+46<=ho+hl-46;o+=46){const name=b.subarray(o,o+20).toString('latin1').replace(/\0.*$/,'');const st=b.readUInt32LE(o+20),en=b.readUInt32LE(o+24);n++;
    try{const s=new __VF(__BB.fromBuffer(new Uint8Array(b.subarray(so+st,so+en)))).streams[0].samples;let pk=0;for(let i=0;i<s.length;i++){const v=Math.abs(s[i]);if(v>pk)pk=v;}
      if(!(s.length>1000)||!(pk>0.01)||!(pk<1.5))bad.push(name+':'+s.length+':'+pk.toFixed(3));}catch(e){bad.push(name+':ERR '+String(e.message||e).slice(0,60));}}
  let np=-1;try{const h=new __HY();h.load(__BB.fromBuffer(new Uint8Array(b)));np=h.phdrs.length-1;}catch(e){np='ERR '+e.message;}
  console.log(f.split('/').pop(),'프리셋',np,'샘플',n,bad.length?('나쁨 '+bad.length+' '+bad.slice(0,6).join(' | ')):'모두 풀림');
}
