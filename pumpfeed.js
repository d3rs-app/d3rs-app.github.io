/* D3RS v0.5.1 - Umpan pump.fun via PumpPortal (WebSocket data publik, tanpa kunci API, tanpa CORS).
   Hanya MEMBACA: token baru (create) dan kelulusan ke AMM (migrate). Feed transaksi per token (subscribeTokenTrade) TIDAK dipakai: PumpPortal mensyaratkan kunci API berdana >= 0.02 SOL. Tidak ada tx, tanda tangan, atau kunci.
   Jujur: koneksi gagal -> status TIDAK TERSEDIA + alasan nyata; tidak ada data buatan. Bukan API resmi pump.fun
   (API resmi memblokir CORS dari situs statis) - ini layanan pihak ketiga yang bisa berubah/berhenti kapan saja. */
(function (root) {
  "use strict";
  const URL_ = "wss://pumpportal.fun/api/data";
  const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  const clean = function (s, n) { return String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f<>"'`]/g, "").trim().slice(0, n); };
  function Feed(opts) {
    opts = opts || {};
    this.WS = ("WebSocket" in opts) ? opts.WebSocket : root.WebSocket; this.now = opts.now || Date.now; this.url = opts.url || URL_;
    this.cfg = Object.assign({ minAgeMs: 300000, maxCreates: 400, maxSeen: 3000, maxReady: 200, staleMs: 120000, backoffMs: 1000, backoffMaxMs: 60000, ttlMs: 30 * 60000 }, opts.cfg || {});
    this.state = this.WS ? "MENUNGGU" : "TIDAK TERSEDIA"; this.error = this.WS ? null : "WebSocket tidak didukung peramban ini";
    this.sock = null; this.running = false; this.attempt = 0; this.timer = null; this.dog = null;
    this.creates = new Map(); this.seen = new Set(); this.seenOrder = []; this.ready = [];
    this.counts = { create: 0, migrate: 0, ctl: 0, bad: 0, dup: 0, evicted: 0, reconnects: 0 };
    this.lastMsgAt = null; this.liveSince = null; this.lastError = null;
  }
  const P = Feed.prototype;
  P.status = function () {
    return { name: "pump.fun via PumpPortal", state: this.state, label: this.state === "LIVE" ? "pump.fun via PumpPortal (LIVE)" : "pump.fun via PumpPortal (TIDAK TERSEDIA)", error: this.error, lastMsgAt: this.lastMsgAt, liveSince: this.liveSince, counts: Object.assign({}, this.counts), buffered: this.creates.size, ready: this.ready.length, attempt: this.attempt };
  };
  P.start = function () { if (!this.WS || this.running) return; this.running = true; this.dial(); };
  P.stop = function () {
    this.running = false; clearTimeout(this.timer); clearInterval(this.dog); this.timer = this.dog = null;
    const s = this.sock; this.sock = null; if (s) { try { s.onopen = s.onmessage = s.onerror = s.onclose = null; s.close(); } catch (e) {} }
    if (this.state !== "TIDAK TERSEDIA") this.state = "DIJEDA";
  };
  P.dial = function () {
    const self = this; if (!this.running) return;
    this.state = "MENGHUBUNGKAN"; let s;
    try { s = new this.WS(this.url); } catch (e) { return this.fail("gagal membuka WebSocket: " + (e && e.message || e)); }
    this.sock = s;
    s.onopen = function () {
      if (self.sock !== s) return;
      self.state = "LIVE"; self.error = null; self.liveSince = self.now(); self.attempt = 0;
      self.send({ method: "subscribeNewToken" }); self.send({ method: "subscribeMigration" });
      clearInterval(self.dog); self.dog = setInterval(function () { self.watch(); }, 15000);
    };
    s.onmessage = function (ev) { if (self.sock === s) self.onMessage(ev && ev.data); };
    s.onerror = function () { self.lastError = "error koneksi WebSocket"; };
    s.onclose = function (ev) { if (self.sock !== s) return; self.sock = null; self.fail("koneksi ditutup" + (ev && ev.code ? " (kode " + ev.code + (ev.reason ? ": " + clean(ev.reason, 80) : "") + ")" : "") + (self.lastError ? " · " + self.lastError : "")); };
  };
  P.send = function (o) { try { if (this.sock && this.sock.readyState === 1) this.sock.send(JSON.stringify(o)); } catch (e) {} };
  P.watch = function () {
    if (this.state === "LIVE" && this.lastMsgAt && this.now() - this.lastMsgAt > this.cfg.staleMs) { const s = this.sock; this.sock = null; try { s && s.close(); } catch (e) {} this.fail("tidak ada pesan >" + Math.round(this.cfg.staleMs / 1000) + " dtk (koneksi basi)"); }
    this.sweep();
  };
  P.fail = function (reason) {
    clearInterval(this.dog); this.dog = null;
    this.state = "TIDAK TERSEDIA"; this.error = reason; this.liveSince = null;
    if (!this.running) return;
    const d = Math.min(this.cfg.backoffMaxMs, this.cfg.backoffMs * Math.pow(2, this.attempt)) * (0.75 + Math.random() * 0.5); this.attempt++; this.counts.reconnects++;
    const self = this; clearTimeout(this.timer); this.timer = setTimeout(function () { self.dial(); }, d);
  };
  P.markSeen = function (m) {
    if (this.seen.has(m)) return false;
    this.seen.add(m); this.seenOrder.push(m);
    if (this.seenOrder.length > this.cfg.maxSeen) this.seen.delete(this.seenOrder.shift());
    return true;
  };
  P.onMessage = function (data) {
    if (typeof data !== "string" || data.length > 20000) { this.counts.bad++; return; }
    let j; try { j = JSON.parse(data); } catch (e) { this.counts.bad++; return; }
    if (!j || typeof j !== "object") { this.counts.bad++; return; }
    this.lastMsgAt = this.now();
    if (j.message && !j.mint) { this.counts.ctl++; return; }
    if (typeof j.mint !== "string" || !B58.test(j.mint)) { this.counts.bad++; return; }
    const t = j.txType, now = this.now();
    if (t === "create") {
      this.counts.create++;
      if (this.creates.has(j.mint) || this.seen.has(j.mint)) { this.counts.dup++; return; }
      this.markSeen(j.mint);
      const c = { mint: j.mint, symbol: clean(j.symbol, 24) || null, name: clean(j.name, 48) || null, createdAt: now, mcSol: isFinite(j.marketCapSol) ? +j.marketCapSol : null, initialBuySol: isFinite(j.solAmount) ? +j.solAmount : null, pool: clean(j.pool, 16) || "pump" };
      this.creates.set(j.mint, c);
      while (this.creates.size > this.cfg.maxCreates) { const k = this.creates.keys().next().value; this.drop(k); this.counts.evicted++; }
    } else if (t === "migrate") {
      this.counts.migrate++;
      const c = this.creates.get(j.mint);
      this.drop(j.mint);
      if (this.seen.has(j.mint) && !c && this.ready.some(function (r) { return r.mint === j.mint && r.graduated; })) { this.counts.dup++; return; }
      this.markSeen(j.mint);
      this.push({ mint: j.mint, symbol: c && c.symbol, name: c && c.name, graduated: true, pool: clean(j.pool, 16) || "pump-amm", at: now });
    }
  };
  P.drop = function (m) {
    this.creates.delete(m);
  };
  P.push = function (r) { this.ready.push(r); if (this.ready.length > this.cfg.maxReady) this.ready.splice(0, this.ready.length - this.cfg.maxReady); };
  /* Token baru diteruskan ke antrean setelah umur >= minAgeMs (DexScreener baru mengindeks pair setelah ada transaksi); yang tidak pernah ada datanya akan berstatus DATA TIDAK TERSEDIA. Sisanya dibuang (TTL). */
  P.sweep = function () {
    const now = this.now(), self = this;
    Array.from(this.creates.values()).forEach(function (c) {
      const age = now - c.createdAt;
      if (age >= self.cfg.minAgeMs) { self.drop(c.mint); self.push({ mint: c.mint, symbol: c.symbol, name: c.name, graduated: false, pool: c.pool, mcSol: c.mcSol, initialBuySol: c.initialBuySol, at: now }); }
      else if (age > self.cfg.ttlMs) { self.drop(c.mint); self.counts.evicted++; }
    });
  };
  /* Kelulusan selalu diambil dulu; token baru dibatasi maxCreates per panggilan (sisanya tetap di buffer, kedaluwarsa oleh TTL). */
  P.take = function (maxCreates) {
    this.sweep(); const out = [], keep = []; let c = 0, lim = maxCreates == null ? 3 : maxCreates;
    this.ready.forEach(function (r) { if (r.graduated) out.push(r); else if (c < lim) { c++; out.push(r); } else keep.push(r); });
    this.ready = keep; return out;
  };
  root.D3Pump = Feed;
})(typeof self !== "undefined" ? self : globalThis);
