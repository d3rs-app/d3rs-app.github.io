/* D3RS net: satu-satunya jalan ke jaringan. Hanya GET ke provider yang didaftar,
   dan POST JSON-RPC BACA ke PublicNode. Tidak ada metode tulis/kirim transaksi. */
(function (root) {
  "use strict";
  const PROVIDERS = {
    dexscreener: { base: "https://api.dexscreener.com", perMin: 30 },
    geckoterminal: { base: "https://api.geckoterminal.com", perMin: 10, headers: { Accept: "application/json;version=20230302" } },
    rugcheck: { base: "https://api.rugcheck.xyz", perMin: 10 },
    jupiter: { base: "https://lite-api.jup.ag", perMin: 10 },
    publicnode: { base: "https://solana-rpc.publicnode.com", perMin: 20 },
  };
  /* Daftar izin metode RPC: hanya baca. */
  const RPC_READ = { getAccountInfo: 1, getTokenSupply: 1, getHealth: 1, getBalance: 1 };
  const stamps = {};
  const blockedUntil = {};
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function slot(p) {
    const cfg = PROVIDERS[p];
    const arr = stamps[p] || (stamps[p] = []);
    for (;;) {
      const t = Date.now();
      if (blockedUntil[p] && t < blockedUntil[p]) { await sleep(blockedUntil[p] - t + 20); continue; }
      while (arr.length && t - arr[0] > 60000) arr.shift();
      if (arr.length < cfg.perMin) { arr.push(t); return; }
      await sleep(60000 - (t - arr[0]) + 30);
    }
  }
  async function request(p, path, opts) {
    const cfg = PROVIDERS[p];
    if (!cfg) throw new Error("provider tidak terdaftar: " + p);
    if (typeof path !== "string" || path.charAt(0) !== "/") throw new Error("path tidak sah");
    await slot(p);
    const url = cfg.base + path;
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
        blockedUntil[p] = Date.now() + (Number.isFinite(ra) && ra > 0 ? ra * 1000 : 30000);
      }
      const text = await res.text();
      if (res.ok) {
        try { out.data = JSON.parse(text); out.ok = true; } catch (e) { out.error = "respons bukan JSON"; }
      } else {
        out.error = "HTTP " + res.status;
      }
    } catch (e) {
      out.error = e && e.name === "AbortError" ? "timeout" : String(e && e.message || e);
    } finally {
      clearTimeout(timer);
      out.ms = Date.now() - started;
    }
    return out;
  }
  function get(p, path, opts) { return request(p, path, opts); }
  async function rpc(method, params) {
    if (!RPC_READ[method]) throw new Error("metode RPC tidak diizinkan: " + method);
    const r = await request("publicnode", "/", { body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: method, params: params || [] }) });
    if (r.ok && r.data && r.data.error) { r.ok = false; r.error = "RPC " + (r.data.error.code || "") + " " + (r.data.error.message || ""); }
    return r;
  }
  function logEntry(r) { return { provider: r.provider, ok: r.ok, status: r.status, ms: r.ms, at: r.fetchedAt, error: r.error }; }
  root.D3N = { get: get, rpc: rpc, logEntry: logEntry, PROVIDERS: PROVIDERS };
})(typeof self !== "undefined" ? self : globalThis);
