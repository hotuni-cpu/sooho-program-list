const H=require('./harness'),D=JSON.parse(require('fs').readFileSync('/tmp/lab/db.json'));const OLD=!!process.env.V;
(async()=>{const by={};let T=0;for(const s of require('./data').load()){const d=D['MusicDelta_'+s.id+'.mix'];H.truth(s);for(const own of [true,false]){const X=await H.job(s,own);
 for(const [k,y] of Object.entries(H.starts(X,s))){let r=await H.oldEngine(X,y,{...d.s,v:2},OLD);if(!OLD){const t=Date.now(),z=X.E.drumFit(X.J,r);T+=Date.now()-t;if(z?.moved&&X.F.rate(z.y)?.total>=X.F.rate(r).total-.08)r=z.y;}const a=H.stat(X,s,r);(by[own?'드럼소리':'전체음원']??=[]).push([s.id,a.m,a.p90,a.far]);}}}
 const med=(v,i)=>H.median(v.map(x=>x[i])).toFixed(1);for(const k in by){const v=by[k];console.log(k,'가운데',med(v,1),'90%',med(v,2),'25ms넘는 음',med(v,3)+'%','틀린 경우',v.filter(x=>x[1]>25).length+'/'+v.length);
  if(process.argv[2]){const o={};v.forEach(x=>(o[x[0]]??=[]).push(x[1]));console.log(Object.entries(o).map(([a,b])=>a+' '+H.median(b).toFixed(1)).join(', '));}}console.log('ms',T);})();
