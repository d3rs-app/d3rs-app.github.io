/* MARKET ANALYST: harga, likuiditas, volume, momentum. Harga dicek silang DexScreener vs Jupiter. */
(function () {
  "use strict";
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function bestPair(data, mint) {
    if (!Array.isArray(data)) return null;
    const ps = data.filter(function (p) { return p.chainId === "solana" && p.baseToken && p.baseToken.address === mint; });
    ps.sort(function (a, b) { return ((b.liquidity && b.liquidity.usd) || 0) - ((a.liquidity && a.liquidity.usd) || 0); });
    return ps[0] || null;
  }
  async function analyze(p) {
    const mint = p.mint, fetches = [], errors = [];
    if (!D3U.isMint(mint)) throw new Error("mint tidak sah");
    const rd = await D3N.get("dexscreener", "/tokens/v1/solana/" + mint);
    fetches.push(D3N.logEntry(rd));
    const rj = await D3N.get("jupiter", "/price/v3?ids=" + mint);
    fetches.push(D3N.logEntry(rj));
    const pair = rd.ok ? bestPair(rd.data, mint) : null;
    if (!pair) errors.push(rd.ok ? "DexScreener: tidak ada pair Solana" : "DexScreener: " + rd.error);
    const jp = rj.ok && rj.data && rj.data[mint] ? D3U.num(rj.data[mint].usdPrice) : null;
    if (jp == null) errors.push(rj.ok ? "Jupiter: harga tidak tersedia" : "Jupiter: " + rj.error);
    const dp = pair ? D3U.num(pair.priceUsd) : null;
    let priceLabel = "UNKNOWN", priceDiffPct = null;
    if (dp != null && jp != null) { priceDiffPct = Math.abs(dp - jp) / jp * 100; priceLabel = priceDiffPct <= 10 ? "VERIFIED" : "ESTIMATE"; }
    else if (dp != null || jp != null) priceLabel = "ESTIMATE";
    const now = Date.now();
    const created = pair && pair.pairCreatedAt ? pair.pairCreatedAt : null;
    const ageMin = created ? (now - created) / 60000 : null;
    const pc = pair && pair.priceChange || {}, tx = pair && pair.txns || {}, vol = pair && pair.volume || {};
    let mom = { value: null, why: "" };
    if (ageMin == null) mom.why = "umur pair tidak diketahui";
    else if (ageMin < 60) mom.why = "umur < 60 mnt (data momentum belum cukup)";
    else if (pc.h1 == null || !tx.h1) mom.why = "data perubahan harga 1 jam tidak ada";
    else {
      const t = (tx.h1.buys || 0) + (tx.h1.sells || 0);
      const br = t ? tx.h1.buys / t : 0.5;
      mom.value = clamp(50 + clamp(pc.h1, -50, 50) * 0.6 + (br - 0.5) * 40 + clamp(pc.h6 || 0, -100, 100) * 0.1, 0, 100);
    }
    const vola = (pc.m5 != null && pc.h1 != null) ? Math.abs(pc.m5) * 2 + Math.abs(pc.h1) : null;
    return {
      ok: !!pair, mint: mint,
      symbol: pair ? pair.baseToken.symbol : (p.symbol || "?"), name: pair ? pair.baseToken.name : (p.name || ""),
      pairAddress: pair ? pair.pairAddress : null, dexId: pair ? pair.dexId : null, url: pair ? pair.url : null,
      priceUsd: jp != null ? jp : dp, dexPriceUsd: dp, jupPriceUsd: jp, priceDiffPct: priceDiffPct,
      liquidityUsd: pair && pair.liquidity ? D3U.num(pair.liquidity.usd) : null,
      fdv: pair ? D3U.num(pair.fdv) : null, marketCap: pair ? D3U.num(pair.marketCap) : null,
      volume: { m5: D3U.num(vol.m5), h1: D3U.num(vol.h1), h6: D3U.num(vol.h6), h24: D3U.num(vol.h24) },
      priceChange: { m5: D3U.num(pc.m5), h1: D3U.num(pc.h1), h6: D3U.num(pc.h6), h24: D3U.num(pc.h24) },
      txns: { h1: tx.h1 || null, h24: tx.h24 || null },
      pairCreatedAt: created, ageMin: ageMin, momentum: mom, volatility: vola,
      labels: { price: priceLabel, liquidity: pair ? "ESTIMATE" : "UNKNOWN", mcap: pair && (pair.marketCap || pair.fdv) ? "ESTIMATE" : "UNKNOWN", momentum: mom.value == null ? "UNKNOWN" : "ESTIMATE" },
      fetchedAt: now, fetch: fetches, errors: errors,
    };
  }
  /* Harga untuk mark posisi & ticker (batch maks 30 mint). */
  async function quotes(p) {
    const mints = (p.mints || []).filter(D3U.isMint).slice(0, 30);
    const out = {}, fetches = [];
    if (mints.length) {
      const rd = await D3N.get("dexscreener", "/tokens/v1/solana/" + mints.join(","));
      fetches.push(D3N.logEntry(rd));
      mints.forEach(function (m) {
        const pr = rd.ok ? bestPair(rd.data, m) : null;
        if (pr) out[m] = { mint: m, symbol: pr.baseToken.symbol, priceUsd: D3U.num(pr.priceUsd), liquidityUsd: pr.liquidity ? D3U.num(pr.liquidity.usd) : null, change24: pr.priceChange ? D3U.num(pr.priceChange.h24) : null, fetchedAt: rd.fetchedAt };
      });
    }
    let sol = null;
    if (p.withSol) {
      const rs = await D3N.get("jupiter", "/price/v3?ids=So11111111111111111111111111111111111111112");
      fetches.push(D3N.logEntry(rs));
      const s = rs.ok && rs.data && rs.data.So11111111111111111111111111111111111111112;
      if (s) sol = { priceUsd: D3U.num(s.usdPrice), change24: D3U.num(s.priceChange24h), fetchedAt: rs.fetchedAt };
    }
    return { quotes: out, sol: sol, fetch: fetches };
  }
  self.AGENT = { analyze: analyze, handle: function (type, p) { if (type === "quotes") return quotes(p); throw new Error("tipe tidak dikenal"); } };
})();
