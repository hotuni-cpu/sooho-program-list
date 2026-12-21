/* PC에서 명시적으로 요청한 곡만 처리한다. 기존 분리 음원·공유 파일은 변경하지 않는다. */
(function(){
  'use strict';
  const dir='D:/AI/sooho-models/', script='D:/AI/sooho-program-list/pc-helper/guitar_roformer.py';
  let context,player,seq=0;
  const state=window.SoohoGuitar={job:null,act,stopPreview};
  function stopPreview(){
    seq++;
    if(player){player.stop();player.disconnect();player=null;}
  }
  function tell(text){
    const el=document.getElementById('guitarStatus');
    if(el)el.textContent=text;
  }
  async function hear(special,{E,meta,at,current}){
    const id=seq;
    context??=new AudioContext();
    await context.resume();
    const pcm=await E.stemInt16(meta.key,'guitar',special?meta.at:0);
    if(id!==seq||!current())return;
    if(!pcm)throw Error('기본 분리본에는 기타 트랙이 없습니다.');
    const frames=pcm.length>>1, start=Math.max(0,Math.min(Math.round(at*E.SR),frames-E.SR*8));
    const n=Math.min(frames-start,E.SR*8);
    if(!n)throw Error('비어 있는 기타 트랙입니다.');
    const buffer=context.createBuffer(2,n,E.SR);
    for(let c=0;c<2;c++){
      const a=buffer.getChannelData(c);
      for(let i=0;i<n;i++)a[i]=pcm[2*(i+start)+c]/32768*Math.min(1,i/128,(n-i)/1024);
    }
    const src=player=context.createBufferSource();
    src.buffer=buffer;src.connect(context.destination);
    src.onended=()=>{src.disconnect();if(src===player){player=null;tell('같은 구간을 다시 비교하거나 적용하세요.');}};
    tell((special?'기타 전용':'기본')+' 듣는 중 · '+(start/E.SR).toFixed(1)+'초부터');
    src.start();
  }
  async function separate({E,meta,bytes,current,refresh}){
    if(state.job)return;
    if(!bytes?.length)throw Error('원곡을 먼저 연결해 주세요.');
    const job=state.job={status:'PC 도우미 확인 중…',cancel:false};
    let pc,cp;
    const id=crypto.randomUUID().replaceAll('-',''), input=dir+'jobs/'+id+'.pcm',output=dir+'jobs/'+id+'.out';
    const check=()=>{if(job.cancel||!current())throw Error('기타 전용 분리를 중지했습니다. 기존 소리는 그대로입니다.');};
    const report=t=>{job.status=t;tell(t);};
    refresh();
    try{
      pc=await window.SoohoPC?.desktop();
      if(!pc)throw Error('연결된 수호 PC 도우미가 필요합니다.');
      if(!await pc.fs.exists(script)||!await pc.fs.exists(dir+'becruily_guitar.ckpt'))throw Error('이 PC에 기타 전용 엔진이나 모델이 설치되어 있지 않습니다.');
      const python=(await pc.os.homedir())+'/AppData/Local/Programs/Python/Python312/python.exe';
      check();
      report('원곡 준비 중…');
      const audio=await E.decode(bytes);
      check();
      const pcm=new Int16Array(audio.left.length*2);
      for(let i=0;i<audio.left.length;i++){
        pcm[2*i]=Math.round(Math.max(-1,Math.min(1,audio.left[i]))*32767);
        pcm[2*i+1]=Math.round(Math.max(-1,Math.min(1,audio.right[i]))*32767);
      }
      await pc.fs.mkdir(dir+'jobs',{recursive:true});
      await pc.fs.writeFile(input,new Uint8Array(pcm.buffer));
      check();
      report('기타 전용 모델 준비 중…');
      await new Promise((resolve,reject)=>{
        cp=pc.childProcess.spawn(python,[script,id]);
        job.abort=()=>cp.kill().catch(()=>{});
        cp.stdout.on('data',text=>{
          const m=String(text).match(/(\d+)\/(\d+)/g)?.pop();
          if(m)report('기타 전용 분리 중 · '+m);
          if(!current())job.abort();
        });
        cp.on('error',()=>reject(Error('PC에서 기타 전용 엔진을 실행하지 못했습니다.')));
        cp.on('exit',code=>code===0||job.cancel?resolve():reject(Error('기타 분리를 마치지 못했습니다. PC 모델과 Python 설치를 확인하세요.')));
      });
      job.abort=null;check();
      const data=await pc.fs.readFile(output);
      if(data.byteLength!==pcm.byteLength)throw Error('분리 길이가 원곡과 달라 기존 소리를 유지합니다.');
      const guitar=new Int16Array(data.buffer,data.byteOffset,data.byteLength/2);
      const other=await E.stemInt16(meta.key,'other'),old=await E.stemInt16(meta.key,'guitar');
      if(!other||Math.abs(other.length-guitar.length)>E.SR/5||old&&old.length!==other.length)
        throw Error('기존 분리 음원 길이를 확인해 주세요.');
      const next=new Int16Array(other.length);
      next.set(guitar.subarray(0,next.length));
      let peak=0;
      // 나머지 파트와 합친 음량이 달라지지 않도록 기타 차이만 그 외에 반영한다.
      for(let i=0;i<next.length;i++){
        const sum=other[i]+(old?.[i]||0);
        next[i]=Math.max(sum-32767,Math.min(sum+32768,next[i]));
        other[i]=sum-next[i];
        peak=Math.max(peak,Math.abs(next[i]));
      }
      if(peak<50)throw Error('기타 신호가 너무 작아 기본 분리본을 유지합니다.');
      check();
      await E.saveGuitar(meta,next,other);
    }finally{
      if(pc)for(const f of [input,output])try{await pc.fs.rm(f,{force:true});}catch(_){}
      state.job=null;refresh();
    }
  }
  async function act(action,opts){
    stopPreview();
    if(action==='ro-stop'){if(state.job){state.job.cancel=true;state.job.abort?.();}return;}
    if(action==='ro-run')return separate(opts);
    if(action==='ro-use'){
      await opts.E.chooseGuitar(opts.meta,opts.E.guitarChoice(opts.meta)==='special'?'base':'special');
      if(opts.current())opts.reset();
    }else await hear(action==='ro-special',opts);
  }
})();
