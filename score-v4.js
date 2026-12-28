/* V4 semantic score reconstruction. The output renderer never reads source pixels. */
(function(root){'use strict';
const V='4.4.90', E=()=>root.ScoreV3, clamp=(v,a,b)=>Math.min(b,Math.max(a,v)), mid=a=>a.slice().sort((a,b)=>a-b)[a.length>>1], cx=b=>(b[0]+b[2])/2, cy=b=>(b[1]+b[3])/2, bw=b=>b[2]-b[0]+1,bh=b=>b[3]-b[1]+1, overlap=(a,b,p=0)=>a[0]<=b[2]+p&&a[2]>=b[0]-p&&a[1]<=b[3]+p&&a[3]>=b[1]-p;
function runs(a,join=0){let o=[],s=-1,last=-1;for(let i=0;i<a.length;i++)if(a[i]){if(s<0)s=i;else if(i-last>join+1){o.push([s,last]);s=i;}last=i;}if(s>=0)o.push([s,last]);return o;}
function boxUnion(a,b){return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])];}
function pixels(g,w,h,x,y){return x>=0&&x<w&&y>=0&&y<h?g[y*w+x]:255;}
function maskBox(g,w,h,b){const l=clamp(Math.floor(b[0]),0,w),r=clamp(Math.ceil(b[2])+1,0,w);if(r<=l)return;for(let y=Math.max(0,Math.floor(b[1]));y<=Math.min(h-1,Math.ceil(b[3]));y++)g.fill(255,y*w+l,y*w+r);}
function ink(g,w,h,b,threshold=175){let n=0;for(let y=Math.max(0,Math.floor(b[1]));y<=Math.min(h-1,Math.ceil(b[3]));y++)for(let x=Math.max(0,Math.floor(b[0]));x<=Math.min(w-1,Math.ceil(b[2]));x++)if(g[y*w+x]<threshold)n++;return n;}
function normalized(g,w,h){let hist=new Uint32Array(256);for(let i=0;i<g.length;i+=4)hist[g[i]]++;let n=0,white=255;for(;white>180;white--){n+=hist[white];if(n>=g.length*.075)break;}if(white>=248)return g;return Uint8Array.from(g,v=>Math.min(255,Math.round(v*255/white)));}
function strictBars(g,w,h,s){
let G=s.gap,bars=[],top=Math.ceil(s.top),bot=Math.floor(s.bot),total=bot-top+1;
function probe(x){let full=0,continuous=0,run=0,broad=0;let side=Math.max(2,Math.round(G*.25));let gaps=[];
for(let y=top;y<=bot;y++){if(pixels(g,w,h,x,y)<200){full++;run++;continuous=Math.max(continuous,run);}else run=0;
if(!s.lines.some(l=>y>=l.a-1&&y<=l.b+1)&&(pixels(g,w,h,x-side,y)<150||pixels(g,w,h,x+side,y)<150))broad++;}
for(let i=1;i<s.lines.length;i++){let a=Math.ceil(s.lines[i-1].b+1),b=Math.floor(s.lines[i].a-1),hit=0,n=0;for(let y=a;y<=b;y++){n++;if(pixels(g,w,h,x,y)<195)hit++;}if(n)gaps.push(hit/n);}
return {x,full:full/total,continuous:continuous/total,broad,gaps};}
function good(p){return p.full>=.87&&p.continuous>=.65&&p.broad<=G*.28;}
for(let x of s.bars){let c=Math.round(x);let ps=[c,c-1,c+1].filter(x=>x>=s.x0&&x<=s.x1).map(probe).filter(good).sort((a,b)=>b.full-a.full||b.continuous-a.continuous);if(ps.length)bars.push(ps[0].x);}
 // Independently recover a narrow, almost continuous line across every string space.
 // A gap of one or two faded pixels is allowed; isolated fret digits are not enough.
let hits=[];
for(let x=Math.ceil(s.x0);x<=Math.floor(s.x1);x++){if(bars.some(b=>Math.abs(b-x)<Math.max(2,G*.30)))continue;let p=probe(x);
if(p.full>=.86&&p.gaps.length===s.lines.length-1&&p.gaps.every(v=>v>=.78)&&p.broad<=G*.22)hits.push(p);}
for(let p of hits.sort((a,b)=>b.full-a.full||b.continuous-a.continuous)){if(!bars.some(b=>Math.abs(b-p.x)<Math.max(2,G*.30)))bars.push(p.x);}
{const sn=E().stemNotBar;if(sn)bars=bars.filter(x=>!sn(g,w,h,s.top,s.bot,G,x));}
return bars.sort((a,b)=>a-b);}
function getRhythm(g,w,h,s,ds,rests){let G=s.gap, result={stems:[],beams:[],flags:[],missing:[]};const notes=ds.filter(d=>!d.reject).map(d=>d.x).sort((a,b)=>a-b).filter((x,i,a)=>!i||x-a[i-1]>G*.40);for(let dir of [-1,1]){let edge=dir<0?s.top:s.bot;let y0=clamp(Math.floor(Math.min(edge+dir*G*3.0,edge+dir*G*.10)),0,h-1),y1=clamp(Math.ceil(Math.max(edge+dir*G*3.0,edge+dir*G*.10)),0,h-1);if(y1-y0<G*.5)continue;
/* 줄에서 멀리 떨어진 박자 줄 (V4.4.68, 2026-12-08 수호: 「여기서 짧은 기둥은 2분음표였네」 — 범진 「인사」 영상 악보): 박자 기둥이 맨 아랫줄 0.9칸 아래에서 시작해 3.5칸 아래까지 내려가고(전에는 3칸까지만 봐서 끝이 잘림 → 그 아래의 빔·꼬리·점을 못 봄),
   2분음표는 아래 끝은 같고 위가 없는 짧은 기둥(1칸)이다(전에는 줄에서 멀다고 버려 기둥 없는 음이 됨). 숫자 아래 기둥 3개 이상이 3칸 창을 넘어가면 그 줄은 4.3칸까지 보고(ext), 긴 기둥들의 아래 끝(farRef)과 끝이 같은 짧은 기둥을 2분음표 기둥(half)으로 받는다 */
let ext=false,farRef=0;if(dir>0){const fs=[],yE=clamp(Math.ceil(edge+G*4.3),0,h-1);for(const n of notes){let got=null;for(let x=Math.max(0,Math.round(n-G*.3));x<=Math.min(w-1,Math.round(n+G*.3))&&!got;x++){let y=Math.round(edge+G*.67);while(y<=edge+G*1.3&&pixels(g,w,h,x,y)>=195)y++;if(y>edge+G*1.3)continue;let b=y;while(b<yE&&pixels(g,w,h,x,b+1)<195)b++;if(b>y1+1&&b<yE&&b-y+1<=G*3.3)got=b;}if(got!=null)fs.push(got);}
if(fs.length>=3){fs.sort((a,b)=>a-b);farRef=fs[fs.length>>1];ext=true;y1=yE;result.ext=true;}}
let candidates=[];for(let x=Math.max(0,Math.floor(s.x0));x<=Math.min(w-1,s.x1);x++){let v=[];for(let y=y0;y<=y1;y++)v.push(pixels(g,w,h,x,y)<195);for(let [a,b] of runs(v,1)){a+=y0;b+=y0;let len=b-a+1,near=dir<0?b:a,far=dir<0?a:b;if(len<G*.65||len>G*(ext?3.3:2.85)||Math.abs(far-edge)<G*.70)continue;let anchor=notes.find(n=>Math.abs(n-x)<G*.38);const half=ext&&anchor!=null&&len<=G*1.7&&Math.abs(near-edge)>G*1.6&&Math.abs(far-farRef)<=G*.3;/* 줄에서 떨어진 박자 기둥(자습 2026-12-06 (나), 기타프로식 그림: 기둥이 맨 아랫줄 0.8~1.2칸 아래에서 시작) — 숫자 바로 아래의 긴 기둥만 받음 */if(Math.abs(near-edge)>G*.67&&!half&&!(dir>0&&anchor!=null&&Math.abs(near-edge)<=G*1.3&&len>=G*1.2))continue;let nearBar=s.bars.some(b=>Math.abs(b-x)<G*.22);if(nearBar)continue;/* 점2분: 짧은 기둥의 아래 끝 바로 오른쪽에 붙은 점(기둥과 닿아 있기도 해서 보통의 점 찾기(stemDots)는 놓친다) */let hdot=false;if(half){let n=0,n2=0;for(let yy=Math.round(far-G*.5);yy<=Math.round(far+G*.1);yy++){for(let xx=x+Math.max(2,Math.round(G*.2));xx<=x+Math.round(G*.75);xx++)if(pixels(g,w,h,xx,yy)<150)n++;for(let xx=x+Math.round(G*.95);xx<=x+Math.round(G*1.3);xx++)if(pixels(g,w,h,xx,yy)<150)n2++;}hdot=n>=Math.max(2,G*G*.025)&&n2===0;}candidates.push(half?{x,a,b,len,anchor,dir,edge,far,near,half:true,dot:hdot}:{x,a,b,len,anchor,dir,edge,far,near});}}candidates.sort((a,b)=>(b.anchor!=null)-(a.anchor!=null)||b.len-a.len);let stems=[];for(let q of candidates){if(stems.some(t=>Math.abs(t.x-q.x)<G*.42))continue;if(q.anchor==null&&q.len<G*1.05)continue;stems.push(q);}
// Recover broken vertical strokes only near an independently detected fret digit.
for(const anchor of notes){if(stems.some(t=>Math.abs(t.x-anchor)<G*.45)||s.bars.some(b=>Math.abs(b-anchor)<G*.35))continue;let best=null;for(let x=Math.max(0,Math.round(anchor-G*.25));x<=Math.min(w-1,Math.round(anchor+G*.25));x++){let bits=[];for(let y=y0;y<=y1;y++)bits.push(pixels(g,w,h,x,y)<185);for(let [a,b] of runs(bits,Math.max(1,Math.round(G*.18)))){let len=b-a+1,near=dir<0?b+y0:a+y0,far=dir<0?a+y0:b+y0;if(len<G*.78||len>G*2.85||Math.abs(near-edge)>G*.85||Math.abs(far-edge)<G*.85)continue;let count=bits.slice(a,b+1).filter(Boolean).length;if(count/len<.72)continue;let strength=count-Math.abs(x-anchor)*.5;if(!best||strength>best.strength)best={x,a:a+y0,b:b+y0,len,near,far,edge,anchor,dir,strength,recovered:true};}}if(best)stems.push(best);}
stems.sort((a,b)=>a.x-b.x);/* 꼬리가 줄 쪽으로 길게 휘어 올라오는 악보(alphaTab 등): 꼬리의 굵은 끝을 기둥으로 잘못 잡던 것을 뺀다 — 왼쪽 0.4~1.0칸에 더 긴 기둥이 있고 그 사이가 비스듬한 잉크로 끊김 없이 이어지면 꼬리 (V4.4.44) */stems=stems.filter(q=>!stems.some(t=>t!==q&&t.dir===q.dir&&q.x-t.x>=G*.4&&q.x-t.x<=G*1.0&&Math.abs(t.far-edge)>Math.abs(q.far-edge)+G*.4&&(()=>{let y0=Math.min(q.far,t.far),y1=Math.max(q.far,t.far);for(let x=Math.round(t.x)+2;x<Math.round(q.x);x++){let hit=false;for(let y=Math.round(y0);y<=Math.round(y1)&&!hit;y++)if(pixels(g,w,h,x,y)<150)hit=true;if(!hit)return false;}return t.flagged=true;})()));/* 박자 줄을 덮는 빔(V4.4.74, 2026-12-09 밤 자습 (나), 보관함 곡 1x32awj 3쪽): 타브 위의 가로선(박자 줄)이 악보 폭 전체로 지나가고 굵은 8분 빔이 그 선을 위아래로 덮는다. 선이 지나는 행은 막대가 너무 길어(18칸 넘음) 건너뛰어 빔 하나가 선 위·아래 두 토막(= 16분)으로 남았다 → 두 토막 사이 행이 모두 「폭의 60% 넘게 진한 가로선 행」이면 한 빔으로 이음 */const lineRows={},lineRow=y=>{if(lineRows[y]!=null)return lineRows[y];let n=0;for(let x=Math.max(0,Math.floor(s.x0));x<=Math.min(w-1,s.x1);x++)if(pixels(g,w,h,x,y)<150)n++;return lineRows[y]=n>=(s.x1-s.x0)*.6;},lineGap=(a,b)=>{if(b-a<2||b-a>Math.max(3,G*.3))return false;for(let y=a+1;y<b;y++)if(!lineRow(y))return false;return true;};let beams=[];for(let y=y0;y<=y1;y++){if(Math.abs(y-edge)<G*.64)continue;let a=[];for(let x=0;x<w;x++)a.push(x>=s.x0&&x<=s.x1&&pixels(g,w,h,x,y)<150);for(let [l,r] of runs(a,1)){if(r-l<G*1.03||r-l>G*18)continue;if(s.bars.some(x=>x>l+G*.25&&x<r-G*.25))continue;let members=stems.filter(t=>t.x>=l-G*.25&&t.x<=r+G*.25&&y>=t.a-G*.85&&y<=t.b+G*.85);let ends=[];for(let X=l;X<=r;X++){let n=0;for(let d=Math.round(G*.22);d<=Math.round(G*1.45);d++){let Y=y-dir*d;if(pixels(g,w,h,X,Y)<170)n++;}if(n>=G*.42)ends.push(X);}let distinct=ends.length>1&&ends[ends.length-1]-ends[0]>G*.65;/* 줄에서 먼 가사 글자(자습 2026-12-05, 저장된 원본 c1r4qhg1): 한글 가로획(ㅡ·ㅗ·ㅠ)을 아래쪽 빔으로, 그 위 획(ㅇ)을 기둥 끝으로 읽었다. 기둥이 2개 안 잡힌 막대는 그 끝 세로획 하나라도 줄과 막대 사이 40%·60% 자리까지 이어져 있어야 빔 */if(members.length<2&&distinct&&!ends.some(X=>[.4,.6].every(f=>{const Y=Math.round(edge+(y-edge)*f);return pixels(g,w,h,X,Y)<170||pixels(g,w,h,X-1,Y)<170||pixels(g,w,h,X+1,Y)<170;})))distinct=false;if(members.length<2&&!distinct)continue;let hit=beams.find(b=>(y-b.last<=1||lineGap(b.last,y))&&Math.abs(b.l-l)<G*.35&&Math.abs(b.r-r)<G*.35);if(hit){hit.y=(hit.y*hit.n+y)/(hit.n+1);hit.last=y;hit.n++;hit.l=Math.min(hit.l,l);hit.r=Math.max(hit.r,r);}else beams.push({l,r,y,n:1,last:y,dir});}}
// Adjacent beams retain their separate levels; no inferred second beam.
beams=beams.filter(b=>{if(b.n>=Math.max(2,G*.10))return true;if(b.n!==1||G>13)return false;const support=stems.filter(t=>t.anchor!=null&&t.x>=b.l-G*.25&&t.x<=b.r+G*.25&&Math.abs(t.far-b.y)<=G*.55);return support.length>=2&&support[support.length-1].x-support[0].x>=G*.75&&ink(g,w,h,[b.l,b.y,b.r,b.y],115)>=(b.r-b.l+1)*.8;});
// Restore stem locations attached to a detected beam, including notes whose digit is damaged.
for(let b of beams){let cols=new Uint8Array(w);for(let x=Math.max(0,b.l-1);x<=Math.min(w-1,b.r+1);x++){let n=0,last=b.y;for(let d=Math.ceil(G*.35);d<=Math.round(Math.abs(edge-b.y)-G*.14);d++){let y=Math.round(b.y-dir*d);if(pixels(g,w,h,x,y)<185){n++;last=y;}}/* 맨 바깥 줄 자체는 세지 않는다: 빔 아래의 점(점음표)과 줄이 합쳐져 기둥으로 잘못 살아나던 것을 막음 (V4.4.35) */if(n>=G*.37)cols[x]=1;}for(let [l,r] of runs(cols,0)){if(r-l>G*.32)continue;let x=(l+r)/2;if(stems.some(t=>Math.abs(t.x-x)<G*.42))continue;let anchor=notes.find(n=>Math.abs(n-x)<G*.42),near=edge+dir*G*.22;stems.push({x,a:Math.min(b.y,near),b:Math.max(b.y,near),len:Math.abs(b.y-near),anchor,dir,edge,far:b.y,near,beam:true});}}stems.sort((a,b)=>a.x-b.x);/* 숫자 없는 맨 기둥(자습 2026-12-03, gpbench 「붙임줄·해머링」): 붙임줄 뒤 4분음표는 숫자를 쓰지 않고 기둥만 있다(alphaTab·3번 악보). 전에는 숫자·빔·꼬리가 없는 기둥을 코드 글자의 획으로 보고 버려 그 박이 통째로 빠졌다. 숫자가 붙은 기둥이 3개 넘게 있고, 이 기둥의 줄 쪽 끝과 먼 끝이 그 기둥들의 가운데값과 0.2칸 안으로 같으면 음표 기둥으로 받는다(숫자 다시 읽기는 하지 않음) */const anc0=stems.filter(q=>q.anchor!=null&&!q.recovered),bareStem=t=>{const A=anc0.filter(q=>q.dir===t.dir);if(A.length<3)return false;const md=v=>v.slice().sort((a,b)=>a-b)[v.length>>1];return Math.abs(t.far-md(A.map(q=>q.far)))<G*.2&&Math.abs(t.near-md(A.map(q=>q.near)))<G*.2;};for(let t of stems){let attached=beams.filter(b=>t.x>=b.l-G*.22&&t.x<=b.r+G*.22&&Math.abs(b.y-t.far)<G*1.05);if(attached.length){t.far=dir<0?Math.min(t.far,...attached.map(b=>b.y)):Math.max(t.far,...attached.map(b=>b.y));t.beam=true;}if(t.anchor==null){let near=notes.find(x=>Math.abs(x-t.x)<G*.70);if(near!=null&&!t.flagged){
  // The note-column filter can keep the left digit but drop a chord's middle
  // anchor. Save only directly measured, beam-attached strokes for the pair test.
  if(G===14&&s.lines.length===6&&dir===1&&t.beam&&!t.recovered&&!t.inner&&
     t.near>=s.bot+G*.35&&t.len>=G*1.5)(result.pairStems??=[]).push(t);
  continue;
}let left=stems.find(x=>x!==t&&x.anchor!=null&&t.x>x.x&&t.x-x.x<G*.85&&Math.abs(t.far-x.far)<G*.8);if(left&&!t.beam)continue;if(!t.beam&&!t.flagged&&!(t.bare=bareStem(t)))continue;if(!t.bare)/* 맨 기둥은 숫자를 다시 찾지 않음. 꼬리 달린 기둥은 확실한 음: 숫자를 못 찾았으면 다시 읽기 (V4.4.44) */ // unanchored single strokes could be chord symbols
result.missing.push({x:t.x,y:null,box:[t.x-G*.3,s.top,t.x+G*.3,s.bot],kind:'missing'});}
result.stems.push(t);if(t.beam)continue;
// A flag is attached to the free end and curves to the right. Count separate lobes only when supported by multiple columns.
let tip=t.far, votes=[],maxX=0,maxY=0,minQ=1e9;for(let dx=Math.max(2,Math.round(G*.19));dx<=Math.round(G*.86);dx++){let a=[];for(let q=0;q<=Math.round(G*1.65);q++){let yy=Math.round(tip-dir*q);a.push(lineRow(yy)||lineRow(yy-1)||lineRow(yy+1)?null:pixels(g,w,h,Math.round(t.x+dx),yy)<180);if(a[a.length-1]){maxX=Math.max(maxX,dx);maxY=Math.max(maxY,q);}}/* 박자 줄(가로선)과 그 바로 옆 행은 위아래가 모두 진할 때만 진하게 봄 — 선만으로는 꼬리가 되지 않고(기둥 끝이 선 위로 조금 솟은 4분음표를 8분으로 읽던 것), 꼬리를 가로지르는 선이 꼬리를 둘로 끊지도 않음 (V4.4.74) */for(let i=0;i<a.length;i++)if(a[i]===null){let j=i;while(j<a.length&&a[j]===null)j++;const v=i>0&&j<a.length&&a[i-1]&&a[j];for(let k=i;k<j;k++)a[k]=v;i=j-1;}{const f=a.indexOf(true);if(f>=0)minQ=Math.min(minQ,f);}let rr=runs(a,0).filter(r=>r[1]-r[0]+1>=Math.max(1,G*.07));if(rr.length)votes.push(rr.length);}let rightBox=[t.x+G*.15,Math.min(tip,tip-dir*G*1.20),t.x+G*.85,Math.max(tip,tip-dir*G*1.20)];/* 꼬리는 기둥 끝에 붙는다 — 잉크가 끝에서 0.8칸 넘게 떨어져서만 보이면 숫자 쪽에서 나가는 붙임줄 호(맨 아랫줄·맨 윗줄 4분음표를 8분으로 읽던 것, 자습 2026-12-12 V4.4.75) */if(maxX>=G*.28&&maxY>=G*.25&&minQ<=G*.8&&votes.length>=Math.max(2,G*.18)&&ink(g,w,h,rightBox)>=G*G*.035&&!ds.some(d=>!d.reject&&d.x>t.x+G*.4&&d.x<t.x+G*.9&&!(Math.abs(d.y-edge)<G*.3&&(()=>{/* 줄까지 휘어 올라온 꼬리 끝을 숫자(1)로 잘못 읽은 것은 옆 숫자로 치지 않는다 (V4.4.44) */let y0=Math.min(edge,tip),y1=Math.max(edge,tip);for(let x=Math.round(t.x)+2;x<=Math.round(d.x);x++){let hit=false;for(let y=Math.round(y0);y<=Math.round(y1)&&!hit;y++)if(pixels(g,w,h,x,y)<150)hit=true;if(!hit)return false;}return true;})()))){let levels=votes.filter(v=>v>=2).length>=Math.max(3,Math.ceil(votes.length*.65))?2:1;result.flags.push({x:t.x,y:tip,dir,n:levels,g:G});}}
result.beams.push(...beams);}
innerStems(g,w,h,s,ds,result);
return result;}
/* 줄 안 기둥(V4.4.47, 2026-12-01 자습 — 저장된 원본 c1s2d398): 맨 아랫줄(또는 아래쪽 줄) 숫자의 기둥이 타브 줄 밖으로 나가지 않고 줄 안에서 위로 올라가며, 빔·꼬리도 줄 사이에 그려진 악보.
   위의 찾기는 줄 밖(맨 윗줄 위·맨 아랫줄 아래)만 보므로 이런 기둥을 못 찾아 길이를 짐작했다. 기둥을 못 찾은 숫자만 숫자 윗끝에서 위로 가는 가는 세로 획을 찾고,
   그 끝에 붙은 가로 막대(빔, 줄 높이는 뺌)와 오른쪽으로 휘어 내려오는 꼬리를 센다. dir=-1(위로)로 넣어 tabscan 이 그대로 길이를 센다. */
function innerStems(g,w,h,s,ds,result){const G=s.gap,thin=Math.max(3,G*.2),onLine=y=>s.lines.some(l=>y>=l.a-1&&y<=l.b+1),dark=(x,y)=>pixels(g,w,h,x,y)<170;let found=[];
for(const d of ds){if(d.reject||!d.box||d.y<s.top+G*.5)continue;if(result.stems.some(t=>Math.abs(t.x-d.x)<G*.45)||s.bars.some(b=>Math.abs(b-d.x)<G*.45))continue;
 let best=null;for(let x=Math.round(d.x-G*.3);x<=Math.round(d.x+G*.3);x++){let y=d.box[1]-1,lim=d.box[1]-Math.max(2,G*.25);while(y>lim&&!dark(x,y))y--;if(!dark(x,y))continue;let start=y,gap=0,yy=y;for(;yy>s.top-G*.2;yy--){if(dark(x,yy)){gap=0;continue;}if(++gap>1)break;}let tip=yy+gap+1,len=start-tip+1;if(len<G*.9)continue;
  /* 가는 선인지(줄 높이 행과 빔이 붙는 윗끝 0.75칸은 빼고 좌우 폭을 잼), 사이에 다른 숫자(화음)가 없는지 */let n=0,wide=0;for(let q=start-tip>G*1.1?Math.round(tip+G*.75):tip;q<=start;q++){if(onLine(q))continue;n++;let l=x,r=x;while(dark(l-1,q)&&x-l<thin+2)l--;while(dark(r+1,q)&&r-x<thin+2)r++;if(r-l+1>thin)wide++;}if(!n||wide>n*.35)continue;
  if(ds.some(e=>e!==d&&!e.reject&&Math.abs(e.x-d.x)<G*.45&&e.y<d.y-G*.5&&e.y>tip-G*.2))continue;if(!best||len>best.len)best={x,a:tip,b:start,len,anchor:d.x,dir:-1,edge:s.top,far:tip,near:start,inner:true};}
 if(best&&!found.some(t=>Math.abs(t.x-best.x)<G*.42))found.push(best);}
if(!found.length)return;
/* 빔: 기둥 끝(tip) 아래 0~1.1칸 안의 가로 막대. 줄 높이 행은 세지 않음. 기둥 둘을 잇거나(본 빔) 한 기둥에서 0.3칸 이상 뻗은 토막(16분 둘째 빔) */
let beams=[];for(const t of found){for(let y=Math.round(t.far-G*.1);y<=Math.round(t.far+G*1.1);y++){if(onLine(y))continue;for(const side of [-1,1]){let x=Math.round(t.x),r=x;while(dark(r+side,y)&&Math.abs(r-x)<G*18)r+=side;let len=Math.abs(r-x);if(len<G*.3)continue;let l=Math.min(x,r),R=Math.max(x,r);if(s.bars.some(b=>b>l+G*.2&&b<R-G*.2))continue;
  /* 두께가 있는 막대인지(위·아래 한 줄 중 하나라도 같은 폭으로 진함) — 휘어진 꼬리·붙임줄은 한 행만 가로로 길다 */let thick=0;for(let X=l;X<=R;X++)if(dark(X,y-1)||dark(X,y+1))thick++;if(thick<(R-l)*.8)continue;
  let hit=beams.find(b=>y-b.last<=1&&y>=b.y&&Math.abs(b.l-l)<G*.35&&Math.abs(b.r-R)<G*.35);if(hit){hit.l=Math.min(hit.l,l);hit.r=Math.max(hit.r,R);hit.last=Math.max(hit.last,y);}else beams.push({l,r:R,y,n:1,last:y,dir:-1,inner:true});}}}
/* 같은 막대를 여러 행에서 잡은 것은 위에서 합침. 기둥 사이를 잇지 않는 토막은 그 기둥 한 곳에만 붙어야 함 */
beams=beams.filter(b=>found.filter(t=>t.x>=b.l-G*.25&&t.x<=b.r+G*.25).length>=1&&b.r-b.l<=G*14);
/* 같은 빔의 토막 합치기(자습 2026-12-04, 저장된 2단 베이스 악보): 기둥마다 왼쪽·오른쪽으로 따로 재서 한 빔이 「기둥~끝」 토막 여러 개로 남았고, 기둥 하나에 토막이 2~3개 걸려 8분을 16분으로 셌다. 높이가 0.25칸 안이고 가로로 겹치거나 닿는 토막은 하나(16분 둘째 빔은 0.4칸 넘게 아래라 따로 남음) */
{const mg=[];beams.slice().sort((a,b)=>a.y-b.y||a.l-b.l).forEach(b=>{const a=mg.find(a=>Math.abs(a.y-b.y)<=G*.25&&b.l<=a.r+1&&b.r>=a.l-1);if(a){a.l=Math.min(a.l,b.l);a.r=Math.max(a.r,b.r);a.last=Math.max(a.last,b.last);a.y=Math.min(a.y,b.y);}else mg.push(Object.assign({},b));});beams=mg.filter(b=>b.r-b.l<=G*14);}
for(const t of found){const nb=beams.filter(b=>t.x>=b.l-G*.22&&t.x<=b.r+G*.22).length;if(nb){t.beam=true;result.stems.push(t);continue;}
 /* 꼬리: 기둥 끝에서 오른쪽으로 0.2~0.85칸, 아래로 1.2칸 안의 잉크(줄 높이 행은 뺌). 자기 숫자 윗끝까지는 내려가지 않음 */let ink2=0,cols=0;const yEnd=Math.min(t.far+G*1.2,t.near-G*.15);for(let dx=Math.round(G*.2);dx<=Math.round(G*.85);dx++){let c=0;for(let y=Math.round(t.far);y<=yEnd;y++){if(onLine(y))continue;if(dark(Math.round(t.x+dx),y))c++;}if(c){cols++;ink2+=c;}}
 result.stems.push(t);if(cols>=G*.25&&ink2>=G*.5)result.flags.push({x:t.x,y:t.far,dir:-1,n:1,g:G,inner:true});}
result.stems.sort((a,b)=>a.x-b.x);result.beams.push(...beams);}
function digitBox(g,w,h,s,x,y){let G=s.gap, l=Math.max(s.x0,Math.round(x-G*.42)),r=Math.min(s.x1,Math.round(x+G*.42)),t=Math.max(0,Math.round(y-G*.49)),b=Math.min(h-1,Math.round(y+G*.49));let a=E().crop(g,w,h,[l,t,r,b]);let line=s.lines.find(q=>Math.abs(q.y-y)<1);if(!line)return null;let hits=[];for(let i=0;i<a.w;i++){let n=0;for(let j=0;j<a.h;j++)if(Math.abs(t+j-y)>Math.max(.65,(line.b-line.a)/2+.35)&&a.a[j*a.w+i]>.30)n++;if(n>=2)hits.push(i);}if(!hits.length)return null;let L=hits[0],R=hits[hits.length-1],T=a.h,B=-1;for(let j=0;j<a.h;j++){if(Math.abs(t+j-y)<=Math.max(.65,(line.b-line.a)/2+.35))continue;for(let i=L;i<=R;i++)if(a.a[j*a.w+i]>.3){T=Math.min(T,j);B=Math.max(B,j);}}if(B-T+1<G*.38||R-L+1>G*.88)return null;let box=[l+L,t+T,l+R,t+B],p=E().crop(g,w,h,box),hit=E().classify(p,E().templates().filter(t=>/^\d$/.test(t.label)),true);return {...hit,box,x:cx(box),y,kind:'digit',z:E().feature(p.a,p.w,p.h),recovered:true};}
/* 줄 시작에서 떨어진 TAB 글자(매일 학습 2026-12-09, 보관함 곡 1x32awj 1쪽 첫 줄·7째 줄): 굵은 시작 괄호 뒤 3~5칸 자리에 좁은 T·A·B 가 줄에 붙어 쌓이면 머리 창이 「첫 숫자」(= TAB 글자를 12·11 로 읽은 것) 앞에서 끝나 TAB 도, 그 뒤 4/4 도 못 보고 기둥 없는 줄이라 음으로 남았다(Claude 비교: 「TAB 글자·박자표를 12·4·1 로 읽음」 여러 번) → 숫자와 상관없이 5.5칸 안에서 T·A·B 모양(세 조각이 가운데 세로선을 지나고, 둘 이상이 줄 사이에 있고, 줄 높이의 80% 이상)을 먼저 찾고, 찾으면 그 뒤 2.6칸 안의 숫자는 창 끝을 정하는 데 쓰지 않는다 */
function getHeader(g,w,h,s,ds){let G=s.gap,off=Uint8Array.from(g);const wipe=(a,b)=>{for(let l of s.lines){for(let y=l.a;y<=l.b;y++)for(let x=Math.max(0,Math.round(a));x<=b;x++)off[y*w+x]=255;}},grp=(start,end)=>{let cs=E().components(off,w,h,start,s.top-G*.2,end,s.bot+G*.2);let cols=Array.from({length:Math.max(0,Math.floor(end-start+1))},(_,i)=>cs.some(c=>c.box[0]<=start+i&&c.box[2]>=start+i));return runs(cols,Math.max(1,Math.round(G*.14))).map(([a,b])=>cs.filter(c=>c.box[0]<=start+b&&c.box[2]>=start+a)).filter(a=>a.length).map(a=>{let u=a.map(c=>c.box).reduce(boxUnion);u.maxh=Math.max(...a.map(c=>bh(c.box)));u.offLine=a.filter(c=>bh(c.box)>=G*.5&&s.lines.every(l=>Math.abs(cy(c.box)-l.y)>G*.28)).length;u.parts=a.filter(c=>bh(c.box)>=G*.5).length;/* 세로로 쌓인 큰 조각 셋이 모두 가운데 세로선을 지나면 T·A·B 글자 (자습 2026-12-07 (나), 보관함 ykxkct: 첫 줄에서 TAB 을 박자표 1/8 로 읽어 모든 음 길이가 1/8 로 줄었음). 12/8 처럼 옆으로 놓인 숫자는 해당 없음 */u.tab3=(q=>q.length>=3&&q.every(c=>c.box[0]<=(u[0]+u[2])/2&&c.box[2]>=(u[0]+u[2])/2))(a.filter(c=>bh(c.box)>=G*.5));return u;});};let clef=null;{let e=Math.min(s.x1,s.x0+G*5.5);if(e-s.x0>=G*2){wipe(s.x0,e);clef=grp(s.x0,e).find(b=>b[0]>=s.x0+G*1.8&&b.tab3&&b.offLine>=2&&bw(b)<G*1.25&&bw(b)>=G*.4&&bh(b)>=(s.bot-s.top)*.8)||null;}}const isClef=b=>clef&&Math.abs(b[0]-clef[0])<=2&&Math.abs(b[2]-clef[2])<=2;let dsF=clef?ds.filter(d=>d.x>clef[2]+G*2.6||d.x<clef[0]):ds;let far=dsF.filter(d=>d.x>s.x0+G*2.6),first=Math.min(s.x1,...(far.length?far:dsF).map(d=>d.x)),end=Math.min(first-G*.5,clef?Math.max(s.x0+G*5,clef[2]+G*3):s.x0+G*5),start=s.x0;let out={tab:null,time:null};if(end-start<G*1.5)return out;wipe(start,end);let groups=grp(start,end);for(let b of groups){if(bw(b)<G*.22||bh(b)<(s.bot-s.top)*.65)continue;if(isClef(b)){out.tab={box:b};continue;}if(!out.time&&!(b.tab3&&b[0]<s.x0+G*1.8)&&bw(b)<=G*1.8&&bw(b)>=G*.5){let ym=(s.top+s.bot)/2,tp=[b[0],b[1],b[2],Math.floor(ym)],bt=[b[0],Math.ceil(ym),b[2],b[3]],dts=E().templates().filter(t=>/^\d$/.test(t.label)),u=E().classify(E().crop(off,w,h,tp),dts),d=E().classify(E().crop(off,w,h,bt),dts),u2=E().classify(E().crop(g,w,h,tp),dts,true),d2=E().classify(E().crop(g,w,h,bt),dts,true);if(u2.score>u.score)u=u2;if(d2.score>d.score)d=d2;if(u.score>=.74&&d.score>=.74&&/^[248]$/.test(d.label)){out.time={box:b,top:tp,bot:bt,n:u.label,d:d.label,same:1};continue;}}if(b[0]<s.x0+G*1.8&&bw(b)<G*1.25&&(b.maxh>=G*1.02||(b.parts>=2&&b.offLine>=1)||!far.length||ds.every(d=>d.x>b[2]))){out.tab={box:b};continue;}if(bw(b)<=G*1.8&&b[1]<s.top+G*.6&&b[3]>s.bot-G*.6){let ym=(s.top+s.bot)/2;let top=[b[0],b[1],b[2],Math.floor(ym)],bot=[b[0],Math.ceil(ym),b[2],b[3]],ts=E().templates().filter(t=>/^\d$/.test(t.label));let up=E().crop(off,w,h,top),dp=E().crop(off,w,h,bot),u=E().classify(up,ts),d=E().classify(dp,ts),u2=E().classify(E().crop(g,w,h,top),ts,true),d2=E().classify(E().crop(g,w,h,bot),ts,true);if(u2.score>u.score)u=u2;if(d2.score>d.score)d=d2;let n=u.score>=.68?u.label:null,den=d.score>=.68&&/^[248]$/.test(d.label)?d.label:null;let same=E().similarity(E().feature(up.a,up.w,up.h),E().feature(dp.a,dp.w,dp.h));if(!n&&den&&same>.78)n=den;out.time={box:b,top,bot,n,d:den,same};break;}}return out;}
function textRegions(g,w,h,m){let mask=Uint8Array.from(g),all=[];for(let s of m.staves){let G=s.gap;maskBox(mask,w,h,[s.x0-G,s.top-G*.35,s.x1+G,s.bot+G*.35]);for(let t of s.rhythm.stems)maskBox(mask,w,h,[t.x-G*.15,t.a-G*.1,t.x+G*.15,t.b+G*.1]);for(let t of s.rhythm.beams)maskBox(mask,w,h,[t.l-G*.1,t.y-G*.24,t.r+G*.1,t.y+G*.24]);for(let t of s.rhythm.flags)maskBox(mask,w,h,[t.x-G*.12,Math.min(t.y,t.y-t.dir*G*1.65),t.x+G*.95,Math.max(t.y,t.y-t.dir*G*1.65)]);}if(m.tempo)maskBox(mask,w,h,m.tempo.box);let G=m.staves[0]?.gap||12;let comps=E().components(mask,w,h,0,0,w-1,h-1).filter(c=>c.h>=G*.32&&c.h<=G*3.2&&c.w<=G*15&&c.n>=Math.max(3,G*.12));let rows=[];comps.sort((a,b)=>cy(a.box)-cy(b.box)||a.box[0]-b.box[0]);for(let c of comps){let row=rows.find(r=>Math.abs(cy(r.box)-cy(c.box))<G*.53&&c.box[1]<=r.box[3]+G*.2&&c.box[3]>=r.box[1]-G*.2);if(row){row.box=boxUnion(row.box,c.box);row.cs.push(c);}else rows.push({box:c.box.slice(),cs:[c]});}for(let row of rows){let groups=[];row.cs.sort((a,b)=>a.box[0]-b.box[0]);for(let c of row.cs){let last=groups[groups.length-1];if(last&&c.box[0]-last.box[2]<G*.95){last.box=boxUnion(last.box,c.box);last.cs.push(c);}else groups.push({box:c.box.slice(),cs:[c]});}for(let q of groups){let b=q.box;if(b[1]<=1||b[3]>=h-1)continue;let s=m.staves.reduce((best,t)=>Math.abs(cy(b)-t.top)<Math.abs(cy(b)-best.top)?t:best,m.staves[0]);if(!s||bh(b)<G*.38||bw(b)<G*.2)continue;let ups=s.rhythm.stems.filter(t=>t.dir<0),rtop=ups.length>=2?Math.min(s.top,...ups.map(t=>Math.min(t.a,t.b,t.far))):s.top;let above=b[3]<s.top,close=above&&(s.top-b[3]<G*3.3||(b[3]<=rtop+G*.3&&rtop-b[3]<G*2.6)),section=false;if(bw(b)>G*1.1&&bh(b)>G*.65){let full=y=>ink(mask,w,h,[b[0],y,b[2],y])>bw(b)*.70;section=(full(b[1])||full(b[1]+1))&&(full(b[3])||full(b[3]-1));}let nearRhythm=above&&s.top-b[1]<G*1.95&&bw(b)<G*3.0;if(nearRhythm&&!section)continue;let kind=section?'section':close&&bw(b)<G*(rtop<s.top?5.6:3.1)?'chord':above?'header':'lyric';all.push({box:b,kind,section});}}
// Merge detached fragments of one printed text line before recognition.
for(let a of all.filter(t=>t.kind==='header'||t.kind==='lyric'))for(let b of all){if(a===b||a.skip||b.skip||b.section)continue;if(b.kind!==a.kind)continue;if(b.box[0]>a.box[2]||b.box[2]<a.box[0])continue;if(Math.abs(cy(a.box)-cy(b.box))>G*.85||bh(b.box)>bh(a.box)*.9)continue;a.box=boxUnion(a.box,b.box);b.skip=true;}
// Merge superscript chord suffixes into their base glyph before OCR.
for(let t of all.filter(t=>t.kind==='chord')){let a=all.find(q=>q!==t&&q.kind==='chord'&&q.box[1]>t.box[1]&&q.box[1]-t.box[3]<G*.5&&Math.abs(cx(q.box)-cx(t.box))<G*.8);if(a&&bh(t.box)<G*.85){a.box=boxUnion(a.box,t.box);t.skip=true;}}return all.filter(t=>!t.skip);}
let chordCache=null;
function chordTemplates(){if(chordCache)return chordCache;let out=[],c=document.createElement('canvas');c.width=210;c.height=100;let x=c.getContext('2d');for(let font of ['Times New Roman','Arial','Georgia'])for(let root of 'ABCDEFG')for(let suffix of ['', 'm','♭','♯','b','#','7','m7','maj7','6','9','sus4','dim','aug','m6','add9'])for(let sup of (['♭','♯','b','#','7','6','9'].includes(suffix)?[false,true]:[false])){x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.fillStyle='#000';x.font='400 60px '+font;x.textBaseline='alphabetic';x.fillText(root,8,78);let r=x.measureText(root).width;x.font='400 '+(sup?34:60)+'px '+font;x.fillText(suffix,8+r-1,sup?48:78);let g=E().gray(c),l=c.width,r0=-1,t=c.height,b=-1;for(let j=0;j<c.height;j++)for(let i=0;i<c.width;i++)if(g[j*c.width+i]<190){l=Math.min(l,i);r0=Math.max(r0,i);t=Math.min(t,j);b=Math.max(b,j);}if(r0<l)continue;let p=E().crop(g,c.width,c.height,[l,t,r0,b]);out.push({label:root+suffix.replace('♭','b').replace('♯','#'),ratio:p.w/p.h,z:E().feature(p.a,p.w,p.h)});}return chordCache=out;}
function chordGuess(g,w,h,m){let ts=null;for(let q of m.texts.filter(t=>t.kind==='chord')){let b=q.box,s=m.staves.reduce((a,t)=>Math.abs(t.top-b[3])<Math.abs(a.top-b[3])?t:a,m.staves[0]),G=s.gap;if(bh(b)<G*.65||bw(b)>G*4)continue;let b2=b.slice(),near=E().components(g,w,h,b[0],b[1]-G*.55,b[2]+G*.75,b[3]);for(let c of near){if(overlap(c.box,b))continue;if(c.box[0]<b[2]-G*.12||c.box[0]-b[2]>G*.45||c.h<G*.20||c.h>G*.95||c.box[3]>b[3]+1||c.box[3]<b[1]-G*.1)continue;b2=boxUnion(b2,c.box);}let best=null;for(let bb of [b,b2]){let p=E().crop(g,w,h,bb),v=E().classify(p,ts||(ts=chordTemplates()));if(!best||v.score>best.score+.015)best={...v,box:bb};}if(best&&best.score>=.62&&best.margin>=.025){q.guess=best.label;q.score=best.score;q.margin=best.margin;q.box=best.box;}let extras=near.filter(c=>c.box[0]>=b[2]-G*.08&&c.box[0]-b[2]<=G*.55&&c.h>=G*.25&&c.h<=G*.9&&c.box[3]<=b[1]+bh(b)*.72&&c.box[1]>=b[1]-G*.6);for(let c of extras){let p=E().crop(g,w,h,c.box),v=E().classify(p,E().templates().filter(t=>/^\d$/.test(t.label)));if(v.score>=.67&&v.margin>=.025){q.suffix=v.label;q.suffixScore=v.score;q.box=boxUnion(q.box,c.box);break;}}}}
// A chord printed immediately above a beam must not become part of a stem or flag.
function beamChordCandidates(g,w,h,m){
 const e=E(),ts=chordTemplates(),roots=ts.filter(t=>/^[A-G]$/.test(t.label));
 for(const st of m.staves){const G=st.gap;
 for(const beam of st.rhythm.beams.filter(b=>b.dir===-1)){
  const x=beam.l,y=Math.floor(beam.y-Math.max(.5,beam.n/2));if(y<2)continue;
  const comps=e.components(g,w,h,x-G*1.7,y-G*2.0,x+G*2.0,y-1).filter(c=>c.box[3]<y&&c.h>=G*.25&&c.h<=G*1.7&&c.w<=G*1.5);
  let best=null;
  for(const a of comps){
   if(a.h<G*.65||a.w<G*.30||a.w/a.h<.35||a.w/a.h>1.05||Math.abs(a.box[0]-x)>G*1.35)continue;
   const root=e.classify(e.crop(g,w,h,a.box),roots);
   if(root.score<.73||root.margin<.035)continue;
   for(const b of comps){
    if(b===a||b.box[0]<a.box[2]-G*.12||b.box[0]-a.box[2]>G*.48||b.h<a.h*.30||b.h>a.h*1.08||b.box[3]>a.box[3]+G*.10||b.w>a.w*.90)continue;
    const box=boxUnion(a.box,b.box),p=e.crop(g,w,h,box),hit=e.classify(p,ts);
    if(!/^[A-G][b#]$/.test(hit.label||'')||hit.label[0]!==root.label||hit.score<.72||hit.margin<.035)continue;
    if(!best||hit.score>best.score)best={...hit,box,kind:'chord',guess:hit.label,beamChord:true};
   }
  }
  if(!best)continue;
  const old=m.texts.find(t=>t.kind==='chord'&&overlap(t.box,best.box,G*.15));
  if(old){Object.assign(old,best);}else m.texts.push(best);
  // Only remove a flag where the verified chord occupies its tip and a real beam joins the stem.
  for(const t of st.rhythm.stems){
   if(Math.abs(t.x-x)>G*.45||t.dir!==-1||t.far>=beam.y||!overlap(best.box,[t.x-G*.3,t.far-G*.2,t.x+G*.9,beam.y],G*.10))continue;
   const attached=st.rhythm.stems.some(u=>u!==t&&u.dir===-1&&u.x>t.x+G*.55&&u.x<=beam.r+G*.25);
   if(!attached)continue;t.far=beam.y;t.a=Math.min(beam.y,t.near);t.b=Math.max(beam.y,t.near);t.beam=true;
   st.rhythm.flags=st.rhythm.flags.filter(f=>f.dir!==-1||Math.abs(f.x-t.x)>G*.3);
  }
 }
 }
}
function recoverChordDigits(g,w,h,m){const e=E(),ts=e.templates().filter(t=>/^\d$/.test(t.label));for(const st of m.staves){const G=st.gap;const known=m.digits.filter(d=>d.y>=st.top-.1&&d.y<=st.bot+.1&&e.eligible(d));const anchors=known.filter(d=>st.rhythm.stems.some(t=>Math.abs(t.x-d.x)<G*.38));for(const a of anchors){for(const l of st.lines){if(m.digits.some(d=>Math.abs(d.y-l.y)<G*.12&&Math.abs(d.x-a.x)<G*.72))continue;if(st.bars.some(x=>Math.abs(x-a.x)<G*.55))continue;const q=digitBox(g,w,h,st,a.x,l.y);if(!q||q.score<.86||q.margin<.07||Math.abs(q.x-a.x)>G*.25)continue;if([st.header.tab,st.header.time,...m.rests,...m.ties].some(t=>t&&overlap(t.box,q.box)))continue;const p=e.crop(g,w,h,q.box),v=e.classify(p,ts,false);if(v.label!==q.label||v.score<.83||v.margin<.045)continue;m.digits.push({...q,recoveredChord:true});}}}}
/* 2026-11-29 Claude: (1) 폭이 아주 좁은 숫자는 1 (늘려서 비교하면 3과 헷갈림) (2) 같은 줄에 바짝 붙은 두 숫자를 두 자리 프렛으로 합침 (V4에는 합치는 단계가 없어서 10 이상을 읽지 못했음) */
function fixDigits(g,w,h,m,gr){const g0=gr||g;/* 폭 다시 재기는 기둥을 지우기 전 그림(gr)으로: 4 의 세로획이 바로 밑 음표 기둥과 이어져 기둥 지우기에서 같이 지워지면 폭이 좁아져 1 로 바뀌었음 (V4.4.50, gpbench) */for(const s of m.staves){const G=s.gap,ds=m.digits.filter(d=>!d.reject&&d.box&&d.y>=s.top-.1&&d.y<=s.bot+.1);for(const d of ds){let r=bw(d.box)/Math.max(1,bh(d.box));if(r<.5&&bh(d.box)>=G*.45&&String(d.label)!=='1'){/* 상자가 좁게 잡혔을 뿐 실제 잉크는 넓은 숫자(4 처럼 아래쪽이 세로줄뿐인 글자)는 1 로 바꾸지 않는다 */let L=d.box[0],R=d.box[2],lim=Math.round(G*.5);for(let y=Math.round(d.box[1]);y<=Math.round(d.box[3]);y++){if(s.lines.some(l=>y>=l.a-1&&y<=l.b+1))continue;let x=Math.round(d.box[0]);while(x>0&&d.box[0]-x<lim&&pixels(g0,w,h,x-1,y)<150)x--;L=Math.min(L,x);x=Math.round(d.box[2]);while(x<w-1&&x-d.box[2]<lim&&pixels(g0,w,h,x+1,y)<150)x++;R=Math.max(R,x);}r=(R-L+1)/Math.max(1,bh(d.box));
 /* 그래도 좁으면: 상자 안 잉크에서 시작해 이어진 획을 따라가며(줄 높이 행도 지나가되, 줄처럼 옆으로 길게 이어진 화소는 뺌) 실제 글자 폭을 잰다 — 4 의 가로획이 줄 높이와 겹친 경우 (V4.4.50) */
 if(r<.5){const x0=Math.max(0,Math.round(d.box[0]-G*.6)),x1=Math.min(w-1,Math.round(d.box[2]+G*.6)),y0=Math.max(0,Math.round(d.box[1]-1)),y1=Math.min(h-1,Math.round(d.box[3]+1)),W=x1-x0+1,H=y1-y0+1;
  const lineLike=(x,y)=>{let a=x,b=x;while(a>x0&&pixels(g0,w,h,a-1,y)<150)a--;while(b<x1&&pixels(g0,w,h,b+1,y)<150)b++;return b-a>G*.85&&s.lines.some(l=>y>=l.a-1&&y<=l.b+1);};
  const ink=(x,y)=>pixels(g0,w,h,x,y)<150&&!lineLike(x,y);const seen=new Uint8Array(W*H),st=[];
  for(let y=Math.round(d.box[1]);y<=Math.round(d.box[3]);y++)for(let x=Math.round(d.box[0]);x<=Math.round(d.box[2]);x++)if(x>=x0&&x<=x1&&y>=y0&&y<=y1&&ink(x,y)){seen[(y-y0)*W+x-x0]=1;st.push([x,y]);}
  let mn=1e9,mx=-1;while(st.length){const [x,y]=st.pop();if(x<mn)mn=x;if(x>mx)mx=x;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Y=y+dy;if(X<x0||X>x1||Y<y0||Y>y1)continue;const k=(Y-y0)*W+X-x0;if(seen[k])continue;
   /* 줄 행이면 줄 화소는 건너뛰어 그 아래·위 획으로 이어 감 */if(!ink(X,Y)){if(s.lines.some(l=>Y>=l.a-1&&Y<=l.b+1)&&pixels(g0,w,h,X,Y)<150){seen[k]=1;const Y2=Y+dy;if(dy&&Y2>=y0&&Y2<=y1&&ink(X,Y2)&&!seen[(Y2-y0)*W+X-x0]){seen[(Y2-y0)*W+X-x0]=1;st.push([X,Y2]);}}continue;}seen[k]=1;st.push([X,Y]);}}
  if(mx>=mn)r=Math.max(r,(mx-mn+1)/Math.max(1,bh(d.box)));}
 /* 상자는 좁은데(0.45 미만) 판별기도 확신이 없으면(차이 0.04 미만) 1 — 작은 악보의 1 을 3 으로 읽던 것 (V4.4.51) */
 if(r>=.5&&(d.margin||0)<.04&&bw(d.box)/Math.max(1,bh(d.box))<.45)r=.4;
 }if(r<.5&&bh(d.box)>=G*.45){if(d.label!=='1'){d.was=d.label;d.label='1';}d.score=Math.max(d.score||0,.86);d.margin=Math.max(d.margin||0,.08);d.narrow1=true;}}
for(const l of s.lines){const row=ds.filter(d=>!d.merged&&Math.abs(d.y-l.y)<G*.2).sort((a,b)=>a.box[0]-b.box[0]);for(let i=0;i+1<row.length;i++){const a=row[i],b=row[i+1],gap=b.box[0]-a.box[2],ha=bh(a.box),hb=bh(b.box);if(gap<-G*.3||gap>G*.3||Math.abs(ha-hb)>G*.25||bw([a.box[0],0,b.box[2],0])>G*1.35)continue;if(s.bars.some(x=>x>a.box[2]-1&&x<b.box[0]+1))continue;const v=+(a.label+b.label);if(!/^\d$/.test(a.label)||!/^\d$/.test(b.label)||a.label==='0'||v>24)continue;a.label=String(v);a.box=[a.box[0],Math.min(a.box[1],b.box[1]),b.box[2],Math.max(a.box[3],b.box[3])];a.x=cx(a.box);a.score=Math.min(a.score||0,b.score||0);a.margin=Math.min(a.margin||0,b.margin||0);a.twoDigit=true;try{const pp=E().crop(g,w,h,a.box);a.z=E().feature(pp.a,pp.w,pp.h);}catch(e){}b.merged=true;b.reject=true;b.ignored=true;i++;}}}
m.digits=m.digits.filter(d=>!d.merged);}
function retryDigits(g,w,h,m){const e=E(),ts=e.templates().filter(t=>/^\d$/.test(t.label));for(const d of m.digits){if(d.reject||d.verified||e.eligible(d))continue;const st=m.staves.find(s=>Math.abs(d.y-s.lines.reduce((a,b)=>Math.abs(a.y-d.y)<Math.abs(b.y-d.y)?a:b).y)<.5);if(!st)continue;const G=st.gap,b=d.box;if(!b||bw(b)>G*.95)continue;const votes=[];for(const pad of [0,1]){const bb=[Math.max(0,b[0]-pad),b[1],Math.min(w-1,b[2]+pad),b[3]];const p=e.crop(g,w,h,bb);for(const skip of [false,true])votes.push(e.classify(p,ts,skip));}const groups={};for(const v of votes){if(v.score<.79||v.margin<.035)continue;(groups[v.label]??=[]).push(v);}const ranked=Object.entries(groups).sort((a,b)=>b[1].length-a[1].length);if(!ranked.length)continue;const [label,vs]=ranked[0];if(vs.length<3||ranked[1]?.[1].length>=2)continue;const score=vs.reduce((a,v)=>a+v.score,0)/vs.length,margin=vs.reduce((a,v)=>a+v.margin,0)/vs.length;if(score>=.84&&margin>=.05&&label===d.label){d.score=Math.max(d.score,score);d.margin=Math.max(d.margin,margin);d.retryVotes=vs.length;}}}
/* 계이름 자리 만들기(V4.4.29, 사용자 요구: 「가사를 음표와 더 붙게 해서 빨간 계명과 겹치지 않게」):
   계이름을 쓸 줄에 이미 글자(가사)가 있으면, 그 글자 띠를 위쪽 빈칸만큼 끌어올려 음표에 붙이고 계이름은 그 띠 바로 아래로 내린다.
   한 줄(타브 줄 하나)의 계이름은 모두 같은 높이로 맞춘다. 그림은 화면 화소 단위로 옮긴다. */
function solfaRoom(ctx,out,m,k,marks,sc){if(!marks.length||!m.staves.length)return;const W=out.width,H=out.height;
 for(let si=0;si<m.staves.length;si++){const s=m.staves[si],G=s.gap,next=m.staves[si+1],mine=marks.filter(q=>{const near=m.staves.reduce((a,b)=>Math.abs(q.y-(a.bot+a.gap*2))<Math.abs(q.y-(b.bot+b.gap*2))?a:b);return near===s&&q.y>s.bot;});if(!mine.length)continue;
  const sz=Math.max(...mine.map(q=>Math.max(4,q.size)*sc)),y0=Math.round((s.bot+G*.25)*k),y1=Math.min(H-1,Math.round((next?next.top-G*2.2:m.h)*k));if(y1-y0<4)continue;
  const img=ctx.getImageData(0,y0,W,y1-y0+1),d=img.data,rows=y1-y0+1,ink=new Uint8Array(rows),need=Math.max(2,Math.round(k));
  for(let y=0;y<rows;y++){let n=0;for(let x=0;x<W;x++){const i=(y*W+x)*4;if(d[i]+d[i+1]+d[i+2]<420&&++n>=need)break;}ink[y]=n>=need?1:0;}
  const my=Math.min(...mine.map(q=>q.y)),half=sz*.55,a0=Math.max(0,Math.round((my-half)*k)-y0),a1=Math.min(rows-1,Math.round((my+half)*k)-y0);
  let hit=-1;for(let y=a0;y<=a1;y++)if(ink[y]){hit=y;break;}if(hit<0)continue; // 겹치는 글자 없음
  const gapOk=Math.max(2,Math.round(G*.12*k));let bT=hit,bB=hit;for(let y=hit-1,blank=0;y>=0;y--){if(ink[y]){bT=y;blank=0;}else if(++blank>gapOk)break;}for(let y=hit+1,blank=0;y<rows;y++){if(ink[y]){bB=y;blank=0;}else if(++blank>gapOk)break;}
  // 가사가 두 줄(1절·2절)이면 아래 줄까지 한 덩어리로 본다: 계이름은 맨 아래 가사 줄 밑에 놓는다
  for(let rep=0;rep<2;rep++){let nx=-1;for(let y=bB+1;y<=Math.min(rows-1,bB+Math.round(G*.9*k));y++)if(ink[y]){nx=y;break;}if(nx<0)break;let e=nx;for(let y=nx+1,blank=0;y<rows;y++){if(ink[y]){e=y;blank=0;}else if(++blank>gapOk)break;}if(e-bT>G*4.6*k)break;bB=e;}
  if(bB-bT>G*4.6*k)continue; // 글자 띠가 아님(너무 큼)
  /* 가사가 이미 줄에 바짝 붙어 있으면(띠가 줄 바로 아래부터 이어짐) 끌어올릴 것은 없고, 계이름만 그 아래로 내린다 (V4.4.31: 이 경우를 건너뛰어 겹쳤음) */
  let free=0;for(let y=bT-1;y>=0&&!ink[y];y--)free++;const lift=bT<=0?0:Math.max(0,free-Math.round(G*.3*k));
  if(lift>0){const band=ctx.getImageData(0,y0+bT,W,bB-bT+1);ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,y0+bT,W,bB-bT+1);ctx.putImageData(band,0,y0+bT-lift);ctx.restore();}
  let ny=(y0+bB-lift)/k+sz*.72;
  // 그림 아래에 자리가 모자라면 그림을 아래로 늘린다(가사 위에 계이름이 겹치지 않게). 맨 아래 줄일 때만
  const lack=Math.ceil((ny+sz*.7)*k)-out.height;if(lack>0&&!next){const all=ctx.getImageData(0,0,W,out.height);out.height=out.height+lack;ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,W,out.height);ctx.putImageData(all,0,0);ctx.setTransform(k,0,0,k,0,0);}
  ny=Math.min(ny,out.height/k-sz*.62);for(const q of mine)q.y=ny;}}
/* 두 자리 숫자의 앞자리(V4.4.36, 2026-12-01 「퇴사할게여」를 낮은 해상도로 읽을 때 「12」의 1 을 4? 로 읽어 음이 둘로 쪼개지고 마디가 넘쳐 16분음표 줄이 됨):
   확신하지 못한 숫자 바로 오른쪽에 같은 줄의 확신한 숫자가 딱 붙어 있으면(두 자리 숫자 간격) 앞자리는 1 로 본다(프렛 10~19). 20 이상은 드물고, 앞자리가 2 로 확신되면 건드리지 않는다. */
/* 괄호 숫자 「(3)」 (2026-12-08 수호가 준 교재 「범진 - 인사」: 붙임줄 뒤 음을 괄호로 적은 악보에서 괄호 ( ) 를 숫자 1 로 읽어 (3) → 1 3 1, (2) → 12 1 이 되었다).
   한 줄 위에서 딱 붙은 글자 묶음이 1 로 시작해 1 로 끝나고 그 사이가 한두 자리 숫자(24 이하)이면 양 끝의 1 은 괄호다 — 세 자리 프렛은 없으므로 헷갈릴 일이 없다.
   한쪽만 1 로 읽힌 경우(다른 쪽 괄호는 못 읽음)는 글자 모양이 활처럼 굽었을 때만(가운데가 위아래 끝보다 옆으로 들어감) 괄호로 본다. 괄호는 버리고(reject·paren) 안의 숫자에는 ghost 표시 */
function parenMarks(g,gr,w,h,m){for(const s of m.staves){const G=s.gap,onLine=y=>s.lines.some(l=>y>=l.a-1&&y<=l.b+1);
const bend=d=>{/* +면 「(」(가운데가 왼쪽), −면 「)」 */const x0=Math.max(0,Math.round(d.box[0])-1),x1=Math.min(w-1,Math.round(d.box[2])+1),y0=Math.max(0,Math.round(d.box[1]-G*.2)),y1=Math.min(h-1,Math.round(d.box[3]+G*.2)),rows=[];for(let y=y0;y<=y1;y++){if(onLine(y))continue;let sx=0,n=0;for(let x=x0;x<=x1;x++)if(g[y*w+x]<150){sx+=x;n++;}if(n)rows.push(sx/n);}if(rows.length<5)return 0;const k=Math.max(1,Math.round(rows.length*.22)),avg=a=>a.reduce((p,c)=>p+c,0)/a.length,ends=(avg(rows.slice(0,k))+avg(rows.slice(-k)))/2,mid=avg(rows.slice(Math.floor(rows.length*.35),Math.ceil(rows.length*.65)));return (ends-mid)/Math.max(3,rows.length);};
for(const l of s.lines){const ds=m.digits.filter(d=>!d.reject&&!d.ignored&&d.box&&Math.abs(d.y-l.y)<G*.12).sort((a,b)=>a.x-b.x),tight=(a,b)=>b.x-a.x<G*.85&&b.box[0]-a.box[2]-1<=G*.35&&!s.bars.some(x=>x>a.x&&x<b.x),one=d=>String(d.label)==='1'&&!d.verified&&bw(d.box)<=G*.5,drop=(d,c)=>{d.reject=true;d.paren=c;};
const strip=d=>{d.was=d.label;d.label=String(d.label).slice(1);d.ghost=true;d.parenIn=true;const bx=d.box[0]+bw(d.box)*.42;d.box=[bx,d.box[1],d.box[2],d.box[3]];d.x=(d.box[0]+d.box[2])/2;},two1=d=>/^1\d$/.test(String(d.label))&&!d.verified&&!d.paren;/* 괄호 획을 따로 찾아 이미 paren 인 「(12)」의 1 은 괄호가 아님(자습 2026-12-09 저녁) */
for(let i=0;i<ds.length;){let j=i;while(j+1<ds.length&&tight(ds[j],ds[j+1]))j++;const run=ds.slice(i,j+1);i=j+1;
/* 14px 4줄 베이스의 「11」 두 번째 1은 Arial의 왼쪽 위 깃 때문에 닫는 괄호처럼 보인다.
   실제 두 숫자 사이의 중앙 위쪽 리듬 기둥·앵커까지 모두 확인될 때만 괄호 판정을 미룬다. */
const bassEleven=()=>{if(run.length!==2||G!==14||s.lines.length!==4)return false;const a=run[0],b=run[1],protectedDigit=d=>d.verified||d.ownerConfirmed||d.ai||d.gptAccepted||d.learned||d.taught;
 if(protectedDigit(a)||protectedDigit(b)||String(b.label)!=='1'||b.score<.83||b.margin<.045)return false;
 if(String(a.label)==='1'){if(a.score<.83||a.margin<.045)return false;}else if(!narrowPairOne(gr,w,h,a,G))return false;
 const gap=b.box[0]-a.box[2]-1,dx=b.x-a.x,ha=bh(a.box),hb=bh(b.box),midX=(a.box[0]+b.box[2])/2;
 if(gap<2||gap>G*.4||dx>G*.95||bw(a.box)>G*.4||bw(a.box)>ha*.6||Math.min(ha,hb)<G*.5||Math.abs(ha-hb)>G*.25||Math.abs((a.box[1]+a.box[3]-b.box[1]-b.box[3])/2)>G*.15||b.box[2]-a.box[0]+1>G*1.35)return false;
 const stems=(s.rhythm?.stems||[]).filter(t=>t.x>=a.x-G*.12&&t.x<=b.x+G*.12);
 if(stems.length!==1||Math.abs(stems[0].x-midX)>G*.2||Math.abs(stems[0].x-a.x)<G*.16||Math.abs(stems[0].x-b.x)<G*.16)return false;
 const stem=stems[0];return stem.dir===-1&&!stem.inner&&!stem.recovered&&stem.anchor!=null&&stem.near<=s.top&&stem.far<s.top-G*.7;};
if(bassEleven())continue;
/* 「(2」가 이미 한 글자 상자 「12」로 읽힌 경우: 뒤에 딱 붙은 1 이 있으면(세 자리 121 은 없음) 앞의 1 은 괄호. 뒤 괄호를 못 읽었으면 상자 왼쪽이 활처럼 굽었을 때만 */
if(run.length===2&&two1(run[0])&&one(run[1])){strip(run[0]);drop(run[1],')');continue;}
if(run.length===1&&two1(run[0])&&bend({box:[run[0].box[0],run[0].box[1],run[0].box[0]+bw(run[0].box)*.3,run[0].box[3]]})>.07){strip(run[0]);continue;}
if(run.length<2||run.some(d=>!/^\d$/.test(String(d.label))))continue;
const a=run[0],z=run[run.length-1],inner=run.slice(1,-1),num=inner.map(d=>d.label).join('');
if(run.length>=3&&run.length<=4&&one(a)&&one(z)&&Number(num)<=24&&!(num.length===2&&num[0]==='0')){drop(a,'(');drop(z,')');inner.forEach(d=>d.ghost=true);continue;}
if(one(a)&&bend(a)>.07&&Number(run.slice(1).map(d=>d.label).join(''))<=24&&run.length<=3){drop(a,'(');run.slice(1).forEach(d=>d.ghost=true);continue;}
if(one(z)&&bend(z)<-.07&&Number(run.slice(0,-1).map(d=>d.label).join(''))<=24&&run.length<=3){drop(z,')');run.slice(0,-1).forEach(d=>d.ghost=true);}}}}}
// 12px 4-line TAB: an eighth rest can be split into two upper fragments and
// later merged as fret 11. Recheck the complete glyph before pairLead. This is
// still an unverified review candidate; protected or learned digits are never replaced.
function pairRestFragment12(g,w,h,s,d,e){
 const G=s.gap;if(s.lines.length!==4||G<11.8||G>12.2)return null;
 if([d,e].some(x=>x.verified||x.ownerConfirmed||x.ai||x.gptAccepted||x.learned||x.taught||x.paren||x.ghost))return null;
 const top=Math.min(d.box[1],e.box[1]),bottom=Math.max(d.box[3],e.box[3]),left=Math.min(d.box[0],e.box[0]),right=Math.max(d.box[2],e.box[2]);
 if(top<s.top+G*.7||top>s.top+G*.9||bottom>s.top+G*1.4||right-left+1<G*.5||right-left+1>G*.75)return null;
 const x=(left+right)/2,box=[Math.round(x-G*.3),Math.round(s.top+G*.7),Math.round(x+G*.3),Math.round(s.top+G*1.9)];
 if(s.bars.some(b=>b>=box[0]-G*.3&&b<=box[2]+G*.3))return null;
 const p=E().crop(g,w,h,box),rest=E().classify(p,E().templates().filter(t=>/rest/.test(t.label))),digit=E().classify(p,E().templates().filter(t=>/^\d+$/.test(t.label)));
 if(rest.label!=='erest'||rest.score<.78||rest.margin<.30||rest.score-digit.score<.12)return null;
 return {...rest,box,kind:'rest',guess:true,recoveredEighth:true,recoveredPairFragments:true};
}
function pairLead(g,w,h,m){const E3=E();for(const s of m.staves){const G=s.gap;for(const l of s.lines){const ds=m.digits.filter(d=>!d.reject&&!d.ignored&&d.box&&Math.abs(d.y-l.y)<G*.12).sort((a,b)=>a.x-b.x);for(let i=0;i+1<ds.length;i++){const d=ds[i],e=ds[i+1];if(d.verified||e.verified||!E3.eligible(e)||!/^\d$/.test(String(e.label))||!/^\d$/.test(String(d.label)))continue;const gap=e.box[0]-d.box[2]-1,dx=e.x-d.x;if(dx>=G*.72||gap<-G*.12||gap>Math.max(1.5,G*.2))continue;const rest12=pairRestFragment12(g,w,h,s,d,e);if(rest12){m.rests.push(rest12);d.reject=d.ignored=true;e.reject=e.ignored=true;d.restFragment=e.restFragment=true;i++;continue;}/* 딱 붙은 두 글자는 한 숫자다. 앞자리가 확신한 1·2 면 그대로 묶고, 3~9 로 읽혔으면(그런 두 자리 프렛은 없음) 1 을 잘못 읽은 것 */const lead=E3.eligible(d)&&/^[12]$/.test(String(d.label))?String(d.label):'1';if(bw(d.box)>Math.max(bw(e.box)*1.05,G*.5))continue;/* 앞자리 1 은 뒷자리보다 넓지 않다(뒷자리도 1 이면 반 칸까지는 봐줌) */if(s.bars.some(b=>b>d.x&&b<e.x))continue;const prev=ds[i-1];if(prev&&String(prev.label).length===1&&d.x-prev.x<G*.72&&d.box[0]-prev.box[2]-1<=Math.max(1.5,G*.14))continue;/* 한 자리 글자 셋이 붙어 있으면 건드리지 않음 */if(Number(lead+e.label)>24)continue;/* 둘을 한 숫자로 묶는다(뒤 글자는 merged 로 표시해 따로 세지 않음) */d.was=d.label;d.label=lead+e.label;d.box=[Math.min(d.box[0],e.box[0]),Math.min(d.box[1],e.box[1]),Math.max(d.box[2],e.box[2]),Math.max(d.box[3],e.box[3])];d.x=(d.box[0]+d.box[2])/2;d.score=Math.max(d.score||0,.84);d.margin=Math.max(d.margin||0,.05);d.pairLead=true;e.reject=true;e.merged=true;e.pairTail=true;i++;}}}}
/* 분리된 1+n: 원본 줄의 공백과 하나의 중앙 기둥을 동시에 확인한다.
   작은 TAB 외에도 위쪽 기둥을 쓰는 4줄 베이스 TAB은 같은 문제로 마디 길이가 줄어들었다.
   보통 크기 베이스는 줄 위쪽, 14·16px 기타는 줄 아래쪽으로 뻗은 실제 중앙 기둥만 허용. 붙은 별개 음·마디선·괄호·확정 수정 제외. AI 검토 대상으로 유지. */
// 14px guitar: a low-score 4 may be the flag of a narrow printed 1.
// Require a continuous two-pixel spine, a top-left flag and no lower crossbar.
// This is only a proposed first digit of a two-digit fret, never a standalone 4 correction.
function narrowPairOne(gr,w,h,a,G){
  if(String(a.label)!=='4'||a.verified||a.ownerConfirmed||a.ai||a.gptAccepted||a.learned||a.taught||!Number.isFinite(a.score)||!Number.isFinite(a.margin)||a.score<.70||a.score>=.78||a.margin<.035||a.margin>=.08)return false;
  const [x0,y0,x1,y1]=a.box.map(Math.round),H=y1-y0+1,W=x1-x0+1;
  if(W>G*.4||H<8||W/H>=.65)return false;
  let best=-1,rows=0;
  for(let x=x0+1;x<x1;x++){let n=0;for(let y=y0;y<=y1;y++)if(pixels(gr,w,h,x,y)<150&&pixels(gr,w,h,x+1,y)<150)n++;if(n>rows){best=x;rows=n;}}
  if(best<0||rows<H*.8)return false;
  let flag=false;
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    if(x===best||x===best+1||pixels(gr,w,h,x,y)>=150)continue;
    if(x>best+1||y>=y0+Math.ceil(H*.35))return false;
    flag=true;
  }
  return flag;
}
/* WHOLE_BASS_PAIR14_BANK_BEGIN -- original size, continuous staff background, unconfirmed candidates only. */
let wholePairCache=null;
function wholePairBank(){
 if(wholePairCache!==null)return wholePairCache;
 const bank=[];wholePairCache=bank;
 try{
 const c=document.createElement('canvas');c.width=50;c.height=32;
 const x=c.getContext('2d',{willReadFrequently:true});
for(const font of ['Arial','DejaVu Sans','Liberation Serif'])for(const size of [13,14,15,16,17])for(const weight of [400,700])for(const ox of [0,.5])for(const oy of [0,.5]){
 x.font=weight+' '+size+'px '+font;x.textBaseline='alphabetic';
 for(let n=10;n<20;n++){
  x.fillStyle='#fff';x.fillRect(0,0,50,32);x.fillStyle='#111';x.fillText(String(n),8+ox,22+oy);
  const rgba=x.getImageData(0,0,50,32).data;
  let l=50,r=-1,t=32,b=-1;
  for(let y=0;y<32;y++)for(let i=0;i<50;i++)if(rgba[(y*50+i)*4]<215){l=Math.min(l,i);r=Math.max(r,i);t=Math.min(t,y);b=Math.max(b,y);}
  if(r<l)continue;
  const w=r-l+1,h=b-t+1,a=new Float32Array(w*h);
  for(let y=0;y<h;y++)for(let i=0;i<w;i++)a[y*w+i]=1-rgba[((y+t)*50+i+l)*4]/255;
  bank.push({label:String(n),w,h,a});
 }
}
 }catch(_){bank.length=0;}
 return bank;
}
function wholeRank(p,bg,tailStart){
 const bank=wholePairBank();
 const best=Array(10).fill(-1);
 for(const t of bank){
  if(Math.abs(t.w-p.w)>1||Math.abs(t.h-p.h)>1)continue;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   let ab=0,aa=0,bb=0,ta=0,tb=0,tc=0,err=0,n=0;
   for(let y=Math.min(0,dy);y<Math.max(p.h,t.h+dy);y++){
    const back=bg[y]||0, contrast=Math.max(0,1-back/(238/255));
    for(let x=Math.min(0,dx);x<Math.max(p.w,t.w+dx);x++){
     const a=x>=0&&x<p.w&&y>=0&&y<p.h?Math.max(0,p.a[y*p.w+x]-back):0;
     const i=x-dx,j=y-dy,b=i>=0&&i<t.w&&j>=0&&j<t.h?t.a[j*t.w+i]*contrast:0;
     ab+=a*b;aa+=a*a;bb+=b*b;err+=(a-b)**2;n++;
     if(x>=tailStart){ta+=a*b;tb+=a*a;tc+=b*b;}
    }
   }
   if(aa<1||bb<1||tb<.5||tc<.5)continue;
   const s=.45*ab/Math.sqrt(aa*bb)+.55*ta/Math.sqrt(tb*tc)-.10*Math.sqrt(err/n)-.015*(Math.abs(t.w-p.w)+Math.abs(t.h-p.h)+Math.abs(dx)+Math.abs(dy));
   best[Number(t.label)-10]=Math.max(best[Number(t.label)-10],s);
  }
 }
 if(best.every(s=>s<0))return {label:null,score:0,margin:0,rank:[]};
 const rank=best.map((score,n)=>({label:String(10+n),score})).sort((a,b)=>b.score-a.score);
 return {label:rank[0].label,score:rank[0].score,margin:rank[0].score-rank[1].score,rank:rank.slice(0,4)};
}
/* WHOLE_BASS_PAIR14_BANK_END */
function smallFretPairs(g,gr,w,h,m){for(const s of m.staves){const G=s.gap,bass=G>=12&&G<=20&&s.lines.length===4,guitar=(G===14||G===16)&&s.lines.length===6;
  const saved=s.rhythm?.pairStems||[];
  if(saved.length)delete s.rhythm.pairStems;
  if((G>12&&!bass&&!guitar)||G<8||(!s.rhythm?.stems?.length&&!saved.length))continue;
  for(const l of s.lines){const row=m.digits.filter(d=>!d.reject&&!d.ignored&&d.box&&Math.abs(d.y-l.y)<G*.12).sort((a,b)=>a.x-b.x);
    for(let i=0;i+1<row.length;i++){const a=row[i],b=row[i+1];if(a.verified||b.verified||a.paren||b.paren||a.ghost||b.ghost||!/^\d$/.test(String(b.label)))continue;
      const protectedDigit=d=>d.ownerConfirmed||d.ai||d.gptAccepted||d.learned||d.taught;
      /* 14px 베이스에서 좁은 1이 4로 분류돼 10·11·12가 두 박으로 갈라지는 경우만 복원한다.
         두 숫자 모두 미확정이고, 실제 픽셀도 아래 가로획 없는 좁은 1 모양일 때만 허용한다. */
      const bassPairSafe=bass&&!protectedDigit(a)&&!protectedDigit(b);
      const lead4=G===14&&((guitar&&!protectedDigit(b))||bassPairSafe)&&narrowPairOne(gr,w,h,a,G);
      const tail4=G===14&&bassPairSafe&&String(a.label)==='1'&&narrowPairOne(gr,w,h,b,G);
      if(String(a.label)!=='1'&&!lead4)continue;
      const gap=b.box[0]-a.box[2]-1,dx=b.x-a.x,ha=bh(a.box),hb=bh(b.box),midX=(a.box[0]+b.box[2])/2;
      if(gap<2||gap>G*.4||dx>G*.95||bw(a.box)>G*(G===12 ? .45 : .4)||bw(a.box)>ha*.6||Math.min(ha,hb)<G*.5||Math.abs(ha-hb)>G*.25||Math.abs((a.box[1]+a.box[3]-b.box[1]-b.box[3])/2)>G*.15||b.box[2]-a.box[0]+1>G*1.35)continue;
      const tailTrial=G===14&&bassPairSafe&&!lead4&&!tail4&&String(a.label)==='1'&&['0','3','6','8'].includes(String(b.label));
      let wholePairLabel=null;
      if((!lead4&&a.score<.78)||a.margin<.035||(!tail4&&b.score<.78)||(!tailTrial&&b.margin<.035))continue;
      if(s.bars.some(x=>x>=a.box[0]-1&&x<=b.box[2]+1))continue;
      if((row[i-1]&&a.x-row[i-1].x<G*.95)||(row[i+2]&&row[i+2].x-b.x<G*.95))continue;
      const stems=s.rhythm.stems.filter(t=>t.x>=a.x-G*.12&&t.x<=b.x+G*.12);
      let chordStem=null;
      if(guitar&&!stems.length&&saved.length){
        const near=saved.filter(t=>t.x>=a.x-G*.12&&t.x<=b.x+G*.12);
        if(near.length!==1)continue;
        const t=near[0];
        // A separate, aligned fret on another string supplies the lost anchor.
        // Neither a beam alone nor a second guess establishes a chord.
        const anchor=m.digits.find(d=>d!==a&&d!==b&&!d.reject&&!d.ignored&&!d.guessed&&!d.guess&&!d.ai&&!d.gptAccepted&&!d.smallPair&&
          !d.ghost&&!d.paren&&/^\d{1,2}$/.test(String(d.label))&&d.score>=.83&&d.margin>=.045&&Math.abs(d.x-t.x)<=1&&
          s.lines.some(line=>line!==l&&Math.abs(d.y-line.y)<G*.12));
        if(!anchor||![a.score,b.score,a.margin,b.margin].every(Number.isFinite))continue;
        chordStem={...t,anchor:anchor.x};stems.push(chordStem);
      }
      if(stems.length!==1||Math.abs(stems[0].x-midX)>G*.2||Math.abs(stems[0].x-a.x)<G*.16||Math.abs(stems[0].x-b.x)<G*.16)continue;
      if(bass&&(stems[0].dir!==-1||stems[0].inner||stems[0].recovered||stems[0].anchor==null||!(stems[0].near<=s.top&&stems[0].far<s.top-G*.7)))continue;
      if(guitar){
        const stem=stems[0];
        if(stem.dir!==1||stem.inner||stem.recovered||stem.anchor==null||!(stem.near>=s.bot&&stem.far>s.bot+G*.7))continue;
      }
      let total=0,bright=0;for(let y=Math.ceil(l.a);y<=Math.floor(l.b);y++)for(let x=Math.ceil(a.box[2]+1);x<=Math.floor(b.box[0]-1);x++){total++;if(pixels(gr,w,h,x,y)>=195)bright++;}
      /* 12px에서는 두 숫자 사이의 오선 자체가 어둡다. 중앙 기둥을 이미 엄격히 확인했으므로 오선 행 밝기만으로 결합을 막지 않는다. */
      /* CONTINUOUS_BASS_PAIR14_BEGIN */
      if(!total)continue;
      if(G!==12&&bright/total<.8){
        // 14px 4-line bass: existing 11/12 path plus original-size whole-pair evidence for ambiguous 10/13/16/18. Keep geometry and protection.
        if(G!==14||!bassPairSafe||lead4||tail4||String(a.label)!=='1'||(!['1','2'].includes(String(b.label))&&!tailTrial)||
          ![a.score,a.margin,b.score,b.margin].every(Number.isFinite)||a.score<.83||a.margin<.045||(!tailTrial&&(b.score<.83||b.margin<.045))||(tailTrial&&b.score<.8)||
          [a,b].some(d=>d.tied||d.merged||d.twoDigit||d.pairLead||d.slideIn||d.slideInto||d.hopo)||bright/total>=.2)continue;
        if((m.rests||[]).some(r=>r.box&&midX>=r.box[0]-G*.55&&midX<=r.box[2]+G*.55&&a.y>=r.box[1]-G*.55&&a.y<=r.box[3]+G*.55))continue;
        const onLine=y=>s.lines.some(z=>y>=z.a-1&&y<=z.b+1);
        const oneSpine=d=>{
          const [x0,y0,x1,y1]=d.box.map(Math.round),H=y1-y0+1,W=x1-x0+1;
          if(W>G*.4||H<8||W/H>.6)return false;
          let rows=0;for(let y=y0+1;y<=y1;y++)if(!onLine(y))rows++;
          if(rows<4)return false;
          for(let x=x0;x<x1;x++){
            let both=0,lower=0;
            for(let y=y0+1;y<=y1;y++){if(onLine(y))continue;
              if(pixels(gr,w,h,x,y)<150&&pixels(gr,w,h,x+1,y)<150)both++;
              if(y>=y0+Math.ceil(H*.4))for(let xx=x0;xx<=x1;xx++)if(xx!==x&&xx!==x+1&&pixels(gr,w,h,xx,y)<150)lower++;
            }
            if(both>=rows*.8&&lower<=1)return true;
          }return false;
        };
        if(!oneSpine(a)||(String(b.label)==='1'&&!oneSpine(b)))continue;
        let off=0,light=0;
        for(let y=Math.ceil(Math.max(a.box[1],b.box[1]));y<=Math.floor(Math.min(a.box[3],b.box[3]));y++){
          if(onLine(y))continue;
          for(let x=Math.ceil(a.box[2]+1);x<=Math.floor(b.box[0]-1);x++){off++;if(pixels(gr,w,h,x,y)>=195)light++;}
        }
        if(!off||light/off<.9)continue;
        const side=[a.box[0]-2,a.box[0]-1,b.box[2]+1,b.box[2]+2].map(x=>pixels(gr,w,h,Math.round(x),Math.round(l.y)));
        if(!side.every(v=>v<150))continue;
        // Conservative raw exterior evidence: do not change a candidate with an adjacent
        // unexplained ink stroke, even if the earlier parenthesis classifier missed it.
        const exterior=(left)=>{
          const near=Math.round(left?a.box[0]-1:b.box[2]+1),far=Math.round(near+(left?-1:1)*G*.65);
          let rows=0,ink=0;
          for(let y=Math.max(0,Math.floor(Math.min(a.box[1],b.box[1])-G*.2));y<=Math.min(h-1,Math.ceil(Math.max(a.box[3],b.box[3])+G*.2));y++){
            if(onLine(y))continue;let hit=0;
            for(let x=Math.min(near,far);x<=Math.max(near,far);x++)if(pixels(gr,w,h,x,y)<150)hit++;
            if(hit)rows++;ink+=hit;
          }
          return {rows,ink};
        };
        const exteriorInk=[exterior(true),exterior(false)];
        if(exteriorInk.some(z=>z.rows>=2&&z.ink>=3))continue;
        /* WHOLE_BASS_PAIR14_BEGIN */
        if(tailTrial){
          const box=[a.box[0],Math.min(a.box[1],b.box[1]),b.box[2],Math.max(a.box[3],b.box[3])].map(Math.round);
          const p=E().crop(gr,w,h,box),bg=[];
          for(let y=box[1];y<=box[3];y++){
            const samples=[box[0]-3,box[0]-2,box[0]-1,box[2]+1,box[2]+2,box[2]+3].map(x=>1-pixels(gr,w,h,x,y)/255).sort((a,b)=>a-b);
            bg.push((samples[2]+samples[3])/2);
          }
          const hit=wholeRank(p,bg,b.box[0]-box[0]);
          if(!['10','13','16','18'].includes(hit.label)||hit.score<.86||hit.margin<.035||(hit.label!=='1'+b.label&&b.margin>=.045))continue;
          wholePairLabel=hit.label;
          a.wholeStaffPair=true;
        }
        /* WHOLE_BASS_PAIR14_END */
        a.continuousStaffPair=true;
      }else if(tailTrial&&b.margin<.035){continue;
      }
      /* CONTINUOUS_BASS_PAIR14_END */
      if(chordStem){
        s.rhythm.stems.push(chordStem);s.rhythm.stems.sort((u,v)=>u.x-v.x);
        a.chordPair=true;
      }
      a.was=a.label;if(lead4)a.leadingOnePair=true;if(lead4||tail4)a.bassLeadingOne=true;a.label=wholePairLabel||('1'+String(tail4?'1':b.label));a.box=[a.box[0],Math.min(a.box[1],b.box[1]),b.box[2],Math.max(a.box[3],b.box[3])];a.x=midX;
      a.score=Math.min(a.score,b.score);a.margin=Math.min(a.margin,b.margin);a.twoDigit=true;a.smallPair=true;a.guessed=true;if(bass)a.bassPair=true;if(guitar)a.guitarPair=true;
      try{const p=E().crop(g,w,h,a.box);a.z=E().feature(p.a,p.w,p.h);}catch(e){}
      b.reject=true;b.merged=true;b.ignored=true;b.smallPairTail=true;i++;
    }
  }
}m.digits=m.digits.filter(d=>!d.smallPairTail);}
/* 숨은 앞자리 1 찾기(V4.4.38, 2026-12-01 수호의 실제 PDF: 「12」 앞에 슬라이드 선이 1 에 닿아 있어 1 이 글자로 잡히지 않고 「2」만 남음):
   확신한 한 자리 숫자 바로 왼쪽(틈 0.22칸 이하)에, 그 숫자 높이만큼 서 있는 가는 세로 획(폭 0.3칸 이하)이 있고 그 획이 숫자 높이 밖(위·아래)으로는 이어지지 않으면 앞자리 1 이다. */
/* 슬라이드 인(V4.4.49, 2026-12-01 수호: 「슬라이드 인 인식 실패」 — 퇴사할게여 29·30마디 「5-5 ⁄12」「10 ⁄12」): 숫자 왼쪽 1.4칸 안에서 숫자 아래(또는 위)쪽에서 올라(내려)오는 곧은 비스듬한 선을 찾으면
   그 숫자에 slideInto='below'('above'). 줄 높이 행은 세지 않고, 다른 숫자 상자 안 잉크와 붙임줄 호(휘어짐)는 빼려고 곧은 선만 받는다 */
function slideInto(g,w,h,m){const dark=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&g[y*w+x]<150;
for(const s of m.staves){const G=s.gap,onLine=y=>s.lines.some(l=>y>=(l.a!=null?l.a:l.y)-1&&y<=(l.b!=null?l.b:l.y)+1);
 const ds=m.digits.filter(d=>!d.reject&&!d.merged&&d.box&&d.y>=s.top-G*.2&&d.y<=s.bot+G*.2);
 const inDigit=(x,y)=>ds.some(e=>x>=e.box[0]-1&&x<=e.box[2]+1&&y>=e.box[1]-1&&y<=e.box[3]+1);
 for(const d of ds){if(!/^\d+$/.test(String(d.label)))continue;const cy=(d.box[1]+d.box[3])/2,xr=Math.round(d.box[0]-1),L=Math.round(G*1.4);
  /* 붙임줄·이음줄 호(엔진이 찾은 ties)가 이 숫자로 들어오면 그 끝을 슬라이드로 보지 않음 */
  if((m.ties||[]).some(t=>t.box&&t.box[2]>=d.box[0]-G*.7&&t.box[2]<=d.box[2]+G*.3&&t.box[1]<d.box[3]+G*.8&&t.box[3]>d.box[1]-G*.8))continue;let best=null;
  for(const dir of [1,-1]){for(let k=.35;k<=2.2;k+=.15){for(let y0=Math.round(cy-G*.25*dir);dir>0?y0<=cy+G*.45:y0>=cy-G*.45;y0+=dir){
    let run=0,miss=0,first=-1,last=-1,xs=[],ys=[];for(let c=0;c<=L;c++){const x=xr-c,y=Math.round(y0+dir*k*c);if(onLine(y)||inDigit(x,y)){continue;}let hit=false;for(const dy of [0,-1,1])if(dark(x,y+dy)){hit=true;break;}
     if(hit){if(first<0)first=c;last=c;run++;miss=0;xs.push(x);ys.push(y);}else{if(first>=0&&++miss>2)break;}}
    if(first<0||first>G*.35)continue;const span=last-first;
    /* 선의 먼 끝이 앞 숫자에 붙어 있으면 앞 음에서 나가는 선(슬라이드 아웃)이지 이 음으로 들어오는 선이 아님 */{const lx=xr-last,ly=Math.round(y0+dir*k*last);if(ds.some(e=>e!==d&&lx<=e.box[2]+G*.3&&lx>=e.box[0]-2&&Math.abs(ly-(e.box[1]+e.box[3])/2)<G*.7))continue;}if(span<G*.5||Math.abs(k*span)<G*.3)continue;
    /* 선이 가는지: 지나는 자리 위아래 0.3칸 밖은 비어 있어야(숫자·빔·호가 아님) */let thick=0;for(let i=0;i<xs.length;i+=2){let t=0;for(let yy=ys[i]-Math.round(G*.35);yy<=ys[i]+Math.round(G*.35);yy++)if(dark(xs[i],yy)&&!onLine(yy))t++;if(t>G*.45)thick++;}
    if(thick>xs.length*.25)continue;
    /* 곧은 선인지: 찾은 점들이 직선에서 1.3px 넘게 벗어나지 않아야(휘어진 호 아님) — 양 끝 두 점으로 직선을 긋고 잼 */{const n=xs.length;if(n<4)continue;const sx=xs[0],sy=ys[0],ex=xs[n-1],ey=ys[n-1];let dev=0;for(let i=0;i<n;i++){const t=(xs[i]-sx)/((ex-sx)||1),py=sy+t*(ey-sy);dev=Math.max(dev,Math.abs(py-ys[i]));}if(dev>1.3)continue;if(run<(span+1)*.7)continue;}
    const sc=run/(span+1)*span;if(!best||sc>best.sc)best={sc,dir,k,span};}}}
  if(best&&best.span>=G*.5){d.slideInto=best.dir>0?'below':'above';}}}}
/* 화음 사이 기둥을 1 로 읽은 것 버리기 (V4.4.50, gpbench 「16분·화음」: 2번 줄 2 와 4번 줄 2 사이에 가짜 1): 같은 세로줄의 위·아래에 다른 숫자가 있고,
   그 「1」의 위 끝과 아래 끝에서 이웃 숫자까지 세로선이 끊기지 않고 이어지면(줄 높이 행은 건너뜀) 그 1 은 기둥 토막이다 */
function chordStemOnes(g,w,h,m){for(const s of m.staves){const G=s.gap,onL=y=>s.lines.some(l=>y>=(l.a!=null?l.a:l.y)-1&&y<=(l.b!=null?l.b:l.y)+1),dark=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&g[y*w+x]<150;
 const ds=m.digits.filter(d=>!d.reject&&d.box&&d.y>=s.top-G*.2&&d.y<=s.bot+G*.2);
 for(const d of ds){if(String(d.label)!=='1')continue;const cx=(d.box[0]+d.box[2])/2;
  const up=ds.filter(e=>e!==d&&Math.abs((e.box[0]+e.box[2])/2-cx)<G*.45&&e.box[3]<=d.box[1]+1&&d.box[1]-e.box[3]<G*2.2).sort((a,b)=>b.box[3]-a.box[3])[0];
  const dn=ds.filter(e=>e!==d&&Math.abs((e.box[0]+e.box[2])/2-cx)<G*.45&&e.box[1]>=d.box[3]-1&&e.box[1]-d.box[3]<G*2.2).sort((a,b)=>a.box[1]-b.box[1])[0];
  if(!up&&!dn)continue;
  /* 폭이 아주 가는(기둥 굵기) 1 이 위·아래 숫자 사이에 끼어 있으면 기둥 토막 — 숫자 쪽 끝에 생긴 작은 틈 때문에 이어짐 검사가 안 될 수 있어 먼저 본다 */
  if(d.thin&&up&&dn&&bw(d.box)<=Math.max(3,G*.2)){d.reject=true;d.stemOne=true;continue;}
  const xs=[];for(let x=Math.round(d.box[0]);x<=Math.round(d.box[2]);x++)xs.push(x);
  const joined=(y0,y1)=>{if(y1<y0)return true;return xs.some(x=>{for(let y=y0;y<=y1;y++){if(onL(y))continue;if(!dark(x,y)&&!dark(x-1,y)&&!dark(x+1,y))return false;}return true;});};
  const okUp=up?joined(Math.round(up.box[3])+1,Math.round(d.box[1])-1):true,okDn=dn?joined(Math.round(d.box[3])+1,Math.round(dn.box[1])-1):true;
  /* 옅은 회색 기둥 토막 (V4.4.62, 자습 2026-12-06 저장된 기타 악보): 영상 그림의 기둥은 밝기 150~170 이라 위 검사(150 보다 어두운 것)로는 끊겨 보인다.
     폭이 가는 1 이 바로 위(또는 아래) 숫자와 같은 세로줄에 있고, 그 숫자 반대쪽으로 상자 끝에서 바로 「바탕보다 옅게라도 어두운」 세로선이 0.5칸 넘게 끊김 없이 이어지면 기둥 토막.
     진짜 1 은 글자 끝과 기둥 사이에 틈이 있어 상자 끝에서 바로 이어지지 않는다 */
  if(bw(d.box)<=Math.max(6,G*.3)&&(up||dn)){const x0=Math.round(cx),yy=Math.round(d.y-G*.5),bgs=[];for(const dx of [-G*.6,G*.6,-G*.8,G*.8]){const xx=Math.round(cx+dx);if(xx>=0&&xx<w&&yy>=0&&yy<h&&!onL(yy))bgs.push(g[yy*w+xx]);}
   if(bgs.length){const bg=Math.max(...bgs),lite=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&g[y*w+x]<bg-45;const down=!!up&&!(dn&&!up);let n=0;
    for(let y=Math.round(down?d.box[3]+1:d.box[1]-1),k=0;k<G*1.2&&y>0&&y<h-1;y+=down?1:-1,k++){if(onL(y))continue;if(lite(x0,y)||lite(x0-1,y)||lite(x0+1,y))n++;else break;}
    if(n>=G*.5){d.reject=true;d.stemOne=true;d.liteStem=true;continue;}}}
  /* 위·아래 둘 다 이어져 있거나, 한쪽만 있어도 그쪽으로 이어지고 반대쪽으로 기둥이 줄 밖까지 계속되면 */
  if((up&&dn&&okUp&&okDn)||((up||dn)&&(up?okUp:okDn)&&(()=>{const x=Math.round(cx);let n=0;for(let y=Math.round(up?d.box[3]+1:d.box[1]-1);up?y<Math.min(h-1,d.box[3]+G*1.2):y>Math.max(0,d.box[1]-G*1.2);y+=up?1:-1){if(onL(y))continue;if(dark(x,y)||dark(x-1,y)||dark(x+1,y))n++;else break;}return n>=G*.5;})())){d.reject=true;d.stemOne=true;}}}}
function leadOne(g,w,h,m){const E3=E();for(const s of m.staves){const G=s.gap;for(const e of m.digits){if(e.reject||e.ignored||!e.box||e.pairLead||e.verified||e.paren||!/^\d$/.test(String(e.label))||!E3.eligible(e)||e.y<s.top-.1||e.y>s.bot+.1)continue;if(Number('1'+e.label)>24)continue;const y0=Math.round(e.box[1]),y1=Math.round(e.box[3]),bhh=y1-y0+1;if(bhh<G*.45)continue;const onLine=y=>s.lines.some(l=>y>=l.a-1&&y<=l.b+1);let rows=0;for(let y=y0;y<=y1;y++)if(!onLine(y))rows++;if(rows<4)continue;
 const xr=Math.round(e.box[0])-1,xl=Math.max(Math.ceil(s.x0),Math.round(e.box[0]-G*.62));let run=[];for(let x=xr;x>=xl;x--){let n=0;for(let y=y0;y<=y1;y++)if(!onLine(y)&&pixels(g,w,h,x,y)<140)n++;if(n>=rows*.78)run.push(x);else if(run.length)break;}
 if(!run.length||run.length>Math.max(2,G*.3))continue;const sx1=run[0],sx0=run[run.length-1];if(xr-sx1>G*.3)continue;
 /* 숫자 높이 밖으로 이어지면 마디선·기둥 */let out=0;const ext=Math.round(G*.3);for(let d=2;d<=ext;d++){for(const y of [y0-d,y1+d]){if(y<0||y>=h||onLine(y))continue;if(pixels(g,w,h,sx0,y)<140||pixels(g,w,h,sx1,y)<140)out++;}}if(out>ext*.5)continue;
 if(s.bars.some(b=>b>=sx0-2&&b<=sx1+2))continue;if(m.digits.some(d=>d!==e&&!d.reject&&d.box&&Math.abs(d.y-e.y)<G*.12&&d.box[2]>=sx0-1&&d.box[0]<=sx1+1))continue;
 /* 그 1 의 왼쪽에 잉크가 닿아 있으면(그래서 글자로 안 잡혔던 것) 앞 음에서 미끄러져 들어오는 슬라이드 선이다 */let ink=0;for(let x=Math.max(0,Math.round(sx0-G*.4));x<=sx0-2;x++)for(let y=y0;y<=y1;y++)if(!onLine(y)&&pixels(g,w,h,x,y)<140)ink++;
 e.was=e.label;e.label='1'+e.label;e.box=[sx0,e.box[1],e.box[2],e.box[3]];e.x=(e.box[0]+e.box[2])/2;e.leadOne=true;if(ink>=G*.35)e.slideIn=true;}}}
/* 꼬리를 숫자 1 로 읽지 않기: 맨 윗줄·맨 아랫줄의 가는 「1」 가운데, 제 자리에는 기둥이 없고 바로 왼쪽(0.4~1.2칸) 기둥이 그 줄 밖으로 뻗어 있으면 그 기둥의 꼬리다. */
/* 「4」로 읽었지만 실제로는 깃발 큰 1 (V4.4.72, 2026-12-09 자습 (나) 보관함 곡 1x32awj 2쪽: 1 을 4 로 18번 읽음).
   흐린 굵은 글꼴의 1 은 왼쪽 위 깃발이 커서 판별기가 4 와 헷갈린다(점수 0.8 아래). 14·20px 독립 합성 표본에서 1 오판 차이가 0.061~0.064였고
   진짜 4 는 0.20 이상이었다. 차이 상한을 0.07로 넓히되 아래 원본 픽셀 조건은 그대로 지킨다. 진짜 4 는 세로획 왼쪽 아래(높이 45~85%)에
   가로획·빗금 잉크가 있고(12개 넘음) 폭도 넓다(높이의 0.7 넘음). 좁고 그 자리가 비었으면 1. 기둥 지우기 전 그림(gr)으로 잰다 */
function oneNot4(g,w,h,m){for(const s of m.staves){for(const d of m.digits){if(d.reject||d.ignored||d.verified||!d.box||String(d.label)!=='4'||(d.score||0)>=.8||(d.margin||0)>=.07||d.y<s.top-.1||d.y>s.bot+.1)continue;
 const x0=Math.round(d.box[0]),x1=Math.round(d.box[2]),y0=Math.round(d.box[1]),y1=Math.round(d.box[3]),H=y1-y0+1,W=x1-x0+1;if(W/H>=.65||H<s.gap*.45)continue;
 const cols=[];for(let x=x0;x<=x1;x++){let n=0;for(let y=y0;y<=y1;y++)if(pixels(g,w,h,x,y)<150)n++;cols.push(n);}const mx=Math.max(...cols);if(mx<H*.5)continue;let sl=x0;while(sl<x1&&cols[sl-x0]<mx*.6)sl++;
 let low=0;for(let y=y0+Math.floor(H*.45);y<=y0+Math.floor(H*.85);y++)for(let x=x0;x<sl-1;x++)if(pixels(g,w,h,x,y)<150)low++;
 if(low<=H*.2){d.was=d.label;d.label='1';d.score=Math.max(d.score||0,.86);d.margin=Math.max(d.margin||0,.08);d.not4=true;}}}}
function dropFlagOnes(m){for(const s of m.staves){const G=s.gap,st=s.rhythm&&s.rhythm.stems||[];if(!st.length)continue;for(const d of m.digits){if(d.reject||d.verified||String(d.label)!=='1'||!(d.narrow1||d.thin)||!d.box)continue;const top=Math.abs(d.y-s.top)<G*.3,bot=Math.abs(d.y-s.bot)<G*.3;if(!top&&!bot)continue;if(st.some(t=>Math.abs(t.x-d.x)<G*.3&&Math.abs(t.b-t.a)>=G*1.2))continue;if(st.some(t=>d.x-t.x>=G*.4&&d.x-t.x<=G*1.2&&(bot?Math.max(t.a,t.b)>s.bot+G*.8:Math.min(t.a,t.b)<s.top-G*.8))){d.reject=true;d.flagTail=true;}}}}
/* 줄 안을 지나가는 기둥 지우기(V4.4.27): 기타프로식 악보는 기둥이 숫자 아래에서 시작해 줄을 뚫고 내려간다.
   그 기둥이 줄과 만나는 곳을 숫자 「1」로 읽지 않도록, 숫자 찾기에 쓰는 그림에서만 길고 가는 세로선을 지운다(리듬 찾기는 원래 그림을 씀).
   마디선(맨 윗줄~맨 아랫줄에 꼭 맞는 선)과 숫자 자리(선 끝이 줄 근처에서 끝나는 부분)는 남긴다. */
function eraseStems(g,w,h,staves){let out=null;for(const s of staves){const G=s.gap,top=s.top,bot=s.bot,y0=Math.max(0,Math.floor(top-G*3)),y1=Math.min(h-1,Math.ceil(bot+G*3)),thin=Math.max(2,G*.2),minLen=G*1.6;
 const onLine=y=>s.lines.some(l=>y>=l.a-1&&y<=l.b+1);
 for(let x=Math.max(1,Math.floor(s.x0));x<=Math.min(w-2,Math.ceil(s.x1));x++){let y=y0;while(y<=y1){if(g[y*w+x]>=150){y++;continue;}let a=y;while(y<=y1&&(g[y*w+x]<150||onLine(y)&&y<=bot+1&&y>=top-1&&g[Math.min(y1,y+2)*w+x]<150))y++;let b=y-1;if(b-a+1<minLen)continue;
   if(a>=top-2&&b<=bot+2&&a<=top+2&&b>=bot-2)continue; // 마디선
   if(b<top-G*.3||a>bot+G*.3)continue; // 줄 밖에만 있는 선
   // 가는 선인지: 줄 사이 행에서 가로 폭을 잼
   let wide=0,n=0;for(let yy=a;yy<=b;yy++){if(onLine(yy))continue;n++;let l=x,r=x;while(l>0&&g[yy*w+l-1]<150&&x-l<thin+2)l--;while(r<w-1&&g[yy*w+r+1]<150&&r-x<thin+2)r++;if(r-l+1>thin)wide++;}if(!n||wide>n*.12)continue;
   // 끝이 줄 근처(숫자 자리)에서 끝나면 그 줄의 숫자 띠는 남김
   const touch=yy=>{if(yy<0||yy>=h)return false;for(let k=0;k<3;k++){const Y=yy+(yy<a?-k:k);if(Y<0||Y>=h||onLine(Y))continue;for(let q=x-3;q<=x+3;q++)if(q>=0&&q<w&&g[Y*w+q]<150)return true;}return false;};
   let ea=a,eb=b;if(touch(a-1))for(const l of s.lines)if(Math.abs(a-l.y)<G*.5)ea=Math.max(ea,Math.ceil(l.y+G*.5));if(touch(b+1))for(const l of s.lines)if(Math.abs(b-l.y)<G*.5)eb=Math.min(eb,Math.floor(l.y-G*.5));
   ea=Math.max(ea,Math.floor(top-G*.5));eb=Math.min(eb,Math.ceil(bot+G*.5));if(eb-ea<G*.4)continue;
   if(!out)out=g.slice();for(let yy=ea;yy<=eb;yy++){if(s.lines.some(l=>yy>=l.a&&yy<=l.b))continue;for(let xx=x-1;xx<=x+1;xx++)if(g[yy*w+xx]<200){let l2=xx,r2=xx;while(l2>0&&g[yy*w+l2-1]<200&&xx-l2<thin)l2--;while(r2<w-1&&g[yy*w+r2+1]<200&&r2-xx<thin)r2++;if(r2-l2+1<=thin+1)for(let q=l2;q<=r2;q++)out[yy*w+q]=255;}}}}}
 return out||g;}
/* 2분·온쉼표(V4.4.52, 2026-12-02 수호: 「84마디는 2분쉼표가 빠졌는데 넣어줘」, 「100마디 뒤에 2분쉼표가 없네」): 줄에 얹힌(2분) / 매달린(온) 꽉 찬 네모.
   V3 쉼표 찾기는 키가 0.82칸 넘는 것(4분·8분·16분)만 봐서 이 둘을 못 찾았다. 줄 바로 위(2분)·아래(온)로 0.18~0.65칸 두께의 검은 칸이 0.5~1.3칸 폭으로
   고르게(윗변·아랫변 평평) 이어지고, 반대쪽은 비어 있으면(숫자는 줄 위아래로 다 걸침) 쉼표. 숫자·박자표·TAB 글자와 겹치면 뺀다 */
function flatRests(g,w,h,s,ds){const G=s.gap,out=[],dk=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&g[y*w+x]<140,lim=Math.ceil(G*.8),hdr=[s.header&&s.header.time,s.header&&s.header.tab].filter(Boolean);
for(const l of s.lines){let run=null;const end=()=>{if(!run)return;const r=run;run=null;const wd=r.x1-r.x0+1;if(wd<G*.5||wd>G*1.3)return;const hs=r.k==='h'?r.u:r.d,md=hs.slice().sort((a,b)=>a-b)[hs.length>>1];if(md<G*.18||md>G*.65)return;if(hs.filter(v=>Math.abs(v-md)>Math.max(1.5,G*.12)).length>hs.length*.2)return;
const box=r.k==='h'?[r.x0,l.a-md,r.x1,l.b]:[r.x0,l.a,r.x1,l.b+md];if(ds.some(d=>!d.reject&&overlap(d.box,box))||hdr.some(t=>t.box&&overlap(t.box,box)))return;out.push({label:r.k==='h'?'hrest':'wrest',score:.9,margin:.2,box,kind:'rest',flat:true});};
for(let x=Math.ceil(s.x0);x<=Math.floor(s.x1);x++){if(s.bars.some(b=>Math.abs(b-x)<G*.25)){end();continue;}let u=0;for(let y=l.a-1;y>=l.a-lim&&dk(x,y);y--)u++;let d=0;for(let y=l.b+1;y<=l.b+lim&&dk(x,y);y++)d++;
const k=u>=G*.18&&d<=G*.1?'h':d>=G*.18&&u<=G*.1?'w':null;if(k&&run&&run.k===k&&x===run.x1+1){run.x1=x;run.u.push(u);run.d.push(d);}else{end();if(k)run={k,x0:x,x1:x,u:[u],d:[d]};}}end();}return out;}
/* 짧은 붙임줄(V4.4.52, 2026-12-02 수호: 「90마디 11-11 은 이은음이야」, 「96마디 12-12 는 이은음이야, 연결 기호가 너무 짧아 인식이 어려울 거야, 조심하고」):
   가까이 붙은 같은 숫자 사이의 아주 짧은 붙임줄은 V3 붙임줄 찾기(숫자 사이 틈의 65% 넘게 덮는 활)에 안 잡혔다(실측 약 60%).
   같은 줄의 같은 숫자(두 자리 포함) 둘 사이 틈(0.2~2칸)에서 줄 바로 아래(또는 위) 0.13~0.6칸 띠에 활(한 칸에 0.3칸 이하 두께)이 틈의 45% 넘게 이어지고,
   줄에서 먼 쪽 가장자리가 가운데에서 양 끝보다 줄에서 더 멀면(⌣·⌢ 모양) 붙임줄로 더한다. 이 악보의 짧은 붙임줄은 속이 찬 작은 초승달이라
   가운데값이 아니라 먼 쪽 가장자리로 휜 정도를 잰다. 줄에 붙어 있는 것(온쉼표 등)·띠 끝까지 이어진 것(다음 줄 숫자 머리)·마디선 둘레·이미 붙임줄이 있는 곳은 뺀다.
   숫자가 다르면 붙임줄이 아니므로 보지 않는다. 한 숫자를 두 번 읽은 것(「12」 안의 「2」)은 묶기 전에 뺀다(그대로 두면 「122」로 묶여 짝을 못 찾았다) */
function subDigits(ds,G){return ds.filter(d=>ds.some(e=>e!==d&&e.box&&d.box&&String(e.label).length>String(d.label).length&&Math.abs(e.y-d.y)<G*.2&&d.box[0]>=e.box[0]-G*.12&&d.box[2]<=e.box[2]+G*.12));}
function smallTies(g,w,h,s,m){const G=s.gap,out=[],dk=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&g[y*w+x]<150,kA=Math.ceil(G*.13),kB=Math.ceil(G*.6);
for(const l of s.lines){let ds=m.digits.filter(d=>!d.reject&&!d.ignored&&d.box&&Math.abs(d.y-l.y)<G*.3);const sub=subDigits(ds,G);ds=ds.filter(d=>!sub.includes(d)).sort((a,b)=>a.x-b.x);const nums=[];
for(const d of ds){const q=nums[nums.length-1];if(q&&d.box[0]-q.x1<G*.45&&d.x-q.last.x<G*.72){q.label+=String(d.label);q.x1=d.box[2];q.last=d;}else nums.push({label:String(d.label),x0:d.box[0],x1:d.box[2],last:d});}
for(let i=1;i<nums.length;i++){const A=nums[i-1],B=nums[i],gap=B.x0-A.x1;if(A.label!==B.label||!/^\d+$/.test(A.label)||gap<G*.2||gap>G*2)continue;
if(m.ties.some(t=>t.box[2]>A.x1-G*.3&&t.box[0]<B.x0+G*.3&&Math.abs(cy(t.box)-l.y)<G*1.1))continue;let best=null;
for(const dir of [1,-1]){const pts=[],x0=Math.ceil(A.x1+1),lineEdge=dir>0?l.b:l.a;let free=0,yLo=1e9,yHi=-1e9;
for(let x=x0;x<=Math.floor(B.x0-1);x++){if(s.bars.some(b=>Math.abs(b-x)<G*.3)){pts.push(null);continue;}const ys=[];
for(let k=kA;k<=kB;k++){const y=Math.round(l.y+dir*k);if(s.lines.some(q=>q!==l&&Math.abs(y-q.y)<Math.max(2.5,G*.16)))continue;if(dk(x,y))ys.push(y);}
if(!ys.length||ys.length>G*.3||dk(x,Math.round(l.y+dir*kB))&&dk(x,Math.round(l.y+dir*(kB+1)))){pts.push(null);continue;}
const nearY=ys[0],farY=ys[ys.length-1];let gapOk=false;for(let y=lineEdge+dir;(y-nearY)*dir<0;y+=dir)if(!dk(x,y)){gapOk=true;break;}if(gapOk)free++;
yLo=Math.min(yLo,nearY,farY);yHi=Math.max(yHi,nearY,farY);pts.push(farY);}
const idx=pts.map((v,j)=>v===null?-1:j).filter(j=>j>=0);if(idx.length<Math.max(3,pts.length*.45))continue;const a=idx[0],b=idx[idx.length-1];if(idx.length<(b-a+1)*.8)continue;
if(free<idx.length*.6)continue;
const vs=idx.map(j=>pts[j]),n=Math.max(1,Math.floor(vs.length*.25)),ends=vs.slice(0,n).concat(vs.slice(-n)),midv=vs.slice(n,-n);if(!midv.length)continue;
if((mid(midv)-mid(ends))*dir<Math.max(.6,G*.02))continue;if(yHi-yLo>G*.45)continue;
best={kind:'tie',label:'tie',score:.85,margin:.2,box:[x0+a,yLo,x0+b,yHi],dir,small:true};break;}
if(best)out.push(best);}}return out;}
/* 흐린 타브 줄(자습 2026-12-05 (나), 저장된 원본 ckfqzgj 5줄 모두): 영상 캡처는 바탕이 회색(약 243)이고 줄이 흐린 회색(약 205)이라, 바탕을 하얗게 맞추면 줄이 205 보다 밝아져
   4/6줄 타브를 하나도 못 찾았다. 보통대로 줄을 못 찾을 때만, 옅은 회색(175~239)을 진하게 본 복사본으로 줄 자리를 찾고, 찾은 줄 띠(±1행)의 옅은 화소만 진하게 만든다(숫자·바탕은 그대로) */
function faintStaff(g,w,h){const E3=E(),ok=st=>st.some(s=>s.lines.length===4||s.lines.length===6);if(ok(E3.staves(g,w,h)))return g;const t=Uint8Array.from(g,v=>v>=175&&v<240?v-60:v),st=E3.staves(t,w,h).filter(s=>s.lines.length===4||s.lines.length===6);if(!st.length)return g;const o=Uint8Array.from(g);for(const s of st)for(const l of s.lines)for(let y=Math.max(0,Math.floor(l.a)-1);y<=Math.min(h-1,Math.ceil(l.b)+1);y++)for(let x=Math.max(0,Math.floor(s.x0));x<=Math.min(w-1,Math.ceil(s.x1));x++){const i=y*w+x;if(o[i]>=210&&o[i]<240)o[i]=Math.max(0,o[i]-35);}return ok(E3.staves(o,w,h))?o:g;}
function analyze(src,opt={}){let E3=E(),w=src.width,h=src.height,gr=faintStaff(normalized(E3.gray(src),w,h),w,h),g=eraseStems(gr,w,h,E3.staves(gr,w,h).filter(s=>s.lines.length===4||s.lines.length===6)),base=E3.analyze(g,w,h,undefined,opt.photo),m={w,h,staves:base.staves.filter(s=>s.lines.length===4||s.lines.length===6),digits:base.digits.slice(),rests:base.rests.slice(),ties:base.ties.slice(),texts:[],warnings:[],tempo:null};for(let s of m.staves){let G=s.gap;s.bars=strictBars(gr,w,h,s);let ds=m.digits.filter(d=>d.y>=s.top-.1&&d.y<=s.bot+.1);s.header=getHeader(g,w,h,s,ds);if(s.header.time){m.digits=m.digits.filter(d=>!overlap(d.box,s.header.time.box));ds=ds.filter(d=>!overlap(d.box,s.header.time.box));s.bars=s.bars.filter(x=>x<s.header.time.box[0]||x>s.header.time.box[2]);}if(s.header.tab){m.digits=m.digits.filter(d=>!overlap(d.box,s.header.tab.box));ds=ds.filter(d=>!overlap(d.box,s.header.tab.box));s.bars=s.bars.filter(x=>x<s.header.tab.box[0]||x>s.header.tab.box[2]);}/* 마디선이 가운데를 지나가는 「숫자」 버리기(V4.4.69, 자습 2026-12-08 보관함 곡 1x32awj): 굵은 마디선의 위·아래 끝 둥근 마디(줄과 만나는 곳)를 2·5·6·9·1 로 읽어 마디마다 헛음이 생기고 박이 반으로 줄었다. 진짜 숫자는 마디선 위에 겹쳐 찍지 않으므로, 마디선 x 가 상자 안(끝 포함)을 지나면 숫자가 아니다. 줄 맨 앞·맨 끝(오선 끝에서 0.6칸 안)의 세로줄은 오선 위로 길게 뻗으면 마디선 목록에 안 들어가므로, 거기서는 오선 높이 전체를 잇는 세로 잉크가 상자 안을 지나면 뺀다. ScoreLearn 이 reject 를 되살리므로 목록에서 아예 뺀다 */{const fullCol=x=>{let n=0,t=Math.round(s.top),bt=Math.round(s.bot);for(let y=t;y<=bt;y++)if(gr[y*w+x]<150)n++;return n>=(bt-t+1)*.92;},atEdge=d=>(d.box[0]<=s.x0+G*.6||d.box[2]>=s.x1-G*.6)&&(()=>{for(let x=Math.max(0,d.box[0]);x<=Math.min(w-1,d.box[2]);x++)if(fullCol(x))return true;return false;})(),onBar=d=>d.box&&d.y>=s.top-G*.3&&d.y<=s.bot+G*.3&&(s.bars.some(b=>b>=d.box[0]&&b<=d.box[2])||atEdge(d));m.digits=m.digits.filter(d=>!onBar(d));ds=ds.filter(d=>!onBar(d));}try{m.rests.push(...flatRests(g,w,h,s,ds));}catch(e){}s.rhythm=getRhythm(gr,w,h,s,ds,m.rests);stubBeams(gr,w,h,s);s.rhythm.staccato=staccatoDots(gr,w,h,s);s.rhythm.dotted=stemDots(gr,w,h,s);for(let q of s.rhythm.missing){let cs=s.lines.map(l=>{const candidates=[0,-.16,.16].map(dx=>digitBox(g,w,h,s,q.x+G*dx,l.y)).filter(d=>d&&Math.abs(d.x-q.x)<=G*.38&&!m.digits.some(e=>!e.reject&&Math.abs(e.x-d.x)<G*.42&&Math.abs(e.y-d.y)<G*.15)&&![s.header.time,s.header.tab,...m.rests,...m.ties].some(e=>e&&overlap(e.box,d.box)));return candidates.sort((a,b)=>(b.score+b.margin*.25)-(a.score+a.margin*.25))[0];}).filter(Boolean).sort((a,b)=>b.score-a.score);if(cs[0]&&cs[0].score>=.82&&cs[0].margin>=.045&&(!cs[1]||cs[0].score-cs[1].score>=.055)){m.digits.push(cs[0]);q.resolved=true;}else {let loc=s.lines.map(l=>{let x=Math.round(q.x),v=0;for(let yy=Math.round(l.y-G*.42);yy<=l.y+G*.42;yy++){if(Math.abs(yy-l.y)<G*.14)continue;for(let xx=x-Math.round(G*.23);xx<=x+Math.round(G*.23);xx++)if(pixels(g,w,h,xx,yy)<190)v++;}return {y:l.y,v};}).sort((a,b)=>b.v-a.v);if(loc[0]?.v>=2&&loc[0].v>(loc[1]?.v||0)+1)q.y=loc[0].y;}}}
if(opt.first&&m.staves.length)m.tempo=E3.tempo(g,w,h,m.staves[0],E3.templates(),Number(opt.tempo)||0);if(m.tempo&&!m.tempo.value&&opt.tempo)m.tempo.value=+opt.tempo;retryDigits(g,w,h,m);recoverChordDigits(g,w,h,m);fixDigits(g,w,h,m,gr);dropFlagOnes(m);chordStemOnes(gr,w,h,m);oneNot4(gr,w,h,m);parenMarks(g,gr,w,h,m);pairLead(g,w,h,m);smallFretPairs(g,gr,w,h,m);leadOne(g,w,h,m);slideInto(g,w,h,m);consensus(m.digits);if(root.ScoreLearn&&typeof root.ScoreLearn.apply==='function'){m.learnedCount=root.ScoreLearn.apply(m,E3.eligible);}try{for(let s of m.staves)m.ties.push(...smallTies(g,w,h,s,m));}catch(e){}m.texts=textRegions(g,w,h,m);if(m.staves.length){chordGuess(g,w,h,m);beamChordCandidates(g,w,h,m);}m.ornaments=ornaments(g,w,h,m);for(let s of m.staves){try{s.gaps=lineGaps(g,w,h,s,m,gr);}catch(e){s.gaps=[];}}if(!m.staves.length)m.warnings.push('No supported 4/6-line TAB staff');return m;}
/* 줄의 흰 빈칸(2026-12-01 수호: 「연음일 때 숫자를 지운 음을 프로그램이 인식을 못하네」).
   3번은 붙임줄 뒤 숫자를 지우고 그 자리를 흰 빈칸으로 둔다(줄을 다시 긋지 않음). 숫자도 다른 잉크도 없는데 줄만 끊긴 자리를 찾아 두면,
   tabscan 이 그 자리를 「앞 음에 이어지는 음」으로 읽어 박이 밀리지 않는다. 결과: [{x, line(위에서 몇째 줄), w(빈칸 폭)}] */
function lineGaps(g,w,h,s,m,gr){/* 빈칸 자리의 기둥(V4.4.49): 숫자가 지워진 음은 기둥 찾기(숫자 둘레만 봄)에 안 잡힌다 → 원래 그림(gr)에서 빈칸 가운데 ±0.35칸에 줄 밖으로 1칸 넘게 뻗은 가는 세로선을 직접 찾음 (퇴사할게여 23마디 4번째 박) */
const stemAt=cx=>{if(!gr)return null;let best=null;for(const dir of [1,-1]){const edge=dir>0?s.bot:s.top;for(let x=Math.round(cx-G*.35);x<=Math.round(cx+G*.35);x++){if(x<1||x>=w-1)continue;let y=Math.round(edge+dir*G*.15),len=0,miss=0,tip=y,started=false;const isInk=yy=>gr[yy*w+x]<150&&!(gr[yy*w+x-2]<150&&gr[yy*w+x+2]<150);while(!started&&y>0&&y<h-1&&Math.abs(y-edge)<G*.8){if(isInk(y))started=true;else y+=dir;}/* 기둥이 줄에서 조금 떨어져 시작해도(침범 안 함) */while(started&&y>0&&y<h-1&&Math.abs(y-edge)<G*5){if(isInk(y)){len++;miss=0;tip=y;}else if(++miss>1)break;y+=dir;}if(len>=G*1.0&&(!best||len>best.len))best={x,len,dir,edge,tip};}}
 if(best){/* 꼬리·빔 개수(8분=1, 16분=2): 기둥 끝에서 오른쪽으로 휘어 내려오는(올라오는) 꼬리 잉크, 또는 끝에서 옆으로 뻗은 굵은 막대(빔) */const {x,dir,tip}=best,onL=y=>s.lines.some(l=>y>=(l.a!=null?l.a:l.y)-1&&y<=(l.b!=null?l.b:l.y)+1),dk=(xx,yy)=>xx>=0&&yy>=0&&xx<w&&yy<h&&gr[yy*w+xx]<150;
  let n=0;const barAt=yy=>{let L=0,R=0;while(dk(x-L-1,yy)&&L<G*12)L++;while(dk(x+R+1,yy)&&R<G*12)R++;return Math.max(L,R)>=G*.6;};
  for(let k=0;k<3;k++){const y0=Math.round(tip-dir*k*G*.5);let hit=false;for(let dy=-2;dy<=Math.round(G*.25);dy++){const yy=y0-dir*dy;if(!onL(yy)&&barAt(yy)){hit=true;break;}}if(hit)n++;else break;}
  if(!n){let ink=0,cols=0;for(let dx=Math.round(G*.2);dx<=Math.round(G*.9);dx++){let c=0;for(let dy=0;dy<=Math.round(G*1.3);dy++){const yy=tip-dir*dy;if(!onL(yy)&&dk(x+dx,yy))c++;}if(c){cols++;ink+=c;}}if(cols>=G*.25&&ink>=G*.5)n=1;}
  best.n=n;}
 return best;};
let out=[],G=s.gap,ds=(m.digits||[]),others=[s.header&&s.header.time,s.header&&s.header.tab].concat(m.rests||[]).filter(Boolean);
s.lines.forEach((l,li)=>{let ya=Math.max(0,Math.round((l.a!=null?l.a:l.y)-1)),yb=Math.min(h-1,Math.round((l.b!=null?l.b:l.y)+1)),x0=Math.max(0,Math.round(s.x0+G*1.2)),x1=Math.min(w-1,Math.round(s.x1-G*.3)),run=0;
for(let x=x0;x<=x1+1;x++){let ink=false;if(x<=x1)for(let y=ya;y<=yb;y++)if(g[y*w+x]<170){ink=true;break;}
if(!ink&&x<=x1){run++;continue;}
if(run>=G*.45&&run<=G*2.4){let a=x-run,b=x-1,cx=(a+b)/2,n=0,ys=Math.max(0,Math.round(l.y-G*.42)),ye=Math.min(h-1,Math.round(l.y+G*.42)),xa=Math.round(a+run*.22),xb=Math.round(b-run*.22);
/* 빈칸은 정말 비어 있어야 한다: 흐린 회색도 잉크로 친다(작은 악보의 흐린 숫자를 빈칸으로 보면 없는 붙임줄 음이 생김 — gpbench 「작은 악보」에서 확인) */
for(let yy=ys;yy<=ye;yy++)for(let xx=xa;xx<=xb;xx++)if(g[yy*w+xx]<215)n++;
if(n<=Math.max(1,(xb-xa+1)*(ye-ys+1)*.012)&&!ds.some(d=>d.box&&d.box[0]<b&&d.box[2]>a&&Math.abs(d.y-l.y)<G*.5)&&!others.some(o=>o.box&&o.box[0]<b&&o.box[2]>a&&o.box[1]<l.y+G*.4&&o.box[3]>l.y-G*.4)){const st=stemAt(cx);out.push(st?{x:cx,line:li,w:run,stem:{x:st.x,a:Math.min(st.tip,st.edge),b:Math.max(st.tip,st.edge),len:st.len,dir:st.dir,edge:st.edge,far:st.tip,near:st.edge+st.dir*G*.22,gapStem:true,n:st.n||0}}:{x:cx,line:li,w:run});}}
run=0;}});return out;}

/* 스타카토(2026-11-29 수호 설명: 기둥·빔 위의 점은 16분음표가 아니라 스타카토). 기둥의 오선 반대쪽 끝 바로 너머에 있는 작고 둥근 점을 찾는다. 결과: 점이 붙은 기둥의 x 목록 */
/* 끊긴 빔 토막(V4.4.51, gpbench 「16분·화음」): 16분음표의 둘째 빔이 옆 음까지 가지 않고 기둥에서 짧게만 뻗은 토막은 빔 찾기에서 빠져 8분으로 읽혔고,
   그 마디가 한 칸 넘쳐 전체가 반으로 줄었다. 첫째 빔이 있는 기둥에서, 첫째 빔과 같은 간격만큼 안쪽(둘째 빔 자리)에 기둥에 붙은 짧은 가로 막대가 있으면 빔으로 넣음 */
function stubBeams(g,w,h,s){const rh=s.rhythm;if(!rh||!rh.stems||!rh.beams)return;const G=s.gap,dark=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&g[y*w+x]<150;
 const gaps=[];for(const a of rh.beams)for(const b of rh.beams)if(a!==b&&a.dir===b.dir&&a.l<b.r&&b.l<a.r){const d=Math.abs(a.y-b.y);if(d>G*.25&&d<G*1.1)gaps.push(d);}
 const bg=gaps.length?gaps.sort((a,b)=>a-b)[gaps.length>>1]:G*.5;
 for(const t of rh.stems){const on=rh.beams.filter(b=>b.dir===t.dir&&t.x>=b.l-G*.25&&t.x<=b.r+G*.25&&Math.abs(b.y-t.far)<G*1.1);if(on.length!==1)continue;
  const b1=on[0],y2=Math.round(b1.y-t.dir*bg);if(rh.beams.some(b=>b.dir===t.dir&&Math.abs(b.y-y2)<bg*.5&&t.x>=b.l-G*.25&&t.x<=b.r+G*.25))continue;
  for(const side of [-1,1]){let best=0;for(const dy of [-1,0,1]){const y=y2+dy;let x=Math.round(t.x)+side*2,n=0;while(Math.abs(x-t.x)<G*2.2&&dark(x,y)){n++;x+=side;}if(n>best)best=n;}
   if(best>=G*.35&&best<=G*1.9){/* 두께: 위아래 한 줄도 같은 길이로 진한지 */let th=0;for(const dy of [-2,2]){let x=Math.round(t.x)+side*2,n=0;while(Math.abs(x-t.x)<G*2.2&&dark(x,y2+dy)){n++;x+=side;}if(n>=best*.6)th++;}
    if(th>=1){const l=side<0?t.x-best-2:t.x,r=side<0?t.x:t.x+best+2;rh.beams.push({l,r,y:y2,dir:t.dir,n:1,stub:true});break;}}}}}
function staccatoDots(g,w,h,s){let out=[],G=s.gap;for(let t of s.rhythm.stems){let up=((t.a+t.b)/2)<s.top,end=up?Math.min(t.a,t.b):Math.max(t.a,t.b),y0=Math.round(up?end-G*1.0:end+G*.12),y1=Math.round(up?end-G*.12:end+G*1.0),x0=Math.round(t.x-G*.4),x1=Math.round(t.x+G*.4);if(y0<0||y1>=h||x0<0||x1>=w)continue;
/* V4.4.48 (2026-12-01 수호: 「이 스타카토 인식이 안 되잖아」 — 퇴사할게여 4·38·104마디 E 의 7): 점 바로 위에 코드 글자(E)가 붙어 있으면 그 글자 아랫부분도 이 칸에 들어와
   「칸 안의 잉크 전체가 점 하나」 조건에서 버려졌다. 칸 안의 잉크를 덩어리로 나눠, 칸 가장자리에 닿지 않는 점 모양 덩어리가 하나라도 있으면 스타카토. 칸 가장자리에 닿는 덩어리(글자·빔·숫자)는 무시 */
let W=x1-x0+1,H=y1-y0+1,seen=new Uint8Array(W*H),hit=false;for(let yy=0;yy<H&&!hit;yy++)for(let xx=0;xx<W&&!hit;xx++){if(seen[yy*W+xx]||g[(y0+yy)*w+x0+xx]>=140)continue;let st=[[xx,yy]],n=0,minX=1e9,maxX=-1,minY=1e9,maxY=-1;seen[yy*W+xx]=1;while(st.length){let [a,b]=st.pop();n++;if(a<minX)minX=a;if(a>maxX)maxX=a;if(b<minY)minY=b;if(b>maxY)maxY=b;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){let X=a+dx,Y=b+dy;if(X<0||Y<0||X>=W||Y>=H||seen[Y*W+X]||g[(y0+Y)*w+x0+X]>=140)continue;seen[Y*W+X]=1;st.push([X,Y]);}}
 if(minX<=0||maxX>=W-1||minY<=0||maxY>=H-1)continue;let bw=maxX-minX+1,bh=maxY-minY+1;if(bw<Math.max(2,G*.08)||bh<Math.max(2,G*.08)||bw>G*.34||bh>G*.34||n/(bw*bh)<.55||Math.abs(bw-bh)>Math.max(2,G*.12))continue;
 /* 점과 기둥 끝 사이가 비어 있어야(기둥에 붙은 꼬리 끝이 아님) */let gapOk=true;const cxp=Math.round(x0+(minX+maxX)/2);if(up){for(let y=y0+maxY+1;y<end-1;y++)if(g[y*w+cxp]<140){gapOk=false;break;}}else{for(let y=end+2;y<y0+minY;y++)if(g[y*w+cxp]<140){gapOk=false;break;}}if(!gapOk)continue;hit={x:x0+(minX+maxX)/2,y:y0+(minY+maxY)/2,r:Math.max(bw,bh)/2};}
if(hit){out.push(t.x);(out.pos=out.pos||[]).push({sx:t.x,...hit});}}return out;}
/* 점음표(2026-11-30 자습, 저장된 원본에서 점4분음표를 4분음표로 읽고 쉼표를 덧붙이던 실수): 기둥 바로 오른쪽(0.28~1.0칸)에 기둥 높이(끝에서 0.3칸까지) 안에서 따로 떨어져 있는 작고 둥근 점을 찾는다.
   기둥 끝 너머 가운데의 점은 스타카토라 여기서 보지 않는다. 꼬리·빔·줄·숫자는 창 가장자리에 닿거나 크거나 둥글지 않아 빠진다. 결과: 점이 붙은 기둥의 x 목록 */
function stemDots(g,w,h,s){let out=[],G=s.gap;for(let t of s.rhythm.stems){let ya=Math.min(t.a,t.b),yb=Math.max(t.a,t.b),x0=Math.round(t.x+G*.28),x1=Math.round(t.x+G*(t.inner?1.3:1.0))/* 줄 안 기둥은 점이 숫자 오른쪽에 있어 더 멂 (V4.4.47) */,y0=Math.max(0,Math.round(ya-G*.6)),y1=Math.min(h-1,Math.round(yb+G*.6));if(x0<0||x1>=w)continue;let W=x1-x0+1,H=y1-y0+1,seen=new Uint8Array(W*H),found=false;
for(let y=0;y<H&&!found;y++)for(let x=0;x<W&&!found;x++){if(seen[y*W+x]||g[(y+y0)*w+x+x0]>=140)continue;let st=[[x,y]],minX=x,maxX=x,minY=y,maxY=y,n=0;seen[y*W+x]=1;while(st.length){let [cx,cy]=st.pop();n++;if(cx<minX)minX=cx;if(cx>maxX)maxX=cx;if(cy<minY)minY=cy;if(cy>maxY)maxY=cy;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){let nx=cx+dx,ny=cy+dy;if(nx<0||ny<0||nx>=W||ny>=H||seen[ny*W+nx]||g[(ny+y0)*w+nx+x0]>=140)continue;seen[ny*W+nx]=1;st.push([nx,ny]);}}
let bw=maxX-minX+1,bh=maxY-minY+1,cy=(minY+maxY)/2+y0;if(minX<=0||maxX>=W-1||minY<=0||maxY>=H-1)continue;if(bw<Math.max(2,G*.12)||bh<Math.max(2,G*.12)||bw>G*.45||bh>G*.45||n/(bw*bh)<.55||Math.abs(bw-bh)>Math.max(2,G*.12))continue;if(cy<ya-G*.3||cy>yb+G*.3)continue;
/* 줄 위에 얹힌 점(숫자 조각·줄 얼룩)과 옆 기둥에 더 가까운 점은 빼고, 점 둘레가 깨끗해야 함 */
if(s.lines.some(l=>cy>=l.a-G*.12&&cy<=l.b+G*.12))continue;let px=(minX+maxX)/2+x0;if(s.rhythm.stems.some(q=>q!==t&&Math.abs(q.x-px)<G*.28))continue;found={x:px,y:cy,r:Math.max(bw,bh)/2};}
if(found){out.push(t.x);(out.pos=out.pos||[]).push({sx:t.x,...found});}}return out;}
/* 해머온·풀오프 호(자습 2026-12-04 (가)): 서로 다른 숫자 둘을 잇는 작은 호는 숫자 아래(또는 위)에 떨어져 그려지고 가운데가 옆 줄에 겹친다 → V3 붙임줄 찾기(줄 높이 ±0.9칸, 옆 줄 행 제외)에서 빠졌다.
   같은 줄의 이웃한 두 숫자 사이(다른 숫자가 끼지 않고 마디선을 넘지 않음)에서, 숫자 아래(위) 1.3칸 안의 가는 선이 칸의 65% 이상 이어지고 가운데가 양 끝보다 0.12칸 넘게 바깥이면 호로 본다. 결과는 markTied 가 hopo 로 표시. */
function hopoArcs(g,w,h,m){if(!m.digits||!m.staves)return 0;let n=0;const ok=d=>!d.reject&&!d.ignored&&d.box;for(const s of m.staves){const G=s.gap,ds=m.digits.filter(d=>ok(d)&&d.y>=s.top-G*.5&&d.y<=s.bot+G*.5),lineRow=y=>s.lines.some(l=>y>=(l.a!=null?l.a:l.y)-1&&y<=(l.b!=null?l.b:l.y)+1);
/* run: 같은 줄의 이웃한 숫자들(2개 또는 3개). 숫자 사이 칸들만 모아 호 모양인지 본다 → {dir,y0,y1} 또는 null */
const test=run=>{const A=run[0],B=run[run.length-1],segs=[];for(let k=1;k<run.length;k++)segs.push([Math.ceil(run[k-1].box[2]+1),Math.floor(run[k].box[0]-1)]);
for(const dir of [1,-1]){const edge=dir>0?Math.max(...run.map(d=>d.box[3])):Math.min(...run.map(d=>d.box[1])),pts=[];let thick=0;/* 호가 옆 오선 줄에 얹힌 칸(자습 2026-12-06 (가)): 줄 행(±1)을 통째로 빼면 호의 반이 안 보여 놓쳤다 → 줄 바로 위·아래 한 행이 숫자 바깥(A 왼쪽·B 오른쪽)에서는 밝은데 여기서만 진하면 호로 친다 */const xa=Math.max(0,Math.round(A.box[0]-G*.3)),xb=Math.min(w-1,Math.round(B.box[2]+G*.3)),rim=[];for(const l of s.lines){const la=Math.round(l.a!=null?l.a:l.y),lb=Math.round(l.b!=null?l.b:l.y),ly=[la-1,lb+1];/* 호가 오선 줄과 겹쳐 지나는 칸(자습 2026-12-08 (가), 9 H 12 가 맨 아랫줄을 지남): 줄이 옅은 회색인 그림에서는 줄 행 자체도 숫자 바깥에서 옅고 여기서만 진하면 호로 친다 */for(let y=la;y<=lb;y++)ly.push(y);for(const y of ly){if(y<0||y>=h||(y-edge)*dir<1||(y-edge)*dir>Math.round(G*1.3))continue;if(g[y*w+xa]>=140||g[y*w+xb]>=140)rim.push(y);}}for(const [x0,x1] of segs)for(let x=x0;x<=x1;x++){let ys=[];for(let k=1;k<=Math.round(G*1.3);k++){const y=Math.round(edge+dir*k);if(y<0||y>=h)break;if(lineRow(y)){if(rim.includes(y)&&g[y*w+x]<140)ys.push(y);continue;}if(g[y*w+x]<140)ys.push(y);}
if(ys.length>G*.45){thick++;pts.push(null);continue;}pts.push(ys.length?mid(ys):null);}const valid=pts.filter(v=>v!==null);if(thick>pts.length*.2||valid.length<pts.length*.65)continue;
const q=Math.max(1,Math.floor(pts.length*.25)),ends=pts.slice(0,q).concat(pts.slice(-q)).filter(v=>v!==null),midp=pts.slice(q,-q).filter(v=>v!==null);if(!ends.length||!midp.length)continue;const depth=(mid(midp)-mid(ends))*dir;if(depth<G*.08)continue;
const sv=valid.slice().sort((a,b)=>a-b),y0=sv[Math.floor(sv.length*.1)],y1=sv[Math.ceil(sv.length*.9)-1];if(y1-y0>G*.9)continue;return {dir,y0,y1};}return null;};
/* 호 위·아래의 기울인 H·P 글자(자습 2026-12-08 (가), 연습 악보 「해머링 잇따라」): 작은 「11」 숫자로 읽혀 두 숫자 사이에 낀 숫자가 되어 호를 막았다(9 H 12, 1 H 2 — 2번) →
   두 숫자 가운데(±0.8칸)에 있고 높이가 0.62칸·양쪽 숫자의 85% 보다 낮은 「숫자」는 막지 않는다. 호가 맞고 그 글자가 호 바깥쪽에 있으면 숫자 목록에서 뺀다(ignored) */
const lab=(d,A,B)=>bh(d.box)<G*.62&&bh(d.box)<bh(A.box)*.85&&bh(d.box)<bh(B.box)*.85&&Math.abs(d.x-(A.x+B.x)/2)<G*.8,
labs=(A,B)=>ds.filter(d=>d!==A&&d!==B&&d.x>A.box[2]&&d.x<B.box[0]&&lab(d,A,B)),
labSide=(A,B,r)=>labs(A,B).every(d=>r.dir>0?d.y>Math.max(A.box[3],B.box[3]):d.y<Math.min(A.box[1],B.box[1])),
labDrop=(A,B)=>{for(const d of labs(A,B))d.ignored=true;};
const free=(A,B,l)=>{const x0=Math.ceil(A.box[2]+1),x1=Math.floor(B.box[0]-1);return !(s.bars||[]).some(x=>x>A.x&&x<B.x)&&!ds.some(d=>d!==A&&d!==B&&d.x>A.box[2]&&d.x<B.box[0]&&!lab(d,A,B))&&!m.ties.some(t=>t.box[0]<x1&&t.box[2]>x0&&Math.abs(cy(t.box)-l.y)<G*1.6);};
const link=(t,A,B)=>{try{Object.defineProperty(t,'pair',{value:[A,B],enumerable:false,configurable:true});}catch(e){}return t;};
const pairOk=(A,B)=>String(A.label)!==String(B.label)&&B.x-A.x>=G*1.2&&B.x-A.x<=G*6&&Math.floor(B.box[0]-1)-Math.ceil(A.box[2]+1)>=G*.8;
for(const l of s.lines){const row=ds.filter(d=>Math.abs(d.y-l.y)<G*.3).sort((a,b)=>a.x-b.x);for(let i=1;i<row.length;i++){const A=row[i-1],B=row[i];if(!pairOk(A,B)||!free(A,B,l))continue;const r=test([A,B]);if(!r||!labSide(A,B,r))continue;labDrop(A,B);m.ties.push(link({kind:'tie',label:'tie',score:.85,margin:.2,box:[Math.ceil(A.box[2]+1),r.y0,Math.floor(B.box[0]-1),r.y1],dir:r.dir,hopoArc:true,ly:l.y},A,B));n++;}
/* 세 음을 한 호로 묶은 레가토(자습 2026-12-06 (가), 연습 악보 「5 P 4 P 1」「6 P 5 P 4」): 둘씩 잘라 보면 호가 한쪽으로만 기울어 휜 모양 시험에 떨어졌다 → 셋을 한꺼번에 보고, 맞으면 숫자 사이 두 토막을 호로 남긴다(markTied 가 뒤 두 숫자를 hopo 로) */
for(let i=2;i<row.length;i++){const A=row[i-2],M=row[i-1],C=row[i];if(!pairOk(A,M)||!pairOk(M,C)||!free(A,M,l)||!free(M,C,l))continue;const r=test([A,M,C]);if(!r||!labSide(A,M,r)||!labSide(M,C,r))continue;labDrop(A,M);labDrop(M,C);
for(const [P,Q] of [[A,M],[M,C]])m.ties.push(link({kind:'tie',label:'tie',score:.85,margin:.2,box:[Math.ceil(P.box[2]+1),r.y0,Math.floor(Q.box[0]-1),r.y1],dir:r.dir,hopoArc:true,ly:l.y,run3:true},P,Q));n+=2;}
/* 네 음을 한 호로(자습 2026-12-08 (가), 연습 악보 「8 P 7 H 10 H 12」): 셋씩 잘라도 호의 한쪽 끝만 보여 못 찾았다 → 넷을 한꺼번에 본다 */
for(let i=3;i<row.length;i++){const q=row.slice(i-3,i+1),pr=[[q[0],q[1]],[q[1],q[2]],[q[2],q[3]]];if(pr.some(([P,Q])=>!pairOk(P,Q)||!free(P,Q,l)))continue;const r=test(q);if(!r||pr.some(([P,Q])=>!labSide(P,Q,r)))continue;
for(const [P,Q] of pr){labDrop(P,Q);m.ties.push(link({kind:'tie',label:'tie',score:.85,margin:.2,box:[Math.ceil(P.box[2]+1),r.y0,Math.floor(Q.box[0]-1),r.y1],dir:r.dir,hopoArc:true,ly:l.y,run3:true},P,Q));}n+=3;}}}return n;}
function ornaments(g,w,h,m){let out=[];
/* 붙임줄로 잡힌 것 중 한쪽 끝이 다른 쪽보다 훨씬 높은 선은 붙임줄(활 모양)이 아니라 위·아래로 나가는 꼬리다 → 붙임줄에서 빼서 아래에서 슬라이드 아웃으로 다시 본다 */
m.ties=m.ties.filter(t=>{let s=m.staves.find(q=>t.box[1]>=q.top-q.gap*2&&t.box[3]<=q.bot+q.gap*2);if(!s)return true;let G=s.gap,endY=x=>{let ys=[];for(let y=Math.max(0,Math.floor(t.box[1]-G*.5));y<=Math.min(h-1,Math.ceil(t.box[3]+G*.5));y++){if(s.lines.some(l=>y>=l.a-1&&y<=l.b+1))continue;if(g[y*w+Math.round(x)]<160)ys.push(y);}return ys.length?mid(ys):null;},n=Math.max(2,Math.round((t.box[2]-t.box[0])*.15)),L=[],R=[];for(let k=0;k<n;k++){let a=endY(t.box[0]+k),b=endY(t.box[2]-k);if(a!=null)L.push(a);if(b!=null)R.push(b);}let cyT=(t.box[1]+t.box[3])/2,ln=s.lines.slice().sort((p,q)=>Math.abs(p.y-cyT)-Math.abs(q.y-cyT))[0],ly=ln?ln.y:cyT;if(!L.length&&!R.length)return true;return Math.abs((L.length?mid(L):ly)-(R.length?mid(R):ly))<G*.3;});
hopoArcs(g,w,h,m);
for(let s of m.staves){let G=s.gap,mask=Uint8Array.from(g),ds=m.digits.filter(d=>d.y>=s.top&&d.y<=s.bot);for(let l of s.lines){for(let y=l.a;y<=l.b;y++)for(let x=Math.max(0,Math.floor(s.x0));x<=Math.min(w-1,s.x1);x++)mask[y*w+x]=255;}for(let x of s.bars)maskBox(mask,w,h,[x-G*.13,s.top-G*.2,x+G*.13,s.bot+G*.2]);for(let d of ds)maskBox(mask,w,h,[d.box[0]-1,d.box[1]-1,d.box[2]+1,d.box[3]+1]);for(let q of [...m.rests,...m.ties])maskBox(mask,w,h,[q.box[0]-1,q.box[1]-1,q.box[2]+1,q.box[3]+1]);for(let p of [s.header.tab,s.header.time])if(p)maskBox(mask,w,h,p.box);let cs=E().components(mask,w,h,s.x0,s.top-G*.25,s.x1,s.bot+G*.25);for(let c of cs){let b=c.box,x=cx(b),y=cy(b),near=ds.filter(d=>d.x<x&&x-d.x<G*.95&&Math.abs(y-d.y)<G*.40).sort((a,b)=>b.x-a.x)[0];if(near&&c.w<=G*.30&&c.h<=G*.30&&c.w>=1&&c.h>=2&&c.n/(c.w*c.h)>.55&&x-near.box[2]>G*.10){out.push({kind:'dot',box:b,g:G});continue;}let left=ds.filter(d=>d.x<x&&x-d.x<G*2.4).sort((a,b)=>b.x-a.x)[0],right=ds.filter(d=>d.x>x&&d.x-x<G*2.4).sort((a,b)=>a.x-b.x)[0];if(left&&right&&c.w>=G*.40&&c.w<=G*2.5&&c.h>=G*.23&&c.h<=G*1.3&&c.n/(c.w*c.h)<.5){let pts=[];for(let xx=b[0];xx<=b[2];xx++){let yy=[];for(let y=b[1];y<=b[3];y++)if(mask[y*w+xx]<160)yy.push(y);if(yy.length)pts.push([xx,mid(yy)]);}if(pts.length>=c.w*.72){let a=pts[0],z=pts[pts.length-1],dy=z[1]-a[1];if(Math.abs(dy)>=G*.24&&Math.abs(dy)<G*1.3&&pts.every(p=>Math.abs(p[1]-(a[1]+dy*(p[0]-a[0])/Math.max(1,z[0]-a[0])))<G*.19)){out.push({kind:'slide',box:b,g:G,from:a,to:z});continue;}}}if(c.w>=G*.62&&c.w<=G*1.45&&c.h>=G*.14&&c.h<=G*.43&&c.n/(c.w*c.h)>.72&&!ds.some(d=>Math.abs(d.x-x)<G*.7)){let l=s.lines.find(l=>Math.abs(y-l.y)<G*.42);if(l)out.push({kind:'block',box:b,g:G});}}
/* 슬라이드 아웃(2026-11-29 수호 설명): 숫자·X 바로 뒤에서 위나 아래로 휘어 나가는 꼬리. 「X~」는 뮤트가 아니라 그 음에서 위로/아래로 끝까지 미끄러지는 소리(붕~).
   오선 밖으로 나가므로 위아래로 더 넓게 다시 찾는다. 뒤에 받는 숫자가 없어야 한다(있으면 음 사이 슬라이드). */
let cs2=E().components(mask,w,h,s.x0,s.top-G*1.15,s.x1,s.bot+G*1.15);for(let c of cs2){let b=c.box;if(c.w<G*.35||c.w>G*2.2||c.h<G*.25||c.h>G*1.7||c.n/(c.w*c.h)>=.5)continue;let pts=[];for(let xx=b[0];xx<=b[2];xx++){let yy=[];for(let y=b[1];y<=b[3];y++)if(mask[y*w+xx]<160)yy.push(y);if(yy.length)pts.push([xx,mid(yy)]);}if(pts.length<c.w*.7)continue;let a=pts[0],z=pts[pts.length-1],dy=z[1]-a[1];if(Math.abs(dy)<G*.25)continue;let dir=dy>0?1:-1,bad=0;for(let i=1;i<pts.length;i++)if((pts[i][1]-pts[i-1][1])*dir<-G*.12)bad++;if(bad>pts.length*.15)continue;let near=ds.filter(d=>d.box[2]<=b[0]+G*.25&&b[0]-d.box[2]<G*.7&&Math.abs(a[1]-d.y)<G*.6).sort((p,q)=>q.x-p.x)[0];if(!near)continue;if(ds.some(d=>d!==near&&d.x>near.x&&d.box[0]<b[2]+G*.3&&Math.abs(d.y-near.y)<1.5&&Math.abs(z[1]-d.y)<G*.45&&d.score>=.8))continue;
/* 마디선에 닿아 끝나면 마디를 넘어가는 붙임줄의 반쪽이다(실제 악보: 7⌣|⌣7 이 슬라이드 아웃으로 잘못 잡힘) */
if(s.bars.some(x=>x>near.x&&b[2]>=x-G*.3&&b[0]<x))continue;if(s.rhythm&&s.rhythm.stems.some(t=>t.x>b[0]-1&&t.x<b[2]+1&&Math.min(t.a,t.far==null?t.a:t.far)<b[3]&&Math.max(t.b==null?t.a:t.b,t.far==null?t.a:t.far)>b[1]))continue;out=out.filter(o=>!(o.kind==='slide'&&!o.out&&o.box[0]<=b[2]&&o.box[2]>=b[0]&&o.box[1]<=b[3]&&o.box[3]>=b[1]));out.push({kind:'slide',out:dir>0?'down':'up',box:b,g:G,from:a,to:z,near:{x:near.x,y:near.y}});
/* 꼬리 끝을 숫자(주로 1)로 잘못 읽은 것은 버린다 */
for(let d of ds)if(d!==near&&d.score<.8&&d.x>near.x&&d.box[0]<=b[2]+G*.5&&d.box[2]>=b[2]-G*.4&&Math.abs(d.y-z[1])<G*.7)d.reject=true;}
}return out;}
function consensus(ds){let E3=E();E3.consensus(ds);for(let d of ds){if(d.reject||E3.eligible(d))continue;let peers=ds.filter(e=>e!==d&&e.label===d.label&&e.score>=.79&&E3.similarity(d.z,e.z)>=.90);if(d.score>=.75&&d.margin>=.025&&peers.length)d.agree=true;}return ds;}
const restPath={qrest:['M147 878 307 683Q257 624 230 581Q203 538 203 494Q203 457 227 416.5Q251 376 303 314L287 292Q243 320 205 320Q177 320 163 301.5Q149 283 149 257Q149 225 162.5 196.5Q176 168 199 142L186 123Q117 173 84 214Q51 255 51 303Q51 346 78 366Q105 386 143 386Q173 386 221 363V365L67 570Q168 659 168 736Q168 797 104 878Z',[51,123,307,878]],erest:['M155 269 251 609Q230 590 203.5 582Q177 574 151 574Q108 574 79 597Q50 620 50 663Q50 691 70 710.5Q90 730 121 730Q150 730 168.5 711.5Q187 693 187 662Q187 640 177 623Q177 617 189 617Q244 617 294 703H312L191 269Z',[50,269,312,730]],srest:['M155 147 251 487Q230 468 203.5 460Q177 452 151 452Q108 452 79 475Q50 498 50 541Q50 569 69.5 588.5Q89 608 121 608Q150 608 168.5 589.5Q187 571 187 540Q187 518 177 501Q177 495 189 495Q230 495 267 541L319 731Q298 712 271.5 704Q245 696 219 696Q176 696 147 719Q118 742 118 785Q118 813 138 832.5Q158 852 189 852Q219 852 237 833Q255 814 255 784Q255 774 252 763.5Q249 753 245 745Q245 739 257 739Q312 739 362 825H380L191 147Z',[50,147,380,852]]};
function text(ctx,value,x,y,size,weight,font,color,align='center',maxWidth){ctx.save();ctx.fillStyle=color;ctx.font=(weight||400)+' '+Math.max(2,size)+'px '+font;ctx.textAlign=align;ctx.textBaseline='middle';if(maxWidth)ctx.fillText(value,x,y,maxWidth);else ctx.fillText(value,x,y);if(weight>=900){ctx.strokeStyle=color;ctx.lineWidth=size*.025;if(maxWidth)ctx.strokeText(value,x,y,maxWidth);else ctx.strokeText(value,x,y);}ctx.restore();}
function rest(ctx,type,x,y,G,style){if(type==='wrest'||type==='hrest'){let w=G*.95*style.scale,h=G*.45*style.scale,lw=Math.max(.7,G*.07);ctx.save();ctx.fillStyle=style.color;if(type==='wrest'){ctx.fillRect(x-w/2,y-h,w,h);ctx.fillRect(x-w*.8,y-h-lw/2,w*1.6,lw);}else{ctx.fillRect(x-w/2,y,w,h);ctx.fillRect(x-w*.8,y+h-lw/2,w*1.6,lw);}ctx.restore();return;}if(type==='trest'){for(let i=0;i<3;i++)rest(ctx,'erest',x+(1-i)*G*.16,y+(i-1)*G*.62,G,style);return;}let p=restPath[type];if(!p)return;let b=p[1],h=G*(type==='qrest'?1.48:type==='srest'?1.60:1.12)*style.scale,w=h*(b[2]-b[0])/(b[3]-b[1]);ctx.save();ctx.translate(x-w/2,y+h/2);ctx.scale(w/(b[2]-b[0]),-h/(b[3]-b[1]));ctx.translate(-b[0],-b[1]);ctx.fillStyle=style.color;let path=new Path2D(p[0]);ctx.fill(path);if(style.weight>=700){ctx.lineWidth=style.weight>=900?24:12;ctx.strokeStyle=style.color;ctx.stroke(path);}ctx.restore();}
function tie(ctx,b,dir,G,style){let x=b[0],X=b[2],y=dir<0?b[3]:b[1],h=Math.max(G*.13,bh(b)*.75)*style.scale;ctx.save();ctx.fillStyle=style.color;ctx.beginPath();ctx.moveTo(x,y);ctx.bezierCurveTo(x+(X-x)*.25,y+dir*h,X-(X-x)*.25,y+dir*h,X,y);ctx.bezierCurveTo(X-(X-x)*.25,y+dir*(h+G*.10*(style.weight>=700?1.3:1)),x+(X-x)*.25,y+dir*(h+G*.10*(style.weight>=700?1.3:1)),x,y);ctx.fill();ctx.restore();}
function flag(ctx,t,G,sty){let w=G*.62*sty.scale,h=G*1.16*sty.scale,dir=-t.dir;for(let n=0;n<t.n;n++){ctx.save();ctx.translate(t.x,t.y+dir*n*G*.39*sty.scale);ctx.scale(w,h*dir);ctx.fillStyle=sty.color;ctx.beginPath();ctx.moveTo(0,0);ctx.bezierCurveTo(.12,.24,.98,.30,.98,.63);ctx.bezierCurveTo(.98,.80,.84,.96,.70,1);ctx.bezierCurveTo(.87,.70,.59,.52,.36,.40);ctx.lineTo(0,.28);ctx.closePath();ctx.fill();if(sty.weight>=700){ctx.strokeStyle=sty.color;ctx.lineWidth=sty.weight>=900?.07:.035;ctx.stroke();}ctx.restore();}}
function tempoDraw(ctx,b,val,G,sty){let x=b[0],y=cy(b)+G*.25,rx=G*.28*sty.scale,ry=G*.19*sty.scale;ctx.save();ctx.fillStyle=sty.color;ctx.beginPath();ctx.ellipse(x+rx,y,rx,ry,-.30,0,Math.PI*2);ctx.fill();ctx.fillRect(x+rx*1.72,y-G*1.22*sty.scale,Math.max(.8,G*.085),G*1.27*sty.scale);ctx.restore();text(ctx,'= '+(val||'?'),x+rx*2.7,y-G*.20,G*.95*sty.scale,sty.weight,'Arial,sans-serif',sty.color,'left');}
function sty(s,def={}){return {scale:clamp(+s?.scale||1,.6,3),weight:+s?.weight||def.weight||400,color:s?.color||'#111',font:s?.font||def.font||'Arial,sans-serif'};}
/* 오선 줄 진하기 맞추기(V4.4.17, 사용자 보고: 「진하기를 같게 했는데 연한 오선지도 있고 진한 오선지도 있다」): evenInk 는 칸마다 가장 진한 잉크를 기준으로 삼아서,
   숫자·기둥이 있는 칸의 가는 줄은 그대로 두고 줄만 있는 칸의 줄은 진하게 올려 같은 줄이 칸마다 달라졌음. → 줄 자리를 아는 김에 줄은 따로:
   모든 줄에서 칸(열)마다 줄의 가장 진한 밝기를 재고, 진한 편(아래 15%)의 밝기를 목표로 삼아 그보다 연한 열만 그만큼 진하게 당김. 줄이 끊긴 자리(숫자 둘레 빈칸)는 건드리지 않음. */
function evenLines(c,m,amt){amt=amt>0?amt:1;let w=c.width,h=c.height,x=c.getContext('2d',{willReadFrequently:true}),im=x.getImageData(0,0,w,h),d=im.data,L=i=>(d[i*4]*77+d[i*4+1]*150+d[i*4+2]*29)>>8,cols=[],vals=[];
for(let s of m.staves)for(let l of s.lines){let a=Math.max(0,Math.round(l.a??l.y-1)-1),b=Math.min(h-1,Math.round(l.b??l.y+1)+1);for(let xx=Math.max(0,Math.ceil(s.x0));xx<=Math.min(w-1,Math.floor(s.x1));xx++){let mn=255;for(let y=a;y<=b;y++){let v=L(y*w+xx);if(v<mn)mn=v;}if(mn<238){cols.push([xx,a,b,mn]);vals.push(mn);}}}
if(vals.length<20)return;vals.sort((p,q)=>p-q);let T=vals[Math.floor(vals.length*.15)];if(amt>1)T=Math.max(0,T-(amt-1)*45);
for(let [xx,a,b,mn] of cols){if(mn<=T+4)continue;let f0=(255-T)/Math.max(8,255-mn),f=Math.min(10,amt<1?1+(f0-1)*amt:f0);for(let y=a;y<=b;y++){let p=(y*w+xx)*4;if(d[p]>250&&d[p+1]>250&&d[p+2]>250)continue;d[p]=Math.max(0,255-(255-d[p])*f);d[p+1]=Math.max(0,255-(255-d[p+1])*f);d[p+2]=Math.max(0,255-(255-d[p+2])*f);}}
x.putImageData(im,0,0);}
function evenInk(src,w,h,G,amt){amt=amt>0?amt:1;let c=document.createElement('canvas');c.width=w;c.height=h;let x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(src,0,0,w,h);let im=x.getImageData(0,0,w,h),d=im.data,T=Math.max(16,Math.round(G*2.5)),nx=Math.ceil(w/T),ny=Math.ceil(h/T),dk=new Float32Array(nx*ny).fill(-1),hist=new Uint32Array(256);
for(let ty=0;ty<ny;ty++)for(let tx=0;tx<nx;tx++){hist.fill(0);let n=0,ink=0;for(let y=ty*T;y<Math.min(h,ty*T+T);y++)for(let xx=tx*T;xx<Math.min(w,tx*T+T);xx++){let p=(y*w+xx)*4,L=(d[p]*77+d[p+1]*150+d[p+2]*29)>>8;hist[L]++;n++;if(L<235)ink++;}if(ink<Math.max(3,n*.004))continue;let need=Math.max(2,ink*.12),acc=0,v=0;for(;v<256;v++){acc+=hist[v];if(acc>=need)break;}if(v<228)dk[ty*nx+tx]=v;}
let vs=Array.from(dk).filter(v=>v>=0).sort((a,b)=>a-b);if(vs.length<2)return c;let D=vs[Math.floor(vs.length*.25)];if(vs[vs.length-1]-D<12&&amt<=1)return c;
/* 세기(amt) 100% = 연한 칸을 보통 칸만큼, 그보다 높이면 모든 칸을 그만큼 더 진하게 */
if(amt>1){let D2=Math.max(0,D-(amt-1)*45);for(let i=0;i<dk.length;i++)if(dk[i]>=0&&dk[i]<D+12)dk[i]=D;D=D2;}
for(let i=0;i<dk.length;i++)if(dk[i]<0)dk[i]=D;else if(amt<=1&&dk[i]<D+12)dk[i]=D;
let at=(tx,ty)=>dk[Math.max(0,Math.min(ny-1,ty))*nx+Math.max(0,Math.min(nx-1,tx))];
for(let y=0;y<h;y++){let fy=(y+.5)/T-.5,ty=Math.floor(fy),wy=fy-ty;for(let xx=0;xx<w;xx++){let fx=(xx+.5)/T-.5,tx=Math.floor(fx),wx=fx-tx,loc=(at(tx,ty)*(1-wx)+at(tx+1,ty)*wx)*(1-wy)+(at(tx,ty+1)*(1-wx)+at(tx+1,ty+1)*wx)*wy;if(loc<D+6)continue;let f0=(255-D)/Math.max(8,255-loc),f=Math.min(8,Math.max(1,amt<1?1+(f0-1)*amt:f0)),p=(y*w+xx)*4;if(d[p]>250&&d[p+1]>250&&d[p+2]>250)continue;d[p]=Math.max(0,255-(255-d[p])*f);d[p+1]=Math.max(0,255-(255-d[p+1])*f);d[p+2]=Math.max(0,255-(255-d[p+2])*f);}}
x.putImageData(im,0,0);return c;}
function sharpUp(src,W,H,k){let c=document.createElement('canvas');c.width=W;c.height=H;let x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,W,H);x.imageSmoothingEnabled=true;x.imageSmoothingQuality='high';x.drawImage(src,0,0,W,H);
let im=x.getImageData(0,0,W,H),d=im.data,N=W*H,g=new Uint8Array(N),t=new Uint16Array(N),r=Math.max(1,Math.round(k)),win=2*r+1;
for(let i=0,p=0;i<N;i++,p+=4)g[i]=(d[p]*77+d[p+1]*150+d[p+2]*29)>>8;
// 가로·세로 상자 흐림(반지름 r) → 원본과의 차이만큼 가장자리를 세움(언샤프 마스크)
for(let y=0;y<H;y++){let o=y*W,s=0;for(let i=-r;i<=r;i++)s+=g[o+Math.max(0,Math.min(W-1,i))];for(let xx=0;xx<W;xx++){t[o+xx]=s;s+=g[o+Math.min(W-1,xx+r+1)]-g[o+Math.max(0,xx-r)];}}
let b=new Uint8Array(N),col=new Uint32Array(W);for(let xx=0;xx<W;xx++){let s=0;for(let i=-r;i<=r;i++)s+=t[Math.max(0,Math.min(H-1,i))*W+xx];col[xx]=s;}
for(let y=0;y<H;y++){let o=y*W;for(let xx=0;xx<W;xx++){b[o+xx]=col[xx]/(win*win);col[xx]+=t[Math.min(H-1,y+r+1)*W+xx]-t[Math.max(0,y-r)*W+xx];}}
for(let i=0,p=0;i<N;i++,p+=4){let G=g[i],S=G+1.4*(G-b[i]),L=(S-20)*255/(236-20);L=L<0?0:L>255?255:L;let mx=Math.max(d[p],d[p+1],d[p+2]),mn=Math.min(d[p],d[p+1],d[p+2]);if(mx-mn<36){d[p]=d[p+1]=d[p+2]=L;}else{let dl=L-G;d[p]=Math.max(0,Math.min(255,d[p]+dl));d[p+1]=Math.max(0,Math.min(255,d[p+1]+dl));d[p+2]=Math.max(0,Math.min(255,d[p+2]+dl));}}
x.putImageData(im,0,0);return c;}
/* 2단 악보에서 타브만 남기기(V4.4.11, 사용자 요구: 「2단악보에서 타브악보만 추출」): 오선보(5줄) 바로 아래에 타브(4·6줄)가 있으면 오선보 덩어리(줄 + 붙어 있는 음표·기둥)만 세로로 잘라 내고 위아래를 붙인다.
   오선보 위의 코드 이름·빠르기, 두 단 사이의 가사, 타브 아래 박자 기둥은 빈 줄로 떨어져 있으면 남는다. 두 단을 잇던 세로줄(마디선·묶음줄)의 남은 토막은 지운다. 2단이 아니면 그림을 그대로 돌려준다. */
function tabOnly(src,opt){opt=opt||{};let E3=E(),w=src.width,h=src.height,g=normalized(E3.gray(src),w,h),st=E3.staves(g,w,h).slice().sort((a,b)=>a.top-b.top),pairs=[];
for(let i=0;i<st.length;i++){let s5=st[i];if(s5.lines.length!==5)continue;let t=st.slice(i+1).find(q=>q.top>s5.bot);if(!t||(t.lines.length!==4&&t.lines.length!==6)||t.top-s5.bot>Math.max(s5.gap,t.gap)*16)continue;pairs.push([s5,t]);}
if(!pairs.length)return src;
let ic=document.createElement('canvas');ic.width=w;ic.height=h;let ix=ic.getContext('2d',{willReadFrequently:true});ix.fillStyle='#fff';ix.fillRect(0,0,w,h);ix.drawImage(src,0,0);let sd=ix.getImageData(0,0,w,h),px=sd.data,keep=new Uint8Array(h).fill(1),prevBot=0;
let wipe=i=>{g[i]=255;let p=i*4;px[p]=px[p+1]=px[p+2]=255;px[p+3]=255;},rowInk=y=>{let n=0,o=y*w;for(let x=0;x<w;x++)if(g[o+x]<175&&++n>=2)return true;return false;};
for(let [s5,t] of pairs){let G=s5.gap,top=Math.round(s5.top),bot=Math.round(s5.bot),lim=Math.round(t.top-t.gap*1.1),fa=Math.max(prevBot+1,Math.round(s5.top-G*7),0),fb=Math.max(bot+1,lim),za=Math.max(fa,Math.round(s5.top-G*2.2)),zb=Math.min(Math.round(s5.bot+G*2.2),fb),ya=bot+2,yb=Math.round(t.top)-2,conn=new Uint8Array(w);
// 두 단을 잇는 세로줄(마디선·묶음줄) 칸
if(yb>ya)for(let x=0;x<w;x++){let n=0;for(let y=ya;y<=yb;y++)if(g[y*w+x]<190)n++;if(n>=(yb-ya+1)*.85)for(let k=-2;k<=2;k++)if(x+k>=0&&x+k<w)conn[x+k]=1;}
// ① 오선보 줄에 이어진 잉크(줄·음표 머리·기둥·빔·이음줄)를 따라가며 지움 — 떨어져 있는 코드 이름·가사는 남음
let stack=[];for(let y=Math.max(fa,top-1);y<=Math.min(fb,bot+1);y++)for(let x=0;x<w;x++)if(g[y*w+x]<175)stack.push(y*w+x);
let reach=new Uint8Array(w);while(stack.length){let i=stack.pop();if(g[i]>=175)continue;wipe(i);let y=(i/w)|0,x=i-y*w;if(y>=fb-1)reach[x]=1;for(let dy=-1;dy<=1;dy++){let yy=y+dy;if(yy<fa||yy>fb)continue;for(let dx=-1;dx<=1;dx++){let xx=x+dx;if(xx<0||xx>=w)continue;let q=yy*w+xx;if(g[q]<175)stack.push(q);}}}
// ①-2 오선보 위쪽에 남은 것 정리: 글자(코드 이름·마디 번호)만 남기고 이음줄(납작한 곡선과 그 조각)·스타카토 점·잡티는 지움. 연한 잉크도 잡도록 밝기 215 미만을 잉크로 봄
let comps=(yA,yB)=>{let out=[],seen=new Uint8Array(w*(yB-yA+1));for(let y=yA;y<=yB;y++)for(let x=0;x<w;x++){let i0=y*w+x;if(seen[i0-yA*w]||g[i0]>=215)continue;let px=[i0],x0=x,x1=x,y0=y,y1=y;seen[i0-yA*w]=1;for(let k=0;k<px.length;k++){let i=px[k],cy2=(i/w)|0,cx2=i-cy2*w;if(cx2<x0)x0=cx2;if(cx2>x1)x1=cx2;if(cy2<y0)y0=cy2;if(cy2>y1)y1=cy2;for(let dy=-1;dy<=1;dy++){let yy=cy2+dy;if(yy<yA||yy>yB)continue;for(let dx=-1;dx<=1;dx++){let xx=cx2+dx;if(xx<0||xx>=w)continue;let q=yy*w+xx;if(!seen[q-yA*w]&&g[q]<215){seen[q-yA*w]=1;px.push(q);}}}}out.push({px,x0,x1,y0,y1,w:x1-x0+1,h:y1-y0+1});}return out;},
letter=c=>c.h>=G*.95?c.w<c.h*3:(c.h>=G*.55&&c.w>=c.h*.3&&c.w<=c.h*1.7);
let upC=top-1>=fa?comps(fa,top-1):[];for(let c of upC)if(!letter(c)){for(let i of c.px)wipe(i);c.gone=true;}
let upLetters=upC.filter(c=>!c.gone&&c.h>=G*.95);
// ② 오선보 바로 위아래(줄 간격의 2.2배 안)에 남은 것(덧줄 음표·셈여림 등)도 지움
for(let y=za;y<=zb;y++)for(let x=0;x<w;x++)if(g[y*w+x]<250)wipe(y*w+x);
// ③ 타브 위에 남은 세로줄 토막 지움
for(let y=bot;y<Math.round(t.top)-1;y++)for(let x=0;x<w;x++)if(conn[x]&&g[y*w+x]<250)wipe(y*w+x);
// 오선보에서 타고 내려온 세로줄(지우다가 아래 끝에 닿은 칸)은 타브 윗줄 바로 위까지 마저 지움
for(let x=0;x<w;x++){if(!reach[x])continue;for(let k=-1;k<=1;k++){let xx=x+k;if(xx<0||xx>=w)continue;for(let y=fb;y<Math.round(t.top)-1;y++)if(g[y*w+xx]<225)wipe(y*w+xx);}}
// 타브 마디선 자리 위로 솟은 토막(연해서 위에서 못 따라온 것)도 지움 — 박자 기둥은 마디선 자리가 아니라서 남음
{let tt=Math.round(t.top),tb=Math.round(t.bot),isBar=new Uint8Array(w);for(let x=0;x<w;x++){let n=0;for(let y=tt;y<=tb;y++)if(g[y*w+x]<215)n++;if(n<(tb-tt+1)*.93)continue;let below=0;for(let y=tb+3;y<=Math.min(h-1,tb+Math.max(5,Math.round(t.gap*.4)));y++)if(g[y*w+x]<215)below++;if(!below)isBar[x]=1;}
for(let x=0;x<w;x++){if(!isBar[x])continue;for(let k=-2;k<=2;k++){let xx=x+k;if(xx<0||xx>=w)continue;for(let y=Math.min(fb,bot+1);y<tt-1;y++)if(g[y*w+xx]<235)wipe(y*w+xx);}}}
// ④ 비워진 줄을 잘라 위아래를 붙임 (위쪽 코드 이름과는 조금 띄움)
let a=za,b=zb,pad=Math.max(2,Math.round(G*.6)),between=false;
// 타브 위에 코드 이름이 「한 번 더」 적혀 있는지: 두 단 사이에서 타브 줄에 닿지 않은 글자 모양 덩어리가, 오선보 위 글자들과 가로 자리가 대부분(60% 이상) 겹치면 같은 코드가 두 번 적힌 것
{let yB=Math.round(t.top-t.gap*.3),midC=zb+1<yB?comps(zb+1,yB).filter(c=>c.y1<yB-1&&c.h>=G*.95&&c.w<c.h*3):[];if(upLetters.length&&midC.length){let hit=upLetters.filter(u=>midC.some(c=>Math.abs((c.x0+c.x1)/2-(u.x0+u.x1)/2)<G*1.5)).length;between=hit>=Math.max(1,Math.ceil(upLetters.length*.6));}}
if(between){// 오선보 위쪽 덩어리(빈 줄 1.6칸 넘게 떨어지기 전까지)를 통째로 지움
let up=za,blank=0,lim0=Math.max(fa,Math.round(s5.top-G*9),0);for(let y=za-1;y>=lim0;y--){if(rowInk(y)){up=y;blank=0;}else if(++blank>G*1.6)break;}for(let y=up;y<za;y++)for(let x=0;x<w;x++)if(g[y*w+x]<250)wipe(y*w+x);a=up;while(b+1<=fb&&!rowInk(b+1))b++;b=Math.max(zb,b-pad);}
else{// 위 코드 이름을 타브 바로 위로 붙임
while(a-1>=fa&&!rowInk(a-1))a--;a=Math.min(za,a+pad);while(b+1<=fb&&!rowInk(b+1))b++;b=Math.max(zb,b-pad);}
for(let y=a;y<=b;y++)keep[y]=0;prevBot=Math.round(t.bot);}
/* 잘라 쓰기(V4.4.15~16, 사용자 요구: 「캡처한 것 전체를 쓰지 말고 잘라서」): 캡처 한 장에는 그 줄의 악보 말고도 위아래에 남는 것(한 번 더 찍힌 코드 이름·이음줄·점 등)이 들어 있다.
   위: 타브에 이어진 것(기둥·빔) 위에서 「글자 줄」을 아래부터 찾아, 첫 줄은 남기고 둘째 줄은 첫 줄과 가로 자리가 겹치는 중복이 아닐 때만 남긴다(주법 글자 S·H 줄 + 코드 줄). 그 위는 버린다(첫 장은 제목·빠르기가 있으니 그대로).
        V4.4.15 는 글자가 아닌 것(타브 위에 뜬 이음줄·점)도 「한 줄」로 쳐서 진짜 코드 줄을 잘라 버렸음 → 글자 모양 덩어리만 줄로 인정.
   아래: 타브에 이어진 것과 바로 아래 떠 있는 이음줄·점까지만 남기고, 계이름·가사를 쓸 빈 자리를 둔 뒤 버린다. */
{let rowsK=[];for(let y=0;y<h;y++)if(keep[y])rowsK.push(y);let hh=rowsK.length,gg=new Uint8Array(w*hh),mapY=new Int32Array(h+1),k2=0;for(let y=0;y<h;y++){mapY[y]=Math.min(hh-1,k2);if(keep[y]){gg.set(g.subarray(y*w,(y+1)*w),k2*w);k2++;}}mapY[h]=hh-1;
let cc=(yA,yB)=>{let out=[];yA=Math.max(0,yA);yB=Math.min(hh-1,yB);if(yB<yA)return out;let seen=new Uint8Array(w*(yB-yA+1));for(let y=yA;y<=yB;y++)for(let x=0;x<w;x++){let i0=y*w+x;if(seen[i0-yA*w]||gg[i0]>=215)continue;let px2=[i0],x0=x,x1=x,y0=y,y1=y;seen[i0-yA*w]=1;for(let k=0;k<px2.length;k++){let i=px2[k],cy2=(i/w)|0,cx2=i-cy2*w;if(cx2<x0)x0=cx2;if(cx2>x1)x1=cx2;if(cy2<y0)y0=cy2;if(cy2>y1)y1=cy2;for(let dy=-1;dy<=1;dy++){let yy=cy2+dy;if(yy<yA||yy>yB)continue;for(let dx=-1;dx<=1;dx++){let xx=cx2+dx;if(xx<0||xx>=w)continue;let q=yy*w+xx;if(!seen[q-yA*w]&&gg[q]<215){seen[q-yA*w]=1;px2.push(q);}}}}out.push({x0,x1,y0,y1,w:x1-x0+1,h:y1-y0+1});}return out;};
let attached=(y0,lim,up)=>{let seen=new Uint8Array(w*hh),st=[],far=y0;for(let x=0;x<w;x++)for(let dy=-1;dy<=1;dy++){let yy=y0+dy;if(yy<0||yy>=hh)continue;let q=yy*w+x;if(gg[q]<215&&!seen[q]){seen[q]=1;st.push(q);}}
while(st.length){let i=st.pop(),y=(i/w)|0,x=i-y*w;if(up?y<far:y>far)far=y;for(let dy=-1;dy<=1;dy++){let yy=y+dy;if(yy<0||yy>=hh||(up?(yy<lim||yy>y0+1):(yy>lim||yy<y0-1)))continue;for(let dx=-1;dx<=1;dx++){let xx=x+dx;if(xx<0||xx>=w)continue;let q=yy*w+xx;if(!seen[q]&&gg[q]<215){seen[q]=1;st.push(q);}}}}return far;};
let ink2=y=>{let n=0,o=y*w;for(let x=0;x<w;x++)if(gg[o+x]<215&&++n>=2)return true;return false;},cutTop=0,cutBot=hh-1,wipeFrom=-1;
if(!opt.keepTop){let [s5,t]=pairs[0],G=s5.gap,tt=mapY[Math.round(t.top)],y=attached(tt,Math.max(0,tt-Math.round(t.gap*6)),true),yA=Math.max(0,y-Math.round(t.gap*7));
// 글자 모양 덩어리(키가 큰 것)만 모아 아래부터 줄로 묶음
let tall=cc(yA,y-1).filter(c=>c.h>=G*.95&&c.w<c.h*3&&c.y1<y-0).sort((a,b)=>b.y1-a.y1),bands=[];for(let c of tall){let cy0=(c.y0+c.y1)/2,b=bands.find(q=>Math.abs(q.cy-cy0)<G*1.0);if(b){b.cs.push(c);b.top=Math.min(b.top,c.y0);b.bot=Math.max(b.bot,c.y1);}else bands.push({cy:cy0,cs:[c],top:c.y0,bot:c.y1});}
bands.sort((a,b)=>b.cy-a.cy);let top=y;if(bands.length){top=bands[0].top;if(bands.length>1){let b1=bands[0],b2=bands[1],hit=b2.cs.filter(u=>b1.cs.some(c=>Math.abs((c.x0+c.x1)/2-(u.x0+u.x1)/2)<G*1.5)).length;if(hit<Math.max(1,Math.ceil(b2.cs.length*.6)))top=b2.top;}}
cutTop=Math.max(0,top-Math.max(3,Math.round(G*.9)));}
{let [s5,t]=pairs[pairs.length-1],tb=mapY[Math.round(t.bot)],y=attached(tb,Math.min(hh-1,tb+Math.round(t.gap*6)),false),blank=0,last=y,lim=Math.min(hh-1,tb+Math.round(t.gap*4.5));
for(let yy=y+1;yy<=lim;yy++){if(ink2(yy)){last=yy;blank=0;}else if(++blank>t.gap*1.0)break;}
wipeFrom=last+2;cutBot=Math.min(hh-1,last+Math.round(t.gap*2.8));}
for(let k=0;k<hh;k++){let y=rowsK[k];if(k<cutTop||k>cutBot)keep[y]=0;else if(wipeFrom>=0&&k>=wipeFrom)for(let x=0;x<w;x++)if(g[y*w+x]<250)wipe(y*w+x);}}
let nh=0;for(let y=0;y<h;y++)if(keep[y])nh++;let od=new ImageData(w,Math.max(1,nh)),r=0;for(let y=0;y<h;y++)if(keep[y]){od.data.set(px.subarray(y*w*4,(y+1)*w*4),r*w*4);r++;}
let out=document.createElement('canvas');out.width=w;out.height=Math.max(1,nh);out.getContext('2d').putImageData(od,0,0);out.tabOnlyCuts=pairs.length;return out;}
/* 붙임줄 뒤 숫자 표시(V4.4.20, 사용자 요구: 「이음표가 있는 뒤의 숫자는 지워 버려, 헷갈려서 못 치겠다」): 붙임줄(같은 줄에서 같은 숫자끼리 이은 곡선)의 오른쪽 끝 숫자는 다시 치지 않는 음이므로 d.tied 로 표시한다.
   숫자가 다르면 붙임줄이 아니라 해머링·풀링(슬러)이므로 그대로 둔다. 두 자리 숫자(10‿10)는 묶어서 비교. 그릴 때와 기타프로로 바꿀 때 이 표시를 쓴다. */
function markTied(m){if(!m||!m.ties||!m.digits)return 0;for(const d of m.digits){if(d.tied)delete d.tied;if(d.hopo)delete d.hopo;}let n=0,E3=E();const ok=d=>!d.reject&&!d.ignored&&d.box&&(!E3||!E3.eligible||E3.eligible(d));
for(const t of m.ties){/* 해머온 호는 찾을 때 이은 두 숫자를 알고 있다(자습 2026-12-06): 뒤 숫자가 「확신 낮음」이어도 지우지 않는 표시이므로 그대로 hopo */if(t.hopoArc&&t.pair){const [A,B]=t.pair;if(!A.reject&&!B.reject&&!A.ignored&&!B.ignored&&/^\d+$/.test(String(A.label))&&/^\d+$/.test(String(B.label))&&String(A.label)!==String(B.label)){B.hopo=true;continue;}}const ty=t.ly!=null?t.ly:cy(t.box),s=m.staves.find(q=>ty>q.top-q.gap&&ty<q.bot+q.gap);if(!s)continue;const G=s.gap,near0=m.digits.filter(d=>ok(d)&&Math.abs(d.y-(t.ly!=null?t.ly:cy(t.box)))<G*1.0),sub=subDigits(near0,G),near=near0.filter(d=>!sub.includes(d));
const B=near.filter(d=>d.box[0]>=t.box[2]-G*.25&&d.box[0]<=t.box[2]+G*.55).sort((a,b)=>Math.abs(a.box[0]-t.box[2])-Math.abs(b.box[0]-t.box[2]))[0];if(!B)continue;
const A=near.filter(d=>Math.abs(d.y-B.y)<G*.12&&d.box[2]<=t.box[0]+G*.25&&d.box[2]>=t.box[0]-G*.55).sort((a,b)=>Math.abs(a.box[2]-t.box[0])-Math.abs(b.box[2]-t.box[0]))[0];if(!A)continue;
const group=d=>{let g=[d],row=near.filter(q=>Math.abs(q.y-d.y)<G*.12).sort((a,b)=>a.x-b.x),i=row.indexOf(d);for(let k=i-1;k>=0&&g[0].x-row[k].x<G*.72;k--)g.unshift(row[k]);for(let k=i+1;k<row.length&&row[k].x-g[g.length-1].x<G*.72;k++)g.push(row[k]);return g;},ga=group(A),gb=group(B);
if(ga.some(d=>gb.includes(d)))continue;/* 해머온·풀오프(자습 2026-12-03): 같은 줄의 다른 숫자를 잇는 호는 붙임줄이 아니라 레가토 — 뒤 숫자는 지우지 않고 hopo 로 표시(tabscan 이 앞 음과 이음) */if(ga.map(d=>d.label).join('')!==gb.map(d=>d.label).join('')){if(ga.length===1&&gb.length===1&&gb.every(d=>/^\d+$/.test(String(d.label)))&&/^\d+$/.test(String(A.label)))B.hopo=true;continue;}for(const d of gb){d.tied=true;n++;}}return n;}
/* 반복 마디끼리 맞춰 보기(V4.4.24): 노래는 같은 마디가 여러 번 나온다. 숫자 자리(마디 안 가로 위치·몇째 줄)가 똑같은 마디들을 한 묶음으로 보고,
   자리마다 다수결(3마디 이상·70% 이상 같은 숫자)을 낸다. 다수와 다른 숫자 중 「엔진이 확신하지 못한 것」(eligible 아님 또는 여유 0.07 미만)만 다수 쪽으로 고친다.
   확신하고 읽은 다른 숫자는 진짜 변주일 수 있으므로 그대로 둔다. 사람이나 Claude 가 확인한 숫자(verified·ai)도 그대로. models: analyze 결과 목록. 고친 개수를 돌려준다. */
function repeatFix(models){let E3=E(),meas=[];for(const m of (models||[])){if(!m||!m.staves)continue;for(const s of m.staves){const edges=[s.x0,...(s.bars||[]).filter(x=>x>s.x0+s.gap*.3&&x<s.x1-s.gap*.3).sort((a,b)=>a-b),s.x1],ds=m.digits.filter(d=>!d.reject&&!d.ignored&&d.box&&d.y>=s.top-.1&&d.y<=s.bot+.1);
for(let i=1;i<edges.length;i++){const a=edges[i-1],b=edges[i],w=b-a;if(w<s.gap*3)continue;const slots=ds.filter(d=>d.x>a&&d.x<=b).map(d=>{let li=0;s.lines.forEach((l,k)=>{if(Math.abs(l.y-d.y)<Math.abs(s.lines[li].y-d.y))li=k;});return {d,rx:(d.x-a)/w,li};}).sort((p,q)=>p.rx-q.rx||p.li-q.li);if(slots.length>=3)meas.push({slots,lines:s.lines.length});}}}
const match=(A,B)=>{if(A.lines!==B.lines||A.slots.length!==B.slots.length)return null;const used=new Set(),map=[];for(const p of A.slots){let best=-1,bd=.035;B.slots.forEach((q,k)=>{if(used.has(k)||q.li!==p.li)return;const dd=Math.abs(q.rx-p.rx);if(dd<bd){bd=dd;best=k;}});if(best<0)return null;used.add(best);map.push(best);}return map;};
const clusters=[];for(const M of meas){let put=false;for(const c of clusters){const mp=match(c.rep,M);if(mp){c.items.push({M,mp});put=true;break;}}if(!put)clusters.push({rep:M,items:[{M,mp:M.slots.map((_,k)=>k)}]});}
let fixed=0;for(const c of clusters){const n=c.items.length;if(n<3)continue;for(let k=0;k<c.rep.slots.length;k++){const ds=c.items.map(it=>it.M.slots[it.mp[k]].d),cnt={};for(const d of ds)if(!d.gptAccepted&&!d.ownerConfirmed&&!d.smallPair)cnt[d.label]=(cnt[d.label]||0)+1;let L=null,top=0;for(const v in cnt)if(cnt[v]>top){top=cnt[v];L=v;}if(top<Math.max(3,Math.ceil(n*.7)))continue;
for(const d of ds){if(String(d.label)===String(L)||d.verified||d.ai||d.voted||d.smallPair)continue;const sure=E3&&E3.eligible?E3.eligible(d):true;if(sure&&(d.margin==null||d.margin>=.07))continue;d.was=d.label;d.label=L;d.voted=true;d.reject=false;fixed++;}}}
return fixed;}
const isWeb=v=>typeof v==='string'&&/w{2,3}\s*[.,]\s*[a-z0-9]|https?\s*:|[a-z0-9]\s*[.,]\s*(com|net|org|kr|io)\b|mymusicsheet/i.test(v);
function render(m,opt={}){let k=Math.max(1,Math.min(opt.k||3,Math.sqrt(8000000/(m.w*m.h)))),out=document.createElement('canvas');out.width=Math.round(m.w*k);out.height=Math.round(m.h*k);let ctx=out.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,out.width,out.height);ctx.setTransform(k,0,0,k,0,0);
/* 원본 캡처 쓰기(2026-11-29 수호 요청: 「항목이 적용 안 됐을 때는 원본 캡처를 사용」): opt.src(원본 그림)와 opt.keep({tab,chord,lyric,sym,rhythm,time} 중 true = 스타일 적용 안 함)이 오면
   원본 그림을 바탕에 깔고, 스타일을 적용한 항목만 그 자리를 지우고 새로 그린다. 적용 안 한 항목은 원본 그대로 남는다. */
let KP=opt.src?(opt.keep||{}):{},base=!!opt.src&&Object.keys(KP).some(q=>KP[q]);let SRC=opt.src;
/* 진하기 고르게(V4.4.9, 사용자 요구: 「연한 부분만 진하게, 전체 진하기를 일정하게」): opt.even 이면 원본 캡처를 칸으로 나눠 칸마다 가장 진한 잉크 밝기를 재고,
   보통 칸보다 연한 칸만 그만큼 진하게 당긴다(흰 바탕은 그대로, 이미 진한 곳은 그대로). */
if(base&&opt.even){try{SRC=evenInk(opt.src,m.w,m.h,(m.staves[0]&&m.staves[0].gap)||Math.max(8,m.h/14),opt.evenAmt);evenLines(SRC,m,opt.evenAmt);}catch(e){SRC=opt.src;}}
/* 선명하게·업스케일(V4.4.10, 사용자 요구: 「업스케일링만, 해상도 좋게 선명하게」): opt.sharp 이면 원본 캡처를 결과 크기로 키운 뒤 흐린 가장자리를 또렷하게 한다(새로 그리지 않음). */
if(base){try{ctx.imageSmoothingQuality='high';if(opt.sharp){let U=sharpUp(SRC,out.width,out.height,k);ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(U,0,0);ctx.restore();}else ctx.drawImage(SRC,0,0,m.w,m.h);}catch(e){base=false;KP={};}}
/* 오선지 새로 그리기(V4.4.8, 사용자 요구: 「항목에 오선지 — 오선지 부분을 깔끔하게 새로 그리기」): 원본 캡처를 바탕에 쓸 때 keep.staff 가 꺼져 있으면
   줄(타브 줄)과 마디선만 지우고 또렷하게 다시 긋는다. 줄 위아래에 다른 잉크(숫자·기둥·쉼표·붙임줄)가 있는 칸과 숫자 상자 안은 건드리지 않는다. */
if(base&&!KP.staff){try{let tc=document.createElement('canvas');tc.width=m.w;tc.height=m.h;let tx=tc.getContext('2d',{willReadFrequently:true});tx.fillStyle='#fff';tx.fillRect(0,0,m.w,m.h);tx.drawImage(SRC,0,0,m.w,m.h);let px=tx.getImageData(0,0,m.w,m.h).data,dark=(x,y)=>x>=0&&y>=0&&x<m.w&&y<m.h&&(px[(y*m.w+x)*4]*.299+px[(y*m.w+x)*4+1]*.587+px[(y*m.w+x)*4+2]*.114)<185,n=0;
for(let s of m.staves){let G=s.gap,th=Math.max(.65,G*.065),pad=Math.max(2,Math.round(G*.2)),X0=Math.ceil(s.x0),X1=Math.floor(s.x1),bars=[],hb=s.header&&s.header.tab&&s.header.tab.box,
// 마디선 조각을 숫자 1로 잘못 읽은 것(아주 좁고 마디선 위)은 숫자로 치지 않음
dig=m.digits.filter(d=>!d.reject&&d.box&&!(d.box[2]-d.box[0]<=Math.max(2,G*.2)&&s.bars.some(x=>Math.abs(x-(d.box[0]+d.box[2])/2)<=Math.max(2,G*.2))));
// 마디선: 원본에서 보통 굵기인 것만(겹세로줄·끝줄은 그대로 둠), 숫자와 겹치지 않을 때
for(let x of s.bars){let xr=Math.round(x),ys=[];for(let i=0;i+1<s.lines.length;i++)ys.push(Math.round((s.lines[i].y+s.lines[i+1].y)/2));let wide=0;for(let y of ys){let a=xr,b=xr;while(a>xr-G&&dark(a-1,y))a--;while(b<xr+G&&dark(b+1,y))b++;wide=Math.max(wide,b-a+1);}let w=Math.max(2,G*.16);if(wide>Math.max(3,G*.3))continue;if(dig.some(d=>d.box[2]>=x-w-1&&d.box[0]<=x+w+1&&d.box[3]>=s.top&&d.box[1]<=s.bot))continue;bars.push([x,w]);}
for(let l of s.lines){let a=Math.round(l.a??l.y-1),b=Math.round(l.b??l.y+1),ds=dig.filter(d=>d.box[3]>=a-1&&d.box[1]<=b+1),run=-1;
let ok=x=>{if(hb&&x>=hb[0]-G*.45&&x<=hb[2]+G*.45)return false;if(bars.some(q=>Math.abs(q[0]-x)<=q[1]+1))return true;for(let d of ds)if(x>=d.box[0]-G*.12&&x<=d.box[2]+G*.12)return false;for(let y=a-pad;y<=a-2;y++)if(dark(x,y))return false;for(let y=b+2;y<=b+pad;y++)if(dark(x,y))return false;return true;};
for(let x=X0;x<=X1+1;x++){let c=x<=X1&&ok(x);if(c&&run<0)run=x;if(!c&&run>=0){if(x-run>=2){ctx.fillStyle='#fff';ctx.fillRect(run,a-1.5,x-run,b-a+3);ctx.fillStyle='#151515';ctx.fillRect(run,l.y-th/2,x-run,th);n++;}run=-1;}}}
for(let q of bars){let x=q[0],w=q[1];ctx.fillStyle='#fff';ctx.fillRect(x-w,s.top-th,w*2,s.bot-s.top+th*2);ctx.fillStyle='#151515';for(let l of s.lines)ctx.fillRect(Math.max(s.x0,x-w),l.y-th/2,Math.min(s.x1,x+w)-Math.max(s.x0,x-w),th);ctx.fillRect(x-th*.65,s.top,th*1.3,s.bot-s.top);}}
opt._staffRuns=n;}catch(e){}}
let wipe=b=>{if(!base)return;ctx.fillStyle='#fff';ctx.fillRect(b[0],b[1],b[2]-b[0],b[3]-b[1]);for(let s of m.staves){if(b[3]<s.top-1||b[1]>s.bot+1)continue;let th=Math.max(.65,s.gap*.065),xa=Math.max(b[0],s.x0),xb=Math.min(b[2],s.x1);ctx.fillStyle='#151515';if(xb>xa)for(let l of s.lines)if(l.y>=b[1]&&l.y<=b[3])ctx.fillRect(xa,l.y-th/2,xb-xa,th);for(let x of s.bars)if(x>=b[0]&&x<=b[2])ctx.fillRect(x-th*.65,Math.max(s.top,b[1]),th*1.3,Math.min(s.bot,b[3])-Math.max(s.top,b[1]));}};
let S=opt.styles||{},tab=sty(S.tab,{weight:700,font:'Times New Roman,serif'}),sym=sty(S.sym),rh=sty(S.rhythm),ts=sty(S.time,{weight:700,font:'Times New Roman,serif'}),ch=sty(S.chord,{font:'Times New Roman,serif'}),ly=sty(S.lyric),stats={digits:0,rests:0,ties:0,stems:0,beams:0,flags:0,uncertain:0,tempo:0,texts:0,unknownText:0,bars:0,ornaments:0};let edits=(opt.edits||[]).map(p=>({...p,box:p.box.map((v,i)=>clamp(v*(i%2?m.h:m.w),0,(i%2?m.h:m.w)-1))})),RESTT={wrest:1,hrest:1,qrest:1,erest:1,srest:1,trest:1};
// 숫자·쉼표 교정은 고른 네모 전체가 아니라 그 기호 크기만큼만 덮고 그 자리 줄(현)에 맞춤 (주변 오선·숫자는 그대로)
edits=edits.map(p=>{if(p.type!=='digit'&&!RESTT[p.type])return p;let b=p.box,X=cx(b),Y=cy(b),s=m.staves.find(s=>Y>=s.top-s.gap*1.5&&Y<=s.bot+s.gap*1.5)||m.staves.reduce((a,t)=>Math.abs((t.top+t.bot)/2-Y)<Math.abs((a.top+a.bot)/2-Y)?t:a,m.staves[0]);if(!s)return p;let G=s.gap;if(p.type==='digit'){let l=s.lines.reduce((a,t)=>Math.abs(t.y-Y)<Math.abs(a.y-Y)?t:a,s.lines[0]);if(l&&Math.abs(l.y-Y)<G*.9)Y=l.y;let w=G*(String(p.value||'').length>1?.75:.42);return {...p,box:[X-w,Y-G*.48,X+w,Y+G*.48]};}let my=(s.top+s.bot)/2;return {...p,box:[X-G*.35,my-G*.65,X+G*.35,my+G*.65]};});let inks=edits.map(p=>{if(p.type!=='draw')return null;let o=[];for(let st of p.strokes||[]){let r=Math.max(1,(st.w||.12)*(p.g||.01)*m.w*.6);for(let i=0;i<st.p.length;i++){let a=st.p[i],b=st.p[Math.max(0,i-1)],ax=a[0]*m.w,ay=a[1]*m.h,bx=b[0]*m.w,by=b[1]*m.h;o.push([Math.min(ax,bx)-r,Math.min(ay,by)-r,Math.max(ax,bx)+r,Math.max(ay,by)+r]);}}return o;}),covered=b=>edits.some((p,k)=>p.type==='tie'?false:p.type==='draw'?inks[k].some(ib=>overlap(ib,b,0)):overlap(p.box,b,0));for(let s of m.staves){let G=s.gap;ctx.fillStyle='#151515';let thick=Math.max(.65,G*.065);if(!base){for(let l of s.lines)ctx.fillRect(s.x0,l.y-thick/2,s.x1-s.x0,thick);}for(let x of s.bars){if(!base)ctx.fillRect(x-thick*.65,s.top,thick*1.3,s.bot-s.top);stats.bars++;}if(base&&!KP.rhythm){for(let t of s.rhythm.stems)wipe([t.x-G*.16,Math.min(t.far,t.near)-1,t.x+G*.16,Math.max(t.far,t.near)+1]);for(let t of s.rhythm.beams)wipe([t.l-1,t.y-G*.32,t.r+1,t.y+G*.32]);for(let t of s.rhythm.flags)wipe([t.x-1,Math.min(t.y,t.y-t.dir*G*1.4)-1,t.x+G*.85,Math.max(t.y,t.y-t.dir*G*1.4)+1]);}/* 박자 표시 위로 통일(V4.4.13, 사용자 요구): 한 줄에 줄 위 기둥과 줄 아래 기둥이 섞여 있으면 아래 것을 줄 위로 뒤집어 그린다(같은 자리에 위 기둥이 이미 있으면 생략). 전부 아래에만 있는 보통 타브는 그대로. */
let RH=s.rhythm;if(!KP.rhythm&&RH.stems.some(t=>t.dir<0)&&(RH.stems.some(t=>t.dir>0)||RH.flags.some(t=>t.dir>0)||RH.beams.some(t=>t.dir>0))){let mir=y=>s.top-(y-s.bot),up=RH.stems.filter(t=>t.dir<0),st2=up.slice(),moved=new Set();
for(let t of RH.stems){if(t.dir<0)continue;if(up.some(u=>Math.abs(u.x-t.x)<G*.42))continue;let far=mir(t.far),near=mir(t.near);st2.push({...t,dir:-1,far,near,a:Math.min(far,near),b:Math.max(far,near),edge:s.top});moved.add(t.x);}
RH={stems:st2.sort((a,b)=>a.x-b.x),beams:RH.beams.map(b=>b.dir>0?{...b,dir:-1,y:mir(b.y)}:b),flags:RH.flags.filter(f=>f.dir<0||moved.has(f.x)).map(f=>f.dir>0?{...f,dir:-1,y:mir(f.y)}:f),missing:RH.missing};}
/* 기둥 길이(V4.4.19, 사용자 보고: 「음표 길이가 짧다」): 빔에 묶이지 않은 기둥(4분·꼬리 달린 음표)은 원본에서 숫자까지 이어져 있는데 줄 바깥 부분만 재서 짧게 그려졌음
   → 새로 그릴 때 줄 간격의 1.5배보다 짧으면 그만큼 늘이고, 그 기둥 끝에 붙은 꼬리도 함께 옮김. 빔에 묶인 기둥은 빔 높이에 맞춰져 있어 그대로. */
if(!KP.rhythm){let minL=G*1.5,st3=RH.stems.map(t=>({...t})),fl3=RH.flags.map(f=>({...f}));for(let t of st3){if(t.beam)continue;let len=Math.abs(t.far-t.near);if(len>=minL)continue;let sg=t.far<t.near?-1:1,nf=t.near+sg*minL;for(let f of fl3)if(Math.abs(f.x-t.x)<G*.3&&Math.abs(f.y-t.far)<G*.6)f.y=nf;t.far=nf;t.a=Math.min(t.far,t.near);t.b=Math.max(t.far,t.near);}RH={stems:st3,beams:RH.beams,flags:fl3,missing:RH.missing};}
for(let t of RH.stems){if(KP.rhythm)break;if(covered([t.x-.5,t.a,t.x+.5,t.b]))continue;let w=Math.max(.7,G*.068)*(rh.weight>=900?1.75:rh.weight>=700?1.35:1)*rh.scale;ctx.fillStyle=rh.color;ctx.fillRect(t.x-w/2,Math.min(t.far,t.near),w,Math.abs(t.far-t.near)+w);stats.stems++;}for(let t of RH.beams){if(KP.rhythm)break;if(covered([t.l,t.y-1,t.r,t.y+1]))continue;let h=Math.max(G*.17,t.n*.85)*rh.scale*(rh.weight>=700?1.25:1);ctx.fillStyle=rh.color;ctx.fillRect(t.l,t.y-h/2,t.r-t.l,h);stats.beams++;}for(let t of RH.flags){if(KP.rhythm)break;if(covered([t.x,Math.min(t.y,t.y-t.dir*G*1.4),t.x+G*.8,Math.max(t.y,t.y-t.dir*G*1.4)]))continue;flag(ctx,t,G,rh);stats.flags++;}/* 점 다시 그리기(V4.4.57, 2026-12-03 자습 — 저장된 원본 cblm1u5): 「전부 새로 그림」이면 엔진이 찾은 스타카토 점(기둥 끝 너머)·점음표 점(기둥 오른쪽)이 그림에서 사라졌다(GP 파일에는 들어감).
   찾은 점의 자리를 원래 기둥 끝(스타카토)·숫자 쪽 끝(점음표)에서 잰 거리로 기억해 두고, 새로 그린 기둥(뒤집기·늘이기 뒤)에서 같은 거리에 그린다. 원본 그림을 깔고 그릴 때(base)는 원본 점이 남아 있어 그리지 않는다 */
if(!KP.rhythm&&!base){for(const [arr,ref] of [[s.rhythm.staccato,'far'],[s.rhythm.dotted,'near']])for(const d of ((arr&&arr.pos)||[])){const t0=s.rhythm.stems.find(q=>q.x===d.sx),t1=RH.stems.find(q=>Math.abs(q.x-d.sx)<G*.2);if(!t0||!t1||t0[ref]==null||t1[ref]==null)continue;const sg0=Math.sign(t0.far-t0.near)||-1,sg1=Math.sign(t1.far-t1.near)||-1,y=t1[ref]+(d.y-t0[ref])*sg0*sg1,x=t1.x+(d.x-t0.x),r=Math.max(.9,Math.min(G*.16,d.r||G*.1))*rh.scale;if(covered([x-r,y-r,x+r,y+r]))continue;ctx.fillStyle=rh.color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();}}if(!base&&s.header.tab&&!covered(s.header.tab.box)){let x=cx(s.header.tab.box);for(let [i,c] of [...'TAB'].entries()){let y=s.top+(s.bot-s.top)*i/2;ctx.fillStyle='#fff';ctx.fillRect(x-G*.30,y-G*.36,G*.60,G*.72);text(ctx,c,x,y,G*.70,700,'Arial,sans-serif','#111');}}if(!KP.time&&s.header.time&&!covered(s.header.time.box)){let t=s.header.time,x=cx(t.box),h=G*1.25*ts.scale;ctx.fillStyle='#fff';ctx.fillRect(x-G*.5*ts.scale,s.top-G*.1,G*ts.scale,s.bot-s.top+G*.2);text(ctx,t.n||'?',x,cy(t.top),h,ts.weight,ts.font,ts.color);text(ctx,t.d||'?',x,cy(t.bot),h,ts.weight,ts.font,ts.color);if(!t.n||!t.d)stats.uncertain++;}for(let q of s.rhythm.missing){if(KP.rhythm)break;if(q.resolved||covered(q.box))continue;text(ctx,'?',q.x,q.y??(s.top+s.bot)/2,G*.85,700,'Arial','#555');stats.uncertain++;}}
/* 새로 쓰는 숫자 크기(V4.4.13, 사용자 요구: 「기본 탭숫자가 너무 작다」): 줄 간격의 0.94배로만 쓰면 줄 간격이 넓은 악보(베이스 4줄 등)나 원본 숫자가 큰 악보에서 원본보다 작아짐
   → 그 줄에서 인식한 숫자 상자 키의 가운데값에 맞춤(글자 키 ≈ 글자 크기의 0.66배). 줄 간격의 0.94~1.3배 사이. */
let dsz=new Map(),digitSize=s=>{if(dsz.has(s))return dsz.get(s);let hs=m.digits.filter(d=>!d.reject&&d.box&&d.y>=s.top-.1&&d.y<=s.bot+.1).map(d=>bh(d.box)).sort((a,b)=>a-b),v=s.gap*.94;if(hs.length>=3)v=Math.max(s.gap*.7,Math.min(s.gap*1.3,hs[hs.length>>1]/.66));
// 가까이 붙은 숫자(16분음표 등)끼리 겹치지 않게(V4.4.17, 사용자 보고: 「3 숫자가 겹쳐 있다」): 같은 줄이나 이웃 줄에서 가장 가까운 이웃과의 가로 간격 안에 글자 폭이 들어가도록 줄임.
// 같은 세로줄에 쌓인 숫자(화음)와 두 자리로 합쳐지는 숫자는 뺌. 줄 간격의 0.8배 밑으로는 줄이지 않음.
{let G=s.gap,ds=m.digits.filter(d=>!d.reject&&d.box&&d.y>=s.top-.1&&d.y<=s.bot+.1).sort((a,b)=>a.x-b.x),mn=Infinity;for(let i=0;i<ds.length;i++)for(let j=i+1;j<ds.length&&ds[j].x-ds[i].x<G*2;j++){let dx=ds[j].x-ds[i].x,dy=Math.abs(ds[j].y-ds[i].y);if(dx<G*.35||dy>G*1.25)continue;if(dy<G*.12&&dx<G*.72)continue;if(dx<mn)mn=dx;}
if(mn<Infinity)v=Math.min(v,Math.max(G*.7,(mn-G*.04)/.56));}
dsz.set(s,v);return v;};
// 붙임줄 뒤 숫자는 어느 경우에도 지움: 원본 캡처를 쓰는 중이면 그 자리를 지우고 줄을 이어 그림, 새로 쓰는 중이면 쓰지 않음 (opt.keepTied 로 끌 수 있음)
if(!opt.keepTied){stats.tied=markTied(m);ctx.fillStyle='#fff';for(let d of m.digits)if(d.tied&&!d.reject&&!covered(d.box)){let ex=Math.max(2.5,bw(d.box)*.3),ey=Math.max(2.5,bh(d.box)*.22);/* 숫자 크기에 맞춰 넉넉히: 흐린 테두리·티끌까지 */ctx.fillRect(d.box[0]-ex,d.box[1]-ey,d.box[2]-d.box[0]+ex*2,d.box[3]-d.box[1]+ey*2);}}
let all=(KP.tab?[]:m.digits.filter(d=>!d.reject&&!(d.tied&&!opt.keepTied)&&!covered(d.box))).sort((a,b)=>a.y-b.y||a.x-b.x),done=new Set();if(base)for(let d of all)wipe([d.box[0]-1,d.box[1]-1,d.box[2]+1,d.box[3]+1]);for(let d of all){if(done.has(d))continue;let s=m.staves.find(s=>d.y>=s.top-.1&&d.y<=s.bot+.1);if(!s)continue;let G=s.gap,v=E().eligible(d)?d.label:'?',x=d.x,y=d.y;let next=all.filter(e=>e!==d&&!done.has(e)&&Math.abs(e.y-y)<G*.12&&e.x>x&&E().eligible(e)).sort((a,b)=>a.x-b.x)[0];if(next&&/^[12]$/.test(v)&&/^\d$/.test(next.label)&&Number(v+next.label)<=24){let gap=next.box[0]-d.box[2]-1,dx=next.x-x;let between=s.bars.some(b=>b>x&&b<next.x);let separate=s.rhythm.stems.some(t=>Math.abs(t.x-x)<G*.20)&&s.rhythm.stems.some(t=>Math.abs(t.x-next.x)<G*.20);if(dx<G*.72&&gap>=-G*.12&&gap<=Math.min(G*.12,Math.max(1.5,bw(d.box)*.28))&&!between&&!separate){v+=next.label;x=(x+next.x)/2;done.add(next);}}let size=digitSize(s)*tab.scale;ctx.font=tab.weight+' '+size+'px '+tab.font;let ww=ctx.measureText(v).width+G*.23;ctx.fillStyle='#fff';ctx.fillRect(x-ww/2,y-size*.50,ww,size);text(ctx,v,x,y+G*.015,size,tab.weight,tab.font,v==='?'?'#555':tab.color);if(v==='?')stats.uncertain++;else stats.digits++;done.add(d);}
for(let r of m.rests){if(KP.sym)break;if(covered(r.box))continue;wipe([r.box[0]-1,r.box[1]-1,r.box[2]+1,r.box[3]+1]);let s=m.staves.find(t=>cy(r.box)>=t.top-t.gap*.4&&cy(r.box)<=t.bot+t.gap*.4);if(!s)continue;let G=s.gap,hh=G*(r.label==='qrest'?1.48:r.label==='srest'?1.60:1.12)*sym.scale;ctx.fillStyle='#fff';ctx.fillRect(cx(r.box)-G*.29*sym.scale,cy(r.box)-hh*.5,G*.58*sym.scale,hh);rest(ctx,r.label,cx(r.box),cy(r.box),G,sym);stats.rests++;}for(let t of m.ties){if(KP.sym)break;if(covered(t.box))continue;wipe([t.box[0]-1,t.box[1]-1,t.box[2]+1,t.box[3]+1]);let s=m.staves.find(s=>cy(t.box)>s.top-s.gap&&cy(t.box)<s.bot+s.gap);if(s){tie(ctx,t.box,t.dir,s.gap,sym);stats.ties++;}}
for(let p of m.ornaments||[]){if(KP.sym)break;if(covered(p.box))continue;let b=p.box,G=p.g;wipe([b[0]-1,b[1]-1,b[2]+1,b[3]+1]);ctx.save();ctx.fillStyle=ctx.strokeStyle=sym.color;if(p.kind==='dot'){ctx.beginPath();ctx.arc(cx(b),cy(b),Math.max(.65,G*.105)*sym.scale,0,2*Math.PI);ctx.fill();}else if(p.kind==='slide'){ctx.lineWidth=Math.max(.8,G*.08)*sym.scale;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(...p.from);ctx.lineTo(...p.to);ctx.stroke();}else if(p.kind==='block'){ctx.fillRect(cx(b)-G*.40*sym.scale,cy(b)-G*.13*sym.scale,G*.8*sym.scale,G*.26*sym.scale);}ctx.restore();stats.ornaments++;}
for(let dr of m.drawings||[]){ctx.save();ctx.strokeStyle=rh.color;ctx.lineCap='round';ctx.lineJoin='round';for(let st of dr.strokes){ctx.lineWidth=Math.max(.6,st.w*dr.g);ctx.beginPath();st.p.forEach((q,i)=>i?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]));if(st.p.length===1)ctx.lineTo(st.p[0][0]+.1,st.p[0][1]);ctx.stroke();}ctx.restore();stats.drawings=(stats.drawings||0)+1;}
if(KP.time&&m.tempo){}else if(m.tempo&&!covered(m.tempo.box)){wipe(m.tempo.box);tempoDraw(ctx,m.tempo.box,m.tempo.value,m.staves[0]?.gap||12,ts);stats.tempo++;if(!m.tempo.value)stats.uncertain++;}else if(opt.tempo&&m.staves.length&&!m.tempo&&opt.first){let s=m.staves[0];if(s.top>s.gap*4){tempoDraw(ctx,[s.x0,s.top-4*s.gap,s.x0+s.gap*5,s.top-2.8*s.gap],opt.tempo,s.gap,ts);stats.tempo++;}}
// 주소 글자가 여러 조각으로 나뉘어 읽혔으면 같은 줄에 바로 이어진 조각도 함께 지움
{let ws=m.texts.filter(t=>t.web||isWeb(t.value)||isWeb(t.guess)),grew=true;while(grew){grew=false;for(let t of m.texts){if(t.web||ws.includes(t))continue;if(ws.some(q=>Math.abs(cy(q.box)-cy(t.box))<bh(q.box)*.5&&t.box[0]<=q.box[2]+bh(q.box)*2.5&&t.box[2]>=q.box[0]-bh(q.box)*2.5)){t.web=true;ws.push(t);grew=true;}}}}
for(let t of m.texts){if(t.web||isWeb(t.value)||isWeb(t.guess)){let b=t.box,pv=Math.max(3,bh(b)*.6),ph=Math.max(4,bh(b)*1.5);ctx.fillStyle='#fff';ctx.fillRect(b[0]-ph,b[1]-pv,b[2]-b[0]+ph*2,b[3]-b[1]+pv*2);continue;}if(covered(t.box))continue;if(t.kind==='chord'?KP.chord:KP.lyric)continue;let b=t.box,style=t.kind==='chord'?ch:ly,v=t.value;if(v||t.kind==='chord'||t.section)wipe([b[0]-2,b[1]-1,b[2]+2,b[3]+1]);if(!v){stats.unknownText++;if(t.kind==='chord'||t.section)text(ctx,'?',cx(b),cy(b),Math.max(5,bh(b)*.8),700,'Arial','#555');continue;}if(t.kind==='chord')v=v.replace(/^([A-G])b/,'$1♭').replace(/^([A-G])#/,'$1♯');let size=Math.max(3,bh(b)*(t.kind==='header'?.98:1.12))*style.scale;text(ctx,v,b[0]+(t.section?2:0),cy(b),size*(t.section?.70:1),style.weight,style.font,style.color,'left',(bw(b)-(t.section?4:0))*Math.max(1,style.scale));if(t.section){ctx.strokeStyle=style.color;ctx.lineWidth=.9;ctx.strokeRect(b[0]-2,b[1]-1,bw(b)+4,bh(b)+2);}stats.texts++;}
{let SS=opt.solfaStyle||{},sc=+SS.scale||1,wt=+SS.weight||700,colr=SS.color||'#d32f2f';try{solfaRoom(ctx,out,m,k,opt.solfa||[],sc);}catch(e){}for(let q of (opt.solfa||[])){let sz=Math.max(4,q.size)*sc,yy=Math.min(q.y,out.height/k-sz*.62);/* 그림 아래 끝에 걸려 잘리지 않게 */{let am=/^(.*?)(#|b)$/.exec(String(q.text)),fnt=ly.font||'Arial,"Malgun Gothic",sans-serif',cl=q.color||colr;/* 샵·플랫은 계이름 글자 위에 작게 (수호 요청) */text(ctx,am?am[1]:q.text,q.x,yy,sz,wt,fnt,cl);if(am)text(ctx,am[2]==='#'?'♯':'♭',q.x,yy-sz*.64,sz*.7,wt,fnt,cl);}stats.solfa=(stats.solfa||0)+1;}}
for(let p of edits){if(p.type==='draw'){ctx.save();ctx.strokeStyle=rh.color;ctx.lineCap='round';ctx.lineJoin='round';for(let st of p.strokes||[]){ctx.lineWidth=Math.max(.6,st.w*p.g*m.w);ctx.beginPath();st.p.forEach((q,i)=>i?ctx.lineTo(q[0]*m.w,q[1]*m.h):ctx.moveTo(q[0]*m.w,q[1]*m.h));if(st.p.length===1)ctx.lineTo(st.p[0][0]*m.w+.1,st.p[0][1]*m.h);ctx.stroke();}ctx.restore();continue;}if(p.type==='wrest'||p.type==='hrest'||p.type==='trest'){let b=p.box,s=m.staves.find(s=>cy(b)>=s.top-s.gap*3&&cy(b)<=s.bot+s.gap*2)||m.staves[0];ctx.fillStyle='#fff';ctx.fillRect(b[0],b[1],bw(b),bh(b));rest(ctx,p.type,cx(b),cy(b),s?.gap||12,sym);continue;}let b=p.box,s=m.staves.find(s=>cy(b)>=s.top-s.gap*3&&cy(b)<=s.bot+s.gap*2)||m.staves[0],G=s?.gap||12;if(p.type==='digit'){ctx.fillStyle='#fff';ctx.fillRect(b[0],b[1],bw(b),bh(b));text(ctx,p.value,cx(b),cy(b),G*.94*tab.scale,tab.weight,tab.font,tab.color);}else if(p.type==='tempo')tempoDraw(ctx,b,p.value,G,ts);else if(p.type==='tie')tie(ctx,b,p.dir||1,G,sym);else if(restPath[p.type])rest(ctx,p.type,cx(b),cy(b),G,sym);else if(p.type==='text')text(ctx,p.value,b[0],cy(b),bh(b)*1.18,ly.weight,ly.font,ly.color,'left');else if(p.type==='chord'){let v=String(p.value||'').replace(/^([A-G])b/,'$1♭').replace(/^([A-G])#/,'$1♯').replace(/\/([A-G])b/,'/$1♭').replace(/\/([A-G])#/,'/$1♯');text(ctx,v,b[0],cy(b),Math.max(3,bh(b)*1.12)*ch.scale,ch.weight,ch.font,ch.color,'left');stats.texts++;}else if(p.type==='flag')flag(ctx,{x:b[0],y:b[1],dir:-1,n:Math.max(1,Math.min(3,Number(p.value)||1))},G,rh);else if(p.type==='stem'||p.type==='beam'){ctx.fillStyle=rh.color;if(p.type==='stem')ctx.fillRect(cx(b)-G*.045,b[1],G*.09,bh(b));else ctx.fillRect(b[0],cy(b)-G*.10,bw(b),G*.20);}else if(p.type==='dot'){ctx.fillStyle=sym.color;ctx.beginPath();ctx.arc(cx(b),cy(b),G*.11*sym.scale,0,Math.PI*2);ctx.fill();}else if(p.type==='erase'){ctx.fillStyle='#fff';ctx.fillRect(b[0],b[1],bw(b),bh(b));if(s){ctx.fillStyle='#111';for(let l of s.lines)if(l.y>=b[1]&&l.y<=b[3])ctx.fillRect(b[0],l.y-.4,bw(b),.8);}}}
if(!m.staves.length){stats.uncertain++;stats.noStaff=1;}/* 타브 줄을 못 찾아도 악보에 빨간 안내 글자를 쓰지 않음(사용자 요구) */ctx.setTransform(1,0,0,1,0,0);out.k=k;out.clean=!base;stats.original=base?Object.keys(KP).filter(q=>KP[q]):[];return {canvas:out,model:m,stats};}
function validate(m){let out=[];for(let s of m.staves){let G=s.gap,edges=[s.x0,...s.bars.filter(x=>x>s.x0+G*.3&&x<s.x1-G*.3),s.x1],expected=s.header.time&&s.header.time.n&&s.header.time.d?4*Number(s.header.time.n)/Number(s.header.time.d):null;if(expected==null)expected=m.staves.find(t=>t.header.time?.n&&t.header.time?.d)?.header.time; if(expected&&typeof expected==='object')expected=4*Number(expected.n)/Number(expected.d); for(let i=1;i<edges.length;i++){let x0=edges[i-1],x1=edges[i],stems=s.rhythm.stems.filter(t=>t.x>x0&&t.x<x1),rs=m.rests.filter(r=>cy(r.box)>=s.top-G*.4&&cy(r.box)<=s.bot+G*.4&&cx(r.box)>x0&&cx(r.box)<x1),beats=0;for(let t of stems){let fs=s.rhythm.flags.find(f=>Math.abs(f.x-t.x)<G*.2&&f.dir===t.dir),bs=s.rhythm.beams.filter(b=>t.x>=b.l-G*.22&&t.x<=b.r+G*.22&&b.dir===t.dir&&Math.abs(b.y-t.far)<G*1.1).length;beats+=1/Math.pow(2,fs?fs.n:bs);}for(let r of rs)beats+=r.label==='wrest'?4:r.label==='hrest'?2:r.label==='qrest'?1:r.label==='erest'?.5:r.label==='trest'?.125:.25;let possible=m.digits.filter(d=>d.y>=s.top&&d.y<=s.bot&&d.x>x0&&d.x<x1);let unknown=possible.some(d=>!E().eligible(d))||s.rhythm.missing.some(d=>d.x>x0&&d.x<x1&&!d.resolved);out.push({x0,x1,beats,expected,unknown,partial: i===1&&!s.header.time&&s.x0>0,warning:expected!=null&&!unknown&&Math.abs(beats-expected)>.13});}}return out;}
root.ScoreV4={version:V,analyze,render,tabOnly,evenInk,evenLines,sharpUp,markTied,repeatFix,consensus,validate,drawRest:(ctx,type,x,y,G,color)=>rest(ctx,type,x,y,G,sty({color:color||'#111'}))};})(typeof window!=='undefined'?window:globalThis);

