/* 페이지 안 스크립트·엔진 파일 문법 검사. 올리기 전에 매번: node tools/syntax.js *.html *.js */
const fs=require('fs');let bad=0;for(const f of process.argv.slice(2)){const s=fs.readFileSync(f,'utf8');if(/\.js$/.test(f)){try{new Function(s);}catch(e){bad++;console.log('문법 오류',f,e.message);}continue;}const re=/<script(?![^>]*\bsrc=)(?![^>]*type="(?!text\/javascript|module)[^"]*")[^>]*>([\s\S]*?)<\/script>/g;let m,i=0;while((m=re.exec(s))){i++;try{new Function(m[1]);}catch(e){bad++;console.log('문법 오류',f,'스크립트',i,e.message);}}}
console.log(bad?'실패 '+bad:'문법 검사 통과');process.exit(bad?1:0);
