/* PERFORMANCE & REPORTING: ringkasan hasil SIMULASI dan pola kesalahan. */
(function () {
  "use strict";
  async function analyze(p) {
    const st = p.stats || {}, tr = p.trades || [], dc = p.decisions || {};
    const lines = [], mistakes = [];
    lines.push("Ekuitas simulasi $" + (st.equity || 0).toFixed(2) + " (" + ((st.pnlPct || 0) >= 0 ? "+" : "") + (st.pnlPct || 0).toFixed(2) + "%) dari modal virtual $" + (st.start || 0).toFixed(0));
    lines.push("Trade tertutup " + (st.closedCount || 0) + ", win rate " + (st.winRate == null ? "UNKNOWN (belum ada trade)" : st.winRate.toFixed(1) + "%") + ", max drawdown " + (st.maxDrawdownPct || 0).toFixed(2) + "%");
    lines.push("Keputusan: " + Object.keys(dc).map(function (k) { return k + " " + dc[k]; }).join(", "));
    const byReason = {};
    tr.forEach(function (t) { byReason[t.reason] = (byReason[t.reason] || 0) + 1; });
    const sl = tr.filter(function (t) { return /stop loss/.test(t.reason); });
    if (sl.length >= 3 && sl.length / tr.length > 0.5) mistakes.push("Lebih dari separuh trade kena stop loss: ambang skor beli mungkin terlalu rendah (HYPOTHESIS)");
    const rug = tr.filter(function (t) { return /rugged|runtuh/.test(t.reason); });
    if (rug.length) mistakes.push(rug.length + " trade keluar karena likuiditas runtuh/rug: Risk Guard melewatkan sesuatu (perlu ditinjau)");
    const fees = tr.reduce(function (a, t) { return a + (t.feesUsd || 0); }, 0);
    if (tr.length) lines.push("Total biaya simulasi $" + fees.toFixed(2) + " (ESTIMATE)");
    if (!tr.length) mistakes.push("Belum ada trade tertutup; belum ada pola yang bisa dinilai");
    return { lines: lines, mistakes: mistakes, exitReasons: byReason, agentAccuracy: "UNKNOWN (butuh replay A8, PENDING)" };
  }
  self.AGENT = { analyze: analyze };
})();
