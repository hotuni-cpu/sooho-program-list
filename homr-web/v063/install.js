// <define:HOMR_INSTALL>
var define_HOMR_INSTALL_default = { bundles: { worker: [{ path: "worker-0-35b2adde4de3.bin", sha256: "35b2adde4de3048a7b153bb4c273011e667f40f2fbbe560ec89d2441508549ea", bytes: 15e5 }, { path: "worker-1-d77bab2716b7.bin", sha256: "d77bab2716b7f2278ef2faccdee5f1efb79dbda79715baf8898f0cd34cd2bf05", bytes: 15e5 }, { path: "worker-2-2a4e6382a533.bin", sha256: "2a4e6382a533b7699040228535fa28d34c88a41a042b1bffe7bbaa988cdadf8c", bytes: 593938 }], wasm: [{ path: "ort-0-617ccc86e7c4.bin", sha256: "617ccc86e7c47d6dedffcbb42fd69eb98946f1454a5ac34aae8ce2924f67072b", bytes: 15e5 }, { path: "ort-1-59c4dc382f4b.bin", sha256: "59c4dc382f4b734c7daee15a92e1eb7d86ad181bf87c06037e90bfe099f58181", bytes: 15e5 }, { path: "ort-2-8286f81bc8cf.bin", sha256: "8286f81bc8cf9f6a95d1fec7610dea0df4fb2d3635c266f24fc968f230496a0a", bytes: 687160 }] }, files: [{ sha256: "3e10fd5ae52d0b86792721922fcd954c283a7ed365de7446425bdabe38f3e57d", bytes: 47299551, urlPath: "3e10fd5ae52d0b86792721922fcd954c283a7ed365de7446425bdabe38f3e57d/decoder_pytorch_model_396-f6feedb42ff90087d898b0941a55d040fa6b2903.onnx", archive: "decoder.zip" }, { sha256: "4c16df852b3789f2676b0d49f0545dab0740e4005f7b472c5252add642f5d5eb", bytes: 52861122, urlPath: "4c16df852b3789f2676b0d49f0545dab0740e4005f7b472c5252add642f5d5eb/encoder_pytorch_model_396-f6feedb42ff90087d898b0941a55d040fa6b2903.onnx", archive: "encoder.zip" }, { sha256: "e47acedf663230f8863ff1ab0e64dd2d82b838fceb5957146dab185a89d6215c", bytes: 585532, urlPath: "e47acedf663230f8863ff1ab0e64dd2d82b838fceb5957146dab185a89d6215c/ch_ppocr_mobile_v2.0_cls_mobile.onnx", archive: "rapidocr.whl" }, { sha256: "090f04abcd9d9a7498bc4ebf677e4cb9bdce1fe4197ddb7e529f1ef44e1ff94f", bytes: 9929594, urlPath: "090f04abcd9d9a7498bc4ebf677e4cb9bdce1fe4197ddb7e529f1ef44e1ff94f/PP-OCRv6_det_small.onnx", archive: "rapidocr.whl" }, { sha256: "6f327246b50388f3c176ae304bd95767ea6dc0c9ae92153ef8cbe210b3c14884", bytes: 21234383, urlPath: "6f327246b50388f3c176ae304bd95767ea6dc0c9ae92153ef8cbe210b3c14884/PP-OCRv6_rec_small.onnx", archive: "rapidocr.whl" }, { sha256: "6ed36640db4ef5d223098b6d5efe4eda97c66b24a2c72faab8a018c749003a8d", bytes: 57311361, urlPath: "6ed36640db4ef5d223098b6d5efe4eda97c66b24a2c72faab8a018c749003a8d/segnet_308-3296ccd40960f90ca6ab9c035cca945675d30a0f.onnx", archive: "segnet.zip" }, { sha256: "037fac028e121b4d133e5f6bcd1099a1914e692e68ed90f7d3e1bb94d5bdcda3", bytes: 471919, urlPath: "037fac028e121b4d133e5f6bcd1099a1914e692e68ed90f7d3e1bb94d5bdcda3/tab-digits-037fac028e12.onnx", archive: "tab.onnx" }], archives: { "decoder.zip": { bytes: 38770614, sha256: "0a2f023e1ecf41f5f969f2ed4ef80c050ce29a4996c6655056cf36c6104677e8" }, "encoder.zip": { bytes: 48277621, sha256: "9d9bc44da68c1180c85173d739edb2d703d90c0dbbdfadc9ebf6636685a5489b" }, "segnet.zip": { bytes: 53214519, sha256: "1d4277354a8397a6830ef1279232e6d989c2d254b7451525e53ff3d3754b1f70" }, "rapidocr.whl": { maxBytes: 33554432, sha256: "04d6b8d151f823d930bd91910555f57bea897c0c44fa6794267b94cf9c1ef9a0" }, "tab.onnx": { bytes: 471919, sha256: "037fac028e121b4d133e5f6bcd1099a1914e692e68ed90f7d3e1bb94d5bdcda3" } } };

// node_modules/fflate/esm/browser.js
var u8 = Uint8Array;
var u16 = Uint16Array;
var i32 = Int32Array;
var fleb = new u8([
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  1,
  1,
  1,
  1,
  2,
  2,
  2,
  2,
  3,
  3,
  3,
  3,
  4,
  4,
  4,
  4,
  5,
  5,
  5,
  5,
  0,
  /* unused */
  0,
  0,
  /* impossible */
  0
]);
var fdeb = new u8([
  0,
  0,
  0,
  0,
  1,
  1,
  2,
  2,
  3,
  3,
  4,
  4,
  5,
  5,
  6,
  6,
  7,
  7,
  8,
  8,
  9,
  9,
  10,
  10,
  11,
  11,
  12,
  12,
  13,
  13,
  /* unused */
  0,
  0
]);
var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
var freb = function(eb, start) {
  var b = new u16(31);
  for (var i = 0; i < 31; ++i) {
    b[i] = start += 1 << eb[i - 1];
  }
  var r = new i32(b[30]);
  for (var i = 1; i < 30; ++i) {
    for (var j = b[i]; j < b[i + 1]; ++j) {
      r[j] = j - b[i] << 5 | i;
    }
  }
  return { b, r };
};
var _a = freb(fleb, 2);
var fl = _a.b;
var revfl = _a.r;
fl[28] = 258, revfl[258] = 28;
var _b = freb(fdeb, 0);
var fd = _b.b;
var revfd = _b.r;
var rev = new u16(32768);
for (i = 0; i < 32768; ++i) {
  x = (i & 43690) >> 1 | (i & 21845) << 1;
  x = (x & 52428) >> 2 | (x & 13107) << 2;
  x = (x & 61680) >> 4 | (x & 3855) << 4;
  rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
}
var x;
var i;
var hMap = (function(cd, mb, r) {
  var s = cd.length;
  var i = 0;
  var l = new u16(mb);
  for (; i < s; ++i) {
    if (cd[i])
      ++l[cd[i] - 1];
  }
  var le = new u16(mb);
  for (i = 1; i < mb; ++i) {
    le[i] = le[i - 1] + l[i - 1] << 1;
  }
  var co;
  if (r) {
    co = new u16(1 << mb);
    var rvb = 15 - mb;
    for (i = 0; i < s; ++i) {
      if (cd[i]) {
        var sv = i << 4 | cd[i];
        var r_1 = mb - cd[i];
        var v = le[cd[i] - 1]++ << r_1;
        for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
          co[rev[v] >> rvb] = sv;
        }
      }
    }
  } else {
    co = new u16(s);
    for (i = 0; i < s; ++i) {
      if (cd[i]) {
        co[i] = rev[le[cd[i] - 1]++] >> 15 - cd[i];
      }
    }
  }
  return co;
});
var flt = new u8(288);
for (i = 0; i < 144; ++i)
  flt[i] = 8;
var i;
for (i = 144; i < 256; ++i)
  flt[i] = 9;
var i;
for (i = 256; i < 280; ++i)
  flt[i] = 7;
var i;
for (i = 280; i < 288; ++i)
  flt[i] = 8;
var i;
var fdt = new u8(32);
for (i = 0; i < 32; ++i)
  fdt[i] = 5;
var i;
var flrm = /* @__PURE__ */ hMap(flt, 9, 1);
var fdrm = /* @__PURE__ */ hMap(fdt, 5, 1);
var max = function(a) {
  var m = a[0];
  for (var i = 1; i < a.length; ++i) {
    if (a[i] > m)
      m = a[i];
  }
  return m;
};
var bits = function(d, p, m) {
  var o = p / 8 | 0;
  return (d[o] | d[o + 1] << 8) >> (p & 7) & m;
};
var bits16 = function(d, p) {
  var o = p / 8 | 0;
  return (d[o] | d[o + 1] << 8 | d[o + 2] << 16) >> (p & 7);
};
var shft = function(p) {
  return (p + 7) / 8 | 0;
};
var slc = function(v, s, e) {
  if (s == null || s < 0)
    s = 0;
  if (e == null || e > v.length)
    e = v.length;
  return new u8(v.subarray(s, e));
};
var ec = [
  "unexpected EOF",
  "invalid block type",
  "invalid length/literal",
  "invalid distance",
  "stream finished",
  "no stream handler",
  ,
  "no callback",
  "invalid UTF-8 data",
  "extra field too long",
  "date not in range 1980-2099",
  "filename too long",
  "stream finishing",
  "invalid zip data"
  // determined by unknown compression method
];
var err = function(ind, msg, nt) {
  var e = new Error(msg || ec[ind]);
  e.code = ind;
  if (Error.captureStackTrace)
    Error.captureStackTrace(e, err);
  if (!nt)
    throw e;
  return e;
};
var inflt = function(dat, st, buf, dict) {
  var sl = dat.length, dl = dict ? dict.length : 0;
  if (!sl || st.f && !st.l)
    return buf || new u8(0);
  var noBuf = !buf;
  var resize = noBuf || st.i != 2;
  var noSt = st.i;
  if (noBuf)
    buf = new u8(sl * 3);
  var cbuf = function(l2) {
    var bl = buf.length;
    if (l2 > bl) {
      var nbuf = new u8(Math.max(bl * 2, l2));
      nbuf.set(buf);
      buf = nbuf;
    }
  };
  var final = st.f || 0, pos = st.p || 0, bt = st.b || 0, lm = st.l, dm = st.d, lbt = st.m, dbt = st.n;
  var tbts = sl * 8;
  do {
    if (!lm) {
      final = bits(dat, pos, 1);
      var type = bits(dat, pos + 1, 3);
      pos += 3;
      if (!type) {
        var s = shft(pos) + 4, l = dat[s - 4] | dat[s - 3] << 8, t = s + l;
        if (t > sl) {
          if (noSt)
            err(0);
          break;
        }
        if (resize)
          cbuf(bt + l);
        buf.set(dat.subarray(s, t), bt);
        st.b = bt += l, st.p = pos = t * 8, st.f = final;
        continue;
      } else if (type == 1)
        lm = flrm, dm = fdrm, lbt = 9, dbt = 5;
      else if (type == 2) {
        var hLit = bits(dat, pos, 31) + 257, hcLen = bits(dat, pos + 10, 15) + 4;
        var tl = hLit + bits(dat, pos + 5, 31) + 1;
        pos += 14;
        var ldt = new u8(tl);
        var clt = new u8(19);
        for (var i = 0; i < hcLen; ++i) {
          clt[clim[i]] = bits(dat, pos + i * 3, 7);
        }
        pos += hcLen * 3;
        var clb = max(clt), clbmsk = (1 << clb) - 1;
        var clm = hMap(clt, clb, 1);
        for (var i = 0; i < tl; ) {
          var r = clm[bits(dat, pos, clbmsk)];
          pos += r & 15;
          var s = r >> 4;
          if (s < 16) {
            ldt[i++] = s;
          } else {
            var c = 0, n2 = 0;
            if (s == 16)
              n2 = 3 + bits(dat, pos, 3), pos += 2, c = ldt[i - 1];
            else if (s == 17)
              n2 = 3 + bits(dat, pos, 7), pos += 3;
            else if (s == 18)
              n2 = 11 + bits(dat, pos, 127), pos += 7;
            while (n2--)
              ldt[i++] = c;
          }
        }
        var lt = ldt.subarray(0, hLit), dt = ldt.subarray(hLit);
        lbt = max(lt);
        dbt = max(dt);
        lm = hMap(lt, lbt, 1);
        dm = hMap(dt, dbt, 1);
      } else
        err(1);
      if (pos > tbts) {
        if (noSt)
          err(0);
        break;
      }
    }
    if (resize)
      cbuf(bt + 131072);
    var lms = (1 << lbt) - 1, dms = (1 << dbt) - 1;
    var lpos = pos;
    for (; ; lpos = pos) {
      var c = lm[bits16(dat, pos) & lms], sym = c >> 4;
      pos += c & 15;
      if (pos > tbts) {
        if (noSt)
          err(0);
        break;
      }
      if (!c)
        err(2);
      if (sym < 256)
        buf[bt++] = sym;
      else if (sym == 256) {
        lpos = pos, lm = null;
        break;
      } else {
        var add = sym - 254;
        if (sym > 264) {
          var i = sym - 257, b = fleb[i];
          add = bits(dat, pos, (1 << b) - 1) + fl[i];
          pos += b;
        }
        var d = dm[bits16(dat, pos) & dms], dsym = d >> 4;
        if (!d)
          err(3);
        pos += d & 15;
        var dt = fd[dsym];
        if (dsym > 3) {
          var b = fdeb[dsym];
          dt += bits16(dat, pos) & (1 << b) - 1, pos += b;
        }
        if (pos > tbts) {
          if (noSt)
            err(0);
          break;
        }
        if (resize)
          cbuf(bt + 131072);
        var end = bt + add;
        if (bt < dt) {
          var shift = dl - dt, dend = Math.min(dt, end);
          if (shift + bt < 0)
            err(3);
          for (; bt < dend; ++bt)
            buf[bt] = dict[shift + bt];
        }
        for (; bt < end; ++bt)
          buf[bt] = buf[bt - dt];
      }
    }
    st.l = lm, st.p = lpos, st.b = bt, st.f = final;
    if (lm)
      final = 1, st.m = lbt, st.d = dm, st.n = dbt;
  } while (!final);
  return bt != buf.length && noBuf ? slc(buf, 0, bt) : buf.subarray(0, bt);
};
var et = /* @__PURE__ */ new u8(0);
var b2 = function(d, b) {
  return d[b] | d[b + 1] << 8;
};
var b4 = function(d, b) {
  return (d[b] | d[b + 1] << 8 | d[b + 2] << 16 | d[b + 3] << 24) >>> 0;
};
var b8 = function(d, b) {
  return b4(d, b) + b4(d, b + 4) * 4294967296;
};
function inflateSync(data, opts) {
  return inflt(data, { i: 2 }, opts && opts.out, opts && opts.dictionary);
}
var td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
var tds = 0;
try {
  td.decode(et, { stream: true });
  tds = 1;
} catch (e) {
}
var dutf8 = function(d) {
  for (var r = "", i = 0; ; ) {
    var c = d[i++];
    var eb = (c > 127) + (c > 223) + (c > 239);
    if (i + eb > d.length)
      return { s: r, r: slc(d, i - 1) };
    if (!eb)
      r += String.fromCharCode(c);
    else if (eb == 3) {
      c = ((c & 15) << 18 | (d[i++] & 63) << 12 | (d[i++] & 63) << 6 | d[i++] & 63) - 65536, r += String.fromCharCode(55296 | c >> 10, 56320 | c & 1023);
    } else if (eb & 1)
      r += String.fromCharCode((c & 31) << 6 | d[i++] & 63);
    else
      r += String.fromCharCode((c & 15) << 12 | (d[i++] & 63) << 6 | d[i++] & 63);
  }
};
function strFromU8(dat, latin1) {
  if (latin1) {
    var r = "";
    for (var i = 0; i < dat.length; i += 16384)
      r += String.fromCharCode.apply(null, dat.subarray(i, i + 16384));
    return r;
  } else if (td) {
    return td.decode(dat);
  } else {
    var _a2 = dutf8(dat), s = _a2.s, r = _a2.r;
    if (r.length)
      err(8);
    return s;
  }
}
var slzh = function(d, b) {
  return b + 30 + b2(d, b + 26) + b2(d, b + 28);
};
var zh = function(d, b, z) {
  var fnl = b2(d, b + 28), fn = strFromU8(d.subarray(b + 46, b + 46 + fnl), !(b2(d, b + 8) & 2048)), es = b + 46 + fnl, bs = b4(d, b + 20);
  var _a2 = z && bs == 4294967295 ? z64e(d, es) : [bs, b4(d, b + 24), b4(d, b + 42)], sc = _a2[0], su = _a2[1], off = _a2[2];
  return [b2(d, b + 10), sc, su, fn, es + b2(d, b + 30) + b2(d, b + 32), off];
};
var z64e = function(d, b) {
  for (; b2(d, b) != 1; b += 4 + b2(d, b + 2))
    ;
  return [b8(d, b + 12), b8(d, b + 4), b8(d, b + 20)];
};
function unzipSync(data, opts) {
  var files2 = {};
  var e = data.length - 22;
  for (; b4(data, e) != 101010256; --e) {
    if (!e || data.length - e > 65558)
      err(13);
  }
  ;
  var c = b2(data, e + 8);
  if (!c)
    return {};
  var o = b4(data, e + 16);
  var z = o == 4294967295 || c == 65535;
  if (z) {
    var ze = b4(data, e - 12);
    z = b4(data, ze) == 101075792;
    if (z) {
      c = b4(data, ze + 32);
      o = b4(data, ze + 48);
    }
  }
  var fltr = opts && opts.filter;
  for (var i = 0; i < c; ++i) {
    var _a2 = zh(data, o, z), c_2 = _a2[0], sc = _a2[1], su = _a2[2], fn = _a2[3], no = _a2[4], off = _a2[5], b = slzh(data, off);
    o = no;
    if (!fltr || fltr({
      name: fn,
      size: sc,
      originalSize: su,
      compression: c_2
    })) {
      if (!c_2)
        files2[fn] = slc(data, b, b + sc);
      else if (c_2 == 8)
        files2[fn] = inflateSync(data.subarray(b, b + sc), { out: new u8(su) });
      else
        err(14, "unknown compression type " + c_2);
    }
  }
  return files2;
}

// node_modules/homr-web/dist/models/cache.js
var MODEL_CACHE_NAMESPACE = "homr-web-models";
function asBufferSource(bytes) {
  const { buffer, byteLength, byteOffset } = bytes;
  return buffer instanceof ArrayBuffer ? new Uint8Array(buffer, byteOffset, byteLength) : new Uint8Array(bytes);
}
function memoryCache() {
  const held = /* @__PURE__ */ new Map();
  return {
    drop: (sha256) => {
      held.delete(sha256);
      return Promise.resolve();
    },
    kind: "memory",
    read: (sha256) => Promise.resolve(held.get(sha256)),
    write: (sha256, bytes) => {
      held.set(sha256, bytes);
      return Promise.resolve();
    }
  };
}
var urlFor = (namespace, sha256) => `https://models.homr-web.invalid/${namespace}/${sha256}`;
async function cacheApiCache(namespace = MODEL_CACHE_NAMESPACE) {
  if (typeof caches === "undefined") {
    throw new Error("this host has no Cache API");
  }
  const store = await caches.open(namespace);
  return {
    drop: async (sha256) => {
      await store.delete(urlFor(namespace, sha256));
    },
    kind: "cache-api",
    read: async (sha256) => {
      const hit = await store.match(urlFor(namespace, sha256));
      return hit === void 0 ? void 0 : new Uint8Array(await hit.arrayBuffer());
    },
    write: async (sha256, bytes) => {
      await store.put(urlFor(namespace, sha256), new Response(asBufferSource(bytes)));
    }
  };
}
async function opfsCache(namespace = MODEL_CACHE_NAMESPACE) {
  if (typeof navigator === "undefined" || typeof navigator.storage?.getDirectory !== "function") {
    throw new Error("this host has no origin-private file system");
  }
  const root = await navigator.storage.getDirectory();
  const dir = await root.getDirectoryHandle(namespace, { create: true });
  return {
    // Removing an entry that is not there is the state the caller asked for.
    drop: async (sha256) => {
      await dir.removeEntry(sha256).catch(() => void 0);
    },
    kind: "opfs",
    read: async (sha256) => {
      const handle = await dir.getFileHandle(sha256).catch(() => void 0);
      if (handle === void 0) {
        return;
      }
      const file = await handle.getFile();
      return new Uint8Array(await file.arrayBuffer());
    },
    // An interrupted write leaves a short file rather than none, and the
    // store's length check refuses it and re-fetches, so there is no
    // temporary-file dance here.
    write: async (sha256, bytes) => {
      const handle = await dir.getFileHandle(sha256, { create: true });
      const stream = await handle.createWritable();
      await stream.write(asBufferSource(bytes));
      await stream.close();
    }
  };
}
async function browserCache(namespace = MODEL_CACHE_NAMESPACE) {
  return await cacheApiCache(namespace).catch(() => opfsCache(namespace)).catch(() => memoryCache());
}

// ../dev23/tools/homr-install.mjs
var { files, bundles, archives } = define_HOMR_INSTALL_default;
var base = new URL("./", import.meta.url);
var host = "https://sooho-sound.hotuni.workers.dev/homr/0.6.3/";
var chunks = [...bundles.worker, ...bundles.wasm];
var total = [...chunks, ...files].reduce((n2, f) => n2 + f.bytes, 0);
var n = 0;
var last = -1;
function progress(extra = 0) {
  const pct = Math.min(99, Math.floor((n + extra) * 100 / total));
  if (pct > last) {
    last = pct;
    postMessage({ progress: pct });
  }
}
var hex = (b) => Array.from(new Uint8Array(b), (v) => v.toString(16).padStart(2, "0")).join("");
async function valid(bytes, f) {
  return !!bytes && (f.bytes ? bytes.length === f.bytes : bytes.length > 0 && bytes.length <= f.maxBytes) && hex(await crypto.subtle.digest("SHA-256", bytes)) === f.sha256;
}
let transportReady;
async function loadTransport() {
  if (globalThis.SoohoFailover) return; // 화면이 이미 불러왔으면 두 번 감싸지 않는다(합주 상태가 지워짐)
  // Only the model archive runs on the remote API. Preserve the original local assets.
  try {
    await import(new URL('../../supabase-backup-config.js',import.meta.url).href);
    await import(new URL('../../server-failover.js',import.meta.url).href);
  } catch { /* Local standalone install still works without the optional adapter. */ }
}
async function download(url, f, weight, enabled) {
  if (!enabled) throw Error("wifi");
  if (String(url).startsWith(host)) await (transportReady ||= loadTransport());
  const response = await fetch(url, { credentials: "omit", redirect: "error", signal: AbortSignal.timeout(24e4) });
  if (response.status !== 200 || !response.body) throw Error("response");
  const size = f.bytes || Number(response.headers.get("content-length")) || f.maxBytes;
  if (!Number.isSafeInteger(size) || size <= 0 || size > (f.bytes || f.maxBytes)) throw Error("size");
  const reader = response.body.getReader(), bytes = new Uint8Array(size);
  let pos = 0;
  try {
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      if (pos + value.length > size) throw Error("size");
      bytes.set(value, pos);
      pos += value.length;
      progress(Math.floor(weight * pos / size * 0.95));
    }
  } finally {
    await reader.cancel().catch(() => {
    });
  }
  const data = bytes.subarray(0, pos);
  if (!await valid(data, f)) throw Error("digest");
  return data;
}
async function install(enabled) {
  const cache = await browserCache();
  if (cache.kind === "memory") throw Error("storage");
  progress();
  async function needed(f) {
    if (!await valid(await cache.read(f.sha256), f)) return true;
    n += f.bytes;
    progress();
    return false;
  }
  async function save(f, data) {
    await cache.write(f.sha256, data);
    n += f.bytes;
    progress();
  }
  for (const f of chunks) if (await needed(f))
    await save(f, await download(new URL(f.path, base), f, f.bytes, enabled));
  if (!archives) {
    for (const f of files) if (await needed(f))
      await save(f, await download(new URL("models/" + f.urlPath, base), f, f.bytes, enabled));
    return;
  }
  for (const [name, info] of Object.entries(archives)) {
    const pending = [];
    for (const f of files) if (f.archive === name && await needed(f)) pending.push(f);
    if (!pending.length) continue;
    const archive = await download(host + name, info, pending.reduce((a, b) => a + b.bytes, 0), enabled);
    if (name === "tab.onnx") {
      if (!await valid(archive, pending[0])) throw Error("model");
      await save(pending[0], archive);
      continue;
    }
    const targets = new Map(pending.map((f) => [(name === "rapidocr.whl" ? "rapidocr/models/" : "") + f.urlPath.split("/")[1], f]));
    const out = unzipSync(archive, { filter: (e) => targets.get(e.name)?.bytes === e.originalSize });
    for (const [path, f] of targets) {
      if (!await valid(out[path], f)) throw Error("model");
      await save(f, out[path]);
      delete out[path];
    }
  }
}
self.onmessage = ({ data }) => install(data === true).then(() => postMessage({ done: true })).catch((e) => postMessage({ done: false, error: e.message }));
