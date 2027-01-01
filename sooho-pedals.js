window.soohoPedals=function({toast,REC={},recUI=()=>{},recStop=()=>{},standalone=false}){
        const $=id=>document.getElementById(id);
        const styles=document.createElement('style');
        styles.textContent=`#btnPedal,#fxPower{background:rgba(255,255,255,.85)!important;color:#172d3a!important;transition:none}
#btnPedal.fxOn,#fxPower[aria-pressed="true"]{background:#17684c!important;color:white!important}
#pedalBoard{width:min(610px,95vw);max-height:90dvh;border:1px solid #c7d1c9;border-radius:14px;background:#f6f8f5;color:#183229;padding:0;overflow:auto;font:14px/1.5 system-ui}
#pedalBoard::backdrop{background:#12241e66}
#pedalBoard header,#pedalBoard .fxLine{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
#pedalBoard header{position:sticky;top:0;background:white;padding:6px 14px;border-bottom:1px solid #d7e0db;z-index:1}
#pedalBoard section{padding:14px}
#pedalBoard select{padding:6px;border:1px solid #b5c6bc;border-radius:7px}
#pedalBoard .fxMix{margin-top:10px;--fx:#146752}
#pedalBoard #fxLimit[aria-pressed=true]{background:#146752;color:white}
#pedalBoard #fxLibrary{background:linear-gradient(125deg,#e1f2ea,#f5f9ed);padding:10px;border-radius:10px;border:1px solid #c5dfd1}
#fxLibrary small{margin:0;color:#356753}
#fxLibrary input,#fxLibrary select{border:1px solid #aacbb9;border-radius:7px;background:white;min-width:0}
#fxLibrary #fxTone{font-size:14px;font-weight:650;color:#174e40;padding:9px}
#pedalBoard .fxRack{display:grid;grid-template-columns:minmax(0,1fr);gap:9px;margin:12px 0}
#fxEngine{margin-top:10px;border:1px solid #b6ccc1;border-radius:10px;background:#f0f7f3;padding:10px 12px}
#fxEngine select{max-width:100%}
#fxModel{width:100%;margin-top:8px}
#pedalBoard [hidden]{display:none!important}
#pedalBoard .fxNoise{margin-top:10px;--fx:#23655a}
#fxLevels label{display:grid;grid-template-columns:36px 1fr 94px;align-items:center;font-size:13px;font-variant-numeric:tabular-nums}
#fxLevels span{text-align:right}
#fxLevels meter{width:100%}
#fxLevels{margin:6px 0}
#fxApply[hidden]{display:none}
#fxDetect{font-size:12px;font-weight:600}
#fxDetect.overload{background:#ffe2d9;color:#912409;padding:4px 8px;border-radius:5px}
#fxLevels.overload label:first-child{color:#ac2409;font-weight:bold}
#pedalBoard .fxNoise,#pedalBoard article,#pedalBoard .fxMix{background:white;border:1px solid #d8e0db;border-left:4px solid var(--fx,#17684c);border-radius:10px;padding:6px 12px 8px;min-width:0}
#pedalBoard article>button,#pedalBoard .fxMix strong{display:flex;align-items:center;justify-content:space-between;width:100%;min-height:32px;border:none;background:transparent;color:#213c32;font:700 15px system-ui;padding:0}
#pedalBoard article>button{cursor:pointer}
#pedalBoard article>button:after{content:'';font:700 12px system-ui;border-radius:16px;padding:4px 14px;background:#edf0ef;color:#58645d}
#pedalBoard article>button[aria-pressed=true]{color:var(--fx)}
#pedalBoard article>button[aria-pressed=true]:after{content:'';color:white;background:var(--fx)}
#pedalBoard :is(article,.fxMix,#fxThreshold,#fxEngine) label{display:grid;grid-template-columns:80px minmax(0,1fr) 64px;align-items:center;gap:8px;font-size:13px;padding:3px 0}
#pedalBoard output{grid-column:3;grid-row:1;text-align:right;font-weight:650;font-variant-numeric:tabular-nums}
#pedalBoard .pm-wrap{width:100%;gap:9px}
#pedalBoard .pm-btn{flex:none;width:32px;height:32px}
#pedalBoard input[type=range]{width:100%;margin:0;accent-color:var(--fx,#17684c)}
#pedalBoard [role=status]{margin:8px 0;color:#465949}
#pedalBoard small{display:block;margin-top:8px}
#pedalBoard details{margin-bottom:8px}
#pedalBoard summary{cursor:pointer;font-weight:bold}
@media(max-width:520px){
 #pedalBoard :is(article,.fxMix,#fxThreshold,#fxEngine) label{grid-template-columns:1fr auto;gap:2px}
 #pedalBoard output{grid-column:2}
 #pedalBoard .pm-wrap,#pedalBoard label>input[type=range]{grid-column:1/-1}
 #pedalBoard section{padding:9px}
}
#pedalBoard *{box-sizing:border-box}
#pedalBoard header{z-index:5;gap:5px}
#pedalBoard .pbModes{display:flex;gap:3px;align-items:center}
#pedalBoard .pbModes button,#pedalBoard .pbModes select{font:600 13px system-ui;background:#eff3f2;border:1px solid #c6d1ce;color:#203e38;padding:6px 11px;min-height:38px;border-radius:8px}
#pedalBoard .pbModes button[aria-pressed=true]{background:#16483d;color:white}
#pedalBoard .pbDial,#pedalBoard .pbFoot,#pedalBoard .pbStamp{display:none}
#pedalBoard[data-view=pedals]{width:min(1150px,97vw);background:#f2f4f1}
#pedalBoard[data-view=pedals] .fxRack{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,225px),1fr));gap:18px;padding:18px;border-radius:15px;background:repeating-linear-gradient(0deg,#161a20 0 2px,#20262e 2px 5px);box-shadow:inset 0 3px 9px #0008}
#pedalBoard[data-view=pedals] article{--metal:var(--fx);--ink:#fff;position:relative;color:var(--ink);background:linear-gradient(105deg,#fff3,transparent 50%,#0002),var(--metal);border:1px solid #0008;box-shadow:inset 0 2px 2px #fffa,inset 0 -5px #0004,0 5px 5px #000b;border-radius:14px;padding:12px 11px 80px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;align-content:start}
#pedalBoard[data-view=pedals][data-skin=black] article{--metal:#20232a;box-shadow:inset 0 5px var(--fx),0 5px 6px #000c;border-radius:6px}
#pedalBoard[data-view=pedals][data-skin=ivory] article{--metal:#f1e6c9;--ink:#342e23;border-radius:26px;border:3px double var(--fx)}
#pedalBoard[data-view=pedals] .pbStamp{display:flex;align-items:center;gap:8px;grid-column:1/-1;justify-content:space-between}
.pbStamp svg{width:78px;height:20px}
.pbStamp:before,.pbStamp:after{content:"";border-radius:50%;width:8px;height:8px;background:linear-gradient(45deg,#adb0af 40%,#323635 41% 55%,#ddd 56%);box-shadow:0 1px 2px #000}
#pedalBoard[data-view=pedals] article>button{position:static;overflow:visible;color:inherit;grid-column:1/-1;justify-content:center;font-size:15px;touch-action:manipulation}
#pedalBoard[data-view=pedals] article>button:after{position:absolute;bottom:29px;left:12px;color:inherit;background:#0002;padding:3px 8px}
#pedalBoard[data-view=pedals] article>button[aria-pressed=true]:after{background:#15211d;color:#80ffae;box-shadow:0 0 9px #57f795}
#pedalBoard[data-view=pedals] .pbFoot{display:grid;place-items:center;position:absolute;bottom:10px;left:50%;transform:translateX(-50%);width:64px;height:64px;border-radius:50%;background:repeating-conic-gradient(#aaa,#f9fafb 12%,#888 25%);border:3px solid #262429;box-shadow:0 4px 4px #0009}
.pbFoot:before{content:"";width:66%;height:66%;border-radius:50%;background:linear-gradient(120deg,#ddd,#fff 33%,#81868b);box-shadow:0 3px 0 #555,0 4px 6px #000b,inset 0 0 3px white}
#pedalBoard button:active .pbFoot:before{transform:translateY(3px)}
#pedalBoard[data-view=pedals] article small,#pedalBoard[data-view=pedals] article select{grid-column:1/-1;max-width:100%;margin:0}
#pedalBoard[data-view=pedals] article .pbParam{display:flex!important;min-width:0;position:relative;flex-direction:column;gap:2px;font-size:12px;font-weight:600;text-align:center;user-select:none}
#pedalBoard[data-view=pedals] article .pbDial{order:-1;position:relative;display:block;cursor:ns-resize;touch-action:none;width:56px;height:56px;margin:5px auto;border-radius:50%;background:radial-gradient(circle at 40% 26%,#545861,#16191d 70%);border:3px solid #171819;box-shadow:0 4px 5px #0009,inset 0 1px #aaa,0 0 0 2px #fff7}
.pbDial:before{content:"";position:absolute;inset:0;transform:rotate(var(--angle));background:linear-gradient(white,white) center 2px/3px 17px no-repeat}
#pedalBoard[data-view=pedals] article .pbParam :is(.pm-wrap,input){position:absolute!important;opacity:0;pointer-events:none;width:1px;height:1px}
#pedalBoard[data-view=pedals] article .pbParam:focus-within .pbDial{outline:3px solid #ffd600}
#pedalBoard[data-view=pedals] article output{color:inherit}
#pedalBoard[data-view=pedals] .fxRack article:first-child{--fx:#166755}
#pedalBoard[data-view=pedals] #fxLibrary{background:white}
#pedalBoard .pbNote{color:#253a33;background:#e7eee9;padding:6px 10px;border-radius:8px}
@media(max-width:550px){
 #pedalBoard[data-view=pedals] .fxRack{grid-template-columns:repeat(2,minmax(0,1fr));padding:9px;gap:10px}
 #pedalBoard[data-view=pedals] article{padding:9px 5px 72px;gap:3px}
 #pedalBoard[data-view=pedals] article>button{font-size:13px}
 #pedalBoard[data-view=pedals] article .pbDial{width:46px;height:46px}
 #pedalBoard[data-view=pedals] .pbFoot{width:48px;height:48px}
 #pedalBoard[data-view=pedals] article>button:after{left:4px;font-size:10px;padding:3px;bottom:24px}
 #pedalBoard .pbModes{order:3;flex:1 0 100%}
 #pedalBoard .pbModes select{margin-left:auto}
}
@media(max-width:350px){#pedalBoard[data-view=pedals] .fxRack{grid-template-columns:1fr}}
#pedalBoard[data-view=pedals] .fxRack{position:relative;isolation:isolate;padding:29px 26px;gap:42px 38px;grid-template-columns:repeat(auto-fit,minmax(min(100%,218px),1fr));border:3px solid #42464b;box-shadow:0 3px 6px #0006,inset 0 0 0 3px #080b0e,inset 0 0 18px #000}
#pedalBoard .pbWires{display:none}
#pedalBoard[data-view=pedals] .pbWires{display:block;position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;overflow:hidden}
#pedalBoard[data-view=pedals] article{padding-bottom:90px;box-shadow:inset 0 2px 2px #fffa,inset 0 -6px #0004,0 6px 7px #000b}
#pedalBoard[data-view=pedals] article>button{grid-column:1/-1;position:static;overflow:visible;line-height:1.3}
#pedalBoard[data-view=pedals] article>button[aria-pressed]{--led:#ff182d;--lit:#ff888b;--badge:#300208;color:var(--ink)}
#pedalBoard[data-view=pedals] article>button[aria-pressed=true]{--led:#52ff00;--lit:#cbff91;--badge:#0b2501}
#pedalBoard[data-view=pedals] article>button[aria-pressed]:after{box-sizing:border-box;position:absolute;bottom:32px;left:8px;padding:4px 0;width:42px;background:var(--badge);color:var(--lit);text-shadow:0 0 6px var(--led);font:900 13px/16px system-ui;border:1px solid var(--led);box-shadow:inset 0 1px 5px #000,0 0 5px #0006;border-radius:6px}
#pedalBoard[data-view=pedals] .pbFoot{bottom:11px;width:66px;height:66px;box-sizing:border-box;border:3px solid #191a1c;box-shadow:0 3px 4px #000a,inset 0 1px 1px #fff;background:conic-gradient(#676974,#f4f8ff,#83868d,#fff,#737780,#f5f6ff,#676974)}
#pedalBoard[data-view=pedals] .pbFoot:before{width:62%;height:62%;background:linear-gradient(120deg,#888d93,#fff 40%,#a9aeb2 78%,#595f64);box-shadow:inset 0 1px 3px #fff,0 0 0 2px #33373c,0 0 0 4px var(--lit),0 0 0 7px var(--led),0 0 0 9px #242629,0 0 11px 7px var(--led)}
#pedalBoard[data-view=pedals] article>button:active .pbFoot:before{transform:translateY(2px) scale(.97)}
#pedalBoard[data-view=pedals][data-skin=classic] article{border-radius:10px;background:linear-gradient(112deg,#ffffff30,transparent 45%,#0002),var(--metal)}
#pedalBoard[data-view=pedals][data-skin=classic] article[data-unit=comp]{--metal:#bd1f28;border-radius:6px}
#pedalBoard[data-view=pedals][data-skin=classic] article[data-unit=od]{--metal:#169633;border-radius:18px}
#pedalBoard[data-view=pedals][data-skin=classic] article[data-unit=dist]{--metal:#ff7815;--ink:#201806}
#pedalBoard[data-view=pedals][data-skin=classic] article[data-unit=chorus]{--metal:#75c6ef;--ink:#102943}
#pedalBoard[data-view=pedals][data-skin=classic] article[data-unit=verb]{--metal:#2a3448}
#pedalBoard[data-view=pedals][data-skin=classic] article[data-unit=gate2]{--metal:#e3e4e1;--ink:#282930}
#pedalBoard[data-view=pedals][data-skin=classic] .pbStamp{background:#191c20;color:#f8f4e5;border-radius:4px;padding:5px;box-shadow:inset 0 2px 3px #000,0 1px 1px #fff8}
#pedalBoard[data-view=pedals][data-skin=classic] article[data-unit=wah]{--metal:#202124;background:repeating-linear-gradient(90deg,#181a1c 0 4px,#343536 4px 6px,#101214 7px 8px);border:1px ridge #a5a6a5}
#pedalBoard[data-view=pedals][data-skin=classic] article[data-unit=od]{border-radius:19px}
#pedalBoard[data-view=pedals][data-skin=classic] article[data-unit=comp]{border-radius:5px}
#pedalBoard[data-view=pedals][data-skin=classic] article:is([data-unit=dist],[data-unit=chorus],[data-unit=gate2],[data-unit=verb]){border-top:6px ridge #fff5}
#pedalBoard[data-view=pedals][data-skin=classic] article[data-unit=od] .pbDial{background:radial-gradient(circle,#333 42%,#111 44%,#555 49%,#171815 56%);box-shadow:0 0 0 2px ivory,0 4px 6px #000a}
@media(max-width:550px){
#pedalBoard[data-view=pedals] .fxRack{grid-template-columns:repeat(2,minmax(0,1fr));gap:34px 24px;padding:18px 14px}
#pedalBoard[data-view=pedals] article{padding-bottom:74px}
#pedalBoard[data-view=pedals] .pbFoot{width:50px;height:50px;bottom:11px}
#pedalBoard[data-view=pedals] article>button[aria-pressed]:after{width:29px;left:3px;bottom:25px;font-size:10px;line-height:12px}
#pedalBoard[data-view=pedals] .pbFoot:before{width:56%;height:56%}
#pedalBoard[data-view=pedals] article .pbParam{font-size:11px;min-width:0}
}
@media(max-width:370px){#pedalBoard[data-view=pedals] .fxRack{grid-template-columns:1fr}}
#pedalBoard .pbLive{display:none}
#pedalBoard.pbReady[data-skin=studio][data-view=pedals] .pbLive{display:block;margin:12px 0;background:#0a0b0e;color:white;border-radius:14px;overflow:hidden;box-shadow:0 6px 13px #0005}
#pedalBoard.pbReady[data-skin=studio][data-view=pedals] .fxRack{display:none}
#pedalBoard .pbLive select{margin:8px 12px;color:#222;background:white}
#pedalBoard .pbRead{text-align:center;font:600 14px/1.5 system-ui;padding:8px 4px;color:#bfefdb;background:#14181c}
#pedalBoard .pbSurface{display:grid;grid-template-columns:1fr 1fr}
#pedalBoard .pbQuad{position:relative;aspect-ratio:768/480;background-image:var(--pbImage);background-size:200% 213.333333%;background-repeat:no-repeat}
#pedalBoard .pbPair:nth-child(n+3) .pbQuad{aspect-ratio:768/544;background-size:200% 188.235294%}
#pedalBoard .pbQuad button{position:absolute;transform:translate(-50%,-50%);aspect-ratio:1;border:0;padding:0;background:none;box-shadow:none;min-height:0!important;margin:0;cursor:pointer;border-radius:50%;touch-action:manipulation;color:white;-webkit-tap-highlight-color:transparent}
#pedalBoard .pbQuad button:focus-visible{outline:2px solid white;outline-offset:3px}
#pedalBoard .pbQuad .pbRotary{touch-action:none;cursor:ns-resize}
#pedalBoard .pbRotary i{position:absolute;inset:0;border-radius:50%;background-image:var(--pbImage);background-repeat:no-repeat;pointer-events:none}
#pedalBoard .pbRotary:after{content:'';position:absolute;inset:-14%;border-radius:50%}
#pedalBoard .pbChrome{--led:#ff132b;--hot:#ffb8ad}
#pedalBoard .pbChrome[aria-pressed=true]{--led:#55ff00;--hot:#d4ffaa}
#pedalBoard .pbChrome:before{content:'';position:absolute;inset:29%;border-radius:50%;border:2px solid var(--hot);box-shadow:0 0 0 2px var(--led),0 0 9px 3px var(--led),inset 0 0 5px var(--led)}
#pedalBoard .pbChrome:after{content:'';position:absolute;right:93%;top:50%;transform:translateY(-50%);border-radius:4px;border:1px solid var(--led);background:#0b0908;color:var(--hot);padding:2px 4px;text-shadow:0 0 5px var(--led);font:900 clamp(9px,1vw,12px)/1.25 system-ui}
#pedalBoard .pbChrome[aria-pressed=true]:after{content:''}
#pedalBoard .pbChrome:active:before{transform:scale(.92)}
#pedalBoard .pbChrome:disabled{--led:#777;--hot:#ddd}
#pedalBoard .pbChrome:disabled:after{content:'AMP'}
#pedalBoard .pbRotary:disabled{cursor:default;opacity:.6}
@media(max-width:790px){#pedalBoard .pbSurface{grid-template-columns:1fr}#pedalBoard .pbRead{font-size:12px}}
#pedalBoard .pbChrome:before,#pedalBoard .pbFoot:after{background:radial-gradient(circle,#fff 0 7%,var(--hot,var(--lit)) 10%,var(--led) 20%,transparent 50%)}
#pedalBoard .pbChrome:before{box-shadow:0 0 0 1px var(--led),0 0 6px 3px var(--led),0 0 20px 6px var(--led),inset 0 0 8px var(--led)}
#pedalBoard .pbFoot:after{content:'';position:absolute;inset:16%;border-radius:50%;box-shadow:0 0 15px 7px var(--led);pointer-events:none}
#pedalBoard .pbLive{margin:5px 0!important}
#pedalBoard .pbRead{padding:4px}
#pedalBoard .pbLive select{margin:3px 8px;min-height:30px!important}
#pedalBoard .eq10{--led:#ff202b;--hot:#ffaaaa;color:#f7efd9;background:#18191d;max-width:760px;margin:6px auto;padding:7px 9px;border:1px solid #55595e;border-radius:10px;box-shadow:inset 0 2px #87898b,0 3px 6px #0006}
#pedalBoard .eq10[data-on=yes]{--led:#66ff00;--hot:#d4ffba}
#pedalBoard .eqHead{display:flex;align-items:center;gap:7px;font-size:13px}
#pedalBoard .eqHead strong{margin-right:auto}
#pedalBoard .eqHead button{background:#0c1014;color:white;border:1px solid #6a7076;border-radius:7px;font-weight:bold;min-height:36px;padding:4px 10px}
#pedalBoard .eqHead .eqSwitch:before{content:'';display:inline-block;width:10px;height:10px;margin-right:7px;border-radius:50%;background:var(--hot);box-shadow:0 0 3px 2px var(--led),0 0 9px 2px var(--led)}
#pedalBoard .eqTracks{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:0;padding:0 2%;background:var(--eqPhoto,linear-gradient(#38393a,#171819)) center/100% 100%;border-radius:10px;margin-top:4px}
#pedalBoard .eqTracks label{display:flex;flex-direction:column;align-items:center;position:relative;padding:6px 0;color:white;font:bold clamp(10px,1.2vw,13px) system-ui;min-width:0;isolation:isolate}
#pedalBoard .eqTracks label:before{content:'';position:absolute;inset:13% -1px;background:repeating-linear-gradient(#27292c 0 1px,#2a2b2f 1px 3px);z-index:-1}
#pedalBoard .eqTracks label:after{content:'';position:absolute;left:50%;top:16%;width:5px;bottom:16%;transform:translateX(-50%);background:#040404;box-shadow:1px 1px 1px #96989b;border-radius:4px;z-index:-1}
#pedalBoard .eqTracks input[type=range]{writing-mode:vertical-lr;direction:rtl;appearance:none;touch-action:none;cursor:ns-resize;width:100%;height:132px;background:repeating-linear-gradient(to bottom,#ffffff70 0 1px,transparent 1px 12.5%) 12% center/14% 84% no-repeat,linear-gradient(#fff8,#fff8) center/100% 1px no-repeat;border:0;padding:0;margin:3px 0}
#pedalBoard .eqTracks input::-webkit-slider-thumb{appearance:none;width:clamp(20px,4vw,36px);height:21px;border:1px solid #080808;border-radius:4px;background:linear-gradient(#fff,#70737b 15%,#16171b 23%,#101116 33%,var(--led) 44%,var(--hot) 50%,var(--led) 56%,#16171b 68%,#27282a 80%,#ecebed 88%,#717272);box-shadow:0 3px 4px #000a,0 0 8px -2px var(--led)}
#pedalBoard .eqTracks output{color:var(--hot);text-shadow:0 0 6px var(--led)}
#pedalBoard .eqNotice{color:#ffcf87}
#pedalBoard[data-view=pedals] .fxRack{gap:32px 26px;padding:20px}
@media(max-width:550px){#pedalBoard[data-view=pedals] .fxRack{gap:30px 21px;padding:16px 12px}#pedalBoard .eq10{padding:5px 2px}#pedalBoard .eqHead{font-size:11px;gap:4px}#pedalBoard .eqHead button{padding:4px 6px}}
#pedalBoard .pbChrome.tread{border-radius:9%;border:2px solid var(--hot);box-shadow:0 0 3px 1px var(--led),0 0 13px 2px var(--led),inset 0 0 10px 1px var(--led)}
#pedalBoard .pbChrome.tread:before{display:none}
#pedalBoard .pbChrome.tread:after{right:50%;transform:translate(50%,-50%)}
#pedalBoard .pbChrome.tread:active{filter:brightness(1.5)}
#pedalBoard .transHead{display:flex;gap:4px;align-items:center;justify-content:center;flex-wrap:wrap;background:linear-gradient(#383739,#111);border-radius:9px;color:#eee;padding:6px;font-size:13px}
#pedalBoard .transHead b{color:#c1ff84;text-shadow:0 0 9px #52ff00;background:#0b170b;padding:5px;font:700 19px monospace;min-width:48px;text-align:center}
#pedalBoard .transHead button{background:linear-gradient(#fff,#bfc3c5);border-radius:6px;border:1px solid #777;color:#111;font-weight:800;min-height:38px;min-width:38px;cursor:pointer}
#pedalBoard .pbExtra{margin:6px auto;max-width:760px}
#pedalBoard .pbExtra .eqNotice{color:#9e2b00}
#pedalBoard .pbLive details{padding:5px 12px}
#pedalBoard .pbLive details label{display:flex;align-items:center;gap:8px}
#pedalBoard .pbLive details input{flex:1;min-width:0}
#pedalBoard .pbLive .pbQuad button{min-height:0!important}
#pedalBoard .pbLive .pbQuad button:disabled{opacity:.7}
#pedalBoard .pbQuad .pbChrome[aria-pressed=true]{--led:#72ff00}
#pedalBoard .pbLive .pbQuad .pbChrome:disabled{--led:#999;--hot:#eee}
#pedalBoard .eqTracks label:before{inset:19% -1px}
#pedalBoard .eqTracks label{padding:7px 0}
#pedalBoard .eqTracks label:after{top:17%;bottom:17%}
#pedalBoard .eqTracks label{background:linear-gradient(#161719,transparent 17%,transparent 83%,#161719)}
#pedalBoard .eqTracks label:first-child{border-radius:8px 0 0 8px}
#pedalBoard .pbQuad .pbMini{transform:none;top:49.5%;left:12.9%;width:32.5%;height:21.5%;padding:0;touch-action:none;cursor:crosshair;border:2px ridge #999;border-radius:7%;background:#05171c;box-shadow:0 0 8px #86ead844}
#pedalBoard .pbMini svg,#pedalBoard .compPlot svg{display:block;filter:drop-shadow(0 0 2px #69f9b655)}
#pedalBoard .compLCD{width:min(100%,440px);margin:5px auto;padding:6px 9px;background:#061a1e;color:#d0efee;border:4px ridge #555b5a;border-radius:10px;box-shadow:inset 0 0 22px #000}
#pedalBoard .compPlot{touch-action:none;cursor:crosshair;aspect-ratio:432/184;user-select:none}
#pedalBoard .compCaption{font:600 12px/1.5 system-ui;text-align:center;white-space:pre-wrap}
#pedalBoard .pbExtra{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.45fr);max-width:100%;gap:5px;align-items:center}
#pedalBoard .compLCD{grid-row:1/3;grid-column:1}
#pedalBoard .eq10{width:100%;margin:0}
#pedalBoard .eqNotice{grid-column:1/-1}
@media(max-width:850px){#pedalBoard .pbExtra{display:block}#pedalBoard .eq10{margin:5px auto}}
#pedalBoard[data-view=table] .pbExtra{display:block}
#pedalBoard[data-view=table] .eq10{margin-top:5px}
#pedalBoard.pbReady[data-skin=studio][data-view=pedals]:not(.pbZoom) .compLCD{display:none}
#pedalBoard.pbReady[data-skin=studio][data-view=pedals]:not(.pbZoom) .pbExtra{display:block;max-width:760px}
#pedalBoard .closeGraph{display:none}
#pedalBoard.pbZoom[data-skin=studio][data-view=pedals] .closeGraph{display:block;margin:4px auto;background:#183434;color:#b5ffe5;border:1px solid #62b590;border-radius:6px;padding:5px 24px}
#pedalBoard .pbQuad .pbMini svg{pointer-events:auto}
#pedalBoard .pbQuad .pbMini{box-shadow:inset 0 0 5px #000,0 2px 4px #170000,0 0 6px #ffc68855;border-radius:5px}
#pedalBoard .pbQuad .pbMini{left:13.15%;top:36.8%;width:31.5%;height:31%;padding:1px;background:radial-gradient(ellipse at 40% 0,#123037,#010708);border:2px solid #131617;box-shadow:inset 0 1px 4px #000;overflow:hidden}
#pedalBoard .miniMeter{position:absolute;bottom:3%;left:0;height:4%;background:#ffb442;box-shadow:0 0 7px #ffb442;pointer-events:none}
#pedalBoard .compLCD{width:min(100%,580px);max-width:100%;padding:10px;border:3px ridge #424a4c;background:linear-gradient(135deg,#102d33,#051016);color:#d8f5fc}
#pedalBoard.pbZoom .pbExtra{display:block;max-width:730px}
#pedalBoard .compLCD .proBtns{display:flex;gap:4px;flex-wrap:wrap;justify-content:center;margin:7px auto}
#pedalBoard .proBtns button{border:1px solid #3e626d;background:#162e34;color:#e0fafb;padding:5px 8px;min-height:37px;cursor:pointer;border-radius:6px;font-weight:700}
#pedalBoard .proBtns button[aria-pressed=true]{background:#a1ffb2;color:#031817}
#pedalBoard .proInputs{display:grid;grid-template-columns:1fr 1fr;gap:6px 14px}
#pedalBoard .proInputs label{font-size:12px;min-width:0}
#pedalBoard .proInputs b{float:right;color:#86f3ff}
#pedalBoard .proInputs input{display:block;accent-color:#5ef3da;min-height:26px;touch-action:none}
#pedalBoard .proMeters{display:flex;gap:7px;margin-top:6px}
#pedalBoard .proMeters div{flex:1;min-width:0;color:#c4e4e7;font:11px monospace;background:#0007;padding:5px 3px}
#pedalBoard .proMeters i{display:block;transform-origin:left;width:100%;height:6px;background:#62ffd5;box-shadow:0 0 4px #62ffd5;margin-top:4px}
#pedalBoard .proMeters div:nth-child(2) i{background:#ffb139;box-shadow:0 0 4px #ffc436}
#pedalBoard .proMeters b{font-weight:500}
`;
        styles.textContent+='#pedalBoard .pbChrome:not(:disabled):after{display:none}#pedalBoard .pbQuad{container-type:inline-size}#pedalBoard .pbQuad .pbRotary{z-index:3}#pedalBoard .pbQuad .legend{position:absolute;transform:translate(-50%,-50%);z-index:4;pointer-events:none;background:#080e12ed;color:white;font:700 2.05cqw/1.1 system-ui;text-align:center;white-space:pre-line;padding:.35cqw 0;border-radius:.65cqw;box-shadow:0 1px 3px #0009}#pedalBoard .legend b{display:block;color:#a5ffe5;font:700 2.25cqw/1.15 monospace}#pedalBoard .pbQuad select.wSelect{position:absolute;transform:translate(-50%,-50%);z-index:5;min-width:0;min-height:0!important;height:5.6cqw;font:bold 2.25cqw system-ui;padding:0;margin:0;background:#10191c;color:#a5ffe5;text-align:center;border:1px solid #789;border-radius:5px}#pedalBoard .pbQuad .pbRotary.wDial i{background:linear-gradient(white,white) center 9%/6% 32% no-repeat,radial-gradient(circle at 42% 35%,#57595a,#151719 58%,#000 66%,#999 70%,#111 72%);box-shadow:0 .4cqw 1cqw #000}';
        styles.textContent+=`
#pedalBoard .pbPair{min-width:0;background:#101318}
#pedalBoard .wahPanel label{display:grid;grid-template-columns:1fr auto}
#pedalBoard .wahPanel input{grid-column:1/-1;width:100%;margin:0;min-height:32px;accent-color:#93ff95;touch-action:none}
#pedalBoard .wahPanel output{color:#9affa3}
#pedalBoard .pbChrome:after{display:none!important;content:none!important}
#pedalBoard .pbExtra{padding:10px;background:repeating-linear-gradient(#191a1c 0 2px,#08090b 2px 5px);border-radius:12px;box-sizing:border-box}
#pedalBoard :is(.transHead,.eq10,.fxMix,.fxNoise){box-sizing:border-box;position:relative;--metal:#343c45;--edge:#11161c;--bolt:radial-gradient(circle,#323336 0 1px,#a4a6a8 2px,#484c53 4px,#050505 5px,transparent 6px);background:var(--bolt) left top/20px 20px no-repeat,var(--bolt) right top/20px 20px no-repeat,var(--bolt) left bottom/20px 20px no-repeat,var(--bolt) right bottom/20px 20px no-repeat,repeating-linear-gradient(1deg,#ffffff08 0 1px,#0001 1px 3px),linear-gradient(112deg,var(--metal),var(--edge));border:2px solid #63656a;border-radius:14px;color:#fff;padding:17px 12px;box-shadow:inset 0 2px 2px #fffc,inset 0 -5px 6px #0009,0 4px 0 #131416,0 7px 10px #000a;margin:6px auto 14px}
#pedalBoard .transHead{--metal:#a55430;--edge:#512113;display:flex;flex-wrap:wrap;gap:8px;justify-content:center}
#pedalBoard .transHead strong{width:100%;text-align:center;letter-spacing:2px;font:bold 17px system-ui}
#pedalBoard .transHead b{background:#09110f;color:#7fffd5;font:bold 28px monospace;text-shadow:0 0 9px #32ffc9;box-shadow:inset 0 3px 7px black,0 1px #ffffff80;padding:8px}
#pedalBoard .transHead button{color:white;background:linear-gradient(#41444a,#151517);border:1px solid #121112;box-shadow:inset 0 2px #aaa,0 3px 3px #000a;font:bold 14px system-ui;padding:4px}
#pedalBoard .transHead .pitchWheel{width:78px;height:78px;margin:6px auto;display:block;border-radius:100%;touch-action:none;cursor:ns-resize;transform:rotate(var(--turn));background:linear-gradient(#ffe6a1,#ffe6a1) center 4%/4px 33% no-repeat,radial-gradient(circle at 50% 50%,#303338 0 45%,#090909 55%,transparent 57%),repeating-conic-gradient(#555 0 3deg,#111 3deg 8deg);border:3px solid #181818;box-shadow:0 0 0 2px #eee6,0 0 12px #000}
#pedalBoard .dialWrap{flex-basis:100%;text-align:center;font:600 13px system-ui}
#pedalBoard .eq10{--metal:#425566;--edge:#141d25;padding:17px 5px}
#pedalBoard .eqHead{padding:0 8px}
#pedalBoard .eqTracks{box-shadow:inset 0 2px 6px black,0 1px #fff6;margin-top:12px}
#pedalBoard .eqTracks input[type=range]{height:166px}
#pedalBoard .eqHead .eqSwitch{min-width:44px;min-height:44px;border-radius:50%;font-size:0;background:conic-gradient(#aaa,#fff,#777,#eee,#999);box-shadow:0 0 0 2px #111,0 0 0 4px var(--led),0 0 12px var(--led);padding:0;margin:0 6px}
#pedalBoard .eqHead .eqSwitch:before{margin:0;vertical-align:middle}
#pedalBoard .fxNoise{--metal:#264c50;--edge:#0c2229}
#pedalBoard :is(.fxMix,.fxNoise) :is(label,small,output,strong,summary,p){color:#eef8ff}
#pedalBoard :is(.fxMix,.fxNoise) strong{color:#ffdb9b;letter-spacing:1px}
#pedalBoard :is(.fxMix,.fxNoise) input[type=range]{appearance:none;min-width:0;height:34px;cursor:ew-resize;touch-action:none;background:linear-gradient(#020306,#141414) center/100% 7px no-repeat,repeating-linear-gradient(90deg,#fff8 0 1px,transparent 1px 5%) center/98% 16px no-repeat}
#pedalBoard :is(.fxMix,.fxNoise) input[type=range]::-webkit-slider-thumb{appearance:none;width:23px;height:30px;border:1px solid #111;border-radius:4px;background:linear-gradient(90deg,#999,#222 20%,#111 40%,#afffce 46% 54%,#111 60%,#555 90%,#ddd);box-shadow:0 3px 5px #000}
#pedalBoard #fxLimit:before{content:'';display:inline-block;width:10px;height:10px;background:#ff5348;border-radius:50%;margin-right:8px;box-shadow:0 0 6px #ff5348}
#pedalBoard #fxLimit[aria-pressed=true]:before{background:#98ff61;box-shadow:0 0 8px #98ff61}
`;
        styles.textContent+=`
#pedalBoard[data-view=pedals] :is(.fxMix,.fxNoise){max-width:900px;margin:12px auto 16px;padding:19px 16px;--accent:#ffbf55}
#pedalBoard[data-view=pedals] .fxNoise{--accent:#67ffe4}
#pedalBoard[data-view=pedals] :is(.fxMix,.fxNoise)>strong{display:block;font:800 17px system-ui;text-align:center;color:var(--accent);letter-spacing:2px;text-shadow:0 2px 2px #000}
#pedalBoard[data-view=pedals] :is(#fxFaders,#fxDynamics,#fxThreshold){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));padding:12px 0 6px;gap:8px;margin:6px 0;background:#0003;border-radius:10px;box-shadow:inset 0 2px 4px #0006,0 1px #ffffff38}
#pedalBoard[data-view=pedals] #fxFaders{grid-template-columns:repeat(4,minmax(0,1fr))}
#pedalBoard[data-view=pedals] :is(.fxMix,.fxNoise) label.pbParam{display:flex!important;flex-direction:column;align-items:center;position:relative;min-width:0;gap:4px;font:700 14px system-ui;text-align:center}
#pedalBoard[data-view=pedals] :is(.fxMix,.fxNoise) .pbDial{display:block;position:relative;order:-1;cursor:ns-resize;touch-action:none;user-select:none;width:clamp(54px,8vw,78px);aspect-ratio:1;margin:8px auto 10px;border-radius:50%;box-shadow:0 4px 5px #000,0 0 0 2px #06090b,0 0 0 3px #ffffff63;background:radial-gradient(circle at 42% 32%,#535760,#161719 48%,#060607 57%,transparent 59%),repeating-conic-gradient(#0c0d0e 0 4deg,#3a3b3c 4deg 8deg)}
#pedalBoard[data-view=pedals] :is(.fxMix,.fxNoise) .pbDial:before{background:linear-gradient(var(--accent),var(--accent)) center 2px/4px 35% no-repeat;filter:drop-shadow(0 0 3px var(--accent))}
#pedalBoard[data-view=pedals] :is(.fxMix,.fxNoise) .pbDial:after{content:'';position:absolute;inset:-8px;border-radius:50%;background:conic-gradient(from 225deg,var(--accent) 0 calc(var(--angle) + 135deg),#ffffff45 0 270deg,transparent 0);mask:radial-gradient(transparent 63%,#000 65% 69%,transparent 70%)}
#pedalBoard[data-view=pedals] :is(.fxMix,.fxNoise) .pbParam :is(input,.pm-wrap){position:absolute!important;opacity:0;pointer-events:none;width:1px;height:1px}
#pedalBoard[data-view=pedals] :is(.fxMix,.fxNoise) .pbParam:focus-within .pbDial{outline:2px solid white}
#pedalBoard[data-view=pedals] :is(.fxMix,.fxNoise) .pbParam output{color:var(--accent);font:bold 14px monospace;background:#0b0d10;box-shadow:inset 0 2px 3px black,0 1px #fff5;padding:4px 7px;border-radius:4px;text-align:center;white-space:nowrap}
#pedalBoard #fxGate{appearance:none;width:32px;height:32px;vertical-align:middle;cursor:pointer;border:3px solid silver;border-radius:50%;background:radial-gradient(#fff,#ff4141 25%,#511 35%,#eee 41%,#777);box-shadow:0 0 7px red}
#pedalBoard #fxGate:checked{background:radial-gradient(white,#79ff21 25%,#152 35%,#eee 41%,#777);box-shadow:0 0 8px #80ff38}
#pedalBoard #fxLevels{background:#080d10;color:#95ffe5;padding:7px;border-radius:6px;margin:8px 0}
#pedalBoard #fxDynamics[data-idle=yes]{opacity:.72}
@media(max-width:540px){#pedalBoard[data-view=pedals] #fxFaders{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;
        styles.textContent+=`
#pedalBoard .pbLive .pbSurface{position:relative}
#pedalBoard .dragGrip{display:none!important}
#pedalBoard .pbSurface[data-edit=yes][data-free=yes] .swapMask{display:none}
#pedalBoard .pbSurface[data-edit=yes][data-free=yes] .dragGrip{display:block!important;position:absolute;inset:0;z-index:40;pointer-events:auto;cursor:grab;touch-action:none;width:100%;height:100%;border:2px dashed #ffed9e;border-radius:12px;background:transparent;box-shadow:none;margin:0;padding:0}
#pedalBoard .pbSurface .lifted{filter:drop-shadow(0 14px 8px #000b) brightness(1.14);scale:1.03}
#pedalBoard .pbSurface .lifted .dragGrip{cursor:grabbing}
#pedalBoard .miniGR{position:absolute;bottom:10%;left:4%;color:#ffd595;font:700 5cqw/1 monospace;pointer-events:none}
#pedalBoard .pbMini .miniMeter{background:repeating-linear-gradient(90deg,#ffba58 0 5px,#302015 5px 6px)}
`;
        styles.textContent+=`
#pedalBoard[data-view=pedals][data-skin=studio]{width:min(99vw,2000px);max-width:99vw;background:#17191b}
#pedalBoard[data-view=pedals][data-skin=studio] section{padding:5px;background:#eee}
#pedalBoard.rigOnly header,#pedalBoard.rigOnly section>:not(.pbLive){display:none!important}
#pedalBoard.rigOnly section{background:#0c0d0e!important}
#pedalBoard .pbLive .camAngle{float:right;height:32px;color:#ffedbd;background:#2a3033;border:1px solid #626665;border-radius:5px}
#pedalBoard .pbLive .pbRead{font-size:12px;text-align:left;padding-left:10px}
#pedalBoard .pbLive .pbSurface[data-shape]{position:relative;margin:auto;grid-template-columns:repeat(14,minmax(0,1fr));grid-auto-rows:304px;align-items:center;gap:6px 5px;padding:15px 16px calc(21px + var(--spare,0px));background:repeating-linear-gradient(0deg,#161718 0 2px,#101112 2px 4px);box-shadow:inset 0 0 0 4px #1b1b1c,inset 0 0 0 6px #898989,inset 0 0 16px black;border-radius:10px;box-sizing:border-box}
#pedalBoard .pbLive .pbSurface[data-shape=tall]{grid-template-columns:repeat(8,minmax(0,1fr))}
#pedalBoard .pbSurface[data-shape] .enclosure{grid-column:span 2;aspect-ratio:auto;height:300px}
#pedalBoard .pbSurface[data-shape] .solid{inset:1% .5%;transform:perspective(1280px) rotateX(var(--tilt,15deg)) rotateY(-2deg)}
#pedalBoard .pbSurface[data-shape] .enclosure .pbQuad.printed .legend{display:none}
#pedalBoard .pbSurface[data-shape] .pbQuad .pbRotary .cylinder{position:absolute;inset:0;pointer-events:none;transform-style:preserve-3d;transform:translateZ(-3.4cqw) rotateX(90deg) rotateY(var(--spin))}
#pedalBoard .pbSurface[data-shape] .pbQuad .pbRotary .cylinder i{position:absolute;inset:auto;top:calc(50% - 3.5cqw);left:44%;width:12%;height:7cqw;border-radius:0;backface-visibility:hidden;box-shadow:none;background:linear-gradient(90deg,#111,var(--knurl) 38%,#262626 69%,#0b0c0c)}
#pedalBoard .pbSurface[data-shape] .pbQuad .pbRotary .cylinder i:before{content:none}
#pedalBoard .pbSurface[data-shape] .pbQuad .pbRotary .barrel{transform:translateZ(-7cqw)!important;box-shadow:2px 5px 5px #0009}
#pedalBoard .pbSurface[data-shape] .pbQuad .pbRotary>i:before{width:8%;height:17%;left:46%;background:#fffde2;box-shadow:0 0 1px black,0 0 4px #ffb846}
#pedalBoard .pbSurface[data-shape] .pbQuad .pbRotary b{inset:15%;border-radius:50%;background:radial-gradient(ellipse at 30% 10%,#223631,#020907 70%)}
#pedalBoard .pbSurface[data-shape] .pbQuad .metalSwitch{width:23%!important}
#pedalBoard .pbSurface[data-shape] :is(.eq10,.transHead,.fxMix,.fxNoise){grid-row:auto;box-sizing:border-box;position:relative;min-width:0;max-width:none;margin:0;width:100%;height:300px;transform:perspective(1300px) rotateX(var(--tilt,15deg)) rotateY(-2deg);box-shadow:inset 0 2px 2px #fff8,inset 0 -2px 4px #0008,0 3px #33383c,0 7px #161718,1px 11px 7px #000c;border-radius:12px}
#pedalBoard .pbSurface[data-shape] .eq10{order:8;grid-column:span 4;padding:18px 10px 12px}
#pedalBoard .pbSurface[data-shape] .eqHead{padding:0 15px}
#pedalBoard .pbSurface[data-shape] .eqTracks{margin-top:9px}
#pedalBoard .pbSurface[data-shape] .eqTracks label{font:700 13px system-ui}
#pedalBoard .pbSurface[data-shape] .eqTracks input[type=range]{height:154px}
#pedalBoard .pbSurface[data-shape] .eqTracks input::-webkit-slider-thumb{width:29px}
#pedalBoard .pbSurface[data-shape=wide] .eq10{order:5}
#pedalBoard .pbSurface[data-shape] .transHead{order:9;grid-column:span 2;padding:11px 5px;gap:4px}
#pedalBoard .pbSurface[data-shape=wide] .transHead{order:5}
#pedalBoard .pbSurface[data-shape] .transHead [data-p]{min-width:30px;min-height:31px;padding:2px;font-size:12px}
#pedalBoard .pbSurface[data-shape] .transHead .metalSwitch{width:43px;margin:7px calc(50% - 22px)}
#pedalBoard .pbSurface[data-shape] .transHead .dialWrap{height:129px}
#pedalBoard .pbSurface[data-shape] :is(.fxMix,.fxNoise){grid-column:span 3;order:12;padding:13px 10px;border:1px solid #484643;display:flex;flex-direction:column;justify-content:space-evenly;gap:2px;font-size:13px;--metal:#525860;--edge:#171a1e}
#pedalBoard .pbSurface[data-shape] .fxNoise{--metal:#236661;--edge:#102c2e;order:13}
#pedalBoard .pbSurface[data-shape=tall] :is(.fxMix,.fxNoise){grid-column:span 4}
#pedalBoard .pbSurface[data-shape] :is(.fxMix,.fxNoise)>strong{font:bold 16px/1.2 system-ui;min-height:20px;text-shadow:0 1px 1px #000;color:#fff2d4}
#pedalBoard .pbSurface[data-shape] .fxMix .fxLine small,#pedalBoard .pbSurface[data-shape] .fxMix .routeHint{display:none}
#pedalBoard .pbSurface[data-shape] :is(#fxFaders,#fxDynamics,#fxThreshold){margin:0;padding:0;gap:0;background:none;box-shadow:none;max-width:none;grid-template-columns:repeat(2,1fr)}
#pedalBoard .pbSurface[data-shape] #fxFaders{grid-template-columns:repeat(4,1fr)}
#pedalBoard .pbSurface[data-shape] :is(.fxMix,.fxNoise) label.pbParam{font:800 13px/1.1 system-ui;letter-spacing:-.6px;white-space:nowrap;gap:2px;color:#fff7e6;padding:0}
#pedalBoard .pbSurface[data-shape] :is(.fxMix,.fxNoise) .pbDial{width:58px;height:58px;margin:8px 0 10px;box-shadow:0 2px #252529,0 5px #090a0c,2px 6px 6px #000b;transform:rotate(var(--angle));background:radial-gradient(#010403 49%,#4a4a49 51%,#131516 56%,transparent 59%),repeating-conic-gradient(#555 0 4deg,#0b0c0c 5deg 9deg)}
#pedalBoard .pbSurface[data-shape] .pbParam .pbDial:before{transform:none;background:linear-gradient(#fff9df,#fff9df) center top/4px 11px no-repeat;filter:none}
#pedalBoard .pbSurface[data-shape] .pbParam .pbDial:after{display:none}
#pedalBoard .pbSurface[data-shape] :is(.fxMix,.fxNoise) .pbParam output{width:46px;height:40px;top:37px;font:700 12px/1.05 monospace;white-space:normal;letter-spacing:-.6px;text-align:center;color:#bcfff0;background:#071012;overflow-wrap:normal;word-spacing:16px;pointer-events:none}
#pedalBoard .pbSurface[data-shape] #fxLimit{font-size:13px;padding:5px 12px;min-height:31px}
#pedalBoard .pbSurface[data-shape] #fxLevels{margin:1px;padding:4px}
#pedalBoard .pbSurface[data-shape] #fxLevels label{font:12px/1.3 system-ui;grid-template-columns:32px 1fr 75px}
#pedalBoard .pbSurface[data-shape] .fxNoise .fxLine{gap:3px;justify-content:space-evenly}
#pedalBoard .pbSurface[data-shape] #fxHum{font-size:12px;margin:0;min-height:26px!important;padding:1px}
#pedalBoard .pbSurface[data-shape] :is(#fxDetect,#fxAdvice){font:11px/1.2 system-ui;margin:0;letter-spacing:-.3px}
#pedalBoard .pbSurface[data-shape] #fxDetect{order:3}
#pedalBoard .pbSurface[data-shape] :is(#fxMeasure,#fxApply){font:12px system-ui;min-height:27px;padding:2px 8px}
#pedalBoard .pbSurface[data-shape] .fxNoise details{position:absolute;right:18px;top:12px;font:12px system-ui;padding:0;z-index:4}
#pedalBoard .pbSurface[data-shape] .fxNoise details[open]{inset:6px;background:#112c30;overflow:auto;padding:12px;color:white}
#pedalBoard .pbSurface[data-shape] .fxNoise details summary{font-size:0}
#pedalBoard .pbSurface[data-shape] .fxNoise details summary:after{content:'?';font-size:16px}
#pedalBoard .pbSurface[data-shape] .fxNoise details[open] summary:after{content:'조절법 닫기'}
#pedalBoard .pbSurface[data-shape=tall] .eq10{grid-column:span 5;order:11}
#pedalBoard .pbSurface[data-shape=tall] .transHead{grid-column:span 3;order:11}
#pedalBoard[data-view=table] .fxRack{scroll-margin-top:100px;gap:5px}
#pedalBoard[data-view=table] article{border:1px solid #cdd8d3;border-left:5px solid var(--fx);padding:4px 10px;background:white}
#pedalBoard[data-view=table] article>button{min-height:41px}
#pedalBoard[data-view=table] article>button:after{content:'';background:#707a7d;width:13px;height:13px;border-radius:50%;padding:0}
#pedalBoard[data-view=table] article>button[aria-pressed=true]:after{background:#2be775;box-shadow:0 0 6px #66e589}
#pedalBoard[data-view=table] .pbExtra{background:none;box-shadow:none;padding:0}
#pedalBoard[data-view=table] :is(.fxMix,.fxNoise,.eq10,.transHead){background:#142c32;border:0;box-shadow:none;color:white;border-radius:8px;padding:10px;transform:none}
#pedalBoard[data-view=table] .transHead .dialWrap{display:none}
#pedalBoard[data-view=table] .transHead b{display:inline-block}
#pedalBoard[data-view=table] .transHead strong{color:white;font:700 14px system-ui}
#pedalBoard[data-view=table] .transHead .metalSwitch{display:none}
#pedalBoard[data-view=table] .pbExtra .eq10:before{display:none}
#pedalBoard[data-view=table] .eqTracks{background:#131719}
#pedalBoard[data-phone=yes] header{flex-wrap:nowrap;padding:4px 7px}
#pedalBoard[data-phone=yes] .pbModes{order:0;flex:0 0 auto}
#pedalBoard[data-phone=yes] #pedalTitle{font-size:13px}
#pedalBoard[data-phone=yes] .fxRack label.pbParam{display:grid;grid-template-columns:76px minmax(0,1fr) 62px;gap:3px;min-height:35px;font-size:12px}
#pedalBoard[data-phone=yes] .pbParam :is(input[type=range],.pm-wrap){grid-column:2;grid-row:1}
#pedalBoard[data-phone=yes] .pbParam output{grid-column:3;grid-row:1}
#pedalBoard[data-view=table] .pbExtra .transHead .dialWrap{display:block;flex:0 0 auto;font-size:0;height:auto;color:white}
#pedalBoard[data-view=table] .transHead .dialWrap .pitchWheel{display:none}
#pedalBoard[data-view=table] .transHead .dialWrap b{position:static;transform:none;width:52px;height:32px;line-height:32px;font-size:18px;border-radius:5px}
#pedalBoard[data-view=table] .pbExtra .transHead .metalSwitch{display:none}
#pedalBoard[data-view=table] .pbExtra .transHead strong{color:white;font:700 14px system-ui}
#pedalBoard[data-view=table] .pbExtra .eqHead .eqSwitch{font-size:12px;background:#193a44;border-radius:7px;height:auto;width:auto;min-width:48px;min-height:34px;aspect-ratio:auto;box-shadow:none}
#pedalBoard[data-view=table] .pbExtra .eqHead .eqSwitch:before{display:inline-block;margin:0 5px 0 0}
#pedalBoard[data-view=table] .pbExtra .eqHead .eqSwitch:after{content:'EQ'}
#pedalBoard[data-view=table] .pbExtra .eqTracks input[type=range]{height:128px}
#pedalBoard[data-view=table] .pbExtra .eqTracks{background:#121f23}
#pedalBoard[data-view=table] .pbExtra .eqTracks input::-webkit-slider-thumb{background:#80e5bd;box-shadow:none}
#pedalBoard[data-view=table] :is(.fxMix,.fxNoise) input[type=range]{appearance:auto;background:none;accent-color:#99f5cf}
#pedalBoard[data-view=table] :is(.fxMix,.fxNoise) input[type=range]::-webkit-slider-thumb{appearance:auto;box-shadow:none}
`;
        styles.textContent+=`
#pedalBoard .pbLive .pbSurface,#pedalBoard .pbSurface .enclosure,#pedalBoard .pbSurface .solid,#pedalBoard .pbSurface .pbQuad,#pedalBoard .pbSurface :is(.eq10,.transHead,.fxMix,.fxNoise){perspective:none!important;transform:none!important;transform-style:flat!important}
#pedalBoard .pbSurface :is(.frontWall,.sideWall,.barrel,.cylinder,.patchJack){display:none!important}
#pedalBoard .pbSurface .pbQuad :is(.pbRotary,.legend,.metalSwitch){transform:translate(-50%,-50%)!important}
#pedalBoard .pbSurface .pbQuad :is(.pbMini,.atomMeter,.pbRotary b){transform:none!important}
#pedalBoard .pbSurface .pbQuad .pbRotary{box-shadow:0 2px 4px #0009}
#pedalBoard .pbSurface .solid{box-shadow:0 2px 5px #0009}
`;
        styles.textContent+=`
#pedalBoard .pbSurface[data-shape] :is([data-pedal=comp],[data-pedal=chorus]) .pbQuad .pbRotary b{display:none!important}
#pedalBoard .pbSurface[data-shape] .pbQuad .pbRotary{touch-action:none;user-select:none}
#pedalBoard .pbSurface[data-shape] .pbQuad .pbRotary>i{transition:transform 130ms ease-out}
#pedalBoard .pbSurface[data-shape] .pbQuad .pbRotary.moving>i{transition:none}
#pedalBoard .pbSurface[data-shape] :is([data-pedal=comp],[data-pedal=chorus]) .pbQuad .pbRotary{background:repeating-radial-gradient(circle,#ffffff09 0 .4px,#0001 .55px 1px),conic-gradient(from 12deg,#686464,#e6e1dc 12%,#514d4d 25%,#bbb7b4 42%,#efedec 49%,#777071 59%,#e4e1de 76%,#63605d 90%,#686464);box-shadow:inset 0 0 0 .5cqw #aba4a1,0 .6cqw .7cqw #0006}
#pedalBoard .pbSurface[data-shape] [data-pedal=chorus] .pbQuad .pbRotary{background:repeating-radial-gradient(circle,#ffffff05 0 .5px,#01061b0a .6px 1px),conic-gradient(from 35deg,#10102b,#171d46,#525789,#171739,#090b25,#313666,#0b0d28,#10102b);box-shadow:inset 0 0 0 .4cqw #c5bdbb,0 .5cqw 1cqw #0006}
#pedalBoard .pbSurface[data-shape] :is([data-pedal=comp],[data-pedal=chorus]) .pbQuad .pbRotary>i{background:transparent!important;box-shadow:none!important}
#pedalBoard .pbSurface[data-shape] :is([data-pedal=comp],[data-pedal=chorus]) .pbQuad .pbRotary>i:before{display:block!important;content:"";left:47%;top:1%;width:6%;height:46%;border-radius:2px;background:#fffbe7;box-shadow:0 0 1px #261d16,1px 0 1px #0005}
#pedalBoard .pbSurface[data-shape] [data-pedal=comp] .pbQuad .pbRotary>i:before{width:7%;background:#fff;box-shadow:0 0 1px 1px #251c18aa}
#pedalBoard .pbSurface[data-shape] .pbQuad .pbRotary:after{inset:-19%;border-radius:50%}
#pedalBoard .pbSurface[data-shape] [data-pedal=comp] .pbQuad .metalSwitch{box-shadow:inset 0 0 0 .95cqw var(--led),0 0 2cqw var(--led);background:transparent}
#pedalBoard .pbSurface[data-shape] [data-pedal=comp] .pbQuad .metalSwitch:before{content:"";display:block;position:absolute;inset:-2% 21% 44%;background:var(--atom) 27.91% 73.83% /1377.78% 1377.78% no-repeat;box-shadow:0 2px 2px #0009;border:none;transition:transform 85ms}
#pedalBoard .pbSurface[data-shape] [data-pedal=comp] .pbQuad .metalSwitch:active:before{transform:translateY(15%)}
#pedalBoard .pbSurface[data-shape] [data-pedal=chorus] .pbQuad .metalSwitch:active{transform:translate(-50%,-36%)!important;box-shadow:none}
#pedalBoard .pbSurface .pbQuad button.logoZoom{position:absolute;left:50%;top:5%;width:59%;height:9%;border-radius:3px;cursor:zoom-in;z-index:4;aspect-ratio:auto;background:none}
#pedalBoard .pbSurface .pbQuad .lcdValue{position:absolute;inset:0;z-index:4;display:grid;place-content:center;white-space:pre;text-align:center;color:#99ffe0;background:#021114;font:bold 8cqw/1.25 monospace;pointer-events:none}
#pedalBoard .pbSurface[data-shape=detail]{display:block;background:#131518;margin:auto;padding:0;width:min(92vw,53dvh,540px);height:auto;position:relative;overflow:visible;box-shadow:none}
#pedalBoard .pbSurface[data-shape=detail] .enclosure{height:auto;aspect-ratio:190/300;width:100%;container-type:inline-size}
#pedalBoard .detailPedal{background:#131518;border:1px solid #454b51;color:#ebfffa;border-radius:14px;padding:10px;max-height:98dvh;max-width:98vw;overflow:auto}
#pedalBoard .detailPedal::backdrop{background:#000c}
#pedalBoard .detailPedal footer{display:flex;justify-content:space-between;align-items:center;padding:6px}
#pedalBoard .detailPedal footer output{font:700 16px system-ui;color:#a7ffdf}
#pedalBoard .detailPedal .logoZoom{cursor:zoom-out!important}
`;
        document.head.append(styles);

        const btn=$('btnPedal'), panel=document.createElement('dialog');
        panel.id='pedalBoard';
        panel.setAttribute('aria-labelledby','pedalTitle');
        panel.innerHTML=`
          <header><strong id="pedalTitle">기타 · 베이스 페달보드</strong><button type="button" class="btn">닫기 ×</button></header>
          <section>
            <div class="fxLine"><label>FLOW 8 입력 <select><option value="3">3번</option><option value="6">6R · Hi-Z</option><option value="8">8R · Hi-Z</option></select></label>
            <button type="button" class="btn" id="fxPower">헤드폰 듣기 켜기</button></div>
            <p role="status">꺼짐 · 켜면 악기 녹음에도 적용됩니다. 녹음은 한 번에 최대 60분입니다.</p>
<details><summary>연결 확인 · PC 도우미 필요</summary>
            <p>FLOW 8에서 USB Recording 모드와 USB 1/2 리턴을 사용하세요. 베이스 채널의 직접 소리는 줄이고 헤드폰 볼륨을 낮춰 시작하세요. 8R은 7/8을 LINE IN으로 설정하세요. USB 리턴은 메인 출력에도 들릴 수 있습니다.</p></details>
            <div class="fxLine" id="fxLibrary">
              <strong>추천 톤</strong><small>기타 20 · 베이스 20</small>
              <select id="fxTone" aria-label="추천 톤과 내 즐겨찾기" style="width:100%"></select>
              <input id="fxName" type="text" maxlength="48" placeholder="내 즐겨찾기 이름" aria-label="내 즐겨찾기 이름" style="flex:1;min-width:100px;padding:7px">
              <button class="btn" id="fxSave">★ 저장</button><button class="btn" id="fxRemove">삭제</button>
            </div>
            <div id="fxEngine">
              <div class="fxLine"><strong>드라이브 엔진</strong>
                <select id="fxAmp" aria-label="드라이브 엔진">
                  <option value="0">기본 페달</option>
                  <option value="1">NAM · 기타 / 베이스</option>
                  <option value="2">Obsidian B7000 · 베이스</option>
                </select>
              </div>
              <div id="fxNam">
                <select id="fxModel" aria-label="NAM 음색">
                  <option value="0">Glass · 클린</option>
                  <option value="1">Lantern · 약한 크런치</option>
                  <option value="2">Ember · 오버드라이브</option>
                  <option value="3">Ember · 강한 오버드라이브</option>
                  <option value="4">Forge · 타이트한 디스토션</option>
                  <option value="5">Monolith · 하이 게인</option>
                  <option value="6">Microtubes 900 · 베이스 클린</option>
                </select>
                <small id="fxCredit"></small>
              </div>
              <div id="fxB7"></div><div id="fxTrim"></div>
              <small id="fxChange" aria-live="polite">듣기와 녹음 중에도 엔진과 음색을 바꿀 수 있습니다.</small>
            </div>
            <div class="fxMix"><strong>원음 혼합 · 출력</strong>
              <div id="fxFaders"></div><small class="routeHint"></small>
              <div class="fxLine"><button class="btn" id="fxLimit" type="button"></button><small>최대 출력 · 회복 시간</small></div>
              <div id="fxDynamics"></div>
            </div>
            <div class="fxNoise">
              <strong>잡음 제어</strong>
              <div id="fxLevels"><label>입력 <meter min="-90" max="0" value="-90"></meter> <span>—</span></label><label>출력 <meter min="-90" max="0" value="-90"></meter> <span>—</span></label></div>
              <div class="fxLine"><label><input id="fxGate" type="checkbox"> 노이즈 게이트</label><span id="fxDetect"></span>
              <label>전원 험 <select id="fxHum"><option value="0">통과</option><option value="100">60 Hz</option><option value="50">50 Hz</option></select></label></div>
              <div id="fxThreshold"></div>
              <div class="fxLine"><button type="button" class="btn" id="fxMeasure" disabled>잡음 측정 · 2초</button><button type="button" class="btn" id="fxApply" hidden>추천값 적용</button></div>
              <details><summary>잡음 종류별 조절법</summary>
              <p>먼저 헤드폰을 낮추고 줄을 막으세요. 반주를 멈추고 출력만 0%로 내려도 잡음이 남으면 FLOW 8의 직접 모니터와 다른 입력을 확인하세요.</p>
              <p>쉬는 동안 나는 소리 · 잡음을 측정하고 추천값을 적용하세요. 약한 음이 사라지면 열림 기준을 낮추고, 끝음이 급하게 끊기면 닫힘 시간을 늘리세요.</p>
              <p>웅웅거림 · 전원 험 60 Hz를 먼저 비교하세요. 효과가 없으면 끄세요. 패시브 베이스는 6R에 연결하고 위 입력도 6R로 맞추세요.</p>
              <p>입력 과다 · FLOW 8 입력 게인을 낮추세요. 끊김 횟수가 계속 늘어나면 녹음과 효과 듣기를 종료하고 ASIO 버퍼를 한 단계 키우세요.</p></details>
              <small id="fxAdvice" aria-live="polite">듣기를 켠 뒤 줄을 손으로 막고 측정하세요. 소리는 저장하지 않습니다.</small>
            </div>
            <div class="fxRack"></div>
            <small data-drive>원음 혼합과 톤은 오버드라이브와 디스토션에 적용됩니다. 반주는 그대로 재생됩니다.</small>
          </section>`;
        document.body.append(panel);
        const power=$('fxPower'), ch=panel.querySelector('select'), info=panel.querySelector('[role=status]');
        const cfg={linearOutput:1},defaults={amp:0,model:2,wahAuto:0,linearOutput:1},repaint=[],key='gpv.flowBoard1';
        const bar=document.createElement('div');
        bar.className='pbModes';
        bar.innerHTML='<button type="button" aria-pressed="true">페달보드</button><button type="button" aria-pressed="false">목록</button><select aria-label="페달 외형"><option value="studio">빈티지 투어</option><option value="classic">클래식 페달</option><option value="paint">컬러 합금</option><option value="black">블랙 스튜디오</option><option value="ivory">빈티지 크림</option></select>';
        const [faces,rows,skin]=bar.children;
        const shortSide=Math.min(window.screen?.width||window.innerWidth||999,window.screen?.height||window.innerHeight||999);
        const phone=/iPhone|iPod/i.test(navigator.userAgent)||(/Android/i.test(navigator.userAgent)&&shortSide<600)||shortSide<540&&!!window.matchMedia?.('(pointer:coarse)').matches;
        panel.dataset.phone=phone?'yes':'no';faces.hidden=skin.hidden=phone;

        const head=panel.querySelector('header');
        head.insertBefore(bar,head.lastElementChild);
        faces.title='노브를 위아래로 드래그해 조절합니다';
        const tipLine=document.createElement('small');
        tipLine.textContent='노브는 위아래로 · 컴프레서 액정에 직접 그리기 · 탭하면 상세 조절';
        $('fxLibrary').append(tipLine);
        const rack=panel.querySelector('.fxRack');
                const photo=document.createElement('div');
        photo.className='pbLive';
        rack.before(photo);
        const knobs={},switches={};
        const statusLine=document.createElement('div');
        statusLine.className='pbRead';
        statusLine.setAttribute('aria-live','polite');
        statusLine.textContent='ATOM · VYLMORA 로고를 누르면 본체 확대';
        const surface=document.createElement('div');surface.className='pbSurface';
        photo.append(statusLine,surface);
        const cases=[],slots=[0,2,3,4,5,6,7,10],positionKey=key+'.positions';
        let positions=slots.slice(),chosen=-1;
        try{
          const stored=JSON.parse(localStorage.getItem(positionKey));
          if(Array.isArray(stored)&&stored.length===8&&slots.every(n=>stored.includes(n)))positions=stored;
        }catch{}
        let applyDrag=()=>{},clearDrag=()=>{},swapOffsets=()=>{};const freePlace=document.createElement('button');freePlace.type='button';freePlace.className='rigEdit';freePlace.textContent='자유 배치';freePlace.hidden=true;photo.insertBefore(freePlace,statusLine);
        const edit=document.createElement('button'),resetLayout=document.createElement('button');
        edit.type=resetLayout.type='button';edit.textContent='Edit';resetLayout.textContent='원래 배치';
        edit.className=resetLayout.className='rigEdit';resetLayout.hidden=true;photo.insertBefore(edit,statusLine);photo.insertBefore(resetLayout,statusLine);
        function positionPedals(){
          cases.forEach((el,i)=>{el.style.order=positions[i];el.classList.toggle('chosen',chosen===i)});
        }
        edit.onclick=()=>{
          const on=surface.dataset.edit!=='yes';surface.dataset.edit=on?'yes':'no';chosen=-1;positionPedals();
          resetLayout.hidden=freePlace.hidden=!on;surface.dataset.free=on?'yes':'no';freePlace.textContent='자리 교환';spaceBtn.hidden=!on;edit.textContent=on?'완료':'Edit';
          statusLine.textContent=on?'기기를 끌어 빈칸에 놓으세요 · 공간이 부족하면 빈칸 추가':'ATOM · VYLMORA 로고를 누르면 본체 확대';
        };
        resetLayout.onclick=()=>{clearDrag();positions=slots.slice();chosen=-1;positionPedals();try{localStorage.setItem(positionKey,JSON.stringify(positions))}catch{}};
        const quads=['comp','wah','od','dist','chorus','verb','gate2','master'].map((unit,index)=>{
          const housing=document.createElement('div'),body=document.createElement('div'),plate=document.createElement('div');
          housing.className='enclosure';housing.dataset.pedal=unit;body.className='solid';plate.className='pbQuad';
          for(const plane of ['frontWall','sideWall']){
            const side=document.createElement('div');side.className=plane;body.append(side);
          }
          const swap=document.createElement('button');swap.type='button';swap.className='swapMask';swap.setAttribute('aria-label',unit+' 위치 선택');
          swap.onclick=()=>{
            if(chosen===-1)chosen=index;
            else{
              swapOffsets(chosen,index);[positions[chosen],positions[index]]=[positions[index],positions[chosen]];chosen=-1;
              try{localStorage.setItem(positionKey,JSON.stringify(positions))}catch{}
            }
            positionPedals();applyDrag();
          };
          body.append(plate);housing.append(body,swap);surface.append(housing);cases.push(housing);housing.style.order=positions[index];
          return plate;
        });
        function place(node,index,x,y,width){
          node.style.left=x+'%';node.style.top=y+'%';node.style.width=width+'%';quads[index].append(node);
        }
        const detail=document.createElement('dialog'),stage=document.createElement('div'),holder=document.createElement('div'),detailFoot=document.createElement('footer'),detailRead=document.createElement('output'),back=document.createElement('button');
        detail.className='detailPedal';stage.className='pbSurface';stage.dataset.shape='detail';holder.className='enclosure';stage.append(holder);
        back.type='button';back.className='btn';back.textContent='보드로';detailFoot.append(detailRead,back);detail.append(stage,detailFoot);panel.append(detail);
        const lcdValue=document.createElement('span');lcdValue.className='lcdValue';lcdValue.hidden=true;
        let readTimer,showing=null;
        function returnPedal(){
          if(!showing)return;
          const {index,solid}=showing;cases[index].insertBefore(solid,cases[index].firstChild);showing=null;
          if(detail.open)detail.close();
        }
        detail.oncancel=e=>{e.preventDefault();returnPedal()};back.onclick=returnPedal;
        detail.onclick=e=>{if(e.target===detail)returnPedal()};
        for(const index of [0,4]){
          const zoom=document.createElement('button');zoom.className='logoZoom';zoom.type='button';
          zoom.title=index===0?'ATOM 본체 확대':'LUNAFIN 본체 확대';zoom.setAttribute('aria-label',zoom.title);
          quads[index].append(zoom);
          zoom.onclick=()=>{
            if(showing){returnPedal();return}
            const solid=quads[index].parentElement;showing={solid,index};
            holder.dataset.pedal=cases[index].dataset.pedal;holder.append(solid);
            detailRead.textContent=index===0?'ATOM AXIS C7':'VYLMORA LUNAFIN';detail.showModal();
          };
        }
        const lunaLed=document.createElement('span');lunaLed.className='lunaLed';quads[4].append(lunaLed);
        function showValue(id){
          const k=knobs[id];if(!k||!k.input)return;
          const v=k.format(Number(k.input.value));
          statusLine.textContent=k.title+'   '+v;detailRead.textContent=statusLine.textContent;
          if(k.index===0){lcdValue.textContent=k.title+'\n'+v;lcdValue.hidden=false;clearTimeout(readTimer);readTimer=setTimeout(()=>lcdValue.hidden=true,950)}
        }
        function rotary(id,index,x,y,d){
          const el=document.createElement('button');el.type='button';el.className='pbRotary';
          el.setAttribute('role','slider');
          el.setAttribute('aria-valuemin','0');el.setAttribute('aria-valuemax','100');
          const face=document.createElement('i');el.append(face);
          place(el,index,x,y,d);
          const tag=document.createElement('span'),name=document.createElement('span'),num=document.createElement('b');
          tag.className='legend';tag.append(name);el.append(num);
          el.style.setProperty('--size',d+'cqw');
          place(tag,index,x,y+d/3.2+2.4,48);
          if(index===4){
            el.style.left=(x-56)/584*100+'%';el.style.top=(y-20)/1010*100+'%';el.style.width=120/584*100+'%';
          }
          if(index===2){
            el.style.left=(x-56)/250*100+'%';el.style.top=(y-5)/452*100+'%';el.style.width=d/250*100+'%';
            face.style.backgroundSize=70000/d+'% '+46700/d+'%';
            face.style.backgroundPosition=(x-d/2)/(700-d)*100+'% '+(y-d/2)/(467-d)*100+'%';
          }
          if(index===3){
            el.style.left=(x-24)/327*100+'%';el.style.top=(y-11)/446*100+'%';el.style.width=44/327*100+'%';
            face.style.backgroundPosition=(x-22)/656*100+'% '+(y-22)/423*100+'%';
          }
          const k=knobs[id]={el,face,name,num,index,x,y:y+d/3.2+2.4,min:0,max:100};
          if(index===0){
            el.style.left=(x-8)/346*100+'%';el.style.top=(y-40)/557*100+'%';el.style.width=46/346*100+'%';
            face.style.backgroundPosition=(x-23)/574*100+'% '+(y-23)/574*100+'%';
          }
          function set(v){
            if(!k.input||el.disabled)return;
            k.input.value=Math.max(k.min,Math.min(k.max,Math.round(v)));
            k.input.oninput();showValue(id);
          }
          el.onfocus=el.onpointerenter=()=>showValue(id);
          el.onkeydown=e=>{
            if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;
            e.preventDefault();set(+k.input.value+(['ArrowUp','ArrowRight'].includes(e.key)?1:-1)*(e.shiftKey?5:1));
          };
          el.onpointerdown=e=>{
            if(!e.isPrimary||e.button!==0||!k.input)return;
            e.preventDefault();el.setPointerCapture(e.pointerId);showValue(id);
            const r=el.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
            const span=k.max-k.min,polar=m=>Math.atan2(m.clientX-cx,cy-m.clientY)*180/Math.PI;
            const rim=Math.hypot(e.clientX-cx,e.clientY-cy)>r.width*.28;
            let last=polar(e),prevX=e.clientX,prevY=e.clientY,value=+k.input.value;
            el.classList.add('moving');
            el.onpointermove=m=>{
              if(e.pointerId!==m.pointerId||!el.hasPointerCapture(m.pointerId))return;
              let delta;
              if(rim){
                if(Math.hypot(m.clientX-cx,m.clientY-cy)<r.width*.12)return;
                const angle=polar(m);delta=((angle-last+540)%360-180)/270;last=angle;
              }else delta=(prevY-m.clientY+m.clientX-prevX)/155;
              prevX=m.clientX;prevY=m.clientY;
              value=Math.max(k.min,Math.min(k.max,value+delta*span/(m.shiftKey?5:1)));
              if(Math.round(value)!==+k.input.value)set(value);
            };
            el.onlostpointercapture=()=>{el.onpointermove=null;el.classList.toggle('moving',false)};
          };
        }
        for(const p of [
          ['threshold',0,69,261,46],['ratio',0,145,261,46],['cpAttack',0,222,261,46],['cpRelease',0,299,261,46],
          ['cpKnee',0,100,351,46],['cpGain',0,186,351,46],['cpMix',0,271,351,46],
          ['wahRate',1,26,12,29],['wahSense',1,74,12,29],['wahQ',1,26,39,30],['wahMix',1,74,39,30],
          ['drive',2,186,60,60],['tone',2,123,139,43],['blend',2,251,139,43],
          ['gain',3,119,89,44],['dTone',3,192,89,44],['dLevel',3,264,89,44],
          ['dBass',3,117,173,44],['dMid',3,192,173,44],['dTreble',3,267,173,44],
          ['depth',4,230,158,120],['speed',4,469,158,120],['chDelay',4,229,373,120],['chMix',4,473,373,120],
          ['mix',5,26,23,38],['decay',5,74,23,38],
          ['gateFloor2',6,26,23,38],['gateRelease2',6,74,23,38],
          ['level',7,26,23,38],['boost',7,74,23,38]
        ])rotary(...p);
        for(const [index,[id,title]] of [
          ['comp','컴프레서'],['wah','와우'],['od','오버드라이브'],['dist','디스토션'],
          ['chorus','코러스'],['verb','리버브'],['gate2','출력 게이트'],['master','전체 연결']
        ].entries()){
          const sw=document.createElement('button');sw.type='button';sw.className='pbChrome';
          sw.setAttribute('aria-label',title+' 스위치');sw.title=title;
          place(sw,index,index===1?73:50,86,22);sw.classList.add('metalSwitch');
          switches[id]=sw;
          sw.onclick=async()=>{
            if(id==='master')await togglePower();else sw.source.onclick();
            statusLine.textContent=(!active&&id==='master')?info.textContent:title;
          };
        }
        const skinSheet=document.createElement('link');skinSheet.rel='stylesheet';skinSheet.href=new URL('pedal-cases.css?v=1',document.baseURI).href;if(!phone)document.head.append(skinSheet);
        const atomSheet=document.createElement('link');atomSheet.rel='stylesheet';atomSheet.href=new URL('axis-c7.css?v=1',document.baseURI).href;
        const sixSheet=document.createElement('link');sixSheet.rel='stylesheet';sixSheet.href=new URL('six-d6.css?v=1',document.baseURI).href;
        const tidalSheet=document.createElement('link');tidalSheet.rel='stylesheet';tidalSheet.href=new URL('velune-tidal.css?v=1',document.baseURI).href;
        const nightSheet=document.createElement('link');nightSheet.rel='stylesheet';nightSheet.href=new URL('aurell-nightjar.css?v=1',document.baseURI).href;
        const odSkin=document.createElement('select');odSkin.className='camAngle';odSkin.setAttribute('aria-label','오버드라이브 외관');
        odSkin.add(new Option('OD · NIGHTJAR','night'));odSkin.add(new Option('OD · TIDAL','tidal'));
        odSkin.value='night';
        try{if(localStorage.getItem(key+'.odSkin')==='tidal')odSkin.value='tidal'}catch{}
        function changeOD(){
          const night=odSkin.value==='night';surface.dataset.od=odSkin.value;
          const points=night?[[126,74,57],[217,74,57],[306,74,57]]:[[186,60,60],[123,139,43],[251,139,43]];
          ['drive','tone','blend'].forEach((id,i)=>{
            const k=knobs[id],[x,y,d]=points[i];
            k.el.style.left=(x-(night?31:56))/(night?364:250)*100+'%';
            k.el.style.top=(y-(night?16:5))/(night?430:452)*100+'%';
            k.el.style.width=d/(night?364:250)*100+'%';
            k.face.style.backgroundSize=70000/d+'% '+46667/d+'%';
            k.face.style.backgroundPosition=(x-d/2)/(700-d)*100+'% '+(y-d/2)/(466.67-d)*100+'%';
            k.zero=night?0:id==='tone'?-34:36;
            if(k.input)k.face.style.transform='rotate('+(Number(k.input.value)*2.7-135-k.zero)+'deg)';
          });
          const label=night?'AURELL NIGHTJAR':'VELUNE TIDAL';
          switches.od.title=label+' · 오버드라이브';switches.od.setAttribute('aria-label',switches.od.title);
          if(switches.od.source?.firstChild)switches.od.source.firstChild.nodeValue=switches.od.title;
        }
        odSkin.onchange=()=>{changeOD();try{localStorage.setItem(key+'.odSkin',odSkin.value)}catch{}};
        photo.insertBefore(odSkin,statusLine);changeOD();
        const orvenSheet=document.createElement('link');orvenSheet.rel='stylesheet';orvenSheet.href=new URL('orven-g10.css?v=1',document.baseURI).href;
        const lunaSheet=document.createElement('link');lunaSheet.rel='stylesheet';lunaSheet.href=new URL('lunafin.css?v=1',document.baseURI).href;
        const scene=document.createElement('link');
        scene.rel='stylesheet';scene.href=new URL('pedal-studio-3d.css?v=1',document.baseURI).href;
        let arrangeBoard=()=>{};
        scene.onload=()=>{
          panel.classList.add('pbReady');arrangeBoard();
          const url=getComputedStyle(panel).getPropertyValue('--plates').trim().match(/data:image\/webp;base64,[A-Za-z0-9+/=]+/);
          if(!url)return;
          const metal=new Image();
          metal.onload=()=>quads.forEach((plate,index)=>{
            if(index===0||index===2||index===3||index===4)return;
            const canvas=document.createElement('canvas');canvas.width=576;canvas.height=900;
            const ctx=canvas.getContext('2d'),w=metal.width/4,h=metal.height/2;
            ctx.drawImage(metal,index%4*w,Math.floor(index/4)*h,w,h,0,0,576,900);
            ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='900 41px system-ui';
            for(const k of Object.values(knobs))if(k.index===index){
              const x=k.x*5.76,y=k.y*9,light=index<3||index===5;
              ctx.fillStyle=light?'#140f09aa':'#ffffff80';ctx.fillText(k.name.textContent,x,y+2,250);
              ctx.globalAlpha=.96;ctx.fillStyle=light?'#fff8dc':'#141619';ctx.fillText(k.name.textContent,x,y,250);ctx.globalAlpha=1;
            }
            plate.style.backgroundImage='url('+canvas.toDataURL('image/webp',.95)+')';plate.style.backgroundSize='100% 100%';plate.style.backgroundPosition='center';plate.classList.add('printed');
          });
          metal.src=url[0];
        };
        scene.onerror=()=>{tipLine.textContent='사진 로딩 실패 · 기본 페달로 표시 중'};
        function loadPhoto(){if(!phone&&panel.dataset.view==='pedals'&&panel.open&&skin.value==='studio'&&!scene.isConnected)document.head.append(atomSheet,sixSheet,tidalSheet,nightSheet,orvenSheet,scene);}
        const pref=key+(phone?'.phoneList':'.studio12');

        let appearance={};
        try{appearance=JSON.parse(localStorage.getItem(pref))||{}}catch{}
        skin.value=['classic','black','ivory','paint'].includes(appearance.skin)?appearance.skin:'studio';
        function layout(table){
          table=phone||table;
          if(table||skin.value!=='studio')panel.classList.toggle('rigOnly',false);
          panel.dataset.view=table?'table':'pedals';
          panel.dataset.skin=skin.value;loadPhoto();arrangeBoard();
          rows.setAttribute('aria-pressed',String(table));
          faces.setAttribute('aria-pressed',String(!table));
          skin.disabled=table;tipLine.hidden=table;
          if(table)$('fxLibrary').after(rack);
          else $('fxLibrary').after(photo,rack);
          try{localStorage.setItem(pref,JSON.stringify({skin:skin.value,table}))}catch{}
        }
        faces.onclick=()=>layout(false);
        rows.onclick=()=>{layout(true);rack.scrollIntoView?.({block:'start'})};
        skin.onchange=()=>layout(false);
        layout(appearance.table===true);
        function dial(row,input){
          row.classList.add('pbParam');
          const dial=document.createElement('i');
          dial.className='pbDial';
          dial.setAttribute('aria-hidden','true');
          row.append(dial);
          dial.onpointerdown=e=>{
            if(!e.isPrimary||e.button!==0)return;
            e.preventDefault();
            dial.setPointerCapture(e.pointerId);
            const start=Number(input.value),y=e.clientY,x=e.clientX;
            dial.onpointermove=m=>{
              if(m.pointerId!==e.pointerId||!dial.hasPointerCapture(m.pointerId))return;
              const value=Math.max(0,Math.min(100,Math.round(start+(y-m.clientY+m.clientX-x)/1.45)));
              if(value!==Number(input.value)){input.value=value;input.oninput();}
            };
            dial.onlostpointercapture=()=>dial.onpointermove=null;
          };
          dial.onclick=e=>e.preventDefault();
        }
        const marks={
          comp:'M2 10 H19 L28 4 L38 16 L48 4 L58 16 L68 10 H94',
          wah:'M2 18 Q12 -12 23 14 T45 10 T69 6 T94 16',
          od:'M2 17 C22 17 17 3 32 3 H44 C58 3 53 17 66 17 H78 Q90 17 94 5',
          dist:'M2 17 H15 V3 H35 V17 H55 V3 H75 V17 H94',
          chorus:'M2 9 Q14 -4 25 9 T48 9 T71 9 T94 9 M2 13 Q14 0 25 13 T48 13 T71 13 T94 13',
          verb:'M4 1 V19 M12 2 V18 M20 3 V17 M28 4 V16 M36 5 V15 M44 6 V14 M52 7 V13 M60 8 V12 M68 9 V11 M76 10 H94',
          gate2:'M2 17 H28 L31 3 H65 L68 17 H94'
        };
        function decorate(box,sw,id){
          box.dataset.unit=id;
          const stamp=document.createElement('div');
          stamp.className='pbStamp';stamp.setAttribute('aria-hidden','true');
          stamp.innerHTML='<svg viewBox="0 0 96 20"><path fill="none" stroke="currentColor" stroke-width="2" d="'+marks[id]+'"/></svg>';
          const foot=document.createElement('span');
          foot.className='pbFoot';foot.setAttribute('aria-hidden','true');
          sw.append(foot);box.append(stamp);
        }
        let saved={};
        try{saved=JSON.parse(localStorage.getItem(key))||{};}catch{}
        function outputSettings(s){
          if(s.linearOutput)return s;
          return {...s,linearOutput:1,level:Math.floor((s.level??28)**2/100),boost:0,limiter:100,ceiling:88,recovery:25};
        }
        if(Number.isFinite(saved.level))saved=outputSettings(saved);
        if([3,6,8].includes(saved.channel))ch.value=saved.channel;
        let active=false,pending=false,session='',owner='',timer,chain=Promise.resolve(),editing=false;
        const hz=[31.25,62.5,125,250,500,1000,2000,4000,8000,16000];
        const extras=document.createElement('div');
        extras.className='pbExtra';
        extras.innerHTML='<div class="transHead"><strong>OCTAVE</strong><button data-p="-12">−12</button><button data-p="-1">−</button><b aria-live="polite"></b><button data-p="1">＋</button><button data-p="12">＋12</button><button data-p="0">원키</button></div><div class="eq10"><div class="eqHead"><strong>ORVEN G10 · ±12 dB</strong><button class="eqSwitch" aria-label="이퀄라이저 전환">EQ</button><button class="flatEq">평탄화</button></div><div class="eqTracks"></div></div><div class="eqNotice" role="alert"></div>';
        rack.after(extras);
        const pitchRead=extras.querySelector('b'),eqOn=extras.querySelector('.eqSwitch'),eqBox=extras.querySelector('.eq10');
        const wheel=document.createElement('button'),wrap=document.createElement('div');
        wrap.className='dialWrap';wrap.textContent='피치 · 반음';
        wheel.type='button';wheel.className='pitchWheel';wheel.setAttribute('role','slider');wheel.setAttribute('aria-label','피치 반음');wheel.setAttribute('aria-valuemin','-12');wheel.setAttribute('aria-valuemax','12');
        const pitchPedal=extras.querySelector('.transHead'),foot=document.createElement('button');
        foot.type='button';foot.className='metalSwitch';foot.setAttribute('aria-label','옥타버 원키와 설정 음정 전환');
        let lastPitch=-12;foot.onclick=()=>pitchTo(cfg.pitch?0:lastPitch);
        wrap.append(wheel,pitchRead);pitchPedal.append(wrap,foot);
        function pitchTo(v){cfg.pitch=Math.min(12,Math.max(-12,Math.round(v)));refreshExtra();update()}
        wheel.onpointerdown=e=>{
          if(e.button!==0)return;e.preventDefault();wheel.setPointerCapture(e.pointerId);const start=cfg.pitch;
          wheel.onpointermove=m=>{if(m.pointerId===e.pointerId)pitchTo(start+(e.clientY-m.clientY+m.clientX-e.clientX)/8)};
          wheel.onlostpointercapture=()=>wheel.onpointermove=null;
        };
        wheel.onkeydown=e=>{if(/^Arrow/.test(e.key)){e.preventDefault();pitchTo(cfg.pitch+(/Up|Right/.test(e.key)?1:-1))}};
        let d6Support=false,fxExtra=false,curveSupport=false,proActive=false;
        function cleanExtra(v){
          const num=n=>Math.min(12,Math.max(-12,Math.round(+n||0)));
          return {pitch:num(v.pitch),eqOn:v.eqOn?1:0,bands:hz.map((_,i)=>num(v.bands?.[i]))};
        }
        Object.assign(cfg,cleanExtra(saved));
        function signed(n){return n>0?'+'+n:String(n)}
        const bands=hz.map((f,i)=>{
          const row=document.createElement('label'),el=document.createElement('input'),db=document.createElement('output');
          row.textContent=f>=1000?f/1000+'k':String(f);
          el.type='range';el.dataset.pm='1';el.min=-12;el.max=12;el.step=1;
          el.setAttribute('aria-label',f+' Hz');
          el.oninput=()=>{cfg.bands=cfg.bands.slice();cfg.bands[i]=+el.value;cfg.eqOn=1;refreshExtra();update()};
          row.append(el,db);extras.querySelector('.eqTracks').append(row);
          return {el,db};
        });
        function refreshExtra(){
          if(cfg.pitch)lastPitch=cfg.pitch;
          foot.setAttribute('aria-pressed',String(!!cfg.pitch));
          pitchRead.textContent=signed(cfg.pitch);
          wheel.style.setProperty('--turn',cfg.pitch*11+'deg');wheel.setAttribute('aria-valuenow',String(cfg.pitch));
          pitchRead.dataset.shift=cfg.pitch?'yes':'no';
          eqOn.textContent='';eqOn.setAttribute('aria-pressed',String(!!cfg.eqOn));
          eqBox.dataset.on=cfg.eqOn?'yes':'no';
          bands.forEach(({el,db},i)=>{el.value=cfg.bands[i];db.textContent=signed(cfg.bands[i]);el.setAttribute('aria-valuetext',db.textContent+' dB')});
          extras.querySelector('.eqNotice').textContent=active&&cfg.dist&&!cfg.amp&&!d6Support?'SIX D6 추가 조절에는 최신 PC 도우미가 필요합니다.':active&&cfg.cpCurve&&!curveSupport?'자유 곡선 적용에는 최신 PC 도우미가 필요합니다.':active&&!fxExtra?'현재 PC 도우미는 EQ와 피치를 지원하지 않습니다. 최신 버전이 필요합니다.':active&&!proActive?'터치 컴프레서의 추가 조절에는 새 PC 도우미가 필요합니다.':'';
        }
        extras.querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>{
          const d=Number(b.dataset.p);
          cfg.pitch=Math.max(-12,Math.min(12,Math.abs(d)===1?cfg.pitch+d:d));
          refreshExtra();update();
        });
        eqOn.onclick=()=>{cfg.eqOn=cfg.eqOn?0:1;refreshExtra();update()};
        extras.querySelector('.flatEq').onclick=()=>{cfg.bands=hz.map(()=>0);refreshExtra();update()};
        repaint.push(refreshExtra);refreshExtra();
        function render(){
          refreshExtra();
          btn.setAttribute('aria-pressed',String(active));
          btn.classList.toggle('fxOn',active);
          power.textContent=pending?'연결 처리 중…':active?'효과 듣기 끄기':mobileFX?'USB 효과 켜기':'헤드폰 듣기 켜기';
          switches.master.setAttribute('aria-pressed',String(active));switches.master.disabled=pending;
          power.disabled=pending;power.setAttribute('aria-pressed',String(active));
          ch.disabled=pending||active;
          amp.disabled=model.disabled=pending||(active&&!liveSwitch);
          if(active&&!liveSwitch)$('fxChange').textContent='실시간 전환은 PC 도우미를 업데이트한 뒤 사용할 수 있습니다.';
          if(standalone)btn.textContent=active?'효과 사용 중 · 페달보드 열기':'페달보드 열기';
          if(!active){monitoring=false;clearMeasurement();meters({});}
        }
        const mobileFX=/Android/i.test(navigator.userAgent);
        let audio,usbStream,processor,readings={},usbCount=0;
        function stopUSB(){
          const old=audio;
          audio=null;
          navigator.mediaDevices?.removeEventListener('devicechange',usbLost);
          if(usbStream)for(const t of usbStream.getTracks())t.stop();
          usbStream=null;
          processor?.disconnect();processor=null;
          old?.close().catch(()=>{});
        }
        function usbLost(){
          if(!audio)return;
          stopUSB();
          if(active)fail(Error('오디오 연결 변경 · 출력을 멈췄습니다. FLOW 8을 다시 확인하세요.'));
        }
        function pedalDSP(){
          class LiveFX extends AudioWorkletProcessor {
            constructor(){
              super();
              this.a=new Float32Array(Math.ceil(sampleRate*.06));
              this.b=[.031,.043,.059,.071].map(t=>new Float32Array(Math.floor(t*sampleRate)));
              this.n=this.env=this.low=this.mid=this.high=this.w1=this.w2=this.i=this.o=this.out=this.x1=this.x2=this.y1=this.y2=this.cut=this.phase=this.time=this.room=this.g1=this.g2=0;
              this.gr=this.peakGr=this.cin=this.cout=this.square=0;
              this.pitchBuf=new Float32Array(Math.ceil(sampleRate*.095));
              this.span=sampleRate*.04;this.period=0;this.prevScan=-1;
              this.pos=0;this.mem=Array.from({length:14},()=>new Float64Array(2));
              this.limit=1;
              this.port.onmessage=({data})=>{
                if(data.measure){this.until=this.n+2*sampleRate;this.noise=0;return}
                this.attack=1-Math.exp(-1000/(sampleRate*(data.cpAttack||10)));
                this.release=1-Math.exp(-1000/(sampleRate*(data.cpRelease||150)));
                this.shift=2**((data.pitch||0)/12);
                this.eq=[];
                if(data.eqOn) [31.25,62.5,125,250,500,1000,2000,4000,8000,16000].forEach((f,i)=>{
                  const db=data.bands[i];
                  if(!db||f>=sampleRate/2)return;
                  const w=2*Math.PI*f/sampleRate,a=Math.sin(w)/2.8284,A=10**(db/40),d=1+a/A;
                  const b=-2*Math.cos(w)/d;
                  this.eq.push({b0:(1+a*A)/d,b1:b,b2:(1-a*A)/d,a2:(1-a/A)/d,z:this.mem[i]});
                });
                const d6=data.dist&&!data.amp;
                const shape=d6?['dBass','dMid','dTreble','dTone'].map((k,i)=>((data[k]??50)-50)*(i===3 ? .18 : .24)):[];
                if(d6)[100,800,4800,2400].forEach((f,i)=>{
                  if(!shape[i]||f>=sampleRate/2)return;
                  const w=2*Math.PI*f/sampleRate,a=Math.sin(w)/(i===3?1:1.6),A=10**(shape[i]/40),d=1+a/A;
                  this.eq.push({b0:(1+a*A)/d,b1:-2*Math.cos(w)/d,b2:(1-a*A)/d,a2:(1-a/A)/d,z:this.mem[10+i]});
                });
                const dl=d6?(data.dLevel??50)-50:0;
                this.d6Level=10**(dl*(dl<0 ? .48 : .12)/20);
                const signature=JSON.stringify([data.eqOn,data.bands,shape]);
                if(signature!==this.signature){this.mem.forEach(z=>z.fill(0));this.signature=signature}
                this.c=data;this.until=0;
                this.cos=2*Math.cos(2*Math.PI*(data.hum===100?60:50)/sampleRate);
                this.max=data.limiter?10**((-18+.17*data.ceiling)/20):.96;
                this.trim=10**((data.ampInput-50)*.018);
                this.volume=data.level/100*10**(.006*data.boost);
              };
            }
            trackPeriod(n){
              const b=this.pitchBuf,L=b.length,step=Math.max(1,Math.floor(sampleRate/6000));
              const end=Math.floor(sampleRate/27/step),win=end,base=n+L-1;
              let last=2,prev=2;
              for(let d=2;d<=end;d++){
                let sum=0,power=1e-10;
                for(let i=0;i<win;i+=2){
                  const a=b[(base-i*step)%L],c=b[(base-(i+d)*step)%L];
                  sum+=(a-c)*(a-c);power+=a*a+c*c;
                }
                const v=sum/power;
                if(power<1e-7)return;
                if(prev<.16&&prev<last&&v>=prev){
                  const period=step*(d-1+.5*(last-v)/(last+v-2*prev));
                  if(period>=sampleRate/1800){
                    const span=period*2*Math.max(1,Math.round(sampleRate*.011/period));
                    if(Math.abs(this.span-span)>.002*span)this.span=span;
                    return;
                  }
                }
                last=prev;prev=v;
              }
            }
            process(inputs,outputs){
              const src=inputs[0][0],dst=outputs[0][0],c=this.c,s=sampleRate;
              if(!src||!c)return true;
              if(this.shift!==1&&this.n-this.prevScan>=1024){this.prevScan=this.n;this.trackPeriod(this.n)}
              const tau=2*Math.PI/s;
              for(let k=0;k<dst.length;k++){
                let x=src[k],n=this.n++;
                this.i=Math.max(this.i,Math.abs(x));
                if(this.until>n)this.noise=Math.max(this.noise,Math.abs(x));
                if(c.hum){
                  let y=x-this.cos*this.x1+this.x2+.999*this.cos*this.y1-.998001*this.y2;
                  this.x2=this.x1;this.x1=x;this.y2=this.y1;this.y1=y;x=y;
                }
                this.env=Math.max(Math.abs(x),this.env*(1-20/s));
                this.g1=this.env>10**((-90+c.floor*.6)/20)?1:this.g1*(1-1000/(s*(60+c.release*5.4)));
                if(c.gate)x*=this.g1;
                this.cin=Math.max(this.cin,Math.abs(x));
                if(c.comp){
                  this.square+=(x*x-this.square)*100/sampleRate;
                  const db=c.cpRms?10*Math.log10(this.square+1e-12):20*Math.log10(Math.abs(x)+1e-8);
                  const over=db+48-.48*c.threshold,knee=c.cpKnee||0;
                  let target=(knee&&Math.abs(over)<knee/2?(over+knee/2)**2/(2*knee):Math.max(0,over))*(1-1/(1+.11*c.ratio));
                  if(c.cpCurve?.length===49){
                    const u=Math.max(0,Math.min(48,db+48)),i=Math.min(47,Math.floor(u)),a=c.cpCurve;
                    target=u-48-a[i]-(u-i)*(a[i+1]-a[i]);
                  }
                  this.gr+=(target-this.gr)*(target>this.gr?this.attack:this.release);
                  this.peakGr=Math.max(this.peakGr,this.gr);
                  x*=1+(10**(((c.cpGain||0)-this.gr)/20)-1)*(c.cpMix??100)/100;
                }else this.gr=0;
                this.cout=Math.max(this.cout,Math.abs(x));
                const buffer=this.pitchBuf,L=buffer.length;
                buffer[n%L]=x;
                if(this.shift!==1){
                  const span=this.span;
                  this.pos=(1+this.pos+(1-this.shift)/span)%1;
                  const a=this.pos,b=(a+.5)%1;
                  const w=.5-.5*Math.cos(a*Math.PI*2);
                  const u=(n+L-2-a*span)%L,v=(n+L-2-b*span)%L,j=Math.floor(u),h=Math.floor(v);
                  x=w*(buffer[j]+(u-j)*(buffer[(j+1)%L]-buffer[j]))+(1-w)*(buffer[h]+(v-h)*(buffer[(h+1)%L]-buffer[h]));
                }
                if(c.wah){
                  this.phase+=tau*(.25+.0475*c.wahRate);
                  const t=c.wahAuto?Math.min(1,this.env*(1+c.wahSense*.2)):.5+.5*Math.sin(this.phase);
                  const f=Math.min(.42,tau*(250+2400*t));
                  this.w1+=f*this.w2;this.w2+=f*(x-this.w1-(1.2-c.wahQ*.01)*this.w2);
                  x+=(this.w2*.6-x)*c.wahMix/100;
                }
                const raw=x;
                if(c.amp)x*=this.trim;
                if(c.amp===1){
                  const gain=[1.2,3,6,10,18,32,1.6][c.model];
                  x=Math.tanh(x*gain)/Math.sqrt(gain);
                  this.cut+=Math.min(.95,tau*(c.model===4?3200:4400))*(x-this.cut);
                  if(c.model!==6)x+=(this.cut-x)*c.cabinet/100;
                }else if(c.amp===2){
                  x+=(Math.tanh(x*(1+c.bDrive*.22))*.55-x)*c.bBlend/100;
                  this.low+=tau*120*(x-this.low);this.mid+=tau*550*(x-this.mid);this.high+=Math.min(.85,tau*2300)*(x-this.high);
                  x=this.low*10**((c.bass-50)*.012)+(this.mid-this.low)*10**((c.loMid-50)*.012)+(this.high-this.mid)*10**((c.hiMid-50)*.012)+(x-this.high)*10**((c.treble-50)*.012);
                }else{
                  if(c.od)x=Math.tanh(x*(1+c.drive*.16));
                  if(c.dist)x=Math.max(-.65,Math.min(.65,x*(1+c.gain*.4)));
                }
                if(c.amp)x*=10**((c.ampOutput-50)*.012);
                else x=raw+(x-raw)*c.blend/100;
                this.room+=Math.min(.95,tau*1100)*(x-this.room);
                x+=(x-this.room)*(c.tone-50)*.018;
                if(c.chorus){
                  const a=this.a;
                  a[n%a.length]=x;
                  this.time+=tau*(.15+c.speed*.0285);
                  let pos=(n+a.length-(6+c.chDelay*.3+.04*c.depth*Math.sin(this.time))*s/1000)%a.length;
                  let j=Math.floor(pos);
                  x+=(a[j]+(a[(j+1)%a.length]-a[j])*(pos-j)-x)*c.chMix/100;
                }
                if(c.verb){
                  let wet=0;
                  for(let r=0;r<4;r++){let b=this.b[r],j=n%b.length;wet+=b[j];b[j]=x+b[j]*(.18+.007*c.decay)}
                  x+=(wet*.25-x)*c.mix/100;
                }
                x*=this.d6Level;
                for(let j=0;j<this.eq.length;j++){
                  const e=this.eq[j],y=e.b0*x+e.z[0];
                  e.z[0]=e.b1*(x-y)+e.z[1];e.z[1]=e.b2*x-e.a2*y;x=y;
                }
                if(c.gate2){
                  this.g2=Math.abs(x)>10**((-90+c.gateFloor2*.6)/20)?1:this.g2*(1-1000/(s*(50+5*c.gateRelease2)));
                  x*=this.g2;
                }
                this.out+=(this.volume-this.out)*Math.min(1,450/s);
                x*=this.out;
                this.limit=Math.min(1,this.max/(Math.abs(x)+1e-9),this.limit+1000/(s*(30+c.recovery*4.7)));
                x*=this.limit;
                dst[k]=Number.isFinite(x)?x:0;this.o=Math.max(this.o,Math.abs(dst[k]));
              }
              if(this.n-(this.last||0)>=s/4){
                this.last=this.n;
                const db=v=>Math.max(-120,20*Math.log10(v));
                const j={inputDb:db(this.i),outputDb:db(this.o),closed:this.g1<.01,measuring:this.until>this.n};
                if(this.until&&!j.measuring){j.noise=Math.round(db(this.noise));if(j.noise>-110&&j.noise<-38)j.recommended=Math.max(0,Math.min(100,Math.round((j.noise+96)/.6)));this.until=0}
                j.gr=this.peakGr;j.compIn=db(this.cin);j.compOut=db(this.cout);
                this.cin=this.cout=this.peakGr=0;
                this.port.postMessage(j);this.i=this.o=0;
              }
              return true;
            }
          }
          registerProcessor('live-fx',LiveFX);
        }
        async function phoneFX(op){
          if(op==='connect')return {session:'local'};
          if(op==='stop'){stopUSB();return {}}
          if(op==='start'){
            stopUSB();readings={};
            const md=navigator.mediaDevices;
            if(!md?.getUserMedia)throw Error('USB 오디오 입력 권한이 필요합니다.');
            const ctx=audio=new AudioContext({latencyHint:'interactive'});
            try{
              await ctx.resume();
              const request=async constraints=>{
                const stream=await md.getUserMedia({audio:constraints});
                if(ctx!==audio){stream.getTracks().forEach(t=>t.stop());throw Error('연결 취소')}
                return stream;
              };
              const initial=await request(true);
              initial.getTracks().forEach(t=>t.stop());
              const devices=await md.enumerateDevices();
              const input=devices.find(d=>d.kind==='audioinput'&&/flow[ _-]*8/i.test(d.label));
              if(!input)throw Error('FLOW 8 USB 입력을 찾지 못했습니다. Recording 모드와 앱 권한을 확인하세요. 내장 마이크는 사용하지 않습니다.');
              const channel=Number(ch.value);
              const stream=usbStream=await request({deviceId:{exact:input.deviceId},channelCount:{ideal:10},echoCancellation:false,noiseSuppression:false,autoGainControl:false});
              const track=stream.getAudioTracks()[0];
              usbCount=track.getSettings().channelCount||0;
              if(!/flow[ _-]*8/i.test(track.label)||usbCount<channel)throw Error('FLOW 8 입력 '+usbCount+'채널 확인 · '+channel+'번을 분리할 수 없어 출력을 중지했습니다.');
              const sink=devices.find(d=>d.kind==='audiooutput'&&/flow[ _-]*8/i.test(d.label));
              if(sink&&ctx.setSinkId&&sink.deviceId)await ctx.setSinkId(sink.deviceId);
              else if(!confirm('FLOW 8 USB 출력이 선택됐는지 확인하세요. MON과 MAIN을 낮추고 직접음 및 USB 재입력을 끈 뒤 시작하세요.'))throw Error('출력 취소');
              const url=URL.createObjectURL(new Blob(['('+pedalDSP.toString()+')()'],{type:'text/javascript'}));
              try{await ctx.audioWorklet.addModule(url)}finally{URL.revokeObjectURL(url)}
              if(audio!==ctx||track.readyState!=='live'||ctx.state!=='running')throw Error('USB 오디오 시작 실패');
              const split=ctx.createChannelSplitter(usbCount);
              processor=new AudioWorkletNode(ctx,'live-fx',{outputChannelCount:[1]});
              processor.port.onmessage=e=>{if(ctx===audio)readings=e.data};
              processor.onprocessorerror=()=>{if(ctx===audio)usbLost()};
              processor.port.postMessage(cfg);
              ctx.createMediaStreamSource(stream).connect(split);
              split.connect(processor,channel-1,0);
              processor.connect(ctx.destination);
              track.onended=()=>{if(ctx===audio)usbLost()};
              md.addEventListener('devicechange',usbLost);
              return {engine:2,liveSwitch:true,outputSupport:true,ampSupport:true,gate2Support:true,wahSupport:true};
            }catch(e){if(audio===ctx)stopUSB();throw e}
          }
          if(!processor)throw Error('USB 페달보드 연결이 끊겼습니다.');
          if(op==='set')processor.port.postMessage(cfg);
          else if(op==='measure'){processor.port.postMessage({measure:true});return {measuring:true}}
          else if(op!=='check')throw Error('모바일 효과음 녹음은 지원하지 않습니다.');
          return readings;
        }
        function send(op){
          if(mobileFX)return phoneFX(op);
          const body=JSON.stringify({op,owner,channel:Number(ch.value),settings:cfg});
          const exec=async()=>{
            let res;
            try{
              res=await fetch('http://127.0.0.1:47863/bass-fx',{method:'POST',credentials:'omit',redirect:'error',
                headers:{'Content-Type':'application/json','X-Sooho-Drum':op==='connect'?'connect':session},
                body,keepalive:op==='stop',signal:AbortSignal.timeout(op==='finish'?60000:16000)});
            }catch{throw Error('이 PC의 도우미와 연결할 수 없습니다. 도우미 버전과 실행 상태를 확인하세요.');}
            if(res.ok&&op==='finish'&&res.headers.get('content-type')==='audio/wav')return res.blob();
            const j=await res.json();
            if(!res.ok||op==='finish')throw Error(j.error||'페달보드를 지원하는 PC 도우미가 필요합니다.');
            return j;
          };
          const task=chain.then(exec);
          chain=task.catch(()=>{});
          return task;
        }
        const gate=$('fxGate'),hum=$('fxHum'),measure=$('fxMeasure'),apply=$('fxApply'),advice=$('fxAdvice');
        const promptNoise=advice.textContent;
        let monitoring=false,recommend=null,checking=false;
        function clearMeasurement(){
          recommend=null;apply.hidden=true;
          advice.textContent=promptNoise;
          measure.disabled=!active||!monitoring;
        }
        function meters(j){
          liveComp(j);
          const decibels=[j.inputDb,j.outputDb];
          panel.querySelectorAll('#fxLevels label').forEach((row,i)=>{
            const db=decibels[i];
            row.querySelector('meter').value=Number.isFinite(db)?db:-90;
            row.querySelector('span').textContent=Number.isFinite(db)?(db<=-119?'무음':db.toFixed(1)+' dBFS'):'—';
          });
          const overload=active&&j.inputDb>=-1;
          $('fxLevels').classList.toggle('overload',overload);
          $('fxDetect').classList.toggle('overload',overload);
          $('fxDetect').textContent=!active?'':overload?'입력 과다 · FLOW 8 게인을 낮추세요':!cfg.gate?'게이트 꺼짐':j.closed?'닫힘':'열림';
          if(j.measuring){
            measure.disabled=true;
            advice.textContent='측정 중 · 줄을 계속 막아 주세요.';
          }else if(Number.isFinite(j.noise)){
            measure.disabled=false;
            recommend=j.recommended;
            apply.hidden=!Number.isFinite(recommend);
            const suffix=apply.hidden?(j.noise<=-110?'입력과 채널을 확인하세요.':'입력 잡음이 큽니다. 케이블과 입력 게인을 확인하세요.'):'권장 기준 '+floorText(recommend)+' · 적용하면 게이트가 켜집니다.';
            advice.textContent='잡음 '+j.noise+' dBFS · '+suffix;
          }
        }
        function floorText(n){return (-90+n*.6).toFixed(1)+' dBFS';}
        function monitor(){
          clearTimeout(timer);
          if(!active||checking)return;
          timer=setTimeout(async()=>{
            checking=true;
            try{const j=await send('check');if(active&&!pending)report(j);}
            catch(e){if(active&&!pending)fail(e);}
            finally{checking=false;if(!pending)monitor();}
          },panel.open&&monitoring?400:6000);
        }
        measure.onclick=async()=>{
          clearMeasurement();measure.disabled=true;
          try{report(await send('measure'));}catch(e){fail(e);}
        };
        apply.onclick=()=>{
          if(!Number.isFinite(recommend))return;
          gate.checked=true;cfg.gate=100;
          const field=$('fxThreshold').querySelector('input');
          field.value=recommend;field.dispatchEvent(new Event('input',{bubbles:true}));
          advice.textContent='게이트 기준을 '+floorText(cfg.floor)+'로 적용했습니다.';
        };
        gate.checked=saved.gate!==0;cfg.gate=gate.checked?100:0;
        hum.value=String([50,100].includes(saved.hum)?saved.hum:0);cfg.hum=Number(hum.value);
        gate.onchange=()=>{cfg.gate=gate.checked?100:0;update();};
        hum.onchange=()=>{cfg.hum=Number(hum.value);update();};
        knob($('fxThreshold'),'floor','열림 기준',50,floorText);
        knob($('fxThreshold'),'release','닫힘 시간',30,n=>Math.round(60+n*5.4)+' ms');
        function report(j){
          if(monitoring)meters(j);
          info.textContent=mobileFX?'USB '+usbCount+'채널 · '+ch.value+'번 사용 중 · 모바일 간이 음색': '사용 중 · 입력 '+ch.value+' → USB 1/2 · 드라이버 지연 추정 '+j.ms+' ms'+(j.drops?' · 끊김 '+j.drops+'회':'');
          if(j.full){toast('1시간 녹음 한도에 도달해 저장합니다.');recStop();}
        }
        function fail(e){
          info.textContent=e.message;toast(e.message,6000);
          if(!active)return;
          if(REC.fxTake&&REC.on)recStop();
          if(REC.fxArmed){REC.fxArmed=false;REC.armed=false;recUI();}
          active=false;clearInterval(timer);send('stop').catch(()=>{});render();
        }
        let liveSwitch=false,applied;
        function savePedal(){try{localStorage.setItem(key,JSON.stringify({...cfg,channel:Number(ch.value)}));}catch{}}
        async function update(){
          paintCurve();refreshExtra();
          if(!active)savePedal();
          clearMeasurement();
          if(!active)return;
          if(editing){editing='again';return;}
          do{
            editing=true;
            const next={...cfg},status=$('fxChange');
            const switching=next.amp!==applied.amp||next.model!==applied.model;
            if(switching)status.textContent='기존 소리를 유지하며 전환 중…';
            try{
              const j=await send('set');
              if(j.changeError){
                if(editing!=='again'){
                  showTone(applied);listTones();
                  status.textContent='이전 설정 유지 · '+j.changeError;
                }
              }else{
                applied=next;
                if(switching)status.textContent='적용 완료 · '+amp.selectedOptions[0].textContent+(next.amp===1?' · '+model.selectedOptions[0].textContent:'');
                if(editing!=='again')savePedal();
              }
            }catch(e){fail(e);break;}
          }while(active&&editing==='again');
          editing=false;
        }
        function knob(box,id,title,value,format=n=>n+'%'){
          const row=document.createElement('label');
          if(id==='blend'||id==='tone')row.dataset.driveTrim='1';
          row.innerHTML='<span>'+title+'</span><output></output><input type="range" min="0" max="100" aria-label="'+title+'">';
          const input=row.querySelector('input');
          input.value=Number.isFinite(saved[id])?(id==='level'?Math.min(value,saved[id]):saved[id]):value;
          if(box.tagName==='ARTICLE'||['floor','release','blend','tone','level','boost','ceiling','recovery'].includes(id))dial(row,input);
          const read=()=>{cfg[id]=Number(input.value);
            for(const k of [knobs[id],knobs[id+'B']])if(k){
              Object.assign(k,{input,format,title});
              k.name.textContent=({gateFloor2:'열림 기준',gateRelease2:'닫힘 시간',blend:'효과 비율',wahRate:'속도',wahSense:'감도',level:'출력',boost:'부스트'})[id]||title;
              const digits=format(cfg[id]).split(' ');
              k.num.textContent=digits[0];k.num.dataset.unit=digits[1]||'';
              k.num.style.fontSize=(digits[0].length>5?'.19':digits[0].length>4?'.235':'.28')+'em';
              k.el.setAttribute('aria-label',title);const hint=({drive:'부드러운 왜곡 강도',gain:'강한 왜곡의 양',tone:'높일수록 밝은 음색',blend:'원음에 섞는 효과음의 양',depth:'음이 흔들리는 폭',speed:'흔들리는 빠르기',chDelay:'겹치는 소리의 시차',chMix:'겹치는 소리의 양'})[id];
              k.el.title=hint?title+' · '+hint:title;
              k.el.setAttribute('aria-valuenow',String(cfg[id]));
              k.el.setAttribute('aria-valuetext',format(cfg[id]));
              k.face.style.transform='rotate('+(cfg[id]*2.7-135-(k.zero||0))+'deg)';

            }
            row.style.setProperty('--angle',(cfg[id]*2.7-135)+'deg');row.querySelector('output').textContent=format(cfg[id]);row.style.setProperty('--digits',format(cfg[id]).length>7?'10px':'12px');};
          defaults[id]=value;repaint.push(()=>{input.value=cfg[id];read();});input.oninput=()=>{if((id==='threshold'||id==='ratio')&&cfg.cpCurve){undo=capture();cfg.cpCurve=null;}read();update();};read();box.append(row);
        }
        for(const [id,title,color,params] of [
          ['comp','디지털 컴프레서','#117268',[['threshold','기준 레벨',50,n=>Math.round(-48+.48*n)+' dB'],['ratio','압축비',27,n=>(1+.11*n).toFixed(1)+':1']]],
          ['wah','와우','#875121',[['wahRate','반복 속도',20,n=>(.25+.0475*n).toFixed(2)+' Hz'],['wahSense','연주 감도',45],['wahQ','공명',50],['wahMix','와우 비율',65]]],
          ['od',switches.od.title,'#995809',[['drive','드라이브',28]]],
          ['dist','SIX RIFT D6 · 디스토션','#b43d2c',[['gain','게인',32],['dTone','톤',50],['dLevel','레벨',50,n=>((n-50)*(n<50 ? .48 : .12)).toFixed(1)+' dB'],...['저음','중음','고음'].map((n,i)=>[['dBass','dMid','dTreble'][i],n,50,v=>((v-50)*.24).toFixed(1)+' dB'])]],
          ['chorus','VYLMORA LUNAFIN · 코러스','#245eb5',[['depth','변조 깊이',42],['speed','속도',30,n=>(.15+.0285*n).toFixed(2)+' Hz'],['chDelay','지연 시간',30,n=>(6+.3*n).toFixed(1)+' ms'],['chMix','효과음 비율',30]]],
          ['verb','리버브','#7248a7',[['mix','잔향량',20],['decay','잔향 길이',50]]],
          ['gate2','출력 노이즈 게이트','#185465',[['gateFloor2','출력 열림 기준',50,floorText],['gateRelease2','닫히는 시간',20,n=>(50+5*n)+' ms']]]
        ]){
          const box=document.createElement('article'),sw=document.createElement('button');
          box.style.setProperty('--fx',color);sw.type='button';sw.textContent=id==='gate2'?'출력 노이즈 게이트':title;
          cfg[id]=saved[id]===100?100:0;
          switches[id].source=sw;
          const draw=()=>{if(id==='chorus')lunaLed.dataset.lit=cfg.chorus?'yes':'no';for(const control of [sw,switches[id]])control.setAttribute('aria-pressed',String(!!cfg[id]));};
          defaults[id]=0;repaint.push(draw);
          sw.onclick=()=>{
            if(id==='wah'&&active&&!wahSupported){toast('와우를 사용하려면 PC 도우미를 업데이트하세요.');return;}
            if(id==='gate2'&&active&&!gateSupported){toast('PC 도우미를 다시 실행하세요.');return;}
            cfg[id]=100-cfg[id];draw();update();
          };draw();
          if(id==='gate2')sw.id='fxOutputGate';
          if(id==='od'||id==='dist')box.dataset.drive='1';
          decorate(box,sw,id);box.append(sw);rack.append(box);
          if(id==='wah'){
            const mode=document.createElement('select');
            mode.id='fxWahMode';mode.setAttribute('aria-label','와우 방식');
            mode.add(new Option('반복 · 일정한 속도','0'));mode.add(new Option('연주 반응 · 터치 와우','100'));
            cfg.wahAuto=saved.wahAuto===100?100:0;mode.value=cfg.wahAuto;
            mode.onchange=()=>{cfg.wahAuto=Number(mode.value);update();};
            box.append(mode);const wahSelect=mode.cloneNode(true);
            wahSelect.removeAttribute('id');wahSelect.value=mode.value;wahSelect.className='wSelect';wahSelect.innerHTML='<option value="0">반복 ↻</option><option value="100">터치</option>';wahSelect.value=mode.value;place(wahSelect,1,30,85,45);
            wahSelect.onchange=()=>{mode.value=wahSelect.value;mode.onchange()};
            mode.addEventListener('change',()=>wahSelect.value=mode.value);
          }
          for(const p of params)knob(box,...p);
          if(id==='verb'){
            const tip=document.createElement('small');
            tip.textContent='앞 페달의 소리를 유지하고 잔향을 더합니다.';
            box.append(tip);
          }
        }
        const lcd=document.createElement('div');
        lcd.className='compLCD';
        const mini=document.createElement('button');
        mini.type='button';mini.className='pbMini';mini.setAttribute('aria-label','컴프레서 그래프 확대');
        const compName=document.createElement('strong');compName.className='compName';compName.textContent='COMP PRO';
        quads[0].append(mini,compName);
        const graph=document.createElement('div'),caption=document.createElement('div');
        graph.className='compPlot';caption.className='compCaption';
        lcd.append(graph,caption);
        extras.insertBefore(lcd,extras.firstChild);
        const closeGraph=document.createElement('button');
        closeGraph.type='button';closeGraph.textContent='접기';closeGraph.className='closeGraph';
        lcd.append(closeGraph);
        const paramsPro=[
          ['cpAttack','어택',1,100,10,' ms'],['cpRelease','릴리즈',20,1000,150,' ms'],
          ['cpKnee','소프트 니',0,24,6,' dB'],['cpGain','메이크업',-12,12,0,' dB'],
          ['cpMix','압축음 비율',0,100,100,'%'],['cpRms','감지 방식',0,1,0,'']
        ];
        function proValues(v){
          return {cpCurve:Array.isArray(v.cpCurve)&&v.cpCurve.length===49&&v.cpCurve.every(Number.isFinite)?v.cpCurve.map(limitPoint):null,...Object.fromEntries(paramsPro.map(([k,label,min,max,init])=>[k,Math.min(max,Math.max(min,Math.round(Number.isFinite(v[k])?v[k]:init)))]))};
        }
        Object.assign(cfg,proValues(saved),{touchPro:1});
        const barPro=document.createElement('div');
        barPro.className='proBtns';
        const metersPro=document.createElement('div');
        metersPro.className='proMeters';
        const meterItems=['IN','GR','OUT'].map(label=>{
          const row=document.createElement('div'),fill=document.createElement('i'),num=document.createElement('b');
          row.textContent=label+' ';row.append(num,fill);metersPro.append(row);return {fill,num};
        });
        const controls=document.createElement('div');controls.className='proInputs';
        const fields=paramsPro.map(([key,name,min,max,init,unit])=>{
          const row=document.createElement('label'),val=document.createElement('b'),range=document.createElement('input');
          range.type='range';range.min=min;range.max=max;range.step=1;range.dataset.pm='1';range.setAttribute('aria-label',name);
          row.textContent=name+' ';row.append(val,range);controls.append(row);
          range.oninput=()=>{if(key==='cpKnee'&&cfg.cpCurve){undo=capture();cfg.cpCurve=null;}cfg[key]=+range.value;update()};
          const k=knobs[key];
          if(k){
            Object.assign(k,{input:range,title:name,min,max,format:n=>n+unit});
            k.el.title=name;k.el.setAttribute('aria-label',name);k.el.setAttribute('aria-valuemin',String(min));k.el.setAttribute('aria-valuemax',String(max));
          }
          return ()=>{if(k){
            const n=cfg[key];k.face.style.transform='rotate('+((n-min)*270/(max-min)-135)+'deg)';
            k.num.textContent=n+unit;k.el.setAttribute('aria-valuenow',String(n));k.el.setAttribute('aria-valuetext',n+unit);
          }
          range.value=cfg[key];val.textContent=key==='cpRms'?(cfg[key]?'RMS':'PEAK'):cfg[key]+unit};
        });
        for(const id of ['threshold','ratio']){
          const k=knobs[id],row=document.createElement('label'),v=document.createElement('b'),slider=document.createElement('input');
          slider.type='range';slider.min=0;slider.max=100;slider.dataset.pm='1';slider.setAttribute('aria-label',k.title);
          row.textContent=k.title+' ';row.append(v,slider);controls.append(row);
          slider.oninput=()=>{k.input.value=slider.value;k.input.oninput()};
          fields.push(()=>{slider.value=cfg[id];v.textContent=k.num.textContent});
        }
        function proButton(name,fn){
          const b=document.createElement('button');b.type='button';b.textContent=name;b.onclick=fn;barPro.append(b);return b;
        }
        const bypass=proButton('COMP',()=>switches.comp.source.onclick());
        let free=true,cursor=36,undo=null,compare=null;
        function limitPoint(v,i){return Math.max(-48,Math.min(0,i-36,v))}
        function basePoint(i){
          const db=i-48,o=db+48-.48*cfg.threshold,k=cfg.cpKnee;
          return db-(k&&Math.abs(o)<k/2?(o+k/2)**2/(2*k):Math.max(0,o))*(1-1/(1+.11*cfg.ratio));
        }
        const drawBtn=proButton('자유 그리기',()=>{free=true;paintCurve()});
        const ratioBtn=proButton('압축비 조절',()=>{free=false;undo=capture();setComp({cpCurve:null})});
        proButton('되돌리기',()=>{if(undo){const prev=capture();setComp(undo);undo=prev;free=true;paintCurve()}});

        const capture=()=>({...proValues(cfg),threshold:cfg.threshold,ratio:cfg.ratio,comp:cfg.comp});
        function setComp(settings){
          Object.assign(cfg,settings);
          for(const fn of repaint)fn();
          update();
        }
        const ab=proButton('A 저장',()=>{
          const current=capture();
          if(compare)setComp(compare);
          compare=current;ab.textContent=ab.textContent==='B 듣기'?'A 듣기':ab.textContent==='A 듣기'?'B 듣기':'A 듣기';
        });
        for(const [label,t,r,a,l,k,m] of [['베이스',55,27,25,150,6,90],['슬랩',61,45,5,90,3,75],['클린',46,18,15,210,10,85]]){
          proButton(label,()=>setComp({cpCurve:null,comp:100,threshold:t,ratio:r,cpAttack:a,cpRelease:l,cpKnee:k,cpGain:0,cpMix:m,cpRms:0}));
        }
        proButton('초기화',()=>setComp({...proValues({}),threshold:50,ratio:27}));
        lcd.append(metersPro,barPro,controls);
        const miniGR=document.createElement('span');miniGR.className='miniGR';const miniMeter=document.createElement('i');miniMeter.className='miniMeter';
        const atomMeters=document.createElement('div');atomMeters.className='atomMeter';
        const atomBars=['IN','OUT','GR'].map(text=>{const box=document.createElement('span'),bar=document.createElement('i');box.textContent=text;box.append(bar);atomMeters.append(box);return bar});
        quads[0].append(atomMeters);
        function liveComp(j){
          const gr=cfg.comp&&Number.isFinite(j.gr)?j.gr:0;
          [j.compIn,gr,j.compOut].forEach((db,i)=>{
            const {fill,num}=meterItems[i];
            const good=Number.isFinite(db)&&db>-110;
            const width=good?Math.max(0,Math.min(1,i===1?db/24:(60+db)/60)):0;
            atomBars[[0,2,1][i]].style.setProperty('--cut',100*(1-width)+'%');
            fill.style.transform='scaleX('+width+')';
            num.textContent=good?(i===1&&db>0?'−':'')+db.toFixed(1)+' dB':'—';
          });
          miniGR.textContent='GR '+(-gr).toFixed(1)+' dB';miniMeter.style.width=Math.min(100,Math.abs(gr)/24*100)+'%';
        }
        liveComp({});
        let enlarged=false;
        function zoomGraph(on){
          if(on)returnPedal();lcdValue.hidden=true;enlarged=on;panel.classList.toggle('pbZoom',on);
          if(on&&focused)fit.onclick();if(on)lcd.scrollIntoView({block:'center',behavior:'smooth'});
          else mini.scrollIntoView({block:'center',behavior:'smooth'});
        }
        closeGraph.onclick=()=>zoomGraph(false);
        function paintCurve(){
          const t=-48+.48*cfg.threshold,r=1+.11*cfg.ratio;
          const x=24+cfg.threshold*3.84,y=16+(100-cfg.threshold)*1.44;
          const a=cfg.cpCurve;
          const ey=a?16-3*a[cursor]:16-3*t*(1-1/r);
          const j=Math.max(0,cursor-1),slope=a?a[j+1]-a[j]:1/r;
          const ratioText=Math.abs(slope)<.0001?'∞:1':(1/slope).toFixed(1)+':1';
          knobs.ratio.num.textContent=ratioText;knobs.ratio.num.style.fontSize=ratioText.length>5?'.185em':'.225em';
          drawBtn.setAttribute('aria-pressed',String(free));ratioBtn.setAttribute('aria-pressed',String(!free));
          fields.forEach(f=>f());
          bypass.textContent='COMP';
          bypass.setAttribute('aria-pressed',String(!!cfg.comp));
          const knee=cfg.cpKnee;
          let path='';
          for(let n=0;n<=96;n++){
            const db=n/2-48,over=db-t;
            const cut=(knee&&Math.abs(over)<knee/2?(over+knee/2)**2/(2*knee):Math.max(0,over))*(1-1/r);
            path+=(n?'L':'M')+(24+n*4)+' '+(16-3*(a?(a[n>>1]+a[Math.ceil(n/2)])/2:db-cut)).toFixed(2);
          }
          const color=cfg.comp?'#91ff91':'#ffb379';
          const curve='<svg preserveAspectRatio="none" viewBox="0 0 432 184" width="100%" height="100%"><path stroke="#467779" stroke-width=".9" d="M24 16H408 M24 52H408 M24 88H408 M24 124H408 M24 160H408 M24 16V160 M120 16V160 M216 16V160 M312 16V160 M408 16V160"/><path d="M24 160L408 16" stroke="#86bcc4" stroke-dasharray="4 5"/><path d="'+path+'V160H24Z" fill="'+color+'" opacity=".12"/><path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="4"/><circle cx="'+(a?-50:x)+'" cy="'+y+'" r="9" fill="#ffbc49" stroke="#fff"/><circle cx="'+(a?24+cursor*8:408)+'"  cy="'+ey+'" r="9" fill="#61dfff" stroke="#fff"/>';
          const labels='<g fill="#b8d4da" font-size="11" font-family="monospace"><text x="4" y="14">0</text><text x="0" y="91">-24</text><text x="16" y="178">-48</text><text x="204" y="178">-24</text><text x="399" y="178">0</text><text x="36" y="33">OUT dB</text><text x="308" y="178">IN dB</text></g>';
          graph.innerHTML=curve+labels+'</svg>';mini.innerHTML=curve+'<text x="34" y="47" font-size="32" font-family="monospace" font-weight="bold" fill="#d0f8e0">'+(cfg.cpRms?'RMS':'PEAK')+'</text><text x="34" y="78" font-size="23" fill="#a9d7dc">'+(a?'DRAW':t.toFixed(1)+' dB')+'</text><text x="313" y="146" font-size="25" text-anchor="middle" fill="#84dfff">'+ratioText+'</text></svg>';
          mini.append(miniMeter,miniGR,lcdValue);
          caption.textContent=(a?'입력 '+(cursor-48)+' → 출력 '+a[cursor].toFixed(1)+' dB · 구간 압축비 ':'기준 '+t.toFixed(1)+' dB · 압축비 ')+ratioText+(free?' · 손으로 그리기 · 최대 +12 dB':' · 위아래로 비율 조절');
        }
        function editCurve(area){
          area.onpointerdown=e=>{
            if(!e.isPrimary||e.button!==0)return;
            e.preventDefault();area.setPointerCapture(e.pointerId);
            const rect=area.querySelector('svg').getBoundingClientRect();
            let moved=false;
            const index=m=>Math.max(0,Math.min(48,Math.round(((m.clientX-rect.left)*432/rect.width-24)/8)));
            const output=m=>Math.max(-48,Math.min(0,(16-(m.clientY-rect.top)*184/rect.height)/3));
            const start=capture(),origin=start.cpCurve||Array.from({length:49},(_,i)=>basePoint(i));
            const stroke=new Map();
            area.onpointerup=()=>{if(!moved&&area===mini)zoomGraph(true)};
            function mark(m){
              cursor=index(m);stroke.set(cursor,limitPoint(output(m),cursor));
              const a=origin.slice(),points=[...stroke.keys()].sort((x,y)=>x-y);
              const lo=Math.max(0,points[0]-5),hi=Math.min(48,points[points.length-1]+5);
              if(lo<points[0])points.unshift(lo);
              if(hi>points[points.length-1])points.push(hi);
              for(const i of points)a[i]=stroke.get(i)??origin[i];
              for(let n=1;n<points.length;n++){
                const l=points[n-1],h=points[n];
                for(let i=l+1;i<h;i++)a[i]=a[l]+(a[h]-a[l])*(i-l)/(h-l);
              }
              cfg.cpCurve=a;
            }
            area.onpointermove=m=>{
              if(m.pointerId!==e.pointerId||!area.hasPointerCapture(m.pointerId))return;
              if(!moved&&Math.hypot(m.clientX-e.clientX,m.clientY-e.clientY)<2)return;
              if(!moved){undo=start;if(free)mark(e);if(!cfg.comp)switches.comp.source.onclick()}
              moved=true;
              if(free){mark(m);update()}
              else{
                const input=knobs.ratio.input;
                input.value=Math.round(Math.max(0,Math.min(100,start.ratio+125*(m.clientY-e.clientY)/rect.height)));
                input.oninput();
              }
            };
            area.onlostpointercapture=()=>area.onpointermove=null;
          };
        }
        editCurve(graph);
        editCurve(mini);
        mini.onclick=e=>{if(e.detail===0)zoomGraph(true)};
        paintCurve();
        const mix=panel.querySelector('.fxMix');
        const mixHome=document.createElement('div');mix.before(mixHome);
        const noise=panel.querySelector('.fxNoise'),noiseHome=document.createElement('div');
        noise.before(noiseHome);
        const modules=[...cases,eqBox,pitchPedal,mix,noise];
        const fit=document.createElement('button');fit.type='button';fit.className='rigEdit';fit.textContent='한 판 보기';photo.insertBefore(fit,statusLine);
        let focused=false;
        const spaceBtn=document.createElement('button');spaceBtn.type='button';spaceBtn.className='rigEdit';spaceBtn.hidden=true;spaceBtn.textContent='빈칸 추가';photo.insertBefore(spaceBtn,statusLine);
        let space=0,shapeKey='';
        function saveSpace(){try{localStorage.setItem(shapeKey,String(space))}catch{}}
        spaceBtn.onclick=()=>{if(space>=2)return;space++;saveSpace();fitRig();statusLine.textContent='아래쪽 빈칸으로 기기를 끌어 놓으세요'};

        function fitRig(){
          if(!photo.clientWidth||mix.parentElement!==surface)return;
          const tall=photo.clientWidth<window.innerHeight*.92;
          surface.dataset.shape=tall?'tall':'wide';
          const next=positionKey+'.empty.'+surface.dataset.shape;
          if(next!==shapeKey){shapeKey=next;space=0;try{space=Math.max(0,Math.min(2,parseInt(localStorage.getItem(next))||0))}catch{}}
          spaceBtn.disabled=space>=2;surface.style.setProperty('--spare',space*310+'px');
          const w=tall?820:1440,h=(tall?1290:650)+space*310;
          const scale=Math.min(photo.clientWidth/w,Math.max(.12,(window.innerHeight-(focused?68:100))/h));
          surface.style.zoom=String(scale);surface.style.width=w+'px';
          applyDrag();
        }
        fit.onclick=()=>{
          focused=!focused;panel.classList.toggle('rigOnly',focused);fit.textContent=focused?'설정 보기':'한 판 보기';
          panel.scrollTop=0;fitRig();
        };
        window.addEventListener('resize',fitRig);
        if(typeof ResizeObserver==='function')new ResizeObserver(fitRig).observe(photo);

        const dragKey=()=>positionKey+'.grid12.'+surface.dataset.shape;
        let dragScope='',coords={},dragOwner=null;
        const saveCoords=()=>{try{localStorage.setItem(dragScope,JSON.stringify(coords))}catch{}};
        function moveTo(node,i,rect){
          const p=coords[i];
          if(!p||!p.every?.(Number.isFinite)){node.style.translate='';node.style.zIndex='';return}
          const x=Math.max(0,Math.min(surface.clientWidth-node.offsetWidth,p[0]));
          const height=surface.clientHeight||rect.height,y=Math.max(0,Math.min(height-node.offsetHeight,p[1]));
          node.style.translate=(x-node.offsetLeft)+'px '+(y-node.offsetTop)+'px';
          node.style.zIndex=String(p[2]);
        }
        applyDrag=()=>{
          if(!surface.clientWidth||dragOwner||mix.parentElement!==surface)return;
          const next=dragKey();
          if(next!==dragScope){
            dragScope=next;coords={};
            try{coords=JSON.parse(localStorage.getItem(next))||{}}catch{}
          }
          const rect=surface.getBoundingClientRect();modules.forEach((node,i)=>moveTo(node,i,rect));
        };
        swapOffsets=(a,b)=>{[coords[a],coords[b]]=[coords[b],coords[a]];saveCoords()};
        clearDrag=()=>{coords={};space=0;saveSpace();saveCoords();fitRig();applyDrag()};
        freePlace.onclick=()=>{
          const on=surface.dataset.free!=='yes';surface.dataset.free=on?'yes':'no';chosen=-1;positionPedals();
          freePlace.textContent=on?'자리 교환':'자유 배치';
          statusLine.textContent=on?'기기를 끌어 빈칸에 놓으세요':'자리를 바꿀 페달 두 개를 누르세요';
        };
        function nearestSpace(index,point){
          const node=modules[index],w=node.offsetWidth,h=node.offsetHeight;
          const W=surface.clientWidth,H=surface.clientHeight||surface.getBoundingClientRect().height;
          const others=modules.flatMap((el,j)=>j===index||!el.offsetWidth?[]:[[coords[j]?.[0]??el.offsetLeft,coords[j]?.[1]??el.offsetTop,el.offsetWidth,el.offsetHeight]]);
          let best=null,score=Infinity;
          const xs=[point[0],10,W-w-10],ys=[point[1],10,H-h-10];
          for(const [x,y,a,b] of others){xs.push(x-w-3,x+a+3,x);ys.push(y-h-3,y+b+3,y)}
          for(const rawX of xs)for(const rawY of ys){
            const x=Math.round(Math.min(W-w-8,Math.max(8,rawX))),y=Math.round(Math.min(H-h-8,Math.max(8,rawY)));
            const distance=(x-point[0])**2+(y-point[1])**2;
            if(distance>=score||others.some(([l,t,a,b])=>x<l+a+1&&x+w+1>l&&y<t+b+1&&y+h+1>t))continue;
            best=[x,y,point[2]];score=distance;
          }
          return best;
        }
        modules.forEach((node,i)=>{
          const grip=document.createElement('button');grip.type='button';grip.className='dragGrip';
          grip.setAttribute('aria-label',(node.dataset.pedal||['EQ','옥타버','혼합 출력','잡음 제어'][i-8])+' 이동');node.append(grip);
          grip.onpointerdown=e=>{
            if(dragOwner||e.button!==0||surface.dataset.free!=='yes')return;
            e.preventDefault();grip.setPointerCapture(e.pointerId);
            const rect=node.getBoundingClientRect(),old=coords[i],z=1+Math.max(0,...modules.map((el,n)=>coords[n]?.[2]||0));
            const scale=Number(surface.style.zoom)||1,dx=e.clientX-rect.left-(rect.width-node.offsetWidth*scale)/2,dy=e.clientY-rect.top-(rect.height-node.offsetHeight*scale)/2;
            dragOwner=grip;node.classList.add('lifted');node.style.zIndex=String(z);
            grip.onpointermove=m=>{
              if(m.pointerId!==e.pointerId||dragOwner!==grip)return;
              const viewport=panel.getBoundingClientRect();
              if(m.clientY>viewport.bottom-48)panel.scrollTop+=12;
              if(m.clientY<viewport.top+48)panel.scrollTop-=12;
              const r=surface.getBoundingClientRect();
              coords[i]=[(m.clientX-r.left-dx)/scale,(m.clientY-r.top-dy)/scale,z];
              moveTo(node,i,r);
            };
            const finish=m=>{
              if(dragOwner!==grip||m.pointerId!==e.pointerId)return;
              if(m.type==='pointercancel')coords[i]=old;
              else if(coords[i]!==old){
                const result=nearestSpace(i,coords[i]);
                coords[i]=result||old;
                statusLine.textContent=result?'배치 저장됨 · 소리 처리 순서는 유지됩니다':'빈칸이 부족합니다 · 빈칸 추가를 눌러 주세요';
              }
              node.classList.toggle('lifted',false);dragOwner=null;saveCoords();applyDrag();
            };
            grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=finish;
          };
        });
        if(typeof ResizeObserver==="function"){const boardResize=new ResizeObserver(applyDrag);boardResize.observe(surface)}
        window.addEventListener('resize',applyDrag);
        arrangeBoard=()=>{
          const physical=panel.classList.contains?.('pbReady')&&panel.dataset.view==='pedals'&&skin.value==='studio';
          if(!physical){focused=false;fit.textContent='한 판 보기'}
          if(physical){surface.append(eqBox,pitchPedal,mix,noise);fitRig()}
          else if(mix.parentElement===surface){extras.append(pitchPedal,eqBox);mixHome.after(mix);noiseHome.after(noise);for(const n of modules){n.style.translate='';n.style.zIndex=''}}
          extras.classList.toggle('mounted',!!physical);
        };
        arrangeBoard();
        const faders=$('fxFaders'),limit=$('fxLimit'),dyn=$('fxDynamics');
        knob(faders,'blend','효과음 비율',60);knob(faders,'tone','톤',50);
        knob(faders,'level','출력',50);knob(faders,'boost','추가 부스트',0,n=>'+'+(.12*n).toFixed(1)+' dB');
        knob(dyn,'ceiling','최대 출력',88,n=>(-18+.17*n).toFixed(1)+' dBFS');
        knob(dyn,'recovery','회복 시간',25,n=>Math.round(30+4.7*n)+' ms');
        cfg.limiter=saved.limiter===0?0:100;
        function drawLimit(){
          limit.setAttribute('aria-pressed',String(!!cfg.limiter));
          limit.textContent='자동 리미터';
          dyn.hidden=false;dyn.dataset.idle=cfg.limiter?'no':'yes';
        }
        repaint.push(drawLimit);drawLimit();
        limit.onclick=()=>{cfg.limiter=100-cfg.limiter;drawLimit();update();};
        const amp=$('fxAmp'),model=$('fxModel'),nam=$('fxNam'),b7=$('fxB7'),trim=$('fxTrim');
        amp.value=String([0,1,2].includes(saved.amp)?saved.amp:0);
        model.value=String(Number.isInteger(saved.model)&&saved.model>=0&&saved.model<7?saved.model:2);
        const dB=span=>n=>((n-50)*span/50).toFixed(1)+' dB';
        knob(trim,'ampInput','입력 강도',50,dB(18));
        knob(trim,'ampOutput','출력 보정',50,dB(12));
        const cab=document.createElement('div');
        trim.append(cab);
        knob(cab,'cabinet','4×12 캐비닛',75);
        for(const [k,title,n] of [['bDrive','드라이브',32],['bBlend','효과음 비율',60],['bass','저음',50],['loMid','중저음',50],['hiMid','중고음',50],['treble','고음',50]])knob(b7,k,title,n);
        function selectEngine(){
          cfg.amp=Number(amp.value);cfg.model=Number(model.value);
          nam.hidden=cfg.amp!==1;b7.hidden=cfg.amp!==2;trim.hidden=!cfg.amp;
          cab.hidden=cfg.amp!==1||cfg.model===6;
          $('fxCredit').textContent=cfg.model===6?'NAM 공식 예제 · Steve · 베이스 앰프 모델':'Sean Snaider · CC BY 4.0 · 앰프 시뮬레이션 학습 모델 / Vintage 4×12 · Bastian Karschewski';
          panel.querySelectorAll('[data-drive]').forEach(node=>node.hidden=!!cfg.amp);
          for(const control of [switches.od,switches.dist,...['drive','gain','tone','blend','dTone','dLevel','dBass','dMid','dTreble'].map(k=>knobs[k].el)])control.disabled=!!cfg.amp;
          mix.querySelector('strong').textContent='원음 혼합 · 출력';
          mix.querySelector('.routeHint').textContent=cfg.amp?'앰프 사용 중 · 혼합과 톤은 페달 모드용으로 저장됩니다.':'효과음 비율과 톤은 드라이브와 디스토션이 공유합니다.';
        }
        selectEngine();
        amp.onchange=model.onchange=()=>{selectEngine();update();};
        const tones=[
          ['재즈 · 다크 캐비닛',{amp:1,model:0,ampInput:51,cabinet:100,verb:100,mix:34,decay:31,ampOutput:36}],
          ['팝 · 유리 코러스',{amp:1,model:0,ampInput:54,cabinet:22,chorus:100,speed:24,depth:66,chMix:54,chDelay:35,verb:100,mix:40,decay:60,ampOutput:58}],
          ['펑크 · 짧은 터치 와우',{amp:1,model:1,ampInput:73,cabinet:15,wah:100,wahMix:100,wahRate:20,wahQ:75,wahAuto:100,wahSense:21,ampOutput:67}],
          ['디스코 · 빠른 반복 와우',{amp:1,model:2,ampInput:70,cabinet:38,wah:100,wahMix:100,wahRate:65,wahQ:80,ampOutput:46}],
          ['블루스 · 튜브 크런치',{amp:1,model:1,ampInput:73,cabinet:75,verb:100,mix:23,decay:40,ampOutput:31}],
          ['블루스 록 · 흔들리는 리드',{amp:1,model:3,ampInput:66,cabinet:30,chorus:100,speed:22,depth:45,chMix:44,chDelay:35,verb:100,mix:50,decay:65,ampOutput:55}],
          ['클래식 록 · 브리티시 엣지',{amp:1,model:2,ampInput:64,cabinet:19,ampOutput:45}],
          ['하드 록 · 긴 리드',{amp:1,model:3,ampInput:80,cabinet:97,verb:100,mix:69,decay:86,ampOutput:25}],
          ['메탈 · 날카로운 리프',{amp:1,model:4,ampInput:79,cabinet:14,ampOutput:41}],
          ['메탈 · 두꺼운 벽',{amp:1,model:5,ampInput:77,cabinet:96,chorus:100,speed:10,depth:25,chMix:38,chDelay:8,ampOutput:54}],
          ['펑크 록 · 톱날',{amp:1,model:3,ampInput:58,cabinet:0,ampOutput:41}],
          ['얼터너티브 · 거친 앰프',{amp:1,model:5,ampInput:92,cabinet:33,ampOutput:38}],
          ['사이키델릭 · 느린 스윕',{amp:1,model:4,ampInput:76,cabinet:38,wah:100,wahMix:100,wahRate:7,wahQ:77,verb:100,mix:80,decay:91,ampOutput:49}],
          ['소울 · 깊은 터치 와우',{amp:1,model:0,ampInput:83,cabinet:60,wah:100,wahMix:100,wahRate:20,wahQ:44,wahAuto:100,wahSense:13,ampOutput:45}],
          ['시티팝 · 반짝이는 코러스',{amp:1,model:1,ampInput:52,cabinet:10,chorus:100,speed:44,depth:82,chMix:74,chDelay:35,ampOutput:64}],
          ['발라드 · 홀 리드',{amp:1,model:2,ampInput:54,cabinet:76,verb:100,mix:94,decay:84,ampOutput:45}],
          ['인디 · 테이프 흔들림',{amp:1,model:1,ampInput:59,cabinet:49,chorus:100,speed:94,depth:99,chMix:94,chDelay:35,ampOutput:52}],
          ['슈게이즈 · 잔향 벽',{amp:1,model:5,ampInput:63,cabinet:88,chorus:100,speed:25,depth:77,chMix:66,chDelay:35,verb:100,mix:100,decay:99,ampOutput:51}],
          ['앰비언트 · 느린 물결',{amp:1,model:0,ampInput:57,cabinet:90,chorus:100,speed:13,depth:94,chMix:89,chDelay:35,verb:100,mix:100,decay:100,ampOutput:33}],
          ['컨트리 · 트레블 피킹',{amp:1,model:1,ampInput:61,cabinet:0,verb:100,mix:39,decay:12,ampOutput:43}],
          ['팝 · 앰프 펀치',{amp:1,model:2,ampInput:56,cabinet:55,ampOutput:68}],
          ['재즈 · 둥근 저역',{amp:2,bBlend:100,bDrive:24,ampInput:56,bass:62,loMid:75,hiMid:27,treble:9,ampOutput:71}],
          ['소울 · 빈티지 포화',{amp:2,bBlend:100,bDrive:93,ampInput:78,bass:64,loMid:73,hiMid:19,treble:10,ampOutput:50}],
          ['발라드 · 공간 코러스',{amp:1,model:0,ampInput:55,cabinet:74,chorus:100,speed:15,depth:60,chMix:50,chDelay:35,verb:100,mix:76,decay:87,ampOutput:66}],
          ['펑크 · 금속성 슬랩',{amp:2,bBlend:100,bDrive:56,ampInput:71,bass:61,loMid:12,hiMid:94,treble:100,ampOutput:60}],
          ['펑크 · 터치 와우',{amp:1,model:1,ampInput:84,cabinet:30,wah:100,wahMix:100,wahRate:20,wahQ:70,wahAuto:100,wahSense:22,ampOutput:83}],
          ['디스코 · 반복 와우',{amp:1,model:3,ampInput:77,cabinet:31,wah:100,wahMix:100,wahRate:49,wahQ:76,ampOutput:53}],
          ['퓨전 · 코러스 리드',{amp:1,model:2,ampInput:72,cabinet:61,chorus:100,speed:32,depth:78,chMix:67,chDelay:35,verb:100,mix:54,decay:66,ampOutput:67}],
          ['시티팝 · 유리 피크',{amp:2,bBlend:100,bDrive:54,ampInput:61,bass:40,loMid:28,hiMid:81,treble:89,chorus:100,speed:57,depth:56,chMix:65,chDelay:35,ampOutput:89}],
          ['레게 · 딥 베이스',{amp:2,bBlend:100,bDrive:29,ampInput:63,bass:89,loMid:36,hiMid:2,treble:0,ampOutput:45}],
          ['록 · 앰프 크런치',{amp:1,model:3,ampInput:62,cabinet:26,ampOutput:56}],
          ['하드 록 · 중역 그릿',{amp:2,bBlend:100,bDrive:100,ampInput:91,bass:45,loMid:94,hiMid:69,treble:42,ampOutput:43}],
          ['메탈 · 모던 디스토션',{amp:1,model:5,ampInput:86,cabinet:21,ampOutput:50}],
          ['프로그레시브 · 타이트 리프',{amp:1,model:4,ampInput:69,cabinet:88,ampOutput:56}],
          ['펑크 록 · 찢어지는 피크',{amp:1,model:4,ampInput:87,cabinet:0,chorus:100,speed:16,depth:25,chMix:35,chDelay:35,ampOutput:55}],
          ['그런지 · 거친 캐비닛',{amp:1,model:5,ampInput:76,cabinet:100,ampOutput:43}],
          ['블루스 · 따뜻한 포화',{amp:1,model:1,ampInput:77,cabinet:74,verb:100,mix:28,decay:36,ampOutput:52}],
          ['신스 팝 · 필터 펄스',{amp:1,model:4,ampInput:79,cabinet:19,wah:100,wahMix:100,wahRate:78,wahQ:92,chorus:100,speed:44,depth:73,chMix:65,chDelay:35,ampOutput:70}],
          ['뉴웨이브 · 깊은 물결',{amp:1,model:2,ampInput:63,cabinet:15,chorus:100,speed:72,depth:95,chMix:93,chDelay:35,ampOutput:54}],
          ['앰비언트 · 긴 여운',{amp:1,model:0,ampInput:61,cabinet:50,chorus:100,speed:9,depth:85,chMix:79,chDelay:35,verb:100,mix:100,decay:100,ampOutput:61}]
        ];
        const picker=$('fxTone'),bankKey=key+'.favorites',nameField=$('fxName');
        let bank=[];
        try{const items=JSON.parse(localStorage.getItem(bankKey));if(Array.isArray(items))bank=items;}catch{}
        function listTones(value=''){
          drawQuick();picker.replaceChildren(new Option('장르별 추천 · 내 즐겨찾기',''));
          for(const [label,items,offset] of [['기타',tones.slice(0,20),0],['베이스',tones.slice(20),20],['내 즐겨찾기',bank,40]]){
            const group=document.createElement('optgroup');group.label=label;
            items.forEach(([name],i)=>group.append(new Option(label+' · '+name,String(i+offset))));
            picker.append(group);
          }
          picker.value=value;
          $('fxRemove').disabled=Number(value)<40;
        }
        function showTone(values){
          Object.assign(cfg,{dTone:50,dLevel:50,dBass:50,dMid:50,dTreble:50},values,cleanExtra(values),proValues(values),{touchPro:1});paintCurve();
          for(const fn of repaint)fn();
          gate.checked=!!cfg.gate;hum.value=cfg.hum;
          amp.value=cfg.amp;model.value=cfg.model;selectEngine();
          $('fxWahMode').value=cfg.wahAuto; photo.querySelector('.wSelect').value=cfg.wahAuto;
        }
        const quick=document.createElement('div');
        {
          quick.style.cssText='display:flex;gap:6px;overflow-x:auto;width:100%;padding:4px 0';
          picker.before(quick);
        }
        if(mobileFX){
          if(!saved.channel)ch.value='6';
          info.textContent='FLOW 8 USB · 출력 음량을 낮추고 시작하세요.';
          panel.querySelector('summary').textContent='모바일 USB 연결 방법';
          panel.querySelector('details p').textContent='Recording 모드에서 6R은 5/6, 8R은 7/8을 LINE IN으로 설정하세요. 직접음은 MAIN과 MON에서 줄이고 USB 반환음만 올리세요. 내장 마이크와 스테레오 합산 입력은 사용하지 않습니다.';
          amp.options[1].textContent='모바일 기타 · 베이스';
          amp.options[2].textContent='모바일 베이스 드라이브';
          $('fxCredit').hidden=true;
          $('fxChange').textContent='모바일 간이 모델 · PC와 음색이 다릅니다. 효과음 녹음은 지원하지 않습니다.';
          panel.querySelectorAll('select,button').forEach(el=>el.style.minHeight='44px');
          panel.querySelectorAll('strong').forEach(el=>{if(el.textContent.includes('Spotify'))el.textContent='출력 노이즈 게이트'});
        }
        function drawQuick(){
          quick.replaceChildren();
          bank.forEach(([name],i)=>{
            const b=document.createElement('button');
            b.type='button';b.className='btn';b.textContent='★ '+name;
            b.style.cssText='min-height:48px;flex:none;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;touch-action:manipulation';
            b.onclick=()=>{picker.value=String(40+i);picker.onchange()};
            quick.append(b);
          });
          quick.hidden=!bank.length;
          quick.style.display=bank.length?'flex':'none';
        }
        listTones();
        picker.onchange=()=>{
          if(!picker.value)return;
          const i=Number(picker.value),[name,data]=i<40?tones[i]:bank[i-40];
          const next=i<40?{...defaults,...data,...cleanExtra(cfg),...proValues(cfg),level:cfg.level,boost:cfg.boost,limiter:cfg.limiter,ceiling:cfg.ceiling,recovery:cfg.recovery,gate:cfg.gate,hum:cfg.hum,floor:cfg.floor,release:cfg.release}:outputSettings(data);
          if(active&&((next.wah&&!wahSupported)||(next.gate2&&!gateSupported)||(!liveSwitch&&(next.amp!==cfg.amp||next.model!==cfg.model)))){
            listTones();toast('PC 도우미 업데이트 후 사용하세요.');return;
          }
          if(i>=40&&(next.level>cfg.level||next.boost>cfg.boost||cfg.limiter&&(!next.limiter||next.ceiling>cfg.ceiling))&&!confirm('저장한 출력 '+next.level+'%, 부스트 +'+(.12*next.boost).toFixed(1)+' dB, 리미터 '+(next.limiter?'켜짐':'꺼짐')+'을 적용할까요?')){listTones();return;}
          nameField.value=i<40?'':name;
          $('fxRemove').disabled=i<40;
          showTone(next);update();
        };
        function writeBank(items,index){
          try{localStorage.setItem(bankKey,JSON.stringify(items));}
          catch{toast('브라우저 저장 공간을 확인하세요.');return;}
          bank=items;listTones(index<0?'':String(40+index));
          toast(index<0?'즐겨찾기를 삭제했습니다.':'이 브라우저에 저장했습니다.');
        }
        $('fxSave').onclick=()=>{
          const name=nameField.value.trim();
          if(!name){nameField.focus();toast('저장할 이름을 입력하세요.');return;}
          const items=bank.slice(),i=items.findIndex(([n])=>n===name);
          if(i>=0&&!confirm(name+' 설정을 덮어쓸까요?'))return;
          const idx=i<0?items.length:i;
          items[idx]=[name,{...cfg}];writeBank(items,idx);
        };
        $('fxRemove').onclick=()=>{
          const idx=Number(picker.value)-40;
          if(idx<0||!confirm(bank[idx][0]+' 즐겨찾기를 삭제할까요?'))return;
          writeBank(bank.filter((_,i)=>i!==idx),-1);nameField.value='';
        };
        ch.onchange=update;
        let holdTimer,held=false,gateSupported=false,wahSupported=false;
        btn.title='짧게 누르면 페달보드 열기 · 0.8초 길게 누르면 연결 켜기·끄기';
        btn.style.touchAction='manipulation';
        btn.oncontextmenu=e=>e.preventDefault();
        btn.onpointerdown=e=>{
          if(!e.isPrimary||e.button!==0)return;
          held=false;
          if(pending)return;
          const wasActive=active;
          btn.setPointerCapture(e.pointerId);
          holdTimer=setTimeout(async()=>{
            held=true;
            if(active!==wasActive||pending)return;
            if(!active){
              await togglePower();
              if(active)toast('페달보드 연결 켜짐');
              return;
            }
            if(REC.fxStarting||REC.arming){toast('녹음 준비가 끝난 후 다시 길게 눌러 주세요.');return;}
            if(REC.fxArmed){REC.armed=REC.fxArmed=false;recUI();}
            if(REC.fxTake&&REC.on){toast('녹음 저장 후 연결을 끕니다.');recStop();}
            if(REC.closing)await recClosed();
            if(REC.closing||REC.on||REC.armed){toast('녹음 종료 후 다시 길게 눌러 주세요.');return;}
            if(active&&!pending){await togglePower();if(!active)toast('페달보드 연결 꺼짐');}
          },800);
        };
        btn.onpointerup=btn.onpointercancel=btn.onlostpointercapture=e=>{if(e.isPrimary)clearTimeout(holdTimer);};
        btn.onclick=e=>{if(held&&e.detail){held=false;return;}if(!panel.open)panel.showModal();loadPhoto();monitor();};
        head.lastElementChild.onclick=()=>panel.close();
        if(standalone){
          $('pedalTitle').textContent='20 · 수호의 페달보드 · LUNAFIN';
          if(!mobileFX)info.textContent='꺼짐 · PC 도우미와 FLOW 8을 연결하세요.';
          head.lastElementChild.textContent='접기';
        }
        window.addEventListener('storage',e=>{
          if(e.key!==bankKey)return;
          try{const items=JSON.parse(e.newValue||'[]');if(Array.isArray(items)){bank=items;listTones()}}catch{}
        });
        power.onclick=togglePower;
        async function togglePower(){
          if(pending)return;
          if(REC.armed||REC.arming||REC.on||REC.closing||REC.fxStarting){
            info.textContent='녹음 또는 녹음 준비를 먼저 종료하세요. 출력은 0으로 줄일 수 있습니다.';if(!panel.open)toast(info.textContent);return;
          }
          pending=true;render();
          try{
            if(active){
              clearInterval(timer);await send('stop');active=false;
              info.textContent=mobileFX?'USB 효과 꺼짐':'꺼짐 · 다음 녹음은 기존 입력을 사용합니다.';
            }else{
              owner=crypto.randomUUID();
              session=(await send('connect')).session;
              if(!session)throw Error('PC 도우미 업데이트가 필요합니다.');
              const result=await send('start');
              if(!result.outputSupport){await send('stop');throw Error('출력과 리미터를 지원하는 PC 도우미로 업데이트하세요.');}
              wahSupported=!!result.wahSupport;
              if(!wahSupported&&cfg.wah){await send('stop');throw Error('와우를 사용하려면 PC 도우미를 다시 실행하세요.');}
              fxExtra=mobileFX||!!result.extraSupport;d6Support=mobileFX||!!result.d6Support;curveSupport=mobileFX||!!result.curveSupport;proActive=mobileFX||!!result.touchPro;
              gateSupported=!!result.gate2Support;
              if(!gateSupported&&cfg.gate2){await send('stop');throw Error('출력 게이트를 사용하려면 PC 도우미를 다시 실행하세요.');}
              liveSwitch=!!result.liveSwitch;applied={...cfg};
              active=true;monitoring=result.engine===2;
              if(!monitoring||(cfg.amp&&!result.ampSupport)){await send('stop');active=false;throw Error('PC 도우미를 새 버전으로 다시 실행하세요.');}
              report(result);monitor();
              await update();
            }
          }catch(e){fail(e);}finally{pending=false;render();monitor();}
        };
        window.addEventListener('pagehide',()=>{if(mobileFX)stopUSB();if(active){clearInterval(timer);active=false;send('stop').catch(()=>{});render();}});
        render();
        return {send,fail,get active(){return active;},get pending(){return pending;}};
      };
