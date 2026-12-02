/* 큰 이진 파일을 「gzip → base64 글 조각」으로 싸서 프로그램 폴더에 넣는다.
 * claude.ai 아티팩트는 글 파일(.txt, 조각당 16MB 이하)만 받아 주므로, 신경망 실행 부품(.wasm)과 분리 모델(.onnx)을 이렇게 넣는다.
 * 사용: node tools/pack-bin.js <입력 파일> <출력 폴더> <이름> [조각 크기 MB=12]
 * 결과: <출력 폴더>/<이름>.NN.txt 조각들과 <이름>.json(조각 수·원래 크기·SHA-256). 푸는 쪽은 stems.js 의 loadPacked.
 * --bin 을 붙이면 base64 없이 gzip 이진 조각(<이름>.NN.bin, 기본 45MB)으로 싼다 — 깃허브 페이지용(글로 바꾸지 않아 25% 작다). */
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const BIN = process.argv.includes('--bin'), args = process.argv.slice(2).filter(a => a !== '--bin');
const [inFile, outDir, name, mb] = args;
if (!inFile || !outDir || !name) { console.log('사용: node tools/pack-bin.js <입력> <출력 폴더> <이름> [조각 MB]'); process.exit(1); }
const raw = fs.readFileSync(inFile), gz = zlib.gzipSync(raw, { level: 9 });
const part = Math.floor((+mb || (BIN ? 45 : 11.5)) * 1048576 / 3) * 3;     // 3의 배수: 조각마다 base64 가 딱 떨어져 따로 풀 수 있다
fs.mkdirSync(outDir, { recursive: true });
fs.readdirSync(outDir).filter(f => f.startsWith(name + '.') && /\.\d\d\.(txt|bin)$/.test(f)).forEach(f => fs.unlinkSync(path.join(outDir, f)));
const parts = [];
for (let o = 0, i = 0; o < gz.length; o += part, i++) {
  const f = name + '.' + String(i).padStart(2, '0') + (BIN ? '.bin' : '.txt'), piece = gz.subarray(o, Math.min(gz.length, o + part));
  fs.writeFileSync(path.join(outDir, f), BIN ? piece : piece.toString('base64'));
  parts.push(f);
}
const meta = { name, parts, bytes: raw.length, gzip: gz.length, sha256: crypto.createHash('sha256').update(raw).digest('hex'), packed: new Date().toISOString().slice(0, 10) };
if (BIN) meta.format = 'gz';
fs.writeFileSync(path.join(outDir, name + '.json'), JSON.stringify(meta));
console.log(name, '원래', (raw.length / 1048576).toFixed(1) + 'MB', '→ gzip', (gz.length / 1048576).toFixed(1) + 'MB', '→ 조각', parts.length, '개');
