/* DEBATE & VALIDATION: mencari kontradiksi antar laporan. Hanya bisa MENURUNKAN keputusan. */
(function () {
  "use strict";
  async function analyze(p) {
    const m = p.market || {}, s = p.smart || {}, r = p.risk || {};
    const c = [];
    if (m.priceDiffPct != null && m.priceDiffPct > 10) c.push({ severity: "major", text: "Harga DexScreener vs Jupiter beda " + m.priceDiffPct.toFixed(1) + "%" });
    if (r.authorities && r.authorities.disagree) c.push({ severity: "major", text: "Otoritas token: RugCheck dan RPC tidak sepakat" });
    if (m.liquidityUsd != null && r.rcLiquidityUsd != null) {
      const mm = Math.abs(m.liquidityUsd - r.rcLiquidityUsd) / Math.max(m.liquidityUsd, r.rcLiquidityUsd) * 100;
      if (mm > 30) c.push({ severity: "major", text: "Likuiditas DexScreener vs RugCheck beda " + mm.toFixed(0) + "%" });
    }
    if (s.topNonPoolPct != null && r.topNonPoolPct != null && Math.abs(s.topNonPoolPct - r.topNonPoolPct) > 2) c.push({ severity: "minor", text: "Smart Money dan Risk Guard menghitung holder teratas berbeda" });
    const h1 = m.txns && m.txns.h1;
    if (h1 && m.volume && m.volume.h1 != null) {
      const t = (h1.buys || 0) + (h1.sells || 0);
      if (t > 0 && m.volume.h1 / t > 5000) c.push({ severity: "minor", label: "HYPOTHESIS", text: "Rata-rata transaksi > $5.000/tx dalam 1 jam: kemungkinan wash trading" });
      if (t > 20 && h1.buys / t > 0.7 && m.priceChange && m.priceChange.h1 != null && m.priceChange.h1 < -10) c.push({ severity: "minor", label: "HYPOTHESIS", text: "Banyak beli tapi harga turun: kemungkinan distribusi" });
    }
    if (m.momentum && m.momentum.value == null) c.push({ severity: "info", text: "Momentum UNKNOWN: " + (m.momentum.why || "") });
    const major = c.filter(function (x) { return x.severity === "major"; }).length;
    const minor = c.filter(function (x) { return x.severity === "minor"; }).length;
    return { contradictions: c, penalty: major * 15 + minor * 5, downgrade: major >= 1, verdict: major ? "RAGU (kontradiksi besar)" : minor ? "CATATAN" : "KONSISTEN" };
  }
  self.AGENT = { analyze: analyze };
})();
