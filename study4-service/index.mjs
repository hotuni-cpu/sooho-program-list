import {study4Private} from '../worker/study4-private.js'

const denied = status => new Response(null, {status, headers:{'Cache-Control':'no-store'}})
export default {
  async fetch(req, env) {
    const url = new URL(req.url)
    if (url.protocol !== 'https:' || !url.pathname.startsWith('/study4/')) return denied(404)
    if (!env.STUDY4_TOKEN || env.STUDY4_TOKEN.length < 32 || env.MODELS || !env.STUDY4_PRIVATE) return denied(503)
    const supplied = req.headers.get('Authorization') || ''
    const encoder = new TextEncoder()
    const expected = encoder.encode('Bearer ' + env.STUDY4_TOKEN)
    const actual = encoder.encode(supplied)
    if (actual.length !== expected.length || !crypto.subtle.timingSafeEqual(actual,expected)) return denied(401)
    try { return await study4Private(req,env) }
    catch { return denied(502) }
  }
}
