/* D3RS net: satu-satunya jalan ke jaringan. Hanya GET ke provider yang didaftar,
   dan POST JSON-RPC BACA ke PublicNode. Tidak ada metode tulis/kirim transaksi. */
(function (root) {
  "use strict";
  const PROVIDERS = {
    dexscreener: { base: "https://api.dexscreener.com", perMin: 90 },
    geckoterminal: { base: "https://api.geckoterminal.com", perMin: 15, headers: { Accept: "application/json;version=20230302" } },
    rugcheck: { base: "https://api.rugcheck.xyz", perMin: 20 },
    jupiter: { base: "https://lite-api.jup.ag", perMin: 50 },
    publicnode: { base: "https://solana-rpc.publicnode.com", perMin: 20 },
    solanarpc: { base: "https://api.mainnet-beta.solana.com", perMin: 10 },   // cadangan hanya-baca (PublicNode memblokir getTokenAccountsByOwner)
  };
  /* Daftar izin metode RPC: hanya baca. */
  const RPC_READ = { getAccountInfo: 1, getTokenSupply: 1, getHealth: 1, getBalance: 1, getTokenAccountsByOwner: 1, getSignaturesForAddress: 1 };   // hanya-baca
  const stamps = {};
  const blockedUntil = {};
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  /* v0.5.2: antrean laju punya BATAS TUNGGU. Sebelumnya slot() bisa menunggu tanpa batas (jendela 60 dtk / blockedUntil) sehingga pra-cek keranjang menggantung selamanya. */
  const SLOT_MAX_WAIT_MS = 8000;
  async function slot(p, maxWaitMs) {
    const cfg = PROVIDERS[p], t0 = Date.now(), lim = maxWaitMs != null ? maxWaitMs : SLOT_MAX_WAIT_MS;
    const arr = stamps[p] || (stamps[p] = []);
    for (;;) {
      const t = Date.now();
      const left = lim - (t - t0);
      if (left <= 0) return false;
      if (blockedUntil[p] && t < blockedUntil[p]) { await sleep(Math.min(blockedUntil[p] - t + 20, left)); continue; }
      while (arr.length && t - arr[0] > 60000) arr.shift();
      if (arr.length < cfg.perMin) { arr.push(t); return true; }
      await sleep(Math.min(60000 - (t - arr[0]) + 30, left));
    }
  }
  async function attempt(p, path, opts) {
    const cfg = PROVIDERS[p];
    if (!cfg) throw new Error("provider tidak terdaftar: " + p);
    if (typeof path !== "string" || path.charAt(0) !== "/") throw new Error("path tidak sah");
    const got = await slot(p, opts && opts.maxQueueMs);
    const url = cfg.base + path;
    if (!got) return { provider: p, url: url, fetchedAt: Date.now(), ok: false, status: 0, ms: 0, data: null, error: "batas laju lokal " + p + ": antrean > " + SLOT_MAX_WAIT_MS / 1000 + " dtk (tidak menunggu lebih lama)", rateLimited: true, attempts: 1 };
    const started = Date.now();
    const ctl = new AbortController();
    const timer = setTimeout(function () { ctl.abort(); }, (opts && opts.timeout) || 12000);
    const out = { provider: p, url: url, fetchedAt: started, ok: false, status: 0, ms: 0, data: null, error: null };
    try {
      const init = { method: (opts && opts.body) ? "POST" : "GET", headers: Object.assign({}, cfg.headers || {}), signal: ctl.signal, credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer" };
      if (opts && opts.body) { init.headers["Content-Type"] = "application/json"; init.body = opts.body; }
      const res = await fetch(url, init);
      out.status = res.status;
      if (res.status === 429) {
        const ra = Number(res.headers.get("retry-after"));
        out.retryAfterMs = Number.isFinite(ra) && ra > 0 ? Math.min(ra, 20) * 1000 : null;
        blockedUntil[p] = Date.now() + (out.retryAfterMs || 8000);
      }
      const text = await res.text();
      out.bytes = text.length; if (root.D3U) out.checksum = await root.D3U.sha256(text);   // provenance A3: SHA-256 dari isi respons
      if (res.ok) {
        try { out.data = JSON.parse(text); out.ok = true; } catch (e) { out.error = "respons bukan JSON"; }
      } else {
        out.error = res.status === 429 ? "HTTP 429 (batas laju provider)" : "HTTP " + res.status;
      }
    } catch (e) {
      out.error = e && e.name === "AbortError" ? "timeout" : "jaringan: " + String(e && e.message || e);
    } finally {
      clearTimeout(timer);
      out.ms = Date.now() - started;
    }
    return out;
  }
  /* Retry 1x (backoff + jitter, hormati Retry-After) untuk 429, 5xx, timeout, kegagalan jaringan. 404/422 tidak diulang. */
  async function request(p, path, opts) {
    const max = opts && opts.retries != null ? opts.retries : 1;
    let r = null;
    for (let i = 0; i <= max; i++) {
      r = await attempt(p, path, opts);
      r.attempts = i + 1;
      const retryable = !r.ok && (r.status === 429 || r.status >= 500 || r.status === 0);
      if (!retryable || i === max) break;
      await sleep((r.retryAfterMs || 1200) + Math.floor(Math.random() * 400));
    }
    return r;
  }
  /* Jejak input (A3): setiap respons provider dicatat {source, url, fetchedAt, checksum} agar tiap laporan agen bisa membuktikan asal datanya. */
  const trace = [];
  function note(r) { if (r && r.ok && r.checksum) { trace.push({ source: r.provider, url: r.url, fetchedAt: r.fetchedAt, checksum: r.checksum, bytes: r.bytes || 0 }); if (trace.length > 400) trace.splice(0, trace.length - 400); } return r; }
  function get(p, path, opts) { return request(p, path, opts).then(note); }
  async function rpc(method, params) {
    if (!RPC_READ[method]) throw new Error("metode RPC tidak diizinkan: " + method);
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: method, params: params || [] });
    let r;
    for (const p of ["publicnode", "solanarpc"]) {
      r = await request(p, "/", { body: body });
      if (r.ok && r.data && r.data.error) { r.ok = false; r.error = "RPC " + (r.data.error.code || "") + " " + (r.data.error.message || ""); }
      if (r.ok) break;
    }
    return note(r);
  }
  function logEntry(r) { return { provider: r.provider, ok: r.ok, status: r.status, ms: r.ms, at: r.fetchedAt, error: r.error, attempts: r.attempts || 1 }; }
  root.D3N = { get: get, rpc: rpc, logEntry: logEntry, PROVIDERS: PROVIDERS, trace: trace, inputsBetween: function (from, to, needle) { return trace.filter(function (e) { return e.fetchedAt >= from - 50 && e.fetchedAt <= to + 50 && (!needle || e.url.indexOf(needle) >= 0); }).map(function (e) { return { source: e.source, url: e.url.replace(/^https:\/\/[^/]+/, ""), fetchedAt: e.fetchedAt, checksum: e.checksum, bytes: e.bytes }; }); } };
})(typeof self !== "undefined" ? self : globalThis);
