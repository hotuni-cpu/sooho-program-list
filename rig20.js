// 20번 전용. 시각 배치는 신호 순서 및 음향 프리셋과 독립. 각 부품은 data-param/action으로 연결한다.
(()=>{
const $=s=>document.querySelector(s)
const openList=()=>window.rigEngine.open()
// 작은 화면에서도 저장한 보드를 먼저 표시하고 기존 목록은 목록 버튼으로 연다.
const catalog=[
['COMPRESSOR','DIGITAL • PEAK / RMS','ATOM',224,252,'36404b','111923','THRESH RATIO ATTACK RELEASE KNEE MAKEUP MIX'],
['OVERDRIVE','WARM SATURATION','AURELL',184,224,'edc789','572518','DRIVE TONE MIX'],
['DISTORTION','HIGH GAIN','SIX',182,246,'d81120','14171b','GAIN TONE LEVEL BASS MID TREBLE'],
['CHORUS','LUSH MODULATION','VYLMORA',190,236,'53188a','151243','DEPTH RATE DELAY MIX'],
['ENVELOPE FILTER','AUTO WAH','GROOVIK',192,216,'c1dc22','ff6900','SENS Q DECAY RATE MIX'],
['OCTAVE','PITCH SHIFT ±12','SELKOR',168,240,'102441','fff1bc','DRY SUB UP'],
['GRAPHIC EQ','10 BAND ±24 dB','ORVEN',310,208,'c5c6c4','111111','31.25 62.5 125 250 500 1k 2k 4k 8k 16k'],
['NOISE GATE','NOISE SUPPRESSION','NYCTRA',206,200,'22232a','9525cf','THRESH RELEASE'],
['LIMITER','PEAK CEILING','KELVIX',127,228,'ff7313','c6c5bc','INPUT LIMIT CEILING RECOVERY'],
['BOOST','CLEAN LEVEL','OREVIN',133,172,'006343','e7b135','LEVEL'],
['REVERB','AMBIENT SPACE','FIRNELL',164,228,'f3f0e8','97c59c','DECAY TONE MIX'],
['DELAY','TAPE ECHO','RELOVA',223,212,'231f20','ca922d','TIME REPEAT MIX'],
['FUZZ','WOOLLY SATURATION','BRUMLO',210,210,'f7b51c','181716','FUZZ LEVEL TONE'],
['PREAMP','BASS TONE SHAPER','HARTWYN',264,184,'f5e3be','fff4ce','GAIN BASS MID TREBLE VOL'],
['PHASER','SWEEPING NOTCHES','CIRVANE',166,210,'cd865b','1a1312','SPEED DEPTH'],
['FLANGER','JET SWEEP','AERLYN',212,202,'9fbccf','b9c0c5','RATE DEPTH REGEN MIX'],
['TREMOLO','RHYTHMIC PULSE','PULSIVIA',185,192,'ffb6c2','a12136','RATE DEPTH'],
['VIBRATO','PITCH WAVES','WAVORA',140,221,'53246d','f6e9fa','RATE DEPTH'],
['BASS SYNTH','ANALOG VOICES','SYNORIQ',231,212,'252453','8c5ada','WAVE FILTER RES MIX'],
['LOOPER','RECORD & PLAY','DUBRIN',222,180,'722631','fbe5b6','LEVEL'],
['MASTER','BLEND • AUTO LIMIT','',226,185,'1b3838','bbc2c2','DRY WET TONE OUTPUT BOOST CEILING RECOVERY'],
['OUTPUT','LEVEL • BOOST','',145,202,'bd9557','333','LEVEL BOOST'],
['NOISE CONTROL','GATE • HUM FILTER','',200,214,'1d5454','555','THRESH RELEASE']
];
const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
// 원본 카탈로그의 바디와 각 조작부를 분리한다. 좌표는 정투영 바디 기준, 음향 순서와 무관하다.
const geometry=[
[216,218,168,184,13,0,[[151,54],[188,54],[151,96],[188,96],[151,138],[188,138],[110,169]]],
[205,229,102,189,19,1,[[49,72],[102,72],[155,72]]],
[221,232,110,132,15,0,[[58,52],[110,52],[162,52],[58,97],[110,97],[162,97]]],
[192,220,96,180,17,5,[[30,59],[74,59],[118,59],[162,59]]],
[184,220,91,178,13,6,[[40,55],[92,55],[144,55],[62,98],[120,98]]],
[190,225,95,186,16,8,[[47,95],[95,95],[143,95]]],
[263,211,131,177,0,0,[]],
[237,211,119,176,18,7,[[64,87],[177,87]]],
[106,218,53,181,14,4,[[35,64],[71,64],[35,118],[71,118]]],
[179,194,89,164,34,2,[[89,73]]],
[130,228,65,185,17,3,[[65,58],[32,106],[98,106]]],
[218,214,109,181,17,2,[[46,117],[109,117],[172,117]]],
[221,232,112,193,17,0,[[61,80],[111,80],[161,80]]],
[262,197,131,162,17,8,[[39,84],[85,84],[131,84],[177,84],[223,84]]],
[174,229,87,168,22,0,[[51,85],[124,85]]],
[204,222,100,172,18,4,[[35,73],[80,73],[126,73],[171,73]]],
[191,219,95,170,24,1,[[45,83],[145,83]]],
[140,220,71,173,20,11,[[36,73],[104,106]]],
[211,189,106,167,16,5,[[36,66],[83,66],[131,66],[178,66]]],
[247,168,49,94,20,8,[[123,88]]],
[226,185,182,152,14,4,[[32,57],[86,57],[140,57],[194,57],[38,105],[107,105],[180,105]]],
[145,202,72,162,22,0,[[40,77],[105,77]]],
[200,214,100,187,18,0,[[54,104],[146,104]]]
];
function device(id){
const [title,sub,,W,H,,,params]=catalog[id],[w,h,sx,sy,r,type,points]=geometry[id],m=w/2,keys=params.split(' ');
const ink=[1,4,8,10,12,14,15,16,21].includes(id)?'#211812':'#fff5dd';
const txt=(x,y,t,z=9,f=ink,cl='')=>`<text x="${x}" y="${y}" class="${cl}" font-size="${z}" fill="${f}">${t}</text>`;
const box=(x,y,a,b,fill,rx=1,extra='')=>`<rect x="${x}" y="${y}" width="${a}" height="${b}" rx="${rx}" fill="${fill}" ${extra}/>`;
const circle=(x,y,r,fill,extra='')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
const round=(x,y)=>`transform="translate(${x} ${y}) scale(${w*H/h/W} 1) translate(${-x} ${-y})"`;
const dial=(x,y,r,i)=>`<svg x="${x-r}" y="${y-r}" width="${2*r}" height="${2*r}" viewBox="${i%4*256} ${Math.floor(i/4)*256} 256 256" overflow="hidden"><image href="rig-art/dials.webp" width="1024" height="768"/></svg>`;
// 직사각형의 정투영 외곽을 코드에서 고정한다. 소재는 인쇄 면 안에만 매핑해 촬영 배경이나 옆면이 끼지 않는다.
const edge=[0,7,8,18,19].includes(id)?5:9;

const letters=[1,5,9,12,13,14,21].includes(id)?'Georgia':id===16?'Georgia':'Arial';
const size=Math.min(id===12?24:21,(w-36)/(title.length*.74));
let skin=box(1,1,w-2,h-2,'#111',edge)+box(2,2,w-4,h-4,'url(#steel)',edge)+box(3,3,w-6,h-6,'#'+catalog[id][5],edge-1)+
`<image href="rig-art/plate${id}.webp" x="3" y="3" width="${w-6}" height="${h-6}" preserveAspectRatio="none" style="clip-path:inset(0 round ${edge-1}px)"/>`+
box(3,3,w-6,h-6,'url(#lacquer)',edge-1)+box(5,5,w-10,h-10,'none',edge-2,'stroke="#ffffff60" stroke-width=".7"')+
`<g font-family="${letters}" font-weight="${[1,9,14].includes(id)?600:900}" font-style="${[2,15,16,18].includes(id)?'italic':'normal'}">${txt(m,24,title,size,[6,13].includes(id)?"#222":ink,'model')}</g>`+
txt(m,33,sub,Math.min(7.2,(w-26)/(sub.length*.84)),id===6?'#222':ink,'sub');
if(id===0)skin=skin.replace(txt(m,24,title,size,ink,'model'),txt(m,13,title,11,ink,'model'))+many(4,i=>box(17+i*46,16,44,17,'#171d23',3,'class="tab'+i+'"')+txt(39+i*46,28,['전체','저음','중음','고음'][i],9,'white')+box(17+i*46,16,44,17,'transparent',3,'data-action="band'+i+'" class="press"'))
if(id===1)skin+=many(2,i=>box(i?w-16:3,5,13,h-10,'url(#wood)',4)+box(i?w-16:3,5,13,h-10,'url(#lacquer)',4));
if(id===2)skin+=box(20,141,w-40,76,'#550f0f',8)+box(22,143,w-44,71,'#17171b',6)+many(9,i=>'<path d="M30 '+(149+i*7)+'h42l12 4h53l12 -4h42" stroke="#424044" stroke-width="2" fill="none"/>');
if(id===6)skin+=box(10,41,w-20,110,'#12151a',6);
if(id===11)skin+=box(46,38,126,56,'#090909',5)+many(2,i=>many(6,k=>box(i?148:51,43+k*8,19,2,'#cdaf71')))+`<image href="rig-art/plate23.webp" x="73" y="39" width="72" height="54" preserveAspectRatio="none"/>`;

if(id===19)skin+=many(22,i=>box(m-1.8,51,3.6,7,i<14?'#ff6342':'#36191e',.8,'transform="rotate('+(-140+i*13)+' '+m+' 88)"'))+txt(49,125,'REC / PLAY',9)+txt(198,125,'STOP',9);
const keycap=(x,y,width,name,act)=>box(x-width/2,y-10,width,20,'#111b22',4)+txt(x,y+3,name,8,'#fff','key-'+act)+box(x-width/2,y-10,width,20,'transparent',4,'class="press" data-action="'+act+'"');
if(id===20)skin+=keycap(116,144,74,'AUTO LIMIT','auto');
if(id===22)skin+=box(12,42,w-24,35,'#101716',5)+many(2,i=>txt(30,55+14*i,['IN','OUT'][i],7)+many(22,k=>box(47+6*k,49+14*i,5,6,'#354440',1,'data-meter="'+i+'" data-min="'+10**((-60+60*k/22)/20)+'"')))+keycap(48,155,68,'HUM OFF','hum')+keycap(151,155,66,'측정 열기','measure');

if(id===0){
// 본체의 가로·세로 축척 차이를 상쇄해 LCD와 입력 격자 모두 정사각형으로 유지한다.
skin+=box(10,35,124,112,'#13171c',6)+box(12,37,120,107.65,'#04151b',5)+
many(9,i=>box(18+i*13.5,42,.6,97,'#14424a')+box(18,42+i*12.125,108,.55,'#14424a'))+
'<path d="M18 139L126 42" stroke="#668388" stroke-dasharray="2 3" stroke-width=".6"/><path class="transfer" stroke="#54ffd8" stroke-width="2" fill="none" stroke-linecap="round"/><path class="muteRange" stroke="#ffb85d" stroke-width="2" fill="none"/><text class="gateLabel" x="21" y="51" font-size="7" fill="#ffca82" text-anchor="start"></text><circle class="gateGrip" cx="18" cy="139" r="3.3" fill="#ffbd61" stroke="#291906" stroke-width=".9"/><path class="ceiling" stroke="#ff9174" stroke-dasharray="2 2" stroke-width=".7" fill="none"/><path class="limitGrip" fill="#ff9174" stroke="#391812" stroke-width=".6" d="M119 0l10 -4v8Z"/><text class="limitText" x="123" y="134" text-anchor="end" fill="#ffae98" font-size="7"></text><path class="strokePreview" stroke="#ffd278" stroke-width="1.7" fill="none" stroke-linejoin="round"/><circle class="cursor" r="3" fill="white" visibility="hidden"/>'+
box(12,37,120,107.65,'transparent',5,'class="screen"')+
box(13,150,76,38,'#08171c',4)+many(3,i=>txt(23,160+i*11,['IN','OUT','GR'][i],6.4)+many(13,k=>box(33+k*4,155+11*i,3,5,'#1b373b',1,'data-meter="'+i+'" data-min="'+(i===2?k*2:10**((-60+60*k/13)/20))+'"')))+
many(3,i=>{const x=[23,70,102][i],w=[45,30,35][i];return box(x,191,w,18,i?'#10161b':'#095953',3)+txt(x+w/2,203,['당기기','UNDO','RESET'][i],i?7:9,'#fff',i?'':'toolName')+box(x,191,w,18,'transparent',3,'data-action="'+['tool','undo','reset'][i]+'" class="press"')});
}
if(id===5)skin+=keycap(22,145,30,'−12','octDown')+keycap(168,145,30,'+12','octUp')+keycap(54,145,25,'−','down')+keycap(95,145,52,'0 ST','resetPitch')+keycap(136,145,25,'+','up');
if(id===4)skin+=keycap(92,141,65,'AUTO','repeat');
if(id===19)skin+=keycap(111,139,76,'READY','clear');
if(id===6)skin+=txt(31,181,'FLAT',11,'#222')+box(10,166,44,24,'transparent',3,'data-action="flat" class="press"')+many(3,i=>txt(20,60+i*34,['+24','0','−24'][i],7));
if(id===3)skin+=box(9,38,174,1,'#dacdf77f')+box(10,93,172,.7,'#dacdf77f');
if(id===13)skin+=box(13,51,237,75,'url(#mesh)',4);


let knobs=points.map(([x,y],i)=>{
const k=id===18?[7,9,6,10][i]:type;
let label=txt(x,y+r+(id===4?8:9),keys[i],id===8?6.2:id===0||id===4?7.2:8.5,ink,'legend');
return `<g data-param="${keys[i]}" data-x="${x}" data-y="${y}">`+label+'<g '+round(x,y)+'>'+many(13,j=>box(x-.52,y-r-3,1,j%3?1.5:2.8,ink,.2,'transform="rotate('+(-132+22*j)+' '+x+' '+y+')"'))+circle(x,y+1.5,r+.6,'#0008')+dial(x,y,r,k)+box(x-1,y-r,2,r*.35,[2,3,4,8,11].includes(k)?'#15191b':'white',.7,'class="needle"')+txt(x,y+r*.19,'',Math.min(16,r*.61),[2,3,4,8,11].includes(k)?'#161412':'white','value')+circle(x,y,r+3,'transparent','class="handle"')+'</g></g>'
}).join('');
if(id===6)knobs=many(10,i=>{let x=36+i*22.8;return '<g data-param="'+keys[i]+'">'+box(x-2,54,4,75,'black')+many(7,j=>box(x-10,56+j*11,5,1,'#aaa'))+'<g class="cap">'+box(x-9,82,18,16,'url(#steel)',2)+box(x-9,84,18,12,'#202529')+box(x-8,94,16,2,'#93ff26')+txt(x,92,'0',8,'white','value')+'</g>'+box(x-11,47,22,87,'transparent',0,'class="handle"')+txt(x,142,keys[i],7)+'</g>'});
if(id===6)for(const [i,k] of ['lowCut','highCut'].entries()){
 const x=83+i*111
 knobs+='<g class="press" data-action="'+k+'">'+box(x-26,161,52,32,'#151c21',5)+txt(x,173,i?'HIGH CUT':'LOW CUT',8,'white')+txt(x,186,'OFF',9,'#94ff86',k)+'</g>'
}
const foot=(x,y,action)=>'<g data-action="'+action+'" '+round(x,y)+'>'+circle(x,y+1,18,'#0008')+circle(x,y,17,'url(#steel)')+circle(x,y,15.9,'#151619')+circle(x,y,14.7,'none','class="ring"')+circle(x,y,13,'#111')+circle(x,y,12.6,'url(#steel)')+circle(x,y,11.4,'#393638')+circle(x,y,10.8,'url(#steel)')+circle(x,y,9.5,'url(#switchTop)')+circle(x,y,20,'transparent','class="press"')+'</g>';
const buttons=id===2?circle(sx,sy,4.6,'#111','class="lamp"')+box(20,141,181,71,'transparent',5,'data-action="bypass" class="press"'):id===19?foot(49,94,'rec')+foot(198,94,'stop'):foot(sx,sy,'bypass');
// 본체 이동은 모서리 나사에서만 시작한다.
const bolts=many(4,i=>{let x=i%2?w-11:11,y=i>1?h-11:11;
return '<g '+round(x,y)+'>'+circle(x,y,5,'#000a')+circle(x,y,4,'url(#steel)')+box(x-3,y-.7,6,1.4,'#312a20',.4,'transform="rotate(-36 '+x+' '+y+')"')+circle(x,y,12,'transparent','class="bolt"')+'</g>'});
return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" width="${W}" height="${H}" font-family="Arial" text-anchor="middle" aria-label="${title}">${skin+knobs+buttons+bolts}</svg>`
}
const root=$('#rig'),deck=$('#deck'),tray=$('#tray'),box=$('#well'),shelf=$('#shelf'),edit=$('#edit'),hint=$('#hint');
root.hidden=false;document.querySelector('main').hidden=true;
let W=1080,H=540,S=1,editing=true,drag=null,selected=null;
const key='sooho:20:visual-layout:v1',initial={20:[3,6],6:[233,5],3:[553,6],11:[747,6],0:[5,197],22:[236,228],21:[446,248],10:[604,254],7:[770,231],5:[6,455],2:[186,454],1:[377,465]};
const doneKey=key+':saved',saveButton=$('#saveBoard');let saved=null;
try{saved=JSON.parse(localStorage.getItem(doneKey))}catch{}
let layout;
try{layout=saved?.layout||JSON.parse(localStorage.getItem(key))}catch{}
if(!layout||typeof layout!=='object'||Array.isArray(layout))layout={...initial};
H=1350;
// 손상된 좌표나 구판의 중복 항목은 보관함으로 돌리고 나머지 빈칸은 그대로 둔다.
const restored=layout;layout={};
const nodes=catalog.map(([title,,brand,w,h],id)=>{
const el=document.createElement('button');el.className='unit';el.dataset.id=id;el.setAttribute("aria-label",title);el.title=title;el.innerHTML=device(id);el.style.width=w+'px';el.style.height=h+'px';return el});
nodes.forEach((_,i)=>{const p=restored[i];if(Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&fits(i,...p))layout[i]=p});
function save(){for(const [i,st] of Object.entries(state))if(!layout[i])st.on=false;changed();window.rigEngine?.sync()}
function fits(id,x,y){
const [,,,w,h]=catalog[id];
return x>=0&&y>=0&&x+w<=W&&y+h<=H&&nodes.every((el,j)=>{
if(j===id||!layout[j])return true;
const [a,b]=layout[j];return x+w<=a||x>=a+catalog[j][3]||y+h<=b||y>=b+catalog[j][4]})
}
// 수동 배치의 빈 공간도 저장한다. 기기 회전 시에는 좌표를 재정렬하지 않고 보기 배율만 변경한다.
const zoomKey='sooho:20:zoom',zoomBar=$('#zoom20')
let zoom=100
try{const n=Number(localStorage.getItem(zoomKey));if(n>=100&&n<=300)zoom=Math.round(n/10)*10}catch{}
function resize(){
 const bottom=Math.max(1,...Object.entries(layout).map(([id,p])=>p[1]+catalog[id][4]+5))
 if(!box.clientWidth||!box.clientHeight)return
 box.style.overflowX=zoom>100?'auto':'hidden'
 box.style.overflowY=editing||zoom>100?'auto':'hidden'
 S=Math.min(box.clientWidth/W,editing?Infinity:box.clientHeight/bottom)*zoom/100
 const space=$('#space')
 space.style.width=Math.max(box.clientWidth,Math.ceil(W*S))+'px'
 space.style.height=Math.ceil((editing?H:bottom)*S)+'px'
 deck.style.left=zoom>100?"0px":Math.max(0,(box.clientWidth-W*S)/2)+'px'
 deck.style.height=H+'px'
 deck.style.transform='scale('+S+')'
 if(zoom===100){box.scrollLeft=0;if(!editing)box.scrollTop=0}
 if(zoomBar){
  $('#zoomFit').textContent=zoom+'%'
  $('#zoomOut').disabled=zoom===100
  $('#zoomIn').disabled=zoom===300
 }
}
if(zoomBar)zoomBar.onclick=e=>{
 const step=e.target.closest('button')?.dataset.zoom
 if(step==null||drag||!S)return
 const y=(box.scrollTop+box.clientHeight/2)/S
 zoom=+step?Math.min(300,Math.max(100,zoom+Number(step))):100
 resize()
 box.scrollLeft=0
 box.scrollTop=zoom===100?0:y*S-box.clientHeight/2
 try{localStorage.setItem(zoomKey,String(zoom))}catch{}
}
function paint(){
nodes.forEach((el,i)=>{
const p=layout[i];el.classList.toggle("lit",!!p&&!!state[i]?.on);el.classList.toggle('picked',selected===i);
if(p){deck.append(el);el.style.cssText='left:'+p[0]+'px;top:'+p[1]+'px;width:'+catalog[i][3]+'px;height:'+catalog[i][4]+'px'}
else{let r=127/catalog[i][4];el.style.cssText='width:'+catalog[i][3]*r+'px;height:127px';tray.append(el)}
});$('#count').textContent=tray.childElementCount;resize()
}
function setEdit(v){editing=v;root.classList.toggle('editing',v);edit.textContent=v?'완료':'편집';shelf.hidden=!v;hint.textContent=v?'나사로 이동 · 노브 ↕ · 본체 탭 확대':'노브 ↕ · 발판 ON/OFF';selected=null;paint()}
edit.onclick=()=>{setEdit(!editing)};
$('#list').onclick=openList;
$('#refresh20').onclick=async()=>{
 const audio=window.rigEngine,r=host?.REC
 if(working||audio?.pending||r?.on||r?.arming||r?.armed||r?.closing||r?.fxStarting){alert('녹음·저장·연결 작업을 마친 뒤 새로고침하세요.');return}
 if(dirty&&!confirm('저장하지 않은 변경을 버리고 마지막 저장본을 다시 열까요?'))return
 if(audio?.active&&!confirm('연주 연결을 중지하고 페달보드를 새로고침할까요?'))return
 if(audio?.active){await audio.togglePower();if(audio.active||audio.pending)return}

 const url=new URL(location.href);url.searchParams.set('v',Date.now());location.replace(url.href)
}
$('#expand').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();
const info=$('#inspect');
function inspect(id){
selected=id;$('#closeup').innerHTML=nodes[id].innerHTML;
const act=$('#place');act.textContent=layout[id]?'보관함으로 내리기':'보드에 올리기';act.hidden=!editing;
act.onclick=()=>{
if(layout[id])delete layout[id];else{
let pos=nearest(id,0,box.scrollTop/S,Infinity),done=!!pos;if(pos){layout[id]=pos;box.scrollTop=Math.max(0,pos[1]*S-20)}
if(!done){act.textContent='빈 공간이 부족합니다';return}
}
info.close();save();paint()
};info.showModal();const ratio=catalog[id][3]/catalog[id][4];$('#closeup').style.cssText='aspect-ratio:'+ratio+';width:min(75vw,'+(65*ratio)+'dvh,520px)';draw(id)
}
$('#dismiss').onclick=()=>info.close();
info.onclose=()=>{selected=null};
function point(e){let r=deck.getBoundingClientRect(),[,,,w,h]=catalog[drag.id];return [Math.round((e.clientX-r.left)/S-drag.fx*w),Math.round((e.clientY-r.top)/S-drag.fy*h)]}
function over(el,e){let r=el.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom}
// 노브, 발판, 나사에 서로 다른 제스처를 할당한다. 화면 수치는 음향 설정과 별개다.
const settingsKey='sooho:20:controls:v1';
let state={};
try{state=saved?.state||JSON.parse(localStorage.getItem(settingsKey))||{}}catch{}
// 기준 곡선과 손으로 그린 보정량을 분리해 노브를 바꿔도 손그림이 사라지지 않는다.
const N=64;
// 단조 보정만으로는 압축 후 다시 가팔라졌다. 하나의 소프트 니로 근사해
// dB 축 기울기를 1에서 압축 또는 확장 기울기로 바꾼다. 메이크업 전의 정적 전달 특성이다.
function excess(x,t,k){
 const d=x-t;
 return d>k?d:d< -k?0:(d+k)**2/(4*k)
}
function width(t,k){return Math.min(t,1-t,.005+k*.002)}
// 대각선 위까지 잡아당길 수 있도록 RATIO 중앙은 1:1, 왼쪽은 최대 1:4 확장.
// 기존 0~100 압축 저장값을 유지한다. 음수는 반전이 아니라 양의 기울기 증가다.
function reduction(v){return v===-33?-1:v===-67?-2:v<0?v*.03:v/(10+v)}
function base(st,x){
 const t=.08+.0084*(st.THRESH??50),gain=reduction(st.RATIO??50);
 return x-excess(x,t,width(t,st.KNEE??50))*gain
}
function shape(st){
 return {THRESH:st.THRESH??50,RATIO:st.RATIO??50,KNEE:st.KNEE??50}
}
// 자유선 확정 및 이전 저장본 변환 때 최소제곱으로 노브 세 개를 결정한다.
function fitShape(st,offset,step=1){
 const target=Array.from({length:N+1},(_,i)=>i/N-base(st,i/N)-(offset[i]||0));
 let best=Infinity,result=shape(st);
 for(let a=0;a<=100;a+=step){
  const t=.08+.0084*a;
  for(let b=0;b<=100;b+=2*step){
   const k=width(t,b);
   let dot=0,norm=0;
   for(let i=0;i<=N;i++){
    const z=excess(i/N,t,k);dot+=z*target[i];norm+=z*z
   }
   const gain=Math.max(-3,Math.min(10/11,dot/norm));
   const r=Math.round(gain<0?gain/.03:10*gain/(1-gain)),g=reduction(r);
   const loss=g*(g*norm-2*dot)+1e-9*((a-(st.THRESH??50))**2+(b-(st.KNEE??50))**2);
   if(loss<best){best=loss;result={THRESH:a,RATIO:r,KNEE:b}}
  }
 }
 return result
}
// 이전에 그린 자유 곡선도 로드할 때 같은 함수로 옮긴다.
if(state[0]?.curve?.length){
 const st=state[0],old=shape(st);
 Object.assign(st,fitShape(old,st.curve));st.previousShape=old;delete st.curve
}
// 자유 곡선은 노브 3개로 축약하지 않는다. 실제 표와 대표 함수의 차이를 유지한다.
function snapshot(st){return {...shape(st),custom:st.custom||null,limitDb:st.limitDb??null}}
function monotone(values){
 const blocks=[];
 for(let y of values){
  let sum=Math.min(1,Math.max(0,y)),n=1;
  while(blocks.length&&blocks.at(-1).mean>sum/n){
   const prev=blocks.pop();sum+=prev.sum;n+=prev.n
  }
  blocks.push({sum,n,mean:sum/n})
 }
 return blocks.flatMap(b=>Array(b.n).fill(b.mean))
}
// 무음 뒤의 기울기를 한 방향으로만 정리한다. 중간에 눕고 끝에서 다시 서는 이중 굴곡 방지.
function singleArc(v,gate=0){
 if(gate>=N-1)return v;
 const slopes=v.slice(gate+1).map((y,i)=>y-v[i+gate]);
 let best=v,min=Infinity;
 for(const sign of [1,-1]){
  const blocks=[];
  for(const slope of slopes){
   let sum=slope,n=1;
   while(blocks.length&&sign*(blocks.at(-1).avg-sum/n)>1e-12){
    const prev=blocks.pop();sum+=prev.sum;n+=prev.n
   }
   blocks.push({sum,n,avg:sum/n})
  }
  if(blocks.length===slopes.length)return v;
  const out=v.slice(0,gate+1);
  for(const b of blocks)for(let k=0;k<b.n;k++)out.push(out.at(-1)+b.avg);
  out[N]=v[N];
  const err=out.reduce((s,y,i)=>s+(y-v[i])**2,0);
  if(err<min){min=err;best=out}
 }
 return best
}
function transferTable(st){
 const c=st.custom;
 const samples=Array.from({length:N+1},(_,i)=>base(st,i/N)+(c?c.delta[i]:0));
 if(c?.gate) samples.fill(0,0,c.gate+1);
 return c?singleArc(monotone(samples),c.gate):samples.map(y=>Math.min(1,Math.max(0,y)))
}
function sketch(d,e){
 const r=d.bounds;
 const x=clamp(((e.clientX-r.left)/r.width*120-6)/108,0,1),y=clamp(1-((e.clientY-r.top)/r.height*107.65-5)/97,0,1);
 const i=Math.round(x*N),p=d.last??i;
 // 하단에서 시작하면 그 이전은 최저 dB와 구분되는 명시적 무음 영역이다.
 if(d.last===undefined&&y<=.055)d.gate=i;
 for(let k=Math.min(i,p);k<=Math.max(i,p);k++)d.samples[k]=p===i?y:d.level+(y-d.level)*(k-p)/(i-p);
 d.firstX=Math.min(d.firstX??i,i);d.lastX=Math.max(d.lastX??i,i);
 d.last=i;d.level=y;
 d.path=(d.path?d.path+' L':'M')+(18+108*x)+' '+(139-97*y);
 d.el.querySelector('.strokePreview').setAttribute('d',d.path)
}
// 단조인 제어점을 베지어 곡선으로 이어 손떨림과 급격한 꺾임을 없앤다.
function soften(v,gate=0){
 const controls=Array.from({length:17},(_,i)=>v[gate+Math.round((N-gate)*i/16)]);
 return v.map((_,i)=>{
  if(i<=gate)return gate?0:v[0];
  const p=controls.slice(),t=(i-gate)/(N-gate);
  for(let n=16;n>0;n--)for(let k=0;k<n;k++)p[k]+=t*(p[k+1]-p[k]);
  return p[0]
 })
}
function applyTable(st,v,params,gate=st.custom?.gate||0){
 Object.assign(st,params);
 st.custom={gate,delta:v.map((y,i)=>y-base(st,i/N))}
}
function finishSketch(st,d){
 const samples=d.samples;
 // 아래에서 시작한 획의 양 끝이 이전 곡선에 눌리지 않도록 빈 구간을 연장한다.
 for(let i=0;i<d.firstX;i++)samples[i]=Math.min(samples[i],samples[d.firstX]*i/d.firstX);
 for(let i=d.lastX+1;i<=N;i++)samples[i]=Math.max(samples[i],samples[d.lastX]);
 const gate=d.gate??(st.custom?.gate||0);
 if(d.gate!==undefined||gate)samples.fill(0,0,gate+1);
 const smooth=singleArc(soften(monotone(samples),gate),gate);
 applyTable(st,smooth,fitShape(st,smooth.map((y,i)=>y-base(st,i/N))),gate)
}
function plot(view,st){
 // 최종 상한은 MIX 및 보정 이후 적용할 독립 설정이다. 원곡선은 잘라서 저장하지 않는다.
 // LCD 세로축 -60..0 dBFS, null은 상한 해제. 실제 오디오 처리는 별도 엔진에서 담당.
 const cap=1+(st.limitDb??0)/60,cy=139-97*cap;
 const table=transferTable(st).map(y=>Math.min(y,cap));
 view.limitDb=st.limitDb??null;
 const grip=view.querySelector('.limitGrip');
 grip.setAttribute('transform','translate(0 '+cy+')');
 grip.setAttribute('visibility',st.pen?'hidden':'visible');
 view.querySelector('.ceiling').setAttribute('d',st.limitDb==null?'':'M18 '+cy+'H126');
 const readout=view.querySelector('.limitText');
 readout.setAttribute('y',cy>110?59:134);
 readout.textContent=st.limitDb==null?(st.pen?'':'LIMIT OFF'):'LIMIT '+st.limitDb.toFixed(1)+' dBFS';
 // 추후 음향 처리용. 입력 i/64에 대한 정규화 출력이며 조작 중에도 화면과 같은 함수를 쓴다.
 view.transferTable=table;
 const gate=st.custom?.gate||0;
 view.muteUntil=gate/N;
 view.querySelector('.gateGrip').setAttribute('cx',18+108*gate/N);
 view.querySelector('.gateGrip').setAttribute('visibility',st.pen?'hidden':'visible');
 view.querySelector('.muteRange').setAttribute('d',gate?'M18 139h'+108*gate/N+'v-6':'');
 view.querySelector('.gateLabel').textContent=gate?'GATE '+Math.round(100*gate/N)+'%':'';
 // 인접 선분의 중점을 이어 기울기 역전 없이 둥글게 그린다.
 const step=108/N,ys=table.map(v=>139-97*v);
 let line='M18 '+ys[0]+' L'+(18+step*gate)+' '+ys[gate];
 for(let i=gate;i<N;i++){
  const x=18+step*i;
  line+=' Q'+x+' '+ys[i]+' '+(x+step/2)+' '+(ys[i]+ys[i+1])/2
 }
 line+=' L126 '+ys[N];
 view.querySelector('.transfer').setAttribute('d',line)
}
const bandNames=['전체','저음','중음','고음']
function current(id){
 const s=state[id]
 return id===0&&s?.band?s.parts[s.band-1]:s
}
function changeBand(n){
 const s=state[0]
 if(n&&!s.parts){
  s.parts=[2,1.5,1.2].map(r=>({THRESH:(-24+55.2)/.504,RATIO:(r-1)*10,ATTACK:29.8,RELEASE:140/9.9,KNEE:22.5,MAKEUP:50,MIX:100}))
  s.cross=[150,2000]
 }
 s.band=n;draw(0);persist()
}
function physical(k,v){
 return ({THRESH:-55.2+.504*v,RATIO:v<0?reduction(v):.1*v,ATTACK:.1+.5*v,RELEASE:10+9.9*v,KNEE:.6+.24*v,MAKEUP:.24*v-12,MIX:v})[k]
}
function internal(k,v){
 return clamp(({THRESH:(v+55.2)/.504,RATIO:v<0?v/.03:v*10,ATTACK:(v-.1)*2,RELEASE:(v-10)/9.9,KNEE:(v-.6)/.24,MAKEUP:(v+12)/.24,MIX:v})[k],k==='RATIO'?-100:0,100)
}
function ranges(){
 const [l,h]=state[0].cross||[150,2000]
 return ['전 대역',l+' Hz 이하',l+'–'+h+' Hz',h+' Hz 이상']
}
function controls(parent,focus){
 const root=state[0],s=current(0),idx=root.band||0
 const panel=document.createElement('div');panel.className='compEdit';parent.append(panel)
 function tabs(){
  panel.replaceChildren()
  bandNames.forEach((name,i)=>{
   const b=document.createElement('button');b.type='button';b.textContent=name;b.setAttribute('aria-pressed',String(idx===i))
   b.onclick=()=>{changeBand(i);panel.remove();controls(parent)}
   panel.append(b)
  })
 }
 tabs()
 const line=document.createElement('p');panel.append(line)
 const rows=[]
 function refresh(){
  line.textContent=idx?'3밴드 · '+ranges().slice(1).join(' / '):'전체 대역 · 노브를 탭하면 수치를 입력할 수 있습니다.'
  for(const fn of rows)fn()
 }
 function add(name,min,max,step,read,write,unit){
  const label=document.createElement('label'),x=document.createElement('input'),y=document.createElement('input'),u=document.createElement('span')
  x.type='range';y.type='number';y.inputMode='decimal';y.dataset.key=name
  for(const a of [x,y]){a.setAttribute('aria-label',name+' '+unit);a.min=min;a.max=max;a.step=step}
  const display=()=>{
   if(name==='저음 경계')y.max=x.max=Math.min(10000,root.cross[1]-1)
   if(name==='고음 경계')y.min=x.min=root.cross[0]+1
   if(name==='KNEE'){const t=.08+.0084*(s.THRESH??50);y.max=x.max=+(120*width(t,100)).toFixed(1)}
   const v=+read().toFixed(2)
   x.value=v;y.value=v;u.textContent=unit
   if(name==='RATIO'){y.value=v<0?+(1-v).toFixed(2):+(1+v).toFixed(2);u.textContent=v<0?'1:x':'x:1'}
   x.setAttribute('aria-valuetext',name==='RATIO'?compValue(s,'RATIO'):v+' '+unit)
  }
  if(name==='RATIO'){y.min=1;y.max=11;y.step=.1}
  const apply=v=>{write(v);draw(0);persist();refresh()}
  x.oninput=()=>apply(+x.value)
  y.onchange=()=>{
   if(!y.value||+y.value<+y.min||+y.value>+y.max){display();return}
   apply(name==='RATIO'?(read()<0&&+y.value<=4?1-+y.value:+y.value-1):+y.value)
  }
  y.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();y.blur()}}
  label.append(name,x,y,u);panel.append(label);rows.push(display)
 }
 if(idx){
  add('저음 경계',20,10000,1,()=>root.cross[0],v=>root.cross[0]=Math.round(v),'Hz')
  add('고음 경계',21,20000,1,()=>root.cross[1],v=>root.cross[1]=Math.round(v),'Hz')
 }
 for(const [k,min,max,step] of [['THRESH',-55.2,-4.8,.1],['RATIO',-3,10,.1],['ATTACK',basicTiming?1:.1,basicTiming?50:50.1,.1],['RELEASE',basicTiming?20:10,1000,.1],['KNEE',.6,24.6,.1],['MAKEUP',-12,12,.1],['MIX',0,100,1]]){
  add(k,min,max,step,()=>k==='RATIO'?physical(k,s[k]??50):parseFloat(compValue(s,k)),v=>adjust(0,k,internal(k,v)),k==='MIX'?'%':compUnit(k))
 }
 if(s.custom)panel.append('손그림 모드 · 기준 레벨과 압축비, 니는 기본 곡선 기준')
 refresh()
 if(focus){const x=panel.querySelector('[data-key="'+focus+'"]');x?.focus();x?.select()}
}
const editor=document.createElement('dialog')
editor.id='compEditor'
editor.innerHTML='<header><strong>COMPRESSOR</strong><button type="button">완료</button></header><section></section>'
document.body.append(editor)
editor.querySelector('button').onclick=()=>editor.close()
function editComp(k){
 const part=editor.querySelector('section');part.replaceChildren()
 editor.showModal();controls(part,k)
}

function resetEQ(){for(const k of [...catalog[6][7].split(' '),'lowCut','highCut'])state[6][k]=0}
function adjust(id,key,value){
 current(id)[key]=value
 if(layout[id]&&(id===6||id===5&&['pitch','SUB','UP'].includes(key)))state[id].on=true
}
let basicTiming=false
function timingMode(basic){
 if(basicTiming===basic)return
 basicTiming=basic
 draw(0,true)

}
function compValue(st,k){
 const v=st[k]??50,t=.08+.0084*(st.THRESH??50)
 const round1=x=>Number(x.toFixed(1))
 switch(k){
  case 'RATIO':return v<0?'1:'+Number((1-reduction(v)).toFixed(2)):round1(1+v*.1)+':1'
  case 'THRESH':return round1(60*(t-1))+''
  case 'ATTACK':return round1(basicTiming?Math.max(1,Math.min(50,.1+.5*v)):.1+.5*v)+''
  case 'RELEASE':return round1(Math.max(basicTiming?20:10,10+9.9*v))+''
  case 'KNEE':return round1(120*width(t,v))+''
  case 'MAKEUP':return (v>50?'+':'')+round1(.24*v-12)
  case 'MIX':return v+'%'
 }
}
function compUnit(k){return ['ATTACK','RELEASE'].includes(k)?'ms':['THRESH','KNEE','MAKEUP'].includes(k)?'dB':''}
function draw(id,displayOnly=false){if(!displayOnly)window.rigEngine?.sync();
state[id]??={};const st=current(id);
if(id===5){st.DRY??=100;st.SUB??=0;st.UP??=0}
if(id===20||id===21)st.BOOST??=0;
if(id===20){st.DRY??=0;st.WET??=100}
for(let view of [nodes[id],...(info.open&&selected===id?[$('#closeup')]:[])]){
for(let g of view.querySelectorAll('[data-param]')){
const v=st[g.dataset.param]??(id===6?0:50);
const bipolar=id===0&&g.dataset.param==='RATIO';
const label=g.querySelector('.value');
label.textContent=id===0?compValue(st,g.dataset.param):v;
if(id===0){
 const k=g.dataset.param,u=compUnit(k),legend=g.querySelector('.legend')
 label.setAttribute('font-size',label.textContent.length>=5?6.3:7.5)
 legend.textContent=k+(u?' '+u:'')
 if(u){legend.setAttribute('font-size','6.1');legend.setAttribute('textLength','34');legend.setAttribute('lengthAdjust','spacingAndGlyphs')}
}
if(bipolar)label.setAttribute('font-size',label.textContent.length>5?5.7:6.7);
if(id===6)g.querySelector('.cap').setAttribute('transform','translate(0 '+(-v*1.375)+')');
else g.querySelector('.needle').setAttribute('transform','rotate('+(bipolar?v*1.35:v*2.7-135)+' '+g.dataset.x+' '+g.dataset.y+')')
}
if(id===0){
view.querySelector('.toolName').textContent=st.pen?'그리기':'당기기';
view.querySelector(".sub").style.display='none'
const idx=state[0].band||0
for(let i=0;i<4;i++)view.querySelector('.tab'+i).setAttribute('fill',idx===i?'#087568':'#171d23')
view.querySelector('.transfer').setAttribute('stroke',['#54ffd8','#ff927a','#6cffac','#7fbaff'][idx])
view.querySelector(".sub").textContent=st.custom?'FREE • RATIO ≈':(st.RATIO??50)<0?"DIGITAL • EXPAND":st.RATIO===0?"DIGITAL • 1:1":"DIGITAL • COMPRESS";
plot(view,st)
}
if(id===6)for(const k of ['lowCut','highCut'])view.querySelector('.'+k).textContent=st[k]?st[k]+' Hz':'OFF'
if(id===6)view.querySelector('.sub').textContent='10 BAND ±24 dB · '+(layout[id]&&st.on?'ON':'OFF');
if(id===19)view.querySelector('.key-clear').textContent='READY';
if(id===5)view.querySelector('.key-resetPitch').textContent=(st.pitch||0)+' ST';
if(id===4)view.querySelector('.key-repeat').textContent=st.repeat?'REPEAT':'AUTO';
if(id===20)view.querySelector('.key-auto').textContent=st.auto?'LIMIT • ON':'LIMIT • OFF';
if(id===22)view.querySelector('.key-hum').textContent='HUM '+(st.hum?st.hum+' Hz':'OFF');
view.classList.toggle('lit',!!layout[id]&&!!state[id].on);
}
}
function persist(){changed()}
nodes.forEach((_,i)=>draw(i));
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
// 조금 겹치면 원위치로 튕기던 문제. 이동 중과 놓을 때 같은 빈자리와 가까운 모서리를 선택한다.
function nearest(id,x,y,max=145){
 const [,,,w,h]=catalog[id];
 x=clamp(x,0,W-w);y=clamp(y,0,H-h);
 const range=Number.isFinite(max)?Math.min(30,23/S):0;
 const xs=new Set([x,0,W-w]),ys=new Set([y,0,H-h]);
 const vx=new Set([0,W-w]),vy=new Set([0,H-h]);
 for(const [j,[a,b]] of Object.entries(layout)){
  if(+j===id)continue;
  const right=a+catalog[j][3],bottom=b+catalog[j][4];
  xs.add(a-w).add(right);ys.add(b-h).add(bottom);
  if(y+h>=b-range&&y<=bottom+range){
   for(const edge of [a-w,right,a,right-w])if(Math.abs(edge-x)<=range){xs.add(edge);vx.add(edge)}
  }
  if(x+w>=a-range&&x<=right+range){
   for(const edge of [b-h,bottom,b,bottom-h])if(Math.abs(edge-y)<=range){ys.add(edge);vy.add(edge)}
  }
 }
 let best=null,score=Infinity;
 for(const a of xs)for(const b of ys){
  const dx=Math.abs(x-a),dy=Math.abs(y-b);
  if(dx*dx+dy*dy>max*max)continue;
  const cost=dx+dy-(vx.has(a)&&dx<=range?range+.1:0)-(vy.has(b)&&dy<=range?range+.1:0);
  if(cost<score&&fits(id,a,b)){score=cost;best=[a,b]}
 }
 return best
}
// 액정은 독립 입력 영역이다. 세로 동작을 보드 스크롤이나 본체 이동으로 보내지 않는다.
// 손가락의 가로 이동은 입력, 세로 이동은 출력으로 반영한다.
 // 노란 게이트의 길이는 별도 손잡이에서만 변경한다.
function stretchGate(d,dx){
 const st=current(0),old=d.original.custom?.gate||0;
 const gate=clamp(old+Math.round(dx*N*120/(108*d.bounds.width)),0,N-1);
 if(gate===old){Object.assign(st,d.original);draw(0);return}
 const src=d.original.custom?.gateSource||{values:d.initial,from:old};
 const v=src.values.map((_,i)=>{
  if(i<=gate)return 0;
  const u=(i-gate)/(N-gate);
  const eased=u;
  const x=src.from+eased*(N-src.from);
  const k=Math.floor(x),t=x-k;
  return src.values[k]*(1-t)+src.values[Math.min(N,k+1)]*t
 });
 applyTable(st,v,fitShape(d.original,v.map((y,i)=>y-base(d.original,i/N)),5),gate);
 st.custom.gateSource=src;
 draw(0)
}
function trace(d,e){
 const st=current(0),r=d.bounds,v=d.initial,gate=d.original.custom?.gate||0;
 if(gate>=N)return;
 const p=clamp(Math.round(((d.x-r.left)/r.width*120-6)*N/108),gate+1,N);
 const q=clamp(p+Math.round((e.clientX-d.x)*120*N/(108*r.width)),gate+1,N);
 const y=clamp(v[p]+(d.y-e.clientY)*107.65/(97*r.height),v[gate],1);
 const end=q===N?y:Math.max(y,v[N]),low=v[gate],u=(q-gate)/(N-gate);
 const chord=low+(end-low)*u;
 // 양 끝과 잡은 한 점을 지나는 유리함수. 직선에서 위로 볼록한 활까지만 허용한다.
 const target=clamp(y,chord,end);
 const bend=q===N?d.bend:clamp(u*(end-target)/Math.max(1e-9,(1-u)*(target-low)),.012,1);
 const table=v.map((a,i)=>{
  if(i<=gate)return a;
  const t=(i-gate)/(N-gate);
  return low+(end-low)*t/(bend+(1-bend)*t)
 });
 table[N]=end;
 applyTable(st,table,fitShape(d.original,table.map((a,i)=>a-base(d.original,i/N)),5),gate);
 draw(0);
 const cursor=d.el.querySelector('.cursor');cursor.setAttribute('cx',18+108*q/N);cursor.setAttribute('cy',139-97*d.el.transferTable[q]);cursor.setAttribute('visibility','visible')
}
root.addEventListener('pointerdown',e=>{
if(drag||e.button!==0)return;
const el=e.target.closest('.unit,#closeup');if(!el)return;
const enlarged=el.id==='closeup',id=enlarged?selected:+el.dataset.id;
const g=e.target.closest('[data-param]'),act=e.target.closest('[data-action]')?.dataset.action;
const mode=e.target.closest('.screen')?'curve':g?'dial':act?'switch':editing&&!enlarged&&e.target.closest('.bolt')?'move':'body';
const r=el.getBoundingClientRect(),key=g?.dataset.param;
drag={mode,act,id,el,key,x:e.clientX,y:e.clientY,p:e.pointerId,start:key?(current(id)[key]??(id===6?0:50)):0,fx:(e.clientX-r.left)/r.width,fy:(e.clientY-r.top)/r.height,scroll:box.scrollTop,panX:box.scrollLeft,left:tray.scrollLeft};
if(mode==='curve'){drag.bounds=e.target.getBoundingClientRect();drag.original=snapshot(current(0));drag.initial=transferTable(current(0));
 const g=drag.original.custom?.gate||0,mid=drag.initial[Math.round((g+N)/2)];
 drag.bend=clamp((drag.initial[N]-mid)/Math.max(1e-9,mid-drag.initial[g]),.012,1);if(current(0).pen)drag.samples=drag.initial.slice();e.preventDefault()}
el.setPointerCapture(e.pointerId)
});
root.addEventListener('pointermove',e=>{
const d=drag;if(!d||d.p!==e.pointerId)return;
const dx=e.clientX-d.x,dy=e.clientY-d.y;
if(!d.moved&&Math.hypot(dx,dy)<4)return;
if(d.mode==='curve'){
 if(!d.moved&&!d.samples){
  const r=d.bounds,px=(d.x-r.left)*120/r.width,py=(d.y-r.top)*107.65/r.height;
  const tip=6+108*(d.original.custom?.gate||0)/N;
  const ly=102-97*(1+(d.original.limitDb??0)/60);
  d.limitDrag=px>=99&&Math.abs(py-ly)<12&&Math.abs(dy)>=Math.abs(dx);
  d.gateDrag=py>=91&&px<=tip+11&&Math.abs(dx)>Math.abs(dy)
 }
 if(d.limitDrag){
  d.moved=true;
  const db=clamp(Math.round(((d.original.limitDb??0)-dy*60*107.65/(97*d.bounds.height))*2)/2,-60,0);
  current(0).limitDb=db===0?null:db;
  draw(0);return
 }
 if(d.gateDrag){d.moved=true;stretchGate(d,dx);return}

 if(d.samples){
 if(!d.moved)sketch(d,{clientX:d.x,clientY:d.y});
 for(const sample of e.getCoalescedEvents?.()||[])sketch(d,sample);
 sketch(d,e)
}else trace(d,e);
 d.moved=true;return
}
d.moved=true;
if(d.mode==='dial'){
let v=d.id===0&&d.key==='RATIO'?clamp(Math.round(d.start-dy*1.5),-100,100):d.id===6?clamp(Math.round(d.start-dy*48*211/(66*d.el.getBoundingClientRect().height)),-24,24):clamp(Math.round(d.start-dy*.75),0,100);
if(d.id===0&&d.key==='RATIO'&&Math.abs(v)<=1)v=0;
if(d.id===0&&d.key!=='RATIO'){
 const k=d.key,step={ATTACK:.1,RELEASE:1,THRESH:.1,MAKEUP:.1,KNEE:.1,MIX:1}[k]
 v=internal(k,Math.round((physical(k,d.start)-dy*({RELEASE:2,ATTACK:.15,THRESH:.25,MAKEUP:.12,KNEE:.12,MIX:.75}[k]))/step)*step)
}
if(current(d.id)[d.key]!==v){adjust(d.id,d.key,v);if(d.id===0&&current(0).custom&&["THRESH","RATIO","KNEE"].includes(d.key))delete current(0).custom.gateSource;draw(d.id)}
return
}
if(d.mode!=='move'){
if(d.el.parentNode===tray)tray.scrollLeft=d.left-dx;
else if(d.el.parentNode===deck){box.scrollTop=d.scroll-dy;box.scrollLeft=d.panX-dx}
return
}
if(!d.ghost){
d.ghost=d.el.cloneNode(true);d.ghost.className='ghost';document.body.append(d.ghost);d.el.style.opacity='.2'
}
let [x,y]=point(e),[,,,w,h]=catalog[d.id],r=deck.getBoundingClientRect();
let pos=over(box,e)&&nearest(d.id,x,y);
if(pos)[x,y]=pos;
d.ghost.style.cssText='left:'+(r.left+x*S)+'px;top:'+(r.top+y*S)+'px;width:'+w*S+'px;height:'+h*S+'px';
d.ghost.classList.toggle('invalid',!over(shelf,e)&&!pos)
});
function end(e){
if(!drag||drag.p!==e.pointerId)return;
const {mode,id,el,ghost,moved,act,key}=drag;
if(mode==='curve'){
 const st=current(0),d=drag;drag=null;
 if(d.samples&&e.type==='pointerup'&&(moved||Math.hypot(e.clientX-d.x,e.clientY-d.y)>4)){
 if(!moved)sketch(d,{clientX:d.x,clientY:d.y});
 sketch(d,e)
 }
 el.querySelector('.cursor').setAttribute('visibility','hidden');el.querySelector('.strokePreview').removeAttribute('d');
 if(moved||d.path){
 if(e.type==='pointerup'){st.previousShape=d.original;if(d.samples){finishSketch(st,d);draw(0)}persist()}else{Object.assign(st,d.original);draw(0)}
 }else if(e.type==='pointerup'&&!info.open)inspect(0);
 return
}
const pt=point(e);drag=null;
if(ghost){ghost.remove();el.style.opacity=''}
if(mode==='dial'){if(moved)persist();else if(id===0&&e.type==='pointerup'&&layout[0])editComp(key);return}
if(e.type!=='pointerup')return;
if(ghost){
const pos=over(box,e)&&nearest(id,...pt);
if(over(shelf,e))delete layout[id];
else if(pos)layout[id]=pos;
else hint.textContent='빈자리에 놓아 주세요';
save();paint();return
}
if(moved)return;
if(mode==='switch'){
if(id===0&&act?.startsWith('band')){if(layout[0])changeBand(+act.slice(-1));return}
if(!layout[id]&&['bypass','rec'].includes(act)){hint.textContent='보드에 올린 뒤 켜세요';return}
if(['rec','stop','clear','repeat','up','down','resetPitch','octDown','octUp'].includes(act)){action(id,act);return}
if(act==='tool')current(0).pen=!current(0).pen;
else if(act==='auto')state[id].auto=!state[id].auto;
else if(act==='hum')state[id].hum=state[id].hum===50?60:state[id].hum===60?0:50;
else if(act==='measure'){if(info.open)info.close();openList();window.rigEngine.command('measure');return}
else if(act==='reset'){current(0).previousShape=snapshot(current(0));Object.assign(current(0),snapshot({}))}
else if(act==='undo'){const st=current(0);if(st.previousShape){const current=snapshot(st);Object.assign(st,snapshot(st.previousShape));st.previousShape=current}}
else if(id===6&&['lowCut','highCut'].includes(act)){
 const steps=act==='lowCut'?Array.from({length:49},(_,i)=>20+i*10):[1000,2000,3000,4000,5000,6000,8000,10000,12000,16000,20000]
 const hz=steps.find(x=>x>(state[6][act]||0))||0
 if(hz)adjust(6,act,hz);else state[6][act]=0
}
else if(act==='flat')resetEQ();
else state[id].on=act==='stop'?false:!state[id].on;
draw(id);persist()
}else if(mode==='body'&&!info.open)inspect(id)
}
for(const t of ['pointerup','pointercancel','lostpointercapture'])root.addEventListener(t,end);
root.addEventListener('click',e=>{let el=e.target.closest('.unit');if(el&&!e.detail)inspect(+el.dataset.id)});
$('#prev').onclick=()=>tray.scrollBy(-tray.clientWidth*.72,0);$('#next').onclick=()=>tray.scrollBy(tray.clientWidth*.72,0);
const plain=b=>({version:1,layout:b.layout,state:b.state})
const initialBoard=structuredClone({version:1,layout,state})
function commitBoard(manual=false){
 try{
  const prior=JSON.parse(localStorage.getItem(doneKey))||initialBoard
  const board={version:1,layout,state,at:prior.at||0,history:prior.history||[]}
  if(manual){
   board.at=Date.now()
   board.history=[{before:board.at,at:prior.at||0,board:plain(prior)},...board.history].slice(0,30)
  }else if(JSON.stringify(plain(prior))!==JSON.stringify(plain(board))){
   if(prior.at)board.history=[{before:0,at:prior.at,board:plain(prior)},...board.history].slice(0,30)
   board.at=0
  }
  localStorage.setItem(doneKey,JSON.stringify(board))
  saveButton.textContent='저장됨';return true
 }catch{saveButton.textContent='저장 실패';return false}
}
const historyDialog=document.createElement('dialog')
historyDialog.id='saveHistory'
historyDialog.innerHTML='<header><strong>저장 이력</strong><button type="button">닫기</button></header><p>이 기기의 최근 30회 · 한국 시간<br>선택한 설정을 적용한 뒤 저장을 눌러야 유지됩니다.</p><section></section>'
document.body.append(historyDialog)
historyDialog.querySelector('button').onclick=()=>historyDialog.close()
const timeLabel=ms=>new Intl.DateTimeFormat('ko-KR',{year:'numeric',month:'long',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',hour12:true,timeZone:'Asia/Seoul'}).format(ms)
function showHistory(){
 const list=historyDialog.querySelector('section');list.replaceChildren()
 let data
 try{data=JSON.parse(localStorage.getItem(doneKey))}catch{}
 function item(title,b){
  const row=document.createElement('button'),desc=document.createElement('small')
  row.type='button';row.textContent=title
  desc.textContent=Object.keys(b.layout).filter(k=>b.state[k]?.on&&k!=='19').map(k=>catalog[k][0]).join(' · ')||'모든 발판 꺼짐'
  row.append(desc);list.append(row)
  row.onclick=()=>{
   if(working||window.rigEngine?.pending){alert('연결 또는 저장이 끝나면 다시 선택하세요.');return}
   if(window.rigEngine?.active){alert('소리가 갑자기 바뀌지 않도록 연주 연결을 중지하고 다시 선택하세요.');return}
   if(!validBoard(b))return alert('이 저장본을 불러올 수 없습니다.')
   if(!confirm(title+' 상태로 돌아갈까요? 저장하지 않은 조정은 사라집니다.'))return
   historyDialog.close();restoreBoard(structuredClone(plain(b)));changed()
   hint.textContent='이전 설정 적용 · 유지하려면 저장'
  }
 }
 if(!data)list.textContent='아직 저장한 기록이 없습니다.'
 else{
  item(data.at?timeLabel(data.at)+' · 마지막 저장':'현재 저장본',data)
  for(const h of data.history||[])item(h.before?timeLabel(h.before)+' 저장 직전':timeLabel(h.at)+' 저장본',h.board)
 }
 historyDialog.showModal()
}
let hold,held=false
saveButton.title='짧게 저장 · 0.8초 길게 눌러 저장 이력 보기'
saveButton.oncontextmenu=e=>e.preventDefault()
saveButton.onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0)return
 held=false;clearTimeout(hold);saveButton.setPointerCapture(e.pointerId)
 hold=setTimeout(()=>{held=true;showHistory()},800)
}
saveButton.onpointerup=saveButton.onpointercancel=saveButton.onlostpointercapture=e=>{if(e.isPrimary)clearTimeout(hold)}
saveButton.onclick=e=>{if(held&&e.detail){held=false;return}saveAndSync()}
saveButton.onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();showHistory()}}

function validBoard(b){
 if(!b||b.version!==1||!b.layout||!b.state||typeof b.layout!=='object'||typeof b.state!=='object'||Array.isArray(b.layout)||Array.isArray(b.state))return false;
 const prior=layout;layout={};
 try{
  for(const [k,p] of Object.entries(b.layout)){
   if(!Object.hasOwn(catalog,k)||!Array.isArray(catalog[k])||!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||!fits(+k,...p))return false;
   layout[k]=p
  }
  for(const [k,s] of Object.entries(b.state)){
   if(!Object.hasOwn(catalog,k)||!Array.isArray(catalog[k])||!s||typeof s!=='object'||Array.isArray(s))return false;
   if(k==='0'&&(s.band||s.parts)){
    if(![0,1,2,3].includes(s.band)||!Array.isArray(s.parts)||s.parts.length!==3||!Array.isArray(s.cross)||s.cross.length!==2||!s.cross.every(Number.isFinite)||s.cross[0]<20||s.cross[0]>10000||s.cross[1]<=s.cross[0]||s.cross[1]>20000)return false
    for(const a of s.parts){
     if(!a||catalog[0][7].split(' ').some(x=>!Number.isFinite(a[x])||a[x]>(100+1e-6)||a[x]<(x==='RATIO'?-100:0)))return false
     for(const q of [a,a.previousShape])if(q?.custom&&(!Array.isArray(q.custom.delta)||q.custom.delta.length!==65||!q.custom.delta.every(Number.isFinite)))return false
    }
   }
   for(const param of catalog[k][7].split(' '))if(param in s&&!Number.isFinite(s[param]))return false;
   for(const a of [s,s.previousShape])if(a?.custom){
    const c=a.custom;
    if(!Array.isArray(c.delta)||c.delta.length!==65||!c.delta.every(Number.isFinite)||!(Number.isInteger(c.gate)&&c.gate>=0&&c.gate<=64))return false;
    delete c.gateSource
   }
   if(s.limitDb!=null&&!Number.isFinite(s.limitDb))return false
  }
  return true
 }finally{layout=prior}
}
function restoreBoard(b){
 if(info.open)info.close();layout=b.layout;state=b.state;state[19]={...state[19],on:false};
 nodes.forEach((_,id)=>draw(id));setEdit(false);box.scrollTop=0
}
window.addEventListener('storage',e=>{
 if(window.rigEngine?.active||e.key!==doneKey||!e.newValue||drag||editing||info.open||dirty||editor.open||historyDialog.open)return;
 try{const next=JSON.parse(e.newValue);if(validBoard(next))restoreBoard(next)}catch{}
});
// 다른 앱의 저장소로는 사용자가 고른 보드 한 개만 전달한다.
$('#resetLayout20').onclick=()=>{
 if(!confirm('노브와 스위치 값은 그대로 두고 12개 기본 배치로 바꿀까요?'))return;
 layout=structuredClone(initial);paint();save();box.scrollTop=0
};
$('#exportBoard').onclick=()=>{
 const link=document.createElement('a');
 link.href=URL.createObjectURL(new Blob([JSON.stringify({version:1,layout,state})],{type:'application/json'}));
 link.download='sooho-pedalboard.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)
};
$('#importBoard').onclick=()=>$('#boardFile').click();
$('#boardFile').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;e.target.value='';
 try{
  if(file.size>250000)throw Error();
  const b=JSON.parse(await file.text());if(!validBoard(b))throw Error();
  if(!confirm('현재 배치와 설정을 이 파일로 바꿀까요?'))return;
  restoreBoard(b);changed()
 }catch{alert('페달보드 저장 파일을 확인해 주세요.')}
};
// 동일한 관리자/등록 기기 권한만 사용한다. 최초 접속에서 로컬 구판을 자동 업로드하지 않는다.
const serverButton=$('#boardSync'),syncDialog=$('#boardLink'),authField=$('#boardAuth');
const endpoint='https://sooho-sound.hotuni.workers.dev/pedalboard';
const authKey='sooho:20:owner',pendingKey=doneKey+':pending';
function credential(){try{return (localStorage.getItem(authKey)||localStorage.getItem('sooho.shKey')||localStorage.getItem('gpv.soundKey')||'').trim()}catch{return ''}}
let revision=null,dirty=false,working=false,session='',changes=0;
let pendingUpload=false;try{pendingUpload=!!saved?.at&&!!localStorage.getItem(pendingKey)}catch{}
function changed(){changes++;dirty=true;saveButton.textContent='저장 •'}
function status(s){serverButton.textContent=s}
async function exchange(token,body){
 const res=await fetch(endpoint,{method:body?'PUT':'GET',redirect:'error',cache:'no-store',credentials:'omit',
 headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},
 signal:AbortSignal.timeout(12000),body:body?JSON.stringify(body):undefined});
 if(!res.ok)throw Error(String(res.status));
 const r=await res.json();
 if(!Number.isSafeInteger(r.revision))throw Error('invalid');
 return r
}
function failed(e){
 status(e.message==='403'?'기기 연결':e.message==='409'?'새 저장본 확인':'다시 시도');
 if(e.message==='403'){authField.value='';$('#linkError').textContent='관리자 또는 등록 기기 인증이 필요합니다.';}
 else hint.textContent=e.message==='409'?'다른 기기에 새 저장본이 있습니다.':'기기에만 저장 · 연결을 확인하세요'
}
async function syncBoard(upload=false,manual=false,token=credential()){
 if(!token){status('기기 연결');if(manual)syncDialog.showModal();return}
 if(working)return;
 if(!upload&&!manual&&(window.rigEngine?.active||editing||drag||info.open||dirty||pendingUpload||historyDialog.open||editor.open)){if(dirty)status('새 저장본 확인');return}
 const serial=changes,prior=credential(),linking=token!==prior;
 working=true;serverButton.disabled=true;status('연결 중');
 try{
  if(session!==token){revision=null;session=token}
  if(!upload||revision===null){
   const remote=await exchange(token);
   if(prior!==credential())return;
   if(remote.board&&!validBoard(remote.board))throw Error('invalid');
   if(linking)localStorage.setItem(authKey,token);
   if(syncDialog.open)syncDialog.close();
   if(serial!==changes||drag||info.open||editor.open||historyDialog.open||(!manual&&!upload&&editing)){status('새 저장본 확인');return}
   if(window.rigEngine?.active&&!manual&&!upload)return;
   if(remote.board&&(remote.revision!==revision||manual&&dirty)){
    if(upload){
     if(!confirm('서버에 저장된 페달보드가 있습니다. 지금 이 기기의 설정으로 서버 저장본을 바꿀까요?')){status('새 저장본 확인');return}
    }else{
    if((dirty||editing||pendingUpload)&&!confirm('현재 기기의 변경 대신 서버에 저장된 보드를 불러올까요?')){status('새 저장본 확인');return}
    restoreBoard(remote.board);
    if(!commitBoard())throw Error('storage');
    dirty=false;pendingUpload=false;localStorage.removeItem(pendingKey)
    }
   }
   revision=remote.revision;
   if(!upload){status(revision?'연결됨':'첫 저장 필요');return}
  }
  const body={revision,board:plain(JSON.parse(localStorage.getItem(doneKey)))};
  if(!validBoard(body.board))throw Error('invalid');
  const result=await exchange(token,body);
  if(token!==credential())return;
  revision=result.revision;dirty=changes!==serial;
  pendingUpload=false;localStorage.removeItem(pendingKey);if(!dirty)saveButton.textContent='저장됨'
  status('연결됨')
 }catch(e){failed(e)}
 finally{working=false;serverButton.disabled=false}
}
function saveAndSync(){
 if(!commitBoard(true))return;
 setEdit(false);changes++;dirty=false;pendingUpload=!!credential();saveButton.textContent='기기 저장됨';
 if(credential())try{localStorage.setItem(pendingKey,'1')}catch{}
 if(working){status('저장 다시 누르기');return}
 syncBoard(true)
}
serverButton.onclick=()=>{if(serverButton.textContent==='기기 연결')syncDialog.showModal();else syncBoard(false,true)};
$('#boardConnect').onsubmit=e=>{
 e.preventDefault();const token=authField.value.trim();authField.value='';
 if(token){syncDialog.close();syncBoard(false,true,token)}
};
$('#boardCancel').onclick=()=>{authField.value='';syncDialog.close()};
window.addEventListener('pageshow',e=>{if(e.persisted)syncBoard()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncBoard()});
const host=window.frameElement?.rigHost
if(host){
 const back=$('#rig header a');back.textContent='‹ 악보로';back.onclick=e=>{e.preventDefault();host.close()}
}
function settings(){
 const fx=catalog.map((def,i)=>{
  const s=state[i],p={on:!!(layout[i]&&s.on)}
  if(i!==6)for(const k of def[7].split(' '))p[k]=clamp((s[k]??50)/100,0,1)
  return p
 })
 fx[0].table=transferTable(state[0]);fx[0].limitDb=state[0].limitDb
 if(state[0].band){
  fx[0].cross=state[0].cross
  fx[0].bands=state[0].parts.map(s=>({table:transferTable(s),cap:s.limitDb??0,a:(s.ATTACK??50)/100,r:(s.RELEASE??50)/100,g:(s.MAKEUP??50)/100,mix:(s.MIX??50)/100}))
 }
 fx[5].pitch=clamp(+state[5].pitch||0,-12,12)
 fx[4].repeat=!!state[4].repeat;fx[20].auto=!!state[20].auto
 fx[22].hum=[50,60].includes(state[22].hum)?state[22].hum:0
 fx[6].cuts=[state[6].lowCut||0,state[6].highCut||0]
 return {fx,bands:catalog[6][7].split(' ').map(k=>clamp(state[6][k]||0,-24,24))}
}
function action(id,act){
 const s=state[id]
 if(act==='rec'||act==='stop'||act==='clear'){
  if(!layout[id])return
  if(act==='clear'&&!confirm('루프를 지울까요?'))return
  if(!window.rigEngine.command(act))return
  s.on=act==='rec'
 }else if(act==='repeat')s.repeat=!s.repeat
 else if(act==='octDown'||act==='octUp'){s.pitch=act==='octDown'?-12:12;s.DRY=100;s.SUB=s.UP=0}
 else if(act==='resetPitch')s.pitch=0
 else s.pitch=clamp((s.pitch||0)+(act==='up'?1:-1),-12,12)
 if(id===5&&layout[id]&&act!=='resetPitch')s.on=true
 draw(id);persist()
}
function bassTrim(step){
 const s=state[21]
 if(!layout[21])return 'OUTPUT 페달을 보드에 올려 주세요.'
 if(!step){s.on=false}
 else if(!s.on){
  if(step<0)return 'OUTPUT 발판이 꺼져 있습니다.'
  s.LEVEL=50;s.BOOST=8;s.on=true
 }else{
  if(s.LEVEL===0)return 'OUTPUT의 LEVEL이 0입니다.'
  if(step>0&&s.BOOST>=100)return '부스트 최대 · 반주 볼륨을 낮춰 주세요.'
  s.BOOST=clamp((s.BOOST??0)+8*step,0,100)
 }
 draw(21);persist()
 return ''
}
function list(el){
 el.replaceChildren()
 catalog.forEach(([name,,,,,,,params],i)=>{
  const row=document.createElement('details'),title=document.createElement('summary'),s=state[i]
  row.append(title);el.append(row)
  const refresh=()=>title.textContent=(layout[i]?(s.on?'🟢 ':'○ '):'보관함 · ')+name+(i===4?(s.repeat?' · 반복':' · 감도'):i===20?(s.auto?' · 자동 제한':' · 수동'):i===22?' · HUM '+(s.hum||0):'')
  refresh()
  const key=(name,fn)=>{const b=document.createElement('button');b.textContent=name;b.onclick=()=>{fn();refresh()};row.append(b)}
  if(!layout[i]){
   key('보드에 올리기',()=>{const p=nearest(i,0,0,Infinity);if(!p)return alert('빈 공간이 부족합니다.');layout[i]=p;save();paint();list(el)})
   return
  }
  if(i===19)for(const a of ['rec','stop','clear'])key(a==='rec'?'녹음 · 재생 · 겹치기':a==='stop'?'정지':'삭제',()=>action(i,a))
  else key('발판',()=>{s.on=!s.on;draw(i);persist()})
  if(i===6){
   row.append(' ±24 dB · 조절하면 자동 ON · 발판으로 끄기')
   key('FLAT',()=>{resetEQ();draw(i);persist();row.querySelectorAll('input').forEach(x=>{x.value=x.min;x.nextElementSibling.textContent=x.dataset.cut?'OFF':'0 dB';if(!x.dataset.cut)x.value=0})})
  }
  if(i===19)row.append(' 최대 60초 · 본체 시간 표시를 누르면 삭제')
  if(i===5)row.append(' 피치 단독 사용은 DRY 100, SUB 0, UP 0')
  if(i===4||i===20||i===22)key(i===4?'반복 / 감도':i===20?'자동 리미터':'험 필터',()=>{
   if(i===4)s.repeat=!s.repeat
   if(i===20)s.auto=!s.auto
   if(i===22)s.hum=s.hum===50?60:s.hum===60?0:50
   draw(i);persist()
  })
  if(i===0){controls(row);return}
  for(const k of params.split(' ').concat(i===5?['pitch']:[])){
   const label=document.createElement('label'),slider=document.createElement('input'),val=document.createElement('output')
   slider.type='range';slider.min=i===6?-24:k==='pitch'?-12:k==='RATIO'?-100:0;slider.max=i===6?24:k==='pitch'?12:100
   val.textContent=slider.value=s[k]??(i===6||k==='pitch'?0:50)
   slider.oninput=()=>{adjust(i,k,Number(slider.value));val.textContent=s[k];draw(i);refresh();persist()}
 
   if(i===6){
    const db=()=>{val.textContent=(+slider.value>0?'+':'')+slider.value+' dB'}
    db();slider.addEventListener('input',db)
   }
   label.append(k,slider,val);row.append(label)
  }
  if(i===6)for(const [k,name,min,max,step] of [['lowCut','로우컷',20,500,10],['highCut','하이컷',1000,20000,100]]){
   const label=document.createElement('label'),x=document.createElement('input'),out=document.createElement('output')
   Object.assign(x,{type:'range',min:min-step,max,step,value:s[k]||min-step})
   x.dataset.cut=k
   const display=()=>out.textContent=s[k]?s[k]+' Hz':'OFF'
   x.oninput=()=>{if(+x.value<min)s[k]=0;else adjust(i,k,+x.value);display();draw(i);refresh();persist()}
   display();label.append(name,x,out);row.append(label)
  }
 })
}
let loopText='READY'
function meterStatus(d){
 loopText=({idle:'READY',record:'REC',play:'PLAY',dub:'DUB',stop:'STOP'})[d.mode]+' '+Math.floor(d.len)+'s'
 for(const el of [nodes[19],selected===19&&$('#closeup')])if(el){
  el.querySelector('.key-clear').textContent=loopText
  el.classList.toggle('lit',['record','play','dub'].includes(d.mode))
 }
 for(const id of [0,22])for(const el of [nodes[id],selected===id&&$('#closeup')])if(el){
  for(const r of el.querySelectorAll('[data-meter]')){
   const i=+r.dataset.meter,val=i===2?d.gr:i?(id?d.output:d.co):(id?d.input:d.ci)
   r.setAttribute('fill',val>+r.dataset.min?(i===2?'#ffbd41':'#4ae2cd'):'#1b373b')
  }
 }
}
for(const [i,st] of Object.entries(state))if(!layout[i])st.on=false;state[19].on=false
window.rigEngine=window.createRigAudio?.({settings,list,bassTrim,timingMode,status:meterStatus,keys:catalog.map(d=>d[7].split(" ")),names:catalog.map(d=>d[0]),host})
meterStatus({mode:'idle',len:0})

window.addEventListener('resize',resize);setEdit(false);syncBoard();
})();
