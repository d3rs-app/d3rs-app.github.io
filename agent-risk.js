/* RISK GUARD: hak veto. Memegang kunci privat tiket (non-extractable, hanya di worker ini).
   Tanpa tiket bertanda tangan Risk Guard, paper engine menolak membuka/menutup posisi.
   Ambang = ESTIMATE untuk Paper Mode; lantai keras ada di kode ini. */
(function () {
  "use strict";
  const RULES = { maxTopHolderPct: 30, maxTop10Pct: 60, maxCreatorPct: 10, minLiquidityUsd: 5000, maxLiqMismatchPct: 30, minAgeMin: 20, minLpLockedPct: 50, maxTransferFeePct: 5, maxReportAgeMs: 5 * 60000, maxMarketAgeMs: 30000, ticketTtlMs: 60000, maxTicketUsd: 250 };
  let keys = null;
  const reports = new Map();
  async function ensureKeys() { if (!keys) keys = await D3T.generate(); return keys; }
  function nonPool(d, pairAddress) {
    const pool = new Set();
    if (pairAddress) pool.add(pairAddress);
    (d.markets || []).forEach(function (m) { [m.pubkey, m.liquidityA, m.liquidityB].forEach(function (x) { if (x) pool.add(x); }); });
    const ka = d.knownAccounts || {};
    Object.keys(ka).forEach(function (k) { const t = ka[k] && ka[k].type; if (t === "AMM" || t === "LOCKER") pool.add(k); });
    Object.keys(d.lockers || {}).forEach(function (k) { pool.add(k); });
    if (!Array.isArray(d.topHolders)) return null;
    return d.topHolders.filter(function (h) { return !(pool.has(h.owner) || pool.has(h.address)); }).sort(function (a, b) { return (b.pct || 0) - (a.pct || 0); });
  }
  async function analyze(p) {
    const mint = p.mint, fetches = [], reasons = [], flags = [];
    if (!D3U.isMint(mint)) throw new Error("mint tidak sah");
    await ensureKeys();
    const rc = p.rcReport && typeof p.rcReport.ok === "boolean" ? p.rcReport : await D3N.get("rugcheck", "/v1/tokens/" + mint + "/report");   // laporan RugCheck dibagi dari core (1 panggilan per token, bukan 2)
    fetches.push(D3N.logEntry(rc));
    const rpc = await D3N.rpc("getAccountInfo", [mint, { encoding: "jsonParsed", commitment: "confirmed" }]);
    fetches.push(D3N.logEntry(rpc));
    const veto = function (rule, text) { reasons.push({ rule: rule, text: text }); };
    const out = { ok: false, mint: mint, veto: false, reasons: reasons, flags: flags, contractKnown: false, authorities: { mint: null, freeze: null, source: [] , disagree: false },
      lpLockedPct: null, rugged: null, dangerCount: 0, warnCount: 0, risks: [], rcLiquidityUsd: null, topNonPoolPct: null, top10NonPoolPct: null, creatorPct: null,
      tokenProgram: null, extensions: {}, rcScore: null, labels: { authorities: "UNKNOWN" }, fetch: fetches, at: Date.now(), rules: RULES };
    // RPC (sumber kedua otoritas)
    let rpcInfo = null;
    if (rpc.ok && rpc.data && rpc.data.result && rpc.data.result.value) {
      const v = rpc.data.result.value;
      rpcInfo = v.data && v.data.parsed && v.data.parsed.info || null;
      out.tokenProgram = v.owner || null;
      out.authorities.source.push("PublicNode RPC");
    }
    if (!rc.ok || !rc.data) {
      veto("R15", "RugCheck tidak tersedia (" + (rc.error || "kosong") + "): risiko kontrak UNKNOWN -> diveto");
    } else {
      const d = rc.data;
      out.ok = true; out.contractKnown = true; out.authorities.source.push("RugCheck");
      const tok = d.token || {};
      const rcMint = tok.mintAuthority !== undefined ? tok.mintAuthority : d.mintAuthority;
      const rcFreeze = tok.freezeAuthority !== undefined ? tok.freezeAuthority : d.freezeAuthority;
      out.authorities.mint = rcMint || null; out.authorities.freeze = rcFreeze || null;
      if (rpcInfo) {
        if ((rpcInfo.mintAuthority || null) !== (rcMint || null) || (rpcInfo.freezeAuthority || null) !== (rcFreeze || null)) {
          out.authorities.disagree = true; veto("R1b", "Otoritas mint/freeze RugCheck dan RPC berbeda");
        } else out.labels.authorities = "VERIFIED";
      } else out.labels.authorities = "ESTIMATE";
      if (rcMint || (rpcInfo && rpcInfo.mintAuthority)) veto("R1", "Mint authority masih aktif");
      if (rcFreeze || (rpcInfo && rpcInfo.freezeAuthority)) veto("R2", "Freeze authority masih aktif");
      out.rugged = !!d.rugged;
      if (d.rugged) veto("R3", "RugCheck menandai token RUGGED");
      out.risks = (d.risks || []).map(function (r) { return { name: r.name, level: r.level, value: r.value }; });
      out.dangerCount = out.risks.filter(function (r) { return r.level === "danger"; }).length;
      out.warnCount = out.risks.filter(function (r) { return r.level === "warn"; }).length;
      if (out.dangerCount) veto("R4", "RugCheck risiko 'danger': " + out.risks.filter(function (r) { return r.level === "danger"; }).map(function (r) { return r.name; }).join(", "));
      let lp = null;
      (d.markets || []).forEach(function (m) { if (m.lp && m.lp.lpLockedPct != null) lp = Math.max(lp == null ? 0 : lp, m.lp.lpLockedPct); });
      out.lpLockedPct = lp;
      if (lp == null) veto("R5", "Status kunci LP UNKNOWN");
      else if (lp < RULES.minLpLockedPct) veto("R5", "LP terkunci hanya " + lp.toFixed(1) + "% (< " + RULES.minLpLockedPct + "%)");
      const holders = nonPool(d, p.pairAddress);
      if (!holders) veto("R6", "Data holder UNKNOWN");
      else {
        out.topNonPoolPct = holders.length ? holders[0].pct || 0 : 0;
        out.top10NonPoolPct = holders.slice(0, 10).reduce(function (a, h) { return a + (h.pct || 0); }, 0);
        if (out.topNonPoolPct > RULES.maxTopHolderPct) veto("R6", "Holder terbesar (non-pool) " + out.topNonPoolPct.toFixed(1) + "%");
        if (out.top10NonPoolPct > RULES.maxTop10Pct) veto("R6", "10 holder teratas (non-pool) " + out.top10NonPoolPct.toFixed(1) + "%");
        if (holders.some(function (h) { return h.insider; })) flags.push({ rule: "R12", text: "Ada holder bertanda insider (flag)" });
      }
      const sup = D3U.num(tok.supply);
      if (sup && d.creatorBalance != null) {
        out.creatorPct = D3U.num(d.creatorBalance) / sup * 100;
        if (out.creatorPct > RULES.maxCreatorPct) veto("R7", "Kreator memegang " + out.creatorPct.toFixed(1) + "%");
      }
      out.rcLiquidityUsd = D3U.num(d.totalMarketLiquidity);
      if (out.rcLiquidityUsd != null && out.rcLiquidityUsd <= 0) out.rcLiquidityUsd = null;   // 0 dari RugCheck = tidak ada data, BUKAN nilai
      if (out.rcLiquidityUsd == null) veto("R8", "Likuiditas (RugCheck) UNKNOWN (kosong/0)");
      else if (out.rcLiquidityUsd < RULES.minLiquidityUsd) veto("R8", "Likuiditas $" + Math.round(out.rcLiquidityUsd) + " (< $" + RULES.minLiquidityUsd + ")");
      const ext = d.token_extensions || {};
      out.extensions = { permanentDelegate: !!ext.permanentDelegate, nonTransferable: !!ext.nonTransferable, transferFee: ext.transferFeeConfig ? true : false, defaultFrozen: ext.defaultAccountState === "frozen" || (ext.defaultAccountState && ext.defaultAccountState.state === "frozen") || false, transferHook: !!(ext.transferHook && ext.transferHook.programId) };
      if (out.extensions.permanentDelegate) veto("R11", "Token-2022 permanentDelegate aktif");
      if (out.extensions.nonTransferable) veto("R11", "Token tidak bisa dipindah (nonTransferable)");
      if (out.extensions.defaultFrozen) veto("R11", "Akun token default FROZEN");
      if (out.extensions.transferHook) veto("R11", "Token-2022 transferHook aktif");
      const tf = d.transferFee && D3U.num(d.transferFee.pct);
      if (tf != null && tf > RULES.maxTransferFeePct) veto("R11", "Transfer fee " + tf + "%");
      out.rcScore = D3U.num(d.score_normalised);
    }
    out.veto = reasons.length > 0;
    out.hash = await D3U.sha256(D3U.canon({ mint: mint, reasons: reasons, at: out.at, lp: out.lpLockedPct, a: out.authorities }));
    reports.set(mint, out);
    if (reports.size > 300) reports.delete(reports.keys().next().value);
    return out;
  }
  async function authorize(p) {
    const k = await ensureKeys();
    const now = Date.now(), refuse = [];
    if (!D3U.isMint(p.mint)) return { ok: false, reasons: ["mint tidak sah"] };
    if (p.side !== "BUY" && p.side !== "SELL") return { ok: false, reasons: ["sisi tidak dikenal"] };
    if (p.side === "BUY") {
      const r = reports.get(p.mint), m = p.market || {};
      if (m.dataConflict) refuse.push("DATA CONFLICT sumber harga > 20% (DexScreener vs Jupiter) — trade dilewati");
      if (p.sellable === false) refuse.push("SELLABILITY: " + String(p.sellableWhy || "tidak ada rute jual Jupiter").slice(0, 120));
      if (p.dailyHalt) refuse.push("DAILY LOSS LIMIT HIT: " + String(p.dailyHalt).slice(0, 160));
      if (!r) refuse.push("R0 belum ada laporan Risk Guard sendiri untuk token ini");
      else {
        if (r.veto) refuse.push("Diveto: " + r.reasons.map(function (x) { return x.rule; }).join(","));
        if (now - r.at > RULES.maxReportAgeMs) refuse.push("R16 laporan risiko basi");
        if (m.liquidityUsd == null || r.rcLiquidityUsd == null) refuse.push("R9 likuiditas tidak bisa dicek silang (UNKNOWN)");
        else {
          const mm = Math.abs(m.liquidityUsd - r.rcLiquidityUsd) / Math.max(m.liquidityUsd, r.rcLiquidityUsd) * 100;
          if (mm > RULES.maxLiqMismatchPct) refuse.push("R9 likuiditas beda " + mm.toFixed(0) + "% (DexScreener vs RugCheck)");
          if (m.liquidityUsd < RULES.minLiquidityUsd) refuse.push("R8 likuiditas pasar < $" + RULES.minLiquidityUsd);
        }
      }
      if (!m.fetchedAt || now - m.fetchedAt > RULES.maxMarketAgeMs) refuse.push("R16 data pasar basi");
      if (m.ageMin == null) refuse.push("R10 umur pair UNKNOWN");
      else if (m.ageMin < RULES.minAgeMin) refuse.push("R10 token terlalu baru (" + Math.round(m.ageMin) + " mnt < " + RULES.minAgeMin + ")");
      if (!(m.priceUsd > 0)) refuse.push("harga UNKNOWN");
    }
    if (refuse.length) return { ok: false, reasons: refuse };
    if (p.dry) return { ok: true, dry: true };
    const r = reports.get(p.mint);
    const ticket = { v: 1, id: D3U.uuid(), issuer: "risk-guard", side: p.side, mint: p.mint, maxUsd: Math.min(Number(p.maxUsd) || 0, RULES.maxTicketUsd), riskReportHash: r ? r.hash : null, reason: p.reason || null, fraction: p.side === "SELL" && p.fraction != null ? Math.max(0.01, Math.min(1, Number(p.fraction) || 1)) : undefined, issuedAt: now, expiresAt: now + RULES.ticketTtlMs };
    const sig = await D3T.sign(k.privateKey, ticket);
    return { ok: true, ticket: ticket, sig: sig };
  }
  async function handle(type, p) {
    if (type === "publicKey") { const k = await ensureKeys(); return k.publicJwk; }
    if (type === "authorize") return authorize(p);
    if (type === "rules") return RULES;
    throw new Error("tipe tidak dikenal");
  }
  self.AGENT = { analyze: analyze, handle: handle };
})();
