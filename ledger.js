/* D3RS buku besar PAPER (append-only). SATU-SATUNYA sumber kebenaran untuk kas, posisi, trade tertutup, PNL terealisasi dan win rate.
   Semua fungsi murni. Entri: INIT | BUY | SELL_PARTIAL | SELL. Tidak ada angka kas yang diubah di luar entri ini. */
(function (root) {
  "use strict";
  const EPS = 1e-6;
  function init(start, t) { return [{ seq: 1, t: t, type: "INIT", cashDelta: start }]; }
  function append(ledger, e) { e.seq = ledger.length + 1; ledger.push(e); return e; }
  /* Hitung ulang SEMUA dari ledger. */
  function replay(ledger) {
    let cash = 0, start = 0; const pos = {}, closed = [], errors = [];
    (ledger || []).forEach(function (e, i) {
      if (e.seq !== i + 1) errors.push("urutan seq rusak di " + (i + 1));
      cash += e.cashDelta || 0;
      if (e.type === "INIT") { start = e.cashDelta; return; }
      if (e.type === "FEE") return;   // biaya transaksi gagal: hanya mengurangi kas
      let p = pos[e.mint];
      if (e.type === "BUY") {
        if (p) errors.push("BUY ganda " + e.mint);
        pos[e.mint] = { id: e.id, mint: e.mint, symbol: e.symbol, qty: e.qty, costTotal: e.cost, costLeft: e.cost, proceeds: 0, openedAt: e.t, book: e.book };
        return;
      }
      if (!p) { errors.push(e.type + " tanpa posisi " + e.mint); return; }
      p.qty -= e.qty; p.costLeft -= e.costOut; p.proceeds += e.cashDelta;
      if (e.type === "SELL") {
        if (Math.abs(p.qty) > 1e-9 * Math.max(1, e.qty)) errors.push("SELL tidak menutup qty penuh " + e.mint);
        const pnl = p.proceeds - p.costTotal;
        closed.push({ id: p.id, mint: p.mint, symbol: p.symbol, openedAt: p.openedAt, closedAt: e.t, costUsd: p.costTotal, proceedsUsd: p.proceeds, pnlUsd: pnl, pnlPct: p.costTotal > 0 ? pnl / p.costTotal * 100 : 0, reason: e.reason });
        delete pos[e.mint];
      }
    });
    return { start: start, cash: cash, positions: pos, closed: closed, errors: errors, buys: (ledger || []).filter(function (e) { return e.type === "BUY"; }).length, n: (ledger || []).length };
  }
  /* Bandingkan state yang tersimpan dengan hasil replay ledger. */
  function reconcile(state) {
    const r = replay(state.ledger), diffs = r.errors.slice();
    if (Math.abs(r.cash - state.cash) > EPS) diffs.push("kas state " + state.cash.toFixed(6) + " ≠ ledger " + r.cash.toFixed(6));
    const a = Object.keys(state.positions).sort().join(","), b = Object.keys(r.positions).sort().join(",");
    if (a !== b) diffs.push("daftar posisi state ≠ ledger");
    else Object.keys(r.positions).forEach(function (m) { if (Math.abs(r.positions[m].qty - state.positions[m].qty) > 1e-9 * Math.max(1, r.positions[m].qty)) diffs.push("qty " + m.slice(0, 6) + " beda"); });
    if (r.closed.length !== state.closed.length) diffs.push("jumlah trade tertutup state " + state.closed.length + " ≠ ledger " + r.closed.length);
    return { ok: diffs.length === 0, diffs: diffs, replay: r };
  }
  /* Migrasi state lama (v0.4.0, tanpa ledger): bentuk ledger dari trade/posisi yang ada. Ditandai legacy. */
  function fromLegacy(state) {
    const L = init(state.startBalance, state.startedAt || Date.now());
    L[0].legacy = true;
    (state.closed || []).forEach(function (t) {
      append(L, { type: "BUY", t: t.openedAt, id: t.id, mint: t.mint, symbol: t.symbol, qty: 1, cost: t.costUsd, cashDelta: -t.costUsd, legacy: true });
      append(L, { type: "SELL", t: t.closedAt, id: t.id, mint: t.mint, symbol: t.symbol, qty: 1, costOut: t.costUsd, cashDelta: t.proceedsUsd, reason: t.reason, legacy: true });
    });
    Object.keys(state.positions || {}).forEach(function (m) { const p = state.positions[m]; append(L, { type: "BUY", t: p.openedAt, id: p.id, mint: m, symbol: p.symbol, qty: p.qty, cost: p.costUsd, cashDelta: -p.costUsd, legacy: true }); });
    return L;
  }
  root.D3L = { init: init, append: append, replay: replay, reconcile: reconcile, fromLegacy: fromLegacy };
})(typeof self !== "undefined" ? self : globalThis);
