/* D3RS paper engine. SIMULASI: tidak ada wallet, tidak ada transaksi.
   Satu-satunya cara membuka/menutup posisi adalah open()/close() dengan Tiket Eksekusi
   bertanda tangan Risk Guard yang sah, belum kedaluwarsa, dan belum pernah dipakai. */
(function (root) {
  "use strict";
  const DEFAULTS = {
    startBalance: 1000, sizePct: 0.05, maxOpen: 5, maxExposurePct: 0.5,
    feePct: 0.005, priorityUsd: 0.05, baseSlip: 0.01,
    takeProfit: 0.40, stopLoss: 0.25, trailStart: 0.20, trailPct: 0.20,
    timeStopMin: 240, liqCollapse: 0.80, dailyLossPct: 0.10,
  };
  function dayKey(t) { const d = new Date(t); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }
  function fresh(params, now) {
    return { startBalance: params.startBalance, cash: params.startBalance, startedAt: now, positions: {}, closed: [], curve: [{ t: now, e: params.startBalance }], day: dayKey(now), dayRealized: 0, rejects: 0 };
  }
  function PaperEngine(opts) {
    this.params = Object.assign({}, DEFAULTS, opts.params || {});
    this.publicKey = opts.publicKey || null;
    this.claim = opts.claim;        // sync (ticket) -> bool  (false jika sudah dipakai; atomik)
    this.markUsed = opts.markUsed;  // async (ticket, purpose, sig) -> void  (catat ke penyimpanan)
    this.now = opts.now || Date.now;
    this.state = opts.state || fresh(this.params, this.now());
  }
  PaperEngine.DEFAULTS = DEFAULTS;
  const P = PaperEngine.prototype;
  P.setPublicKey = function (k) { this.publicKey = k; };
  P.equity = function () {
    let e = this.state.cash;
    const ps = this.state.positions;
    Object.keys(ps).forEach(function (m) { e += ps[m].qty * ps[m].lastPrice; });
    return e;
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
    if (k !== this.state.day) { this.state.day = k; this.state.dayRealized = 0; }
  };
  P.canOpen = function (mint) {
    this._rollDay();
    const p = this.params, s = this.state;
    if (s.positions[mint]) return "posisi untuk token ini sudah ada";
    if (Object.keys(s.positions).length >= p.maxOpen) return "posisi maksimum (" + p.maxOpen + ") tercapai";
    if (s.dayRealized <= -p.dailyLossPct * s.startBalance) return "batas rugi harian tercapai";
    const room = p.maxExposurePct * this.equity() - this.exposure();
    if (Math.min(this.equity() * p.sizePct, s.cash, room) < 1) return "kas atau ruang eksposur tidak cukup";
    return null;
  };
  P.sizeFor = function () {
    const p = this.params;
    const room = p.maxExposurePct * this.equity() - this.exposure();
    return Math.max(0, Math.min(this.equity() * p.sizePct, this.state.cash, room));
  };
  /* Model slippage: dampak pool konstan s/(L/2+s) + slippage dasar. */
  P.impact = function (usd, liq) { if (!(liq > 0)) return 1; return usd / (liq / 2 + usd); };
  P.open = async function (ticket, sig, quote) {
    const err0 = await this._checkTicket(ticket, sig, "BUY", quote && quote.mint);
    if (err0) { this.state.rejects++; return { ok: false, reason: err0 }; }
    const err1 = this.canOpen(quote.mint);
    if (err1) { await this.markUsed(ticket, "rejected", sig); this.state.rejects++; return { ok: false, reason: err1 }; }
    if (!(quote.priceUsd > 0) || !(quote.liquidityUsd > 0)) { await this.markUsed(ticket, "rejected", sig); return { ok: false, reason: "harga/likuiditas tidak tersedia" }; }
    const p = this.params;
    const size = Math.min(this.sizeFor(), ticket.maxUsd);
    if (size < 1) { await this.markUsed(ticket, "rejected", sig); return { ok: false, reason: "ukuran < $1" }; }
    await this.markUsed(ticket, "open", sig);
    const imp = this.impact(size, quote.liquidityUsd);
    const fill = quote.priceUsd * (1 + imp + p.baseSlip);
    const fee = size * p.feePct + p.priorityUsd;
    const qty = (size - fee) / fill;
    const now = this.now();
    const pos = { id: ticket.id, mint: quote.mint, symbol: quote.symbol || "?", name: quote.name || "", qty: qty, costUsd: size, midAtEntry: quote.priceUsd, fillPrice: fill, impactPct: imp * 100, feesUsd: fee, openedAt: now, lastPrice: quote.priceUsd, lastLiq: quote.liquidityUsd, entryLiq: quote.liquidityUsd, peakPrice: quote.priceUsd, ticketId: ticket.id };
    this.state.cash -= size;
    this.state.positions[quote.mint] = pos;
    this.snapshot();
    return { ok: true, position: pos };
  };
  P.close = async function (ticket, sig, quote, reason) {
    const mint = quote && quote.mint;
    const err0 = await this._checkTicket(ticket, sig, "SELL", mint);
    if (err0) { this.state.rejects++; return { ok: false, reason: err0 }; }
    const pos = this.state.positions[mint];
    if (!pos) { await this.markUsed(ticket, "rejected", sig); return { ok: false, reason: "tidak ada posisi" }; }
    await this.markUsed(ticket, "close", sig);
    this._rollDay();
    const p = this.params;
    const price = quote.priceUsd > 0 ? quote.priceUsd : pos.lastPrice;
    const liq = quote.liquidityUsd != null ? quote.liquidityUsd : 0;
    const value = pos.qty * price;
    const imp = this.impact(value, liq);
    const gross = Math.max(0, value * (1 - imp - p.baseSlip));
    const fee = gross > 0 ? gross * p.feePct + p.priorityUsd : 0;
    const net = Math.max(0, gross - fee);
    const pnl = net - pos.costUsd;
    const now = this.now();
    const trade = { id: pos.id, mint: mint, symbol: pos.symbol, name: pos.name, openedAt: pos.openedAt, closedAt: now, costUsd: pos.costUsd, proceedsUsd: net, pnlUsd: pnl, pnlPct: pnl / pos.costUsd * 100, entryMid: pos.midAtEntry, exitMid: price, entryFill: pos.fillPrice, exitImpactPct: imp * 100, feesUsd: pos.feesUsd + fee, reason: reason, openTicket: pos.ticketId, closeTicket: ticket.id };
    this.state.cash += net;
    this.state.dayRealized += pnl;
    delete this.state.positions[mint];
    this.state.closed.push(trade);
    this.snapshot();
    return { ok: true, trade: trade };
  };
  /* Tandai harga terbaru. Mengembalikan sinyal keluar; penutupan tetap butuh tiket SELL. */
  P.mark = function (prices) {
    const p = this.params, now = this.now(), exits = [];
    const ps = this.state.positions;
    Object.keys(ps).forEach(function (m) {
      const pos = ps[m], q = prices[m];
      if (q && q.priceUsd > 0) { pos.lastPrice = q.priceUsd; pos.peakPrice = Math.max(pos.peakPrice, q.priceUsd); }
      if (q && q.liquidityUsd != null) pos.lastLiq = q.liquidityUsd;
      const ch = pos.lastPrice / pos.midAtEntry - 1;
      let reason = null;
      if (q && q.rugged) reason = "rugged";
      else if (pos.entryLiq > 0 && pos.lastLiq != null && pos.lastLiq < pos.entryLiq * (1 - p.liqCollapse)) reason = "likuiditas runtuh";
      else if (ch >= p.takeProfit) reason = "take profit +" + Math.round(p.takeProfit * 100) + "%";
      else if (ch <= -p.stopLoss) reason = "stop loss -" + Math.round(p.stopLoss * 100) + "%";
      else if (pos.peakPrice / pos.midAtEntry - 1 >= p.trailStart && pos.lastPrice <= pos.peakPrice * (1 - p.trailPct)) reason = "trailing stop";
      else if (now - pos.openedAt >= p.timeStopMin * 60000) reason = "time stop " + p.timeStopMin + " mnt";
      if (reason) exits.push({ mint: m, reason: reason });
    });
    return exits;
  };
  P.snapshot = function () {
    const c = this.state.curve;
    c.push({ t: this.now(), e: this.equity() });
    if (c.length > 3000) this.state.curve = c.filter(function (_, i) { return i % 2 === 0 || i === c.length - 1; });
  };
  P.stats = function () {
    const s = this.state, closed = s.closed;
    const wins = closed.filter(function (t) { return t.pnlUsd > 0; });
    let peak = -Infinity, mdd = 0;
    s.curve.forEach(function (pt) { peak = Math.max(peak, pt.e); if (peak > 0) mdd = Math.max(mdd, (peak - pt.e) / peak); });
    const eq = this.equity();
    const best = closed.length ? closed.reduce(function (a, b) { return b.pnlUsd > a.pnlUsd ? b : a; }) : null;
    const worst = closed.length ? closed.reduce(function (a, b) { return b.pnlUsd < a.pnlUsd ? b : a; }) : null;
    return {
      equity: eq, start: s.startBalance, pnl: eq - s.startBalance, pnlPct: (eq / s.startBalance - 1) * 100, roi: eq / s.startBalance,
      realized: closed.reduce(function (a, t) { return a + t.pnlUsd; }, 0),
      open: Object.keys(s.positions).length, closedCount: closed.length, wins: wins.length, losses: closed.length - wins.length,
      winRate: closed.length ? wins.length / closed.length * 100 : null, best: best, worst: worst, maxDrawdownPct: mdd * 100,
      startedAt: s.startedAt, cash: s.cash,
    };
  };
  P.reset = function (startBalance) {
    if (startBalance) this.params.startBalance = startBalance;
    this.state = fresh(this.params, this.now());
  };
  root.D3PaperEngine = PaperEngine;
})(typeof self !== "undefined" ? self : globalThis);
