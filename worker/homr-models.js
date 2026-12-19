// homr-web 0.6.3의 공개 배포 파일만 중계한다. 사용자 파일과 인증 정보는 받지 않는다.
// 출처와 라이선스는 pc-helper/HOMR.md, 압축을 푼 ONNX 목록은 homr-web의 manifest 참조.
const homr = 'https://github.com/liebharc/homr/releases/download/onnx_checkpoints/';
export const releases = new Map([
  ['decoder.zip', {
    url: homr + 'decoder_pytorch_model_396-f6feedb42ff90087d898b0941a55d040fa6b2903.zip',
    bytes: 38770614, sha256: '0a2f023e1ecf41f5f969f2ed4ef80c050ce29a4996c6655056cf36c6104677e8',
  }],
  ['encoder.zip', {
    url: homr + 'encoder_pytorch_model_396-f6feedb42ff90087d898b0941a55d040fa6b2903.zip',
    bytes: 48277621, sha256: '9d9bc44da68c1180c85173d739edb2d703d90c0dbbdfadc9ebf6636685a5489b',
  }],
  ['segnet.zip', {
    url: homr + 'segnet_308-3296ccd40960f90ca6ab9c035cca945675d30a0f.zip',
    bytes: 53214519, sha256: '1d4277354a8397a6830ef1279232e6d989c2d254b7451525e53ff3d3754b1f70',
  }],
  ['rapidocr.whl', {
    url: 'https://files.pythonhosted.org/packages/55/ed/0ee9b9281986974be9d2406ae0134c8d7c91d2fc613f16ffda9701eeda6f/rapidocr-3.9.2-py3-none-any.whl',
    maxBytes: 32 * 1024 * 1024, sha256: '04d6b8d151f823d930bd91910555f57bea897c0c44fa6794267b94cf9c1ef9a0',
  }],
  ['tab.onnx', {
    url: 'https://github.com/jymen/homr-web/releases/download/models-homr0.7.0/tab-digits-037fac028e12.onnx',
    bytes: 471919, sha256: '037fac028e121b4d133e5f6bcd1099a1914e692e68ed90f7d3e1bb94d5bdcda3',
  }],
]);
const assetOrigins = new Set([
  'https://release-assets.githubusercontent.com',
  'https://objects.githubusercontent.com',
  'https://github-releases.githubusercontent.com',
]);
const headers = { 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff' };
const fail = status => new Response(null, { status, headers: { ...headers, 'Cache-Control': 'no-store' } });
const rightSize = (item, n) => Number.isSafeInteger(n) && n > 0 &&
  (item.bytes ? n === item.bytes : n <= item.maxBytes);

async function fill(bucket, key, item) {
  // GitHub 릴리스는 내려받기 전용 주소로 한 번 이동한다. 요청 헤더는 전달하지 않는다.
  const options = { redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(180000),
    headers: { 'User-Agent': 'sooho-homr-models', 'Accept-Encoding': 'identity' } };
  let response = await fetch(item.url, options);
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    await response.body?.cancel();
    const target = new URL(response.headers.get('Location'), item.url);
    if (new URL(item.url).hostname !== 'github.com' || !assetOrigins.has(target.origin) ||
        target.username || target.password) return false;
    response = await fetch(target.href, options);
  }
  const length = Number(response.headers.get('Content-Length') ?? item.bytes);
  if (response.status !== 200 || !response.body || !rightSize(item, length)) {
    await response.body?.cancel();
    return false;
  }
  // 크기가 고정된 스트림으로 바로 R2에 쓴다. SHA-256이 다르면 R2가 저장을 거부한다.
  if (typeof FixedLengthStream === 'undefined' || bucket.portable) {
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength !== length) return false;
    const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
    if (sha !== item.sha256) return false;
    await bucket.put(key, bytes, { sha256: sha });
    return true;
  }
  const { readable, writable } = new FixedLengthStream(length);
  await Promise.all([
    response.body.pipeTo(writable),
    bucket.put(key, readable, { sha256: item.sha256 }),
  ]);
  return true;
}

export async function homrArchive(bucket, name) {
  const item = releases.get(name);
  if (!item) return fail(404);
  if (!bucket) return fail(503);
  const key = 'homr/0.6.3/' + name;
  try {
    let obj = await bucket.get(key);
    if (!obj) {
      if (!await fill(bucket, key, item)) return fail(502);
      obj = await bucket.get(key);
    }
    if (obj && rightSize(item, obj.size) && obj.checksums?.toJSON().sha256 !== item.sha256) {
      // S3 and the Worker binding may expose different checksum metadata.
      const data=await obj.arrayBuffer();
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)),b=>b.toString(16).padStart(2,'0')).join('');
      if(hash!==item.sha256)return fail(502);
      return new Response(data,{headers:{...headers,'Content-Type':'application/octet-stream','Content-Length':String(data.byteLength),'Cache-Control':'public, max-age=31536000, immutable'}});
    }
    if (!obj || !rightSize(item, obj.size)) {
      await obj?.body.cancel();
      return fail(502);
    }
    return new Response(obj.body, { headers: {
      ...headers, 'Content-Type': 'application/octet-stream', 'Content-Length': String(obj.size),
      'Cache-Control': 'public, max-age=31536000, immutable', ETag: obj.httpEtag,
    } });
  } catch (_) { return fail(502); }
}
