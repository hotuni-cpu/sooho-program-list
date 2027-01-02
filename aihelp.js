/* 공용 AI 도우미 — 수호의 프로그램 1·2·3번이 함께 쓴다 (2026-11-29, Claude).
 *
 * claude.ai 「수호의 프로그램 리스트」 안에서 열면 페이지가 '보고 있는 사람의 Claude'에게 물을 수 있다(sample).
 *  - 주인(수호)이 열면: 인식 엔진이 확실하지 않은 숫자·못 읽은 가사를 그림으로 모아 실시간으로 묻고,
 *    답을 악보에 반영하고, 숫자 모양은 학습 데이터(ScoreLearn)에 넣어 다음부터 엔진이 혼자 맞히게 한다.
 *  - 다른 사람이 열면: 묻지 않고, 확실하지 않았던 부분(작은 그림 + 엔진 추측 + 모양 특징)을 그 사람 칸(usage/<id>)에 기록.
 *  - 주인이 다음에 열면 [다른 사람 기록 검사·학습]으로 Claude가 그 기록을 검사하고, 엔진이 틀린 것은 맞는 답으로 가르친다.
 *  - 모든 질문·답·고침·메모는 기록(journal, 주인만 쓰기)에 남는다. 주인의 고침(ScoreLearn.logAnswer)도 함께 기록.
 * ChatGPT: 관리자 전용 서버 키로 켠 경우에만 불확실한 TAB 숫자/누락 가사를 검토한다.
 * GPT 후보는 사람 확정 전 학습 데이터와 분리하고, 이전 값과 원본 위치를 기록한다.
 * AI 가 하나도 없으면 아무것도 묻지 않고 기록만 남긴다.
 *
 *   AIHelp.init()                          -> Promise<상태>  {ai, owner, cloud, id}
 *   AIHelp.improve(models, canvases, opt)  인식 결과를 AI로 보강(주인) 또는 기록(다른 사람)
 *   AIHelp.reviewPending(onStatus)         다른 사람 기록 검사·학습 (주인)
 *   AIHelp.note(text, ctx)                 수호의 메모·요청 기록 (+ 그 곡 질문에 함께 전달)
 *   AIHelp.record(kind, data)              기록 남기기
 *   AIHelp.panel(host, opt)                작은 상태·버튼 화면 */
(function (root) {
  'use strict';
  const LOCAL = 'sooho.aihelp.local';           // Claude 밖·연결 실패 때 이 기기에 남기는 기록
  const NOTES = 'sooho.aihelp.notes';           // 곡별 메모 (이 기기)
  const S = { ready: null, sample: null, db: null, user: null, owner: false, id: null, limits: null, listeners: [], asked: 0, taught: 0, recorded: 0 };
  const now = () => Date.now();
  const key = () => now().toString(36) + Math.random().toString(36).slice(2, 7);
  const songKey = t => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 80) || '(제목 없음)';
  const notify = () => S.listeners.forEach(f => { try { f(state()); } catch (e) { /* 무시 */ } });
  const claudeLive = () => !!S.sample && S.owner;
  const GPT_HOST = 'https://sooho-sound.hotuni.workers.dev/gpt';
  const OWNER_EDITS = 'sooho.gpt.owner-edits.v1';
  const GPT_LOCAL = 'sooho.gpt.private-export.v1';
  let gptKey = '', gptInfo = null, gptLast = [];
  const gptLive = () => !!(S.owner && !claudeLive() && gptKey && gptInfo && gptInfo.ok);
  async function connectGpt(k) {
    await init();
    if (!S.owner || claudeLive()) throw Error('깃허브 관리자 기기에서만 연결할 수 있어요');
    const token = String(k || '').trim();
    if (token.startsWith('sk-')) throw Error('OpenAI API 키 대신 검토 전용 키를 사용하세요');
    if (token.length < 24 || token.length > 512) throw Error('검토 전용 키가 필요해요');
    const r = await fetch(GPT_HOST + '/status', {headers:{Authorization:'Bearer ' + token}, cache:'no-store', signal:AbortSignal.timeout(12000)});
    const v = await r.json(); if (!r.ok || !v.ok) throw Error(v.error || 'GPT 연결 실패');
    gptKey = token; gptInfo = v; notify(); setTimeout(()=>resumeReviews().catch(()=>{}),2000); return v;
  }
  function disconnectGpt() { gptKey = ''; gptInfo = null; gptLast = []; notify(); }
  async function gptAsk(prompt, img) {
    if (!gptLive()) throw Error('GPT 검토 미연결');
    const token = gptKey, image = await toDataUrl(img);
    if (!gptLive() || token !== gptKey) throw Error('GPT 연결이 종료되었어요');
    const r = await fetch(GPT_HOST + '/review', {method:'POST', headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({prompt:String(prompt).slice(0,18000),images:[image]}), signal:AbortSignal.timeout(55000)});
    const v = await r.json(); if (!r.ok || !v.ok) throw Error(v.error || 'GPT 검토 실패');
    if (token !== gptKey || !gptLive()) throw Error('GPT 연결이 종료되었어요');
    if (gptInfo) gptInfo.used = (gptInfo.used || 0) + 1;
    return v.result;
  }
  // 기존 수동 수정은 개인 판단 참고. 미분류 기록은 원본 판독의 정답으로 사용하지 않는다.
  const EDIT_FIELDS=['title','song','kind','type','src','bar','measure','beat','beatIndex','track','part','partKind','partIndex','originalMeasure','instrument','string','fret','chord','bpm','tempo','unit','before','after','was','now','from','to','old','new','label','answer','why','note','reason','category','value','engineGuess','gptProposal','action','units','pitch','tie','rest','duration','notes','text','confirmed'];
  // 허용된 음악 필드만, 작은 깊이/길이로 보존한다. 원본 파일·키 등 임의 필드는 전달하지 않는다.
  function editValue(v,depth=0) {
    if(typeof v==='string')return v.slice(0,240);
    if(typeof v==='number')return Number.isFinite(v)?v:undefined;
    if(typeof v==='boolean'||v===null)return v;
    if(depth>=2||!v||typeof v!=='object')return undefined;
    if(Array.isArray(v))return v.slice(0,16).map(x=>editValue(x,depth+1)).filter(x=>x!==undefined);
    const o={};for(const k of EDIT_FIELDS){const q=editValue(v[k],depth+1);if(q!==undefined)o[k]=q;}
    return Object.keys(o).length?o:undefined;
  }
  const validFp=v=>typeof v==='string'&&/^f[0-9]{1,7}-[0-9a-f]{256}$/.test(v);
  const validProof=v=>typeof v==='string'&&/^sha256:[0-9a-f]{64}$/.test(v);
  const validPosition=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1;
  function verdictRef(o){
    if(!o?.title||!validFp(o.fp)||!validPosition(o.x)||!validPosition(o.y)||typeof o.type!=='string')return null;
    const ref={title:songKey(o.title),type:o.type.slice(0,40),fp:o.fp,x:+o.x.toFixed(4),y:+o.y.toFixed(4),proof:validProof(o.sourceHash)?o.sourceHash:null};
    return ref;
  }
  const verdictTarget=ref=>ref&&JSON.stringify([ref.title,ref.type,ref.fp,ref.x,ref.y,ref.proof||'legacy']);
  const sourceImage=v=>typeof v==='string'&&v.length<=1300000&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)?v:null;
  const sameVerdict=(a,b)=>a?.classification===b?.classification&&a?.example?.value===b?.example?.value&&a?.at===b?.at;
  const validFret=v=>typeof v==='string'&&/^(?:[0-9]|1[0-9]|2[0-4])$/.test(v)?v:null;
  function ownerEditEntry(o) {
    if(!S.owner||!o||o.ai||o.by==='GPT'||o.by==='Claude')return null;
    const x=editValue(o);
    if(!x||(!x.title&&!x.song)||!Object.keys(x).some(k=>!['title','song','src'].includes(k)))return null;
    const classification=o.kind==='owner-verdict'?(o.confirmed===true&&o.category==='preference'?'preference':o.confirmed===true&&o.category==='objective'&&sourceImage(o.source)?'objective':'uncertain'):'unclassified-owner-edit';
    const at=Number(o.t||o.at)||now();
    if(o.kind==='owner-verdict'&&o.origin==='private-lab'&&o.parentKind==='owner'&&/^[0-9a-f]{64}$/.test(o.parent)){
      // A completion has no pixel proof. Use its identity only for personal
      // choices and revocations, never as a reusable symbol or training page.
      return {at,classification:classification==='preference'?'preference':'uncertain',example:x,
        ref:{title:songKey(o.title),type:o.type,completion:true},target:'owner:'+o.parent};
    }
    const ref=o.kind==='owner-verdict'?verdictRef(o):null;
    return {at,classification,example:x,...(ref?{ref,target:verdictTarget(ref)}:{})};
  }
  function storeOwnerEdits(es) {
    try {
      const list=JSON.parse(localStorage.getItem(OWNER_EDITS)||'[]'), by=new Map();
      for(const z of (Array.isArray(list)?list:[]).concat(es)){
        if(!z?.example)continue;
        const id=z.target?'target:'+z.target:z.classification+'|'+JSON.stringify(z.example),prev=by.get(id);
        if(!prev||prev.at<z.at)by.set(id,z);
        else if(z.target&&prev.at===z.at&&!sameVerdict(prev,z))by.set(id,{...prev,classification:'uncertain',conflict:true,example:{...prev.example,confirmed:false,category:'uncertain'}});
        else if(!z.target&&prev.at===z.at)by.set(id,z);
      }
      const raw=JSON.stringify([...by.values()].sort((a,b)=>a.at-b.at).slice(-300));
      localStorage.setItem(OWNER_EDITS,raw);
      return localStorage.getItem(OWNER_EDITS)===raw;
    }catch(e){return false;}
  }
  function currentOwnerEdits(){
    if(!S.owner)return [];
    try{const a=JSON.parse(localStorage.getItem(OWNER_EDITS)||'[]');return Array.isArray(a)?a:[];}catch(e){return [];}
  }
  // 반복된 확정 전사 오류와 개인 취향을 별개 후보로 집계. 후보만 만들며 공용 모양 학습에 쓰지 않는다.
  function ownerLearningSummary(){
    if(!S.owner)return null;
    const rows=currentOwnerEdits(),objective=new Map(),preference=new Map();
    const add=(map,key,fields,r)=>{
      const v=map.get(key)||{...fields,targets:new Set(),pages:new Set(),songs:new Set()};
      v.targets.add(r.target);if(r.ref.fp)v.pages.add(r.ref.fp);v.songs.add(r.ref.title);map.set(key,v);
    };
    const counts={objective:0,preference:0,unclassified:0,uncertain:0,conflicts:0};
    for(const r of rows){
      if(!r?.example)continue;
      if(r.conflict)counts.conflicts++;
      if(r.classification==='objective')counts.objective++;
      else if(r.classification==='preference')counts.preference++;
      else if(r.classification==='uncertain')counts.uncertain++;
      else counts.unclassified++;
      if(!r.target||!r.ref||r.conflict)continue;
      const e=r.example,type=r.ref.type,value=e.value;
      if(r.classification==='objective'&&validProof(r.ref.proof)){
        // 임의 자연어/마디 구조를 정답 숫자로 오해하지 않도록 타입별 단일 기호만 집계.
        const from=type==='digit'?validFret(e.engineGuess):type==='chord'?literalChord(e.engineGuess):null;
        const to=type==='digit'?validFret(value):type==='chord'?literalChord(value):null;
        if(from&&to&&from!==to)add(objective,JSON.stringify([type,from,to]),{type,from,to},r);
      }else if(r.classification==='preference'&&typeof value==='string'&&value){
        if(r.ref.completion&&(!r.ref.title||value.length>=240))continue;
        const context=[String(e.partKind||''),String(e.partIndex??''),String(e.instrument||'')].join('|');
        if(r.ref.completion)add(preference,JSON.stringify(['completion',type,context,value]),{type,context,value,completion:true},r);
        else add(preference,JSON.stringify([type,context,value]),{type,context,value},r);
      }
    }
    const summarize=(m,independent)=>[...m.values()].filter(v=>v.targets.size>=2&&(!independent||v.pages.size>=2)&&(!v.completion||v.songs.size>=2)).map(v=>{
      const {targets,pages,songs,...fields}=v;return {...fields,examples:targets.size,distinctPages:pages.size,distinctSongs:songs.size,candidateOnly:true};
    }).sort((a,b)=>b.examples-a.examples).slice(0,50);
    return {counts,objectiveCandidates:summarize(objective,true),preferenceCandidates:summarize(preference,false),confirmedAccuracy:null,preferenceMatch:null};
  }
  function rememberOwnerEdit(o) { const e=ownerEditEntry(o);return !!e&&storeOwnerEdits([e]); }
  function recoverOwnerEdits() {
    if(!S.owner)return;
    try{
      const log=JSON.parse(localStorage.getItem('sooho.fixlog.v1')||'[]');
      if(Array.isArray(log))storeOwnerEdits(log.slice(-300).map(o=>ownerEditEntry(Object.assign({kind:'user-fix',src:'viewer'},o))).filter(Boolean));
    }catch(e){}
  }
  function digitPriority(it) {
    const d=it.d, score=Number(d.score), margin=Number(d.margin);
    return (d.reject || it.guess==null ? 1000 : 0) + (d.guessed||d.guess||d.inferred||d.synthetic||d.filled ? 500 : 0) + (Number.isFinite(score)?(1-Math.max(0,Math.min(1,score)))*100:100) + (Number.isFinite(margin)?(1-Math.max(0,Math.min(1,margin)))*10:10);
  }
  function undoGpt() {
    const list=gptLast.splice(0);
    for(const it of list){Object.assign(it.target,it.before);delete it.target.gptBefore;}
    if(list.length) record('gpt-undo',{n:list.length});
    return list.length;
  }
  // 실시간으로 묻고 배우는가: 주인(수호)의 Claude
  function state() { return { archCount: S.archCount || 0, archMsg: S.archMsg || '', ai: claudeLive() || gptLive(), claude: claudeLive(), gpt: gptLive(), gptInfo: gptInfo ? {model:gptInfo.model,used:gptInfo.used,limit:gptInfo.limit} : null, anyAi: !!S.sample || gptLive(), owner: S.owner, cloud: !!S.db, id: S.id, asked: S.asked, taught: S.taught, recorded: S.recorded }; }

  /* 깃허브 버전(클로드 밖)에서 수호 기기(관리자 암호)는 R2 저장소(r2db.js)를 클로드 db 대신 (2026-12-16) */
  function use(name) { if (root.claude && typeof root.claude.use === 'function') return root.claude.use(name).catch(() => null);
    const R = root.SoohoR2; if (R && (name === 'db' || name === 'user')) return R[name]().catch(() => null); return Promise.resolve(null); }
  let study=null,studyStatus='',boundKey='',studyReadAfter='',studyPulling=false;
  const studyKey=()=>String(localStorage.getItem('sooho.shKey')||localStorage.getItem('gpv.soundKey')||'').trim();
  const idleBlock=()=>!!root.__soohoBusy?.();
  async function reviewCorrection(d){
    if(!gptLive()||idleBlock()||gptInfo.used>=gptInfo.limit)return null;
    const token=gptKey;
    const evidence=JSON.stringify({type:d.type,bar:d.bar,before:d.before,after:d.after});
    if(evidence.length>15000)return null;
    const res=await fetch(GPT_HOST+'/review',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({mode:'correction',prompt:evidence,images:[]}),signal:AbortSignal.timeout(55000)});
    if(!res.ok||!gptLive()||token!==gptKey)return null;
    const z=(await res.json()).result;
    if(!['agree','disagree','uncertain'].includes(z?.decision)||typeof z.reason!=='string'||!z.reason.trim())return null;
    if(gptInfo)gptInfo.used++;
    return {decision:z.decision,reason:z.reason.slice(0,500),method:'GPT',model:gptInfo?.model||'',scope:'change-only'};
  }
  async function openStudy(){
    if(!root.SoohoStudy||!S.owner||!S.db||claudeLive()||!studyKey())return null;
    if(study&&boundKey===studyKey())return study;
    const auth=studyKey();
    const client=root.SoohoStudy.client({key:studyKey,owner:()=>S.owner&&!!S.db&&studyKey()===auth&&!claudeLive(),
      busy:idleBlock,review:reviewCorrection,status:q=>{
        studyStatus='뮤직런 · 이번 접속 저장 확인 '+q.checked+'건 · 대기 '+q.pending+'건'+(q.error?' · '+q.error:'');
        notify();
      }});
    if(!await client.start()||auth!==studyKey())return null;
    study=client;boundKey=auth;studyReadAfter='';
    studyStatus='뮤직런 · 전송 대기 '+client.state().pending+'건';notify();
    return client;
  }
  async function confirmStudy(data,at){
    await init();const c=await openStudy();if(!c)return false;
    return c.enqueue('owner',data,at);
  }
  // A content hash proves the stored envelope, not that a judgment is
  // linked to the original candidate. The viewer import must make the same
  // distinction as the administrator's research history.
  const studyId=id=>typeof id==='string'&&/^[0-9a-f]{64}$/.test(id);
  function verdictIndexRows(index){
    const rows=new Map();
    for(const row of index){
      const parent=row.parent??null,parentKind=row.parentKind??null,prev=rows.get(row.id);
      if(!prev)rows.set(row.id,{id:row.id,parent,parentKind,conflict:false});
      else if(prev.parent!==parent||prev.parentKind!==parentKind)prev.conflict=true;
    }
    return [...rows.values()];
  }
  function verdictBodyMatches(row,o){
    const d=o?.data;
    if(o?.v!==1||o.kind!=='verdict'||!Number.isSafeInteger(o.t)||o.t<=0||
      !d||typeof d!=='object'||Array.isArray(d)||d.kind!=='owner-verdict'||
      !['objective','preference','uncertain'].includes(d.category)||
      (d.confirmed!=null&&typeof d.confirmed!=='boolean')||
      typeof d.title!=='string'||!d.title.trim()||typeof d.type!=='string'||!d.type.trim())return false;
    // An untyped legacy verdict has no index link; never fabricate one.
    if(d.parentKind==null)return row.parent===null&&row.parentKind===null&&(!d.parent||studyId(d.parent));
    return ['owner','candidate'].includes(d.parentKind)&&studyId(d.parent)&&
      row.parent===d.parent&&row.parentKind===d.parentKind;
  }
  async function objectiveSourceMatches(c,d,parents,active){
    if(d.origin!=='private-lab'||d.parentKind!=='candidate'||!studyId(d.parent)||
      !['digit','lyric','measure','chord','tempo'].includes(d.type)||
      !validFp(d.fp)||!validPosition(d.x)||!validPosition(d.y)||
      !validProof(d.sourceHash)||!sourceImage(d.source)||
      typeof d.value!=='string'||!d.value.trim()||(d.type==='digit'&&!validFret(d.value.trim())))return false;
    if(!parents.has(d.parent)){
      // Bound parent reads to this event and reuse one content-addressed
      // candidate for multiple judgments. Failed reads remain retryable.
      try{parents.set(d.parent,await c.read('candidate',d.parent));}catch(_){parents.set(d.parent,null);}
    }
    if(!active())return false;
    const p=parents.get(d.parent),r=p?.data;
    if(p?.v!==1||p.kind!=='candidate'||!Number.isSafeInteger(p.t)||p.t<=0||
      !r||typeof r!=='object'||Array.isArray(r)||r.title!==d.title||
      !['pending','gpt-proposal','measure-pending'].includes(r.kind))return false;
    const fields=r.kind==='pending'?[['digits','digit'],['lyrics','lyric']]:[['answers',null],['unresolved',null]];
    for(const [field,type] of fields){
      if(r[field]==null)continue;
      if(!Array.isArray(r[field])||r[field].slice(0,100).some(v=>!v||typeof v!=='object'||Array.isArray(v)))return false;
    }
    return fields.some(([field,type])=>Array.isArray(r[field])&&r[field].slice(0,100).some(v=>
      (type||v.type||v.kind)===d.type&&sourceImage(v.source||v.png)===d.source&&v.sourceHash===d.sourceHash&&
      ['fp','x','y','measure','originalMeasure','partKind','partIndex'].every(k=>(v[k]??null)===(d[k]??null))));
  }
  async function pullStudy(){
    if(studyPulling)return;
    studyPulling=true;
    try{await pullStudyOnce();}finally{studyPulling=false;}
  }
  async function pullStudyOnce(){
    const c=await openStudy();if(!c||idleBlock())return;
    const auth=boundKey,active=()=>c===study&&S.owner&&studyKey()===auth&&boundKey===auth&&!idleBlock();
    if(!active())return;
    const index=verdictIndexRows(await c.list('verdict')).slice(0,300),fresh=[],parents=new Map();
    if(!active())return;
    const cacheKey='sooho.study.received.'+await root.SoohoStudy.hash('verdict:'+auth);
    if(!active())return;
    const seen=new Set(JSON.parse(localStorage.getItem(cacheKey)||'[]'));
    // If the first 16 are held, do not starve the remaining history.
    // Rotate only at an existing event; do not poll or mark holds received.
    const start=index.findIndex(r=>r.id===studyReadAfter)+1,rows=index.slice(start).concat(index.slice(0,start));
    let held=0,deviceHeld=0,deviceChecked=0,attempts=0,last='',exhausted=true;
    for(const row of rows){
      if(!active())return;
      if(attempts>=16){exhausted=false;break;}
      last=row.id;
      if(seen.has(row.id))continue;
      if(row.conflict){held++;continue;}
      attempts++;
      let o;
      try{o=await c.read('verdict',row.id);}catch(_){if(!active())return;held++;continue;}
      if(!active())return;
      if(!verdictBodyMatches(row,o)){held++;continue;}
      const d=o.data;
      if(d.category==='objective'&&d.confirmed===true&&!await objectiveSourceMatches(c,d,parents,active)){
        if(!active())return;
        held++;continue;
      }
      if(!active())return;
      fresh.push({id:row.id,value:{...d,t:Number.isFinite(d.t)&&d.t>0&&d.t<=now()+86400000?d.t:o.t,verdictId:row.id}});
    }
    if(!active())return;
    if(fresh.length){
      const records=fresh.map(x=>x.value).sort((a,b)=>a.t-b.t);
      const received=new Set();
      await importFile({text:async()=>JSON.stringify({records})},true,active,received);
      if(!active())return;
      const confirmed=fresh.filter(x=>received.has(x.id));
      deviceHeld+=fresh.length-confirmed.length;
      confirmed.forEach(x=>seen.add(x.id));
      if(confirmed.length){
        const raw=JSON.stringify([...seen].slice(-500));
        try{localStorage.setItem(cacheKey,raw);if(localStorage.getItem(cacheKey)!==raw)throw Error('receipt');deviceChecked=confirmed.length;}
        catch(_){deviceHeld+=confirmed.length;}
      }
    }
    // A hold is a read-only R2 record, not a local correction or a receipt.
    // No timer retry: the next existing focus/online event can recheck it.
    studyReadAfter=exhausted?'':last;
    if(held||deviceHeld||fresh.length){
      studyStatus='뮤직런 · 이번 판단 기기 수신 확인 '+deviceChecked+'건 · 원본·연결 대조 보류 '+held+'건 · 기기 저장·수신 확인 보류 '+deviceHeld+'건 · 비공개 원기록 보존';
      notify();
    }
  }
  async function resumeReviews(){
    const c=await openStudy();if(!c||!gptLive()||idleBlock())return;
    const [all,done]=await Promise.all([c.list('owner'),c.list('review')]);
    const reviewed=new Set(done.map(r=>r.parent).filter(Boolean));
    for(const r of done.filter(r=>!r.parent).slice(0,100)){
      if(idleBlock()||!gptLive()||c!==study)return;
      reviewed.add((await c.read('review',r.id)).data.parent);
    }
    for(const r of all){
      if(idleBlock()||!gptLive()||c!==study)return;
      if(reviewed.has(r.id)||c.reviewQueued(r.id))continue;
      const o=await c.read('owner',r.id);
      await c.tryReview(r.id,o.data);
      if(gptLive()&&gptInfo.used<gptInfo.limit&&c===study&&c.reviewQueued(r.id))setTimeout(()=>resumeReviews().catch(()=>{}),30000);
      break;
    }
  }
  function init() {
    if (S.ready) return S.ready;
    S.ready = Promise.all([use('sample'), use('db'), use('user')]).then(([sample, db, user]) => {
      S.sample = sample; S.db = db; S.user = user;
      return user ? Promise.all([user.isOwner().catch(() => false), user.id().catch(() => null)]) : [false, null];
    }).then(([owner, id]) => {
      S.owner = !!owner; S.id = id; if(S.owner)recoverOwnerEdits();
      if (S.sample && S.sample.limits) return S.sample.limits().then(l => { S.limits = l; }).catch(() => {});
    }).then(() => { hookLearn(); notify();
      if(S.owner&&root.SoohoStudy&&!claudeLive())setTimeout(()=>pullStudy().catch(()=>{}),3500);
      return state(); }).catch(() => state());
    return S.ready;
  }

  // ---------- 기록 ----------
  function localPush(o) {
    try { const a = JSON.parse(localStorage.getItem(LOCAL) || '[]'); a.push(o); while (a.length > 300) a.shift(); localStorage.setItem(LOCAL, JSON.stringify(a)); } catch (e) { /* 무시 */ }
  }
  function localGptPush(o) {
    try { const a=JSON.parse(localStorage.getItem(GPT_LOCAL)||'[]');a.push(o);let raw=JSON.stringify(a);
      while(a.length>1&&(a.length>100||raw.length>1000000)){a.shift();raw=JSON.stringify(a);}
      if(raw.length<=1200000){
        while(true){
          try{localStorage.setItem(GPT_LOCAL,raw);return;}
          catch(err){if(err.name!=='QuotaExceededError'||a.length<2)break;a.shift();raw=JSON.stringify(a);}
        }
      }
      S.privateWriteFailed=true;
    }catch(e){S.privateWriteFailed=true;}
  }
  // Remote envelope readback is not a receipt for device import. Keep the
  // private log and its owner summary retryable independently of the receipt.
  // Never evict older private records just to acknowledge a new R2 judgment.
  function saveStudyVerdict(o){
    if(!studyId(o.verdictId))return false;
    try{
      const a=JSON.parse(localStorage.getItem(GPT_LOCAL)||'[]');
      if(!Array.isArray(a))return false;
      const same=(x,y)=>JSON.stringify({...x,importedAt:0})===JSON.stringify({...y,importedAt:0});
      const matching=a.filter(x=>x?.verdictId===o.verdictId);
      if(matching.length)return matching.every(x=>same(x,o));
      const raw=JSON.stringify(a.concat(o));
      if(a.length>=100||raw.length>1200000)return false;
      localStorage.setItem(GPT_LOCAL,raw);
      return localStorage.getItem(GPT_LOCAL)===raw;
    }catch(_){return false;}
  }
  /** kind: 'ai-digits' | 'ai-lyrics' | 'pending' | 'owner-fix' | 'user-fix' | 'note' | 'review' | 'request' */
  function record(kind, data) {
    if (kind === 'owner-fix' && S.owner && data && data.answer) rememberOwnerEdit(data.answer);
    const o = Object.assign({ kind, t: now(), who: S.owner ? '수호' : (S.id ? '다른 사용자' : '이 기기'), page: (location.pathname.split('/').pop() || '') }, data || {}, {kind,who:S.owner?'수호':(S.id?'다른 사용자':'이 기기')});
    S.recorded++; notify();
    return init().then(() => {
      // 관리자 후보와 판정은 개인 내보내기와 뮤직런의 비공개 경로만 쓴다.
      const privateReview=S.owner && ['pending','gpt-proposal','measure-pending','owner-fix','owner-verdict'].includes(kind);
      if(privateReview){
        localGptPush(o);
        if(!claudeLive()&&kind!=='owner-fix'&&(root.SoohoStudy||studyKey())){
          if(!root.SoohoStudy)return false;
          const dest=kind==='owner-verdict'?'verdict':'candidate';
          return openStudy().then(c=>c?.enqueue(dest,o,o.t)).then(Boolean).catch(()=>false);

        }
      }
      if (!S.db) { if(!privateReview)localPush(o); return false; }
      const write = S.owner ? S.db.doc('journal/' + key()).set(o)
        : S.id ? S.db.doc('usage/' + S.id).set({ last: now(), who: '다른 사용자' }, { merge: true }).catch(() => {}).then(() => S.db.doc('usage/' + S.id + '/items/' + key()).set(o)) : Promise.reject(new Error('id'));
      return write.then(() => true).catch(() => {if(!privateReview)localPush(o);return false;});
    });
  }
  // 주인이 프로그램에서 고친 것(ScoreLearn.logAnswer)도 기록
  function hookLearn() {
    const L = root.ScoreLearn; if (!L || L.__aihelp || typeof L.logAnswer !== 'function') return;
    const orig = L.logAnswer; L.__aihelp = true;
    L.logAnswer = function (o) { const r = orig.apply(this, arguments); try { record(S.owner ? 'owner-fix' : 'user-fix', { answer: o }); } catch (e) { /* 무시 */ } return r; };
  }
  /* 2026-12-05 수호: 「지금까지 내가 악보 만들면서 수정해 준 점 … 프로그램에 교육해 줘」 — 살펴보니 1번 뷰어의 🛠 오류 수정 기록이 학습 기록(db journal)에
     한 번도 안 올라갔다: learn.js 를 나중에(고칠 때) 불러오는데 이 고리(hookLearn)는 처음 한 번만 걸어서. → 뷰어가 learn.js 를 불러온 뒤 hook() 을 다시 부르고,
     이 기기에 쌓여 있던 오류 수정 기록(sooho.fixlog.v1) 중 아직 안 올린 것도 한 번 올린다(올린 것은 sent 표시) */
  function hook() { hookLearn(); flushFixlog(); }
  function flushFixlog() {
    if(!S.db||!S.owner||S.flushed)return;S.flushed=true;
    try {
      const k='sooho.fixlog.v1',a=JSON.parse(localStorage.getItem(k)||'[]');
      if(!Array.isArray(a))return;
      recoverOwnerEdits();
      const pending=a.filter(o=>o&&!o.sent).slice(0,30);
      const ident=o=>JSON.stringify(Object.fromEntries(Object.entries(o).filter(([k])=>k!=='sent')));
      (async()=>{
        for(const o of pending){
          if(!S.owner||!S.db||(typeof root.__soohoBusy==='function'&&root.__soohoBusy()))break;
          const ok=await record('owner-fix',{answer:Object.assign({kind:'user-fix',src:'viewer',backlog:true},o)});
          if(!ok)break; // 로컬 기록만 남았으면 다음 연결에서 다시 시도
          // 업로드 중 새 수정이 추가되어도 최신 목록을 다시 읽어 해당 항목만 표시.
          const latest=JSON.parse(localStorage.getItem(k)||'[]'),i=latest.findIndex(z=>z&&!z.sent&&ident(z)===ident(o));
          if(i>=0){latest[i].sent=1;localStorage.setItem(k,JSON.stringify(latest));}
        }
      })().catch(()=>{});
    }catch(e){}
  }

  // ---------- 파일 지문과 고친 답 (같은 파일을 다시 넣으면 고친 답을 그대로) ----------
  /* 악보 그림 지문: 32x32 흑백 평균 해시(1024비트 -> 16진수) + 가로세로 비율. 크기를 바꿔 다시 캡처해도 같게 나오도록 */
  function fingerprint(c) {
    try {
      const t = document.createElement('canvas'); t.width = 32; t.height = 32;
      const x = t.getContext('2d'); x.drawImage(c, 0, 0, 32, 32);
      const d = x.getImageData(0, 0, 32, 32).data, g = []; let sum = 0;
      for (let i = 0; i < d.length; i += 4) { const v = d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114; g.push(v); sum += v; }
      const avg = sum / g.length; let hex = '';
      for (let i = 0; i < g.length; i += 4) hex += ((g[i] < avg ? 8 : 0) | (g[i + 1] < avg ? 4 : 0) | (g[i + 2] < avg ? 2 : 0) | (g[i + 3] < avg ? 1 : 0)).toString(16);
      return 'f' + Math.round(c.width / c.height * 100) + '-' + hex;
    } catch (e) { return null; }
  }
  async function cropProof(c,box,pad=0){
    if(!root.crypto?.subtle||!c||!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite))return null;
    try{
      const x=Math.max(0,Math.floor(box[0]-pad)),y=Math.max(0,Math.floor(box[1]-pad)),X=Math.min(c.width,Math.ceil(box[2]+pad)),Y=Math.min(c.height,Math.ceil(box[3]+pad));
      const w=X-x,h=Y-y;if(w<=0||h<=0||w*h>650000)return null;
      const raw=c.getContext('2d').getImageData(x,y,w,h).data;if(raw.length!==w*h*4)return null;
      const bytes=new Uint8Array(24+raw.length),dv=new DataView(bytes.buffer);
      [c.width,c.height,x,y,w,h].forEach((v,i)=>dv.setUint32(i*4,v));
      bytes.set(raw,24);
      const hash=new Uint8Array(await root.crypto.subtle.digest('SHA-256',bytes));
      return 'sha256:'+Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('');
    }catch(e){return null;}
  }
  const FIXES = {};             // 지문 -> {digits:[{x,y,label}]} (x,y 는 그림 폭·높이에 대한 비율)
  /* db 문서 이름은 200바이트까지인데 지문은 260자라 저장이 통째로 실패했음(2026-11-30 journal ai-error 78건).
     16진수 3자리를 글자 2개로 줄인 이름(약 178자)으로 저장하고, 문서 안 fp 에 원래 지문을 적는다. */
  function fixDocId(fp) {
    fp = String(fp); const m = /^(f\d+-)([0-9a-f]+)$/.exec(fp);
    if (!m) return fp.replace(/[^A-Za-z0-9_\-.~:@+]/g, '').slice(0, 190) || 'x';
    if (fp.length <= 190) return fp;
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', h = m[2]; let s = '';
    for (let i = 0; i < h.length; i += 3) { const v = parseInt((h.substr(i, 3) + '00').slice(0, 3), 16); s += A[v >> 6] + A[v & 63]; }
    return m[1] + 'b' + s;
  }
  let fixesP = null;
  function loadFixes() {
    if (fixesP) return fixesP;
    const fromFile = (typeof fetch === 'function' ? fetch((root.TabScan && document.querySelector('script[src*="aihelp.js"]') ? document.querySelector('script[src*="aihelp.js"]').src.replace(/aihelp\.js.*$/, '') : '') + 'learned-fixes.json', { cache: 'no-cache' })
      .then(r => r.ok ? r.json() : null).then(j => { if (j && j.fixes) Object.keys(j.fixes).forEach(k => { FIXES[k] = j.fixes[k]; }); }).catch(() => {}) : Promise.resolve());
    fixesP = fromFile.then(() => init()).then(() => S.db ? S.db.collection('fixes').get().then(sn => sn.docs.forEach(d => { const v = d.data && d.data(); if (v && v.digits) FIXES[v.fp || d.id] = v; })).catch(() => {}) : null);
    return fixesP;
  }
  /* 같은 파일이면 전에 고친 답을 그 자리 숫자에 그대로 넣음. 넣은 개수 */
  function applyFixes(m, c, fp) {
    const f = fp && FIXES[fp]; if (!f || f.by !== 'Claude 검사' || !f.digits) return 0;
    let n = 0;
    f.digits.forEach(q => {
      const x = q.x * c.width, y = q.y * c.height, st = (m.staves || []).find(s => y >= s.top - s.gap && y <= s.bot + s.gap), G = st ? st.gap : 12;
      const d = (m.digits || []).filter(d => !d.ignored && !d.merged && Math.abs(d.x - x) < G * .6 && Math.abs(d.y - y) < G * .4).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
      if (!d) return;
      if (q.label == null) { d.reject = true; d.ignored = true; } else { d.label = String(q.label); d.verified = true; d.reject = false; d.fixed = true; }
      n++;
    });
    return n;
  }
  function saveFix(fp, list) {
    if (!fp || !list.length) return Promise.resolve();
    /* db·학습 파일에서 읽어 온 답은 바꿀 수 없는(얼어 있는) 객체일 수 있다 — 그대로 고치면 「object is not extensible」로
       비교·질문이 끊겼음(2026-11-30~12-01 journal ai-error 39건). 복사본을 만들어 합친다. */
    const old = FIXES[fp], cur = Object.assign({}, old || {}, { digits: old && Array.isArray(old.digits) ? old.digits.map(o => Object.assign({}, o)) : [] });
    list.forEach(q => { const i = cur.digits.findIndex(o => Math.abs(o.x - q.x) < .004 && Math.abs(o.y - q.y) < .004); if (i >= 0) cur.digits[i] = q; else cur.digits.push(q); });
    cur.t = now(); cur.by = 'Claude 검사'; cur.fp = fp; FIXES[fp] = cur;
    if (!(S.db && S.owner)) return Promise.resolve();
    // 저장이 안 되더라도 비교·기록(ai-compare)은 끝까지 가게 한다
    try { return S.db.doc('fixes/' + fixDocId(fp)).set(cur).catch(e => { record('ai-error', { what: 'save-fix', message: String(e && e.message || e) }); }); }
    catch (e) { record('ai-error', { what: 'save-fix', message: String(e && e.message || e) }); return Promise.resolve(); }
  }

  // ---------- 곡 메모 (수호의 요청·알림) ----------
  function notesFor(title) { try { return (JSON.parse(localStorage.getItem(NOTES) || '{}')[songKey(title)] || []).slice(-8); } catch (e) { return []; } }
  function note(text, ctx) {
    text = String(text || '').trim(); if (!text) return Promise.resolve();
    const title = (ctx && ctx.title) || '';
    try { const all = JSON.parse(localStorage.getItem(NOTES) || '{}'), k = songKey(title); (all[k] = all[k] || []).push(text); all[k] = all[k].slice(-20); localStorage.setItem(NOTES, JSON.stringify(all)); } catch (e) { /* 무시 */ }
    return record('note', { title, text });
  }

  // ---------- 그림 조각 ----------
  function cropCanvas(src, b, padX, padY, h) {
    const x0 = Math.max(0, Math.floor(b[0] - padX)), y0 = Math.max(0, Math.floor(b[1] - padY)), x1 = Math.min(src.width, Math.ceil(b[2] + padX)), y1 = Math.min(src.height, Math.ceil(b[3] + padY));
    const w = Math.max(1, x1 - x0), hh = Math.max(1, y1 - y0), k = h / hh, c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = h;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high';
    x.drawImage(src, x0, y0, w, hh, 0, 0, c.width, c.height);
    return { c, k, x0, y0 };
  }
  /* 숫자 조각들을 번호 붙인 한 장으로: 칸마다 가운데 숫자에 빨간 네모 */
  function digitSheet(items) {
    const CW = 150, CH = 110, cols = Math.min(6, items.length), rows = Math.ceil(items.length / cols);
    const s = document.createElement('canvas'); s.width = cols * CW; s.height = rows * CH;
    const g = s.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, s.width, s.height);
    items.forEach((it, i) => {
      const cx = (i % cols) * CW, cy = Math.floor(i / cols) * CH, G = it.g || 12, cr = cropCanvas(it.src, it.box, G * 1.4, G * 1.6, 86);
      const w = Math.min(CW - 8, cr.c.width), sx = Math.max(0, (cr.c.width - w) / 2 - 0);
      g.drawImage(cr.c, sx, 0, w, cr.c.height, cx + 4, cy + 20, w, cr.c.height);
      g.strokeStyle = '#e53935'; g.lineWidth = 2;
      g.strokeRect(cx + 4 + (it.box[0] - cr.x0) * cr.k - sx - 3, cy + 20 + (it.box[1] - cr.y0) * cr.k - 3, (it.box[2] - it.box[0]) * cr.k + 6, (it.box[3] - it.box[1]) * cr.k + 6);
      g.fillStyle = '#1565c0'; g.font = 'bold 16px sans-serif'; g.fillText('#' + (i + 1), cx + 6, cy + 16);
      g.strokeStyle = '#ccc'; g.lineWidth = 1; g.strokeRect(cx + .5, cy + .5, CW - 1, CH - 1);
    });
    return s;
  }
  function lyricSheet(items) {
    const parts = items.map(it => cropCanvas(it.src, it.box, (it.g || 12) * .6, (it.g || 12) * .5, 44).c);
    const W = Math.min(1400, Math.max(...parts.map(c => c.width)) + 50), s = document.createElement('canvas');
    s.width = W; s.height = parts.length * 54 + 6;
    const g = s.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, s.width, s.height);
    parts.forEach((c, i) => { g.drawImage(c, 46, 6 + i * 54, Math.min(c.width, W - 50), 44); g.fillStyle = '#1565c0'; g.font = 'bold 16px sans-serif'; g.fillText('#' + (i + 1), 4, 34 + i * 54); });
    return s;
  }
  const toBlob = c => new Promise(r => c.toBlob(b => r(b), 'image/png'));
  const smallPng = (src, b, g) => { try { return cropCanvas(src, b, (g || 12) * 1.2, (g || 12) * 1.2, 48).c.toDataURL('image/png'); } catch (e) { return null; } };
  const packZ = z => z ? Array.from(z, v => Math.round(v * 255)) : null;

  // ---------- Claude에게 묻기 ----------
  /* 늘 지킬 것 (2026-12-06 수호: 「이음표랑 타브 괄호가 잘 인식이 안되네 … 다시는 실패하지 않도록 기록 저장 프로그램에 학습시켜 줘, AI가 항상 참여해서 조언하고 프로그램에 가르치도록」).
     곡 메모와 달리 모든 곡·모든 질문(숫자 읽기·가사·비교)에 함께 보낸다. 수호가 가르친 것이 생기면 여기에 한 줄씩 더한다(기록은 journal 'lesson'). */
  const LESSONS = [
    '괄호 안 숫자 (6)·(8) 은 얼룩이 아니라 앞 음에서 붙임줄(이음표)로 이어진 음이에요. 숫자로 읽되(괄호는 떼고) 빠뜨리지 마세요. 두 줄에 겹쳐 쓴 (8)/(6) 은 화음이 통째로 이어진 것이에요.',
    '붙임줄은 같은 숫자끼리 잇는 활 모양 줄이고 마디선·줄바꿈을 넘어가기도 해요. 서로 다른 숫자를 잇는 활은 해머온·풀오프·슬라이드(sl.)예요. 활 조각을 숫자 1 로 읽지 마세요.',
    '프로그램이 붙임줄·괄호 숫자·슬라이드 빗금(＼ ／)을 놓쳤거나 숫자로 잘못 읽은 것이 보이면, 답할 칸이 있으면(notes) 어느 줄 몇째인지 꼭 적어 주세요.'
  ];
  function context(opt,type) {
    return (opt && opt.title ? `곡 제목: ${opt.title}\n` : '') + '늘 지킬 것(수호가 가르친 것):\n- ' + LESSONS.join('\n- ') + '\n';
  }
  const toDataUrl = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
  /* 연결된 AI 모두에게 묻는다. 결과: [{ai:'Claude'|'ChatGPT', answers}] (실패한 AI 는 빠짐, 실패는 기록) */
  function askAll(prompt, img) {
    const jobs = [];
    if (claudeLive()) jobs.push(S.sample.json(prompt, { images: [img], cache: false }).then(a => ({ ai: 'Claude', answers: Array.isArray(a) ? a : (a && a.items) || [] })));
    else if (gptLive()) jobs.push(gptAsk(prompt, img).then(a => ({ai:'GPT', answers:(Array.isArray(a)?a:Array.isArray(a && a.items)?a.items:[]).filter(x=>x && Number.isInteger(x.n) && x.n>0 && x.n<=80 && x.sure===true && (Object.prototype.hasOwnProperty.call(x,'fret') ? (x.fret===null || (Number.isInteger(x.fret)&&x.fret>=0&&x.fret<=24)) : typeof x.text==='string' && x.text.length<=300))})));
    return Promise.all(jobs.map(j => j.catch(e => { record('ai-error', { code: e && e.code, message: String(e && e.message || e) }); return null; }))).then(r => r.filter(Boolean));
  }
  /* 그림(캔버스)들을 보여 주고 JSON 답을 받는다 — 7번 「새로 그리기」가 줄 그림을 통째로 읽힐 때 씀 (2026-12-06).
     주인이 Claude 안에서 열었을 때만. 아니면 null. 실패는 기록하고 던진다 */
  function askImages(prompt, canvases, opt) {
    return init().then(() => {
      if (!claudeLive()) return null;
      return Promise.all((canvases || []).map(toBlob)).then(imgs => S.sample.json(String(prompt), Object.assign({ images: imgs, cache: false }, opt || {})))
        .then(a => { S.asked++; notify(); return a; })
        .catch(e => { record('ai-error', { where: 'askImages', code: e && e.code, message: String(e && e.message || e) }); throw e; });
    });
  }
  /* 글로만 묻고 JSON 답을 받는다 — 1번 뷰어의 싱크 추천이 원곡 빠르기·전주 길이를 물을 때 씀 (2026-12-06). 주인이 Claude 안에서 열었을 때만, 아니면 null */
  function askJson(prompt, opt) {
    return init().then(() => {
      if (!claudeLive()) return null;
      return S.sample.json(String(prompt), Object.assign({ cache: false }, opt || {})).then(a => { S.asked++; notify(); return a; })
        .catch(e => { record('ai-error', { where: 'askJson', code: e && e.code, message: String(e && e.message || e) }); throw e; });
    });
  }
  /* 기록(db) 문서 하나 읽기·쓰기 — 7번이 Claude 가 읽은 줄(aiRead/<줄 지문>)을 모든 기기에서 함께 쓰고, 자습 때 엔진 답과 비교하도록 남긴다 (2026-12-06 수호: 「이게 다 기록에 쌓여서 학습이 되냐」).
     쓰기는 주인만. 실패해도 조용히 false/null */
  function docGet(path) { return init().then(() => S.db ? S.db.doc(path).get().then(d => d && d.exists ? d.data() : null).catch(() => null) : null); }
  /* 알림 기록 (12-14 20:13 수호: 「클로드는 내가 여러 기기를 쓰니까 클로드에 매번 저장해, 모아서 하지 말고」) — 주인이 claude.ai 안에서 열었을 때만 notes/ 에 알림 하나당 문서 하나.
     true = 클라우드에 저장됨, false = 못 함(부르는 쪽이 기기에 남김). notesOf(날짜 'YYYY-MM-DD') = 그날 알림들, 클라우드가 없으면 null */
  function noteAdd(o) { return init().then(() => (S.db && S.owner) ? S.db.doc('notes/' + key()).set(o).then(() => true).catch(() => false) : false).catch(() => false); }
  function notesOf(day) { return init().then(() => (S.db && S.owner) ? S.db.collection('notes').where('d', '==', day).get().then(sn => sn.docs.map(d => d.data && d.data()).filter(Boolean)).catch(() => null) : null).catch(() => null); }
  /* 모음 하나의 기록을 모두 (주인만) — 학습 기록을 R2 music-learn 으로 옮길 때 (2026-12-16) */
  function colAll(name) { return init().then(() => S.db && S.owner ? S.db.collection(name).get().then(sn => sn.docs.map(d => ({ id: d.id, data: d.data && d.data() })).filter(x => x.data)).catch(() => []) : []); }
  function docSet(path, data) { return init().then(() => S.db && S.owner ? S.db.doc(path).set(data).then(() => true).catch(() => false) : false); }
  /* ───── Claude 가 줄 그림을 직접 읽기 — 1·2·3·7번이 함께 쓴다 (2026-12-06 수호: 「7번에서 학습한 내용은 1번과 공유하도록 해」) ─────
     오선보+타브 2단 악보는 음 길이·쉼표·붙임줄이 위쪽 오선보에만 있어 타브만 읽는 엔진은 박자를 알 수 없다. 줄 그림을 한 줄씩 Claude 에게 보여 주고
     마디마다 음·길이·쉼표·붙임줄·괄호 숫자·슬라이드·해머온을 글 형식으로 받아 기타프로 자료로 바꾼다. 처음에는 7번(capture7.html) 안에 있던 것을 그대로 옮겼다.
     읽은 줄은 이 기기(localStorage cap7.aiRead.v1)와 기록(db aiRead/<줄 지문>)에 남겨 어느 프로그램·어느 기기에서든 같은 줄을 다시 묻지 않는다.
       AIHelp.readTab(줄 그림들, 엔진이 읽은 tab, {title, onStatus(글, 0~1), alive(), from}) -> tab 또는 null(Claude 를 못 씀)
       AIHelp.lineImages(쪽 그림들, 엔진 models) -> 쪽 그림을 TAB 줄마다 자른 그림들(위 단 오선보 포함) */
  const mkc = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  var AI7_KEY = 'cap7.aiRead.v1', AI7_UNITS = { 1: 1, 2: 1, 3: 1, 4: 1, 6: 1, 8: 1, 12: 1, 16: 1 };
  function ai7Hash(c){
    var W = 192, H = 32, t = mkc(W, H), x = t.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(c, 0, 0, W, H);
    var d = x.getImageData(0, 0, W, H).data, h1 = 0x811c9dc5, h2 = 0x1b873593;
    for(var i = 0; i < d.length; i += 4){ var v = (d[i] * 3 + d[i + 1] * 6 + d[i + 2]) / 10 >> 6; h1 = Math.imul(h1 ^ v, 16777619); h2 = Math.imul(h2 + v + (i >> 2), 0x85ebca6b) ^ (h2 >>> 13); }
    return 'L' + c.width + 'x' + c.height + '-' + (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
  }
  function ai7Cache(){ try{ return JSON.parse(localStorage.getItem(AI7_KEY) || '{}') || {}; }catch(e){ return {}; } }
  function ai7Remember(h, ans){ try{ var all = ai7Cache(); all[h] = { t: Date.now(), a: ans }; var ks = Object.keys(all); if(ks.length > 120){ ks.sort(function(p, q){ return all[p].t - all[q].t; }).slice(0, ks.length - 120).forEach(function(k){ delete all[k]; }); } localStorage.setItem(AI7_KEY, JSON.stringify(all)); }catch(e){} }
  function ai7Prompt(nStr, first, bad, guitar){
    var intro = guitar ? '기타 ' + guitar + '만 분리한 6줄 타브 한 단입니다. 오선이나 다른 기타를 섞지 마세요. 세로로 맞는 숫자는 한 화음으로 묶고, 박자 기둥과 빔, 쉼표, 괄호와 붙임줄을 확인하세요. 빈 마디에 음을 만들지 마세요. 마디마다 박자 합과 줄 번호를 다시 확인하세요.\n' :
      '악보 한 줄의 그림이에요. 위 단은 오선보(음 길이·쉼표·붙임줄이 여기 있어요), 아래 단은 TAB(가로줄 ' + nStr + '개, 숫자 = 프렛)예요. 위 단이 없으면 TAB 의 기둥·빔으로 길이를 읽으세요.\n';
    return intro + '이 줄의 모든 마디를 왼쪽부터 차례로, 음 하나도 빠뜨리지 말고 아래 형식으로 옮겨 주세요. 추측으로 채우지 말고 그림에 있는 그대로 읽으세요.\n\n' +
      '형식 — 마디 하나 = 박들을 빈칸으로 띄운 글 한 줄. 박 하나 = 「음.길이」.\n' +
      '· 음: 프렛.줄  (줄 번호는 TAB 맨 윗줄이 1, 아래로 2, 3, …)  예) 6.3 = 셋째 줄 6프렛\n' +
      '· 화음(같은 박에 여러 음): (6.3 8.2)\n' +
      '· 쉼표: r      · X 표(뮤트): x.줄  예) x.4\n' +
      '· 붙임줄로 앞 음에서 이어진 음(새로 치지 않음. TAB 에 괄호 숫자 (6) 로 적혔거나 아무 숫자도 없고 오선보에 붙임줄만 있음): 앞에 ~ 를 붙임  예) ~6.3\n' +
      '· 길이: 1=온음표 2=2분 4=4분 8=8분 16=16분, 점음표는 d, 겹점은 dd 를 뒤에  예) 6.3.2dd  r.8  x.4.16  (6.3 ~8.2).4\n' +
      '· 주법은 음 뒤에 ! 와 글자: h=다음 음으로 해머온·풀오프(다른 숫자를 잇는 활), s=다음 음으로 슬라이드(sl.), u=위로 슬라이드 아웃(／), n=아래로 슬라이드 아웃(＼), t=스타카토 점  예) 1.4!s.8   6.2!h.16   ~6.3!n.8\n' +
      '· 한 마디의 길이 합은 박자표와 꼭 같아야 해요(4/4 면 4분음표 4개 만큼). 합이 안 맞으면 오선보의 쉼표·점·붙임줄을 다시 세어 보세요.\n' +
      '· 같은 숫자를 잇는 활 = 붙임줄(~), 다른 숫자를 잇는 활 = 해머온(h)·슬라이드(s). 줄 첫머리에서 왼쪽 밖으로 나간 활은 앞 줄에서 이어진 붙임줄이에요(그 음에 ~).\n' +
      '· 괄호 숫자 (8) 의 괄호를 숫자 1 로 읽지 마세요.\n\n' +
      '· 코드 이름(악보 위의 G, B7, Em7, Cm6/D# 같은 글자)은 chords 에 따로: 마디마다 글 하나, 「몇째 박:코드」를 빈칸으로 띄워  예) "1:G 3:B7" = 그 마디의 첫째 박 위에 G, 셋째 박 위에 B7 (박 번호는 위 bars 의 그 마디에서 왼쪽부터 센 차례). 코드가 없는 마디는 "". 보이는 코드는 하나도 빠뜨리지 마세요.\n\n' +
      (bad ? '아까 답에서 길이 합이 박자표와 안 맞은 마디: ' + bad + ' — 이 마디들을 특히 꼼꼼히 다시 세어 주세요.\n\n' : '') +
      'JSON 으로만 답하세요: {"time":"4/4","flats":3,"sharps":0,"tempo":100,"bars":["6.3.2dd r.8","1.4!u.4 r.8 x.4.16 6.4.16 r.16 x.4.16 6.4.8 ~6.4.8 r.8"],"chords":["1:Cm7",""]}\n' +
      'time·flats·sharps·tempo 는 이 줄에 박자표·조표·빠르기가 보일 때만 쓰고 안 보이면 null. ' + (first ? '' : '(조표는 줄마다 왼쪽 끝 음자리표 옆에 있어요.) ') + 'bars 와 chords 는 이 줄의 마디 수만큼.';
  }
  /* 코드 이름만 다시 묻기 (2026-12-08 수호: 「코드가 빠져 있어, 코드는 무조건 넣어야 돼」) — 전에 읽어 둔 줄(코드를 안 물었던 답)에 코드만 더한다 */
  function ai7ChordPrompt(bars){
    return '악보 한 줄의 그림이에요. 이 줄을 이미 이렇게 읽어 두었어요(마디마다 한 줄, 박들을 빈칸으로 띄움):\n' + bars.map(function(b, i){ return (i + 1) + '마디: ' + b; }).join('\n') + '\n\n' +
      '이제 악보 위에 적힌 코드 이름(G, B7, Em7, Cm6/D#, D7sus4 같은 글자)만 읽어 주세요. 마디마다 글 하나, 「몇째 박:코드」를 빈칸으로 띄워 적어요. 박 번호는 위에 적은 그 마디의 박을 왼쪽부터 센 차례예요(코드 글자가 놓인 가로 자리와 가장 가까운 박). 코드가 없는 마디는 "". 보이는 코드는 하나도 빠뜨리지 말고, 없는 코드를 지어내지 마세요.\n' +
      'JSON 으로만 답하세요: {"chords":["1:G 3:B7","1:Em7",""]}  — chords 는 ' + bars.length + '개.';
  }
  function ai7ChordMap(str){ var o = {}; String(str || '').trim().split(/\s+/).forEach(function(t){ var m = /^(\d{1,2})\s*[:=]\s*([A-G][^\s]{0,11})$/.exec(t); if(m) o[+m[1] - 1] = m[2]; }); return o; }
  /* 「6.3.4 r.8 (6.3 ~8.2).4」 → [{units, notes:[{s,f,dead,tie,fx}], dd}] . 못 읽으면 null */
  function ai7ParseBar(str){
    var out = [], toks = String(str || '').trim().match(/\([^)]*\)\.\S+|\S+/g) || [];
    var note = function(t){ var m = /^(~?)(x|\d{1,2})\.(\d)(?:!([a-z]+))?$/i.exec(t); if(!m) return null; return { tie: !!m[1], dead: /x/i.test(m[2]), f: /x/i.test(m[2]) ? 0 : +m[2], s: +m[3], fx: (m[4] || '').toLowerCase() }; };
    for(var i = 0; i < toks.length; i++){
      var m = /^(.*)\.(16|1|2|4|8)(dd|d)?$/.exec(toks[i]); if(!m) return null;
      var body = m[1], u = 16 / +m[2], dd = m[3] === 'dd'; if(m[3] === 'd') u *= 1.5; if(dd) u *= 1.75;
      var notes = [];
      if(/^r$/i.test(body)) notes = [];
      else if(body.charAt(0) === '('){ var ps = body.slice(1, -1).trim().split(/\s+/); for(var k = 0; k < ps.length; k++){ var n = note(ps[k]); if(!n) return null; notes.push(n); } }
      else { var n1 = note(body); if(!n1) return null; notes.push(n1); }
      if(dd ? u !== 14 : !AI7_UNITS[u]) return null;
      out.push({ units: u, notes: notes });
    }
    return out.length ? out : null;
  }
  /* 엔진이 읽은 가사·계이름·코드를 Claude 가 읽은 악보로 옮김. 예전에는 곡 전체 마디 수가 같고 박 시작 자리가 딱 맞을 때만 옮겨,
     하나라도 다르면 가사가 통째로 빠졌다 (2026-12-12 수호: 「7번 프로그램 가사가 악보에 실리지 않는 문제」).
     → 줄(systems)마다 맞춤: 마디 수가 같은 줄은 마디 안 자리로, 다른 줄(또는 줄 나눔이 다르면 곡 전체)은 줄 안의 시간 비율로 가장 가까운 박에. 같은 박에 두 글자가 오면 이어 씀 */
  function ai7Carry(et, bars, systems){
    if(!et || !et.bars || !bars.length) return;
    var put = function(q, s){ if(s.lyric) q.lyric = q.lyric ? q.lyric + ' ' + s.lyric : s.lyric; if(s.solfa && !q.solfa) q.solfa = s.solfa; if(s.chord && !q.chord) q.chord = s.chord; };
    var has = function(s){ return s && (s.lyric || s.solfa || s.chord); };
    var units = function(b){ return (b.beats || []).reduce(function(a, q){ return a + (q.units || 0); }, 0) || 16; };
    // 박마다 (줄 안 비율) — 줄 = 마디 묶음 [a, b)
    var slots = function(list, a, b){ var out = [], n = b - a; for(var i = a; i < b; i++){ var bb = list[i], U = units(bb), t = 0; (bb.beats || []).forEach(function(q){ out.push({ q: q, f: (i - a + t / U) / n, bar: i - a, t: t / U }); t += q.units || 0; }); } return out; };
    var mapRange = function(ea, eb, aa, ab){
      var es = slots(et.bars, ea, eb), as = slots(bars, aa, ab), same = eb - ea === ab - aa; if(!as.length) return;
      es.forEach(function(e){ if(!has(e.q)) return; var best = null, bd = 1e9;
        as.forEach(function(x){ if(same && x.bar !== e.bar) return; var d = same ? Math.abs(x.t - e.t) : Math.abs(x.f - e.f); if(!x.q.notes || !x.q.notes.length) d += 0.02; if(d < bd){ bd = d; best = x; } });
        if(best) put(best.q, e.q); });
    };
    var es = et.systems || [], ok = es.length && es.length === systems.length && es.reduce(function(a, b){ return a + b; }, 0) === et.bars.length && systems.reduce(function(a, b){ return a + b; }, 0) === bars.length;
    if(ok){ var ea = 0, aa = 0; for(var k = 0; k < es.length; k++){ mapRange(ea, ea + es[k], aa, aa + systems[k]); ea += es[k]; aa += systems[k]; } }
    else if(et.bars.length === bars.length){ for(var i = 0; i < bars.length; i++) mapRange(i, i + 1, i, i + 1); }
    else mapRange(0, et.bars.length, 0, bars.length);
  }
  function ai7Units(bar){ return bar.reduce(function(a, b){ return a + b.units; }, 0); }
  function ai7Shrink(c){ var mx = 2000; if(c.width <= mx) return c; var k = mx / c.width, t = mkc(mx, Math.max(1, Math.round(c.height * k))), x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, t.width, t.height); x.drawImage(c, 0, 0, t.width, t.height); return t; }
  /* 결과: 기타프로 자료(tab) 또는 null(Claude 를 못 씀 → 엔진 것 그대로) */
  async function readTab(imgs, engTab, opt){
    opt = opt || {}; var alive = opt.alive || function(){ return true; }, say = function(t, f){ if(opt.onStatus){ try{ opt.onStatus(t, f); }catch(e){} } }, rec = { tab: engTab }, buHint = 0;
    try{ await init(); }catch(e){} if(!claudeLive()) return null;
    var act = imgs || [], N = (rec.tab.tuning || []).length || 4, tuning = rec.tab.tuning, cache = ai7Cache();
    var guitar = opt.from === 'capture7' && (opt.guitar === 1 || opt.guitar === 2) && N === 6 ? opt.guitar : 0;
    var hs = imgs.map(function(c){ return (guitar ? 'g'+guitar+'-' : '') + ai7Hash(c); }), ans = new Array(act.length), done = 0, asked = 0;
    /* 엔진이 읽은 마디를 줄마다 나눠 둠(Claude 답을 못 쓴 줄에 씀) */
    var sys = rec.tab.systems || [], engOk = sys.length === act.length && sys.reduce(function(a, b){ return a + b; }, 0) === rec.tab.bars.length, engAt = 0, engLines = [];
    if(engOk) sys.forEach(function(n){ engLines.push(rec.tab.bars.slice(engAt, engAt + n)); engAt += n; });
    /* 엔진이 그 줄을 어떻게 읽었는지(길이:줄/프렛) — Claude 답과 나란히 기록해 두면 엔진을 가르칠 때 무엇을 틀렸는지 볼 수 있다 */
    var engText = function(k){ return engOk ? engLines[k].map(function(b){ return (b.beats || []).map(function(bt){ return bt.units + ':' + ((bt.notes || []).map(function(n){ return n.string + '/' + (n.dead ? 'x' : n.fret) + (n.tieDest ? '~' : ''); }).join('+') || 'r'); }).join(' '); }) : null; };
    var title7 = String(opt.title || '');
    var one = async function(k){
      var needCh = async function(a0){ if(!a0 || Array.isArray(a0.chords) || !Array.isArray(a0.bars) || !a0.bars.length) return a0;
        try{ var c = await Promise.race([askImages(ai7ChordPrompt(a0.bars), [ai7Shrink(imgs[k])], { modelTier: 'complex' }), new Promise(function(res){ setTimeout(function(){ res(null); }, 60000); })]); asked++;   /* 1분 넘게 답이 없으면 이 줄의 코드는 건너뜀(다음에 다시 물음) */ if(c && Array.isArray(c.chords)){ a0.chords = c.chords.slice(0, a0.bars.length).map(function(x){ return String(x || ''); }); ai7Remember(hs[k], a0); docSet('aiRead/' + hs[k], { v: 1, t: Date.now(), title: title7, line: k + 1, of: act.length, strings: N, a: a0, engine: engText(k), engineVer: (root.TabScan && root.TabScan.engine) || '' }); } }catch(e){} return a0; };
      if(!opt.fresh && cache[hs[k]] && cache[hs[k]].a){ ans[k] = await needCh(cache[hs[k]].a); done++; say('Claude 가 코드 이름을 읽는 중 ' + done + ' / ' + act.length, done / act.length); return; }
      /* 다른 기기에서 이미 읽은 줄이면 기록(db aiRead)에서 가져옴 — 다시 묻지 않음 */
      if(!opt.fresh){ var d0 = null; try{ d0 = await docGet('aiRead/' + hs[k]); }catch(e){ d0 = null; } if(d0 && d0.a && Array.isArray(d0.a.bars)){ ai7Remember(hs[k], d0.a); ans[k] = await needCh(d0.a); done++; return; } }
      var a = null, bad = '';
      for(var tryN = 0; tryN < 2; tryN++){
        if(!alive()) return;
        try{ a = await askImages(ai7Prompt(N, k === 0, bad, guitar), [ai7Shrink(imgs[k])], { modelTier: 'complex' }); asked++; }catch(e){ a = null; break; }
        if(!a || !Array.isArray(a.bars)) { a = null; break; }
        var bu = 16, tm = /^(\d{1,2})\/(2|4|8|16)$/.exec(String(a.time || '')); if(tm) bu = 16 * +tm[1] / +tm[2]; else if(buHint) bu = buHint;
        var wrong = []; a.bars.forEach(function(b, i){ var p = ai7ParseBar(b); if(!p || ai7Units(p) !== bu) wrong.push(i + 1); });
        if(!wrong.length) break; bad = wrong.join(', ') + '번째';
      }
      if(a){ if(k === 0){ var t0 = /^(\d{1,2})\/(2|4|8|16)$/.exec(String(a.time || '')); if(t0) buHint = 16 * +t0[1] / +t0[2]; } ans[k] = a; if(a.bars.length && a.bars.every(function(b){ return !!ai7ParseBar(b); })){ ai7Remember(hs[k], a); docSet('aiRead/' + hs[k], { v: 1, t: Date.now(), title: title7, line: k + 1, of: act.length, strings: N, a: a, engine: engText(k), engineVer: (root.TabScan && root.TabScan.engine) || '' }); } }   // 읽을 수 있는 답만 기억(못 읽은 답은 다음에 다시 물음)
      done++; say('Claude 가 줄 그림을 읽는 중 ' + done + ' / ' + act.length + ' (박자·쉼표·이음표·괄호 숫자)', done / act.length);
    };
    buHint = 0;
    say('Claude 가 줄 그림을 읽는 중 0 / ' + act.length, 0);
    if(act.length) await one(0);                                   // 첫 줄에서 박자표를 먼저 안다
    var next = 1, worker = async function(){ while(next < act.length && alive()){ var k = next++; await one(k); } };
    await Promise.all([worker(), worker(), worker()]);
    if(!alive()) return null;
    var timeSig = null, acc = null, bpm = 0, bars = [], systems = [], last = {}, lost = 0, off = 0, aiLines = 0;
    for(var k = 0; k < act.length; k++){
      var a = ans[k], parsed = a && a.bars.map(ai7ParseBar);
      if(!a || !parsed.length || parsed.some(function(p){ return !p; }) || parsed.some(function(p){ return p.some(function(bt){ return bt.notes.some(function(n){ return n.s < 1 || n.s > N; }); }); })){
        if(!engOk) return null;                                    // 이 줄을 엔진 것으로 메울 수 없으면 전체를 엔진 것으로
        engLines[k].forEach(function(b){ bars.push(b); }); systems.push(engLines[k].length); lost++; last = {}; continue;
      }
      aiLines++;
      var tm = /^(\d{1,2})\/(2|4|8|16)$/.exec(String(a.time || '')); if(tm && !timeSig) timeSig = [+tm[1], +tm[2]];
      if(acc == null){ if(+a.flats > 0 && +a.flats <= 7) acc = -(+a.flats); else if(+a.sharps > 0 && +a.sharps <= 7) acc = +a.sharps; }
      if(!bpm && +a.tempo >= 30 && +a.tempo <= 300) bpm = Math.round(+a.tempo);
      var bu = timeSig ? 16 * timeSig[0] / timeSig[1] : 16;
      parsed.forEach(function(p, pi){
        var chm = ai7ChordMap(a.chords && a.chords[pi]);
        if(ai7Units(p) !== bu) off++;
        var beats = [], pend = [];                                 // pend: 바로 앞 박에서 h(해머온) 를 건 줄들
        p.forEach(function(bt, ti){
          var mkBeat = function(units, cont){
            var b = { units: units, notes: [] };
            bt.notes.forEach(function(n){
              var q = { string: N - n.s, fret: n.f, pitch: tuning[N - n.s] + n.f }, prev = last[q.string];
              if(n.dead) q.dead = true;
              if((n.tie || cont) && prev && !prev.dead){ q.fret = prev.fret; q.pitch = prev.pitch; q.tieDest = true; prev.tieOrigin = true; }
              if(!cont){
                if(pend.indexOf(q.string) >= 0 && !q.tieDest) q.hopoDest = true;
                if(n.fx.indexOf('t') >= 0) q.staccato = true;
              }
              b.notes.push(q); last[q.string] = q;
            });
            return b;
          };
          var first;
          if(bt.units === 14){ first = mkBeat(12, false); beats.push(first); beats.push(mkBeat(2, true)); }   // 겹점2분 = 점2분 + 붙임줄 8분 (기타프로 쓰기가 겹점을 모름)
          else { first = mkBeat(bt.units, false); beats.push(first); }
          if(chm[ti]) first.chord = chm[ti];
          var lastBeat = beats[beats.length - 1]; pend = [];
          bt.notes.forEach(function(n, i){ var q = lastBeat.notes[i]; if(!q) return;
            if(n.fx.indexOf('h') >= 0){ q.hopoOrigin = true; pend.push(q.string); }
            if(n.fx.indexOf('s') >= 0) q.slide = 2; else if(n.fx.indexOf('u') >= 0) q.slide = 8; else if(n.fx.indexOf('n') >= 0) q.slide = 4; });
          if(!bt.notes.length) Object.keys(last).forEach(function(s){ delete last[s]; });   // 쉼표 뒤에는 붙임줄이 이어지지 않음
        });
        bars.push({ beats: beats });
      });
      systems.push(parsed.length);
    }
    if(!aiLines) return null;
    /* 가사·계이름·코드: 마디 수가 엔진과 같으면 같은 자리(마디 안에서 같은 시작 위치)의 것을 옮겨 둠 */
    ai7Carry(rec.tab, bars, systems);
    var tab = Object.assign({}, rec.tab, { bars: bars, systems: systems, timeSig: timeSig || [4, 4], bpm: bpm || rec.tab.bpm || 90 });
    if(acc != null) tab.key = { accidentals: acc, mode: 'major' };
    tab.ai7 = { ch: 1, lines: act.length, aiLines: aiLines, engineLines: lost, offBars: off, asked: asked };
    try{ record('ai-read', { title: title7, page: opt.from || '', lines: act.length, aiLines: aiLines, engineLines: lost, bars: bars.length, offBars: off, asked: asked, timeSig: tab.timeSig, key: acc }); }catch(e){}
    return tab;
  }

  function lineImages(canvases, models) {
    const out = [];
    (models || []).forEach((m, i) => {
      const c = canvases[i]; if (!c || !m || !m.staves) return;
      const st = m.staves.slice().sort((a, b) => a.top - b.top);
      st.forEach((s, k) => {
        const g = s.gap || (s.bot - s.top) / 3 || 12, prev = st[k - 1];
        const y0 = Math.max(0, Math.floor(prev ? prev.bot + (prev.gap || g) * 1.2 : s.top - g * 13)), y1 = Math.min(c.height, Math.ceil(s.bot + g * 4.5));
        if (y1 - y0 < 8) return;
        const t = mkc(c.width, y1 - y0), x = t.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, t.width, t.height); x.drawImage(c, 0, y0, c.width, y1 - y0, 0, 0, c.width, y1 - y0);
        out.push(t);
      });
    });
    return out;
  }
  /* 두 AI 의 답 합치기: 둘 다 답했으면 같은 값일 때만 sure */
  function merge(results, field) {
    const by = {};
    results.forEach(r => r.answers.forEach(a => { const n = +a.n; if (!n) return; (by[n] = by[n] || []).push({ ai: r.ai, v: a[field], sure: r.ai === 'GPT' ? a.sure === true : !!a.sure || field === 'text' }); }));
    return Object.keys(by).map(n => { const xs = by[n], v = xs[0].v, same = xs.every(x => String(x.v) === String(v));
      return { n: +n, [field]: v, sure: same && xs.every(x => x.sure), by: xs.map(x => x.ai + ':' + (x.v == null ? '-' : x.v)).join(' / ') }; });
  }
  function askDigits(items, opt) {
    return toBlob(digitSheet(items)).then(img => askAll(
      `기타 TAB 악보의 작은 조각들이에요. 각 칸(#번호)의 빨간 네모 안에 있는 프렛 숫자(0~24)를 읽어 주세요. 가로줄은 기타 줄이에요.\n` +
      `숫자가 아니면(쉼표·기호·얼룩) fret 을 null 로, 확실하지 않으면 sure 를 false 로 주세요.\n${context(opt,'digit')}` +
      `참고: 인식 엔진의 추측 = ${items.map((it, i) => '#' + (i + 1) + ':' + (it.guess == null ? '?' : it.guess)).join(', ')} (틀릴 수 있어요)\n` +
      `JSON 배열만 답하세요: [{"n":1,"fret":12,"sure":true}, ...]`, img)).then(rs => ({ who: rs.map(r => r.ai), answers: merge(rs, 'fret') }));
  }
  function askLyrics(items, opt) {
    return toBlob(lyricSheet(items)).then(img => askAll(
      `악보에서 잘라 낸 가사 줄들이에요. 각 줄(#번호)에 쓰인 글자를 그대로 읽어 주세요 (대부분 한국어, 띄어쓰기는 그림대로).\n` +
      `읽을 수 없으면 text 를 "" 로 주세요. 확실하면 sure 를 true, 모호하면 false 로 주세요.\n${context(opt,'lyric')}JSON 배열만 답하세요: [{"n":1,"text":"눈 내리는 밤","sure":true}, ...]`, img)).then(rs => ({ who: rs.map(r => r.ai), answers: merge(rs, 'text') }));
  }

  // 마디 단위 AI 검토. 정답 자료와 임시 추정은 분리하고, 사람의 원본 확인 전
  // 음의 추가/삭제, 프렛, 쉼표/붙임줄의 구조는 절대 자동 확정하지 않는다.
  const REVIEW_UNITS = new Set([1,2,3,4,6,8,12,16]);
  // 한 변환에서 같은 원본 쪽/파트/마디를 재검토하지 않고, 비용도 중복 예약하지 않는다.
  const measureSessions=new WeakMap();
  function reviewSession(models){
    // 모델 배열은 한 번의 인식에 속한다. 같은 캔버스를 다시 인식하면 새 세션이다.
    const c=models;if(!c)return {seen:new Set(),asked:false};
    let s=measureSessions.get(c);if(!s){s={seen:new Set(),asked:false};measureSessions.set(c,s);}
    return s;
  }
  function musicNotes(bt){return (bt.notes||[]).slice(0,12).map(n=>({string:n.string,fret:n.fret,pitch:n.pitch,tie:!!n.tieDest,dead:!!n.dead}));}
  function measureCandidates(tab, models, canvases, opt={}) {
    const expected = 16 * Number(tab?.timeSig?.[0]) / Number(tab?.timeSig?.[1]);
    if(!Number.isFinite(expected)||expected<=0||!Array.isArray(tab?.bars))return [];
    const out=[],melody=opt.partKind==='melody',partKind=melody?'melody':'tab',partIndex=opt.partIndex??1,doubt=new Set(tab.doubt||[]);
    tab.bars.forEach((bar,i)=>{
      const a=bar?.at, beats=bar?.beats;
      if(!a||!Array.isArray(beats)||!beats.length||beats.length>32||!Number.isInteger(a.page)||!Number.isFinite(a.left)||!Number.isFinite(a.edge)||a.edge<=a.left||!Number.isFinite(a.top))return;
      const src=canvases[a.page],m=models[a.page],staffs=melody?(m?.noteBeat?.systems||[]):(m?.staves||[]),st=staffs.find(x=>Math.abs(x.top-a.top)<.5);
      const gap=melody?(st?.g||(st?.bot-st?.top)/4):st?.gap;
      if(!src||!st||!Number.isFinite(st.bot)||!Number.isFinite(gap)||gap<=0)return;
      const reasons=Array.isArray(a.review?.reasons)?a.review.reasons.slice():[];
      const units=beats.map(bt=>bt.units), total=units.reduce((n,u)=>n+u,0);
      if(!units.every(u=>Number.isFinite(u)&&u>0)||beats.some(bt=>(bt.notes||[]).length>12))return;
      if(total!==expected&&!reasons.includes('meter-mismatch'))reasons.push('meter-mismatch');
      if(beats.some(bt=>bt.notes?.some(n=>n.ghost||n.fromStem))&&!reasons.includes('inferred-tie'))reasons.push('inferred-tie');
      if(doubt.has(i))reasons.push(melody?'melody-doubt':'part-doubt');
      if(!reasons.length)return;
      const priority=(reasons.includes('melody-pitch')?500:0)+(reasons.includes('melody-rhythm')?400:0)+(reasons.includes('melody-doubt')?180:0)+(reasons.includes('part-doubt')?180:0)+(reasons.includes('inferred-rest')?500:0)+(reasons.includes('inferred-tie')?500:0)+(reasons.includes('untimed')?400:0)+(reasons.includes('settled-duration')?250:0)+(total!==expected?200:0);
      const untouched=Array.isArray(a.review?.after)&&a.review.after.length===units.length&&a.review.after.every((u,k)=>u===units[k]);
      const flexible=untouched&&Array.isArray(a.review.flexible)?a.review.flexible.filter(k=>Number.isInteger(k)&&k>=0&&k<beats.length):[];
      const neighbors=[...(m.staves||[]),...(m.noteBeat?.systems||[])];
      const above=neighbors.filter(x=>x.bot<st.top).reduce((v,x)=>Math.max(v,(x.bot+st.top)/2),0);
      const below=neighbors.filter(x=>x.top>st.bot).reduce((v,x)=>Math.min(v,(x.top+st.bot)/2),src.height);
      const box=[Math.max(0,a.left-gap*.15),Math.max(above,st.top-gap*4),Math.min(src.width,a.edge+gap*.15),Math.min(below,st.bot+gap*4)];
      if(box[2]<=box[0]||box[3]<=box[1])return;
      const signature=beats.map(bt=>({units:bt.units,rest:!bt.notes?.length,notes:musicNotes(bt)}));
      const originalMeasure=Number.isInteger(opt.order?.[i])?opt.order[i]:i+1;
      const identity=[partKind,partIndex,a.page,a.top,a.left,a.edge].join('|');
      out.push({type:'measure',bar,i,src,box,reasons:[...new Set(reasons)],priority,expected,total,signature,flexible,untouched,page:a.page,partKind,partIndex,originalMeasure,identity});
    });
    return out.sort((a,b)=>b.priority-a.priority||a.i-b.i);
  }
  // 인쇄된 코드/빠르기 후보만 수집. 템포 기본값이나 사용자의 직접 지정값은 검토하지 않는다.
  const CHORD_LITERAL=/^[A-G](?:b|#)?(?:m|maj|min|dim|aug|sus|add|M|o|[+])?(?:[0-9]{1,2})?(?:(?:sus|add|maj|b|#)[0-9]{1,2})?(?:\/[A-G](?:b|#)?)?$/;
  function literalChord(v) {
    if(typeof v!=='string'||v.length>40)return null;
    const t=v.trim().replace(/♭/g,'b').replace(/♯/g,'#');
    return CHORD_LITERAL.test(t)?t:null;
  }
  function symbolCandidates(models,canvases,opt) {
    const out=[],items=[];
    models.forEach((m,page)=>{
      if(!m)return;
      if(opt.chords!==false)(m.texts||[]).filter(t=>t.kind==='chord').forEach(item=>items.push({page,type:'chord',item}));
      if(!opt.tempoOverride&&m.tempo)items.push({page,type:'tempo',item:m.tempo});
    });
    items.push(...(opt.symbols||[]));
    for(const {page,type,item:t,partKind,partIndex} of items){
      if(!t||!['chord','tempo'].includes(type)||t.web||t.junk||t.section||t.confirmed||t.deleted||t.override||
         type==='chord'&&opt.chords===false||type==='tempo'&&opt.tempoOverride)continue;
      const src=canvases[page];if(!src)continue;
      const r=t.chordReview||{},b=r.sourceBox||t.box;
      if(!Array.isArray(b)||b.length!==4||!b.every(Number.isFinite)||b[2]<=b[0]||b[3]<=b[1])continue;
      const reasons=[];let priority=0,signature;
      const add=(why,p)=>{reasons.push(why);priority+=p;};
      const conf=type==='chord'?r.confidence:t.confidence;
      if(type==='chord'){
        const shape=literalChord(r.shape||t.guess),value=literalChord(t.value||t.guess),ocr=literalChord(r.ocr);
        if(!value)add('chord-missing',540);
        if(!t.ocr||!ocr)add('chord-guess',380);
        if(Number.isFinite(conf)&&conf<.75)add('chord-low-confidence',180);
        if(shape&&ocr&&shape!==ocr)add('chord-disagreement',260);
        if(r.transformed||r.partial)add('chord-repaired',300);
        signature={value,shape,ocr,raw:typeof r.raw==='string'?r.raw.slice(0,100):null,method:r.method||null,confidence:Number.isFinite(conf)?conf:null};
      }else{
        const value=Number.isInteger(t.value)&&t.value>=20&&t.value<=300?t.value:null;
        if(!value)add('tempo-missing',650);
        if(Number.isFinite(conf)&&conf<.85)add('tempo-low-confidence',380);
        if(t.geometry==='header-number')add('tempo-unverified-mark',400);
        signature={value,guess:Number.isFinite(t.guess)?t.guess:null,raw:typeof t.raw==='string'?t.raw.slice(0,60):null,confidence:Number.isFinite(conf)?conf:null,geometry:t.geometry||'note-equals'};
      }
      if(!reasons.length)continue;
      const pad=Math.max(2,Math.min(8,(b[3]-b[1])*.12)),box=[Math.max(0,b[0]-pad),Math.max(0,b[1]-pad),Math.min(src.width,b[2]+pad),Math.min(src.height,b[3]+pad)];
      if(box[2]<=box[0]||box[3]<=box[1])continue;
      const identity=[type,page,...b.map(Math.round)].join('|');
      out.push({type,src,box,signature,reasons,priority,page,identity,partKind,partIndex,score:Number.isFinite(conf)&&conf>=0&&conf<=1?conf:null});
    }
    return out;
  }
  function measureImage(it) {
    const b=it.box,w=b[2]-b[0],h=b[3]-b[1],k=Math.min(it.type==='measure'?2:5,1050/w,360/h);
    const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
    const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(it.src,b[0],b[1],w,h,0,0,c.width,c.height);
    return c;
  }
  function applyMeasureProposal(it,a) {
    if(!it||!a||a.sure!==true||a.noStructuralChange!==true||!Array.isArray(a.units)||!it.untouched||!it.flexible.length)return false;
    if(it.reasons.includes('inferred-rest')||it.reasons.includes('inferred-tie'))return false;
    /* REVIEW_STEM_CONFLICT_GUARD_BEGIN
       한 실제 기둥의 숫자 분리/누락 가능성을 표시한 마디는 음수·구조부터 확인해야 한다.
       AI가 총합만 맞춘 길이를 확신해도 자동 적용하지 않고 기존 제안 기록 경로에 남긴다. */
    if(it.reasons.includes('shared-rhythm-stem')||it.reasons.includes('adjacent-untimed-stem'))return false;
    /* REVIEW_STEM_CONFLICT_GUARD_END */
    const bt=it.bar.beats;
    if(a.units.length!==bt.length||a.units.some(u=>!REVIEW_UNITS.has(u))||a.units.reduce((n,u)=>n+u,0)!==it.expected)return false;
    // 중간에 다른 보정이 들어갔으면 기존 데이터를 훼손하지 않는다.
    if(bt.some((b,i)=>b.units!==it.signature[i].units||JSON.stringify(musicNotes(b))!==JSON.stringify(it.signature[i].notes)))return false;
    const changes=a.units.map((u,i)=>u!==bt[i].units?i:-1).filter(i=>i>=0);
    if(!changes.length||changes.some(i=>!it.flexible.includes(i)))return false;
    changes.forEach(i=>{const target=bt[i],before={units:target.units,gptDuration:target.gptDuration};target.units=a.units[i];target.gptDuration=true;gptLast.push({target,before});});
    return true;
  }
  async function reviewMeasures(tab,models,canvases,opt={}) {
    await init();
    if(!S.owner)return null; // 회원의 원본 조각이나 유료 호출은 자동으로 추가하지 않음
    return reviewQueue([...measureCandidates(tab,models,canvases),...symbolCandidates(models,canvases,opt)],models,{...opt,title:opt.title||tab.title});
  }
  async function reviewParts(parts,models,canvases,opt={}) {
    await init();
    if(!S.owner)return null;
    const all=(parts||[]).flatMap(p=>measureCandidates(p.tab,models,canvases,{partKind:p.kind,partIndex:p.index,order:opt.order}));
    return reviewQueue([...all,...symbolCandidates(models,canvases,opt)],models,{...opt,title:opt.title||parts?.[0]?.tab?.title,recordOnly:true});
  }
  async function reviewQueue(candidates,models,opt) {
    const session=reviewSession(models),unique=new Map();
    // 반복 전개로 복제된 원본은 가장 위험한 한 조각으로만 집계한다.
    candidates.sort((a,b)=>b.priority-a.priority||a.i-b.i).forEach(it=>{if(!unique.has(it.identity))unique.set(it.identity,it);});
    const all=[...unique.values()],fresh=all.filter(it=>!session.seen.has(it.identity)),selected=fresh.slice(0,8),entries=[],fps=new Map();
    // 위험한 마디가 많아도 미판독 코드/빠르기가 계속 밀리지 않도록 유형별 한 자리 확보.
    for(const type of ['measure','chord','tempo']){
      if(selected.some(it=>it.type===type))continue;
      const it=fresh.find(it=>it.type===type);if(!it)continue;
      if(selected.length<8)selected.push(it);
      else {let i=selected.length-1;while(i>=0&&selected.filter(y=>y.type===selected[i].type).length<=1)i--;if(i>=0)selected[i]=it;}
    }
    selected.sort((a,b)=>b.priority-a.priority);
    const res={candidates:all.length,recorded:0,asked:0,proposals:0,applied:0};
    if(!selected.length)return res;
    let imageBytes=0;
    for(const it of selected) {
      try {
        if(!fps.has(it.page))fps.set(it.page,fingerprint(it.src));
        const img=measureImage(it),source=img.toDataURL('image/jpeg',.8),sourceHash=await cropProof(it.src,it.box);
        if(source.length>250000||imageBytes+source.length>650000)continue;
        imageBytes+=source.length;
        entries.push({it,img,data:{type:it.type,measure:Number.isInteger(it.i)?it.i+1:null,score:it.score??null,originalMeasure:it.originalMeasure,partKind:it.partKind,partIndex:it.partIndex,fp:fps.get(it.page),x:((it.box[0]+it.box[2])/2)/it.src.width,y:((it.box[1]+it.box[3])/2)/it.src.height,box:it.box,reasons:it.reasons,priority:it.priority,expected:it.expected,total:it.total,guess:it.signature,source,sourceHash,confirmed:false}});
      }catch(e){}
    }
    if(!entries.length)return res;
    entries.forEach(e=>session.seen.add(e.it.identity));
    // 변환 한 번에 추가 호출 1회, 가장 중요한 마디 최대 2개만 묻는다.
    // GPT와 연결하지 않으면 원본 조각을 주인 전용 미확정 대기열에 보관한다.
    if(gptLive()&&!session.asked) {
      session.asked=true;
      const q=entries.slice(0,2);
      // 같은 유형만 선택되는 경우에도 서로 다른 고위험 유형의 원본 하나를 함께 판독.
      if(q.length===2&&q[0].it.type===q[1].it.type){const other=entries.find(e=>e.it.type!==q[0].it.type);if(other)q[1]=other;}
      try{
        const sheet=document.createElement('canvas');sheet.width=Math.max(...q.map(e=>e.img.width));sheet.height=q.reduce((sum,e)=>sum+e.img.height+24,0);
        const ctx=sheet.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,sheet.width,sheet.height);
        let y=0;q.forEach((e,i)=>{ctx.fillStyle='#1565c0';ctx.font='bold 16px sans-serif';ctx.fillText('#'+(i+1),4,y+18);ctx.drawImage(e.img,0,y+24);y+=e.img.height+24;});
        const prompt='기타 TAB 또는 멜로디 오선 악보 마디 조각입니다. 각 번호의 type과 파트 종류를 확인하고 원본을 독립 판독하세요. type=chord는 코드 글자, 플랫 ♭/샵 ♯/접미사/슬래시를 원문에서 읽고 value를 코드 하나로 답하세요(예 Bbmaj7/F). type=tempo는 실제 음표=숫자 표기임을 확인한 경우에만 value를 정수, unit을 quarter/eighth/half/dotted-quarter/dotted-eighth/dotted-half 중 하나로 답하세요. 코드나 빠르기는 printed=true와 시각적 근거 reason이 있을 때만 sure=true. 기호가 아니면 printed=false,sure=false. 오직 실제 인쇄 글자만 답하고 임의로 조성을 맞추거나 BPM을 추정하지 마세요. 다른 파트의 음을 빌리지 마세요. 멜로디 음높이·임시표·이음 기호는 reason에 근거와 함께 적으세요. 엔진 추측이 틀릴 수 있습니다. 16분음표=1, 8분=2, 4분=4, 2분=8, 온음표=16, 점음표=1.5배. 실제 기호를 먼저 보고, 총합만 맞추기 위해 쉼표/붙임줄/음을 만들어 내지 마세요. 음의 순서·개수·종류가 원본과 모두 같을 때만 noStructuralChange=true. 다르거나 누락이 있으면 false로 두고 reason에 어떤 기호인지 적으세요. 확신 없으면 sure=false. JSON 배열만: [{"n":1,"sure":true,"noStructuralChange":true,"units":[4,4,4,4],"reason":"원본 기호 근거"},{"n":2,"sure":true,"printed":true,"value":"Bb","reason":"플랫 모양"}].\n'+'\n'+JSON.stringify(q.map((e,i)=>({n:i+1,type:e.it.type,partKind:e.it.partKind,partIndex:e.it.partIndex,originalMeasure:e.it.originalMeasure,expected:e.it.expected,reasons:e.it.reasons,engine:e.it.signature})));
        const blob=await new Promise(r=>sheet.toBlob(r,'image/jpeg',.82));
        if(!blob)throw Error('image');
        const result=await gptAsk(prompt,blob);res.asked=q.length;S.asked+=q.length;
        const a=Array.isArray(result)?result:Array.isArray(result?.items)?result.items:[];
        const seen=new Set();for(const z of a){
          if(!z||!Number.isInteger(z.n)||z.n<1||z.n>q.length||seen.has(z.n)||z.sure!==true)continue;
          const en=q[z.n-1];seen.add(z.n);
          const reason=typeof z.reason==='string'?z.reason.trim().slice(0,400):'';
          if(en.it.type!=='measure'){
            if(z.printed!==true||!reason)continue;
            const value=en.it.type==='chord'?literalChord(z.value):Number.isInteger(z.value)&&z.value>=20&&z.value<=300&&['quarter','eighth','half','dotted-quarter','dotted-eighth','dotted-half'].includes(z.unit)?z.value:null;
            if(value===null)continue;
            en.data.proposal={value,reason,...(en.it.type==='tempo'?{unit:z.unit}:{})};
            en.data.sure=true;res.proposals++;continue; // 코드/빠르기 변경은 조성·싱크 영향으로 후보만.
          }
          const units=Array.isArray(z.units)&&z.units.length<=32&&z.units.every(u=>REVIEW_UNITS.has(u))?z.units.slice():null;
          if(!units&&!reason)continue;
          en.data.proposal={units,reason,noStructuralChange:z.noStructuralChange===true};
          en.data.sure=true;res.proposals++;
          if(!opt.recordOnly&&units&&applyMeasureProposal(en.it,{...z,units})){en.data.applied=true;res.applied++;}
        }
      }catch(e){/* 원본 그대로, 후보는 대기열에 보존 */}
    }
    const answers=entries.filter(e=>e.data.proposal).map(e=>e.data),unresolved=entries.filter(e=>!e.data.proposal).map(e=>e.data);
    await record(answers.length?'gpt-proposal':'measure-pending',{title:opt.title||'',engine:root.ScoreV4?.version,reviewed:false,confirmed:false,answers,unresolved});
    res.recorded=entries.length;notify();return res;
  }

  /* 인식 결과 보강. models[i] 는 canvases[i] 에서 나온 ScoreV4 모델. opt: {title, onStatus, maxDigits} */
  function improve(models, canvases, opt) {
    opt = opt || {};
    const E3 = root.ScoreV3, L = root.ScoreLearn;
    const fps = canvases.map(c => c ? fingerprint(c) : null);
    let fixedByMemory = 0;
    return init().then(() => loadFixes()).then(async () => {
      if(gptLive())gptLast=[];
      if (!opt.fresh) models.forEach((m, mi) => { if (m && canvases[mi]) fixedByMemory += applyFixes(m, canvases[mi], fps[mi]); });   // fresh: 그 그림에 전에 고친 숫자를 쓰지 않음 (12-14 01:33 수호: 「새로 변환」은 그전 정보 쓰지 마)
      if (fixedByMemory) record('fix-applied', { title: opt.title || '', n: fixedByMemory, fps: fps.filter(Boolean) });
      const digits = [], lyrics = [];
      models.forEach((m, mi) => {
        if (!m || m.aiDone) return;
        const src = canvases[mi]; if (!src) return;
        (m.digits || []).forEach(d => {
          if (d.ignored || d.merged || d.verified || !d.box) return;
          // Consensus permits rendering, but cannot erase a weak or inferred reading.
          const weak=d.agree&&((Number.isFinite(d.score)&&d.score<.83)||(Number.isFinite(d.margin)&&d.margin<.045));
          const needsReview=S.owner&&!d.gptAccepted&&(d.guessed||d.guess||d.inferred||d.synthetic||d.filled||weak);
          if(E3?.eligible?.(d)&&(claudeLive()||(!d.smallPair&&!needsReview)))return;
          const st = (m.staves || []).find(s => d.y >= s.top - 1 && d.y <= s.bot + 1);
          digits.push({ d, m, src, box: d.box, g: st ? st.gap : 12, guess: d.reject ? null : d.label, fp: fps[mi], x: d.x / src.width, y: d.y / src.height });
        });
        (m.texts || []).forEach(t => { if (t.kind === 'lyric' && !t.section && !t.value && !t.deleted && t.box) { const st = (m.staves || [])[0]; lyrics.push({ t, src, box: t.box, g: st ? st.gap : 12,fp:fps[mi],x:(t.box[0]+t.box[2])/2/src.width,y:(t.box[1]+t.box[3])/2/src.height }); } });
      });
      const max = Math.max(1, Math.min(36, Math.floor(Number(opt.maxDigits) || 36)));
      digits.sort((a,b)=>digitPriority(b)-digitPriority(a));
      const dq = digits.slice(0, max), lq = lyrics.slice(0, 20), res = { digits: dq.length, lyrics: lq.length, fixed: 0, taught: 0, lyricRead: 0, memory: fixedByMemory, mode: '' };
      if(S.owner)await Promise.all(dq.concat(lq).map(async it=>{it.sourceHash=await cropProof(it.src,it.box,it.g*1.2);}));
      if (!dq.length && !lq.length) { models.forEach(m => { if (m) m.aiDone = true; }); res.mode = 'none'; return res; }
      // 다른 사람·Claude 없음: 묻지 않고 기록 (주인이 나중에 검사·학습)
      if (!state().ai) {
        res.mode = 'recorded';
        return record('pending', {
          reviewed: false, title: opt.title || '', engine: root.ScoreV4 && root.ScoreV4.version,
          digits: dq.map(it => ({ fp: it.fp, x: +it.x.toFixed(4), y: +it.y.toFixed(4), sourceHash:it.sourceHash||null, guess: it.guess, priority:digitPriority(it), score: +(it.d.score || 0).toFixed(3), png: smallPng(it.src, it.box, it.g), z: packZ(it.d.z), ratio: (it.box[2] - it.box[0] + 1) / (it.box[3] - it.box[1] + 1) })),
          lyrics: lq.map(it => ({ fp:it.fp,x:it.x,y:it.y,sourceHash:it.sourceHash||null,priority:1000,png: smallPng(it.src, it.box, it.g) }))
        }).then(() => { models.forEach(m => { if (m) m.aiDone = true; }); return res; });
      }
      // GPT는 원본에서 읽은 숫자/가사를 임시 반영하되 확정 학습에는 넣지 않는다.
      if (gptLive()) {
        res.mode='gpt'; gptLast=[];
        const unresolved=[], log=[];
        const pending=(it,type)=>({type,fp:it.fp||null,x:it.x??null,y:it.y??null,box:it.box,sourceHash:it.sourceHash||null,priority:it.d?digitPriority(it):1000,guess:it.guess??null,score:it.d?.score??null,source:smallPng(it.src,it.box,it.g),confirmed:false});
        const save=(it,a,v,type)=>{
          const target=type==='digit'?it.d:it.t;
          const before=type==='digit'?{label:target.label,reject:target.reject,ai:target.ai,gptAccepted:target.gptAccepted}:{value:target.value,ai:target.ai};
          const entry={...pending(it,type),before,proposal:v,sure:a.sure===true,confirmed:false};
          log.push(entry);
          if (type==='digit') {
            if (v==null) { unresolved.push(entry); return; } // 삭제 제안은 수동 확인 전 유지
            if (target.label!==v || target.reject) res.fixed++;
            target.label=v;target.reject=false;target.ai=true;target.gptAccepted=true;
          } else {
            if (!v) { unresolved.push(entry);return; }
            target.value=v;target.ai=true;res.lyricRead++;
          }
          target.gptBefore=before;gptLast.push({target,before});
        };
        let p=Promise.resolve();
        if(dq.length)p=p.then(()=>askDigits(dq,opt)).then(R=>{
          S.asked+=dq.length;
          if(!R.who.includes('GPT'))throw Error('GPT 숫자 답 없음');
          const seen=new Set();
          for(const a of R.answers){const it=dq[a.n-1];if(!it||!a.sure||seen.has(a.n)||!(a.fret===null||(Number.isInteger(a.fret)&&a.fret>=0&&a.fret<=24)))continue;seen.add(a.n);save(it,a,a.fret===null?null:String(a.fret),'digit');}
          dq.forEach((it,i)=>{if(!seen.has(i+1))unresolved.push(pending(it,'digit'));});
        }).catch(()=>{dq.forEach(it=>unresolved.push(pending(it,'digit')));});
        if(lq.length)p=p.then(()=>askLyrics(lq,opt)).then(R=>{
          S.asked+=lq.length;const seen=new Set();
          if(R.who.includes('GPT'))for(const a of R.answers){const it=lq[a.n-1];if(!it||!a.sure||seen.has(a.n))continue;const v=String(a.text||'').trim();if(!v||/www|https?:|\.(com|net|org|kr|co)\b|@|©|copyright|all rights/i.test(v))continue;seen.add(a.n);save(it,a,v,'lyric');}
          lq.forEach((it,i)=>{if(!seen.has(i+1))unresolved.push(pending(it,'lyric'));});
        }).catch(()=>{lq.forEach(it=>unresolved.push(pending(it,'lyric')));});
        return p.then(()=>record('gpt-proposal',{title:opt.title||'',engine:root.ScoreV4&&root.ScoreV4.version,reviewed:false,confirmed:false,answers:log,unresolved})).then(()=>{
          models.forEach(m=>{if(m)m.aiDone=true;});notify();return res;
        });
      }
      // 주인 + Claude: 실시간으로 묻고 반영·학습·기록
      res.mode = 'ai';
      let p = Promise.resolve();
      const names = () => '내 Claude';
      if (dq.length) p = p.then(() => { if (opt.onStatus) opt.onStatus(`${names()}에게 확실하지 않은 숫자 ${dq.length}개를 묻는 중…`); return askDigits(dq, opt); }).then(R => {
        S.asked += dq.length;
        const log = [], ans = R.answers;
        ans.forEach(a => {
          const it = dq[(+a.n || 0) - 1]; if (!it) return;
          const v = a.fret == null ? null : String(+a.fret);
          log.push({ guess: it.guess, ai: v, sure: !!a.sure, by: a.by });
          if (!a.sure) return;
          if (v == null || !/^\d{1,2}$/.test(v) || +v > 24) { it.d.reject = true; it.d.aiNo = true; return; }
          if (it.d.label !== v) res.fixed++;
          it.d.label = v; it.d.verified = true; it.d.reject = false; it.d.ai = true;
          if (L && it.d.z) { try { L.add(it.d.z, L.ratioOf ? L.ratioOf(it.d) : 1, v, false, 'ai'); res.taught++; S.taught++; } catch (e) { /* 무시 */ } }
        });
        const byFp = {};
        ans.forEach(a => { const it = dq[(+a.n || 0) - 1]; if (!it || !a.sure || !it.fp) return; const v = a.fret == null ? null : String(+a.fret); (byFp[it.fp] = byFp[it.fp] || []).push({ x: +it.x.toFixed(4), y: +it.y.toFixed(4), label: v }); });
        return Promise.all(Object.keys(byFp).map(k => saveFix(k, byFp[k]))).then(() => record('ai-digits', { title: opt.title || '', ai: R.who, n: dq.length, fixed: res.fixed, taught: res.taught, answers: log }));
      }).catch(e => record('ai-error', { what: 'digits', code: e && e.code, message: String(e && e.message || e) }));
      if (lq.length) p = p.then(() => { if (opt.onStatus) opt.onStatus(`${names()}에게 가사 ${lq.length}줄을 묻는 중…`); return askLyrics(lq, opt); }).then(R => {
        S.asked += lq.length;
        R.answers.forEach(a => { const it = lq[(+a.n || 0) - 1]; if (it && a.text && a.sure && !/www|https?:|\.(com|net|org|kr|co)\b|\bcom\b|@|©|copyright|all rights|musicsheet|coverskills/i.test(String(a.text))) { it.t.value = String(a.text).trim();   /* 사이트 주소·저작권 글은 가사로 넣지 않음 (12-14 02:00) */ it.t.ai = true; res.lyricRead++; } });
        return record('ai-lyrics', { title: opt.title || '', ai: R.who, n: lq.length, read: res.lyricRead, answers: R.answers });
      }).catch(e => record('ai-error', { what: 'lyrics', code: e && e.code, message: String(e && e.message || e) }));
      return p.then(() => { models.forEach(m => { if (m) m.aiDone = true; }); notify(); return res; });
    }).then(res => {
      // 악보를 만들 때마다: 주인의 Claude 가 원본과 읽은 결과를 통째로 비교해 틀린 숫자를 고치고 기록한다
      if (opt.compare === false || !claudeLive()) return res;
      return compareAll(models, canvases, opt).then(c => { if (c) { res.compare = c; res.fixed += c.fixed; } return res; }).catch(() => res);
    });
  }


  // ---------- 악보 보관함: 원본 악보 + 변환한 악보를 같이 저장, 실행할 때마다 비교·인식 개선 (2026-11-29 수호 요청) ----------
  /* 저장 위치: 이 기기(IndexedDB 'sooho-archive') + 주인이 claude.ai 안에서 열면 클라우드(db data/users/<id>/archive/items, 그림은 assets).
   * 원본 악보 그림은 저장소(GitHub)에 올리지 않는다. 한 악보 = { id, title, at, engine, n(쪽 수), sig(마디별 읽은 내용), ai:{engine,at,fixed} }.
   * 시작할 때(startup): ① 엔진 버전이 바뀐 악보를 새 엔진으로 다시 읽어 예전 결과와 비교 ② 주인의 Claude 가 있으면 원본 그림과 읽은 내용을 Claude 가 비교해
   *   틀린 숫자를 고친 답(fixes)·모양 학습·기록(journal 'ai-compare')으로 남김 → Claude 가 없을 때 시작해도 그 답이 그대로 적용된다. */
  const ARCH_MAX = 30, ARCH_PAGES = 12;
  let archDb = null;
  function adb() {
    if (archDb) return archDb;
    archDb = new Promise((res, rej) => { try { const r = indexedDB.open('sooho-archive', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } });
    archDb.catch(() => { archDb = null; });
    return archDb;
  }
  const aput = (k, v) => adb().then(db => new Promise(res => { const t = db.transaction('kv', 'readwrite'); if (v == null) t.objectStore('kv').delete(k); else t.objectStore('kv').put(v, k); t.oncomplete = () => res(true); t.onerror = t.onabort = () => res(false); })).catch(() => false);
  const aget = k => adb().then(db => new Promise(res => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result == null ? null : q.result); q.onerror = () => res(null); })).catch(() => null);
  const engineVer = () => (root.ScoreV4 && root.ScoreV4.version) || '';
  const pageBlob = c => new Promise(r => { try { const k = Math.min(1, 1800 / c.width), t = document.createElement('canvas'); t.width = Math.round(c.width * k); t.height = Math.round(c.height * k); const x = t.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, t.width, t.height); x.drawImage(c, 0, 0, t.width, t.height); t.toBlob(b => r(b), 'image/jpeg', .85); } catch (e) { r(null); } });
  /** 마디별 읽은 내용(비교용 글자). 가사·코드는 빼고 음만 */
  function sigOf(tab) {
    return ((tab && tab.bars) || []).map(br => (br.beats || []).map(bt => (bt.rest ? 'r' : (bt.notes || []).map(n => n.string + ':' + (n.dead ? 'X' : n.fret) + (n.slide ? (n.slide === 4 ? '↘' : '↗') : '')).join('+')) + '/' + bt.units).join(' '));
  }
  const cloudCol = () => (S.db && S.owner && S.id) ? S.db.collection('data/users/' + S.id + '/archive/items') : null;
  function archList() { return aget('list').then(l => l || []); }
  /** 인식이 끝날 때마다 부름: 원본 쪽 그림 + 변환 결과를 같이 저장 */
  function archive(canvases, tab, opt) {
    opt = opt || {};
    const cs = (canvases || []).filter(Boolean).slice(0, ARCH_PAGES);
    if (!cs.length || !tab) return Promise.resolve(null);
    // 악보 구분: 첫 쪽 그림 지문 + 쪽 수 + 제목 (같은 악보를 다시 인식하면 같은 자리에 덮어씀)
    let th = 2166136261; const tt = String(opt.title || tab.title || ''); for (let i = 0; i < tt.length; i++) th = Math.imul(th ^ tt.charCodeAt(i), 16777619);
    const id = 'a' + String(fingerprint(cs[0]) || key()).replace(/[^a-z0-9]/gi, '').slice(-40) + '-' + cs.length + '-' + (th >>> 0).toString(36);
    const item = { id, title: opt.title || tab.title || '', at: now(), engine: engineVer(), n: cs.length, sig: sigOf(tab), page: (location.pathname.split('/').pop() || ''), report: tab.report ? { key: tab.report.key, measures: tab.report.measures, notes: tab.report.notes, uncertain: tab.report.uncertain } : null, ai: opt.ai || null };
    return Promise.all(cs.map(pageBlob)).then(blobs => {
      blobs = blobs.filter(Boolean); if (!blobs.length) return null;
      return aget('item:' + id).then(old => {
        if (old && old.ai && !item.ai) item.ai = old.ai;
        return aput('item:' + id, Object.assign({}, item, { pages: blobs }));
      }).then(() => archList()).then(list => {
        list = list.filter(x => x.id !== id); list.push({ id, title: item.title, at: item.at, engine: item.engine, n: item.n });
        const drop = list.length > ARCH_MAX ? list.splice(0, list.length - ARCH_MAX) : [];
        return Promise.all(drop.map(x => aput('item:' + x.id, null))).then(() => aput('list', list));
      }).then(() => init()).then(() => {
        const col = cloudCol(); if (!col) return;
        // 클라우드: 같은 악보가 이미 있으면 그림은 다시 올리지 않고 결과만 바꿈
        return col.doc(id).get().then(d => {
          const prev = d.exists ? d.data() : null;
          const body = { title: item.title, at: item.at, engine: item.engine, n: item.n, sig: JSON.stringify(item.sig).slice(0, 180000), page: item.page, ai: item.ai || (prev && prev.ai) || null };
          if (prev && prev.pages && prev.pages.length === blobs.length) { body.pages = prev.pages; return col.doc(id).set(body); }
          return use('assets').then(A => {
            if (!A) return;
            let q = Promise.resolve(); const ids = [];
            blobs.forEach(b => { q = q.then(() => A.upload(b, { type: 'image/jpeg' })).then(r => { ids.push(r.id); }); });
            return q.then(() => { body.pages = ids; return col.doc(id).set(body); });
          });
        }).then(() => archCloudTrim(col)).catch(e => { console.warn('악보 보관함: 클라우드에 저장하지 못했어요', e); });
      }).then(() => { S.archived = (S.archived || 0) + 1; notify(); return id; });
    }).catch(e => { console.warn('악보 보관함', e); return null; });
  }
  /* 계정 쪽 보관함도 ARCH_MAX 개까지만 (2026-12-07 수호: 「이런 파일들이 계속 쌓일 거잖아」 → 「4번도 하고」).
     전에는 이 기기 목록만 오래된 것을 버리고, 계정의 기록과 그림(저장소 파일)은 끝없이 남았다. 새 악보를 올린 뒤, 날짜(at)가 가장 오래된 것부터 넘치는 만큼 그림과 기록을 함께 지운다.
     저장소를 못 쓰는 화면이면 아무것도 지우지 않는다(기록만 지우면 그림이 버려진 채 남는다). 날짜가 없는 기록은 건드리지 않는다 */
  function archCloudTrim(col) {
    return Promise.all([col.limit(200).get(), use('assets')]).then(([sn, A]) => {
      if (!A || !sn || !sn.docs) return;
      const docs = sn.docs.map(d => ({ id: d.id, o: d.data() || {} })).filter(x => typeof x.o.at === 'number' && x.o.at > 0);
      if (docs.length <= ARCH_MAX) return;
      docs.sort((a, b) => b.o.at - a.o.at);
      let q = Promise.resolve();
      docs.slice(ARCH_MAX).forEach(x => { q = q.then(async () => { for (const pid of (x.o.pages || [])) { try { await A.delete(pid); } catch (e) { /* 이미 없음 */ } } await col.doc(x.id).delete(); }).catch(e => { console.warn('악보 보관함: 오래된 것을 지우지 못했어요', e); }); });
      return q;
    }).catch(e => { console.warn('악보 보관함 정리', e); });
  }
  // 이 기기에 없고 클라우드에만 있는 악보를 가져온다 (저장이 비워진 기기·다른 기기)
  function archPull() {
    const col = cloudCol(); if (!col) return Promise.resolve(0);
    return Promise.all([archList(), col.limit(ARCH_MAX).get()]).then(([list, sn]) => {
      let q = Promise.resolve(), n = 0;
      sn.docs.forEach(d => {
        const o = d.data() || {}; if (!o.pages || !o.pages.length || list.some(x => x.id === d.id)) return;
        q = q.then(() => Promise.all(o.pages.map(pid => fetch('/_blob/' + pid).then(r => r.ok ? r.blob() : null)))).then(blobs => {
          if (blobs.some(b => !b)) return;
          let sig = []; try { sig = JSON.parse(o.sig || '[]'); } catch (e) { /* 무시 */ }
          list.push({ id: d.id, title: o.title, at: o.at, engine: o.engine, n: o.n }); n++;
          return aput('item:' + d.id, { id: d.id, title: o.title, at: o.at, engine: o.engine, n: o.n, sig, page: o.page, ai: o.ai || null, pages: blobs });
        }).catch(() => {});
      });
      return q.then(() => n ? aput('list', list.sort((a, b) => (a.at || 0) - (b.at || 0))) : null).then(() => n);
    }).catch(() => 0);
  }
  function blobCanvas(b) {
    return createImageBitmap(b).then(bm => { const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bm, 0, 0); return c; });
  }
  /* 원본 한 쪽과 엔진이 읽은 내용을 Claude 가 비교. 줄마다 번호를 붙인 그림 1장 + 읽은 숫자 목록을 보내고, 틀린 숫자만 돌려받는다. */
  function compareSheet(m, src) {
    const staves = (m.staves || []).slice(0, 10), rows = [];
    if (!staves.length) return null;
    const W = 1500, pad = 8; let H = pad;
    staves.forEach((s, i) => {
      const G = s.gap, b = [Math.max(0, s.x0 - G * 2), Math.max(0, s.top - G * 1.6), Math.min(src.width - 1, s.x1 + G * 2), Math.min(src.height - 1, s.bot + G * 1.6)];
      const k = (W - 60) / (b[2] - b[0] + 1), h = Math.round((b[3] - b[1] + 1) * k);
      const ds = (m.digits || []).filter(d => !d.ignored && !d.merged && !d.reject && d.y >= s.top - 1 && d.y <= s.bot + 1 && /^(\d{1,2}|X)$/.test(String(d.label))).sort((p, q) => p.x - q.x || p.y - q.y);
      rows.push({ i: i + 1, b, k, h, y: H, ds, s }); H += h + pad;
    });
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.imageSmoothingQuality = 'high';
    rows.forEach(r => {
      x.drawImage(src, r.b[0], r.b[1], r.b[2] - r.b[0] + 1, r.b[3] - r.b[1] + 1, 56, r.y, W - 60, r.h);
      x.fillStyle = '#c62828'; x.font = 'bold 26px sans-serif'; x.textBaseline = 'middle'; x.fillText('#' + r.i, 4, r.y + r.h / 2);
    });
    const lines = rows.map(r => {
      const n = r.s.lines.length;
      return `#${r.i}: ` + (r.ds.map((d, j) => { let li = 0; r.s.lines.forEach((l, q) => { if (Math.abs(l.y - d.y) < Math.abs(r.s.lines[li].y - d.y)) li = q; }); return `${j + 1})${d.label}@${li + 1}`; }).join(' ') || '(읽은 숫자 없음)') + `  (줄 ${n}개)`;
    });
    return { c, rows, text: lines.join('\n') };
  }
  function comparePage(m, src, fp, opt) {
    const sh = compareSheet(m, src); if (!sh) return Promise.resolve({ fixed: 0, notes: '' });
    const L = root.ScoreLearn;
    return toBlob(sh.c).then(img => S.sample.json(
      `기타·베이스 TAB 악보의 줄(#번호)들을 잘라 붙인 그림이에요. 아래는 인식 프로그램이 각 줄에서 왼쪽부터 읽은 프렛 숫자예요. 「순번)숫자@몇째 가로줄(위에서부터)」 형식이고 X 는 X 표예요.\n` +
      `그림과 꼼꼼히 비교해서 틀리게 읽은 것만 알려 주세요. 맞는 것은 답하지 마세요. 확실한 것만 답하세요.\n${context(opt)}${sh.text}\n` +
      `JSON 으로만 답하세요: {"fixes":[{"row":1,"n":3,"fret":"7"}],"missing":[{"row":2,"after":4,"fret":"12","line":3}],"notes":"프로그램이 놓친 기호·되풀이되는 실수를 한두 문장으로"}\n` +
      `fixes 의 fret: 올바른 숫자(0~24) 또는 "X", 숫자가 아닌 것을 읽었으면 null. missing 은 그림에 있는데 목록에 없는 숫자(after=그 줄에서 바로 앞 순번, 맨 앞이면 0).`,
      { images: [img], cache: false })).then(a => {
      a = a || {}; S.asked++;
      const list = [], log = [];
      (a.fixes || []).forEach(f => {
        const r = sh.rows[(+f.row || 0) - 1], d = r && r.ds[(+f.n || 0) - 1]; if (!d) return;
        const v = f.fret == null ? null : String(f.fret).toUpperCase() === 'X' ? 'X' : String(+f.fret);
        if (v != null && v !== 'X' && (!/^\d{1,2}$/.test(v) || +v > 24)) return;
        if (v === String(d.label)) return;
        log.push({ row: +f.row, n: +f.n, was: d.label, now: v });
        list.push({ x: +(d.x / src.width).toFixed(4), y: +(d.y / src.height).toFixed(4), label: v });
        if (v == null) { d.reject = true; d.ignored = true; } else { d.label = v; d.verified = true; d.reject = false; d.ai = true; if (L && d.z && v !== 'X') { try { L.add(d.z, L.ratioOf ? L.ratioOf(d) : 1, v, false, 'ai'); S.taught++; } catch (e) { /* 무시 */ } } }
      });
      return saveFix(fp, list).then(() => ({ fixed: list.length, log, missing: (a.missing || []).slice(0, 20), notes: String(a.notes || '').slice(0, 400) }));
    });
  }
  /** 원본과 읽은 결과를 Claude 가 쪽마다 비교 (주인의 Claude 가 있을 때만). 결과는 고친 답·학습·기록으로 남는다 */
  function compareAll(models, canvases, opt) {
    opt = opt || {};
    if (!claudeLive()) return Promise.resolve(null);
    const res = { pages: 0, fixed: 0, missing: 0, notes: [] }, logs = [];
    let p = Promise.resolve();
    const nPages = Math.min(models.length, opt.maxPages || 6);   // 「1/3쪽」으로 알려 남은 시간을 어림할 수 있게 (2026-12-07 수호)
    models.slice(0, opt.maxPages || 6).forEach((m, i) => {
      const c = canvases[i]; if (!m || !c) return;
      p = p.then(() => { if (opt.onStatus) opt.onStatus(`내 Claude가 원본과 읽은 악보를 비교하는 중… ${i + 1}/${nPages}쪽`); return comparePage(m, c, fingerprint(c), opt); }).then(r => {
        res.pages++; res.fixed += r.fixed; res.missing += (r.missing || []).length; if (r.notes) res.notes.push(r.notes);
        logs.push({ page: i + 1, fixes: r.log, missing: r.missing, notes: r.notes });
      }).catch(e => { record('ai-error', { what: 'compare', code: e && e.code, message: String(e && e.message || e) }); });
    });
    return p.then(() => record('ai-compare', { title: opt.title || '', engine: engineVer(), pages: res.pages, fixed: res.fixed, missing: res.missing, detail: logs })).then(() => { notify(); return res; });
  }
  /** 프로그램을 시작할 때마다: 보관한 악보를 새 엔진으로 다시 읽어 비교하고, Claude 가 있으면 원본과 비교시켜 고친 답을 남긴다 */
  let startP = null;
  function startup(opt) {
    if (startP) return startP;
    opt = opt || {};
    const say = t => { S.archMsg = t; notify(); if (opt.onStatus) opt.onStatus(t); };
    startP = init().then(() => archPull()).then(() => archList()).then(async list => {
      S.archCount = list.length; notify();
      if (!list.length || !root.TabScan || gptLive()) return { items: 0 };
      await root.TabScan.ready();
      const ver = engineVer(), out = { items: list.length, reread: 0, changedBars: 0, aiFixed: 0, aiItems: 0 };
      const live = claudeLive();
      const todo = list.slice().reverse().filter(x => x.engine !== ver || live).slice(0, opt.max || 3);
      for (const head of todo) {
        /* 재생하는 동안은 쉰다 (2026-12-09 수호: 「처음 플레이 하다가 몇 번 멈추는 일」 → 재생 중 다른 일 쉬기) — 악보를 다시 읽는 일은 무거워 핸드폰 재생을 멈칫하게 했다 */
        for (let w = 0; w < 600 && typeof root.__soohoBusy === 'function' && root.__soohoBusy(); w++) await new Promise(res => setTimeout(res, 2000));
        if (gptLive() || (typeof root.__soohoBusy === 'function' && root.__soohoBusy())) break;
        const it = await aget('item:' + head.id); if (!it || !it.pages || !it.pages.length) continue;
        const needRead = it.engine !== ver, needAi = live && !(it.ai && it.ai.engine === ver);
        if (!needRead && !needAi) continue;
        say(`보관한 악보 「${it.title || '제목 없음'}」을(를) ${needRead ? '새 엔진(' + ver + ')으로 다시 읽어 ' : ''}비교하는 중…`);
        const files = it.pages.map((b, i) => new File([b], 'p' + (i + 1) + '.jpg', { type: 'image/jpeg' }));
        let r;
        try { r = await root.TabScan.recognize(files, { title: it.title, solfa: false, lyrics: false, chords: false, archive: false, compare: needAi, ai: !gptLive(), measureReview: false, aiOut: {} }); } catch (e) { console.warn(e); continue; }
        const sig = sigOf(r.tab), old = it.sig || [];
        let changed = 0; for (let i = 0; i < Math.max(sig.length, old.length); i++) if (sig[i] !== old[i]) changed++;
        const cmp = r.report && r.report.aiCompare;
        if (needRead) { out.reread++; out.changedBars += changed; }
        if (cmp) { out.aiItems++; out.aiFixed += cmp.fixed; }
        await record('recheck', { title: it.title || '', from: it.engine, to: ver, bars: sig.length, changed, ai: cmp ? { fixed: cmp.fixed, missing: cmp.missing, notes: cmp.notes } : null });
        it.engine = ver; it.sig = sig; it.checked = now(); if (cmp) it.ai = { engine: ver, at: now(), fixed: cmp.fixed };
        await aput('item:' + it.id, it);
        head.engine = ver;
        const col = cloudCol(); if (col) { try { await col.doc(it.id).update({ engine: ver, sig: JSON.stringify(sig).slice(0, 180000), ai: it.ai || null }); } catch (e) { /* 무시 */ } }
        await new Promise(res => setTimeout(res, 300));
      }
      await aput('list', list);
      say(out.reread || out.aiItems ? `보관한 악보 ${list.length}개 · 이번에 다시 읽은 악보 ${out.reread}개(달라진 마디 ${out.changedBars}개)` + (out.aiItems ? ` · Claude 비교 ${out.aiItems}개(고친 숫자 ${out.aiFixed}개)` : '') : `보관한 악보 ${list.length}개 · 모두 지금 엔진으로 확인돼 있어요`);
      return out;
    }).catch(e => { console.warn('악보 보관함 시작 작업', e); return null; });
    return startP;
  }

  // ---------- 다른 사람 기록 검사·학습 (주인) ----------
  function pendingCount() {
    return init().then(() => {
      if (!S.db || !S.owner) return 0;
      return S.db.collection('usage').get().then(us => Promise.all(us.docs.map(u => S.db.collection('usage/' + u.id + '/items').where('reviewed', '==', false).get().then(s => s.docs.length).catch(() => 0))))
        .then(a => a.reduce((x, y) => x + y, 0)).catch(() => 0);
    });
  }
  function imgFromData(url) { return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; }); }
  function reviewPending(onStatus) {
    let L = root.ScoreLearn;
    // 학습 엔진(learn.js)이 아직 없으면 먼저 불러옴 (공용 인식 엔진 준비)
    return init().then(() => (root.TabScan && root.TabScan.ready ? root.TabScan.ready().catch(() => {}) : null)).then(() => { L = root.ScoreLearn; }).then(() => {
      if (!S.db || !S.owner || !S.sample) return { reviewed: 0, taught: 0, note: 'claude.ai 안에서 주인이 열었을 때만 다른 사람 기록을 검사할 수 있어요' };
      let reviewed = 0, taught = 0, wrong = 0;
      return S.db.collection('usage').get().then(us => {
        let p = Promise.resolve();
        us.docs.forEach(u => {
          p = p.then(() => S.db.collection('usage/' + u.id + '/items').where('reviewed', '==', false).limit(20).get()).then(snap => {
            let q = Promise.resolve();
            snap.docs.forEach(doc => {
              const it = doc.data() || {}; const ds = (it.digits || []).filter(d => d.png);
              q = q.then(() => {
                if (onStatus) onStatus(`다른 사람 기록 검사 중… ${reviewed + 1}건째`);
                if (!ds.length) return doc.ref.update({ reviewed: true, reviewedAt: now() });
                return Promise.all(ds.map(d => imgFromData(d.png))).then(ims => {
                  const items = ims.map((im, i) => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0);
                    return { src: c, box: [c.width * .3, c.height * .25, c.width * .7, c.height * .75], g: c.height / 3, guess: ds[i].guess }; });
                  return askDigits(items, { title: it.title });
                }).then(R => {
                  const out = [], byFp = {};
                  R.answers.forEach(a => {
                    const d = ds[(+a.n || 0) - 1]; if (!d || !a.sure) return;
                    const v = a.fret == null ? null : String(+a.fret);
                    const ok = v === (d.guess == null ? null : String(d.guess)); if (!ok) wrong++;
                    out.push({ guess: d.guess, ai: v, ok, by: a.by });
                    if (d.fp && d.x != null) (byFp[d.fp] = byFp[d.fp] || []).push({ x: d.x, y: d.y, label: v });
                    if (v != null && /^\d{1,2}$/.test(v) && +v <= 24 && d.z && L) { try { L.add(new Float32Array(d.z.map(x => x / 255)), d.ratio || 1, v, false, 'ai'); taught++; S.taught++; } catch (e) { /* 무시 */ } }
                  });
                  reviewed++;
                  return Promise.all([doc.ref.update({ reviewed: true, reviewedAt: now(), review: out }), record('review', { from: u.id, title: it.title || '', results: out }), ...Object.keys(byFp).map(k => saveFix(k, byFp[k]))]);
                }).catch(e => record('ai-error', { what: 'review', code: e && e.code, message: String(e && e.message || e) }));
              });
            });
            return q;
          }).catch(() => {});
        });
        return p.then(() => { notify(); return { reviewed, taught, wrong }; });
      });
    });
  }

  // ---------- 기록 내보내기·가져오기 (GitHub 웹사이트·ChatGPT 기록을 claude.ai 쪽으로) ----------
  function exportLocal() {
    const readRecords=k=>{try{const rows=JSON.parse(localStorage.getItem(k)||'[]');return Array.isArray(rows)?rows:[];}catch(e){return [];}};
    let a=readRecords(LOCAL);
    if(S.owner)a=a.concat(readRecords(GPT_LOCAL));
    else a=a.filter(o=>o && o.who!=='수호' && !['owner-verdict','owner-fix','owner-confirmed-reuse','gpt-proposal','measure-pending'].includes(o.kind));
    const blob = new Blob([JSON.stringify({ schema: 'sooho-ai-journal-1', exported: now(), records: a, ...(S.owner?{learningSummary:ownerLearningSummary()}: {}) }, null, 1)], { type: 'application/json' });
    if (root.TabGP && root.TabGP.save && root.claude) return root.claude.use('downloads').then(d => d ? d.save({ filename: 'ai-기록.json', data: blob }) : null).then(() => a.length);
    const u = URL.createObjectURL(blob), el = document.createElement('a'); el.href = u; el.download = 'ai-기록.json'; document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(u), 3000);
    return Promise.resolve(a.length);
  }
  async function importFile(file,fromStudy=false,active=()=>true,received=null) {
    await init();
    if(fromStudy&&!active())return 0;
    if(!file||typeof file.text!=='function'||file.size>25000000)throw Error('기록 파일은 25MB 이하로');
    const t=await file.text();if(fromStudy&&!active())return 0;if(t.length>25000000)throw Error('기록 파일이 너무 큽니다');
    const parsed=JSON.parse(t),rs=parsed?.records;
    if(!Array.isArray(rs)||rs.length>1500)throw Error('기록 배열이 필요합니다');
    let n=0;
    for(const r of rs){
      if(fromStudy&&!active())return n;
      if(!r||typeof r!=='object'||Array.isArray(r))continue;
      if(r.kind==='owner-verdict'){
        if(!S.owner||!['objective','preference','uncertain'].includes(r.category))continue;
        const source=sourceImage(r.source),value=typeof r.value==='string'?r.value.trim().slice(0,1000):Number.isFinite(r.value)?String(r.value):'';
        const category=r.category==='objective'&&!source?'uncertain':r.category;
        const v={kind:'owner-verdict',t:Number.isFinite(r.t)&&r.t>0&&r.t<=now()+86400000?r.t:now(),title:String(r.title||'').trim().slice(0,160),type:String(r.type||'').slice(0,40),category,confirmed:category!=='uncertain'&&r.confirmed===true&&!!value,value,
          fp:validFp(r.fp)?r.fp:null,x:validPosition(r.x)?r.x:null,y:validPosition(r.y)?r.y:null,sourceHash:validProof(r.sourceHash)?r.sourceHash:null,source,
          measure:Number.isInteger(r.measure)?r.measure:null,originalMeasure:Number.isInteger(r.originalMeasure)?r.originalMeasure:null,partKind:['melody','tab'].includes(r.partKind)?r.partKind:null,partIndex:Number.isInteger(r.partIndex)?r.partIndex:null,
          engineGuess:editValue(r.engineGuess),gptProposal:editValue(r.gptProposal),reason:String(r.reason||'').slice(0,400),reasons:Array.isArray(r.reasons)?r.reasons.filter(x=>typeof x==='string').slice(0,12).map(x=>x.slice(0,80)):[],importedAt:now()};
        if(fromStudy&&/^[a-f0-9]{64}$/.test(r.verdictId)){
          v.verdictId=r.verdictId;v.origin='private-lab';
          if(['owner','candidate'].includes(r.parentKind)&&/^[a-f0-9]{64}$/.test(r.parent)){
            v.parent=r.parent;v.parentKind=r.parentKind;
          }
        }
        if(!v.title||!v.type)continue;
        const e=ownerEditEntry(v),prev=e?.target&&currentOwnerEdits().find(z=>z.target===e.target);
        const superseded=prev&&(prev.at>e.at||sameVerdict(prev,e));
        if(fromStudy){
          // A previous partial write or failed receipt can be replayed without
          // duplicating private content or overriding a newer active judgment.
          if(!active()||!e||!v.verdictId||!saveStudyVerdict(v))continue;
          if(!active()||(!superseded&&!rememberOwnerEdit(v)))continue;
          if(!active())return n;
          received?.add(v.verdictId);n++;continue;
        }
        if(superseded)continue;
        rememberOwnerEdit(v);await record('owner-verdict',v);n++;continue;
      }
      const o=Object.assign({},r,{importedFrom:String(r.who||'이 기기').slice(0,80),importedAt:now()});
      if(r.kind==='pending'&&S.db&&S.owner){
        await S.db.doc('usage/imported').set({last:now(),who:'가져온 기록'},{merge:true});
        await S.db.doc('usage/imported/items/'+key()).set(Object.assign(o,{kind:'pending',who:'가져온 기록',reviewed:false}));
      }else await record(r.kind==='pending'?'pending':'imported',Object.assign(o,r.kind==='pending'?{reviewed:false}:{}));
      n++;
    }
    return n;
  }

  // ---------- 작은 화면 ----------
  function panel(host, opt) {
    opt = opt || {};
    const box = document.createElement('div');
    box.className = 'aihelp';
    box.style.cssText = 'border:1px solid #d7cff0;border-radius:12px;padding:8px 12px;margin:8px 0;background:#f8f5ff;color:#222;font:14px/1.5 system-ui,sans-serif';
    box.innerHTML = '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>🤖 AI 도우미</b><span data-st style="color:#5b4a8a"></span>' +
      '<button type="button" data-rv hidden style="margin-left:auto;padding:6px 10px;border-radius:8px;border:1px solid #6a4fc8;background:#fff;color:#6a4fc8;font-weight:700;cursor:pointer">다른 사람 기록 검사·학습</button></div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><input data-n type="text" maxlength="200" placeholder="AI에게 알려 줄 것·요청 (예: 이 곡은 드롭 D, 가사는 …)" style="flex:1;min-width:180px;padding:7px;border:1px solid #bbb;border-radius:8px">' +
      '<button type="button" data-ns style="padding:6px 10px;border-radius:8px;border:1px solid #6a4fc8;background:#6a4fc8;color:#fff;font-weight:700;cursor:pointer">기록·전달</button></div>' +
      '<details style="margin-top:6px"><summary style="cursor:pointer;color:#5b4a8a">기록 내보내기/가져오기</summary>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button type="button" data-ex style="padding:6px 10px;border-radius:8px;border:1px solid #6a4fc8;background:#fff;color:#6a4fc8;cursor:pointer">이 기기 기록 내보내기</button>' +
      '<label style="padding:6px 10px;border-radius:8px;border:1px solid #6a4fc8;color:#6a4fc8;cursor:pointer">기록 가져오기<input data-im type="file" accept=".json,application/json" hidden></label></div>' +
      '<p style="font-size:12px;color:#777;margin:4px 0 0">기록에는 악보 조각이 포함될 수 있습니다. 파일을 공개하지 마세요.</p></details>' +
      '<div data-ar style="font-size:13px;color:#2e6b3a;margin-top:4px"></div>' +
      '<div data-m role="status" style="font-size:13px;color:#5b4a8a;min-height:18px;margin-top:4px"></div>';
    const gptBox=document.createElement('div');gptBox.hidden=true;gptBox.style.cssText='margin-top:6px;';
    gptBox.innerHTML='<div style="margin-bottom:6px"><a href="https://sooho-score-lab.lacymelon512.chatgpt.site" target="_blank" rel="noopener noreferrer">수호 악보 인식 연구실 열기</a> · 관리자 기록을 자동으로 모읍니다. GPT 연결 시 수정 전후도 검토하며 일일 한도를 사용합니다. <span data-study></span></div><label>GPT 검토 전용 키 <input type="password" data-gptkey autocomplete="off" placeholder="관리자 검토 키" style="max-width:180px"></label> <button type="button" data-gptconnect>연결</button> <button type="button" data-gptdisconnect hidden>연결 끊기</button><div data-gptmsg role="status" style="min-height:20px;font-size:12px"></div>';
    box.appendChild(gptBox);host.appendChild(box);
    const $ = q => box.querySelector(q);
    const paint = st => {
      gptBox.hidden = !st.owner || st.claude;
      $('[data-study]').textContent=st.owner&&studyStatus?studyStatus+(st.gpt?' · AI 검수 연결됨':' · AI 검수 대기'):'';
      $('[data-gptconnect]').hidden=st.gpt; $('[data-gptkey]').hidden=st.gpt; $('[data-gptdisconnect]').hidden=!st.gpt;
      $('[data-st]').textContent = st.gpt ? `GPT 연결됨 · 숫자·가사·마디·코드·빠르기 검토 · 미확정 후보 별도 기록` : st.claude ? `내 Claude 연결됨 · 실시간으로 묻고 배워요 (물음 ${st.asked} · 배움 ${st.taught} · 기록 ${st.recorded})`
        : st.anyAi && !st.owner ? '기록만 남겨요 (주인이 나중에 Claude로 검사·학습)'
        : st.cloud ? '기록만 남겨요' : 'Claude 밖에서 열었어요 · 이 기기에만 기록';
      $('[data-rv]').hidden = !st.claude;
      $('[data-ar]').textContent = st.archMsg ? '📚 ' + st.archMsg : st.archCount ? `📚 보관한 악보 ${st.archCount}개 (원본+변환 결과) · 시작할 때마다 다시 읽어 비교해요` : '📚 악보를 인식하면 원본과 변환 결과를 같이 보관하고, 시작할 때마다 비교해요';
    };
    $('[data-gptconnect]').onclick = async () => { const inp=$('[data-gptkey]'), token=inp.value; inp.value='';const b=$('[data-gptconnect]');b.disabled=true;try{const s=await connectGpt(token);$('[data-gptmsg]').textContent='연결됨 · '+s.model+' · 오늘 '+s.used+'/'+s.limit+'회';}catch(e){$('[data-gptmsg]').textContent=String(e.message||e);}finally{b.disabled=false;} };
    $('[data-gptdisconnect]').onclick = () => { disconnectGpt();$('[data-gptmsg]').textContent='연결 해제됨'; };
    S.listeners.push(paint); paint(state());
    $('[data-ex]').onclick = () => exportLocal().then(n => { $('[data-m]').textContent = `이 기기 기록 ${n}건을 파일로 내보냈어요.` + (S.owner && S.privateWriteFailed ? ' 기기 저장 공간 부족 등으로 일부 기록이 빠졌을 수 있어요.' : ''); }).catch(e => { $('[data-m]').textContent = '내보내지 못했어요: ' + (e && e.message || e); });
    $('[data-im]').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; importFile(f).then(n => { $('[data-m]').textContent = `기록 ${n}건을 가져와 합쳤어요.` + (state().claude ? ' [다른 사람 기록 검사·학습]으로 검사할 수 있어요.' : ''); }).catch(() => { $('[data-m]').textContent = '읽을 수 없는 기록 파일이에요.'; }); };
    init().then(st => { paint(st); if (st.claude) pendingCount().then(n => { if (n) $('[data-rv]').textContent = `다른 사람 기록 검사·학습 (${n}건)`; }); });
    $('[data-ns]').onclick = () => { const v = $('[data-n]').value.trim(); if (!v) return; note(v, { title: opt.title ? opt.title() : '' }).then(() => { $('[data-n]').value = ''; $('[data-m]').textContent = '기록했어요. 이 곡을 Claude에게 물을 때 함께 전달해요.'; }); };
    $('[data-rv]').onclick = () => { const b = $('[data-rv]'); b.disabled = true; reviewPending(t => { $('[data-m]').textContent = t; }).then(r => { $('[data-m]').textContent = r.note || `검사 ${r.reviewed}건 · 엔진이 틀린 숫자 ${r.wrong} · 새로 배운 모양 ${r.taught} · 고친 답은 같은 파일에 다음부터 자동 적용 (GitHub 반영은 매일 자동)`; b.textContent = '다른 사람 기록 검사·학습'; }).finally(() => { b.disabled = false; }); };
    return box;
  }

  function reset() { study=null;boundKey=studyStatus=studyReadAfter="";disconnectGpt(); S.ready = null; S.db = null; S.user = null; S.owner = false; S.id = null; S.flushed=false; }   // 깃허브 버전에서 수호 암호를 처음 넣었을 때 R2 저장소로 다시 시작 (2026-12-16)
  if(root.addEventListener && root.SoohoStudy){
    const sync=()=>{if(S.owner&&!idleBlock())pullStudy().catch(()=>{});};
    root.addEventListener('focus',sync);root.addEventListener('online',sync);
  }
  root.AIHelp = { confirmStudy, connectGpt, disconnectGpt, undoGpt, noteAdd, notesOf, askJson, askImages, docGet, docSet, colAll, reset, readTab, lineImages, hook, fixDocId, saveFix, fixesOf: fp => FIXES[fp] || null, init, state, improve, reviewMeasures, reviewParts, archive, startup, compareAll, sigOf, archList, fingerprint, loadFixes, reviewPending, pendingCount, note, record, panel, exportLocal, importFile, ownerLearningSummary, onChange: f => S.listeners.push(f) };
  init();
  // 프로그램을 시작하면(조금 뒤, 화면이 뜬 다음) 보관한 악보 비교·개선 작업을 시작한다
  if (typeof document !== 'undefined') setTimeout(() => { try { startup(); } catch (e) { /* 무시 */ } }, 6000);
})(typeof window !== 'undefined' ? window : globalThis);
