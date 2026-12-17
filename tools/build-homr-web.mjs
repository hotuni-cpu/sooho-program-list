// 자체 서버에 배치할 정적 파일을 준비한다. 원본 모델과 라이브러리는 운영자가
// 별도 작업 폴더에 준비하며, 이 명령은 네트워크 요청이나 업로드를 하지 않는다.
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, resolve, basename } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const [modelsDir,outDir] = process.argv.slice(2);
if (!modelsDir || !outDir) throw Error('모델 원본 폴더와 새 출력 폴더를 지정하세요.');
const modules = resolve('node_modules'), pkg = join(modules,'homr-web');
const require = createRequire(resolve('package.json'));
const { build } = require('esbuild');
const {version} = JSON.parse(await readFile(join(pkg,'package.json'),'utf8'));
if (version !== '0.6.3') throw Error('homr-web 0.6.3 전용 빌드입니다.');
const source = dirname(fileURLToPath(import.meta.url)), dist = join(pkg,'dist');
const { ARTIFACTS, MODEL_ROLES } = await import(pathToFileURL(join(dist,'models/manifest.js')).href);
// 런타임은 WASM으로 고정한다. GPU 전용 가중치는 복사하지 않는다.
const files = Object.values(MODEL_ROLES).map(role=>{
  const {sha256,bytes,urlPath}=ARTIFACTS[role.cpu];
  if (!/^[a-f0-9]{64}$/.test(sha256) || urlPath!==sha256+'/'+basename(urlPath)) throw Error('모델 경로 오류');
  return {sha256,bytes,urlPath};
});
await mkdir(outDir); // 기존 배치본을 덮어쓰지 않는다.
for (const {sha256,bytes,urlPath} of files) {
  const data = await readFile(join(modelsDir,basename(urlPath)));
  if (data.length!==bytes || createHash('sha256').update(data).digest('hex')!==sha256) {
    throw Error('모델이 0.6.3 버전과 일치하지 않습니다. '+basename(urlPath));
  }
  await mkdir(join(outDir,'models',sha256),{recursive:true});
  await writeFile(join(outDir,'models',urlPath),data);
}
const shared = {bundle:true,format:'esm',platform:'browser',target:'es2022',legalComments:'eof',
  external:['node:*','fs','path','crypto','url','module','worker_threads']};
await build({...shared,entryPoints:[join(dist,'worker.js')],outfile:join(outDir,'worker.js')});
await build({...shared,entryPoints:[join(dist,'client.js')],outfile:join(outDir,'engine.mjs')});
await build({...shared,entryPoints:[join(source,'homr-web-client.mjs')],outfile:join(outDir,'client.mjs'),
  alias:{'homr-model-cache':join(dist,'models/cache.js')},
  define:{HOMR_ASSETS:JSON.stringify(files)}});
const ort = join(modules,'onnxruntime-web','dist');
await mkdir(join(outDir,'runtime'));
for (const name of await readdir(ort)) {
  if (/^ort-wasm.*\.(wasm|mjs)$/.test(name)) await copyFile(join(ort,name),join(outDir,'runtime',name));
}
for (const name of ['LICENSE','NOTICE']) await copyFile(join(pkg,name),join(outDir,name));
await writeFile(join(outDir,'models.json'),JSON.stringify(files,null,2));
console.log('로컬 배치 파일을 준비했습니다. 서버에는 올리지 않았습니다.',resolve(outDir));
