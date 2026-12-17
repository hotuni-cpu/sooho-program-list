// <define:HOMR_BUNDLES>
var define_HOMR_BUNDLES_default = { worker: [{ path: "worker-0-35b2adde4de3.bin", sha256: "35b2adde4de3048a7b153bb4c273011e667f40f2fbbe560ec89d2441508549ea", bytes: 15e5 }, { path: "worker-1-d77bab2716b7.bin", sha256: "d77bab2716b7f2278ef2faccdee5f1efb79dbda79715baf8898f0cd34cd2bf05", bytes: 15e5 }, { path: "worker-2-2a4e6382a533.bin", sha256: "2a4e6382a533b7699040228535fa28d34c88a41a042b1bffe7bbaa988cdadf8c", bytes: 593938 }], wasm: [{ path: "ort-0-617ccc86e7c4.bin", sha256: "617ccc86e7c47d6dedffcbb42fd69eb98946f1454a5ac34aae8ce2924f67072b", bytes: 15e5 }, { path: "ort-1-59c4dc382f4b.bin", sha256: "59c4dc382f4b734c7daee15a92e1eb7d86ad181bf87c06037e90bfe099f58181", bytes: 15e5 }, { path: "ort-2-8286f81bc8cf.bin", sha256: "8286f81bc8cf9f6a95d1fec7610dea0df4fb2d3635c266f24fc968f230496a0a", bytes: 687160 }] };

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
  const dir2 = await root.getDirectoryHandle(namespace, { create: true });
  return {
    // Removing an entry that is not there is the state the caller asked for.
    drop: async (sha256) => {
      await dir2.removeEntry(sha256).catch(() => void 0);
    },
    kind: "opfs",
    read: async (sha256) => {
      const handle = await dir2.getFileHandle(sha256).catch(() => void 0);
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
      const handle = await dir2.getFileHandle(sha256, { create: true });
      const stream = await handle.createWritable();
      await stream.write(asBufferSource(bytes));
      await stream.close();
    }
  };
}
async function browserCache(namespace = MODEL_CACHE_NAMESPACE) {
  return await cacheApiCache(namespace).catch(() => opfsCache(namespace)).catch(() => memoryCache());
}

// node_modules/homr-web/dist/result.js
var BACKENDS = ["webgpu", "wasm-threads", "wasm"];
var failedResult = (backend, error, log, durationMs = 0) => ({
  backend,
  durationMs,
  engine: "browser",
  error,
  log,
  musicXml: "",
  ok: false,
  staves: [],
  tablature: [],
  texts: []
});
var isTimeoutAbort = (signal) => signal.reason instanceof Error && signal.reason.name === "TimeoutError";

// node_modules/homr-web/dist/worker-protocol.js
var isRecord = (value) => typeof value === "object" && value !== null;
var isId = (value) => typeof value === "number" && Number.isInteger(value);
var isBackend = (value) => BACKENDS.some((backend) => backend === value);
var isInstance = (value, name) => {
  const type = globalThis[name];
  return typeof type === "function" && value instanceof type;
};
var isPageInput = (value) => isInstance(value, "Blob") || isInstance(value, "ImageBitmap") || isInstance(value, "ImageData");
var refuse = (why) => ({ ok: false, why });
var accept = (value) => ({ ok: true, value });
function parseEvent(data) {
  if (!isRecord(data)) {
    return refuse(`a message that is ${data === null ? "null" : typeof data}`);
  }
  const { id, kind } = data;
  switch (kind) {
    case "ready":
      return isBackend(data.backend) && typeof data.numThreads === "number" && typeof data.reason === "string" ? accept({
        backend: data.backend,
        kind,
        numThreads: data.numThreads,
        reason: data.reason
      }) : refuse("a ready with no backend");
    case "init-failed":
      return accept({ kind, message: String(data.message) });
    case "progress":
      return isId(id) && isRecord(data.progress) ? accept({ id, kind, progress: data.progress }) : refuse("a progress with no id");
    case "result":
      return isId(id) && isRecord(data.result) && typeof data.result.ok === "boolean" ? accept({
        id,
        kind,
        result: data.result
      }) : refuse("a result with no id or no ok");
    case "error":
      return accept({
        id: isId(id) ? id : null,
        kind,
        message: String(data.message)
      });
    case "closed":
      return accept({ kind });
    default:
      return refuse(`the event ${JSON.stringify(kind) ?? typeof kind}`);
  }
}

// node_modules/homr-web/dist/client.js
var DEFAULT_MIN_TEXT_SCORE = 0.5;
var CLOSE_GRACE_MS = 2e3;
var INIT_TIMEOUT_MS = 3e4;
var pageBase = () => globalThis.document?.baseURI ?? globalThis.location?.href;
var absolute = (url) => new URL(url, pageBase()).href;
var WorkerRecognizer = class {
  backend;
  backendReason;
  numThreads;
  #closed;
  #dead;
  #disposing;
  /** The job whose result the Worker still owes, cancelled or not, and what resolves when it arrives. */
  #inWorker;
  #live;
  #nextId = 1;
  #workerIdle = Promise.resolve();
  #worker;
  constructor(worker, report) {
    this.backend = report.backend;
    this.backendReason = report.reason;
    this.numThreads = report.numThreads;
    this.#worker = worker;
    worker.addEventListener("message", (event) => this.#onMessage(event.data));
    worker.addEventListener("error", (event) => this.#die(`the worker failed: ${event.message || "no message"}`));
    worker.addEventListener("messageerror", () => this.#die("the worker sent a message that could not be read"));
  }
  recognizePage(page, options = {}) {
    return this.#read(page, options, {
      kind: "page",
      minTextScore: options.minTextScore ?? DEFAULT_MIN_TEXT_SCORE,
      ocr: options.ocr ?? true,
      textLayer: options.textLayer ?? []
    });
  }
  readTextStrips(page, staves, options = {}) {
    return this.#read(page, options, {
      kind: "texts",
      minTextScore: options.minTextScore ?? DEFAULT_MIN_TEXT_SCORE,
      staves: staves.map(({ cx, cy, h, index, w }) => ({
        cx,
        cy,
        h,
        index,
        w
      }))
    });
  }
  #read(page, options, task) {
    const { onProgress, signal } = options;
    const fail = (error, log) => Promise.resolve(failedResult(this.backend, error, log));
    if (this.#disposing !== void 0) {
      return fail("cancelled", "the recognizer was disposed");
    }
    if (this.#dead !== void 0) {
      return fail("worker_lost", this.#dead);
    }
    if (!isPageInput(page)) {
      return fail("bad_input", "the page is not a Blob, ImageBitmap or ImageData");
    }
    if (signal?.aborted) {
      return fail(isTimeoutAbort(signal) ? "timeout" : "cancelled", "aborted before it started");
    }
    if (this.#live !== void 0) {
      return fail("busy", `page ${this.#live.id} is still being read`);
    }
    const id = this.#nextId;
    this.#nextId += 1;
    return new Promise((resolve) => {
      const onAbort = () => {
        const timeout = signal !== void 0 && isTimeoutAbort(signal);
        this.#post({ id, kind: "cancel", timeout });
        this.#settle(id, failedResult(this.backend, timeout ? "timeout" : "cancelled", "aborted by the caller"));
      };
      this.#live = {
        id,
        onProgress,
        settle: (result) => {
          signal?.removeEventListener("abort", onAbort);
          resolve(result);
        }
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      this.#workerIdle.then(() => this.#start(id, page, task)).catch(() => void 0);
    });
  }
  dispose() {
    this.#disposing ??= this.#shutdown();
    return this.#disposing;
  }
  #start(id, page, task) {
    if (this.#live?.id !== id || this.#dead !== void 0) {
      return;
    }
    let done = () => void 0;
    this.#workerIdle = new Promise((resolve) => {
      done = resolve;
    });
    this.#inWorker = { done, id };
    this.#post({ id, kind: "recognize", page, task });
  }
  #settle(id, result) {
    const live = this.#live;
    if (live?.id === id) {
      this.#live = void 0;
      live.settle(result);
    }
  }
  #onMessage(data) {
    const parsed = parseEvent(data);
    if (!parsed.ok) {
      this.#die(`the worker sent ${parsed.why}`);
      return;
    }
    const event = parsed.value;
    if (event.kind === "progress") {
      if (this.#live?.id === event.id) {
        this.#live.onProgress?.(event.progress);
      }
    } else if (event.kind === "result") {
      if (this.#inWorker?.id === event.id) {
        this.#inWorker.done();
        this.#inWorker = void 0;
      }
      this.#settle(event.id, event.result);
    } else if (event.kind === "error") {
      this.#die(`protocol error from the worker: ${event.message}`);
    } else if (event.kind === "closed") {
      this.#closed?.();
    }
  }
  #post(command) {
    this.#worker.postMessage(command);
  }
  /** The Worker cannot be trusted any more: the page in flight fails and every later call answers at once. */
  #die(why) {
    if (this.#dead !== void 0) {
      return;
    }
    this.#dead = why;
    const live = this.#live;
    if (live !== void 0) {
      this.#settle(live.id, failedResult(this.backend, "worker_lost", why));
    }
    this.#inWorker?.done();
    this.#closed?.();
    this.#worker.terminate();
  }
  async #shutdown() {
    const live = this.#live;
    if (live !== void 0) {
      this.#settle(live.id, failedResult(this.backend, "cancelled", "the recognizer was disposed"));
    }
    if (this.#dead === void 0) {
      let timer2;
      const closed = new Promise((resolve) => {
        this.#closed = resolve;
        timer2 = setTimeout(resolve, CLOSE_GRACE_MS);
      });
      this.#post({ kind: "close" });
      await closed;
      clearTimeout(timer2);
    }
    this.#dead ??= "the recognizer was disposed";
    this.#worker.terminate();
  }
};
function started(worker) {
  return new Promise((resolve, reject) => {
    const timer2 = setTimeout(() => {
      cleanup();
      reject(new Error(`homr-web's worker did not answer init within ${INIT_TIMEOUT_MS / 1e3} s`));
    }, INIT_TIMEOUT_MS);
    const onMessage = (event) => {
      const parsed = parseEvent(event.data);
      cleanup();
      if (parsed.ok && parsed.value.kind === "ready") {
        resolve(parsed.value);
      } else if (parsed.ok && parsed.value.kind === "init-failed") {
        reject(new Error(`homr-web could not start: ${parsed.value.message}`));
      } else {
        reject(new Error(`homr-web's worker answered init with ${parsed.ok ? parsed.value.kind : parsed.why}`));
      }
    };
    const onError = (event) => {
      cleanup();
      reject(new Error(`homr-web's worker did not load: ${event.message || "no message"}`));
    };
    const cleanup = () => {
      clearTimeout(timer2);
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
    };
    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);
  });
}
async function createRecognizer(options) {
  const init = {
    kind: "init",
    settings: {
      baseUrl: absolute(options.baseUrl),
      prefer: options.prefer ?? "webgpu",
      wasmPaths: options.wasmPaths === void 0 ? null : absolute(options.wasmPaths)
    }
  };
  const worker = options.createWorker?.() ?? new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  try {
    const ready2 = started(worker);
    worker.postMessage(init);
    return new WorkerRecognizer(worker, await ready2);
  } catch (cause) {
    worker.terminate();
    throw cause;
  }
}

// ../dev23/tools/homr-web-client.mjs
var bundles = define_HOMR_BUNDLES_default;
var dir = new URL("./", import.meta.url);
var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
var wifi = () => conn?.type === "wifi" && !conn.saveData && navigator.onLine !== false;
var idleTime = 3e5;
var timer;
var warming;
var running = false;
var ready = false;
var installedKey = "sooho.homr-web.0.6.3";
function available() {
  if (ready || wifi()) return true;
  try {
    return localStorage.getItem(installedKey) === "1";
  } catch (_) {
    return false;
  }
}
function prepare(signal, say) {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const job = new Worker(new URL("install.js", dir), { type: "module" });
    const stop = () => finish(false);
    const timeout = setTimeout(stop, 12e5);
    function finish(ok) {
      clearTimeout(timeout);
      signal.removeEventListener("abort", stop);
      job.terminate();
      resolve(ok);
    }
    signal.addEventListener("abort", stop, { once: true });
    job.onerror = stop;
    job.onmessage = ({ data }) => {
      if ("progress" in data) {
        if (say) say("HOMR \uBAA8\uB378 \uC900\uBE44 " + data.progress + "%");
        return;
      }
      try {
        if (data.done) localStorage.setItem(installedKey, "1");
        else if (data.error === "wifi") localStorage.removeItem(installedKey);
      } catch (_) {
      }
      if (data.done && say) say("HOMR \uBAA8\uB378 \uC900\uBE44 100%");
      finish(data.done === true);
    };
    job.postMessage(wifi());
  });
}
function postpone() {
  clearTimeout(timer);
  warming?.controller.abort();
  if (!ready && !running && !document.hidden && wifi()) timer = setTimeout(warm, idleTime);
}
function warm() {
  if (running || warming || ready || document.hidden || !wifi()) return;
  const controller = new AbortController();
  const task = prepare(controller.signal).then((done) => {
    ready = done;
  }).catch(() => {
  }).finally(() => {
    warming = null;
  });
  warming = { controller, task };
}
async function unpack(cache, parts, signal) {
  const chunks = [];
  for (const f of parts) {
    if (signal.aborted) throw Error("cancelled");
    const bytes = await cache.read(f.sha256);
    if (bytes?.length !== f.bytes) throw Error("missing");
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    if (Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, "0")).join("") !== f.sha256) throw Error("digest");
    chunks.push(bytes);
  }
  return new Response(new Blob(chunks).stream().pipeThrough(new DecompressionStream("gzip")));
}
async function start(signal) {
  const cache = await browserCache();
  const code = await (await unpack(cache, bundles.worker, signal)).blob();
  const wasm = await (await unpack(cache, bundles.wasm, signal)).arrayBuffer();
  if (signal.aborted) throw Error("cancelled");
  const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
  try {
    return await createRecognizer({ baseUrl: new URL("models/", dir), prefer: "wasm", createWorker: () => {
      const w = new Worker(url, { type: "module" });
      w.postMessage(wasm, [wasm]);
      return w;
    } });
  } finally {
    URL.revokeObjectURL(url);
  }
}
async function read(strips, say) {
  if (running || !strips?.length) return null;
  running = true;
  clearTimeout(timer);
  let engine;
  const abort = new AbortController();
  const stop = () => abort.abort();
  const changed = () => {
    if (!wifi() && !ready) stop();
  };
  const limit = setTimeout(stop, 36e5);
  window.addEventListener("pagehide", stop);
  conn?.addEventListener("change", changed);
  try {
    if (warming) {
      warming.controller.abort();
      await warming.task;
    }
    ready = false;
    ready = await prepare(abort.signal, say);
    if (!ready || abort.signal.aborted) return null;
    say("HOMR \uBE0C\uB77C\uC6B0\uC800 \uC5D4\uC9C4 \uC900\uBE44 \uC911\u2026");
    engine = await start(abort.signal);
    const out = Array(strips.length).fill(null);
    for (const [i, c] of strips.entries()) {
      if (abort.signal.aborted) break;
      say("HOMR \uBA5C\uB85C\uB514 " + (i + 1) + " / " + strips.length);
      const png = await new Promise((resolve) => c.toBlob(resolve, "image/png"));
      if (!png) continue;
      const result = await engine.recognizePage(png, { signal: abort.signal, ocr: false });
      if (result.ok && result.musicXml) out[i] = result.musicXml;
      if (["worker_lost", "engine_missing", "engine_failed", "timeout", "cancelled"].includes(result.error)) break;
    }
    return out.some(Boolean) ? out : null;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(limit);
    window.removeEventListener("pagehide", stop);
    conn?.removeEventListener("change", changed);
    if (engine) await engine.dispose().catch(() => {
    });
    running = false;
    postpone();
  }
}
if (window.isSecureContext && window.Worker && window.DecompressionStream && dir.origin === location.origin) {
  window.SoohoHomrWeb = { read, available };
  for (const e of ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "input", "visibilitychange"])
    document.addEventListener(e, postpone, { capture: true, passive: true });
  conn?.addEventListener("change", postpone);
  window.addEventListener("online", postpone);
  window.addEventListener("offline", postpone);
  window.addEventListener("pagehide", () => {
    clearTimeout(timer);
    warming?.controller.abort();
  });
  postpone();
}
