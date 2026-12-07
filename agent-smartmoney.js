/* SMART MONEY INTELLIGENCE: distribusi holder (tanpa akun pool), insider, kreator.
   Pelacakan wallet "smart money" BUTUH indexer berbayar -> selalu UNKNOWN (BLOCKED). */
(function () {
  "use strict";
  async function analyze(p) {
    const mint = p.mint, fetches = [];
    if (!D3U.isMint(mint)) throw new Error("mint tidak sah");
    const r = p.rcReport && typeof p.rcReport.ok === "boolean" ? p.rcReport : await D3N.get("rugcheck", "/v1/tokens/" + mint + "/report");
    fetches.push(D3N.logEntry(r));
    const base = { ok: false, mint: mint, holderCount: null, topNonPoolPct: null, top10NonPoolPct: null, insiderPct: null, creatorPct: null, excluded: [], hypotheses: [],
      smartMoney: { status: "UNKNOWN", note: "Butuh indexer wallet berbayar (BLOCKED). Tidak ada data yang dikarang." }, fetch: fetches, errors: [] };
    if (!r.ok || !r.data) { base.errors.push("RugCheck: " + (r.error || "kosong")); return base; }
    const d = r.data;
    const pool = new Set();
    if (p.pairAddress) pool.add(p.pairAddress);
    (d.markets || []).forEach(function (m) { [m.pubkey, m.liquidityA, m.liquidityB].forEach(function (x) { if (x) pool.add(x); }); });
    const ka = d.knownAccounts || {};
    Object.keys(ka).forEach(function (k) { const t = ka[k] && ka[k].type; if (t === "AMM" || t === "LOCKER") pool.add(k); });
    Object.keys(d.lockers || {}).forEach(function (k) { pool.add(k); });
    const holders = Array.isArray(d.topHolders) ? d.topHolders : null;
    if (holders) {
      const keep = [];
      holders.forEach(function (h) { if (pool.has(h.owner) || pool.has(h.address)) base.excluded.push({ address: h.address, owner: h.owner, pct: h.pct }); else keep.push(h); });
      keep.sort(function (a, b) { return (b.pct || 0) - (a.pct || 0); });
      base.topNonPoolPct = keep.length ? keep[0].pct || 0 : 0;
      base.top10NonPoolPct = keep.slice(0, 10).reduce(function (a, h) { return a + (h.pct || 0); }, 0);
      base.insiderPct = keep.filter(function (h) { return h.insider; }).reduce(function (a, h) { return a + (h.pct || 0); }, 0);
    }
    base.holderCount = D3U.num(d.totalHolders);
    const sup = d.token && D3U.num(d.token.supply);
    if (sup && d.creatorBalance != null) base.creatorPct = D3U.num(d.creatorBalance) / sup * 100;
    if (d.graphInsidersDetected > 0) base.hypotheses.push({ label: "HYPOTHESIS", text: "RugCheck mendeteksi " + d.graphInsidersDetected + " jaringan insider: kemungkinan distribusi terkoordinasi." });
    if (base.top10NonPoolPct != null && base.top10NonPoolPct > 50) base.hypotheses.push({ label: "HYPOTHESIS", text: "10 holder teratas (non-pool) memegang " + base.top10NonPoolPct.toFixed(1) + "%: risiko aksi jual besar." });
    base.ok = holders != null;
    return base;
  }
  self.AGENT = { analyze: analyze };
})();
