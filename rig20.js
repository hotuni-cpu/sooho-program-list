// 20번 전용. 시각 배치는 신호 순서 및 음향 프리셋과 독립. 각 부품은 data-param/action으로 연결한다.
(()=>{
const $=s=>document.querySelector(s),panel=$('#pedalBoard');
if(!panel)return;
const openList=()=>{panel.querySelector('.pbModes button:nth-child(2)').click();$('#btnPedal').click()};
panel.querySelector('.pbModes select').hidden=true;
if(panel.dataset.phone==='yes'){openList();return}
const catalog=[
['COMPRESSOR','DIGITAL • PEAK / RMS','ATOM',224,252,'36404b','111923','THRESH RATIO ATTACK RELEASE KNEE MAKEUP MIX'],
['OVERDRIVE','WARM SATURATION','AURELL',184,224,'edc789','572518','DRIVE TONE MIX'],
['DISTORTION','HIGH GAIN','SIX',182,246,'d81120','14171b','GAIN TONE LEVEL BASS MID TREBLE'],
['CHORUS','LUSH MODULATION','VYLMORA',190,236,'53188a','151243','DEPTH RATE DELAY MIX'],
['ENVELOPE FILTER','AUTO WAH','GROOVIK',192,216,'c1dc22','ff6900','SENS Q DECAY RATE MIX'],
['OCTAVE','PITCH SHIFT ±12','SELKOR',168,240,'102441','fff1bc','DRY SUB UP'],
['GRAPHIC EQ','10 BAND ±12 dB','ORVEN',310,208,'c5c6c4','111111','31.25 62.5 125 250 500 1k 2k 4k 8k 16k'],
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
['MASTER','DRY / WET • OUTPUT','MIXVA',226,185,'1b3838','bbc2c2','DRY WET TONE OUTPUT BOOST']
];
const many=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
function device(id){
const [title,sub,brand,w,h,c,k,params]=catalog[id],m=w/2,b=h-31,ink=[1,4,6,8,10,12,13,14,15,16].includes(id)?'#211b18':id===5||id===11||id===9?'#ffdf92':'#fff9eb';
const font=[1,5,9,10,12,13].includes(id)?'Georgia':'Arial';
const txt=(x,y,t,z=10,extra='')=>`<text x="${x}" y="${y}" font-size="${z}" ${extra}>${t}</text>`;
const path=(d,f=ink,a='')=>`<path d="${d}" fill="${f}" ${a}/>`;
const rect=(x,y,u,v,r,f,a='')=>`<rect x="${x}" y="${y}" width="${u}" height="${v}" rx="${r}" fill="${f}" ${a}/>`;
const circ=(x,y,r,f,a='')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${a}/>`;
const rot=(x,y,d)=>`transform="rotate(${d} ${x} ${y})"`;
const col='#'+c,metal='url(#steel)',gold='url(#gold)',dark='#14151a';
const outline=({2:'M17 3H165L179 18V228L165 243H17L3 228V18Z',5:'M28 3H140V18H154V35H165V237H3V35H14V18H28Z',7:'M51 3H155L203 100L155 197H51L3 100Z',15:'M32 3H180L209 56V138L174 199H38L3 138V56Z'})[id];
const shell=f=>outline?path(outline,f):rect(3,3,w-6,h-6,[12,14].includes(id)?110:([4,9,16].includes(id)?26:10),f);
let art='',label='',knobs='',buttons='';
const pad=(x,y,u,v,t,a=t)=>rect(x-u/2,y-v/2,u,v,3,dark,`data-action="${a}"`)+txt(x,y+3,t,9,'fill="white"');
if(id===0){
art=rect(13,41,w-26,65,6,'#06151b','data-action="curve"')+many(10,i=>rect(23+i*12,46,1,54,0,'#1c4147'))+many(6,i=>rect(22,48+10*i,110,1,0,'#1c4147'))+path('M22 99L85 61Q95 55 130 52','none','stroke="#52ffc9" stroke-width="2"')+many(3,i=>txt(152+i*18,55,['IN','OUT','GR'][i],8)+many(10,j=>rect(146+18*i,96-4*j,11,3,0,j<7-i?(i===2?'#ffae34':'#30e7cd'):'#213234')))+txt(29,b+1,'ATOM',9,rot(29,b,-90))+pad(w-35,b,39,18,'A/B')
}
if(id===1)art=rect(4,4,18,h-8,5,'url(#wood)')+rect(w-22,4,18,h-8,5,'url(#wood)')+circ(m,131,21,'#c16836')+path('M23 118Q55 104 84 131Q105 112 154 113L129 120L141 119L102 135L116 139L99 140L65 154L81 137L44 118L58 126Z','#462b1f')+many(7,i=>path('M24 '+(154+i*3)+'l35 -12 41 13 27 -8 32 7','none','stroke="#814419" stroke-width=".6"'))+txt(134,b+6,'Aurell',10,'font-style="italic"');
if(id===2)art=rect(10,h-66,w-20,58,6,'#101011','data-action="bypass"')+many(8,i=>rect(16,h-62+i*6,w-32,2,1,'#333438'))+txt(m,h-26,'SIX',29,'font-style="italic" fill="#727373"');
if(id===3)art=rect(3,3,184,230,10,'url(#nebula)')+many(52,i=>circ(9+(i*71)%172,42+(i*123)%183,i%3*.37+.12,'#ffffff75'))+many(22,i=>path('M'+(22+i*2)+' 133 Q'+(40-i*3)+' '+(208-i*2)+' 97 '+(154+i)+'T190 '+(120+i*3),'none',`stroke="hsl(${173+i*6} 100% 79%)" stroke-width=".95" opacity=".78"`))+path('M13 137C17 94 68 93 76 130Q65 142 13 137','url(#jelly)','stroke="#f3dfff"')+many(8,i=>path('M43 108Q'+(10+i*9)+' 113 '+(16+i*8)+' 136','none','stroke="#fafcff" stroke-width=".7"'));
if(id===4)art=many(3,i=>path('M4 '+(147+i*9)+'H53Q70 '+(147+i*9)+' 71 '+(156+i*9)+'T90 '+(165+i*9)+'H188','none','stroke-width="9" stroke="'+['#893026','#ff7300','#ffdc71'][i]+'"'))+txt(21,111,'GROOVIK',9,rot(21,107,-90));
if(id===5)art=many(3,j=>path('M'+(10+j*5)+' 51V232H'+(158-j*5)+'V51','none','stroke="#dfa947" stroke-width=".75"'))+many(5,i=>circ(32+i*26,127,11,gold)+(i===2?txt(m,131,'S',13,'fill="#251d16"'):circ(32+i*26+(i-2)*4,126,10,col)))+pad(m,162,88,26,'−  0 ST  +','pitch')+pad(m,185,42,14,'RESET');
if(id===6)art=rect(11,44,w-22,108,6,dark)+many(3,i=>txt(22,59+i*35,['+12','0','−12'][i],7,'fill="white"'))+txt(51,b+3,'Orven',16,'font-style="italic"')+pad(w-48,b,48,21,'FLAT');
if(id===7)art=path('M81 112L103 123L125 112L117 140L103 149L89 140Z')+circ(96,130,6,dark)+circ(110,130,6,dark)+circ(96,130,2,'white')+circ(110,130,2,'white');
if(id===8)art=many(14,i=>rect(3,33+11*i,8,6,2,'url(#finish)')+rect(w-11,33+11*i,8,6,2,'url(#finish)'))+many(3,i=>path('M'+(12+7*i)+' 200l5 -9h5l-5 9Z'));
if(id===9)art=many(32,i=>rect(m-1,40,2,12,1,gold,rot(m,80,i*11.25)))+txt(115,117,'ORevin',10,rot(115,117,-90));
if(id===10)art=many(4,i=>path('M4 '+(155+i*14)+'l35 -26 27 16 31 -23 63 34V223H4Z',['#cddfe0','#97babe','#659291','#356260'][i]))+many(21,i=>path('M'+(13+i*6.9)+' '+(211-i%4*8)+'l-7 13h3l-6 11h20l-6 -11h3Z','#183f36', 'transform="translate(0 -22)"'));
if(id===11)art=path('M60 48H163V104H60Z','none','stroke="#905e3a" stroke-width="3"')+many(2,i=>{let x=60+i*103;return circ(x,76,34,'#6d391e')+circ(x,76,31,gold)+many(3,j=>rect(x-6,51,12,15,5,dark,rot(x,76,j*120)))+circ(x,76,5,metal)})+txt(36,185,'Relova',12,'fill="#fbd587" font-style="italic"');
if(id===12)art='<g transform="translate(0 6)">'+path('M48 143L57 119L81 116Q104 92 124 111L145 114L140 109Q161 117 149 124L156 139L145 143L137 135L127 153L117 146L115 131L86 138L75 152L68 150L70 131Z')+circ(143,125,1.4,'orange')+'</g>';
if(id===13)art=rect(9,111,w-18,63,7,'url(#mesh)')+txt(201,151,'Hartwyn',15,'fill="#ffdc90" font-style="italic" '+rot(201,151,-10));
if(id===14)art=many(45,i=>path('M83 109Q125 112 145 72','none','stroke="#ffd7a6" stroke-width=".85" '+rot(83,109,i*8)))+txt(47,146,'CIRVANE',9);
if(id===15)art=many(10,i=>circ(i<5?12:w-12,63+i%5*18,2,metal))+path('M106 108L112 125L174 139L113 134L121 150L106 144L91 150L99 134L38 139L100 125Z','#183249');
if(id===16)art=many(3,i=>rect(6,148+i*8,29,4,1,metal))+rect(6,6,w-12,116,20,'#fff0cb')+txt(141,161,'Pulsivia',11,'font-style="italic"')+pad(m,115,51,15,'∿  /  ⊓','wave');
if(id===17)art=many(16,i=>path('M4 '+(111+i*3)+'q32 24 67 -1t65 -3','none','stroke="#d681ec" stroke-width="1.3"'))+txt(17,163,'WAVORA',10,rot(17,163,-90));
if(id===18)art=many(10,i=>rect(16+i*10,111,9,35,1,'ivory'))+many(9,i=>[2,6].includes(i)?'':rect(22+i*10,111,6,20,1,dark))+rect(123,111,80,35,2,dark)+path('M125 128q9 -25 19 0t19 0t19 0t19 0','none','stroke="cyan" stroke-width="2"')+txt(217,132,'SYNORIQ',9,rot(217,127,-90));
if(id===19)art=many(24,i=>rect(m-2,43,4,8,1,i<14?'#ff5742':'#481319',rot(m,81,-144+i*12)))+txt(37,81,'DUBRIN',10)+pad(181,70,41,15,'UNDO')+pad(181,90,41,15,'CLEAR')+txt(49,174,'REC / PLAY / DUB',8)+txt(171,174,'STOP',9);
if(id===20)art=many(2,i=>many(15,j=>rect(18+j*13,111+10*i,11,6,1,j>11?'#f49953':'#49d8ab')))+txt(42,157,'MIXVA',12);

const names=params.split(' '),n=names.length,cols=[4,3,3,4,3,3,10,2,2,1,3,3,3,5,2,4,2,1,4,1,5][id];
const start=[127,76,64,71,68,75,0,81,70,80,75,132,76,71,87,74,76,75,74,82,74][id],radius=[16,17,16,17,14,17,0,18,17,28,17,16,18,16,21,17,20,19,18,25,16][id];
knobs=many(n,i=>{
const row=Math.floor(i/cols),count=Math.min(cols,n-row*cols),r=radius;
let x=m+((i%cols)-(count-1)/2)*(w-([1,4,7,12].includes(id)?46:16))/count,y=start+row*(id===0?47:54);
if(id===17)x+=row?22:-22;
if(id===4)x+=10;
if(id===6){x=43+i*26;return '<g data-param="'+names[i]+'">'+rect(x-2,54,4,75,2,'black')+many(7,j=>rect(x-10,55+j*12,5,1,0,'#ddd'))+rect(x-9,84,18,14,2,metal)+rect(x-9,87,18,8,1,dark)+rect(x-9,90,18,3,0,'#99ff22')+txt(x,144,names[i],9,'fill="white"')+'</g>'}
let color=id===18?['#bf64f7','#00cadd','#ffc721','#f43a77'][i]:'#'+k;
return `<g data-param="${names[i]}">`+many(13,j=>rect(x-.6,y-r-5,1.2,3,0,ink,rot(x,y,-132+j*22)))+circ(x+1,y+3,r+1,'#0008')+circ(x,y,r,[0,3,8,9,11,15,17].includes(id)?metal:dark)+circ(x,y,r-1.2,color)+circ(x,y,r-1,'url(#dial)')+many(32,j=>rect(x-.42,y-r+.7,.84,2.2,.2,'#ffffff65',rot(x,y,j*11.25)))+circ(x,y,r-3,'none','stroke="#0006" stroke-width=".9"')+rect(x-1.4,y-r,2.8,r*.76,1,[5,8,10,13,15,17,19,20].includes(id)?'#141718':'white',rot(x,y,(i%3-1)*32))+txt(x,y+r+12,names[i],id===0?7.4:9)+'</g>'
});
const foot=(x,y,action)=>'<g data-action="'+action+'">'+circ(x+1,y+3,17,'#0007')+circ(x,y,17,metal)+circ(x,y,14,dark)+circ(x,y,12,metal)+circ(x,y,10,'#3e3b38')+circ(x,y,9.5,'url(#steel)',rot(x,y,72))+circ(x,y,8,'none','stroke="#fff9"')+'</g>';
if(id!==2)buttons=id===19?foot(49,140,'rec')+foot(171,140,'stop'):foot(m,b,'bypass');
let lamp=id===5?[m+32,b]:id===2?[m,h-73]:id===19?[m,147]:[m+23,b-9];
if([7,12,14].includes(id))lamp=[m+23,b];

const titleSize=id===1?17:id===0?21:Math.min([12,14].includes(id)?25:23,(w-([5,7,12,14,15].includes(id)?65:26))/(title.length*.68));
return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${brand} ${title}" font-family="Arial" text-anchor="middle" font-weight="bold" fill="${ink}">`+'<defs><clipPath id="cut'+id+'">'+shell('white')+'</clipPath></defs><g clip-path="url(#cut'+id+')">'+shell(col)+shell('url(#finish)')+art+shell([0,1,6,8,11,15,20].includes(id)?'url(#brushed)':'url(#speck)')+'<g stroke="#fff" stroke-opacity=".38" stroke-width="4">'+shell('none')+'</g><g stroke="#100d13" stroke-opacity=".65" stroke-width="2">'+shell('none')+'</g></g>'+txt(m,[12,14].includes(id)?35:26,title,titleSize,'font-family="'+font+'"'+(id===2||id===18?' font-style="italic"':''))+txt(m,[12,14].includes(id)?47:38,sub,[7,8,14].includes(id)?7.5:9,'letter-spacing=".8"')+knobs+buttons+'<g data-action="led">'+circ(...lamp,11,'url(#halo)')+circ(...lamp,6,metal)+circ(...lamp,4,'#151717')+circ(...lamp,3,['#6cfad4','#ffaf14','#ff5125','#47dfff'][id%4])+'</g>'+([5,7,12,14,15].includes(id)?'':many(4,i=>{let offset=[4,9,16].includes(id)?15:12,x=i%2?w-offset:offset,y=i>1?h-offset:offset;return circ(x,y,3.7,metal)+rect(x-2.5,y-.7,5,1.4,0,dark,rot(x,y,45))}))+'</svg>'
}
// 목록에서 옛 외형으로 돌아가면 사용자가 정한 위치가 사라져 보인다. 20번에서는 기존 음향 목록만 재사용한다.
const modes=panel.querySelector('.pbModes'),back=modes.firstElementChild;
back.onclick=()=>panel.close();back.title='내 페달보드로 돌아가기';
const root=$('#rig'),deck=$('#deck'),tray=$('#tray'),box=$('#well'),shelf=$('#shelf'),edit=$('#edit'),hint=$('#hint');
root.hidden=false;document.querySelector('main').hidden=true;
let W=1080,H=540,S=1,editing=true,drag=null,selected=null;
const key='sooho:20:visual-layout:v1',initial={0:[36,12],1:[301,26],3:[530,23],6:[727,33],10:[630,280],11:[322,288]};
let layout;
try{layout=JSON.parse(localStorage.getItem(key))}catch{}
if(!layout||typeof layout!=='object'||Array.isArray(layout))layout=initial;
H=1350;
// 손상된 좌표나 구판의 중복 항목은 보관함으로 돌리고 나머지 빈칸은 그대로 둔다.
const restored=layout;layout={};
const nodes=catalog.map(([title,,brand,w,h],id)=>{
const el=document.createElement('button');el.className='unit';el.dataset.id=id;el.setAttribute("aria-label",title+" · "+brand);el.title=brand+' · '+title;el.innerHTML=device(id);el.style.width=w+'px';el.style.height=h+'px';return el});
nodes.forEach((_,i)=>{const p=restored[i];if(Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&fits(i,...p))layout[i]=p});
function save(){try{localStorage.setItem(key,JSON.stringify(layout))}catch{hint.textContent='이 기기에서 저장할 수 없습니다'}}
function fits(id,x,y){
const [,,,w,h]=catalog[id];
return x>=0&&y>=0&&x+w<=W&&y+h<=H&&nodes.every((el,j)=>{
if(j===id||!layout[j])return true;
const [a,b]=layout[j];return x+w<=a||x>=a+catalog[j][3]||y+h<=b||y>=b+catalog[j][4]})
}
// 수동 배치의 빈 공간도 저장한다. 기기 회전 시에는 좌표를 재정렬하지 않고 보기 배율만 변경한다.
function resize(){
// 세로 화면에서는 아래쪽 빈 레일도 사용한다. 회전 뒤에는 맨 아래 기기까지 보여 준다.
H=Math.max(540,box.clientHeight>box.clientWidth?Math.min(1350,Math.floor(W*box.clientHeight/Math.max(box.clientWidth,1))):540,...nodes.map((_,i)=>layout[i]?layout[i][1]+catalog[i][4]:0));
deck.style.height=H+'px';
S=Math.min(box.clientWidth/W,box.clientHeight/H);

deck.style.transform='scale('+S+')';deck.style.left=Math.max(0,(box.clientWidth-W*S)/2)+'px';deck.style.top=Math.max(0,(box.clientHeight-H*S)/2)+'px';

}
function paint(){
nodes.forEach((el,i)=>{
const p=layout[i];el.classList.toggle('picked',selected===i);
if(p){deck.append(el);el.style.cssText='left:'+p[0]+'px;top:'+p[1]+'px;width:'+catalog[i][3]+'px;height:'+catalog[i][4]+'px'}
else{let r=127/catalog[i][4];el.style.cssText='width:'+catalog[i][3]*r+'px;height:127px';tray.append(el)}
});$('#count').textContent=tray.childElementCount;resize()
}
function setEdit(v){editing=v;root.classList.toggle('editing',v);edit.textContent=v?'완료':'Edit · 편집';shelf.hidden=!v;hint.textContent=v?'끌어서 배치 · 탭하면 확대':'디자인 미리보기';selected=null;paint()}
edit.onclick=()=>setEdit(!editing);
$('#list').onclick=openList;
$('#expand').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();
const info=$('#inspect');
function inspect(id){
selected=id;$('#closeup').innerHTML=nodes[id].innerHTML.replaceAll('cut'+id,'large'+id);
const act=$('#place');act.textContent=layout[id]?'보관함으로 내리기':'보드에 올리기';act.hidden=!editing;
act.onclick=()=>{
if(layout[id])delete layout[id];else{
let done=false;
for(let y=0;y<=H&&!done;y+=4)for(let x=0;x<=W;x+=4)if(fits(id,x,y)){layout[id]=[x,y];done=true;break}
if(!done){act.textContent='빈 공간이 부족합니다';return}
}
info.close();save();paint()
};info.showModal()
}
$('#dismiss').onclick=()=>info.close();
info.onclose=()=>{selected=null};
function point(e){let r=deck.getBoundingClientRect(),[,,,w,h]=catalog[drag.id];return [Math.round((e.clientX-r.left)/S-drag.fx*w),Math.round((e.clientY-r.top)/S-drag.fy*h)]}
function over(el,e){let r=el.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom}
root.addEventListener('pointerdown',e=>{
let el=e.target.closest('.unit');if(!el||drag||e.button!==0||!editing)return;
let r=el.getBoundingClientRect();drag={el,id:+el.dataset.id,x:e.clientX,y:e.clientY,fx:(e.clientX-r.left)/r.width,fy:(e.clientY-r.top)/r.height,p:e.pointerId};el.setPointerCapture(e.pointerId)
});
root.addEventListener('pointermove',e=>{
if(!drag||drag.p!==e.pointerId)return;
let d=drag;
if(d.el.parentNode===tray&&!d.ghost&&(d.scroll||Math.abs(e.clientX-d.x)>Math.max(6,Math.abs(e.clientY-d.y)*1.5))){
d.scroll=true;tray.scrollLeft-=e.clientX-d.x;d.x=e.clientX;return
}
if(!d.ghost){
if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<5)return;
d.ghost=d.el.cloneNode(true);d.ghost.className='ghost';document.body.append(d.ghost);d.el.style.opacity='.2'
}
let [x,y]=point(e),[,,,w,h]=catalog[d.id],r=deck.getBoundingClientRect();
d.ghost.style.cssText='left:'+(r.left+x*S)+'px;top:'+(r.top+y*S)+'px;width:'+w*S+'px;height:'+h*S+'px';
d.ghost.classList.toggle('invalid',!over(shelf,e)&&(!over(box,e)||!fits(d.id,x,y)))
});
function end(e){
if(!drag||drag.p!==e.pointerId)return;
const {id,el,ghost}=drag;
if(ghost){
const [x,y]=point(e);ghost.remove();el.style.opacity='';
if(e.type==='pointerup'){
if(over(shelf,e))delete layout[id];
else if(over(box,e)&&fits(id,x,y))layout[id]=[x,y];
else hint.textContent='빈자리에 놓아 주세요';
save();paint()
}}
const tap=!drag.scroll&&!ghost&&e.type==='pointerup';drag=null;if(tap)inspect(id)
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])root.addEventListener(type,end);
root.addEventListener('click',e=>{let el=e.target.closest('.unit');if(el&&(!e.detail||!editing))inspect(+el.dataset.id)});

$('#prev').onclick=()=>tray.scrollBy(-tray.clientWidth*.72,0);$('#next').onclick=()=>tray.scrollBy(tray.clientWidth*.72,0);
window.addEventListener('resize',resize);setEdit(true);
})();
