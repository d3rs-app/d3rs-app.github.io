/* SCOUT AGENT: menemukan token Solana baru/trending dari sumber publik. Tidak menilai. */
(function () {
  "use strict";
  const BASE_SKIP = { So11111111111111111111111111111111111111112: 1, EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 1, Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 1 };
  function gtPools(r, source, out) {
    if (!r.ok || !r.data || !Array.isArray(r.data.data)) return;
    const inc = {};
    (r.data.included || []).forEach(function (x) { inc[x.id] = x.attributes || {}; });
    r.data.data.forEach(function (p) {
      const rel = p.relationships || {}, a = p.attributes || {};
      const bid = rel.base_token && rel.base_token.data && rel.base_token.data.id || "";
      const qid = rel.quote_token && rel.quote_token.data && rel.quote_token.data.id || "";
      const mint = bid.replace(/^solana_/, ""), quote = qid.replace(/^solana_/, "");
      if (!D3U.isMint(mint) || BASE_SKIP[mint] || !BASE_SKIP[quote]) return;
      const t = inc[bid] || {};
      out.push({ mint: mint, symbol: String(t.symbol || (a.name || "").split(" / ")[0] || "?").trim().slice(0, 16), name: String(t.name || "").trim().slice(0, 60), pool: a.address || null,
        dex: rel.dex && rel.dex.data && rel.dex.data.id || null, createdAt: a.pool_created_at ? Date.parse(a.pool_created_at) : null,
        reserveUsd: D3U.num(a.reserve_in_usd), fdvUsd: D3U.num(a.fdv_usd), source: source });
    });
  }
  async function analyze() {
    const fetches = [], list = [];
    const r1 = await D3N.get("geckoterminal", "/api/v2/networks/solana/trending_pools?page=1&include=base_token");
    const srcs = []; let n0 = list.length;
    fetches.push(D3N.logEntry(r1)); gtPools(r1, "GeckoTerminal trending", list); srcs.push({ name: "GeckoTerminal trending", ok: r1.ok, count: list.length - n0, error: r1.error }); n0 = list.length;
    const r2 = await D3N.get("geckoterminal", "/api/v2/networks/solana/new_pools?page=1&include=base_token");
    fetches.push(D3N.logEntry(r2)); gtPools(r2, "GeckoTerminal new_pools", list); srcs.push({ name: "GeckoTerminal new_pools", ok: r2.ok, count: list.length - n0, error: r2.error }); n0 = list.length;
    const r3 = await D3N.get("dexscreener", "/token-profiles/latest/v1");
    fetches.push(D3N.logEntry(r3));
    srcs.push({ name: "DexScreener profil token", ok: r3.ok, count: 0, error: r3.error });
    if (r3.ok && Array.isArray(r3.data)) r3.data.forEach(function (p) {
      if (p.chainId === "solana" && D3U.isMint(p.tokenAddress) && !BASE_SKIP[p.tokenAddress]) list.push({ mint: p.tokenAddress, symbol: "?", name: "", pool: null, dex: null, createdAt: null, reserveUsd: null, fdvUsd: null, source: "DexScreener profiles" });
    });
    srcs[2].count = list.length - n0;
    const seen = new Map();
    list.forEach(function (c) {
      const e = seen.get(c.mint);
      if (e) { if (e.sources.indexOf(c.source) < 0) e.sources.push(c.source); if (e.symbol === "?" && c.symbol) e.symbol = c.symbol; if (!e.pool && c.pool) e.pool = c.pool; }
      else { c.sources = [c.source]; seen.set(c.mint, c); }
    });
    return { candidates: Array.from(seen.values()), fetch: fetches, sources: srcs };
  }
  self.AGENT = { analyze: analyze };
})();
