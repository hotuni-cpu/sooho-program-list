// Log only response codes. No URLs, headers, identifiers or response bodies.
const dc = require('node:diagnostics_channel');
const fs = require('node:fs');
function report(request, code) {
  try {
    const host = new URL(request.origin).hostname;
    if (!/(^|\.)(youtube\.com|googlevideo\.com|googleapis\.com)$/.test(host)) return;
    console.log('11 upstream', code);
    if (code === 403) fs.writeFileSync('/tmp/sooho-denied', '403');
    if (code === 429) fs.writeFileSync('/tmp/sooho-rate-limit', '429');
  } catch {}
}
dc.channel('undici:request:headers').subscribe(({request,response})=>report(request,response.statusCode));
dc.channel('undici:request:error').subscribe(({request,error})=>report(request,/^[A-Z_0-9]+$/.test(error.code)?error.code:'NETWORK_ERROR'));
