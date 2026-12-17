// Node 22+. 별도 npm 작업 폴더에서 실행한다. 공개 배포는 --r2, 독립 배포는 모델 원본 폴더를 지정한다.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, resolve, basename } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { releases } from '../worker/homr-models.js';

const [modelsDir,outDir] = process.argv.slice(2);
if (!modelsDir || !outDir) throw Error('모델 원본 폴더 또는 --r2, 새 출력 폴더를 지정하세요.');
const modules = resolve('node_modules'), pkg = join(modules,'homr-web');
const require = createRequire(resolve('package.json'));
const { build } = require('esbuild');
const {version} = JSON.parse(await readFile(join(pkg,'package.json'),'utf8'));
if (version !== '0.6.3') throw Error('homr-web 0.6.3 전용 빌드입니다.');
const source = dirname(fileURLToPath(import.meta.url)), dist = join(pkg,'dist');
const { ARTIFACTS, MODEL_ROLES } = await import(pathToFileURL(join(dist,'models/manifest.js')).href);
const hash = data=>createHash('sha256').update(data).digest('hex');
const remote = modelsDir==='--r2';
const files = Object.entries(MODEL_ROLES).map(([name,role])=>{
  const {sha256,bytes,urlPath}=ARTIFACTS[role.cpu];
  if (!/^[a-f0-9]{64}$/.test(sha256) || urlPath!==sha256+'/'+basename(urlPath)) throw Error('모델 경로 오류');
  const archive=name.startsWith('ocr')?'rapidocr.whl':name==='tabDigits'?'tab.onnx':name+'.zip';
  if (!releases.has(archive)) throw Error('등록하지 않은 모델 '+name);
  return {sha256,bytes,urlPath,archive};
});
await mkdir(outDir);
if (!remote) for (const {sha256,bytes,urlPath} of files) {
  const data = await readFile(join(modelsDir,basename(urlPath)));
  if (data.length!==bytes || hash(data)!==sha256) throw Error('모델 불일치 '+basename(urlPath));
  await mkdir(join(outDir,'models',sha256),{recursive:true});
  await writeFile(join(outDir,'models',urlPath),data);
}
const common = {bundle:true,format:'esm',platform:'browser',target:'es2022',legalComments:'eof',
  nodePaths:[modules],external:['node:*','fs','path','crypto','url','module','worker_threads']};
const ort = join(modules,'onnxruntime-web','dist');
// 실행기와 OpenCV는 압축해서 보관한다. 저사양 기기에서 네트워크가 끊겨도 완료한 조각은 살린다.
const worker = await build({...common,write:false,minify:true,
  alias:{'onnxruntime-web':join(ort,'ort.wasm.bundle.min.mjs')},
  stdin:{resolveDir:dist,contents:`
    import { env } from 'onnxruntime-web';
    import './worker.js';
    // 초기화 메시지보다 먼저 전달된 로컬 WASM 바이트는 인식 프로토콜로 흘리지 않는다.
    self.addEventListener('message', e=>{
      if (e.data instanceof ArrayBuffer) {
        e.stopImmediatePropagation();
        env.wasm.wasmBinary = new Uint8Array(e.data);
      }
    },{capture:true,once:true});
  `}});
async function pack(name,raw) {
  const data=gzipSync(raw,{level:9}), step=1500000, parts=[];
  for (let off=0;off<data.length;off+=step) {
    const part=data.subarray(off,off+step), sha256=hash(part);
    const path=name+'-'+parts.length+'-'+sha256.slice(0,12)+'.bin';
    await writeFile(join(outDir,path),part);
    parts.push({path,sha256,bytes:part.length});
  }
  return parts;
}
const bundles={worker:await pack('worker',worker.outputFiles[0].contents),
  wasm:await pack('ort',await readFile(join(ort,'ort-wasm-simd-threaded.wasm')))};
const archives=remote ? Object.fromEntries([...releases].map(([k,{url,...meta}])=>[k,meta])) : null;
const config={bundles,files,archives};
await writeFile(join(outDir,'models.json'),JSON.stringify(config,null,2)+'\n');
await build({...common,entryPoints:[join(source,'homr-install.mjs')],outfile:join(outDir,'install.js'),
  alias:{'homr-model-cache':join(dist,'models/cache.js')},define:{HOMR_INSTALL:JSON.stringify(config)}});
await build({...common,entryPoints:[join(source,'homr-web-client.mjs')],outfile:join(outDir,'client.mjs'),
  alias:{'homr-engine':join(dist,'client.js'),'homr-model-cache':join(dist,'models/cache.js')},
  define:{HOMR_BUNDLES:JSON.stringify(bundles)}});
for (const name of ['LICENSE','NOTICE']) await copyFile(join(pkg,name),join(outDir,name));
let credits='ONNX Runtime 1.30.0 · Copyright (c) Microsoft Corporation. All rights reserved.\n';
credits+='MIT License\n\n'+(await readFile(join(modules,'fflate','LICENSE'),'utf8')).split('\n').slice(4).join('\n');
for (const name of ['fflate','delaunator','robust-predicates','@techstark/opencv-js'])
  credits+='\n'+name+'\n'+await readFile(join(modules,name,'LICENSE'),'utf8');
await writeFile(join(outDir,'THIRD-PARTY.txt'),credits);
console.log('웹 HOMR 배포 폴더',resolve(outDir));
