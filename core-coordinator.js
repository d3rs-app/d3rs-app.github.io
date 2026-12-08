/* GROK CORE: koordinator. Menjalankan siklus, memanggil agen (Web Worker), menyimpan hasil.
   PAPER MODE SAJA. Tidak ada wallet, tidak ada transaksi. Semua paper trade lewat tiket Risk Guard. */
(function (root) {
  "use strict";
  const AGENTS = {
    scout: { title: "Scout", role: "Menemukan token Solana baru & trending" },
    market: { title: "Market Analyst", role: "Harga, likuiditas, volume, momentum" },
    smartmoney: { title: "Smart Money Intelligence", role: "Distribusi holder, insider, kreator" },
    risk: { title: "Risk Guard", role: "Hak veto + penerbit tiket eksekusi" },
    debate: { title: "Debate & Validation", role: "Mencari kontradiksi antar laporan" },
    report: { title: "Performance & Reporting", role: "Ringkasan hasil & pola kesalahan" },
  };
  const VERSION = "0.5.5";
  const PR = function () { return root.D3PRESETS; };
  const TRADE_STORE = {}, STATE_KEY = {};
  PR().ALL.forEach(function (b) { TRADE_STORE[b] = "sim_trades_" + b; STATE_KEY[b] = "state:" + b; });
  const SKEY = "d3rs.settings.v1", RKEY = "d3rs.running", HKEY = "d3rs.halt", STKEY = "d3rs.stopped";
  const REQ_INPUT = { scout: 1, market: 1, smartmoney: 1, risk: 1 };
  const DEFAULT_SETTINGS = { startBalance: 1000, cycleSec: 30, perCycle: 5, concurrency: 3, budgetSec: 25, sv: 7, minTradeUsd: 5, dailyLossPct: 50, chartMode: "candle", callTimeoutMs: 60000, initTimeoutMs: 8000, initAttempts: 3, riskRetryMs: 20000, queueMax: 120, failProb: 0.05, failProbLabel: "ESTIMATE", latencySec: 20, pumpAppRoute: false, maxPerTokenManualPct: 10, minEntryExtremeUsd: 100, minEntrySol: 0.10, solUsdLast: null, precheckTimeoutMs: 25000, basketWatchdogMs: 75000, requireSellQuote: true, fastMarkSec: 8, queueTtlMin: 25, real: { perTradeSol: 0.05, slippagePct: 3, minPerTradeSol: 0.01, dailyLossPct: 20, locked: true } };
  const STATUSES = ["SCANNING", "ANALYZING", "RUG CHECK", "WATCHLIST", "PAPER BUY", "HOLDING (SIMULATED)", "PAPER SELL", "SKIPPED", "AVOID"];
  const NOT_CONNECTED = [
    { name: "Smart money indexer (Birdeye/Nansen/Helius)", why: "Butuh API key berbayar + server. Skor smart money = UNKNOWN." },
    { name: "Phantom wallet", why: "Tidak dihubungkan di PAPER MODE (kode wallet tidak dimuat)." },
    { name: "Pump.fun API resmi", why: "frontend-api-v3.pump.fun memblokir CORS (403) dan frontend-api.pump.fun diblokir Cloudflare (1016) dari situs statis. Dipakai: PumpPortal (WebSocket publik, pihak ketiga) sebagai gantinya." },
    { name: "Jupiter swap (Real Mode)", why: "Real Mode terkunci. Hanya harga (price v3) yang dipakai." },
  ];

  function Core() {
    this.ev = {}; this.workers = {}; this.calls = new Map(); this.n = 0;
    this.tokens = new Map(); this.queue = []; this.running = false; this.busy = false; this.timer = null;
    this.steps = []; this.done = []; this.providers = {}; this.ticker = {}; this.sol = null;
    this.claimed = new Set(); this.cycleN = 0; this.lastScout = 0; this.lastCycleAt = null; this.nextCycleAt = null;
    this.logs = []; this.lastReport = null; this.agentMeta = {}; this.configHash = null; this.commitChecks = { ok: 0, bad: 0, rounds: 0, missing: 0 };
    this.lat = new root.D3I.Latency(500); this.sessionId = D3U.uuid(); this.heads = {}; this.keyRegistry = []; this.revoked = []; this.cfgHistory = []; this.session = null; this.halt = null; this.stopped = {}; this.auditWrites = []; this.recentProv = []; this.provStats = { accepted: 0, rejected: 0 }; this.fills = new Set(); this.indep = null; this.indepBusy = false; this.srcHash = null; this.curCfgHash = null; this.cfgPromise = Promise.resolve();
    this.engine = null; this.engines = {}; this.ready = false;
    this.walletBalanceSol = null;   // tidak pernah diisi di PAPER MODE (wallet tidak dihubungkan)
    this.pump = root.D3Pump ? new root.D3Pump({}) : null;   // umpan pump.fun (baru jalan saat scan dimulai)
    this.progress = { processed: 0, failed: 0, dataUnavailable: 0, dropped: 0, since: Date.now(), sources: [] };
    this.risk = { ready: false, error: "belum diinisialisasi", since: Date.now(), attempts: 0 };
    this.logos = new Map(); this.logoPending = new Set(); this.ticketCounts = {};
  }
  const C = Core.prototype;
  C.on = function (e, f) { (this.ev[e] = this.ev[e] || []).push(f); };
  C.emit = function (e, d) { (this.ev[e] || []).forEach(function (f) { try { f(d); } catch (x) { console.error(x); } }); };
  C.log = function (level, agent, msg, data) {
    const e = D3DB.log(level, agent, msg, data);
    this.logs.unshift(e); if (this.logs.length > 300) this.logs.pop();
    this.emit("log", e);
  };
  C.loadSettings = function () {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(SKEY) || "{}"); } catch (e) { s = {}; }
    if (s.sv !== DEFAULT_SETTINGS.sv) { delete s.cycleSec; delete s.perCycle; delete s.concurrency; delete s.budgetSec; s.sv = DEFAULT_SETTINGS.sv; }   // migrasi: tarik default baru (30 dtk / 5 token) dari pengaturan lama
    if (s.real) { delete s.real.dailyLossSol; delete s.real.maxSpendSol; }   // t89u: batas rugi harian kini % dari total saldo (tak bisa dikonversi tanpa saldo): pakai default
    const out = Object.assign({}, DEFAULT_SETTINGS, s);
    out.real = Object.assign({}, DEFAULT_SETTINGS.real, s.real || {}, { locked: true });
    this.settings = out;
  };
  /* Validasi batas Real Mode (hanya disimpan; Real Mode tetap TERKUNCI). Mengembalikan {ok, errors:{field:teks}}. */
  C.validateReal = function (r) {
    const e = {}, n = function (x) { return x === "" || x == null ? NaN : Number(x); };
    const pt = n(r.perTradeSol), mn = n(r.minPerTradeSol), sl = n(r.slippagePct), dl = n(r.dailyLossPct);
    if (!(pt > 0)) e.perTradeSol = "Maks per trade harus > 0";
    if (!(mn > 0)) e.minPerTradeSol = "Min per trade harus > 0";
    else if (isFinite(pt) && mn > pt) e.minPerTradeSol = "Min per trade tidak boleh melebihi Maks per trade";
    if (!(sl >= 0.1 && sl <= 3)) e.slippagePct = "Slippage maks 0,1–3%";
    if (!(dl >= 1 && dl <= 100)) e.dailyLossPct = "Batas rugi harian harus 1–100% dari total saldo";
    return { ok: Object.keys(e).length === 0, errors: e };
  };
  C.saveSettings = function (patch) {
    const s = Object.assign({}, this.settings, patch || {});
    if (patch && patch.real) {
      const v = this.validateReal(Object.assign({}, this.settings.real, patch.real));
      if (!v.ok) { this.log("warn", "core", "Batas Real Mode ditolak: " + Object.values(v.errors).join("; ")); this.emit("state"); return { ok: false, errors: v.errors }; }
      s.real = Object.assign({}, this.settings.real, patch.real, { locked: true }); delete s.real.maxSpendSol;
      ["perTradeSol", "minPerTradeSol", "slippagePct", "dailyLossPct"].forEach(function (k) { s.real[k] = Number(s.real[k]); });
    }
    s.real.locked = true;
    if (patch && patch.chartMode != null && patch.chartMode !== "candle" && patch.chartMode !== "line") return { ok: false, errors: { chartMode: "Mode grafik harus candle atau line" } };
    if (s.chartMode !== "candle" && s.chartMode !== "line") s.chartMode = "candle";
    if (patch && (patch.dailyLossPct != null || patch.minTradeUsd != null)) {
      const dl = Number(s.dailyLossPct), mu = Number(s.minTradeUsd), errs = {};
      if (!(dl >= 1 && dl <= 100)) errs.dailyLossPct = "Batas rugi harian harus 1–100% dari total saldo";
      if (!(mu >= 0 && mu <= 1000)) errs.minTradeUsd = "Min per trade (USD) harus 0–1000";
      if (Object.keys(errs).length) { this.emit("state"); return { ok: false, errors: errs }; }
      s.dailyLossPct = dl; s.minTradeUsd = mu;
    }
    this.settings = s;
    localStorage.setItem(SKEY, JSON.stringify(s));
    const self = this; Object.keys(this.engines || {}).forEach(function (b) { self.engines[b].params.dailyLossPct = s.dailyLossPct / 100; self.engines[b].params.minTradeUsd = s.minTradeUsd; });
    this.log("info", "core", "Pengaturan disimpan (Real Mode tetap terkunci)", { real: s.real, dailyLossPct: s.dailyLossPct, minTradeUsd: s.minTradeUsd });
    this.cfgPromise = this.approveConfig("pengaturan diubah pengguna").catch(function () {});
    this.emit("state");
    return { ok: true };
  };
  C.spawn = function (name) {
    const self = this;
    const w = new Worker("agent-host.js", { name: name });
    w.onmessage = function (ev) {
      const m = ev.data || {}, p = self.calls.get(m.id);
      if (!p) {
        /* v0.5.4 (akar masalah rantai putus): balasan datang SETELAH call di-timeout (atau tab baru bangun dari suspend). Event audit di dalamnya sudah
           ditandatangani worker dan seq-nya sudah maju: wajib tetap dicatat, kalau tidak rantai meloncat (338 -> 341). */
        if (self.workers[name] === w && m.ok && m.result && typeof m.result === "object" && m.result.audit && m.result.audit.event_id) self.recordAudit(m.result.audit, m.result.auditMs);
        return;
      }
      self.calls.delete(m.id); clearTimeout(p.t);
      if (m.ok) p.res(m.result); else p.rej(new Error(m.error || "gagal"));
    };
    w.onerror = function (e) {
      const msg = "Worker gagal dimuat/berjalan: " + (e.message || "?");
      self.log("error", name, msg);
      w._failed = msg;
      const meta = self.agentMeta[name]; if (meta) { meta.state = "GAGAL"; meta.lastError = msg; }
      self.calls.forEach(function (p, id) { if (p.name === name && p.w === w) { self.calls.delete(id); clearTimeout(p.t); p.rej(new Error(name + ": " + msg)); } });
      self.emit("state");
    };
    this.workers[name] = w;
    const old = this.agentMeta[name];
    this.agentMeta[name] = { startedAt: Date.now(), calls: old ? old.calls : 0, errors: old ? old.errors : 0, lastAt: null, state: "SIAP", lastError: null, respawns: old ? (old.respawns || 0) + 1 : 0 };
  };
  C.respawn = function (name) {
    try { this.workers[name].terminate(); } catch (e) { /* abaikan */ }
    this.spawn(name);
    if (this.sessionStarted) this.identify(name).catch(function () {});
  };
  C.call = function (name, type, payload, ms) {
    const self = this, id = ++this.n;
    const meta = this.agentMeta[name]; meta.calls++; meta.lastAt = Date.now();
    const lim = ms || this.settings.callTimeoutMs || 60000, w = this.workers[name], t0 = root.D3I.now();
    if (this.stopped[name] && ["identity", "probe", "head", "ping", "config", "rotate", "audit_since", "reanchor"].indexOf(type) < 0 && !(name === "risk" && payload && payload.side === "SELL")) return Promise.reject(new Error(name + ": dihentikan pengguna (stop per-agen)"));
    if (w._failed) { meta.errors++; return Promise.reject(new Error(name + ": " + w._failed)); }
    return new Promise(function (res, rej) {
      const t = setTimeout(function () { self.calls.delete(id); meta.errors++; meta.state = "TIDAK TERSEDIA"; meta.lastError = name + ": timeout (> " + lim + " ms)"; if (type === "analyze" || type === "authorize") setTimeout(function () { self.syncAudit(name).catch(function () {}); }, 3000); rej(new Error(name + ": timeout")); }, lim);
      self.calls.set(id, { name: name, w: w, type: type, res: function (v) { self.lat.rec("rtt." + name + "." + type, root.D3I.now() - t0); if (v && typeof v === "object" && v.audit && v.audit.event_id) self.recordAudit(v.audit, v.auditMs); if (meta.state !== "BEKERJA") { meta.state = "SIAP"; meta.lastError = null; } res(v); }, rej: function (e) { meta.errors++; rej(e); }, t: t });
      w.postMessage({ id: id, type: type, payload: payload });
    });
  };
  /* Panggilan dengan retry + backoff + respawn worker. Gagal total = lempar error (pemanggil memutuskan degradasi). */
  C.callRetry = async function (name, type, payload, o) {
    o = o || {}; const n = o.attempts || 2; let last = null;
    for (let i = 0; i < n; i++) {
      try { return await this.call(name, type, payload, o.ms); }
      catch (e) {
        last = e; this.log("warn", name, "Percobaan " + (i + 1) + "/" + n + " gagal: " + e.message);
        if (i < n - 1) { if (o.respawn) this.respawn(name); await new Promise(function (r) { setTimeout(r, (o.backoffMs || 500) * Math.pow(2, i)); }); }
      }
    }
    throw last;
  };
  /* Risk Guard (kunci tiket). Gagal => core TETAP jalan dalam mode terdegradasi: tanpa tiket tidak ada entri/keluar, scan lain tetap jalan. */
  C.initRisk = async function () {
    this.risk.attempts++;
    try {
      const jwk = await this.callRetry("risk", "publicKey", null, { attempts: this.settings.initAttempts || 3, ms: this.settings.initTimeoutMs || 8000, respawn: true, backoffMs: this.settings.initBackoffMs || 500 });
      const pub = await D3T.importPublic(jwk);
      this.riskKeyId = (await D3U.sha256(D3U.canon(jwk))).slice(0, 16);
      this.pub = pub; this.risk = { ready: true, error: null, since: Date.now(), attempts: this.risk.attempts };
      if (this.sessionStarted && !(this.identified && this.identified.risk)) this.identify("risk").catch(function () {});
      const self = this; this.books().forEach(function (b) { if (self.engines[b]) self.engines[b].setPublicKey(pub); });
      this.log("info", "risk", "Risk Guard siap, kunci tiket " + this.riskKeyId);
      clearTimeout(this.riskTimer); this.riskTimer = null;
      return true;
    } catch (e) {
      this.risk = { ready: false, error: e.message, since: this.risk.since || Date.now(), attempts: this.risk.attempts };
      const meta = this.agentMeta.risk; if (meta) { meta.state = "TIDAK TERSEDIA"; meta.lastError = e.message; }
      this.log("error", "risk", "Risk Guard TIDAK TERSEDIA: " + e.message + ". Entri/keluar diblokir (tanpa tiket); scan lain jalan; coba lagi otomatis.");
      const self = this; clearTimeout(this.riskTimer);
      this.riskTimer = setTimeout(function () { self.initRisk().then(function () { self.emit("state"); }); }, this.settings.riskRetryMs || 20000);
      return false;
    } finally { this.emit("state"); }
  };
  /* Commit -> reveal (A4/A5). Commitment disimpan di store terpisah ("commitments"); reveal hanya setelah SEMUA agen di ronde commit. */
  C.newRound = function (agents) { this.commitChecks.rounds++; return new root.D3I.Round(D3U.uuid(), agents); };
  C.commit = async function (name, payload, round) {
    const c0 = await this.call(name, "analyze", payload);
    if (round) { const cm = round.commit(name, c0.commit); D3DB.put("commitments", { id: Date.now() + ":" + round.id + ":" + name, round: round.id, agent: name, hash: cm.hash, at: cm.at }).catch(function () {}); }
    return c0;
  };
  C.reveal = async function (name, c0, round) {
    const t0 = root.D3I.now();
    const rep = await this.call(name, "reveal", { commitId: c0.commitId });
    round = round || (function (self) { const r = self.newRound([name]); r.commit(name, c0.commit); return r; })(this);
    try { await round.reveal(name, rep); }
    catch (e) { this.commitChecks.bad++; this.setHalt("CRITICAL", "Commit-reveal gagal (" + name + "): " + e.message); throw new Error(name + ": " + e.message); }
    this.commitChecks.ok++; this.lat.rec("reveal." + name, root.D3I.now() - t0);
    /* A3: validasi provenance input. Data basi / tanpa checksum / sumber asing DITOLAK, bukan dipakai diam-diam. */
    const maxAge = (this.settings.inputMaxAgeSec || 180) * 1000, pv = root.D3I.checkInputs(rep.inputs, Date.now(), maxAge, !!REQ_INPUT[name]);
    this.recentProv.push({ agent: name, at: Date.now(), n: (rep.inputs || []).length, ok: pv.ok, rejected: !pv.ok, reasons: pv.reasons.slice(0, 2), oldestMs: (rep.inputs || []).length ? Date.now() - Math.min.apply(null, rep.inputs.map(function (i) { return i.fetchedAt; })) : null });
    if (this.recentProv.length > 200) this.recentProv.shift();
    if (!pv.ok) { this.provStats.rejected++; this.log("warn", name, "Input DITOLAK (provenance): " + pv.reasons.slice(0, 2).join("; ")); throw new Error(name + ": input ditolak (" + pv.reasons[0] + ")"); }
    this.provStats.accepted++;
    D3DB.put("agent_reports", { rid: Date.now() + "-" + D3U.uuid(), agent: name, mint: rep.mint || null, at: Date.now(), commit: c0.commit, report: rep }).catch(function () {});
    return rep;
  };
  C.analyzeAgent = async function (name, payload) { const r = this.newRound([name]); const c0 = await this.commit(name, payload, r); const rep = await this.reveal(name, c0, r); if (!r.close().ok) this.commitChecks.missing++; return rep; };
  C.track = function (list) {
    const self = this;
    (list || []).forEach(function (f) {
      const p = self.providers[f.provider] || (self.providers[f.provider] = { ok: 0, err: 0 });
      p.lastAt = f.at; p.ms = f.ms; if (f.ok && f.ms != null) self.lat.rec("provider." + f.provider, f.ms); p.status = f.ok ? "CONNECTED" : f.status === 429 ? "RATE LIMITED" : "ERROR";
      if (f.ok) { p.ok++; p.lastOk = f.at; } else { p.err++; p.lastError = f.error; }
    });
    this.emit("providers");
  };
  C.setStep = function (agent, text, state) {
    const s = this.steps.find(function (x) { return x.agent === agent; });
    if (s) { s.text = text; s.state = state; s.at = Date.now(); }
    else this.steps.push({ agent: agent, text: text, state: state, at: Date.now() });
    if (this.agentMeta[agent]) { const am = this.agentMeta[agent]; if (state === "run") am.state = "BEKERJA"; else if (state === "fail") { if (am.state !== "TIDAK TERSEDIA" && am.state !== "GAGAL") am.state = "GAGAL"; } else if (am.state === "BEKERJA") am.state = "SIAP"; }
    this.emit("steps");
  };
  C.setStatus = function (t, status, why) {
    t.status = status; t.statusAt = Date.now();
    if (why) t.why = why;
    D3DB.put("tokens", t).catch(function () {});
    this.emit("token", t);
  };
  C.decisions = function () {
    const c = {}; STATUSES.forEach(function (s) { c[s] = 0; });
    this.tokens.forEach(function (t) { c[t.status] = (c[t.status] || 0) + 1; });
    return c;
  };
  C.books = function () { return PR().ALL; };
  C.autoBooks = function () { return PR().ORDER.concat(["control"]); };
  C.persist = function () {
    const self = this;
    return Promise.all(this.books().map(function (b) { return D3DB.put("paper_portfolio", { k: STATE_KEY[b], state: self.engines[b].state, savedAt: Date.now() }); }));
  };
  /* ---- Logo token: hanya dari metadata nyata (DexScreener info.imageUrl, cadangan Jupiter Tokens API). Tidak pernah dikarang. ---- */
  C.logoFor = function (mint) { const l = this.logos.get(mint); return l && l.url && !l.bad ? l.url : null; };
  C.setLogo = function (mint, url, source) {
    const safe = D3U.safeImgUrl(url); if (!safe) return;
    const cur = this.logos.get(mint);
    if (cur && cur.url === safe && !cur.bad) return;
    const rec = { mint: mint, url: safe, source: source, at: Date.now(), bad: false };
    this.logos.set(mint, rec); D3DB.put("logos", rec).catch(function () {});
  };
  C.logoFailed = function (mint) {
    const cur = this.logos.get(mint); if (!cur || cur.bad) return;
    cur.bad = true; cur.badAt = Date.now(); D3DB.put("logos", cur).catch(function () {});
  };
  /* Cadangan Jupiter: hanya untuk token yang dibeli dan belum punya logo. Hasil kosong disimpan (tidak diulang tiap siklus). */
  C.ensureLogo = async function (mint) {
    if (this.logoFor(mint) || this.logoPending.has(mint)) return;
    const cur = this.logos.get(mint);
    if (cur && (cur.none || cur.bad) && Date.now() - (cur.noneAt || cur.badAt || 0) < 6 * 3600000) return;
    this.logoPending.add(mint);
    try {
      const r = await this.call("market", "logo", { mint: mint }, 20000);
      this.track(r.fetch);
      if (r.url) this.setLogo(mint, r.url, r.source);
      else { const rec = { mint: mint, url: null, none: true, noneAt: Date.now(), source: r.source }; this.logos.set(mint, rec); D3DB.put("logos", rec).catch(function () {}); }
    } catch (e) { this.log("warn", "market", "Logo cadangan gagal: " + e.message); }
    finally { this.logoPending.delete(mint); }
  };
  /* Status data global: LIVE hanya jika ada fetch pasar sukses dalam 2 menit terakhir. DEMO jika state ditandai demo (hanya uji). */
  C.dataState = function () {
    const self = this, now = Date.now();
    if (this.ready && this.books().some(function (b) { return self.engines[b].state.demo; })) return { state: "DEMO DATA", at: null, why: "State ditandai demo (uji). Bukan pasar nyata." };
    let last = 0; ["dexscreener", "geckoterminal", "jupiter"].forEach(function (p) { const x = self.providers[p]; if (x && x.lastOk) last = Math.max(last, x.lastOk); });
    if (last && now - last < 120000) return { state: "LIVE DATA", at: last, why: "Fetch pasar sukses " + Math.round((now - last) / 1000) + " dtk lalu" };
    return { state: "DATA UNAVAILABLE", at: last || null, why: last ? "Tidak ada fetch pasar sukses > 2 menit" : "Belum ada fetch pasar yang sukses" };
  };
  C.heldBy = function (mint) { const self = this; return this.books().filter(function (b) { return !!self.engines[b].state.positions[mint]; }); };

  /* v0.5.3 (t151u, owner "Tetap 1k"): SATU akun paper $1,000 dipakai bersama oleh 6 buku profil + Manual. Buku Control TIDAK ikut (ditampilkan terpisah).
     Akun = modal awal + jumlah (ekuitas buku − modal awal buku). Kas bersama = modal awal + jumlah (kas buku − modal awal buku). Ledger tiap buku tetap terpisah (integritas ledger per buku tidak berubah). */
  C.accountBooks = function () { return this.books().filter(function (b) { return b !== "control"; }); };
  C.accountStart = function () { return Number(this.settings.startBalance) || 1000; };
  C.poolCash = function () { const self = this; let c = this.accountStart(); this.accountBooks().forEach(function (b) { const e = self.engines[b]; if (e) c += e.ledgerCash() - e.state.startBalance; }); return c; };
  C.poolEquity = function () { const self = this; let c = this.accountStart(); this.accountBooks().forEach(function (b) { const e = self.engines[b]; if (e) c += e.equity() - e.state.startBalance; }); return c; };
  C.attachSharedPool = function () {
    const self = this;
    this.accountBooks().forEach(function (b) { const e = self.engines[b]; if (e) e.sharedCash = function () { return self.poolCash(); }; });
    if (this.engines.control) this.engines.control.sharedCash = null;
  };
  C.makeEngine = function (book, preset, pub, state) {
    const self = this;
    return new D3PaperEngine({
      book: book, params: Object.assign({ startBalance: this.settings.startBalance, dailyLossPct: this.settings.dailyLossPct / 100, minTradeUsd: this.settings.minTradeUsd, failProb: this.settings.failProb, latencySec: this.settings.latencySec, pumpAppRoute: !!this.settings.pumpAppRoute }, preset.engine), publicKey: pub, state: state,
      claim: function (t) { if (!t || !t.id || self.claimed.has(t.id)) return false; self.claimed.add(t.id); return true; },
      markUsed: function (t, purpose, sig) {
        const c = self.ticketCounts[book] || (self.ticketCounts[book] = { open: 0, close: 0 });
        if (purpose === "open") c.open++; if (purpose === "close") c.close++;
        return D3DB.put("tickets", { id: t.id, book: book, side: t.side, mint: t.mint, purpose: purpose, usedAt: Date.now(), ticket: t, sig: sig });
      },
    });
  };
  C.init = async function () {
    const self = this;
    await D3DB.open();
    this.loadSettings();
    Object.keys(AGENTS).forEach(function (n) { self.spawn(n); });
    await this.initRisk();
    const pub = this.pub || null;
    (await D3DB.all("tickets")).forEach(function (t) { self.claimed.add(t.id); });
    const ids = this.books();
    for (let i = 0; i < ids.length; i++) {
      const b = ids[i], preset = PR().PRESETS[b];
      const saved = await D3DB.get("paper_portfolio", STATE_KEY[b]);
      this.engines[b] = this.makeEngine(b, preset, pub, saved ? saved.state : undefined);
    }
    this.engine = this.engines[this.books()[0]];
    this.attachSharedPool();
    try { const sl = JSON.parse(localStorage.getItem("d3rs.solUsdLast") || "null"); if (sl && sl.priceUsd > 0) this.solLast = sl; } catch (e) {}
    this.applyMinEntries();
    this.solTimer = setInterval(function () { self.refreshSol().catch(function () {}); }, 60000); if (this.solTimer.unref) this.solTimer.unref();
    this.refreshSol().catch(function () {});
    (await D3DB.all("logos")).forEach(function (l) { self.logos.set(l.mint, l); });
    this.ticketCounts = {};
    (await D3DB.all("tickets")).forEach(function (t) { const k = t.book || "normal"; const c = self.ticketCounts[k] || (self.ticketCounts[k] = { open: 0, close: 0 }); if (t.purpose === "open") c.open++; if (t.purpose === "close") c.close++; });
    (await D3DB.all("tokens")).forEach(function (t) { self.tokens.set(t.mint, t); });
    this.tokens.forEach(function (t) {
      if (t.market && t.market.logo && !self.logos.has(t.mint)) self.setLogo(t.mint, t.market.logo, "DexScreener");
      if (t.status === "ANALYZING" || t.status === "RUG CHECK" || t.status === "SCANNING") { t.status = "SCANNING"; self.queue.push(t.mint); }
      if (t.status === "PAPER BUY") t.status = self.heldBy(t.mint).length ? "HOLDING (SIMULATED)" : "SKIPPED";
    });
    const cfgSrc = await Promise.all(["scoring.js", "presets.js", "metrics.js", "paper-engine.js", "agent-risk.js", "agent-market.js", "agent-smartmoney.js", "agent-scout.js", "agent-debate.js", "agent-report.js"].map(function (f) { return fetch(f).then(function (r) { return r.text(); }).catch(function () { return ""; }); }));
    this.srcHash = await D3U.sha256(cfgSrc.join("\n"));
    this.configHash = await D3U.sha256(cfgSrc.join("\n") + D3U.canon(ids.map(function (b) { return self.engines[b].params; })));
    await this.initIndependence();
    this.ready = true;
    this.ensureMarkLoop();
    this.log(this.risk.ready ? "info" : "warn", "core", "GROK CORE siap v" + VERSION + " (PAPER MODE)" + (this.risk.ready ? ". Kunci tiket Risk Guard " + this.riskKeyId : ". MODE TERDEGRADASI: Risk Guard tidak tersedia (" + this.risk.error + ")"), { configHash: this.configHash });
    this.emit("state");
    if (localStorage.getItem(RKEY) === "1") this.start();
    if (!root.D3_NO_AUTOSELFTEST && this.settings.selfTestOnStart !== false) setTimeout(function () { self.runIndependence("startup").catch(function () {}); }, 1500);
  };
  /* Cek provider dari halaman utama (lewat CSP connect-src). */
  C.probe = async function (onEach) {
    const SOL = "So11111111111111111111111111111111111111112";
    const tests = [
      ["DexScreener", function () { return D3N.get("dexscreener", "/tokens/v1/solana/" + SOL); }],
      ["GeckoTerminal", function () { return D3N.get("geckoterminal", "/api/v2/simple/networks/solana/token_price/" + SOL); }],
      ["RugCheck", function () { return D3N.get("rugcheck", "/v1/tokens/" + SOL + "/report/summary"); }],
      ["Jupiter Price", function () { return D3N.get("jupiter", "/price/v3?ids=" + SOL); }],
      ["Solana RPC (PublicNode)", function () { return D3N.rpc("getHealth", []); }],
    ];
    const self = this;
    const res = await Promise.all(tests.map(async function (t) {
      let r;
      try { r = await t[1](); } catch (e) { r = { ok: false, error: String(e.message || e), ms: 0, provider: "?" }; }
      const out = { name: t[0], ok: r.ok, ms: r.ms, error: r.error };
      if (t[0] === "Jupiter Price" && r.ok && r.data && r.data[SOL]) self.sol = { priceUsd: D3U.num(r.data[SOL].usdPrice), change24: D3U.num(r.data[SOL].priceChange24h), fetchedAt: r.fetchedAt };
      if (r.provider && r.provider !== "?") self.track([D3N.logEntry(r)]);
      onEach && onEach(out);
      return out;
    }));
    this.log(res.every(function (x) { return x.ok; }) ? "info" : "warn", "core", "Cek provider: " + res.map(function (x) { return x.name + (x.ok ? " OK" : " GAGAL(" + x.error + ")"); }).join(", "));
    this.emit("state");
    return res;
  };
  C.start = function () {
    if (!this.ready || this.running) return;
    this.running = true; localStorage.setItem(RKEY, "1");
    if (this.pump) this.pump.start();
    this.startFastMark();
    this.log("info", "core", this.cycleN ? "Scan dilanjutkan" : "Scan dimulai");
    this.emit("state");
    this.loop();
  };
  C.pause = function () {
    if (!this.running) return;
    this.running = false; localStorage.setItem(RKEY, "0");
    if (this.pump) this.pump.stop();
    clearTimeout(this.timer); clearInterval(this.fastTimer); this.nextCycleAt = null;
    this.log("info", "core", "Scan dijeda (siklus yang sedang berjalan diselesaikan)");
    this.emit("state");
  };
  C.loop = async function () {
    const self = this;
    if (!this.running || this.busy) return;
    const t0 = Date.now(); this.cycleStartAt = t0;
    try { await this.cycle(); } catch (e) { this.log("error", "core", "Siklus gagal: " + (e.message || e)); }
    /* Kadensi tetap cycleSec dari AWAL siklus. Bila siklus melebihi itu, siklus berikutnya mulai langsung sesudahnya (tidak pernah tumpang tindih) dan ini dicatat jujur. */
    const lim = this.settings.cycleSec * 1000, took = Date.now() - t0, delay = Math.max(0, lim - took);
    this.lastCycleMs = took; if (took > lim) { this.overruns = (this.overruns || 0) + 1; this.log("warn", "core", "Siklus #" + this.cycleN + " memakan " + Math.round(took / 1000) + " dtk (> " + this.settings.cycleSec + " dtk); siklus berikutnya langsung dimulai"); }
    if (this.running) { this.nextCycleAt = Date.now() + delay; this.timer = setTimeout(function () { self.loop(); }, delay); }
    this.emit("state");
  };
  C.cycle = async function () {
    this.busy = true; this.cycleN++; this.lastCycleAt = Date.now();
    this.steps = [];
    this.emit("state");
    const now = Date.now(), self = this, tCy = root.D3I.now();
    try {
      await this.checkConfig();   // A7: konfigurasi hidup harus sama dengan snapshot sesi (atau versi yang disetujui)
      if (!this.halt && (this.queue.length < this.settings.perCycle || now - this.lastScout > 180000)) {
        this.setStep("scout", "Mencari token baru (GeckoTerminal, DexScreener)", "run");
        try {
          const r = await this.analyzeAgent("scout", {});
          this.track(r.fetch);
          this.lastScout = Date.now();
          let added = 0;
          r.candidates.forEach(function (c) {
            if (self.tokens.has(c.mint)) return;
            const t = { mint: c.mint, symbol: c.symbol, name: c.name, sources: c.sources, pool: c.pool, dex: c.dex, firstSeen: Date.now(), status: "SCANNING" };
            self.tokens.set(c.mint, t); D3DB.put("tokens", t).catch(function () {});
            self.queue.push(c.mint); added++;
          });
          if (this.tokens.size > 600) this.pruneTokens();
          this.progress.sources = r.sources || [];
          this.setStep("scout", r.candidates.length + " kandidat, " + added + " baru · " + (r.sources || []).map(function (x) { return x.name.replace("GeckoTerminal ", "GT ") + ": " + (x.ok ? x.count : "GAGAL (" + x.error + ")"); }).join(" · "), r.fetch.some(function (f) { return f.ok; }) ? "done" : "fail");
          this.log("info", "scout", r.candidates.length + " kandidat, " + added + " baru", { fetch: r.fetch });
        } catch (e) { this.setStep("scout", "Gagal: " + e.message, "fail"); this.log("error", "scout", e.message); }
      } else if (!this.halt) this.setStep("scout", "Antrean masih " + this.queue.length + " token, scan sumber dilewati", "done");
      this.drainPump();
      this.tokens.forEach(function (t) {
        if (t.status === "WATCHLIST" && t.requeueAt && t.requeueAt <= Date.now() && (t.requeues || 0) < 1 && self.queue.indexOf(t.mint) < 0) { t.requeues = (t.requeues || 0) + 1; self.queue.unshift(t.mint); }
      });
      if (!this.risk.ready) { this.setStep("risk", "TIDAK TERSEDIA: " + this.risk.error + " (percobaan " + this.risk.attempts + "). Analisis & entri dijeda; mencoba lagi otomatis.", "fail"); }
      this.expireQueue();
      const budgetEnd = Date.now() + this.settings.budgetSec * 1000;
      let taken = 0;
      const worker = async function () {
        for (;;) {
          if (!self.running || self.halt || !self.risk.ready || Date.now() > budgetEnd || taken >= self.settings.perCycle) return;
          const m = self.nextFromQueue(); if (!m) return;
          taken++;
          await self.analyzeToken(m);
        }
      };
      await Promise.all(Array.from({ length: Math.max(1, this.settings.concurrency || 1) }, worker));
      await this.markPositions();
      if (this.cycleN % 4 === 1) await this.runReport();
      await this.persist();
      this.lat.rec("cycle_ms", root.D3I.now() - tCy);
      if (this.cycleN % 10 === 0) { D3DB.trim("commitments").catch(function () {}); D3DB.trim("replay_inputs").catch(function () {}); }
    } finally { this.busy = false; this.emit("state"); }
  };
  /* Antrean: prioritas trending > profil DexScreener > new_pools, lalu yang paling lama menunggu. */
  C.prio = function (t) { const s = (t && t.sources || []).join("|"); return /graduation/.test(s) ? 0 : /trending/.test(s) ? 0 : /DexScreener/.test(s) ? 1 : 2; };
  C.nextFromQueue = function () {
    if (!this.queue.length) return null;
    const self = this; let bi = 0, bk = null;
    this.queue.forEach(function (m, i) { const t = self.tokens.get(m) || {}; const k = [self.prio(t), t.firstSeen || 0]; if (!bk || k[0] < bk[0] || (k[0] === bk[0] && k[1] < bk[1])) { bk = k; bi = i; } });
    return this.queue.splice(bi, 1)[0];
  };
  C.expireQueue = function () {
    const self = this, ttl = this.settings.queueTtlMin * 60000, now = Date.now();
    const keep = [];
    this.queue.forEach(function (m) {
      const t = self.tokens.get(m);
      if (t && t.status === "SCANNING" && now - (t.firstSeen || now) > ttl) { self.progress.dropped++; self.setStatus(t, "SKIPPED", "Kedaluwarsa di antrean (> " + self.settings.queueTtlMin + " mnt, tidak sempat dianalisis)"); }
      else keep.push(m);
    });
    this.queue = keep;
    while (this.queue.length > this.settings.queueMax) {
      const m = this.queue.pop(), t = this.tokens.get(m);   // buang prioritas terendah/terbaru
      this.progress.dropped++; if (t) this.setStatus(t, "SKIPPED", "Antrean penuh (> " + this.settings.queueMax + "), prioritas rendah dibuang");
    }
  };
  /* Rotasi (profil Multi-Token Rotation): jika buku penuh dan ada kandidat jauh lebih kuat, tutup posisi terlemah yang rugi/datar. Mengembalikan null jika ada slot. */
  C.tryRotate = async function (book, score, sym, mint, capErr) {
    const eng = this.engines[book], preset = PR().PRESETS[book], cfg = preset.rotate, ps = eng.state.positions;
    let worst = null;
    Object.keys(ps).forEach(function (m) {
      const p = ps[m], pl = (p.lastPrice / p.midAtEntry - 1) * 100, sc = p.meta && p.meta.score != null ? p.meta.score : 0;
      if (cfg.minHoldMin && Date.now() - p.openedAt < cfg.minHoldMin * 60000) return;
      if (pl <= cfg.worstPnlPctMax && score >= sc + cfg.minScoreGain && (!worst || pl < worst.pl)) worst = { m: m, pl: pl, sym: p.symbol };
    });
    eng.state.rotations = (eng.state.rotations || []).filter(function (t) { return Date.now() - t < 3600000; });
    if (cfg.maxPerHour && eng.state.rotations.length >= cfg.maxPerHour) return capErr + " (batas rotasi " + cfg.maxPerHour + "/jam)";
    if (!worst) return capErr + " (tidak ada posisi lemah yang layak dirotasi)";
    const r = await this.sell(worst.m, "rotasi ke " + sym + " (skor " + score + ")", undefined, book, 1);
    if (r && r.ok) eng.state.rotations.push(Date.now());
    if (r && r.pending) return capErr + " (rotasi: jual posisi lemah tertunda latensi; entri dicoba lagi di siklus berikutnya)";
    if (!r || !r.ok) return capErr + " (rotasi gagal: " + ((r && (r.reason || (r.reasons || []).join(","))) || "?") + ")";
    return eng.canOpen(mint);
  };
  C.pruneTokens = function () {
    const arr = Array.from(this.tokens.values()).filter(function (t) { return t.status === "SKIPPED" || t.status === "AVOID"; }).sort(function (a, b) { return (a.statusAt || 0) - (b.statusAt || 0); });
    for (let i = 0; i < arr.length && this.tokens.size > 500; i++) this.tokens.delete(arr[i].mint);
  };
  C.analyzeToken = async function (mint) { const t0 = root.D3I.now(); try { return await this.analyzeTokenInner(mint); } finally { this.lat.rec("analyze_token_total", root.D3I.now() - t0); } };
  C.analyzeTokenInner = async function (mint, opts) {
    opts = opts || {};
    const t = this.tokens.get(mint); if (!t) return;
    const sym = t.symbol && t.symbol !== "?" ? t.symbol : mint.slice(0, 4) + "…";
    const self = this;
    this.setStatus(t, "ANALYZING");
    this.setStep("market", sym + ": harga, likuiditas, volume (DexScreener + Jupiter)", "run");
    this.setStep("smartmoney", sym + ": holder & insider (RugCheck)", "run");
    this.setStep("risk", sym + ": RUG CHECK otoritas, LP, holder (RugCheck + RPC)", "run");
    let market, smart, risk;
    try {
      const tAT = root.D3I.now(), round = this.newRound(["market", "smartmoney", "risk"]);
      const pm = this.commit("market", { mint: mint, symbol: t.symbol, name: t.name }, round);
      pm.then(function () { if (t.status === "ANALYZING") self.setStatus(t, "RUG CHECK"); }).catch(function () {});
      const rcr = await D3N.get("rugcheck", "/v1/tokens/" + mint + "/report");   // SATU panggilan RugCheck per token, dibagi ke Smart Money & Risk Guard (hemat batas laju)
      this.track([D3N.logEntry(rcr)]);
      const rcInput = rcr && rcr.ok && rcr.checksum ? { source: "rugcheck", url: "/v1/tokens/" + mint + "/report", fetchedAt: rcr.fetchedAt, checksum: rcr.checksum, bytes: rcr.bytes || 0 } : null;
      const commits = await Promise.all([pm, this.commit("smartmoney", { mint: mint, pairAddress: t.pool, rcReport: rcr, rcInput: rcInput }, round), this.commit("risk", { mint: mint, pairAddress: t.pool, rcReport: rcr, rcInput: rcInput }, round)]);
      market = await this.reveal("market", commits[0], round);
      smart = await this.reveal("smartmoney", commits[1], round);
      risk = await this.reveal("risk", commits[2], round);
      if (!round.close().ok) { this.commitChecks.missing++; }
      this.lat.rec("analyze_token_agents", root.D3I.now() - tAT);
    } catch (e) {
      ["market", "smartmoney", "risk"].forEach(function (a) { self.setStep(a, sym + ": gagal (" + e.message + ")", "fail"); });
      this.setStatus(t, "SKIPPED", "Agen gagal: " + e.message);
      this.log("error", "core", sym + " dilewati: agen gagal", { error: e.message });
      this.progress.failed++;
      return;
    }
    this.track(market.fetch); this.track(smart.fetch); this.track(risk.fetch);
    if (market.symbol && market.symbol.trim() && market.symbol !== "?") t.symbol = market.symbol.trim().slice(0, 16);
    if (market.name) t.name = market.name.trim().slice(0, 60);
    const s2 = t.symbol || sym;
    t.market = { priceUsd: market.priceUsd, dexPriceUsd: market.dexPriceUsd, jupPriceUsd: market.jupPriceUsd, priceDiffPct: market.priceDiffPct, liquidityUsd: market.liquidityUsd, fdv: market.fdv, marketCap: market.marketCap, volume: market.volume, priceChange: market.priceChange, txns: market.txns, ageMin: market.ageMin, pairAddress: market.pairAddress, dexId: market.dexId, url: market.url, labels: market.labels, logo: market.logo || null, source: market.source, dataStatus: market.dataStatus, unavailableReason: market.unavailableReason, uniqueBuyers: market.uniqueBuyers, momentum: market.momentum, volatility: market.volatility, fetchedAt: market.fetchedAt, errors: market.errors };
    t.smart = { holderCount: smart.holderCount, topNonPoolPct: smart.topNonPoolPct, top10NonPoolPct: smart.top10NonPoolPct, insiderPct: smart.insiderPct, creatorPct: smart.creatorPct, excludedCount: smart.excluded.length, hypotheses: smart.hypotheses, smartMoney: smart.smartMoney, errors: smart.errors };
    t.risk = { veto: risk.veto, reasons: risk.reasons, flags: risk.flags, authorities: risk.authorities, lpLockedPct: risk.lpLockedPct, rugged: risk.rugged, risks: risk.risks, rcLiquidityUsd: risk.rcLiquidityUsd, topNonPoolPct: risk.topNonPoolPct, top10NonPoolPct: risk.top10NonPoolPct, creatorPct: risk.creatorPct, extensions: risk.extensions, labels: risk.labels, rcScore: risk.rcScore, hash: risk.hash, at: risk.at };
    if (market.logo) this.setLogo(mint, market.logo, "DexScreener");
    D3DB.put("market_data", { mint: mint, at: Date.now(), market: t.market }).catch(function () {});
    D3DB.put("risk_reports", { mint: mint, at: risk.at, report: t.risk }).catch(function () {});
    if (!market.ok) this.progress.dataUnavailable++;
    this.setStep("market", s2 + ": " + (market.ok ? "[" + market.source + " · " + market.dataStatus + "] harga " + market.labels.price + ", likuiditas " + (market.liquidityUsd == null ? "UNKNOWN" : "$" + Math.round(market.liquidityUsd).toLocaleString("en-US")) : "DATA TIDAK TERSEDIA: " + (market.unavailableReason || "?")), market.ok ? "done" : "fail");
    this.setStep("smartmoney", s2 + ": " + (smart.ok ? "holder teratas non-pool " + (smart.topNonPoolPct || 0).toFixed(1) + "% · smart money UNKNOWN" : "data holder UNKNOWN"), smart.ok ? "done" : "fail");
    this.setStep("risk", s2 + ": " + (risk.veto ? "VETO (" + risk.reasons.map(function (r) { return r.rule; }).join(",") + ")" : "lolos aturan kontrak"), risk.veto ? "veto" : "done");
    this.setStep("debate", s2 + ": memeriksa kontradiksi", "run");
    let debate;
    try { debate = await this.analyzeAgent("debate", { market: market, smart: smart, risk: risk }); }
    catch (e) { debate = { contradictions: [{ severity: "major", text: "Debate gagal: " + e.message }], penalty: 15, downgrade: true, verdict: "GAGAL" }; }
    t.debate = debate;
    this.setStep("debate", s2 + ": " + debate.verdict + (debate.contradictions.length ? " (" + debate.contradictions.length + " catatan)" : ""), debate.downgrade ? "warn" : "done");
    const sc = D3S.score({ market: market, smart: smart, risk: risk, debate: debate });
    t.score = sc; t.analyzedAt = Date.now();
    const cat = D3CAT.classify({ veto: risk.veto, marketOk: market.ok, score: sc.total, downgrade: debate.downgrade, market: market, risk: risk, smart: smart });
    t.category = cat.category; t.categoryWhy = cat.why; t.dataStatus = market.dataStatus;
    let decision = "WATCHLIST", why = null;
    if (risk.veto) { decision = "AVOID"; why = risk.reasons.map(function (r) { return r.rule + " " + r.text; }).join("; "); }
    else if (!market.ok) { decision = (t.requeues || 0) < 1 ? "WATCHLIST" : "SKIPPED"; why = "DATA TIDAK TERSEDIA: " + (market.unavailableReason || "?") + ((t.requeues || 0) < 1 ? "; dicek ulang sekali ±" + (t.pump ? 3 : 10) + " menit lagi" : "") + (t.pump && !t.pump.graduated ? " [token masih di bonding curve pump.fun: belum ada pool DEX]" : ""); }
    else if (market.dataConflict) { decision = "SKIPPED"; why = "DATA CONFLICT: harga DexScreener vs Jupiter berbeda " + (market.priceDiffPct != null ? market.priceDiffPct.toFixed(0) : "?") + "% (> 20%) — trade dilewati"; }
    else if (sc.total == null) { decision = "SKIPPED"; why = "Skor UNKNOWN: " + sc.unknownReason; }
    else if (cat.category === "AVOID") { decision = "AVOID"; why = "AVOID: " + cat.why.join("; "); }
    /* Lima buku paper (profil HIGH-RISK FLIP) dievaluasi dari laporan yang SAMA. Tiap buku: filter profil -> batas buku -> tiket Risk Guard sendiri -> engine buku itu. AVOID/veto tidak pernah masuk. */
    const opened = [], notes = []; let rec = null;
    if (decision === "WATCHLIST" && sc.total != null && market.ok && !opts.noTrade) {
      const ids = this.autoBooks();
      const approved = []; let sellRes, freshQ;
      const slim = function (r) { const o = Object.assign({}, r); delete o.fetch; delete o.inputs; return JSON.parse(JSON.stringify(o)); };
      rec = { id: Date.now() + "-" + D3U.uuid(), ts: Date.now(), mint: mint, symbol: s2 || sym, inputs: { market: slim(market), smart: slim(smart), risk: slim(risk), debate: slim(debate) }, sizes: {}, live: { score: sc.total, category: cat.category, books: {} }, ctx: { quoteAgeSec: (Date.now() - (market.fetchedAt || 0)) / 1000 } };
      for (let bi = 0; bi < ids.length; bi++) {
        const b = ids[bi], eng = this.engines[b], preset = PR().PRESETS[b];
        const ectx = { score: sc.total, coverage: sc.coverage, category: cat.category, market: market, smart: smart, risk: risk, sizeUsd: eng.sizeFor(), quoteAgeSec: rec.ctx.quoteAgeSec };
        let chk = PR().entryCheck(preset, ectx);
        if (chk.ok && preset.controlBook && !PR().controlPick(mint)) chk = { ok: false, reasons: [{ rule: "C0", text: "Control: tidak terpilih (acak deterministik 1 dari 3)" }], meta: {} };
        if (chk.ok && preset.entry.requireSellQuote && this.settings.requireSellQuote !== false) {
          if (sellRes === undefined) sellRes = await this.sellCheck(mint, market.dexPriceUsd || market.priceUsd, Math.max(eng.sizeFor(), 1));
          ectx.sell = sellRes; rec.ctx.sell = { ok: !!sellRes.ok, impactPct: sellRes.impactPct != null ? sellRes.impactPct : null, reason: sellRes.reason || null }; chk = PR().entryCheck(preset, ectx);
        }
        eng.noteScreen(chk); rec.sizes[b] = eng.sizeFor(); rec.live.books[b] = { chk: !!chk.ok, opened: false };
        if (!chk.ok) { notes.push(preset.short + " ✕ " + chk.reasons.map(function (r) { return r.rule; }).join(",")); continue; }
        if (this.halt) { notes.push(preset.short + ": " + this.halt.mode + " HALT (" + this.halt.reason.slice(0, 60) + ")"); continue; }
            if (eng.params.minEntryUnknown && b !== "manual") { notes.push(preset.short + ": MIN ENTRI dilewati — harga SOL tidak tersedia (DATA TIDAK TERSEDIA), minimum 0,10 SOL tidak bisa dikonversi"); continue; }
        let capErr = eng.canOpen(mint);
        if (capErr && preset.rotate && /posisi maksimum/.test(capErr)) capErr = await this.tryRotate(b, sc.total, s2, mint, capErr);
        if (capErr) {
          const gk = eng.state.gateSkip || (eng.state.gateSkip = { n: 0, byReason: {} }); gk.n++; const rk = capErr.replace(/\$[\d.,]+/g, "$…").slice(0, 90); gk.byReason[rk] = (gk.byReason[rk] || 0) + 1;
          notes.push(preset.short + ": " + capErr);
          if (/min per trade|MIN ENTRI/.test(capErr)) this.log("info", "engine", "[" + preset.short + "] " + s2 + " dilewati: " + capErr);
          if (/^DAILY LOSS LIMIT HIT/.test(capErr) && !eng.state.dayHaltLogged) { eng.state.dayHaltLogged = eng.state.day; this.log("warn", "risk", "[" + preset.short + "] " + capErr + " (hanya BUY baru yang diblokir; posisi terbuka tidak dijual paksa)"); }
          continue;
        }
        this.setStep("risk", s2 + " [" + preset.short + "]: skor " + sc.total + " → meminta tiket eksekusi BUY", "run");
        if (!freshQ) freshQ = await this.freshQuote(mint) || null;
        if (!freshQ) { notes.push(preset.short + ": kuotasi segar tidak tersedia (DATA UNAVAILABLE)"); continue; }
        let auth;
        try { auth = await this.call("risk", "authorize", { side: "BUY", mint: mint, maxUsd: eng.sizeFor(), sellable: sellRes ? sellRes.ok : undefined, sellableWhy: sellRes && !sellRes.ok ? sellRes.reason : undefined, dailyHalt: eng.dailyLoss().hit ? "rugi hari ini " + eng.dailyLoss().lossPct.toFixed(1) + "% >= batas " + eng.dailyLoss().limitPct + "%" : undefined, market: { liquidityUsd: freshQ.liquidityUsd, priceUsd: freshQ.priceUsd, fetchedAt: freshQ.fetchedAt, ageMin: market.ageMin, dataConflict: market.dataConflict } }); }
        catch (e) { auth = { ok: false, reasons: ["Risk Guard gagal: " + e.message] }; }
        if (!auth.ok) {
          notes.push(preset.short + ": tiket ditolak (" + auth.reasons.join("; ") + ")");
          this.setStep("risk", s2 + " [" + preset.short + "]: tiket DITOLAK (" + auth.reasons.length + " alasan)", "veto");
          this.log("warn", "risk", s2 + " tiket BUY ditolak [" + preset.name + "]", { reasons: auth.reasons });
          continue;
        }
        this.setStep("risk", s2 + " [" + preset.short + "]: tiket BUY diterbitkan (berlaku 60 dtk)", "done");
        approved.push({ b: b, auth: auth, preset: preset, meta: Object.assign({}, chk.meta, { category: cat.category }) });
      }
      if (approved.length) {
        const lat = this.settings.latencySec || 0, job = { mint: mint, sym: s2, t: t, name: t.name, approved: approved, cat: cat.category, rec: rec, market: market, deferred: lat > 0 };
        if (lat > 0) {
          t.pendingFill = Date.now() + lat * 1000; this.setStatus(t, "ORDER TERTUNDA", "Latensi simulasi " + lat + " dtk: fill memakai kuotasi segar setelah jeda (" + approved.map(function (x) { return x.preset.short; }).join(", ") + ")");
          const pr = new Promise(function (r) { setTimeout(r, lat * 1000); }).then(function () { return self.executeFills(job); }).catch(function (e) { self.log("error", "engine", "Fill tertunda gagal: " + e.message); }).then(function () { self.fills.delete(pr); });
          this.fills.add(pr);
        } else { const r0 = await this.executeFills(job); opened.push.apply(opened, r0.opened); notes.push.apply(notes, r0.notes); }
      }
    }
    if (rec) { rec.live.opened = opened.slice(); D3DB.put("replay_inputs", rec).catch(function () {}); }
    if (!opened.length && t.pendingFill) { decision = "ORDER TERTUNDA"; why = "Latensi simulasi " + (this.settings.latencySec || 0) + " dtk: fill memakai kuotasi segar setelah jeda"; }
    else if (opened.length) {
      decision = "HOLDING (SIMULATED)";
      why = "Paper buy di buku: " + opened.map(function (b) { return PR().PRESETS[b].short; }).join(", ") + " · kategori " + cat.category;
      this.setStatus(t, "PAPER BUY");
      if (!this.logoFor(mint)) this.ensureLogo(mint);
    } else if (decision === "WATCHLIST" && !why) {
      why = "Kategori " + cat.category + " (" + cat.why.join("; ") + "). Tidak ada buku yang masuk: " + (notes.join(" · ") || "tidak ada kandidat");
    }
    if (decision === "WATCHLIST" && (t.requeues || 0) < 1) t.requeueAt = Date.now() + (t.pump ? 3 : 10) * 60000;
    this.setStatus(t, decision, why);
    this.progress.processed++;
    this.done = this.done.filter(function (x) { return x.mint !== mint; });   // satu baris per mint
    this.done.unshift({ mint: mint, symbol: s2, status: decision, category: cat.category, score: sc.total, coverage: sc.coverage, why: why, at: Date.now() });
    if (this.done.length > 40) this.done.pop();
    this.log(decision === "AVOID" ? "warn" : "info", "core", s2 + " → " + decision + (sc.total != null ? " (skor " + sc.total + ")" : " (skor UNKNOWN)"), { why: why });
  };
  function fnv(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
  function fmtP(x) { return x >= 1 ? x.toFixed(4) : x.toPrecision(4); }
  /* Mark posisi terbuka. fast=true: hanya posisi yang dipegang (loop cepat tiap fastMarkSec, TERPISAH dari siklus scan). Keluar dieksekusi pada harga NYATA berikutnya (gap-through), bukan level nominal stop. */
  C.markPositions = async function (opts) {
    opts = opts || {};
    if (this.marking) { if (Date.now() - (this.markingSince || 0) < 30000) return; this.log("warn", "market", "Mark sebelumnya macet > 30 dtk: dilepas (watchdog)"); }
    this.marking = true; this.markingSince = Date.now();
    try { await this.markPositionsInner(opts); } finally { this.marking = false; }
  };
  /* v0.5.2: tandai posisi bahwa mark terakhir GAGAL (UI menampilkan DATA TIDAK TERSEDIA, bukan angka beku). Tidak menambah hitungan rug. */
  C.markFailState = function (mints, why) {
    const self = this;
    this.books().forEach(function (b) { const ps = self.engines[b].state.positions; Object.keys(ps).forEach(function (m) { ps[m].markOk = false; ps[m].markFailWhy = why; }); });
    this.emit("state");
  };
  /* Loop mark posisi TERPISAH dari scan: jalan juga saat scan dijeda / belum dimulai (posisi manual/keranjang tetap di-mark). */
  C.ensureMarkLoop = function () {
    const self = this; if (this.markLoop) return;
    const sec = this.settings.fastMarkSec || 8;
    this.markLoop = setInterval(function () { if (self.hasOpenPositions()) self.markPositions({ fast: true }).catch(function () {}); }, sec * 1000);
    if (this.markLoop.unref) this.markLoop.unref();
  };
  C.hasOpenPositions = function () { const self = this; return this.books().some(function (b) { return self.engines[b] && Object.keys(self.engines[b].state.positions).length > 0; }); };
  C.markPositionsInner = async function (opts) {
    const self = this, t0 = root.D3I.now();
    const pos = [];
    this.books().forEach(function (b) { Object.keys(self.engines[b].state.positions).forEach(function (m) { if (pos.indexOf(m) < 0) pos.push(m); }); });
    if (opts.fast && !pos.length) return;
    const recent = opts.fast ? [] : Array.from(this.tokens.values()).filter(function (t) { return t.market && t.market.priceUsd; }).sort(function (a, b) { return (b.statusAt || 0) - (a.statusAt || 0); }).slice(0, 8).map(function (t) { return t.mint; });
    const mints = Array.from(new Set(pos.concat(recent))).slice(0, 30);
    let q;
    try { q = await withTimeout(this.call("market", "quotes", { mints: mints, withSol: !opts.fast }), 15000, function () { return { __timeout: true }; }); if (q && q.__timeout) throw new Error("kuotasi harga melebihi 15 dtk"); }
    catch (e) { this.log("error", "market", "Gagal mengambil harga: " + e.message); this.markFail = { at: Date.now(), why: e.message }; this.markFailState(mints, e.message); return; }
    this.track(q.fetch);
    if (!(q.fetch || []).some(function (f) { return f.ok; })) { this.log("warn", "market", "Semua sumber harga gagal (gangguan provider): mark dilewati, BUKAN dianggap rug"); this.markFail = { at: Date.now(), why: "semua sumber harga gagal" }; this.markFailState(mints, "semua sumber harga gagal"); return; }
    this.markFail = null;
    if (q.sol && q.sol.priceUsd > 0) { this.sol = q.sol; this.solLast = { priceUsd: q.sol.priceUsd, at: Date.now() }; try { localStorage.setItem("d3rs.solUsdLast", JSON.stringify(this.solLast)); } catch (e) {} }
    this.ticker = Object.assign({}, this.ticker || {}, q.quotes);
    Object.keys(q.quotes).forEach(function (m) { const lg = q.quotes[m] && q.quotes[m].logo; if (lg && !self.logoFor(m)) self.setLogo(m, lg, "DexScreener"); });
    const bks = this.books(), mopts = { skipNoQuote: q.dexOk === false };
    for (let bi = 0; bi < bks.length; bi++) {
      const b = bks[bi], exits = this.engines[b].mark(q.quotes, mopts);
      for (let i = 0; i < exits.length; i++) {
        const x = exits[i];
        if (x.rug) {   // RUGGED: tutup sebagai kerugian nyata (nilai 0 tanpa kuotasi, atau harga terakhir dikurangi haircut + dampak likuiditas)
          const qq = q.quotes[x.mint], rq = qq ? Object.assign({}, qq, { rugged: true }) : { mint: x.mint, priceUsd: 0, liquidityUsd: 0, rugged: true, noQuote: true };
          await this.sell(x.mint, x.reason, rq, b, 1);
          continue;
        }
        if (!q.quotes[x.mint]) { this.log("warn", "engine", "Sinyal keluar " + x.reason + " [" + b + "] tapi harga tidak tersedia; dicoba lagi di mark berikutnya"); continue; }
        await this.sell(x.mint, x.reason, q.quotes[x.mint], b, x.fraction, x.tiers);
      }
      this.engines[b].snapshot();
    }
    this.lastMarkDoneAt = Date.now();
    this.lat.rec(opts.fast ? "mark_fast_ms" : "mark_cycle_ms", root.D3I.now() - t0);
    this.emit("state");
  };
  C.startFastMark = function () {
    const self = this; clearInterval(this.fastTimer);
    const sec = this.settings.fastMarkSec || 8; if (!(sec > 0)) return;
    this.fastTimer = setInterval(function () { if (self.running) self.markPositions({ fast: true }).catch(function () {}); }, sec * 1000);
    if (this.fastTimer.unref) this.fastTimer.unref();
  };
  C.drainFills = async function () { while (this.fills.size) await Promise.all(Array.from(this.fills)); };
  C.freshQuote = async function (mint, cross) {
    try { const q = await this.call("market", "quotes", { mints: [mint], cross: !!cross }); this.track(q.fetch); return q.quotes[mint] || null; } catch (e) { return null; }
  };
  /* Uji kemampuan-jual (kuotasi jual Jupiter hanya-baca, di-cache 60 dtk). Tidak ada rute = AVOID untuk buku mana pun. */
  C.sellCheck = async function (mint, price, usd) {
    this.sellCache = this.sellCache || new Map();
    const c = this.sellCache.get(mint); if (c && Date.now() - c.at < 60000) return c.res;
    let res;
    try { const r = await this.call("market", "sellquote", { mint: mint, usd: usd, priceUsd: price }); this.track(r.fetch); res = r; if (!res.ok && !res.reason) res.reason = "tidak ada kuotasi jual"; }
    catch (e) { res = { ok: false, unknown: true, reason: "uji jual gagal: " + e.message }; }
    if (res.ok) { res.reason = null; } else if (res.unknown) res.reason = "UNKNOWN (" + res.reason + ") — tanpa bukti bisa dijual, tidak dibeli";
    this.sellCache.set(mint, { at: Date.now(), res: res });
    if (this.sellCache.size > 200) this.sellCache.delete(this.sellCache.keys().next().value);
    return res;
  };
  /* Eksekusi fill SETELAH latensi: kuotasi segar, cek umur, lalu engine.open (biaya + slippage + peluang gagal-tx). */
  C.executeFills = async function (job) {
    const self = this, opened = [], notes = [], mint = job.mint, s2 = job.sym, t = job.t, results = [];
    const q = await this.freshQuote(mint, true);   // v0.5.2: cek silang DexScreener vs Jupiter pada kuotasi segar fill
    if (t) delete t.pendingFill;
    const quote = q && q.priceUsd > 0 ? { mint: mint, symbol: s2, name: job.name, priceUsd: q.priceUsd, liquidityUsd: q.liquidityUsd, fetchedAt: q.fetchedAt, pump: q.pump, source: q.source, dataConflict: q && q.crossUnknown ? !!(job.market && job.market.dataConflict) : !!(q && q.dataConflict) } : null;
    for (let i = 0; i < job.approved.length; i++) {
      const x = job.approved[i], eng = this.engines[x.b], preset = x.preset;
      if (!quote) { notes.push(preset.short + ": fill batal, kuotasi segar tidak tersedia"); results.push({ b: x.b, ok: false, reason: "kuotasi segar tidak tersedia (DATA UNAVAILABLE)" }); this.log("warn", "engine", "[" + preset.name + "] " + s2 + ": fill batal, kuotasi tidak tersedia"); continue; }
      const res = await eng.open(x.auth.ticket, x.auth.sig, quote, x.meta, x.opts);
      results.push(Object.assign({ b: x.b }, res.ok ? { ok: true, position: res.position } : { ok: false, reason: res.reason, failed: res.failed }));
      if (res.ok) {
        opened.push(x.b); if (job.rec && job.rec.live.books[x.b]) job.rec.live.books[x.b].opened = true;
        this.log("trade", "engine", "PAPER BUY" + (x.meta && x.meta.manual ? " MANUAL" : "") + " [" + preset.name + "] " + s2 + " $" + res.position.costUsd.toFixed(2), { book: x.b, ticket: x.auth.ticket.id, position: res.position, meta: x.meta });
        this.emit("trade", { side: "BUY", book: x.b, symbol: s2, mint: mint, position: res.position });
        notes.push(preset.short + ": beli $" + res.position.costUsd.toFixed(2) + " @ $" + fmtP(res.position.fillPrice) + " (tiket " + x.auth.ticket.id.slice(0, 8) + ")");
        if (this.settings.chartMode === undefined) { /* tidak ada efek */ }
      } else {
        notes.push(preset.short + ": engine menolak (" + res.reason + ")");
        this.log("warn", "engine", s2 + " paper buy ditolak [" + preset.name + "]: " + res.reason);
      }
    }
    if (job.rec) { job.rec.live.opened = (job.rec.live.opened || []).concat(opened); D3DB.put("replay_inputs", job.rec).catch(function () {}); }
    if (job.deferred && t) {
      if (opened.length) { this.setStatus(t, "HOLDING (SIMULATED)", "Paper buy di buku: " + opened.map(function (b) { return PR().PRESETS[b].short; }).join(", ")); if (!this.logoFor(mint)) this.ensureLogo(mint); }
      else this.setStatus(t, "WATCHLIST", "Fill tidak terjadi: " + notes.join(" · "));
    }
    await this.persist();
    return { opened: opened, notes: notes, results: results };
  };
  /* ---------- Beli MANUAL (PAPER) & keranjang ---------- */
  C.ensureToken = function (mint) {
    let t = this.tokens.get(mint);
    if (!t) { t = { mint: mint, symbol: "?", name: "", sources: ["manual"], firstSeen: Date.now(), status: "SCANNING" }; this.tokens.set(mint, t); D3DB.put("tokens", t).catch(function () {}); }
    return t;
  };
  /* Pra-cek (tidak membeli, tidak memakai tiket): analisis penuh tanpa trade otomatis + kuotasi segar + uji jual + Risk Guard (dry-run). */
  /* v0.5.2: batas waktu keras. Promise yang tidak selesai dalam ms => resolve dengan nilai timeout (tidak menggantung). */
  function withTimeout(promise, ms, onTimeout) {
    let tm; const to = new Promise(function (r) { tm = setTimeout(function () { r(onTimeout()); }, ms); });
    return Promise.race([Promise.resolve(promise).catch(function (e) { return { __err: e }; }), to]).then(function (v) { clearTimeout(tm); if (v && v.__err) throw v.__err; return v; }, function (e) { clearTimeout(tm); throw e; });
  }
  C.withTimeout = withTimeout;
  /* Status Risk Guard untuk UI: siap / tidak tersedia, plus panggilan yang menggantung. */
  C.riskStatus = function () {
    const meta = this.agentMeta && this.agentMeta.risk || {};
    let pending = 0; const now = Date.now(); this.calls.forEach(function (p) { if (p.name === "risk") pending++; });
    return { ready: !!(this.ready && this.risk.ready), error: this.risk.error || meta.lastError || null, pending: pending, state: meta.state || null };
  };
  C.manualPrecheck = async function (mint, usd) {
    const ms = this.settings.precheckTimeoutMs || 25000;
    const r = await withTimeout(this.manualPrecheckInner(mint, usd), ms, function () { return { __timeout: true }; });
    if (r && r.__timeout) { const rs = this.riskStatus(); return { mint: String(mint || "").trim(), ok: false, timeout: true, reasons: ["DATA TIDAK TERSEDIA: pra-cek melebihi " + Math.round(ms / 1000) + " dtk (batas waktu keras)" + (rs.ready ? "" : "; Risk Guard TIDAK TERSEDIA" + (rs.error ? ": " + rs.error : "")) + " — ditolak"] }; }
    return r;
  };
  C.manualPrecheckInner = async function (mint, usd) {
    mint = String(mint || "").trim();
    if (!D3U.isMint(mint)) return { mint: mint, ok: false, reasons: ["CA/mint tidak sah (bukan alamat Solana base58 32–44 karakter)"] };
    if (!this.ready || !this.risk.ready) return { mint: mint, ok: false, reasons: ["Risk Guard belum siap: " + (this.risk.error || "memuat")] };
    if (this.halt) return { mint: mint, ok: false, reasons: [this.halt.mode + " HALT: " + this.halt.reason] };
    const t = this.ensureToken(mint);
    try { await this.analyzeTokenInner(mint, { noTrade: true }); } catch (e) { return { mint: mint, ok: false, reasons: ["Analisis gagal: " + e.message] }; }
    const m = t.market;
    if (!m || m.priceUsd == null) return { mint: mint, symbol: t.symbol, ok: false, reasons: ["DATA TIDAK TERSEDIA: " + ((t.statusWhy || t.why) || "pair tidak ditemukan di DexScreener/GeckoTerminal (token terlalu baru, masih di bonding curve, atau tidak ada pool)")] };
    const fq = await this.freshQuote(mint);
    const px = fq && fq.priceUsd > 0 ? fq.priceUsd : null;
    const sell = px ? await this.sellCheck(mint, px, Math.max(Number(usd) || 10, 1)) : { ok: false, reason: "kuotasi segar tidak ada" };
    let auth = { ok: false, reasons: ["kuotasi segar tidak tersedia (DATA UNAVAILABLE)"] };
    if (fq) { try { auth = await this.call("risk", "authorize", { side: "BUY", mint: mint, maxUsd: Number(usd) || 10, dry: true, sellable: sell.ok, sellableWhy: sell.ok ? undefined : sell.reason, market: { liquidityUsd: fq.liquidityUsd, priceUsd: fq.priceUsd, fetchedAt: fq.fetchedAt, ageMin: m.ageMin, dataConflict: t.market && t.market.dataConflict } }); } catch (e) { auth = { ok: false, reasons: ["Risk Guard gagal: " + e.message] }; } }
    const reasons = (auth.reasons || []).slice();
    const avoid = t.category === "AVOID" || t.status === "AVOID";   // AVOID tidak pernah masuk, juga untuk beli MANUAL
    if (avoid) reasons.unshift("Kategori AVOID: " + ((t.categoryWhy || []).join("; ") || t.statusWhy || "lihat detail token"));
    return { mint: mint, symbol: t.symbol, name: t.name, ok: !!auth.ok && !avoid, reasons: reasons, priceUsd: px, liquidityUsd: fq ? fq.liquidityUsd : m.liquidityUsd, marketCap: m.marketCap, ageMin: m.ageMin, category: t.category, score: t.score && t.score.total, veto: !!(t.risk && t.risk.veto), vetoReasons: t.risk && t.risk.reasons || [], sell: { ok: !!sell.ok, reason: sell.reason, impactPct: sell.impactPct }, pump: fq && fq.pump, fetchedAt: fq && fq.fetchedAt };
  };
  /* Satu order manual: pra-cek + tiket bertanda tangan; fill dijadwalkan setelah latensi simulasi. Mengembalikan { ok, reasons } atau { ok:true, wait } */
  C.manualOrder = async function (mint, usd) {
    const pre = await this.manualPrecheck(mint, usd);
    if (!pre.ok) return { ok: false, mint: mint, symbol: pre.symbol, reasons: pre.reasons, pre: pre };
    const eng = this.engines.manual, capErr = eng.canOpen(mint, usd);
    if (capErr) return { ok: false, mint: mint, symbol: pre.symbol, reasons: ["Engine: " + capErr], pre: pre };
    const fq = await this.freshQuote(mint);
    if (!fq) return { ok: false, mint: mint, symbol: pre.symbol, reasons: ["kuotasi segar tidak tersedia"], pre: pre };
    let auth;
    try { auth = await this.call("risk", "authorize", { side: "BUY", mint: mint, maxUsd: usd, sellable: pre.sell.ok, market: { liquidityUsd: fq.liquidityUsd, priceUsd: fq.priceUsd, fetchedAt: fq.fetchedAt, ageMin: pre.ageMin } }); }
    catch (e) { auth = { ok: false, reasons: ["Risk Guard gagal: " + e.message] }; }
    if (!auth.ok) { this.log("warn", "risk", (pre.symbol || mint.slice(0, 4)) + " tiket BUY MANUAL ditolak", { reasons: auth.reasons }); return { ok: false, mint: mint, symbol: pre.symbol, reasons: auth.reasons, pre: pre }; }
    const t = this.tokens.get(mint), preset = PR().PRESETS.manual;
    const job = { mint: mint, sym: pre.symbol || mint.slice(0, 4), t: t, name: t.name, deferred: true, market: { dataConflict: t.market && t.market.dataConflict }, approved: [{ b: "manual", auth: auth, preset: preset, meta: { manual: true, category: pre.category, score: pre.score, source: "MANUAL" }, opts: { sizeUsd: usd } }] };
    const lat = this.settings.latencySec || 0;
    this.setStatus(t, "ORDER TERTUNDA", "Beli MANUAL: latensi simulasi " + lat + " dtk");
    const self = this;
    const done = new Promise(function (r) { setTimeout(r, lat * 1000); }).then(function () { return self.executeFills(job); }).then(function (r) { return r.results[0] || { ok: false, reason: "tidak ada hasil" }; });
    this.fills.add(done); done.then(function () { self.fills.delete(done); }, function () { self.fills.delete(done); });
    return { ok: true, mint: mint, symbol: pre.symbol, usd: usd, latencySec: lat, done: done, pre: pre };
  };
  /* amount: { usd } atau { pct } (% dari kas buku Manual SAAT INI, dihitung sekali) */
  /* Batas per token buku Manual (default 10% ekuitas Manual). Persentase EKSPLISIT di keranjang (?pct=) boleh melampaui batas, dengan peringatan. */
  /* v0.5.2: harga SOL untuk konversi minimum 0,10 SOL. LIVE bila harga SOL <= 120 dtk; selain itu harga terakhir yang diketahui = ESTIMATE; tidak ada sama sekali = null (entri otomatis dilewati). */
  C.refreshSol = async function () {
    try { const q = await this.call("market", "quotes", { mints: [], withSol: true }); if (q && q.sol && q.sol.priceUsd > 0) { this.sol = q.sol; this.solLast = { priceUsd: q.sol.priceUsd, at: Date.now() }; try { localStorage.setItem("d3rs.solUsdLast", JSON.stringify(this.solLast)); } catch (e) {} } } catch (e) { /* harga SOL tidak tersedia: pakai terakhir (ESTIMATE) */ }
    this.applyMinEntries();
  };
  C.solUsdInfo = function () {
    const s = this.solLast || (this.settings.solUsdLast && this.settings.solUsdLast.priceUsd > 0 ? this.settings.solUsdLast : null);
    if (!s || !(s.priceUsd > 0)) return { priceUsd: null, label: "DATA TIDAK TERSEDIA" };
    const live = this.sol && this.sol.priceUsd > 0 && Date.now() - (this.sol.fetchedAt || s.at || 0) <= 120000;
    return { priceUsd: s.priceUsd, label: live ? "LIVE" : "ESTIMATE", at: s.at };
  };
  C.minEntryUsdFor = function (book) {
    if (book === "manual") return 0;
    if (book === "extreme") return Number(this.settings.minEntryExtremeUsd) || 0;
    const sol = Number(this.settings.minEntrySol) || 0, px = this.solUsdInfo().priceUsd;
    return px ? sol * px : null;   // null = harga SOL tidak diketahui
  };
  C.applyMinEntries = function () {
    const self = this;
    this.books().forEach(function (b) { const e = self.engines[b]; if (!e) return; const m = self.minEntryUsdFor(b); e.params.minEntryUsd = m == null ? 0 : m; e.params.minEntryUnknown = m == null; });
  };
  C.manualCapUsd = function () { return this.poolEquity() * (this.settings.maxPerTokenManualPct || 10) / 100; };
  C.manualBuy = async function (mint, amount, opts) {
    const eng = this.engines.manual, cash = eng.cash();
    const usd = amount && amount.usd > 0 ? Number(amount.usd) : amount && amount.pct > 0 ? cash * Number(amount.pct) / 100 : 0;
    if (!(usd >= 1)) return { ok: false, reasons: ["jumlah tidak sah (minimal $1)"] };
    if (usd > cash + 1e-9) return { ok: false, reasons: ["kas Manual tidak cukup ($" + cash.toFixed(2) + ")"] };
    const cap = this.manualCapUsd();
    if (usd > cap + 1e-9 && !(opts && opts.allowOver)) return { ok: false, reasons: ["BATAS PER TOKEN (Manual): $" + usd.toFixed(2) + " > " + (this.settings.maxPerTokenManualPct || 10) + "% ekuitas Manual ($" + cap.toFixed(2) + "). Kecilkan jumlah (keranjang dengan pct eksplisit tetap boleh, dengan peringatan)."] };
    const o = await this.manualOrder(mint, usd);
    if (!o.ok) return o;
    const r = await o.done;
    return Object.assign({ mint: mint, symbol: o.symbol, usd: usd }, r, { reasons: r.ok ? [] : [r.reason] });
  };
  /* v0.5.2: tiap token diproses MANDIRI (paralel). Satu token macet tidak menahan yang lain; tiap token punya batas waktu sendiri. hooks.onToken(mint, stage, data) untuk UI (countdown latensi / hasil). */
  C.basketBuy = async function (mints, pct, hooks) {
    hooks = hooks || {};
    const eng = this.engines.manual, cash0 = eng.cash(), usd = cash0 * Number(pct) / 100;
    const list = Array.from(new Set(mints.map(function (m) { return String(m).trim(); }).filter(Boolean)));
    const self = this, preMs = this.settings.precheckTimeoutMs || 25000, lat = this.settings.latencySec || 0;
    const perToken = async function (mint) {
      const say = function (stage, data) { try { hooks.onToken && hooks.onToken(mint, stage, data); } catch (e) {} };
      say("precheck");
      let o;
      try { o = await withTimeout(self.manualOrder(mint, usd), preMs + 8000, function () { return { __timeout: true }; }); }
      catch (e) { o = { ok: false, mint: mint, reasons: ["gagal: " + e.message] }; }
      if (o && o.__timeout) { const rs = self.riskStatus(); o = { ok: false, mint: mint, timeout: true, reasons: ["DATA TIDAK TERSEDIA: pra-cek/tiket melebihi " + Math.round((preMs + 8000) / 1000) + " dtk" + (rs.ready ? "" : "; Risk Guard TIDAK TERSEDIA" + (rs.error ? ": " + rs.error : "")) + " — tidak dibeli"] }; }
      if (!o.ok) { const r = { mint: mint, symbol: o.symbol, ok: false, reasons: o.reasons }; say("done", r); return r; }
      say("latency", { until: Date.now() + (o.latencySec || 0) * 1000 });
      let r;
      try { r = await withTimeout(o.done, ((o.latencySec || 0) + 15) * 1000, function () { return { __timeout: true }; }); }
      catch (e) { r = { ok: false, reason: "fill gagal: " + e.message }; }
      if (r && r.__timeout) r = { ok: false, reason: "fill tidak selesai dalam " + ((o.latencySec || 0) + 15) + " dtk (batas waktu) — hasil tidak diketahui, cek Posisi" };
      const out = Object.assign({ mint: mint, symbol: o.symbol, usd: usd }, r, { reasons: r.ok ? [] : [r.reason] });
      say("done", out); return out;
    };
    const out = await Promise.all(list.map(perToken));
    const cap = this.manualCapUsd(), over = usd > cap + 1e-9;
    return { pct: Number(pct), usdEach: usd, cash0: cash0, results: out, capUsd: cap, overCap: over, warn: over ? "PERINGATAN: " + Number(pct) + "% per token ($" + usd.toFixed(2) + ") melebihi batas wajar per token Manual (" + (this.settings.maxPerTokenManualPct || 10) + "% = $" + cap.toFixed(2) + "). Diizinkan karena persentase eksplisit di tautan." : null };
  };
  /* Keluar (v0.5.2, QA B2/B5): dijadwalkan dengan LATENSI yang sama seperti entri dan diisi pada kuotasi SEGAR (gap-through). Tidak butuh tiket Risk Guard (Risk Guard hanya menjaga entri). RUGGED diisi segera (tidak ada kuotasi yang layak ditunggu). Tidak memblokir loop mark. */
  C.sell = async function (mint, reason, quote, book, fraction, tiers, o) {
    o = o || {}; book = book || this.books()[0];
    this.pendingExits = this.pendingExits || new Map();
    const key = book + ":" + mint;
    if (this.pendingExits.has(key)) return { ok: true, pending: true, dup: true };
    const lat = this.settings.latencySec || 0, rug = !!(quote && quote.rugged) || /^RUGGED/.test(String(reason || ""));
    if (!(lat > 0) || rug || o.immediate) return this.executeExit(mint, reason, quote, book, fraction, tiers, false);
    this.pendingExits.set(key, { at: Date.now(), reason: reason });
    const t = this.tokens.get(mint); this.log("info", "engine", "ORDER JUAL TERTUNDA [" + book + "] " + ((t && t.symbol) || mint.slice(0, 4)) + " (" + reason + "): latensi simulasi " + lat + " dtk, fill pada kuotasi segar");
    const self = this, rm = function () { self.pendingExits.delete(key); };
    const done = new Promise(function (r) { setTimeout(r, lat * 1000); }).then(function () { return self.executeExit(mint, reason, null, book, fraction, tiers, true); }).then(function (r) { rm(); return r; }, function (e) { rm(); throw e; });
    this.fills.add(done); const fin = function () { self.fills.delete(done); }; done.then(fin, fin);
    return { ok: true, pending: true, latencySec: lat, done: done };
  };
  C.executeExit = async function (mint, reason, quote, book, fraction, tiers, delayed) {
    book = book || this.books()[0];
    const eng = this.engines[book], preset = PR().PRESETS[book];
    const t = this.tokens.get(mint) || { mint: mint, symbol: "?" };
    if (!eng.state.positions[mint]) return { ok: false, reason: "tidak ada posisi" };
    const pos0 = eng.state.positions[mint];
    if (delayed && !(quote && quote.rugged)) {   // fill keluar = kuotasi SEGAR setelah latensi (gap-through: harga nyata saat itu, bukan harga pemicu)
      const fq = await this.freshQuote(mint);
      if (!fq || !(fq.priceUsd > 0)) { this.log("warn", "engine", "Jual " + (t.symbol || mint) + " [" + book + "] batal: kuotasi segar tidak tersedia; dicoba lagi di mark berikutnya"); return { ok: false, reason: "kuotasi segar tidak tersedia", retry: true }; }
      if (pos0.priceSource && fq.source && fq.source !== pos0.priceSource && pos0.lastPrice > 0 && Math.abs(fq.priceUsd / pos0.lastPrice - 1) * 100 > eng.params.maxSourceGapPct) { this.log("warn", "engine", "Jual " + (t.symbol || mint) + " ditunda: SUMBER HARGA BERBEDA (" + fq.source + " vs " + pos0.priceSource + ")"); return { ok: false, reason: "sumber harga berbeda", retry: true }; }
      quote = fq;
    } else if (!quote) {
      const q = await this.call("market", "quotes", { mints: [mint] });
      this.track(q.fetch); quote = q.quotes[mint];
      if (!quote) { this.log("warn", "engine", "Tidak bisa menutup " + (t.symbol || mint) + ": harga tidak tersedia"); return { ok: false, reason: "harga tidak tersedia" }; }
    }
    const fr = fraction == null ? 1 : fraction;
    this.setStep("risk", (t.symbol || "?") + " [" + preset.name + "]: order JUAL (" + reason + ")", "run");
    const res = await eng.exit({ mint: mint, priceUsd: quote.priceUsd, liquidityUsd: quote.liquidityUsd, rugged: quote.rugged }, reason, fr, tiers);
    const auth = { ticket: { id: "exit" } };
    if (res.ok && res.partial) {
      this.setStep("risk", (t.symbol || "?") + " [" + preset.name + "]: jual sebagian selesai (" + reason + ")", "done");
      this.log("trade", "engine", "PAPER SELL SEBAGIAN [" + preset.name + "] " + (res.position.symbol) + " " + reason + " P/L bagian $" + res.pnlUsd.toFixed(2), { book: book, partial: true, exit: true });
      this.emit("trade", { side: "PARTIAL", book: book, symbol: res.position.symbol, mint: mint, pnlUsd: res.pnlUsd, reason: reason });
      await this.persist();
    } else if (res.ok) {
      const tcn = this.ticketCounts[book] || (this.ticketCounts[book] = { open: 0, close: 0 }); tcn.close++;   // keluar tanpa tiket: hitung penutupan penuh untuk verifikasi jumlah trade
      await D3DB.put(TRADE_STORE[book], res.trade);
      this.setStep("risk", (t.symbol || "?") + " [" + preset.name + "]: PAPER SELL selesai (" + reason + ")", "done");
      if (this.tokens.has(mint)) {
        if (this.heldBy(mint).length) this.setStatus(t, "HOLDING (SIMULATED)", "Ditutup di buku " + preset.name + " (" + reason + "); masih dipegang buku lain");
        else this.setStatus(t, "PAPER SELL", reason + " [" + preset.name + "]: " + (res.trade.pnlUsd >= 0 ? "+" : "") + res.trade.pnlUsd.toFixed(2) + " USD (" + res.trade.pnlPct.toFixed(1) + "%)");
      }
      this.log("trade", "engine", "PAPER SELL [" + preset.name + "] " + res.trade.symbol + " " + reason + " P/L $" + res.trade.pnlUsd.toFixed(2), { book: book, trade: res.trade });
      this.emit("trade", { side: "SELL", book: book, symbol: res.trade.symbol, mint: mint, trade: res.trade });
      await this.persist();
      if (!this.busy) await this.runReport();
    } else this.log("warn", "engine", (res.failed ? "Paper sell GAGAL (model tx gagal) [" : "Paper sell ditolak [") + preset.name + "]: " + res.reason);
    this.emit("state");
    return res;
  };
  C.runReport = async function () {
    this.setStep("report", "Menyusun ringkasan kinerja", "run");
    try {
      const r = await this.analyzeAgent("report", { stats: this.engine.stats(), trades: this.engine.state.closed.slice(-200), decisions: this.decisions() });
      this.lastReport = r;
      this.setStep("report", r.lines[0], "done");
    } catch (e) { this.setStep("report", "Gagal: " + e.message, "fail"); }
  };
  C.resetPortfolio = async function () {
    const self = this;
    this.books().forEach(function (b) { self.engines[b].reset(self.settings.startBalance); });
    for (const b of this.books()) await D3DB.clear(TRADE_STORE[b]);
    this.ticketCounts = {};
    this.tokens.forEach(function (t) { if (t.status === "HOLDING (SIMULATED)" || t.status === "PAPER BUY") self.setStatus(t, "SKIPPED", "Portofolio simulasi direset"); });
    await this.persist();
    this.log("info", "core", "Semua buku simulasi (6 profil + Manual + Control) direset ke $" + this.settings.startBalance);
    this.emit("state");
  };
  C.compare = function () {
    const self = this, solUsd = this.sol && this.sol.priceUsd || null;
    const list = this.books().map(function (b) {
      const preset = PR().PRESETS[b], eng = self.engines[b], m = root.D3M.compute(eng.state, solUsd), tc = self.ticketCounts[b] || { open: 0, close: 0 };
      m.countLabel = m.trades === tc.close ? "VERIFIED" : "ESTIMATE";   // jumlah trade dicocokkan dengan catatan tiket SELL (sumber kedua)
      m.ticketCloses = tc.close;
      return { id: b, name: preset.name, label: preset.label, m: m, screen: eng.state.screen, equity: eng.equity(), params: eng.params };
    });
    return { list: list, leader: root.D3M.leader(list), solUsd: solUsd };
  };
  C.exportReport = async function () {
    const self = this;
    const st = this.engine.stats();
    const chain = await D3DB.verifyChain();
    const rep = {
      app: "D3RS", version: VERSION, mode: "PAPER (SIMULASI) - tidak ada wallet, tidak ada transaksi nyata", generatedAt: new Date().toISOString(),
      disclaimer: "Hasil simulasi. Bukan saran keuangan. Biaya & slippage = ESTIMATE.",
      configHash: this.configHash, riskKeyId: this.riskKeyId, logChain: chain,
      params: this.engine.params, stats: st, openPositions: this.engine.state.positions, trades: this.engine.state.closed,
      books: this.books().map(function (b) { const e = self.engines[b]; return { id: b, preset: PR().PRESETS[b], params: e.params, stats: e.stats(), openPositions: e.state.positions, trades: e.state.closed, screen: e.state.screen }; }),
      comparison: this.compare(),
      decisions: this.decisions(), providers: this.providers, lastReport: this.lastReport,
      tokens: Array.from(this.tokens.values()).map(function (t) { return { mint: t.mint, symbol: t.symbol, status: t.status, why: t.why, score: t.score ? t.score.total : null, coverage: t.score ? t.score.coverage : null }; }),
    };
    const head = ["book", "closedAt", "symbol", "mint", "costUsd", "proceedsUsd", "pnlUsd", "pnlPct", "feesUsd", "reason", "openTicket", "closeTicket"];
    const allTrades = [].concat.apply([], this.books().map(function (b) { return self.engines[b].state.closed.map(function (t) { return Object.assign({ book: b }, t); }); })).sort(function (x, y) { return x.closedAt - y.closedAt; });
    const csv = [head.join(",")].concat(allTrades.map(function (t) {
      return head.map(function (k) { let v = k === "closedAt" ? new Date(t[k]).toISOString() : t[k]; if (typeof v === "number") v = v.toFixed(6); return '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"'; }).join(",");
    })).join("\n");
    return { json: JSON.stringify(rep, null, 2), csv: csv };
  };
  /* AI Consensus: agregasi DETERMINISTIK dari laporan agen (bukan LLM, bukan prediksi). Label ESTIMATE. Agen tanpa data abstain (UNKNOWN). Veto Risk Guard selalu menang. */
  C.consensus = function (mint) {
    const t = this.tokens.get(mint); if (!t) return null;
    const votes = [], cat = t.category, m = t.market, r = t.risk, d = t.debate, sm = t.smart;
    votes.push(!m || m.liquidityUsd == null ? { agent: "Market Analyst", vote: "ABSTAIN", why: "data pasar " + (m && m.unavailableReason ? "tidak tersedia: " + m.unavailableReason : "belum ada") }
      : { agent: "Market Analyst", vote: cat === "EXTREME OPPORTUNITY" || cat === "MOMENTUM" ? "BULL" : cat === "AVOID" ? "BEAR" : "NEUTRAL", why: "kategori " + (cat || "UNKNOWN") });
    votes.push(!sm || (sm.holderCount == null && sm.topNonPoolPct == null) ? { agent: "Smart Money", vote: "ABSTAIN", why: "UNKNOWN (smart money tidak tersambung)" } : { agent: "Smart Money", vote: sm.insiderPct != null && sm.insiderPct > 25 ? "BEAR" : "NEUTRAL", why: "distribusi holder saja; sinyal smart money tetap UNKNOWN" });
    votes.push(!r ? { agent: "Risk Guard", vote: "ABSTAIN", why: "belum dianalisis" } : r.veto ? { agent: "Risk Guard", vote: "VETO", why: (r.reasons || []).map(function (x) { return x.rule; }).join(", ") || "veto" } : { agent: "Risk Guard", vote: "PASS", why: "lolos aturan R1–R12 (bukan jaminan aman)" });
    votes.push(!d ? { agent: "Debate", vote: "ABSTAIN", why: "belum ada" } : { agent: "Debate", vote: d.downgrade ? "BEAR" : "NEUTRAL", why: d.verdict });
    const veto = votes.some(function (v) { return v.vote === "VETO"; }), bull = votes.filter(function (v) { return v.vote === "BULL"; }).length, bear = votes.filter(function (v) { return v.vote === "BEAR"; }).length, act = votes.filter(function (v) { return v.vote !== "ABSTAIN"; }).length;
    const verdict = veto ? "DITOLAK (veto Risk Guard)" : act < 2 ? "TIDAK CUKUP DATA" : bear > 0 && bear >= bull ? "TIDAK SETUJU" : bull > 0 && bear === 0 ? "SETUJU (untuk simulasi)" : "NETRAL";
    return { mint: mint, verdict: verdict, votes: votes, label: "ESTIMATE", note: "Agregasi aturan deterministik atas laporan agen. Bukan model AI, bukan prediksi harga, bukan saran keuangan.", at: t.analyzedAt || null };
  };
  /* Candlestick harga token: OHLCV GeckoTerminal (pool dari analisis). LIVE hanya bila fetch sukses; selain itu DATA UNAVAILABLE + alasan. Cache 60 dtk, tanpa polling. */
  C.ohlcv = async function (mint) {
    const t = this.tokens.get(mint), pair = t && (t.market && t.market.pairAddress || t.pool);
    if (!this.ohlcvCache) this.ohlcvCache = new Map();
    const hit = this.ohlcvCache.get(mint); if (hit && Date.now() - hit.at < 60000) return hit.res;
    let res;
    if (!pair || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(pair)) res = { ok: false, state: "DATA UNAVAILABLE", reason: "alamat pool tidak diketahui (token belum punya pair di DEX)", at: Date.now() };
    else {
      const self = this; let err = null, cs = [], agg = null;
      for (const q of [{ tf: "minute", a: 5, lim: 60 }, { tf: "minute", a: 1, lim: 60 }]) {
        const r = await D3N.get("geckoterminal", "/api/v2/networks/solana/pools/" + pair + "/ohlcv/" + q.tf + "?aggregate=" + q.a + "&limit=" + q.lim + "&currency=usd");
        self.track([D3N.logEntry(r)]);
        if (!r.ok) { err = r.error || ("HTTP " + r.status); break; }
        const list = r.data && r.data.data && r.data.data.attributes && r.data.data.attributes.ohlcv_list;
        cs = (Array.isArray(list) ? list : []).filter(function (x) { return Array.isArray(x) && x.length >= 5 && x.slice(0, 5).every(function (v) { return typeof v === "number" && isFinite(v); }) && x[2] >= x[3]; })
          .map(function (x) { return { t: x[0] * 1000, o: x[1], h: x[2], l: x[3], c: x[4], v: x[5] }; }).sort(function (a2, b2) { return a2.t - b2.t; });
        agg = q.a; if (cs.length >= 6) break;
      }
      res = cs.length >= 2 ? { ok: true, state: "LIVE", candles: cs, aggMin: agg, source: "GeckoTerminal OHLCV", at: Date.now() } : { ok: false, state: "DATA UNAVAILABLE", reason: err || "GeckoTerminal belum punya candle untuk pool ini (" + cs.length + ")", at: Date.now() };
    }
    this.ohlcvCache.set(mint, { at: Date.now(), res: res });
    if (this.ohlcvCache.size > 40) this.ohlcvCache.delete(this.ohlcvCache.keys().next().value);
    return res;
  };
  C.rank = function (kind, n) {
    const arr = Array.from(this.tokens.values()).filter(function (t) { return t.market && t.analyzedAt && t.category !== "AVOID"; });
    if (kind === "extreme") return arr.filter(function (t) { return PR().extremeCandidate(t); }).sort(function (a, b) { return (b.score && b.score.total || 0) - (a.score && a.score.total || 0); }).slice(0, n || 20);
    return arr.filter(function (t) { return t.market.priceChange && t.market.priceChange.h1 != null; }).sort(function (a, b) { return b.market.priceChange.h1 - a.market.priceChange.h1; }).slice(0, n || 20);
  };
  /* ===================== Independensi A1-A8 (browser, PAPER) ===================== */
  const I = function () { return root.D3I; };
  C.initIndependence = async function () {
    const self = this;
    (await D3DB.all("audit_events")).forEach(function (e) { const h = self.heads[e.agent_id]; if (!h || e.seq > h.seq) self.heads[e.agent_id] = { seq: e.seq, hash: e.hash }; });
    this.keyRegistry = await D3DB.all("agent_keys"); this.revoked = await D3DB.all("revocations");
    this.anchors = (await D3DB.all("audit_anchors")).sort(function (a, b) { return a.at - b.at; });
    this.anchors.forEach(function (a) { const h = self.heads[a.agent]; if (!h || a.lastSeq > h.seq) self.heads[a.agent] = { seq: a.lastSeq, hash: a.lastHash }; });   // arsip sudah ditulis tapi event 'reanchor' belum: lanjut dari ekor arsip
    this.reanchored = [];
    await this.recoverKnownGaps();
    this.cfgHistory = (await D3DB.all("config_history")).sort(function (a, b) { return a.ver - b.ver; });
    try { const h = JSON.parse(localStorage.getItem(HKEY) || "null"); if (h && h.reason) this.halt = h; } catch (e) { /* abaikan */ }
    try { this.stopped = JSON.parse(localStorage.getItem(STKEY) || "{}") || {}; } catch (e) { this.stopped = {}; }
    const last = await D3DB.get("selftests", "latest"); if (last && last.data) this.indep = last.data;
    this.sessionStarted = true;
    await this.approveConfig("sesi dimulai", true);
    const ids = Object.keys(this.workers).filter(function (n) { return n !== "risk" || self.risk.ready; }).map(function (n) { return self.identify(n); });
    await Promise.race([Promise.all(ids), new Promise(function (r) { setTimeout(r, 1500); })]);
    if (this.reanchored.length || this.anchors.some(function (a) { return !a.eventId; })) { await Promise.all(ids); await this.finishReanchors(); }
  };
  /* ---------- v0.5.4: RE-ANCHOR (pemulihan jujur untuk rantai yang putus karena bug balasan hilang v0.5.3) ----------
     Hanya bila SEMUA temuan pada agen itu berupa 'urutan loncat' maju; isi/tanda tangan/kunci/waktu/prev_hash sah. Risk Guard TIDAK pernah di-re-anchor otomatis.
     Langkah: (1) tulis jangkar 'pending' + salinan arsip; (2) pindahkan event lama ke audit_archive; (3) worker menandatangani event 'reanchor' yang menyambung ke ekor arsip.
     Posisi, ledger, dan tiket tidak disentuh. Tidak ada event yang dibuang tanpa jejak: celah dicatat dengan jumlah event yang hilang. */
  const REANCHOR_AGENTS = ["market", "scout", "smartmoney", "debate", "report"];
  C.recoverKnownGaps = async function () {
    const events = await D3DB.all("audit_events"); if (!events.length) return [];
    const found = await root.D3I.scanKnownGap(events, this.keyRegistry, this.revoked, this.anchors, REANCHOR_AGENTS), self = this, done = [];
    const skipped = (await root.D3I.scanKnownGap(events, this.keyRegistry, this.revoked, this.anchors, null)).filter(function (x) { return REANCHOR_AGENTS.indexOf(x.agent) < 0 || !x.eligible; });
    skipped.forEach(function (x) { self.log("warn", "core", "Rantai audit " + x.agent + " putus tetapi BUKAN kasus bug yang dikenal (" + x.breaks.join(" | ").slice(0, 160) + "): TIDAK di-re-anchor otomatis"); });
    for (const f of found.filter(function (x) { return x.eligible; })) {
      const list = events.filter(function (e) { return e.agent_id === f.agent; }).sort(function (a, b) { return a.seq - b.seq; });
      const anchor = { id: f.agent + ":" + Date.now(), agent: f.agent, at: Date.now(), version: VERSION, seg: this.anchors.filter(function (a) { return a.agent === f.agent; }).length + 1,
        cause: "BUG_V053_BALASAN_HILANG", causeNote: "Event audit yang sudah ditandatangani worker tidak tercatat karena balasan datang setelah call timeout / tab suspend (v0.5.3). Tidak ada bukti perubahan isi atau tanda tangan; penyebab tidak bisa dibuktikan secara kriptografis, hanya konsisten dengan bug ini.",
        gaps: f.gaps, missingTotal: f.missingTotal, archivedCount: list.length, firstSeq: f.firstSeq, lastSeq: f.lastSeq, lastHash: f.lastHash, archiveDigest: await root.D3I.archiveDigest(list), eventId: null, status: "pending" };
      await D3DB.put("audit_anchors", anchor);
      for (const e of list) await D3DB.put("audit_archive", Object.assign({}, e, { anchorId: anchor.id }));
      const cnt = (await D3DB.all("audit_archive")).filter(function (e) { return e.anchorId === anchor.id; }).length;
      if (cnt !== list.length) { this.log("error", "core", "Re-anchor " + f.agent + " DIBATALKAN: salinan arsip tidak lengkap (" + cnt + "/" + list.length + ")"); await D3DB.del("audit_anchors", anchor.id); continue; }
      for (const e of list) await D3DB.del("audit_events", e.id);
      this.heads[f.agent] = { seq: f.lastSeq, hash: f.lastHash }; this.anchors.push(anchor); done.push(anchor); this.reanchored.push(anchor);
      this.log("warn", "core", "RE-ANCHOR " + f.agent + ": " + list.length + " event diarsipkan, celah " + f.gaps.map(function (g) { return g.from + "→" + g.to; }).join(", ") + " (" + f.missingTotal + " event hilang) dicatat; segmen baru dimulai");
    }
    return done;
  };
  C.finishReanchors = async function () {
    const self = this;
    for (const a of this.anchors.filter(function (x) { return !x.eventId && x.status === "pending"; })) {
      try {
        const r = await this.call(a.agent, "reanchor", { anchorId: a.id, agent: a.agent, cause: a.cause, gaps: a.gaps, missingTotal: a.missingTotal, archivedCount: a.archivedCount, firstSeq: a.firstSeq, lastSeq: a.lastSeq, lastHash: a.lastHash, archiveDigest: a.archiveDigest, version: VERSION }, 10000);
        const ev = r && r.audit; if (!ev || ev.seq !== a.lastSeq + 1 || ev.prev_hash !== a.lastHash) throw new Error("event reanchor tidak menyambung ke ekor arsip");
        a.eventId = ev.event_id; a.status = "done"; a.doneAt = Date.now(); await D3DB.put("audit_anchors", a);
        this.log("warn", a.agent, "Event RE-ANCHOR bertanda tangan tercatat (seq " + ev.seq + "), tersambung ke arsip seq " + a.lastSeq);
      } catch (e) { this.log("error", a.agent, "Event re-anchor gagal: " + e.message + " (dicoba lagi saat muat berikutnya)"); }
    }
    await this.flushAudit();
    if (!this.reanchored.length && !this.anchors.some(function (x) { return x.status === "done" && x.doneAt && Date.now() - x.doneAt < 60000; })) return;
    const r = await this.runIndependence("re-anchor");
    /* Halt kritis yang disebabkan A6 (rantai putus) dicabut HANYA bila self-test ulang lulus semua kriteria; kegagalan lain tetap menahan trading. */
    const noFail = !!(r && r.items && r.items.every(function (x) { return x.status !== "FAIL"; }));
    if (noFail && this.halt && this.halt.mode === "CRITICAL" && /Self-test independensi GAGAL/.test(this.halt.reason) && /A6 \(/.test(this.halt.reason)) {
      this.log("warn", "core", "Halt kritis akibat rantai audit dicabut: self-test ulang setelah re-anchor lulus semua kriteria. Halt sebelumnya: " + this.halt.reason.slice(0, 140));
      this.halt = null; try { localStorage.removeItem(HKEY); } catch (e) { /* abaikan */ } this.emit("state");
    }
  };
  C.archiveStatus = async function () {
    const out = [], arch = (this.anchors || []).length ? await D3DB.all("audit_archive") : [];
    for (const a of this.anchors || []) { const list = arch.filter(function (e) { return e.anchorId === a.id; }); out.push({ id: a.id, count: list.length, expected: a.archivedCount, digestOk: (await root.D3I.archiveDigest(list)) === a.archiveDigest }); }
    return out;
  };
  C.identify = async function (name) {
    try { const r = await this.call(name, "identity", { sessionId: this.sessionId, head: this.heads[name] || null, configHash: this.curCfgHash }, 8000); this.identified = this.identified || {}; this.identified[name] = true; this.keyRegistry.push(r.key); await D3DB.put("agent_keys", Object.assign({ id: r.key.kid }, r.key)); return r; }
    catch (e) { this.log("warn", name, "Identitas kunci audit gagal: " + e.message); return null; }
  };
  /* v0.5.4: pencatatan event audit TAHAN balasan hilang. Event diterima berurutan per agen (seq = ekor + 1); duplikat diabaikan; event yang melompat ditahan
     lalu celahnya diambil dari cincin worker (audit_since). Bila celah memang tidak bisa diisi (cincin terlewati), event tetap disimpan APA ADANYA sehingga A6 jujur menandai putus. */
  C.recordAudit = function (ev, ms) {
    if (!ev || !ev.event_id) return;
    if (ms != null) this.lat.rec("audit_event_sign_live", ms);
    this.acceptAudit(ev);
  };
  C.acceptAudit = function (ev, force) {
    const a = ev.agent_id, h = this.heads[a] || { seq: 0, hash: "0" }; this.auditHold = this.auditHold || {};
    if (ev.seq <= h.seq) return false;   // duplikat / sudah tercatat
    if (ev.seq > h.seq + 1 && !force) { const hold = this.auditHold[a] || (this.auditHold[a] = {}); hold[ev.seq] = ev; const ks = Object.keys(hold); if (ks.length > 300) delete hold[ks[0]]; this.syncAudit(a).catch(function () {}); return false; }
    this.heads[a] = { seq: ev.seq, hash: ev.hash }; this.persistAudit(ev);
    const hold = this.auditHold[a];
    if (hold) { delete hold[ev.seq]; let nx; while ((nx = hold[this.heads[a].seq + 1])) { delete hold[nx.seq]; this.heads[a] = { seq: nx.seq, hash: nx.hash }; this.persistAudit(nx); } Object.keys(hold).forEach(function (k) { if (Number(k) <= this.heads[a].seq) delete hold[k]; }, this); }
    return true;
  };
  C.persistAudit = function (ev) {
    const self = this, id = ev.agent_id + ":" + String(ev.seq).padStart(9, "0") + ":" + ev.event_id.slice(0, 8), rec = Object.assign({ id: id }, ev);
    this.auditUnsaved = this.auditUnsaved || {};
    const p = (async function () {
      for (let i = 0; i < 3; i++) { try { await D3DB.put("audit_events", rec); delete self.auditUnsaved[id]; return true; } catch (e) { await new Promise(function (r) { setTimeout(r, 120 * (i + 1)); }); } }
      self.auditUnsaved[id] = rec; self.log("error", "core", "Event audit " + ev.agent_id + "#" + ev.seq + " GAGAL disimpan ke IndexedDB (3x); ditahan di memori dan dicoba lagi");
      return false;
    })();
    this.auditWrites.push(p); if (this.auditWrites.length > 400) this.auditWrites.splice(0, 200);
    return p;
  };
  C.flushAudit = async function () {
    const self = this; await Promise.all(this.auditWrites.splice(0));
    const ids = Object.keys(this.auditUnsaved || {});
    for (const id of ids) { try { await D3DB.put("audit_events", this.auditUnsaved[id]); delete this.auditUnsaved[id]; } catch (e) { /* tetap di memori */ } }
  };
  C.syncAudit = function (name) {
    const self = this; this.auditSync = this.auditSync || {};
    const run = (this.auditSync[name] || Promise.resolve()).then(async function () {
      const w = self.workers[name]; if (!w || w._failed || !self.identified || !self.identified[name]) return 0;
      const after = (self.heads[name] && self.heads[name].seq) || 0;
      const r = await self.call(name, "audit_since", { after: after }, 8000); let n = 0;
      (r && r.events || []).forEach(function (ev) { if (self.acceptAudit(ev)) n++; });
      const hold = self.auditHold && self.auditHold[name];
      if (hold && Object.keys(hold).length) { const cur = (self.heads[name] && self.heads[name].seq) || 0, rest = Object.keys(hold).map(Number).filter(function (k) { return k > cur; }).sort(function (x, y) { return x - y; });
        if (rest.length) { self.log("warn", name, "Celah audit seq " + (cur + 1) + "–" + (rest[0] - 1) + " tidak bisa diisi dari worker (cincin terlewati); disimpan apa adanya, A6 akan menandai"); rest.forEach(function (k) { self.acceptAudit(hold[k], true); }); } }
      if (n) self.log("info", name, "Sinkron audit: " + n + " event yang balasannya terlewat diambil dari worker (rantai tetap berurutan)");
      return n;
    });
    this.auditSync[name] = run.catch(function () { return 0; });
    return run;
  };
  C.syncAuditAll = function () { const self = this; return Promise.all(Object.keys(this.workers).map(function (n) { return self.syncAudit(n).catch(function () { return 0; }); })); };
  C.rotateKey = async function (name, revoke) {
    const r = await this.call(name, "rotate", null, 8000);
    this.recordAudit(r.event); this.keyRegistry.push(r.key); await D3DB.put("agent_keys", Object.assign({ id: r.key.kid }, r.key));
    if (revoke) { const rv = { id: r.from, kid: r.from, at: r.event.ts + 1, reason: "dicabut pengguna", by: "user" }; this.revoked.push(rv); await D3DB.put("revocations", rv); }
    this.log("info", name, "Kunci audit " + (revoke ? "DICABUT dan diganti" : "dirotasi") + ": " + r.from + " -> " + r.key.kid);
    this.emit("state"); return r;
  };
  /* A7: konfigurasi efektif = versi + hash sumber + semua pengaturan + parameter tiap buku. chartMode (hanya tampilan) dikecualikan. */
  C.effectiveConfig = function () {
    const s = JSON.parse(JSON.stringify(this.settings)); delete s.chartMode; delete s.solUsdLast; const eng = {}, self = this;
    this.books().forEach(function (b) { const p = JSON.parse(JSON.stringify(self.engines[b].params)); delete p.startBalance; delete p.minEntryUsd; delete p.minEntryUnknown; eng[b] = p; });   // v0.5.2: minimum entri diturunkan dari pengaturan + harga SOL (berubah tiap menit), bukan perubahan konfigurasi diam-diam
    return { version: VERSION, src: this.srcHash, settings: s, engines: eng };
  };
  C.approveConfig = async function (by, boot) {
    const cfg = this.effectiveConfig(), sid = this.sessionId + "." + (this.sessionSeq = (this.sessionSeq || 0) + 1), snap = await root.D3I.snapshot(sid, cfg, by), self = this;
    if (!this.cfgHistory.some(function (h) { return h.hash === snap.hash; })) { const h = { id: snap.hash, hash: snap.hash, ver: this.cfgHistory.length + 1, at: Date.now(), approvedBy: by, config: JSON.parse(JSON.stringify(cfg)) }; this.cfgHistory.push(h); await D3DB.put("config_history", h); }
    this.session = { snap: snap, valid: true, invalidReason: null, startedAt: snap.at, approvedBy: by };
    await D3DB.put("sessions", { id: sid, sid: sid, hash: snap.hash, at: snap.at, approvedBy: by, version: VERSION });
    this.curCfgHash = snap.hash; this.configHash = snap.hash;
    Object.keys(this.workers).forEach(function (n) { self.call(n, "config", { configHash: snap.hash }, 4000).catch(function () {}); });
    this.log("info", "core", "Konfigurasi disetujui (" + by + "): sidik jari " + snap.hash.slice(0, 16) + ", versi riwayat " + this.cfgHistory.length + ", sesi " + sid.slice(-6));
    return snap;
  };
  C.checkConfig = async function () {
    try { await this.cfgPromise; } catch (e) { /* abaikan */ }
    if (!this.session || !this.session.valid) return false;
    const r = await root.D3I.checkConfig(this.effectiveConfig(), this.session.snap, this.cfgHistory.map(function (h) { return h.hash; }));
    this.lastCfgCheck = { at: Date.now(), state: r.state };
    if (r.ok && r.state === "SAMA") return true;
    if (r.ok) { await this.approveConfig("kembali ke versi yang pernah disetujui"); return true; }
    this.session.valid = false; this.session.invalidReason = r.reason;
    this.setHalt("CRITICAL", "Konfigurasi berubah TANPA persetujuan; sesi INVALID. " + r.reason);
    return false;
  };
  C.setHalt = function (mode, reason) {
    if (this.halt && this.halt.mode === "CRITICAL" && mode === "EMERGENCY") return;
    this.halt = { mode: mode, reason: reason, at: Date.now() };
    try { localStorage.setItem(HKEY, JSON.stringify(this.halt)); } catch (e) { /* abaikan */ }
    this.log("error", "core", (mode === "EMERGENCY" ? "PAUSE DARURAT" : "KEGAGALAN VALIDASI KRITIS") + ": " + reason + ". Keputusan/BUY baru dihentikan; posisi terbuka tidak dijual paksa.");
    this.emit("state");
  };
  C.emergencyPause = function (reason) { this.setHalt("EMERGENCY", reason || "Pause darurat oleh pengguna"); };
  C.resumeTrading = async function () {
    const was = this.halt; if (!was) return { ok: true };
    this.halt = null; try { localStorage.removeItem(HKEY); } catch (e) { /* abaikan */ }
    if (was.mode === "CRITICAL") {
      await this.approveConfig("pengguna melanjutkan setelah kegagalan kritis");
      const r = await this.runIndependence("resume");
      if (this.halt) return { ok: false, reason: this.halt.reason };
      return { ok: !!r };
    }
    this.log("info", "core", "Pause darurat dicabut oleh pengguna"); this.emit("state"); return { ok: true };
  };
  C.stopAgent = function (name, on) { if (!AGENTS[name]) return; if (on === false) delete this.stopped[name]; else this.stopped[name] = true; try { localStorage.setItem(STKEY, JSON.stringify(this.stopped)); } catch (e) { /* abaikan */ } this.log(on === false ? "info" : "warn", name, on === false ? "Agen dijalankan kembali" : "Agen DIHENTIKAN pengguna (BUY/analisis memerlukan agen ini; exit SELL Risk Guard tetap jalan)"); this.emit("state"); };
  /* Bukti live untuk self-test (dikirim ke worker). */
  C.liveInput = async function () {
    const self = this, names = Object.keys(this.workers), probes = [], heads = {};
    for (const n of names) {
      try { probes.push(await this.call(n, "probe", null, 5000)); } catch (e) { probes.push(null); }
      await this.syncAudit(n).catch(function () { return 0; });   // v0.5.4: ambil event yang balasannya terlewat SEBELUM verifikasi
      const busy = Array.from(this.calls.values()).some(function (p) { return p.name === n && p.type !== "head" && p.type !== "audit_since"; });
      if (!busy) { try { const h = await this.call(n, "head", null, 5000); if (h && h.seq) { heads[n] = { seq: h.seq, hash: h.hash }; await this.syncAudit(n).catch(function () { return 0; }); } } catch (e) { /* abaikan */ } }
    }
    await this.flushAudit();
    let events = await D3DB.all("audit_events");
    const have = {}; events.forEach(function (e) { have[e.id] = 1; }); Object.keys(this.auditUnsaved || {}).forEach(function (id) { if (!have[id]) events.push(self.auditUnsaved[id]); });   // gagal simpan: pakai salinan memori, tetap diverifikasi
    /* Verifikasi memakai awalan rantai sampai head yang dibaca worker (event yang lahir sesudahnya diverifikasi pada putaran berikutnya). Cek ekor tetap berlaku. */
    events = events.filter(function (e) { return !heads[e.agent_id] || e.seq <= heads[e.agent_id].seq; });
    const perAgent = {}; events.forEach(function (e) { perAgent[e.agent_id] = (perAgent[e.agent_id] || 0) + 1; });
    const recs = await D3DB.all("replay_inputs"), outcomes = {};
    recs.forEach(function (r) {
      const t = self.tokens.get(r.mint); r.priceNow = t && t.market && t.market.priceUsd || null;
      Object.keys(r.live.books || {}).forEach(function (b) {
        if (!r.live.books[b].opened || !self.engines[b]) return; const st = self.engines[b].state;
        const cl = (st.closed || []).find(function (x) { return x.mint === r.mint && Math.abs(x.openedAt - r.ts) < 180000; });
        if (cl) { outcomes[r.id + ":" + b] = cl.pnlPct; return; }
        const p = st.positions[r.mint]; if (p && Math.abs(p.openedAt - r.ts) < 180000 && p.costUsd > 0) outcomes[r.id + ":" + b] = (p.qty * p.lastPrice / p.costUsd - 1) * 100;
      });
    });
    const stores = ["audit_events", "commitments", "agent_keys", "config_history", "replay_inputs"];
    return { workers: probes, idb: { available: typeof indexedDB !== "undefined" || !!root.D3_MEMDB, open: true, stores: stores },
      audit: { events: events, perAgent: perAgent, keys: this.keyRegistry.slice(), revoked: this.revoked.slice(), heads: heads, anchors: (this.anchors || []).map(function (a) { return JSON.parse(JSON.stringify(a)); }), archive: await this.archiveStatus(), unsaved: Object.keys(this.auditUnsaved || {}).length },
      prov: this.recentProv.slice(-120), commits: Object.assign({}, this.commitChecks),
      config: this.session ? { live: JSON.parse(JSON.stringify(this.effectiveConfig())), snapshot: this.session.snap, approved: this.cfgHistory.map(function (h) { return h.hash; }), history: this.cfgHistory.map(function (h) { return { ver: h.ver, hash: h.hash, at: h.at, approvedBy: h.approvedBy }; }), session: { valid: this.session.valid, invalidReason: this.session.invalidReason } } : null,
      records: recs.slice(-150), outcomes: outcomes };
  };
  C.runIndependence = async function (trigger) {
    if (this.indepBusy) return null; this.indepBusy = true; this.emit("state");
    const self = this, t0 = Date.now();
    try {
      const L = await this.liveInput();
      const res = await new Promise(function (resolve, reject) {
        const w = new Worker("selftest-worker.js", { name: "selftest" }); let done = false;
        const tm = setTimeout(function () { if (!done) { done = true; try { w.terminate(); } catch (e) { /* abaikan */ } reject(new Error("self-test timeout")); } }, 120000);
        w.onmessage = function (ev) { if (done) return; done = true; clearTimeout(tm); try { w.terminate(); } catch (e) { /* abaikan */ } ev.data.ok ? resolve(ev.data.result) : reject(new Error(ev.data.error)); };
        w.onerror = function (e) { if (done) return; done = true; clearTimeout(tm); reject(new Error("worker self-test gagal dimuat: " + (e.message || "?"))); };
        w.postMessage({ id: 1, type: "run", payload: L });
      });
      const items = res.items; res.overall = this.overallOf(items); res.trigger = trigger; res.wallMs = Date.now() - t0;
      res.liveLatency = this.lat.all();
      this.indep = res; await D3DB.put("selftests", { id: "latest", data: res });
      const failed = items.filter(function (x) { return x.status === "FAIL"; });
      this.log(failed.length ? "error" : "info", "core", "Self-test independensi (" + trigger + "): " + items.map(function (x) { return x.id + "=" + x.status; }).join(" ") + " · " + res.durationMs.toFixed(0) + " ms");
      if (failed.length) this.setHalt("CRITICAL", "Self-test independensi GAGAL: " + failed.map(function (x) { return x.id + " (" + x.reason + ")"; }).join("; ").slice(0, 300));
      return res;
    } catch (e) {
      this.log("error", "core", "Self-test independensi tidak bisa dijalankan: " + e.message);
      this.indep = Object.assign({}, this.indep || {}, { error: e.message, at: Date.now(), trigger: trigger }); return null;
    } finally { this.indepBusy = false; this.emit("state"); }
  };
  /* Status keseluruhan diturunkan dari hasil tes, tidak pernah di-set manual. */
  C.overallOf = function (items) {
    const s = items.map(function (x) { return x.status; });
    return s.indexOf("FAIL") >= 0 ? "FAIL" : s.indexOf("BLOCKED") >= 0 ? "BLOCKED" : s.indexOf("PENDING") >= 0 ? "PENDING" : s.indexOf("PARTIAL") >= 0 ? "PARTIAL" : "PASS";
  };
  C.independence = function () {
    const r = this.indep, ids = ["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8"], names = { A1: "Proses terpisah", A2: "Database terpisah", A3: "Input independen + provenance", A4: "Isolasi sebelum reveal", A5: "Commit → reveal", A6: "Tanda tangan ECDSA + audit", A7: "Hash konfigurasi + sesi", A8: "Replay counterfactual" };
    const items = ids.map(function (id) { const x = r && r.items && r.items.find(function (y) { return y.id === id; }); return x || { id: id, name: names[id], status: "PENDING", passed: 0, failed: 0, skipped: 0, reason: "self-test belum berjalan", evidence: [], at: null, version: "d3i-" + root.D3I.VERSION + "/" + id, tests: [] }; });
    return { overall: r && r.items ? this.overallOf(items) : "PENDING", at: r && r.at || null, trigger: r && r.trigger || null, durationMs: r && r.durationMs || null, items: items, error: r && r.error || null, busy: this.indepBusy };
  };
  /* Uji jujur di perangkat: tiket palsu & tiket dipakai ulang harus ditolak. Tidak mengubah portofolio. */
  C.selfTest = async function () {
    const out = [];
    const fake = { v: 1, id: D3U.uuid(), issuer: "risk-guard", side: "BUY", mint: "So11111111111111111111111111111111111111112", maxUsd: 50, issuedAt: Date.now(), expiresAt: Date.now() + 60000 };
    const r1 = await this.engine.open(fake, "AAAA", { mint: fake.mint, priceUsd: 1, liquidityUsd: 1e6 });
    out.push({ test: "tiket palsu (tanda tangan acak)", accepted: r1.ok, reason: r1.reason });
    const probeMint = "11111111111111111111111111111111";
    const a = await this.call("risk", "authorize", { side: "SELL", mint: probeMint, reason: "self-test" });
    const r2 = await this.engine.close(a.ticket, a.sig, { mint: probeMint, priceUsd: 1, liquidityUsd: 1 }, "self-test");
    out.push({ test: "tiket SELL sah tanpa posisi", accepted: r2.ok, reason: r2.reason });
    const r3 = await this.engine.close(a.ticket, a.sig, { mint: probeMint, priceUsd: 1, liquidityUsd: 1 }, "self-test");
    out.push({ test: "tiket yang sama dipakai ulang", accepted: r3.ok, reason: r3.reason });
    const t2 = Object.assign({}, a.ticket, { side: "BUY", id: D3U.uuid() });
    const r4 = await this.engine.open(t2, a.sig, { mint: probeMint, priceUsd: 1, liquidityUsd: 1e6 });
    out.push({ test: "tiket diubah (SELL→BUY) dengan tanda tangan lama", accepted: r4.ok, reason: r4.reason });
    this.log("info", "core", "Self-test tiket: " + out.map(function (x) { return x.test + "=" + (x.accepted ? "DITERIMA" : "DITOLAK"); }).join("; "));
    return out;
  };
  /* Umpan pump.fun (PumpPortal): token yang hidup & kelulusan masuk antrean; dedupe per mint; tidak ada data buatan. */
  C.drainPump = function () {
    if (!this.pump) return 0;
    const self = this; let added = 0;
    this.pump.take(this.settings.pumpCreatesPerCycle == null ? 3 : this.settings.pumpCreatesPerCycle).forEach(function (r) {
      if (self.tokens.has(r.mint)) { const t0 = self.tokens.get(r.mint); if (t0.sources.indexOf("pump.fun via PumpPortal (LIVE)") < 0) t0.sources.push("pump.fun via PumpPortal (LIVE)"); if (r.graduated) { t0.pump = t0.pump || {}; t0.pump.graduated = true; } return; }
      const src = r.graduated ? "pump.fun graduation via PumpPortal (LIVE)" : "pump.fun via PumpPortal (LIVE)";
      const t = { mint: r.mint, symbol: r.symbol || r.mint.slice(0, 4) + "…", name: r.name || null, sources: [src], pool: null, dex: r.graduated ? "pumpswap" : null, firstSeen: Date.now(), status: "SCANNING", pump: { graduated: !!r.graduated, mcSol: r.mcSol || null, initialBuySol: r.initialBuySol == null ? null : r.initialBuySol, at: r.at } };
      self.tokens.set(r.mint, t); D3DB.put("tokens", t).catch(function () {}); self.queue.push(r.mint); added++;
    });
    if (added) this.log("info", "scout", "pump.fun via PumpPortal: " + added + " token masuk antrean", this.pump.status().counts);
    return added;
  };
  C.status = function () {
    return { version: VERSION, ready: this.ready, running: this.running, busy: this.busy, cycleN: this.cycleN, lastCycleAt: this.lastCycleAt, nextCycleAt: this.nextCycleAt,
      steps: this.steps, done: this.done, stats: this.engine ? this.engine.stats() : null, books: this.ready ? this.compare() : null, decisions: this.decisions(), providers: this.providers, sol: this.sol, queue: this.queue.length, pump: this.pump ? this.pump.status() : null, progress: this.progress, risk: this.risk, agents: this.agentMeta };
  };
  root.D3Core = Core;
  root.D3CORE_META = { AGENTS: AGENTS, STATUSES: STATUSES, NOT_CONNECTED: NOT_CONNECTED, VERSION: VERSION, DEFAULT_SETTINGS: DEFAULT_SETTINGS };
})(typeof self !== "undefined" ? self : globalThis);
