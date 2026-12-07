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
  /* Cadangan: GeckoTerminal /tokens/<mint>/pools -> bentuk "pair" yang sama dengan DexScreener. 1 sumber = ESTIMATE. */
  async function geckoPair(mint, fetches, errors) {
    const r = await D3N.get("geckoterminal", "/api/v2/networks/solana/tokens/" + mint + "/pools?page=1&include=base_token");
    fetches.push(D3N.logEntry(r));
    if (!r.ok || !r.data || !Array.isArray(r.data.data)) { errors.push("GeckoTerminal: " + (r.error || "kosong")); return null; }
    const inc = {}; (r.data.included || []).forEach(function (x) { inc[x.id] = x.attributes || {}; });
    const ps = r.data.data.filter(function (x) { const b = x.relationships && x.relationships.base_token && x.relationships.base_token.data && x.relationships.base_token.data.id; return b === "solana_" + mint; })
      .sort(function (a, b) { return (D3U.num(b.attributes.reserve_in_usd) || 0) - (D3U.num(a.attributes.reserve_in_usd) || 0); });
    if (!ps.length) { errors.push("GeckoTerminal: tidak ada pool dengan token ini sebagai base"); return null; }
    const a = ps[0].attributes, t = inc["solana_" + mint] || {}, tx = a.transactions || {}, vol = a.volume_usd || {}, pc = a.price_change_percentage || {};
    const tr = function (k) { return tx[k] ? { buys: tx[k].buys, sells: tx[k].sells, buyers: tx[k].buyers, sellers: tx[k].sellers } : undefined; };
    return { chainId: "solana", fallback: true, pairAddress: a.address, dexId: ps[0].relationships && ps[0].relationships.dex && ps[0].relationships.dex.data && ps[0].relationships.dex.data.id || null,
      url: "https://www.geckoterminal.com/solana/pools/" + a.address, baseToken: { address: mint, symbol: t.symbol || "?", name: t.name || "" },
      priceUsd: a.base_token_price_usd, liquidity: { usd: a.reserve_in_usd }, fdv: a.fdv_usd, marketCap: a.market_cap_usd,
      volume: { m5: vol.m5, h1: vol.h1, h6: vol.h6, h24: vol.h24 }, priceChange: { m5: pc.m5, h1: pc.h1, h6: pc.h6, h24: pc.h24 }, txns: { m5: tr("m5"), h1: tr("h1"), h24: tr("h24") },
      pairCreatedAt: a.pool_created_at ? Date.parse(a.pool_created_at) : null };
  }
  async function analyze(p) {
    const mint = p.mint, fetches = [], errors = [];
    if (!D3U.isMint(mint)) throw new Error("mint tidak sah");
    const rd = await D3N.get("dexscreener", "/tokens/v1/solana/" + mint);
    fetches.push(D3N.logEntry(rd));
    const rj = await D3N.get("jupiter", "/price/v3?ids=" + mint);
    fetches.push(D3N.logEntry(rj));
    let pair = rd.ok ? bestPair(rd.data, mint) : null, source = pair ? "DexScreener" : null;
    if (!pair) errors.push(rd.ok ? "DexScreener: tidak ada pair Solana (token mungkin terlalu baru)" : "DexScreener: " + rd.error);
    if (!pair) { pair = await geckoPair(mint, fetches, errors); if (pair) source = "GeckoTerminal (cadangan)"; }
    const jp = rj.ok && rj.data && rj.data[mint] ? D3U.num(rj.data[mint].usdPrice) : null;
    if (jp == null) errors.push(rj.ok ? "Jupiter: harga tidak tersedia" : "Jupiter: " + rj.error);
    const dp = pair ? D3U.num(pair.priceUsd) : null;
    let priceLabel = "UNKNOWN", priceDiffPct = null;
    if (dp != null && jp != null) { priceDiffPct = Math.abs(dp - jp) / jp * 100; priceLabel = priceDiffPct > 20 ? "DATA CONFLICT" : priceDiffPct <= 10 ? "VERIFIED" : "ESTIMATE"; }
    else if (dp != null || jp != null) priceLabel = "ESTIMATE";
    const now = Date.now();
    const created = pair && pair.pairCreatedAt ? pair.pairCreatedAt : null;
    const ageMin = created ? (now - created) / 60000 : null;
    const pc = pair && pair.priceChange || {}, tx = pair && pair.txns || {}, vol = pair && pair.volume || {};
    /* Momentum/arus (v0.5.0): dari data 5 mnt + 1 jam, tersedia juga untuk token < 60 mnt. Penalti kejar-harga di atas +120% h1. ESTIMATE/HYPOTHESIS. */
    let mom = { value: null, why: "", basis: null };
    const t5 = tx.m5 ? (tx.m5.buys || 0) + (tx.m5.sells || 0) : 0, t1 = tx.h1 ? (tx.h1.buys || 0) + (tx.h1.sells || 0) : 0;
    const br5 = t5 >= 5 ? tx.m5.buys / t5 : null, br1 = t1 >= 10 ? tx.h1.buys / t1 : null;
    const accel = vol.m5 != null && vol.h1 > 0 ? vol.m5 * 12 / vol.h1 : null;
    if (br5 == null && br1 == null && pc.m5 == null && pc.h1 == null) mom.why = "data arus 5 mnt/1 jam tidak ada";
    else {
      let v = 50; const parts = [];
      if (br5 != null) { v += (br5 - 0.5) * 60; parts.push("rasio beli 5m " + br5.toFixed(2)); } else if (br1 != null) { v += (br1 - 0.5) * 40; parts.push("rasio beli 1j " + br1.toFixed(2)); }
      if (pc.m5 != null) { v += clamp(pc.m5, -15, 15); parts.push("harga 5m " + pc.m5 + "%"); }
      if (accel != null) { v += clamp((accel - 1) * 8, -10, 15); parts.push("percepatan " + accel.toFixed(1) + "x"); }
      if (pc.h1 != null) { v += clamp(pc.h1, -50, 50) * 0.3; if (pc.h1 > 120) v -= Math.min(30, (pc.h1 - 120) * 0.3); }
      mom.value = clamp(v, 0, 100); mom.basis = (br5 != null || pc.m5 != null ? "5 mnt" : "1 jam") + (ageMin != null && ageMin < 60 ? " (token < 60 mnt)" : ""); mom.why = parts.join(", ");
    }
    const vola = (pc.m5 != null && pc.h1 != null) ? Math.abs(pc.m5) * 2 + Math.abs(pc.h1) : null;
    return {
      ok: !!pair, mint: mint, source: source, dataStatus: !pair ? "TIDAK TERSEDIA" : (source === "DexScreener" && jp != null ? "OK" : "SEBAGIAN"), unavailableReason: pair ? null : errors.join("; "),
      uniqueBuyers: { m5: pair && pair.txns && pair.txns.m5 && pair.txns.m5.buyers != null ? pair.txns.m5.buyers : null, h1: pair && pair.txns && pair.txns.h1 && pair.txns.h1.buyers != null ? pair.txns.h1.buyers : null },
      symbol: pair ? pair.baseToken.symbol : (p.symbol || "?"), name: pair ? pair.baseToken.name : (p.name || ""),
      pairAddress: pair ? pair.pairAddress : null, dexId: pair ? pair.dexId : null, url: pair ? pair.url : null,
      priceUsd: dp != null ? dp : jp, dexPriceUsd: dp, dataConflict: priceDiffPct != null && priceDiffPct > 20, pumpToken: /pump$/.test(mint) || (pair && pair.dexId === "pumpswap"), jupPriceUsd: jp, priceDiffPct: priceDiffPct,
      liquidityUsd: pair && pair.liquidity ? D3U.num(pair.liquidity.usd) : null,
      fdv: pair ? D3U.num(pair.fdv) : null, marketCap: pair ? D3U.num(pair.marketCap) : null,
      volume: { m5: D3U.num(vol.m5), h1: D3U.num(vol.h1), h6: D3U.num(vol.h6), h24: D3U.num(vol.h24) },
      priceChange: { m5: D3U.num(pc.m5), h1: D3U.num(pc.h1), h6: D3U.num(pc.h6), h24: D3U.num(pc.h24) },
      txns: { m5: tx.m5 || null, h1: tx.h1 || null, h24: tx.h24 || null },
      logo: pair ? (D3U.safeImgUrl(pair.info && pair.info.imageUrl) || null) : null,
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
        if (pr) out[m] = { mint: m, symbol: pr.baseToken.symbol, priceUsd: D3U.num(pr.priceUsd), liquidityUsd: pr.liquidity ? D3U.num(pr.liquidity.usd) : null, change24: pr.priceChange ? D3U.num(pr.priceChange.h24) : null, source: "DexScreener (mid)", fetchedAt: rd.fetchedAt, dexId: pr.dexId, pump: /pump$/.test(m) || pr.dexId === "pumpswap", pairCreatedAt: pr.pairCreatedAt || null, fdv: D3U.num(pr.fdv), marketCap: D3U.num(pr.marketCap), logo: D3U.safeImgUrl(pr.info && pr.info.imageUrl) || null, fetchedAt: rd.fetchedAt };
      });
    }
    /* Cadangan harga untuk mint yang tidak ada di DexScreener: Jupiter price v3 (1 panggilan batch). Tanpa likuiditas. */
    const missing = mints.filter(function (m) { return !out[m]; });
    if (missing.length) {
      const rj = await D3N.get("jupiter", "/price/v3?ids=" + missing.join(","));
      fetches.push(D3N.logEntry(rj));
      missing.forEach(function (m) {
        const x = rj.ok && rj.data && rj.data[m];
        const pr = x ? D3U.num(x.usdPrice) : null;
        if (pr > 0) out[m] = { mint: m, symbol: null, priceUsd: pr, liquidityUsd: null, change24: D3U.num(x.priceChange24h), source: "Jupiter (cadangan)", fetchedAt: rj.fetchedAt };
      });
    }
    /* v0.5.1 (QA B4): cek silang pada kuotasi segar untuk fill: harga Jupiter vs DexScreener; selisih > 20% = DATA CONFLICT. Jupiter gagal = tidak diketahui (bukan konflik). */
    if (p.cross) {
      const have = mints.filter(function (m) { return out[m] && out[m].source === "DexScreener (mid)"; });
      if (have.length) {
        const rc = await D3N.get("jupiter", "/price/v3?ids=" + have.join(","));
        fetches.push(D3N.logEntry(rc));
        have.forEach(function (m) {
          const x = rc.ok && rc.data && rc.data[m], jp = x ? D3U.num(x.usdPrice) : null, dp = out[m].priceUsd;
          if (jp > 0 && dp > 0) { out[m].jupPriceUsd = jp; out[m].priceDiffPct = Math.abs(dp / jp - 1) * 100; out[m].dataConflict = out[m].priceDiffPct > 20; }
          else out[m].crossUnknown = true;
        });
      }
    }
    let sol = null;
    if (p.withSol) {
      const rs = await D3N.get("jupiter", "/price/v3?ids=So11111111111111111111111111111111111111112");
      fetches.push(D3N.logEntry(rs));
      const s = rs.ok && rs.data && rs.data.So11111111111111111111111111111111111111112;
      if (s) sol = { priceUsd: D3U.num(s.usdPrice), change24: D3U.num(s.priceChange24h), fetchedAt: rs.fetchedAt };
    }
    return { quotes: out, sol: sol, fetch: fetches, dexOk: !!(mints.length && fetches[0] && fetches[0].ok) };
  }
  /* Logo cadangan dari Jupiter Tokens API (hanya baca). Hanya dipanggil untuk token yang benar-benar dibeli dan belum punya logo dari DexScreener. */
  async function logo(p) {
    if (!D3U.isMint(p.mint)) throw new Error("mint tidak sah");
    const r = await D3N.get("jupiter", "/tokens/v2/search?query=" + p.mint);
    let url = null;
    if (r.ok && Array.isArray(r.data)) { const it = r.data.filter(function (x) { return x && x.id === p.mint; })[0]; if (it) url = D3U.safeImgUrl(it.icon); }
    return { mint: p.mint, url: url, source: "Jupiter Tokens API", fetch: [D3N.logEntry(r)] };
  }
  /* Uji kemampuan-jual (sellability): kuotasi jual Jupiter (hanya-baca) untuk ukuran posisi. Tidak ada rute = tidak bisa dijual = AVOID. */
  async function sellquote(p) {
    if (!D3U.isMint(p.mint)) throw new Error("mint tidak sah");
    const fetches = [];
    const usd = Number(p.usd) > 0 ? Number(p.usd) : 10, price = Number(p.priceUsd);
    if (!(price > 0)) return { ok: false, unknown: true, reason: "harga tidak ada untuk menghitung ukuran kuotasi", fetch: fetches };
    const rs = await D3N.get("jupiter", "/tokens/v2/search?query=" + p.mint); fetches.push(D3N.logEntry(rs));
    const it = rs.ok && Array.isArray(rs.data) ? rs.data.filter(function (x) { return x && x.id === p.mint; })[0] : null;
    const dec = it && Number.isInteger(it.decimals) ? it.decimals : (/pump$/.test(p.mint) ? 6 : null);
    if (dec == null) return { ok: false, unknown: true, reason: "desimal token tidak diketahui", fetch: fetches };
    const amount = Math.floor(usd / price * Math.pow(10, dec));
    const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    const rq = await D3N.get("jupiter", "/swap/v1/quote?inputMint=" + p.mint + "&outputMint=" + USDC + "&amount=" + amount + "&slippageBps=300"); fetches.push(D3N.logEntry(rq));
    if (!rq.ok) {
      const txt = String(rq.error || "") + " " + JSON.stringify(rq.data || "");
      if (/ROUTE|route|TOKEN_NOT_TRADABLE|not tradable/i.test(txt) || rq.status === 400 || rq.status === 404) return { ok: false, noRoute: true, reason: "Jupiter: tidak ada rute jual (" + String(rq.error || rq.status).slice(0, 80) + ")", fetch: fetches };
      return { ok: false, unknown: true, reason: "Jupiter quote gagal: " + String(rq.error).slice(0, 80), fetch: fetches };
    }
    const q = rq.data || {}, out = Number(q.outAmount) / 1e6, imp = q.priceImpactPct != null ? Math.abs(Number(q.priceImpactPct)) * 100 : null;
    if (!(out > 0)) return { ok: false, noRoute: true, reason: "Jupiter: outAmount 0", fetch: fetches };
    return { ok: true, usd: usd, outUsd: out, impactPct: imp, slipVsMidPct: (1 - out / usd) * 100, hops: Array.isArray(q.routePlan) ? q.routePlan.length : null, fetchedAt: rq.fetchedAt, fetch: fetches };
  }
  self.AGENT = { analyze: analyze, handle: function (type, p) { if (type === "quotes") return quotes(p); if (type === "logo") return logo(p); if (type === "sellquote") return sellquote(p); throw new Error("tipe tidak dikenal"); } };
})();
