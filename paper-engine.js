/* D3RS paper engine. SIMULASI: tidak ada wallet, tidak ada transaksi.
   Satu-satunya cara membuka/menutup posisi adalah open()/close() dengan Tiket Eksekusi
   bertanda tangan Risk Guard yang sah, belum kedaluwarsa, dan belum pernah dipakai. */
(function (root) {
  "use strict";
  const DEFAULTS = {
    startBalance: 1000, sizePct: 0.05, maxOpen: 5, maxExposurePct: 0.5,
    /* Model biaya (v0.5.0, HYPOTHESIS dari review strategi): pump.fun 1,25%/sisi (+0,45% biaya app HANYA bila rute = aplikasi pump.fun; default MATI karena eksekusi lewat Phantom/Jupiter) untuk token pump, DEX lain 1,0% (konservatif, belum diverifikasi), slippage dasar 1% (likuiditas >= $30 rb) / 1,5% (tipis), biaya prioritas $0,15/tx. feePct non-null = override manual. */
    feePct: null, feePump: 0.0125, platformFeePct: 0.0045, pumpAppRoute: false, feeDex: 0.01, priorityUsd: 0.15, baseSlip: 0.01, thinSlip: 0.015, thinLiqUsd: 30000,
    failProb: 0, latencySec: 0, maxQuoteAgeMs: 30000, maxSourceGapPct: 20,
    rugNoQuoteMarks: 3, rugHaircut: 0.5, deadLiqUsd: 500, deadPriceFrac: 0.10, liqExit: null, tpNeedLiqPct: 0.7, trailAfterTier: false, noProgress: null, streakPause: null,
    takeProfit: 0.40, stopLoss: 0.25, trailStart: 0.20, trailPct: 0.20,
    timeStopMin: 240, liqCollapse: 0.80, dailyLossPct: 0.50, minTradeUsd: 0,
    cooldownAfterLossMin: 0, tpLadder: null, /* [{at: gain, sell: fraksi dari qty awal}] */
  };
  function dayKey(t) { const d = new Date(t); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }
  function fresh(params, now) {
    return { startBalance: params.startBalance, cash: params.startBalance, startedAt: now, positions: {}, closed: [], ledger: root.D3L.init(params.startBalance, now), curve: [{ t: now, e: params.startBalance, k: "init" }], day: dayKey(now), dayStartEquity: params.startBalance, dayHalt: null, dayRealized: 0, rejects: 0, lastLossAt: null, screen: { seen: 0, passed: 0, opened: 0, byRule: {} } };
  }
  function PaperEngine(opts) {
    this.params = Object.assign({}, DEFAULTS, opts.params || {});
    this.publicKey = opts.publicKey || null;
    this.claim = opts.claim;        // sync (ticket) -> bool  (false jika sudah dipakai; atomik)
    this.markUsed = opts.markUsed;  // async (ticket, purpose, sig) -> void  (catat ke penyimpanan)
    this.now = opts.now || Date.now;
    this.book = opts.book || "normal";
    this.state = opts.state || fresh(this.params, this.now());
    if (!this.state.screen) this.state.screen = { seen: 0, passed: 0, opened: 0, byRule: {} };
    if (!this.state.ledger) { this.state.ledger = root.D3L.fromLegacy(this.state); }
    this._rp = null;
  }
  PaperEngine.DEFAULTS = DEFAULTS;
  const P = PaperEngine.prototype;
  P.setPublicKey = function (k) { this.publicKey = k; };
  P.isPump = function (q) { return !!(q && (q.pump || /pump$/.test(q.mint || ""))); };
  P.feeRate = function (q) { const p = this.params; if (p.feePct != null) return p.feePct; return this.isPump(q) ? p.feePump + (p.pumpAppRoute || (q && q.appRoute) ? p.platformFeePct : 0) : p.feeDex; };
  P.slipFor = function (liq) { const p = this.params; return liq != null && liq < p.thinLiqUsd ? Math.max(p.thinSlip, p.baseSlip) : p.baseSlip; };
  /* Peluang gagal-transaksi DETERMINISTIK dari id tiket (bisa direplay, tanpa Math.random). */
  P.failRoll = function (id, side) { const s = String(id) + ":" + side; let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h / 4294967296; };
  P._feeOnly = function (ticketId, side, mint, symbol) {
    const fee = this.params.priorityUsd; this._append({ type: "FEE", t: this.now(), id: ticketId, book: this.book, mint: mint, symbol: symbol, qty: 0, cashDelta: -fee, reason: "tx gagal " + side });
    this.state.failedTx = (this.state.failedTx || 0) + 1; this.state.failedFeesUsd = (this.state.failedFeesUsd || 0) + fee; return fee;
  };
  /* Kas/posisi SELALU dari replay ledger (cache per panjang ledger). state.cash hanya cermin untuk disimpan. */
  P.replay = function () {
    const L = this.state.ledger;
    if (!this._rp || this._rp.n !== L.length) this._rp = root.D3L.replay(L);
    return this._rp;
  };
  P.ledgerCash = function () { return this.replay().cash; };
  /* v0.5.3: kas yang boleh dipakai = kas ledger buku ini, dibatasi kas akun bersama $1,000 (sharedCash dipasang koordinator; Control tidak). */
  P.cash = function () { const own = this.ledgerCash(); if (typeof this.sharedCash !== "function") return own; return Math.max(0, Math.min(own, this.sharedCash())); };
  P._append = function (e) { root.D3L.append(this.state.ledger, e); this._rp = null; this.state.cash = this.replay().cash; };
  P.equity = function () {
    const r = this.replay(), ps = this.state.positions; let e = r.cash;
    Object.keys(r.positions).forEach(function (m) { e += r.positions[m].qty * (ps[m] ? ps[m].lastPrice : 0); });
    return e;
  };
  P.reconcile = function () { return root.D3L.reconcile(this.state); };
  /* Status mark: umur harga terakhir tiap posisi. STALE jika lebih lama dari staleMs. */
  P.markInfo = function () {
    const now = this.now(), ps = this.state.positions, st = this.params.staleMs || 180000; let stale = 0, oldest = 0, entryOnly = 0;
    Object.keys(ps).forEach(function (m) { const p = ps[m], age = now - (p.markAt || p.openedAt); if (!p.markAt) entryOnly++; if (age > st) stale++; oldest = Math.max(oldest, age); });
    return { stale: stale, entryOnly: entryOnly, oldestAgeMs: oldest, open: Object.keys(ps).length, staleMs: st };
  };
  /* Perkiraan nilai jika dilikuidasi sekarang (dampak pool + slippage dasar + biaya). Bukan harga mark. */
  P.liquidationValue = function () {
    const self = this, p = this.params, ps = this.state.positions; let v = 0;
    Object.keys(ps).forEach(function (m) { const q = ps[m], val = q.qty * q.lastPrice, lq = q.lastLiq != null ? q.lastLiq : (q.entryLiq || 0) * 0.5, imp = self.impact(val, lq); const g = Math.max(0, val * (1 - imp - self.slipFor(lq))); v += Math.max(0, g - (g > 0 ? g * self.feeRate(q) + p.priorityUsd : 0)); });
    return v;
  };
  P.exposure = function () {
    let e = 0; const ps = this.state.positions;
    Object.keys(ps).forEach(function (m) { e += ps[m].qty * ps[m].lastPrice; });
    return e;
  };
  P._checkTicket = async function (ticket, sig, side, mint) {
    if (!this.publicKey) return "kunci publik Risk Guard belum ada";
    if (!ticket || ticket.side !== side) return "tiket bukan untuk " + side;
    if (ticket.mint !== mint) return "tiket untuk mint lain";
    if (!(ticket.expiresAt > this.now())) return "tiket kedaluwarsa";
    const ok = await root.D3T.verify(this.publicKey, ticket, sig);
    if (!ok) return "tanda tangan tiket tidak sah";
    if (!this.claim(ticket)) return "tiket sudah dipakai";
    return null;
  };
  P._rollDay = function () {
    const k = dayKey(this.now());
    if (k !== this.state.day) { this.state.day = k; this.state.dayRealized = 0; this.state.dayHalt = null; this.state.dayHaltLogged = null; this.state.dayStartEquity = this.equity(); }   // hari lokal baru: saldo awal hari = ekuitas total (kas + posisi di-mark)
    else if (this.state.dayStartEquity == null) this.state.dayStartEquity = this.equity();
  };
  /* Batas rugi harian: % dari TOTAL saldo (ekuitas = kas + posisi di-mark) pada awal hari lokal. Rugi = realisasi + belum realisasi. Sekali tercapai, BUY berhenti sampai tengah malam lokal berikutnya (terkunci, tidak pulih walau harga rebound). */
  P.dailyLoss = function () {
    this._rollDay();
    const s = this.state, p = this.params, eq = this.equity(), start = s.dayStartEquity, lim = p.dailyLossPct;
    const lossUsd = Math.max(0, start - eq), lossPct = start > 0 ? lossUsd / start * 100 : 0;
    if (!s.dayHalt && start > 0 && eq <= start * (1 - lim) + 1e-9) s.dayHalt = { at: this.now(), equity: eq, lossPct: lossPct };
    const d = new Date(this.now()), resetAt = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    return { limitPct: lim * 100, startEquity: start, equity: eq, lossUsd: lossUsd, lossPct: lossPct, limitUsd: start * lim, hit: !!s.dayHalt, haltedAt: s.dayHalt ? s.dayHalt.at : null, resetAt: resetAt };
  };
  P.canOpen = function (mint, usdOverride) {
    this._rollDay();
    const p = this.params, s = this.state;
    if (s.positions[mint]) return "posisi untuk token ini sudah ada";
    if (Object.keys(s.positions).length >= p.maxOpen) return "posisi maksimum (" + p.maxOpen + ") tercapai";
    const dl = this.dailyLoss();
    if (dl.hit) { const r = new Date(dl.resetAt); return "DAILY LOSS LIMIT HIT: rugi hari ini " + dl.lossPct.toFixed(1) + "% dari total saldo awal hari (batas " + dl.limitPct.toFixed(0) + "%); BUY dihentikan sampai " + String(r.getHours()).padStart(2, "0") + ":" + String(r.getMinutes()).padStart(2, "0") + " besok (tengah malam lokal)"; }
    if (p.cooldownAfterLossMin > 0 && s.lastLossAt && this.now() - s.lastLossAt < p.cooldownAfterLossMin * 60000) return "cooldown setelah rugi (" + Math.ceil((p.cooldownAfterLossMin * 60000 - (this.now() - s.lastLossAt)) / 60000) + " mnt lagi)";
    if (s.pauseUntil && this.now() < s.pauseUntil) return "jeda setelah " + (p.streakPause ? p.streakPause.n : "?") + " rugi beruntun (" + Math.ceil((s.pauseUntil - this.now()) / 60000) + " mnt lagi)";
    const room = p.maxExposurePct * this.equity() - this.exposure();
    const szc = Math.min(usdOverride != null ? usdOverride : this.equity() * p.sizePct, this.cash(), room);
    if (usdOverride != null && usdOverride > this.cash() + 1e-9) return "kas tidak cukup ($" + this.cash().toFixed(2) + " < $" + usdOverride.toFixed(2) + ")";
    if (szc < 1 && !(usdOverride == null && this.minEntry() > 0 && !this.minEntryErr())) return "kas atau ruang eksposur tidak cukup";
    if (usdOverride == null && this.minEntryErr()) return this.minEntryErr();
    if (p.minTradeUsd > 0 && usdOverride == null && szc < p.minTradeUsd && !(this.minEntry() > 0)) return "di bawah min per trade ($" + szc.toFixed(2) + " < $" + p.minTradeUsd + ")";
    return null;
  };
  /* v0.5.2: minimum ukuran entri per profil (minEntryUsd, diisi koordinator: EXTREME $100, lainnya 0,10 SOL dalam USD). Ukuran dihitung = max(ukuran profil, minimum). Tidak pernah diperkecil di bawah minimum: bila kas/eksposur tidak cukup => 0 dan canOpen menolak dengan alasan. */
  P.minEntry = function () { const m = Number(this.params.minEntryUsd); return m > 0 ? m : 0; };
  P.sizeFor = function (usdOverride) {
    const p = this.params, minE = this.minEntry();
    if (usdOverride != null) return Math.max(0, Math.min(usdOverride, this.cash(), p.maxExposurePct * this.equity() - this.exposure()));
    const room = p.maxExposurePct * this.equity() - this.exposure();
    let sz = Math.max(0, Math.min(this.equity() * p.sizePct, this.cash(), room));
    if (minE > 0 && sz < minE) {
      const roomMin = this.book === "extreme" ? this.cash() : room;   // EXTREME: minimum $100 > batas eksposur 0,75%; minimum yang menang, dibatasi kas saja
      sz = minE <= Math.min(this.cash(), roomMin) ? minE : 0;
    }
    return sz;
  };
  P.minEntryErr = function () {
    const minE = this.minEntry(); if (!(minE > 0)) return null;
    const room = this.book === "extreme" ? this.cash() : this.params.maxExposurePct * this.equity() - this.exposure();
    if (this.cash() + 1e-9 < minE) return "MIN ENTRI: kas $" + this.cash().toFixed(2) + " < minimum $" + minE.toFixed(2) + " — dilewati (tidak diperkecil di bawah minimum)";
    if (room + 1e-9 < minE) return "MIN ENTRI: ruang eksposur $" + Math.max(0, room).toFixed(2) + " < minimum $" + minE.toFixed(2) + " — dilewati";
    return null;
  };
  /* Model slippage: dampak pool konstan s/(L/2+s) + slippage dasar. */
  P.impact = function (usd, liq) { if (!(liq > 0)) return 1; return usd / (liq / 2 + usd); };
  P.open = async function (ticket, sig, quote, meta, opts) {
    opts = opts || {};
    const err0 = await this._checkTicket(ticket, sig, "BUY", quote && quote.mint);
    if (err0) { this.state.rejects++; return { ok: false, reason: err0 }; }
    const p = this.params, now0 = this.now();
    const rej = async (why) => { await this.markUsed(ticket, "rejected", sig); this.state.rejects++; return { ok: false, reason: why }; };
    if (quote && quote.dataConflict) return rej("DATA CONFLICT: selisih sumber harga > " + p.maxSourceGapPct + "% — trade dilewati");
    if (quote && quote.fetchedAt != null && now0 - quote.fetchedAt > p.maxQuoteAgeMs) return rej("kuotasi kedaluwarsa (" + Math.round((now0 - quote.fetchedAt) / 1000) + " dtk > " + Math.round(p.maxQuoteAgeMs / 1000) + " dtk) — fill ditolak");
    const err1 = this.canOpen(quote.mint, opts.sizeUsd);
    if (err1) return rej(err1);
    if (!(quote.priceUsd > 0) || !(quote.liquidityUsd > 0)) return rej("harga/likuiditas tidak tersedia");
    const size = Math.min(this.sizeFor(opts.sizeUsd), ticket.maxUsd);
    if (size < 1) return rej(opts.sizeUsd == null && this.minEntryErr() ? this.minEntryErr() : "ukuran < $1");
    if (opts.sizeUsd == null && this.minEntry() > 0 && size + 1e-9 < this.minEntry()) return rej("MIN ENTRI: ukuran $" + size.toFixed(2) + " < minimum $" + this.minEntry().toFixed(2) + " (batas tiket $" + ticket.maxUsd + ") — dilewati, tidak diperkecil");
    if (p.minTradeUsd > 0 && opts.sizeUsd == null && size < p.minTradeUsd) return rej("di bawah min per trade ($" + size.toFixed(2) + " < $" + p.minTradeUsd + ")");
    await this.markUsed(ticket, "open", sig);
    if (p.failProb > 0 && this.failRoll(ticket.id, "BUY") < p.failProb) {
      const fee = this._feeOnly(ticket.id, "BUY", quote.mint, quote.symbol); this.snapshot("event");
      return { ok: false, failed: true, reason: "transaksi GAGAL (model simulasi " + Math.round(p.failProb * 100) + "%): entri terlewat, biaya prioritas $" + fee.toFixed(2) + " tetap dibayar" };
    }
    const imp = this.impact(size, quote.liquidityUsd), slip = this.slipFor(quote.liquidityUsd), rate = this.feeRate(quote);
    const fill = quote.priceUsd * (1 + imp + slip);
    const fee = size * rate + p.priorityUsd;
    const qty = (size - fee) / fill;
    const now = this.now();
    const pos = { id: ticket.id, ticketId: ticket.id, mint: quote.mint, symbol: quote.symbol || "?", name: quote.name || "", qty: qty, costUsd: size, midAtEntry: quote.priceUsd, fillPrice: fill, impactPct: imp * 100, slipPct: slip * 100, feeRate: rate, feesUsd: fee, openedAt: now, lastPrice: quote.priceUsd, lastLiq: quote.liquidityUsd, entryLiq: quote.liquidityUsd, peakPrice: quote.priceUsd, pump: this.isPump(quote), manual: !!(meta && meta.manual), noQuote: 0, priceSource: quote.source || "DexScreener (mid)",
      book: this.book, meta: meta || null, origQty: qty, realizedProceeds: 0, realizedCost: 0, tiersDone: [], partials: [] };
    this.state.screen.opened++;
    this._append({ type: "BUY", t: now, id: pos.id, book: this.book, mint: quote.mint, symbol: pos.symbol, qty: qty, cost: size, fee: fee, cashDelta: -size, ticket: ticket.id });
    this.state.positions[quote.mint] = pos;
    this.snapshot("event");
    return { ok: true, position: pos };
  };
  /* Tutup posisi. fraction < 1 = jual sebagian (tangga TP): tiket SELL harus memuat fraction yang sama (terikat tanda tangan). */
  /* KELUAR (v0.5.1): Risk Guard hanya menjaga ENTRI. Keluar tidak butuh tiket baru (agar posisi tidak terjebak saat Risk Guard mati) dan memakai id order lokal deterministik; gagal-tx jual dicoba lagi tanpa tiket. */
  P.exit = function (quote, reason, fraction, tiers) {
    const pos = this.state.positions[quote && quote.mint];
    const n = pos ? (pos.exitTry = (pos.exitTry || 0) + 1) : 0;
    return this.close({ id: "exit:" + (pos ? pos.id : "none") + ":" + n, fraction: fraction == null ? 1 : fraction, exitOrder: true }, null, quote, reason, fraction, tiers);
  };
  P.close = async function (ticket, sig, quote, reason, fraction, tiers) {
    const mint = quote && quote.mint;
    const xo = !!(ticket && ticket.exitOrder);
    const markUsed = xo ? async function () {} : this.markUsed.bind(this);
    if (!xo) { const err0 = await this._checkTicket(ticket, sig, "SELL", mint); if (err0) { this.state.rejects++; return { ok: false, reason: err0 }; } }
    const pos = this.state.positions[mint];
    if (!pos) { await markUsed(ticket, "rejected", sig); return { ok: false, reason: "tidak ada posisi" }; }
    const fr = fraction == null ? 1 : fraction;
    if (!(fr > 0 && fr <= 1)) { await markUsed(ticket, "rejected", sig); return { ok: false, reason: "fraksi jual tidak sah" }; }
    const tf = ticket.fraction == null ? 1 : ticket.fraction;
    if (Math.abs(tf - fr) > 1e-9) { await markUsed(ticket, "rejected", sig); return { ok: false, reason: "fraksi tiket tidak cocok" }; }
    await markUsed(ticket, fr < 1 ? "partial" : "close", sig);
    this._rollDay();
    const p = this.params;
    const rug = !!(quote.rugged || /^RUGGED/.test(String(reason || "")));
    /* RUGGED: tanpa kuotasi = nilai 0 (tidak ada harga eksekusi yang bisa dibuktikan); dengan kuotasi = harga terakhir dikurangi haircut + dampak likuiditas nyata. Selalu dihitung sebagai KERUGIAN nyata (win rate & ekuitas). */
    let price = quote.priceUsd > 0 ? quote.priceUsd : (rug ? 0 : pos.lastPrice);
    if (rug && price > 0) price = price * (1 - p.rugHaircut);
    const liq = quote.liquidityUsd != null ? quote.liquidityUsd : (rug ? 0 : (pos.lastLiq > 0 ? pos.lastLiq * 0.5 : 0));   // tanpa data likuiditas: pakai likuiditas terakhir dengan haircut 50% (bukan $0)
    if (!rug && p.failProb > 0 && this.failRoll(ticket.id, "SELL") < p.failProb) {
      this._feeOnly(ticket.id, "SELL", mint, pos.symbol); this.state.failedSells = (this.state.failedSells || 0) + 1; this.snapshot("event");
      return { ok: false, failed: true, retry: true, reason: "transaksi jual GAGAL (model simulasi): biaya prioritas dibayar, akan dicoba lagi di mark berikutnya" };
    }
    const qtySold = fr >= 1 ? pos.qty : pos.qty * fr;
    const value = qtySold * price;
    const imp = price > 0 ? this.impact(value, liq) : 1;
    const gross = Math.max(0, value * (1 - imp - this.slipFor(liq)));
    const fee = gross > 0 ? gross * this.feeRate(pos) + p.priorityUsd : 0;
    const net = Math.max(0, gross - fee);
    const now = this.now();
    const costLeft = pos.costUsd - pos.realizedCost;           // modal yang masih terikat di sisa posisi
    const costPart = fr >= 1 ? costLeft : costLeft * fr;
    if (fr < 1) {
      pos.qty -= qtySold; pos.realizedProceeds += net; pos.realizedCost += costPart; pos.feesUsd += fee;
      (tiers || []).forEach(function (i) { if (pos.tiersDone.indexOf(i) < 0) pos.tiersDone.push(i); });
      pos.partials.push({ at: now, fraction: fr, price: price, proceedsUsd: net, costUsd: costPart, reason: reason, ticket: ticket.id });
      this._append({ type: "SELL_PARTIAL", t: now, id: pos.id, book: this.book, mint: mint, symbol: pos.symbol, qty: qtySold, costOut: costPart, fee: fee, cashDelta: net, reason: reason, ticket: ticket.id });
      this.state.dayRealized += net - costPart;
      this.snapshot("event");
      return { ok: true, partial: true, proceedsUsd: net, pnlUsd: net - costPart, position: pos };
    }
    const totalProceeds = pos.realizedProceeds + net;
    const pnl = totalProceeds - pos.costUsd;
    const trade = { id: pos.id, book: this.book, mint: mint, symbol: pos.symbol, name: pos.name, openedAt: pos.openedAt, closedAt: now, costUsd: pos.costUsd, proceedsUsd: totalProceeds, pnlUsd: pnl, pnlPct: pnl / pos.costUsd * 100, entryMid: pos.midAtEntry, exitMid: price, entryFill: pos.fillPrice, rugged: rug || undefined, manual: pos.manual || undefined, pump: pos.pump, exitImpactPct: imp * 100, feesUsd: pos.feesUsd + fee, reason: reason, openTicket: pos.ticketId, closeTicket: ticket.id, peakMultiple: pos.peakPrice / pos.midAtEntry, partials: pos.partials, meta: pos.meta || null };
    this._append({ type: "SELL", t: now, id: pos.id, book: this.book, mint: mint, symbol: pos.symbol, qty: qtySold, costOut: costPart, fee: fee, cashDelta: net, reason: reason, ticket: ticket.id });
    this.state.dayRealized += net - costPart;
    if (pnl < 0) {
      this.state.lastLossAt = now;
      if (!/^rotasi|manual/i.test(String(reason || ""))) this.state.lossStreak = (this.state.lossStreak || 0) + 1;   // hanya stop-out otomatis; rotasi/tutup manual bukan
      if (p.streakPause && this.state.lossStreak >= p.streakPause.n) { this.state.pauseUntil = now + p.streakPause.min * 60000; this.state.lossStreak = 0; }
    } else this.state.lossStreak = 0;
    delete this.state.positions[mint];
    this.state.closed.push(trade);
    this.snapshot("event");
    return { ok: true, trade: trade };
  };
  /* Catat hasil penyaringan preset (untuk funnel di panel). */
  P.noteScreen = function (res) {
    const sc = this.state.screen; sc.seen++;
    if (res.ok) sc.passed++; else res.reasons.forEach(function (r) { sc.byRule[r.rule] = (sc.byRule[r.rule] || 0) + 1; });
  };
  /* Tandai harga terbaru. Mengembalikan sinyal keluar; penutupan tetap butuh tiket SELL. */
  P.mark = function (prices, o) {
    const p = this.params, now = this.now(), exits = [], self = this;
    const ps = this.state.positions;
    Object.keys(ps).forEach(function (m) {
      const pos = ps[m]; let q = prices[m], skipNQ = !!(o && o.skipNoQuote);
      /* v0.5.1 (QA B4): satu sumber harga per posisi. Mark dari sumber lain dipakai hanya bila selisihnya <= batas konflik terhadap harga terakhir; jika tidak: SUMBER BERBEDA, mark diabaikan (bukan rug, bukan sinyal keluar harga). */
      pos.srcConflict = false;
      if (q && q.priceUsd > 0 && pos.priceSource && q.source && q.source !== pos.priceSource && pos.lastPrice > 0) {
        const gap = Math.abs(q.priceUsd / pos.lastPrice - 1) * 100;
        if (gap > p.maxSourceGapPct) { pos.srcConflict = true; pos.srcConflictAt = now; q = null; skipNQ = true; }
      }
      if (pos.markAt) { const gs = (now - pos.markAt) / 1000; pos.lastMarkGapSec = gs; pos.maxMarkGapSec = Math.max(pos.maxMarkGapSec || 0, gs); }
      if (q && q.priceUsd > 0) { pos.lastPrice = q.priceUsd; pos.peakPrice = Math.max(pos.peakPrice, q.priceUsd); pos.markAt = now; pos.markSource = q.source || "DexScreener (mid)"; pos.noQuote = 0; }
      else if (!skipNQ) pos.noQuote = (pos.noQuote || 0) + 1;
      if (q && q.liquidityUsd != null) pos.lastLiq = q.liquidityUsd;
      pos.markOk = !!(q && q.priceUsd > 0);   // v0.5.2: hasil mark TERAKHIR untuk posisi ini (false = kuotasi gagal / sumber berbeda)
      const base = pos.fillPrice > 0 ? pos.fillPrice : pos.midAtEntry;   // v0.5.1 (QA B3): semua ambang diukur dari HARGA FILL (sudah termasuk dampak + slippage), bukan mid
      const ch = pos.lastPrice / base - 1;
      const liqRatio = pos.entryLiq > 0 && pos.lastLiq != null ? pos.lastLiq / pos.entryLiq : null;
      const liqOk = liqRatio == null || liqRatio >= p.tpNeedLiqPct;   // TP/trailing hanya sah jika likuiditas masih >= 70% saat entri
      let reason = null, rug = false;
      if (q && q.rugged) { reason = "RUGGED: ditandai rug"; rug = true; }
      else if (pos.noQuote >= p.rugNoQuoteMarks) { reason = "RUGGED: harga hilang " + pos.noQuote + "x mark berturut-turut (nilai 0)"; rug = true; }
      else if (liqRatio != null && liqRatio < 1 - p.liqCollapse) { reason = "RUGGED: likuiditas runtuh " + Math.round((1 - liqRatio) * 100) + "% dari saat entri"; rug = true; }
      else if (pos.lastLiq != null && pos.lastLiq < p.deadLiqUsd) { reason = "RUGGED: likuiditas < $" + p.deadLiqUsd; rug = true; }
      else if (pos.lastPrice <= base * p.deadPriceFrac) { reason = "RUGGED: harga <= " + Math.round(p.deadPriceFrac * 100) + "% harga entri"; rug = true; }
      else if (p.liqExit != null && liqRatio != null && liqRatio <= 1 - p.liqExit) reason = "likuiditas turun >= " + Math.round(p.liqExit * 100) + "% dari entri";
      else if (liqOk && p.takeProfit != null && ch >= p.takeProfit) reason = "take profit +" + Math.round(p.takeProfit * 100) + "%";
      else if (ch <= -p.stopLoss) reason = "stop loss -" + Math.round(p.stopLoss * 100) + "%";
      else if (liqOk && pos.peakPrice / base - 1 >= p.trailStart && (!p.trailAfterTier || pos.tiersDone.length > 0) && pos.lastPrice <= pos.peakPrice * (1 - p.trailPct)) reason = "trailing stop";
      else if (p.noProgress && now - pos.openedAt >= p.noProgress.min * 60000 && pos.peakPrice / base - 1 < p.noProgress.gain) reason = "tanpa progres (< +" + Math.round(p.noProgress.gain * 100) + "% dalam " + p.noProgress.min + " mnt)";
      else if (now - pos.openedAt >= p.timeStopMin * 60000) reason = "time stop " + p.timeStopMin + " mnt";
      if (reason) { exits.push({ mint: m, reason: reason, fraction: 1, rug: rug || undefined }); return; }
      /* Tangga TP: jual sebagian dari qty AWAL saat tingkat tercapai (belum pernah dijual). */
      if (p.tpLadder && p.tpLadder.length) {
        const hit = [];
        if (liqOk) p.tpLadder.forEach(function (t, i) { if (ch >= t.at && pos.tiersDone.indexOf(i) < 0) hit.push(i); });
        if (hit.length) {
          const sellQty = hit.reduce(function (a2, i) { return a2 + p.tpLadder[i].sell * pos.origQty; }, 0);
          const frac = Math.min(1, sellQty / pos.qty);
          const lastHit = p.tpLadder[hit[hit.length - 1]];
          exits.push({ mint: m, reason: "TP bertahap +" + Math.round(lastHit.at * 100) + "% (jual " + Math.round(frac * 100) + "% sisa)", fraction: frac >= 0.999 ? 1 : frac, tiers: hit, partial: frac < 0.999 });
        }
      }
    });
    return exits;
  };
  /* Titik kurva = riwayat NYATA: "event" (tiap entri ledger) dan "mark" (per siklus, bisa stale). Tidak ada titik sintetis. */
  P.snapshot = function (kind) {
    const c = this.state.curve, k = kind || "mark", e = this.equity(), t = this.now();
    const mi = this.markInfo(), stale = mi.stale > 0 || mi.entryOnly > 0;
    const last = c[c.length - 1];
    if (k === "mark" && last && last.k === "mark" && last.e === e && !!last.stale === stale && c.length > 1 && c[c.length - 2].e === e) { last.t = t; return; }   // gabung mark identik berurutan
    c.push({ t: t, e: e, k: k, stale: stale || undefined });
    if (c.length > 6000) { let drop = c.length - 6000; this.state.curve = c.filter(function (pt, i) { if (drop > 0 && pt.k === "mark" && i > 0) { drop--; return false; } return true; }); }
  };
  P.stats = function () {
    const s = this.state, r = this.replay(), closed = r.closed;
    const wins = closed.filter(function (t) { return t.pnlUsd > 0; });
    const eq = this.equity();
    const best = closed.length ? closed.reduce(function (a, b) { return b.pnlPct > a.pnlPct ? b : a; }) : null;
    const worst = closed.length ? closed.reduce(function (a, b) { return b.pnlPct < a.pnlPct ? b : a; }) : null;
    const ps = s.positions; let unreal = 0;
    Object.keys(r.positions).forEach(function (m) { const q = r.positions[m]; unreal += q.qty * (ps[m] ? ps[m].lastPrice : 0) - q.costLeft; });
    const realized = closed.reduce(function (a, t) { return a + t.pnlUsd; }, 0);
    const status = r.buys === 0 ? "NO_TRADE" : closed.length === 0 ? "OPEN_ONLY" : "ACTIVE";
    const rc = root.D3L.reconcile(s), mi = this.markInfo();
    return {
      status: status, equity: eq, start: r.start, pnl: eq - r.start, pnlPct: (eq / r.start - 1) * 100, roi: eq / r.start,
      realized: realized, unrealized: unreal, cash: r.cash, positionsValue: eq - r.cash,
      rugged: s.closed.filter(function (t) { return t.rugged; }).length, failedTx: s.failedTx || 0, failedSells: s.failedSells || 0, failedFeesUsd: s.failedFeesUsd || 0,
      open: Object.keys(r.positions).length, closedCount: closed.length, wins: wins.length, losses: closed.length - wins.length,
      winRate: closed.length ? wins.length / closed.length * 100 : null, best: best, worst: worst,
      maxDrawdownPct: s.curve.length >= 2 ? root.D3M.maxDrawdownPct(s.curve) : null,
      startedAt: s.startedAt, dailyLoss: this.dailyLoss(), ledgerOk: rc.ok, ledgerDiffs: rc.diffs, ledgerEntries: r.n, marks: mi, liquidationValue: this.liquidationValue(), demo: !!s.demo,
    };
  };
  P.reset = function (startBalance) {
    if (startBalance) this.params.startBalance = startBalance;
    this.state = fresh(this.params, this.now()); this._rp = null;
  };
  root.D3PaperEngine = PaperEngine;
})(typeof self !== "undefined" ? self : globalThis);
