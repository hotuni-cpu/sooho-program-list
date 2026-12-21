importScripts('../lame.min.js');
let enc;
const parts=[];
function pcm(samples){
 return Int16Array.from(samples,x=>Math.round(Math.max(-1,Math.min(1,x))*32767));
}
onmessage=({data})=>{
 try{
  if(data.finish){
   if(!enc)throw Error('음원 데이터가 없습니다.');
   parts.push(new Uint8Array(enc.flush()));
   postMessage(new Blob(parts,{type:'audio/mpeg'}));return;
  }
  for(const {l,r,sr} of data.blocks){
   if(!enc)enc=new lamejs.Mp3Encoder(2,sr,192);
   const left=pcm(l),right=pcm(r);
   for(let i=0;i<l.length;i+=1152){
    const chunk=enc.encodeBuffer(left.subarray(i,i+1152),right.subarray(i,i+1152));
    if(chunk.length)parts.push(new Uint8Array(chunk));
   }
  }
  postMessage({ok:true});
 }catch{postMessage({error:'MP3 변환을 완료할 수 없습니다.'})}
};