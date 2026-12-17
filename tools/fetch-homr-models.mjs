// Node 22, unzip. homr-web@0.6.3을 설치한 폴더에서 실행한다.
// node tools/fetch-homr-models.mjs <모델 폴더>
// 원본 경로는 jymen/homr-web v0.6.3+homr0.7.0의 tools/download-models.sh와
// tools/fetch-models.sh를 따른다. WASM에 쓰이는 7개만 받는다.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { lstat, mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

if (!process.argv[2]) throw Error('모델을 받을 폴더를 지정하세요.');
const output = resolve(process.argv[2]);
const pkg = resolve('node_modules/homr-web');
const { version } = JSON.parse(await readFile(join(pkg, 'package.json'), 'utf8'));
if (version !== '0.6.3') throw Error('homr-web 0.6.3 전용입니다.');
const { ARTIFACTS, MODEL_ROLES } = await import(pathToFileURL(join(pkg, 'dist/models/manifest.js')).href);
function model(role) {
  const { bytes, sha256, urlPath } = ARTIFACTS[MODEL_ROLES[role].cpu];
  const name = basename(urlPath);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.onnx$/.test(name) || !/^[a-f0-9]{64}$/.test(sha256)
      || urlPath !== sha256 + '/' + name || !Number.isSafeInteger(bytes) || bytes <= 0) {
    throw Error('모델 목록 오류 ' + role);
  }
  return { name, sha256, bytes };
}

// GitHub 릴리스의 압축 파일 해시. 압축을 푼 뒤에는 패키지의 ONNX 해시를 쓴다.
const homr = 'https://github.com/liebharc/homr/releases/download/onnx_checkpoints/';
const zips = {
  decoder: '0a2f023e1ecf41f5f969f2ed4ef80c050ce29a4996c6655056cf36c6104677e8',
  encoder: '9d9bc44da68c1180c85173d739edb2d703d90c0dbbdfadc9ebf6636685a5489b',
  segnet: '1d4277354a8397a6830ef1279232e6d989c2d254b7451525e53ff3d3754b1f70',
};
const tab = 'https://github.com/jymen/homr-web/releases/download/models-homr0.7.0/';
const rapid = 'https://www.modelscope.cn/models/RapidAI/RapidOCR/resolve/v3.9.2/onnx/';
const ocr = [
  { ...model('ocrDetect'), folder: 'PP-OCRv6/det/' },
  { ...model('ocrRecognize'), folder: 'PP-OCRv6/rec/' },
  { ...model('ocrClassify'), folder: 'PP-OCRv4/cls/' },
];
// RapidOCR가 PyPI에 배포한 원본 휠 역시 ZIP이다. Python 설치나 실행은 필요 없다.
const wheel = 'https://files.pythonhosted.org/packages/55/ed/0ee9b9281986974be9d2406ae0134c8d7c91d2fc613f16ffda9701eeda6f/rapidocr-3.9.2-py3-none-any.whl';
const wheelSha = '04d6b8d151f823d930bd91910555f57bea897c0c44fa6794267b94cf9c1ef9a0';
const run = promisify(execFile);

await mkdir(output, { recursive: true });
const stage = await mkdtemp(join(output, '.homr-'));

async function valid(path, file) {
  const info = await lstat(path).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!info?.isFile() || info.size !== file.bytes) return false;
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex') === file.sha256;
}

async function download(url, path, sha256, limit = 64 * 1024 * 1024) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(180000) });
      if (!response.ok || !response.body || !response.url.startsWith('https://')) {
        await response.body?.cancel();
        throw Error('HTTP ' + response.status);
      }
      const hash = createHash('sha256');
      let size = 0;
      await pipeline(response.body, async function* (stream) {
        for await (const chunk of stream) {
          size += chunk.length;
          if (size > limit) throw Error('파일 크기 초과');
          hash.update(chunk);
          yield chunk;
        }
      }, createWriteStream(path));
      if (hash.digest('hex') !== sha256) throw Error('SHA-256 불일치');
      return;
    } catch (error) {
      if (attempt === 3) throw Error(url + ' 다운로드 실패 (' + error.message + ')');
      await delay(attempt * 1500);
    }
  }
}

async function extract(archive, members) {
  await run('unzip', ['-q', '-o', '-j', archive, ...members, '-d', stage]);
}

async function install(file, source) {
  const target = join(output, file.name);
  if (await valid(target, file)) return;
  const tmp = join(stage, file.name);
  await source(tmp);
  if (!await valid(tmp, file)) throw Error('모델 원본이 일치하지 않습니다. ' + file.name);
  await rename(tmp, target);
  console.log('HOMR 준비 완료', file.name);
}

async function fetchHomr(role, sha256) {
  const file = model(role);
  await install(file, async () => {
    const name = file.name.replace(/\.onnx$/, '.zip');
    const archive = join(stage, name);
    await download(homr + name, archive, sha256);
    await extract(archive, [file.name]);
  });
}

async function fetchOcr() {
  const missing = [];
  for (const file of ocr) {
    if (!await valid(join(output, file.name), file)) missing.push(file);
  }
  if (!missing.length) return;
  try {
    const archive = join(stage, 'rapidocr.zip');
    await download(wheel, archive, wheelSha);
    await extract(archive, missing.map(file => 'rapidocr/models/' + file.name));
  } catch (error) {
    console.warn('RapidOCR 패키지를 풀 수 없어 개별 원본을 받습니다.', error.message);
  }
  for (const file of missing) {
    await install(file, async tmp => {
      if (!await valid(tmp, file)) await download(rapid + file.folder + file.name, tmp, file.sha256, file.bytes);
    });
  }
}

try {
  const digits = model('tabDigits');
  // 실패한 작업이 있어도 나머지 다운로드를 끝낸 뒤 임시 폴더를 비운다.
  const results = await Promise.allSettled([
    ...Object.entries(zips).map(([role, sha]) => fetchHomr(role, sha)),
    install(digits, tmp => download(tab + digits.name, tmp, digits.sha256, digits.bytes)),
    fetchOcr(),
  ]);
  const errors = results.filter(result => result.status === 'rejected').map(result => result.reason);
  if (errors.length) throw new AggregateError(errors, 'HOMR 모델을 모두 받지 못했습니다.');
  console.log('HOMR 웹 모델 7개 준비 완료', output);
} finally {
  await rm(stage, { recursive: true, force: true });
}
