// 12번 유튜브 중계(worker/yt-relay.js) 시험용 가짜 R2 저장소와 작은 HTTP 서버. 진짜 서버·유튜브에는 닿지 않는다.
import http from 'node:http';
import { ytRelay } from '../worker/yt-relay.js';
if (!globalThis.FixedLengthStream) globalThis.FixedLengthStream = class extends TransformStream { constructor() { super(); } };
export function makeStore() {
  const objects = new Map(); let rev = 0;
  const view = o => o && { key: o.key, etag: o.etag, size: o.bytes.length, json: async () => JSON.parse(Buffer.from(o.bytes).toString('utf8')),
    get body() { return new Blob([o.bytes]).stream(); } };
  return {
    objects,
    async get(key) { return view(objects.get(key)) || null; },
    async head(key) { return view(objects.get(key)) || null; },
    async put(key, value, { onlyIf } = {}) {
      const old = objects.get(key);
      if (onlyIf && (old ? onlyIf.etagMatches !== old.etag : onlyIf.etagDoesNotMatch !== '*')) return null;
      const bytes = typeof value === 'string' ? Buffer.from(value) : Buffer.from(await new Response(value).arrayBuffer());
      const o = { key, etag: String(++rev), bytes }; objects.set(key, o); return view(o);
    },
    async list({ prefix }) { return { objects: [...objects.values()].filter(o => o.key.startsWith(prefix)).map(view), truncated: false }; },
    async delete(keys) { for (const k of [].concat(keys)) objects.delete(k); }
  };
}
export const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' };
// node tests/yt-relay-mock.mjs 47400  → http://127.0.0.1:47400/yt/… (관리자 암호 test-admin)
export function serve(port, env) {
  const server = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    const request = new Request('http://127.0.0.1:' + port + req.url, { method: req.method, headers: req.headers,
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : body, duplex: 'half' });
    try {
      const r = await ytRelay(request, env, CORS, null);
      const out = Buffer.from(await r.arrayBuffer());
      const head = Object.fromEntries(r.headers); head['content-length'] = String(out.length);
      res.writeHead(r.status, head); res.end(out);
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  return new Promise(ok => server.listen(port, '127.0.0.1', () => ok(server)));
}
if (process.argv[1] && process.argv[1].endsWith('yt-relay-mock.mjs')) {
  const port = Number(process.argv[2]) || 47400;
  await serve(port, { ADMIN_KEY: 'test-admin', VIEW_KEY: 'member', MODELS: makeStore() });
  console.log('가짜 유튜브 중계 서버 ' + port);
}
