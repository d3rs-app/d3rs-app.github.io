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
  const VERSION = "0.4.0";
  const SKEY = "d3rs.settings.v1", RKEY = "d3rs.running";
  const DEFAULT_SETTINGS = { startBalance: 1000, cycleSec: 45, perCycle: 3, real: { maxSpendSol: 0.5, perTradeSol: 0.05, slippagePct: 3, dailyLossSol: 0.15, locked: true } };
  const STATUSES = ["SCANNING", "ANALYZING", "RUG CHECK", "WATCHLIST", "PAPER BUY", "HOLDING (SIMULATED)", "PAPER SELL", "SKIPPED", "HIGH RISK"];
  const NOT_CONNECTED = [
    { name: "Smart money indexer (Birdeye/Nansen/Helius)", why: "Butuh API key berbayar + server. Skor smart money = UNKNOWN." },
    { name: "Pump.fun API", why: "API resmi hanya untuk server; frontend API diblokir CORS." },
    
    { name: "Jupiter swap (Real Mode)", why: "Real Mode terkunci. Hanya harga (price v3) yang dipakai." },
  ];

  function Core() {
    this.ev = {}; this.workers = {}; this.calls = new Map(); this.n = 0;
    this.tokens = new Map(); this.queue = []; this.running = false; this.busy = false; this.timer = null;
    this.steps = []; this.done = []; this.providers = {}; this.ticker = {}; this.sol = null;
    this.claimed = new Set(); this.cycleN = 0; this.lastScout = 0; this.lastCycleAt = null; this.nextCycleAt = null;
    this.logs = []; this.lastReport = null; this.agentMeta = {}; this.configHash = null; this.commitChecks = { ok: 0, bad: 0 };
    this.engine = null; this.ready = false;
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
    const out = Object.assign({}, DEFAULT_SETTINGS, s);
    out.real = Object.assign({}, DEFAULT_SETTINGS.real, s.real || {}, { locked: true });
    this.settings = out;
  };
  C.saveSettings = function (patch) {
    const s = Object.assign({}, this.settings, patch || {});
    if (patch && patch.real) s.real = Object.assign({}, this.settings.real, patch.real, { locked: true });
    s.real.maxSpendSol = Math.max(0, Math.min(Number(s.real.maxSpendSol) || 0, 0.5));
    s.real.perTradeSol = Math.max(0, Math.min(Number(s.real.perTradeSol) || 0, s.real.maxSpendSol));
    s.real.slippagePct = Math.max(0.1, Math.min(Number(s.real.slippagePct) || 3, 3));
    s.real.dailyLossSol = Math.max(0, Math.min(Number(s.real.dailyLossSol) || 0, s.real.maxSpendSol));
    this.settings = s;
    localStorage.setItem(SKEY, JSON.stringify(s));
    this.log("info", "core", "Pengaturan disimpan (Real Mode tetap terkunci)", { real: s.real });
    this.emit("state");
  };
  C.spawn = function (name) {
    const self = this;
    const w = new Worker("agent-host.js", { name: name });
    w.onmessage = function (ev) {
      const m = ev.data || {}, p = self.calls.get(m.id);
      if (!p) return;
      self.calls.delete(m.id); clearTimeout(p.t);
      if (m.ok) p.res(m.result); else p.rej(new Error(m.error || "gagal"));
    };
    w.onerror = function (e) { self.log("error", name, "Worker error: " + (e.message || "?")); };
    this.workers[name] = w;
    this.agentMeta[name] = { startedAt: Date.now(), calls: 0, errors: 0, lastAt: null, state: "SIAP" };
  };
  C.call = function (name, type, payload, ms) {
    const self = this, id = ++this.n;
    const meta = this.agentMeta[name]; meta.calls++; meta.lastAt = Date.now();
    return new Promise(function (res, rej) {
      const t = setTimeout(function () { self.calls.delete(id); meta.errors++; rej(new Error(name + ": timeout")); }, ms || 90000);
      self.calls.set(id, { res: res, rej: function (e) { meta.errors++; rej(e); }, t: t });
      self.workers[name].postMessage({ id: id, type: type, payload: payload });
    });
  };
  C.commit = function (name, payload) { return this.call(name, "analyze", payload); };
  C.reveal = async function (name, c) {
    const rep = await this.call(name, "reveal", { commitId: c.commitId });
    const h = await D3U.sha256(D3U.canon(rep));
    if (h !== c.commit) { this.commitChecks.bad++; throw new Error(name + ": isi laporan tidak cocok dengan commit"); }
    this.commitChecks.ok++;
    D3DB.put("agent_reports", { rid: Date.now() + "-" + D3U.uuid(), agent: name, mint: rep.mint || null, at: Date.now(), commit: c.commit, report: rep }).catch(function () {});
    return rep;
  };
  C.analyzeAgent = async function (name, payload) { return this.reveal(name, await this.commit(name, payload)); };
  C.track = function (list) {
    const self = this;
    (list || []).forEach(function (f) {
      const p = self.providers[f.provider] || (self.providers[f.provider] = { ok: 0, err: 0 });
      p.lastAt = f.at; p.ms = f.ms; p.status = f.ok ? "CONNECTED" : f.status === 429 ? "RATE LIMITED" : "ERROR";
      if (f.ok) { p.ok++; p.lastOk = f.at; } else { p.err++; p.lastError = f.error; }
    });
    this.emit("providers");
  };
  C.setStep = function (agent, text, state) {
    const s = this.steps.find(function (x) { return x.agent === agent; });
    if (s) { s.text = text; s.state = state; s.at = Date.now(); }
    else this.steps.push({ agent: agent, text: text, state: state, at: Date.now() });
    this.agentMeta[agent] && (this.agentMeta[agent].state = state === "run" ? "BEKERJA" : state === "fail" ? "GAGAL" : "SIAP");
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
  C.persist = function () { return D3DB.put("paper_portfolio", { k: "state", state: this.engine.state, savedAt: Date.now() }); };

  C.init = async function () {
    const self = this;
    await D3DB.open();
    this.loadSettings();
    Object.keys(AGENTS).forEach(function (n) { self.spawn(n); });
    const jwk = await this.call("risk", "publicKey", null, 20000);
    const pub = await D3T.importPublic(jwk);
    this.riskKeyId = (await D3U.sha256(D3U.canon(jwk))).slice(0, 16);
    (await D3DB.all("tickets")).forEach(function (t) { self.claimed.add(t.id); });
    const saved = await D3DB.get("paper_portfolio", "state");
    this.engine = new D3PaperEngine({
      params: { startBalance: this.settings.startBalance }, publicKey: pub, state: saved ? saved.state : undefined,
      claim: function (t) { if (!t || !t.id || self.claimed.has(t.id)) return false; self.claimed.add(t.id); return true; },
      markUsed: function (t, purpose, sig) { return D3DB.put("tickets", { id: t.id, side: t.side, mint: t.mint, purpose: purpose, usedAt: Date.now(), ticket: t, sig: sig }); },
    });
    (await D3DB.all("tokens")).forEach(function (t) { self.tokens.set(t.mint, t); });
    this.tokens.forEach(function (t) {
      if (t.status === "ANALYZING" || t.status === "RUG CHECK" || t.status === "SCANNING") { t.status = "SCANNING"; self.queue.push(t.mint); }
      if (t.status === "PAPER BUY") t.status = self.engine.state.positions[t.mint] ? "HOLDING (SIMULATED)" : "SKIPPED";
    });
    const cfgSrc = await Promise.all(["scoring.js", "paper-engine.js", "agent-risk.js", "agent-market.js", "agent-smartmoney.js", "agent-scout.js", "agent-debate.js", "agent-report.js"].map(function (f) { return fetch(f).then(function (r) { return r.text(); }).catch(function () { return ""; }); }));
    this.configHash = await D3U.sha256(cfgSrc.join("\n") + D3U.canon(this.engine.params));
    this.ready = true;
    this.log("info", "core", "GROK CORE siap v" + VERSION + " (PAPER MODE). Kunci tiket Risk Guard " + this.riskKeyId, { configHash: this.configHash });
    this.emit("state");
    if (localStorage.getItem(RKEY) === "1") this.start();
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
    this.log("info", "core", this.cycleN ? "Scan dilanjutkan" : "Scan dimulai");
    this.emit("state");
    this.loop();
  };
  C.pause = function () {
    if (!this.running) return;
    this.running = false; localStorage.setItem(RKEY, "0");
    clearTimeout(this.timer); this.nextCycleAt = null;
    this.log("info", "core", "Scan dijeda (siklus yang sedang berjalan diselesaikan)");
    this.emit("state");
  };
  C.loop = async function () {
    const self = this;
    if (!this.running || this.busy) return;
    try { await this.cycle(); } catch (e) { this.log("error", "core", "Siklus gagal: " + (e.message || e)); }
    if (this.running) { this.nextCycleAt = Date.now() + this.settings.cycleSec * 1000; this.timer = setTimeout(function () { self.loop(); }, this.settings.cycleSec * 1000); }
    this.emit("state");
  };
  C.cycle = async function () {
    this.busy = true; this.cycleN++; this.lastCycleAt = Date.now();
    this.steps = [];
    this.emit("state");
    const now = Date.now(), self = this;
    try {
      if (this.queue.length < this.settings.perCycle || now - this.lastScout > 180000) {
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
          this.setStep("scout", r.candidates.length + " kandidat ditemukan, " + added + " baru masuk antrean", r.fetch.some(function (f) { return f.ok; }) ? "done" : "fail");
          this.log("info", "scout", r.candidates.length + " kandidat, " + added + " baru", { fetch: r.fetch });
        } catch (e) { this.setStep("scout", "Gagal: " + e.message, "fail"); this.log("error", "scout", e.message); }
      } else this.setStep("scout", "Antrean masih " + this.queue.length + " token, scan sumber dilewati", "done");
      this.tokens.forEach(function (t) {
        if (t.status === "WATCHLIST" && t.requeueAt && t.requeueAt <= Date.now() && (t.requeues || 0) < 1 && self.queue.indexOf(t.mint) < 0) { t.requeues = (t.requeues || 0) + 1; self.queue.unshift(t.mint); }
      });
      const pick = this.queue.splice(0, this.settings.perCycle);
      for (let i = 0; i < pick.length; i++) {
        if (!this.running && this.cycleN > 0 && i > 0) { this.queue.unshift.apply(this.queue, pick.slice(i)); break; }
        await this.analyzeToken(pick[i]);
      }
      await this.markPositions();
      if (this.cycleN % 4 === 1) await this.runReport();
      await this.persist();
    } finally { this.busy = false; this.emit("state"); }
  };
  C.pruneTokens = function () {
    const arr = Array.from(this.tokens.values()).filter(function (t) { return t.status === "SKIPPED" || t.status === "HIGH RISK"; }).sort(function (a, b) { return (a.statusAt || 0) - (b.statusAt || 0); });
    for (let i = 0; i < arr.length && this.tokens.size > 500; i++) this.tokens.delete(arr[i].mint);
  };
  C.analyzeToken = async function (mint) {
    const t = this.tokens.get(mint); if (!t) return;
    const sym = t.symbol && t.symbol !== "?" ? t.symbol : mint.slice(0, 4) + "…";
    const self = this;
    this.setStatus(t, "ANALYZING");
    this.setStep("market", sym + ": harga, likuiditas, volume (DexScreener + Jupiter)", "run");
    this.setStep("smartmoney", sym + ": holder & insider (RugCheck)", "run");
    this.setStep("risk", sym + ": RUG CHECK otoritas, LP, holder (RugCheck + RPC)", "run");
    let market, smart, risk;
    try {
      const pm = this.commit("market", { mint: mint, symbol: t.symbol, name: t.name });
      pm.then(function () { if (t.status === "ANALYZING") self.setStatus(t, "RUG CHECK"); }).catch(function () {});
      const commits = await Promise.all([pm, this.commit("smartmoney", { mint: mint, pairAddress: t.pool }), this.commit("risk", { mint: mint, pairAddress: t.pool })]);
      market = await this.reveal("market", commits[0]);
      smart = await this.reveal("smartmoney", commits[1]);
      risk = await this.reveal("risk", commits[2]);
    } catch (e) {
      ["market", "smartmoney", "risk"].forEach(function (a) { self.setStep(a, sym + ": gagal (" + e.message + ")", "fail"); });
      this.setStatus(t, "SKIPPED", "Agen gagal: " + e.message);
      this.log("error", "core", sym + " dilewati: agen gagal", { error: e.message });
      return;
    }
    this.track(market.fetch); this.track(smart.fetch); this.track(risk.fetch);
    if (market.symbol && market.symbol.trim() && market.symbol !== "?") t.symbol = market.symbol.trim().slice(0, 16);
    if (market.name) t.name = market.name.trim().slice(0, 60);
    const s2 = t.symbol || sym;
    t.market = { priceUsd: market.priceUsd, dexPriceUsd: market.dexPriceUsd, jupPriceUsd: market.jupPriceUsd, priceDiffPct: market.priceDiffPct, liquidityUsd: market.liquidityUsd, fdv: market.fdv, marketCap: market.marketCap, volume: market.volume, priceChange: market.priceChange, txns: market.txns, ageMin: market.ageMin, pairAddress: market.pairAddress, dexId: market.dexId, url: market.url, labels: market.labels, momentum: market.momentum, volatility: market.volatility, fetchedAt: market.fetchedAt, errors: market.errors };
    t.smart = { holderCount: smart.holderCount, topNonPoolPct: smart.topNonPoolPct, top10NonPoolPct: smart.top10NonPoolPct, insiderPct: smart.insiderPct, creatorPct: smart.creatorPct, excludedCount: smart.excluded.length, hypotheses: smart.hypotheses, smartMoney: smart.smartMoney, errors: smart.errors };
    t.risk = { veto: risk.veto, reasons: risk.reasons, flags: risk.flags, authorities: risk.authorities, lpLockedPct: risk.lpLockedPct, rugged: risk.rugged, risks: risk.risks, rcLiquidityUsd: risk.rcLiquidityUsd, topNonPoolPct: risk.topNonPoolPct, top10NonPoolPct: risk.top10NonPoolPct, creatorPct: risk.creatorPct, extensions: risk.extensions, labels: risk.labels, rcScore: risk.rcScore, hash: risk.hash, at: risk.at };
    D3DB.put("market_data", { mint: mint, at: Date.now(), market: t.market }).catch(function () {});
    D3DB.put("risk_reports", { mint: mint, at: risk.at, report: t.risk }).catch(function () {});
    this.setStep("market", s2 + ": " + (market.ok ? "harga " + market.labels.price + ", likuiditas " + (market.liquidityUsd == null ? "UNKNOWN" : "$" + Math.round(market.liquidityUsd).toLocaleString("en-US")) : "data pasar tidak tersedia"), market.ok ? "done" : "fail");
    this.setStep("smartmoney", s2 + ": " + (smart.ok ? "holder teratas non-pool " + (smart.topNonPoolPct || 0).toFixed(1) + "% · smart money UNKNOWN" : "data holder UNKNOWN"), smart.ok ? "done" : "fail");
    this.setStep("risk", s2 + ": " + (risk.veto ? "VETO (" + risk.reasons.map(function (r) { return r.rule; }).join(",") + ")" : "lolos aturan kontrak"), risk.veto ? "veto" : "done");
    this.setStep("debate", s2 + ": memeriksa kontradiksi", "run");
    let debate;
    try { debate = await this.analyzeAgent("debate", { market: market, smart: smart, risk: risk }); }
    catch (e) { debate = { contradictions: [{ severity: "major", text: "Debate gagal: " + e.message }], penalty: 15, downgrade: true, verdict: "GAGAL" }; }
    t.debate = debate;
    this.setStep("debate", s2 + ": " + debate.verdict + (debate.contradictions.length ? " (" + debate.contradictions.length + " catatan)" : ""), debate.downgrade ? "warn" : "done");
    const sc = D3S.score({ market: market, smart: smart, risk: risk, debate: debate });
    t.score = sc;
    let decision = D3S.classify(sc, risk.veto), why = null;
    if (decision === "HIGH RISK") why = risk.reasons.map(function (r) { return r.rule + " " + r.text; }).join("; ");
    else if (decision === "SKIPPED") why = sc.total == null ? "Skor UNKNOWN: " + sc.unknownReason : "Skor " + sc.total + " < 50";
    else if (decision === "WATCHLIST") why = "Skor " + sc.total + " (50-64)";
    if (decision === "PAPER BUY" && debate.downgrade) { decision = "WATCHLIST"; why = "Debate menemukan kontradiksi besar"; }
    if (decision === "PAPER BUY") {
      const capErr = this.engine.canOpen(mint);
      if (capErr) { decision = "WATCHLIST"; why = "Skor " + sc.total + ", tapi " + capErr; }
      else {
        this.setStep("risk", s2 + ": skor " + sc.total + " → meminta tiket eksekusi BUY", "run");
        let auth;
        try { auth = await this.call("risk", "authorize", { side: "BUY", mint: mint, maxUsd: this.engine.sizeFor(), market: { liquidityUsd: market.liquidityUsd, priceUsd: market.priceUsd, fetchedAt: market.fetchedAt, ageMin: market.ageMin } }); }
        catch (e) { auth = { ok: false, reasons: ["Risk Guard gagal: " + e.message] }; }
        if (!auth.ok) {
          const young = auth.reasons.some(function (r) { return /^R10/.test(r); }) && auth.reasons.length === 1;
          decision = young ? "WATCHLIST" : "SKIPPED";
          why = "Risk Guard menolak tiket: " + auth.reasons.join("; ");
          this.setStep("risk", s2 + ": tiket DITOLAK (" + auth.reasons.length + " alasan)", "veto");
          this.log("warn", "risk", s2 + " tiket BUY ditolak", { reasons: auth.reasons });
        } else {
          this.setStep("risk", s2 + ": tiket BUY diterbitkan (berlaku 60 dtk)", "done");
          this.setStatus(t, "PAPER BUY");
          const res = await this.engine.open(auth.ticket, auth.sig, { mint: mint, symbol: s2, name: t.name, priceUsd: market.priceUsd, liquidityUsd: market.liquidityUsd });
          if (res.ok) {
            decision = "HOLDING (SIMULATED)";
            why = "Paper buy $" + res.position.costUsd.toFixed(2) + " @ $" + fmtP(res.position.fillPrice) + " (tiket " + auth.ticket.id.slice(0, 8) + ")";
            this.log("trade", "engine", "PAPER BUY " + s2 + " $" + res.position.costUsd.toFixed(2), { ticket: auth.ticket.id, position: res.position });
            this.emit("trade", { side: "BUY", symbol: s2, position: res.position });
          } else {
            decision = "SKIPPED"; why = "Paper engine menolak: " + res.reason;
            this.log("warn", "engine", s2 + " paper buy ditolak: " + res.reason);
          }
        }
      }
    }
    if (decision === "WATCHLIST" && (t.requeues || 0) < 1) t.requeueAt = Date.now() + 10 * 60000;
    this.setStatus(t, decision, why);
    this.done.unshift({ mint: mint, symbol: s2, status: decision, score: sc.total, coverage: sc.coverage, why: why, at: Date.now() });
    if (this.done.length > 40) this.done.pop();
    this.log(decision === "HIGH RISK" ? "warn" : "info", "core", s2 + " → " + decision + (sc.total != null ? " (skor " + sc.total + ")" : " (skor UNKNOWN)"), { why: why });
  };
  function fmtP(x) { return x >= 1 ? x.toFixed(4) : x.toPrecision(4); }
  C.markPositions = async function () {
    const pos = Object.keys(this.engine.state.positions);
    const recent = Array.from(this.tokens.values()).filter(function (t) { return t.market && t.market.priceUsd; }).sort(function (a, b) { return (b.statusAt || 0) - (a.statusAt || 0); }).slice(0, 8).map(function (t) { return t.mint; });
    const mints = Array.from(new Set(pos.concat(recent))).slice(0, 30);
    let q;
    try { q = await this.call("market", "quotes", { mints: mints, withSol: true }); }
    catch (e) { this.log("error", "market", "Gagal mengambil harga: " + e.message); return; }
    this.track(q.fetch);
    if (q.sol) this.sol = q.sol;
    this.ticker = q.quotes;
    const exits = this.engine.mark(q.quotes);
    for (let i = 0; i < exits.length; i++) {
      if (!q.quotes[exits[i].mint]) { this.log("warn", "engine", "Sinyal keluar " + exits[i].reason + " tapi harga tidak tersedia; menunggu"); continue; }
      await this.sell(exits[i].mint, exits[i].reason, q.quotes[exits[i].mint]);
    }
    this.engine.snapshot();
    this.emit("state");
  };
  C.sell = async function (mint, reason, quote) {
    const t = this.tokens.get(mint) || { mint: mint, symbol: "?" };
    if (!quote) {
      const q = await this.call("market", "quotes", { mints: [mint] });
      this.track(q.fetch); quote = q.quotes[mint];
      if (!quote) { this.log("warn", "engine", "Tidak bisa menutup " + (t.symbol || mint) + ": harga tidak tersedia"); return { ok: false, reason: "harga tidak tersedia" }; }
    }
    this.setStep("risk", (t.symbol || "?") + ": tiket SELL (" + reason + ")", "run");
    const auth = await this.call("risk", "authorize", { side: "SELL", mint: mint, reason: reason });
    if (!auth.ok) { this.log("warn", "risk", "Tiket SELL ditolak", { reasons: auth.reasons }); return auth; }
    if (this.tokens.has(mint)) this.setStatus(t, "PAPER SELL");
    const res = await this.engine.close(auth.ticket, auth.sig, { mint: mint, priceUsd: quote.priceUsd, liquidityUsd: quote.liquidityUsd }, reason);
    if (res.ok) {
      await D3DB.put("sim_trades", res.trade);
      this.setStep("risk", (t.symbol || "?") + ": PAPER SELL selesai (" + reason + ")", "done");
      if (this.tokens.has(mint)) this.setStatus(t, "PAPER SELL", reason + ": " + (res.trade.pnlUsd >= 0 ? "+" : "") + res.trade.pnlUsd.toFixed(2) + " USD (" + res.trade.pnlPct.toFixed(1) + "%)");
      this.log("trade", "engine", "PAPER SELL " + res.trade.symbol + " " + reason + " P/L $" + res.trade.pnlUsd.toFixed(2), { trade: res.trade });
      this.emit("trade", { side: "SELL", symbol: res.trade.symbol, trade: res.trade });
      await this.persist();
      if (!this.busy) await this.runReport();
    } else this.log("warn", "engine", "Paper sell ditolak: " + res.reason);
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
    this.engine.reset(this.settings.startBalance);
    await D3DB.clear("sim_trades");
    this.tokens.forEach(function (t) { if (t.status === "HOLDING (SIMULATED)" || t.status === "PAPER BUY") self.setStatus(t, "SKIPPED", "Portofolio simulasi direset"); });
    await this.persist();
    this.log("info", "core", "Portofolio simulasi direset ke $" + this.settings.startBalance);
    this.emit("state");
  };
  C.exportReport = async function () {
    const st = this.engine.stats();
    const chain = await D3DB.verifyChain();
    const rep = {
      app: "D3RS", version: VERSION, mode: "PAPER (SIMULASI) - tidak ada wallet, tidak ada transaksi nyata", generatedAt: new Date().toISOString(),
      disclaimer: "Hasil simulasi. Bukan saran keuangan. Biaya & slippage = ESTIMATE.",
      configHash: this.configHash, riskKeyId: this.riskKeyId, logChain: chain,
      params: this.engine.params, stats: st, openPositions: this.engine.state.positions, trades: this.engine.state.closed,
      decisions: this.decisions(), providers: this.providers, lastReport: this.lastReport,
      tokens: Array.from(this.tokens.values()).map(function (t) { return { mint: t.mint, symbol: t.symbol, status: t.status, why: t.why, score: t.score ? t.score.total : null, coverage: t.score ? t.score.coverage : null }; }),
    };
    const head = ["closedAt", "symbol", "mint", "costUsd", "proceedsUsd", "pnlUsd", "pnlPct", "feesUsd", "reason", "openTicket", "closeTicket"];
    const csv = [head.join(",")].concat(this.engine.state.closed.map(function (t) {
      return head.map(function (k) { let v = k === "closedAt" ? new Date(t[k]).toISOString() : t[k]; if (typeof v === "number") v = v.toFixed(6); return '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"'; }).join(",");
    })).join("\n");
    return { json: JSON.stringify(rep, null, 2), csv: csv };
  };
  C.independence = function () {
    const ok = this.commitChecks;
    return [
      { id: "A1", name: "Identitas proses", result: "PARSIAL", note: "Tiap agen Web Worker sendiri, bukan proses OS terpisah" },
      { id: "A2", name: "Identitas database", result: "TIDAK TERSEDIA", note: "Satu IndexedDB; hanya GROK CORE yang menulis, rekaman diberi agent_id" },
      { id: "A3", name: "Input independen", result: "PASS", note: "Tiap agen fetch sendiri dari workernya" },
      { id: "A4", name: "Tanpa baca sebelum reveal", result: "PASS", note: "Market/Smart Money/Risk tidak menerima laporan agen lain" },
      { id: "A5", name: "Commit sebelum reveal", result: ok.bad ? "FAIL" : ok.ok ? "PASS" : "BELUM DIUJI", note: ok.ok + " cocok, " + ok.bad + " tidak cocok (SHA-256)" },
      { id: "A6", name: "Tanda tangan", result: "HANYA ANTI-UBAH", note: "Hanya Risk Guard menandatangani tiket (ECDSA P-256 non-extractable)" },
      { id: "A7", name: "Hash konfigurasi", result: this.configHash ? "PASS" : "BELUM", note: this.configHash ? this.configHash.slice(0, 16) + "…" : "" },
      { id: "A8", name: "Replay counterfactual", result: "PENDING", note: "Belum dibangun" },
    ];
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
  C.status = function () {
    return { version: VERSION, ready: this.ready, running: this.running, busy: this.busy, cycleN: this.cycleN, lastCycleAt: this.lastCycleAt, nextCycleAt: this.nextCycleAt,
      steps: this.steps, done: this.done, stats: this.engine ? this.engine.stats() : null, decisions: this.decisions(), providers: this.providers, sol: this.sol, queue: this.queue.length };
  };
  root.D3Core = Core;
  root.D3CORE_META = { AGENTS: AGENTS, STATUSES: STATUSES, NOT_CONNECTED: NOT_CONNECTED, VERSION: VERSION, DEFAULT_SETTINGS: DEFAULT_SETTINGS };
})(typeof self !== "undefined" ? self : globalThis);
