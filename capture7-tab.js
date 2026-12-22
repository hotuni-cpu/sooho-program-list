/* 이미 사용자가 공유한 탭의 악보만 읽는다. 오디오·녹화 파일·원격 전송은 쓰지 않는다. */
(function(root){
  'use strict';
  function canvas(w,h){
    const c=document.createElement('canvas');
    c.width=w;
    c.height=h;
    return c;
  }
  // 영역을 고르지 않았을 때 처음 보이는 종이와 실제 보표를 함께 확인한다.
  async function locate(player,signal,width,height){
    if(root.SoohoDrums){
      const w=Math.min(1440,width),h=Math.round(w*height/width),c=canvas(w,h),g=c.getContext('2d');
      g.drawImage(player,0,0,w,h);
      const r=root.SoohoDrums.region({w,h,data:g.getImageData(0,0,w,h).data});
      if(r)return {x:r.x/w,y:r.y/h,w:r.w/w,h:r.h/h};
    }
    const probe=canvas(Math.min(480,width),Math.max(8,Math.round(Math.min(480,width)*height/width)));
    const ctx=probe.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(player,0,0,probe.width,probe.height);
    const small={w:probe.width,h:probe.height,data:ctx.getImageData(0,0,probe.width,probe.height).data};
    const view=await Cap7.survey({width:small.w,height:small.h,duration:1,grab:async()=>small},{mode:'page'});
    signal.throwIfAborted();
    if(!view.auto) return;
    const box=view.region,r={x:box.x*width/small.w,y:box.y*height/small.h,w:box.w*width/small.w,h:box.h*height/small.h}, scale=Math.min(1,1680/r.w,920/r.h);
    probe.width=Math.round(r.w*scale); probe.height=Math.round(r.h*scale);
    ctx.drawImage(player,r.x,r.y,r.w,r.h,0,0,probe.width,probe.height);
    const split=Cap7.splitSystems({w:probe.width,h:probe.height,data:ctx.getImageData(0,0,probe.width,probe.height).data});
    if(!split.systems.some(s=>s.lines>=4)) return;
    return {x:r.x/width,y:r.y/height,w:r.w/width,h:r.h/height};
  }

  // 짧은 구간 안에서만 임시 그림을 찾아간다. 탭을 공유한 시각은 원곡 시각에 쓰지 않는다.
  function batchSource(frames,w,h,signal){
    const scratch=canvas(1,1), ctx=scratch.getContext('2d',{willReadFrequently:true});
    let last=null, image=null;
    return {
      width:w,height:h,duration:frames.length/3,
      async grab(t,rect,ow,oh){
        signal.throwIfAborted();
        const blob=frames[Math.min(frames.length-1,Math.max(0,Math.round(t*3)))];
        if(blob!==last){
          if(image) image.close();
          image=await createImageBitmap(blob);
          last=blob;
          signal.throwIfAborted();
        }
        if(scratch.width!==ow) scratch.width=ow;
        if(scratch.height!==oh) scratch.height=oh;
        const r=rect||{x:0,y:0,w,h};
        ctx.drawImage(image,r.x,r.y,r.w,r.h,0,0,ow,oh);
        return {w:ow,h:oh,data:ctx.getImageData(0,0,ow,oh).data};
      },
      clear(){
        if(image) image.close();
        scratch.width=scratch.height=0;
      }
    };
  }

  function collect(player,signal,opt){
    const shot=canvas(1,1), ctx=shot.getContext('2d',{alpha:false});
    let region=opt.region, pending=[], total=0, seen=0, pixels=0, end=false;
    let timer, reader, resolve, reject, active, sample, error, limit=false, next=0;
    const lines=[], overlap=7, guitarState={};
    let guitar=0, missing=0;
    const result=new Promise((ok,no)=>{ resolve=ok; reject=no; });

    async function process(frames){
      if(!frames.length) return;
      const width=shot.width, height=shot.height, src=batchSource(frames,width,height,signal);
      try{
        const part=await Cap7.run(src,{guitarState,guitar:opt.guitar,mode:opt.mode,perLine:opt.perLine,region:{x:0,y:0,w:width,h:height}});
        signal.throwIfAborted();
        // 잘린 구간 양쪽에서 같은 줄을 읽었을 때만 겹친 부분을 걷어 낸다.
        // 떨어져서 다시 나오는 후렴은 원래 순서대로 남긴다.
        if(part.info.guitar){
          guitar=part.info.guitar;
          missing+=part.info.missing;
        }
        const found=part.systems.filter(s=>s.lines>=4);
        let skip=0;
        for(let n=Math.min(6,lines.length,found.length); n>0; n--){
          if(!found[0].flow && found[n-1].t>overlap/3) continue;
          if(found.slice(0,n).every((s,i)=>Cap7.sameMeasures(lines[lines.length-n+i],s))){
            skip=n; break;
          }
        }
        for(const row of found.slice(skip)){
          if(pixels+row.w*row.h>40000000){ limit=true; break; }
          pixels+=row.w*row.h;
          delete row.t;
          lines.push(row);
        }
        opt.progress(total,lines.length,region);
      }finally{ src.clear(); }
    }

    async function grab(frame){
      const source=frame||player;
      const width=frame?frame.displayWidth:player.videoWidth;
      const height=frame?frame.displayHeight:player.videoHeight;
      if((!frame && player.readyState<2) || !width || !height) return;
      if(!region){
        region=await locate(source,signal,width,height);
        if(!region || end) return;
      }
      const w=region.w*width, h=region.h*height;
      if(!total){
        const scale=Math.min(1,1920/w,1080/h,Math.sqrt(1450000/(w*h)));
        shot.width=Math.max(1,Math.round(w*scale)); shot.height=Math.max(1,Math.round(h*scale));
      }
      ctx.drawImage(source,region.x*width,region.y*height,w,h,0,0,shot.width,shot.height);
      const image=await new Promise(ok=>shot.toBlob(ok,'image/jpeg',.96));
      signal.throwIfAborted();
      if(!image) throw new Error('탭의 영상 장면을 읽지 못했습니다.');
      total++; pending.push(image); seen+=image.size;
      if(total===1 || total%3===0) opt.progress(total,lines.length,region);
      // 캡처 중에도 처리한다. 길어진 영상 전체나 여러 구간을 쌓아 두지 않는다.
      if(!active && (pending.length>=90 || (seen>12*1024*1024 && pending.length>overlap+2))){
        const batch=pending;
        pending=batch.slice(-overlap);
        seen=pending.reduce((n,x)=>n+x.size,0);
        active=process(batch).catch(e=>{error=e;}).finally(()=>{
          active=null;
          if(error || limit) finish();
        });
      }else if(pending.length>=180 || seen>32*1024*1024){
        limit=true;
        finish();
      }
    }

    function tick(frame){
      const at=performance.now();
      if(end || sample || at<next){ if(frame) frame.close(); return; }
      clearTimeout(timer);
      next=at+(region?325:600);
      sample=grab(frame).catch(e=>{ error=e; finish(); }).finally(()=>{
        if(frame) frame.close();
        sample=null;
        if(!end) timer=setTimeout(tick,Math.max(20,next+10-performance.now()));
      });
    }

    // 다른 탭을 보는 동안 타이머가 느려져도 영상 트랙에서 새 장면을 받는다.
    // 정지 화면이나 프레임 읽기를 지원하지 않는 환경에서는 일반 타이머가 맡는다.
    async function pump(){
      if(!root.MediaStreamTrackProcessor) return;
      try{
        const track=player.srcObject.getVideoTracks()[0];
        const processor=new MediaStreamTrackProcessor({track,maxBufferSize:1});
        reader=processor.readable.getReader();
        while(!end){
          const frame=await reader.read();
          if(frame.done) break;
          tick(frame.value);
        }
      }catch(e){ /* 타이머를 유지한다. */ }
    }

    function finish(){
      if(end) return;
      end=true;
      clearTimeout(timer);
      if(reader) reader.cancel().catch(()=>{});
      opt.stop();
      Promise.resolve().then(async()=>{
        await sample;
        await active;
        signal.throwIfAborted();
        if(error) throw error;
        if(pending.length && (total===pending.length || pending.length>overlap)) await process(pending);
        signal.throwIfAborted();
        if(guitar && !lines.length) throw new Error('선택한 기타의 6줄 타브를 찾지 못했습니다. 두 타브가 모두 보이는지 확인해 주세요.');
        if(!lines.length) throw new Error('악보 줄이 보이지 않습니다. 유튜브 영상에서 악보를 크게 띄운 뒤 미리보기에서 악보 부분을 직접 선택해 주세요.');
        const systems=guitar ? lines.filter(s=>s.guitar===guitar) : lines;
        resolve({systems,region:null,limited:limit,info:{guitar,missing}});
      }).catch(reject).finally(()=>{
        pending=[]; shot.width=shot.height=0;
        signal.removeEventListener('abort',finish);
      });
    }
    signal.addEventListener('abort',finish,{once:true});
    tick();
    pump();
    return {finish,result};
  }
  root.Cap7Tab={collect};
})(window);
