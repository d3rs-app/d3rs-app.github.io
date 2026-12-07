/* D3RS skor 0-100 atas 7 dimensi. Dimensi yang datanya tidak ada = UNKNOWN (tidak dihitung 0).
   Bobot = ESTIMATE (bagian 7.3 AUDIT-PLAN). Skor bukan jaminan dan bukan saran transaksi. */
(function (root) {
  "use strict";
  /* v0.5.0 (review strategi mt5 #1): keamanan (likuiditas+kontrak+holder) = GATE, bukan alpha: bobot turun ke ~32% dari skor. Momentum/arus 5 mnt + aktivitas = ~68%. "Keandalan data" DIKELUARKAN dari skor (kualitas data bukan edge); tetap tampil sebagai info dan lewat batas cakupan. Semua bobot = ESTIMATE/HYPOTHESIS. */
  const WEIGHTS = { liquidity: 10, activity: 20, holders: 8, contract: 10, momentum: 40, smartMoney: 12 };
  const INFO_ONLY = ["reliability"];
  const MIN_COVERAGE = 50;
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function dims(rep) {
    const m = rep.market || {}, s = rep.smart || {}, r = rep.risk || {}, d = rep.debate || {};
    const out = {};
    // 1 Liquidity quality
    if (m.liquidityUsd != null && m.liquidityUsd > 0) {
      let v = (Math.log10(m.liquidityUsd) - 3.5) / 2.5 * 100;
      const cap = m.marketCap != null ? m.marketCap : m.fdv;
      if (cap != null && cap > 0 && m.liquidityUsd / cap < 0.02) v -= 20;
      out.liquidity = { value: Math.round(clamp(v, 0, 100)), label: m.labels && m.labels.liquidity || "ESTIMATE" };
    } else out.liquidity = { value: null, label: "UNKNOWN" };
    // 2 Market activity
    const h1 = m.txns && m.txns.h1;
    if (h1 && h1.buys != null && h1.sells != null && m.volume && m.volume.h1 != null && m.liquidityUsd) {
      const t = h1.buys + h1.sells;
      const v = Math.log10(t + 1) / Math.log10(500) * 60 + clamp(m.volume.h1 / m.liquidityUsd * 40, 0, 40);
      out.activity = { value: Math.round(clamp(v, 0, 100)), label: "VERIFIED" };
    } else out.activity = { value: null, label: "UNKNOWN" };
    // 3 Holder distribution (tanpa akun pool)
    if (s.topNonPoolPct != null && s.top10NonPoolPct != null) {
      const v = 100 - Math.max(0, s.topNonPoolPct - 5) * 2.5 - Math.max(0, s.top10NonPoolPct - 20) * 1;
      out.holders = { value: Math.round(clamp(v, 0, 100)), label: "ESTIMATE" };
    } else out.holders = { value: null, label: "UNKNOWN" };
    // 4 Contract risk (100 = paling aman)
    if (r.contractKnown) {
      let v = 100;
      if (r.authorities && (r.authorities.mint || r.authorities.freeze)) v = 0;
      v -= 35 * (r.dangerCount || 0) + 8 * (r.warnCount || 0);
      if (r.lpLockedPct != null && r.lpLockedPct < 50) v -= 20;
      out.contract = { value: Math.round(clamp(v, 0, 100)), label: r.labels && r.labels.authorities || "ESTIMATE" };
    } else out.contract = { value: null, label: "UNKNOWN" };
    // 5 Momentum
    if (m.momentum && m.momentum.value != null) out.momentum = { value: Math.round(m.momentum.value), label: "ESTIMATE" };
    else out.momentum = { value: null, label: "UNKNOWN" };
    // 6 Smart money evidence: BLOCKED (butuh indexer berbayar)
    out.smartMoney = { value: null, label: "UNKNOWN" };
    // 7 Data reliability
    const all = [].concat(m.fetch || [], s.fetch || [], r.fetch || []);
    if (all.length) {
      const ok = all.filter(function (x) { return x.ok; }).length;
      const v = ok / all.length * 100 - (d.penalty || 0);
      out.reliability = { value: Math.round(clamp(v, 0, 100)), label: "ESTIMATE" };
    } else out.reliability = { value: null, label: "UNKNOWN" };
    return out;
  }
  function score(rep) {
    const ds = dims(rep);
    let sum = 0, w = 0;
    Object.keys(WEIGHTS).forEach(function (k) {
      if (ds[k].value != null) { sum += ds[k].value * WEIGHTS[k]; w += WEIGHTS[k]; }
    });
    const coverage = w;
    let total = w ? Math.round(sum / w) : null;
    let why = null;
    if (ds.contract.value == null) { total = null; why = "Data kontrak UNKNOWN"; }
    else if (ds.liquidity.value == null) { total = null; why = "Data likuiditas UNKNOWN"; }
    else if (coverage < MIN_COVERAGE) { total = null; why = "Cakupan data " + coverage + "% (< " + MIN_COVERAGE + "%)"; }
    return { total: total, coverage: coverage, dims: ds, unknownReason: why };
  }
  /* Klasifikasi. Veto Risk Guard selalu menang. */
  function classify(sc, riskVeto) {
    if (riskVeto) return "AVOID";
    if (sc.total == null) return "SKIPPED";
    if (sc.total >= 65) return "PAPER BUY";
    if (sc.total >= 50) return "WATCHLIST";
    return "SKIPPED";
  }
  root.D3S = { INFO_ONLY: INFO_ONLY, WEIGHTS: WEIGHTS, MIN_COVERAGE: MIN_COVERAGE, dims: dims, score: score, classify: classify };
})(typeof self !== "undefined" ? self : globalThis);
