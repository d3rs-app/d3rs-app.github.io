/* D3RS preset strategi PAPER. Tiga buku terpisah (Normal, Ketat, Agresif) memakai feed scanner yang sama.
   Preset hanya MENAMBAH syarat masuk. Risk Guard (veto + tiket) tetap wajib untuk semua buku dan tidak bisa dilewati.
   Semua ambang = ESTIMATE (belum dibuktikan oleh data). Data yang tidak ada (null) pada filter yang aktif = DITOLAK, bukan ditebak. */
(function (root) {
  "use strict";
  const MIN_SAMPLE = 20;
  const ORDER = ["momentum", "early", "breakout", "volflip", "rotation", "extreme"];
  const EXTRA = ["manual", "control"];   // buku non-profil: MANUAL (beli manual pengguna) dan CONTROL (entri acak pembanding, biaya sama)
  const ALL = ORDER.concat(EXTRA);
  /* HYPOTHESIS (review strategi mt5, bagian 10): SEMUA angka di bawah adalah hipotesis untuk DISANGKAL, bukan hasil terbukti; dibekukan sebelum run, jangan disetel pada hasil paper yang sama. Tidak ada janji win rate. */
  const COMMON = { smartMoney: "tag_if_available", requireJupiterPrice: true, maxPriceDiffPct: 3, minSellsH1: 10, maxVolLiqH1: 30, maxQuoteAgeSec: 20, requireSellQuote: true, maxSellImpactPct: 3 };   // LP terkunci >= 50% sudah ditegakkan Risk Guard R5 (veto)
  const ENG_COMMON = { maxExposurePct: 0.10, liqExit: 0.40, takeProfit: null, streakPause: { n: 4, min: 30 } };
  function E(o) { return Object.assign({}, COMMON, o); }
  function G(o) { return Object.assign({}, ENG_COMMON, o); }
  const PRESETS = {
    momentum: {
      id: "momentum", name: "Aggressive Momentum", label: "Aggressive Momentum", short: "Momentum", tag: "M", hypothesis: true,
      desc: "HYPOTHESIS: ikuti arus yang sudah terkonfirmasi pada token yang lewat dump pertama (umur 45–360 mnt). Ukuran 1%, SL -20%, TP +40%/+100%, trailing setelah tranche 1. Diperkirakan merugi bila bukti eksternal benar.",
      engine: G({ sizePct: 0.01, maxOpen: 4, tpLadder: [{ at: 0.4, sell: 0.4 }, { at: 1.0, sell: 0.3 }], stopLoss: 0.20, trailStart: 0.6, trailPct: 0.25, trailAfterTier: true, noProgress: { min: 20, gain: 0.10 }, timeStopMin: 90 }),
      entry: E({ categories: ["EXTREME OPPORTUNITY", "MOMENTUM"], minScore: 50, minCoverage: 50, minLiquidityUsd: 20000, minAgeMin: 45, maxAgeMin: 360, minAccel: 2.0, minTxnsM5: 30, minBuyRatioM5: 0.58, minChangeM5: 0, minChangeH1: 10, maxChangeH1: 120, maxImpactPct: 1.5, maxTopHolderPct: 15, maxTop10Pct: 40 }),
    },
    early: {
      id: "early", name: "Early Entry Simulation", label: "Early Entry Simulation", short: "Early", tag: "E", hypothesis: true,
      desc: "HYPOTHESIS / buku PENGUKUR: menguji klaim 'masuk awal lebih baik' pada ukuran 0,5% (umur 20–45 mnt; lantai R10 Risk Guard 20 mnt TIDAK diturunkan). SL -25%, TP +100% jual 55%, henti paksa 40 mnt.",
      engine: G({ sizePct: 0.005, maxOpen: 6, tpLadder: [{ at: 1.0, sell: 0.55 }], stopLoss: 0.25, trailStart: 1.0, trailPct: 0.30, noProgress: { min: 10, gain: 0.10 }, timeStopMin: 40 }),
      entry: E({ categories: ["EXTREME OPPORTUNITY", "MOMENTUM", "HIGH RISK"], minScore: 45, minCoverage: 50, minLiquidityUsd: 12000, minAgeMin: 20, maxAgeMin: 45, minAccel: 1.5, minTxnsM5: 20, minBuyRatioM5: 0.5, minChangeH1: -10, maxChangeH1: 80, maxImpactPct: 2, maxTopHolderPct: 15, maxTop10Pct: 40, rejectInsiderFlag: true }),
    },
    breakout: {
      id: "breakout", name: "Breakout Simulation", label: "Breakout Simulation", short: "Breakout", tag: "B", hypothesis: true,
      desc: "HYPOTHESIS: beli kekuatan terkonfirmasi di pool lebih tua (>= 120 mnt, likuiditas >= $30 rb). SL -18%, TP +40%/+100%. Syarat 'close 1-menit di atas high 30-menit' (OHLCV GeckoTerminal) = PENDING v0.5.1, belum diterapkan.",
      engine: G({ sizePct: 0.01, maxOpen: 4, tpLadder: [{ at: 0.4, sell: 0.35 }, { at: 1.0, sell: 0.35 }], stopLoss: 0.18, trailStart: 0.5, trailPct: 0.20, trailAfterTier: true, noProgress: { min: 30, gain: 0.10 }, timeStopMin: 120 }),
      entry: E({ categories: ["EXTREME OPPORTUNITY", "MOMENTUM"], minScore: 50, minCoverage: 50, minLiquidityUsd: 30000, minAgeMin: 120, minAccel: 2.5, minChangeM5: 3, minChangeH1: 20, maxChangeH1: 100, minTxnsH1: 80, minBuyRatioH1: 0.55, maxImpactPct: 1, maxTopHolderPct: 12, maxTop10Pct: 35 }),
    },
    volflip: {
      id: "volflip", name: "High Volatility Flip", label: "High Volatility Flip", short: "Vol Flip", tag: "V", hypothesis: true,
      desc: "HYPOTHESIS / stress test 'adakah yang menang atas biaya': flip pendek di pool volatil dan cukup dalam. SL -15%, TP +30% jual 60% / +70% jual 25%, henti paksa 30 mnt, jeda 15 mnt setelah rugi, 3 rugi beruntun = jeda 60 mnt. Diperkirakan rugi; pensiunkan jika setelah 40 trade batas atas CI ekspektasi < 0.",
      engine: G({ sizePct: 0.0075, maxOpen: 5, tpLadder: [{ at: 0.3, sell: 0.6 }, { at: 0.7, sell: 0.25 }], stopLoss: 0.15, trailStart: 0.3, trailPct: 0.15, trailAfterTier: true, noProgress: { min: 8, gain: 0.10 }, timeStopMin: 30, cooldownAfterLossMin: 15, streakPause: { n: 3, min: 60 } }),
      entry: E({ categories: ["EXTREME OPPORTUNITY", "MOMENTUM", "HIGH RISK"], minScore: 45, minCoverage: 50, minLiquidityUsd: 25000, minAgeMin: 30, maxAgeMin: 360, minVolatility: 15, minTxnsM5: 30, minBuyRatioM5: 0.5, minChangeH1: -15, maxChangeH1: 150, maxImpactPct: 1.5, maxTopHolderPct: 15, maxTop10Pct: 40 }),
    },
    rotation: {
      id: "rotation", name: "Multi-Token Rotation", label: "Multi-Token Rotation", short: "Rotasi", tag: "R", hypothesis: true,
      desc: "HYPOTHESIS: buku diversifikasi keyakinan rendah (<= 8 posisi, 0,75% tiap posisi, eksposur <= 6%); juga mendekati pembanding. Rotasi hanya jika posisi terburuk <= -10% dan ditahan >= 10 mnt (maks 3 rotasi/jam).",
      engine: G({ sizePct: 0.0075, maxOpen: 8, maxExposurePct: 0.06, tpLadder: [{ at: 0.6, sell: 0.5 }], stopLoss: 0.25, trailStart: 0.4, trailPct: 0.25, noProgress: { min: 20, gain: 0.10 }, timeStopMin: 60 }),
      entry: E({ categories: ["EXTREME OPPORTUNITY", "MOMENTUM", "HIGH RISK", "WATCHLIST"], minScore: 50, minCoverage: 50, minLiquidityUsd: 15000, minAgeMin: 60, minAccel: 1.2, minTxnsH1: 80, minChangeH1: -10, maxChangeH1: 120, maxImpactPct: 1.5, maxTopHolderPct: 20, maxTop10Pct: 45 }),
      rotate: { minScoreGain: 15, worstPnlPctMax: -10, minHoldMin: 10, maxPerHour: 3 },
    },
    extreme: {
      id: "extreme", name: "EXTREME MODE", label: "EXTREME MODE", short: "Extreme", tag: "Z", hypothesis: true, extreme: true,
      warn: "High risk — bukan prediksi 100x; mayoritas token seperti ini ke nol",
      desc: "HYPOTHESIS. High risk — bukan prediksi 100x; mayoritas token seperti ini ke nol. Token sangat awal bermomentum tinggi (pump.fun baru/menjelang lulus dan pool segar, umur 20–120 mnt; lantai R10 Risk Guard 20 mnt TIDAK diturunkan). Ukuran mini 0,25%, maks 3 posisi. TP bertingkat 2x (jual 40%) / 5x (30%) / 10x (15%) + moonbag 15% dengan trailing 35%; SL -30%; henti cepat bila < +30% dalam 10 mnt; henti paksa 120 mnt. Anti-rug Risk Guard wajib dan tidak pernah dilonggarkan.",
      engine: G({ sizePct: 0.0025, maxOpen: 3, maxExposurePct: 0.0075, tpLadder: [{ at: 1.0, sell: 0.40 }, { at: 4.0, sell: 0.30 }, { at: 9.0, sell: 0.15 }], stopLoss: 0.30, trailStart: 1.0, trailPct: 0.35, trailAfterTier: true, noProgress: { min: 10, gain: 0.30 }, timeStopMin: 120 }),
      entry: E({ categories: ["EXTREME OPPORTUNITY", "MOMENTUM"], requireLaunch: true, minScore: 45, minCoverage: 50, minLiquidityUsd: 10000, minAgeMin: 20, maxAgeMin: 120, minAccel: 2.0, minTxnsM5: 25, minBuyRatioM5: 0.55, minChangeM5: 0, maxImpactPct: 1.5, maxTopHolderPct: 15, maxTop10Pct: 40, rejectInsiderFlag: true }),
    },
    manual: {
      id: "manual", name: "Manual (PAPER)", label: "Manual (PAPER)", short: "Manual", tag: "X", manualBook: true,
      desc: "Buku untuk beli MANUAL pengguna (kas PAPER sendiri). Tetap lewat Risk Guard + tiket bertanda tangan + model biaya/latensi yang sama. Keluar otomatis (TP/trailing/RUGGED) berlaku; ada tombol tutup manual.",
      engine: { sizePct: 0.2, maxOpen: 20, maxExposurePct: 1.0, takeProfit: null, tpLadder: [{ at: 0.5, sell: 0.4 }, { at: 1.5, sell: 0.3 }], stopLoss: 0.30, trailStart: 0.5, trailPct: 0.25, liqExit: 0.40, timeStopMin: 360 },
      entry: E({ minScore: 0 }),
    },
    control: {
      id: "control", name: "Control (acak)", label: "Control (acak)", short: "Control", tag: "C", controlBook: true,
      desc: "PEMBANDING, bukan strategi: membeli acak-deterministik (1 dari 3 token yang lolos gerbang keras) dengan biaya, latensi & Risk Guard yang SAMA, keluar SL -35% / henti paksa 60 mnt. Jika profil tidak jauh lebih baik dari ini, tidak ada edge.",
      engine: G({ sizePct: 0.0075, maxOpen: 8, maxExposurePct: 0.06, tpLadder: null, stopLoss: 0.35, trailStart: 9, trailPct: 0.5, timeStopMin: 60 }),
      entry: E({ categories: ["EXTREME OPPORTUNITY", "MOMENTUM", "HIGH RISK", "WATCHLIST"], minScore: 0, minCoverage: 50, minLiquidityUsd: 15000, minAgeMin: 30, maxImpactPct: 2 }),
    },
  };
  function controlPick(mint) { let h = 2166136261; const s = String(mint); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h % 3 === 0; }
  function pairSum(x) { return x ? (x.buys || 0) + (x.sells || 0) : null; }
  function ratio(x) { const t = pairSum(x); return t ? (x.buys || 0) / t : null; }
  /* Sinyal dari data pasar (semua dari DexScreener; null jika tidak ada). */
  function signals(m) {
    m = m || {};
    const v = m.volume || {}, tx = m.txns || {};
    const pace5 = v.m5 != null ? v.m5 * 12 : null;
    const accel = pace5 != null && v.h1 != null && v.h1 > 0 ? pace5 / v.h1 : null;
    let launch = null;
    const dex = String(m.dexId || "").toLowerCase();
    if (m.mint && /pump$/.test(m.mint) && (dex === "pumpswap" || dex === "raydium") && m.ageMin != null && m.ageMin < 360) launch = { kind: "kemungkinan lulus pump.fun (inferensi dari akhiran 'pump' + DEX)", label: "HYPOTHESIS" };
    else if (m.ageMin != null && m.ageMin < 360 && ["raydium", "pumpswap", "meteora", "orca"].indexOf(dex) >= 0) launch = { kind: "pool baru di " + dex, label: "ESTIMATE" };
    return {
      accel: accel, txnsM5: pairSum(tx.m5), txnsH1: pairSum(tx.h1), buyRatioM5: ratio(tx.m5), buyRatioH1: ratio(tx.h1),
      ageMin: m.ageMin != null ? m.ageMin : null, launch: launch, volatility: m.volatility != null ? m.volatility : null,
      changeM5: m.priceChange && m.priceChange.m5 != null ? m.priceChange.m5 : null, changeH1: m.priceChange && m.priceChange.h1 != null ? m.priceChange.h1 : null,
    };
  }
  function smartState(smart) {
    const sm = smart && smart.smartMoney;
    if (!sm || sm.status !== "CONNECTED") return "UNKNOWN";
    return sm.confirmed === true ? "HIT" : "NO_HIT";
  }
  /* Evaluasi syarat masuk sebuah preset. ctx: { score, coverage, market, smart, risk, sizeUsd }.
     Mengembalikan { ok, reasons:[{rule,text}], meta }. Semua filter hanya aktif jika ambangnya diisi. */
  function entryCheck(preset, ctx) {
    const e = preset.entry, why = [], m = ctx.market || {}, r = ctx.risk || {}, sm = ctx.smart || {};
    const sg = signals(m);
    const P = preset.tag;
    const need = function (rule, ok, text) { if (!ok) why.push({ rule: P + rule, text: text }); };
    const num = function (x) { return x != null && isFinite(x); };
    if (ctx.category === "AVOID" || (ctx.vetoed === true)) why.push({ rule: P + "0", text: "Kategori AVOID / veto Risk Guard memblokir entri" });
    if (e.categories) need("0b", e.categories.indexOf(ctx.category) >= 0, "Kategori " + (ctx.category || "UNKNOWN") + " tidak termasuk (" + e.categories.join(", ") + ")");
    if (e.minScore != null) need("1", num(ctx.score) && ctx.score >= e.minScore, "Skor " + (num(ctx.score) ? ctx.score : "UNKNOWN") + " < " + e.minScore);
    if (e.minCoverage != null) need("2", num(ctx.coverage) && ctx.coverage >= e.minCoverage, "Cakupan data " + (num(ctx.coverage) ? ctx.coverage + "%" : "UNKNOWN") + " < " + e.minCoverage + "%");
    if (e.minLiquidityUsd != null) need("3", num(m.liquidityUsd) && m.liquidityUsd >= e.minLiquidityUsd, "Likuiditas " + (num(m.liquidityUsd) ? "$" + Math.round(m.liquidityUsd) : "UNKNOWN") + " < $" + e.minLiquidityUsd);
    if (e.minAgeMin != null) need("4", sg.ageMin != null && sg.ageMin >= e.minAgeMin, "Umur " + (sg.ageMin != null ? Math.round(sg.ageMin) + " mnt" : "UNKNOWN") + " < " + e.minAgeMin + " mnt");
    if (e.maxAgeMin != null) need("4b", sg.ageMin != null && sg.ageMin <= e.maxAgeMin, "Umur " + (sg.ageMin != null ? Math.round(sg.ageMin) + " mnt" : "UNKNOWN") + " > " + e.maxAgeMin + " mnt (bukan token baru)");
    if (e.maxImpactPct != null) {
      const imp = num(m.liquidityUsd) && m.liquidityUsd > 0 && num(ctx.sizeUsd) ? ctx.sizeUsd / (m.liquidityUsd / 2 + ctx.sizeUsd) * 100 : null;
      need("5", imp != null && imp <= e.maxImpactPct, "Dampak harga " + (imp != null ? imp.toFixed(2) + "%" : "UNKNOWN") + " > " + e.maxImpactPct + "%");
    }
    if (e.maxPriceDiffPct != null) need("6", num(m.priceDiffPct) && m.priceDiffPct <= e.maxPriceDiffPct, "Selisih harga DexScreener vs Jupiter " + (num(m.priceDiffPct) ? m.priceDiffPct.toFixed(1) + "%" : "UNKNOWN") + " > " + e.maxPriceDiffPct + "%");
    if (e.requireJupiterPrice) need("6b", num(m.jupPriceUsd) && m.jupPriceUsd > 0, "Jupiter tidak memberi harga (proxy rute jual TIDAK ada)");
    const pc = m.priceChange || {};
    if (e.maxChangeH1 != null) need("7", num(pc.h1) && pc.h1 <= e.maxChangeH1, "Kenaikan 1 jam " + (num(pc.h1) ? pc.h1.toFixed(0) + "%" : "UNKNOWN") + " > " + e.maxChangeH1 + "% (terlalu panas)");
    if (e.minChangeH1 != null) need("7b", num(pc.h1) && pc.h1 >= e.minChangeH1, "Perubahan 1 jam " + (num(pc.h1) ? pc.h1.toFixed(0) + "%" : "UNKNOWN") + " < " + e.minChangeH1 + "% (sedang jatuh)");
    if (e.minChangeM5 != null) need("7d", num(pc.m5) && pc.m5 >= e.minChangeM5, "Perubahan 5 menit " + (num(pc.m5) ? pc.m5.toFixed(1) + "%" : "UNKNOWN") + " < " + e.minChangeM5 + "% (belum menembus)");
    if (e.minVolatility != null) need("7e", sg.volatility != null && sg.volatility >= e.minVolatility, "Volatilitas " + (sg.volatility != null ? sg.volatility.toFixed(1) : "UNKNOWN") + " < " + e.minVolatility);
    if (e.maxChangeM5 != null) need("7c", num(pc.m5) && pc.m5 <= e.maxChangeM5, "Kenaikan 5 menit " + (num(pc.m5) ? pc.m5.toFixed(0) + "%" : "UNKNOWN") + " > " + e.maxChangeM5 + "% (lonjakan)");
    if (e.minTxnsH1 != null) need("8", sg.txnsH1 != null && sg.txnsH1 >= e.minTxnsH1, "Transaksi 1 jam " + (sg.txnsH1 != null ? sg.txnsH1 : "UNKNOWN") + " < " + e.minTxnsH1);
    if (e.minBuyRatioH1 != null) need("9", sg.buyRatioH1 != null && sg.buyRatioH1 >= e.minBuyRatioH1, "Rasio beli 1 jam " + (sg.buyRatioH1 != null ? sg.buyRatioH1.toFixed(2) : "UNKNOWN") + " < " + e.minBuyRatioH1);
    if (e.minAccel != null) need("10", sg.accel != null && sg.accel >= e.minAccel, "Percepatan volume 5m vs 1j " + (sg.accel != null ? sg.accel.toFixed(2) + "x" : "UNKNOWN") + " < " + e.minAccel + "x");
    const vliq = num(m.liquidityUsd) && m.liquidityUsd > 0 && m.volume && num(m.volume.h1) ? m.volume.h1 / m.liquidityUsd : null;
    if (e.maxVolLiqH1 != null) need("18", vliq != null && vliq <= e.maxVolLiqH1, "Volume/likuiditas 1 jam " + (vliq != null ? vliq.toFixed(1) + "x" : "UNKNOWN") + " > " + e.maxVolLiqH1 + "x (indikasi wash trading)");
    if (e.minSellsH1 != null) need("19", m.txns && m.txns.h1 && num(m.txns.h1.sells) && m.txns.h1.sells >= e.minSellsH1, "Jual 1 jam " + (m.txns && m.txns.h1 && num(m.txns.h1.sells) ? m.txns.h1.sells : "UNKNOWN") + " < " + e.minSellsH1 + " (honeypot-style)");
    if (e.maxQuoteAgeSec != null && ctx.quoteAgeSec != null) need("20", ctx.quoteAgeSec <= e.maxQuoteAgeSec, "Umur kuotasi " + Math.round(ctx.quoteAgeSec) + " dtk > " + e.maxQuoteAgeSec + " dtk");
    if (e.requireSellQuote && ctx.sell !== undefined) need("21", !!(ctx.sell && ctx.sell.ok), "SELLABILITY: " + (ctx.sell ? ctx.sell.reason || "tidak ada kuotasi jual Jupiter" : "belum diuji"));
    if (e.maxSellImpactPct != null && ctx.sell && ctx.sell.ok && ctx.sell.impactPct != null) need("22", ctx.sell.impactPct <= e.maxSellImpactPct, "Dampak harga kuotasi jual Jupiter " + ctx.sell.impactPct.toFixed(2) + "% > " + e.maxSellImpactPct + "%");
    if (e.rejectInsiderFlag) need("23", !(r.flags || []).some(function (f) { return f.rule === "R12"; }), "Ada flag insider (R12) — ditolak oleh buku ini");
    if (e.minTxnsM5 != null) need("11", sg.txnsM5 != null && sg.txnsM5 >= e.minTxnsM5, "Transaksi 5 menit " + (sg.txnsM5 != null ? sg.txnsM5 : "UNKNOWN") + " < " + e.minTxnsM5);
    if (e.minBuyRatioM5 != null) need("12", sg.buyRatioM5 != null && sg.buyRatioM5 >= e.minBuyRatioM5, "Rasio beli 5 menit " + (sg.buyRatioM5 != null ? sg.buyRatioM5.toFixed(2) : "UNKNOWN") + " < " + e.minBuyRatioM5);
    const top = num(r.topNonPoolPct) ? r.topNonPoolPct : sm.topNonPoolPct, top10 = num(r.top10NonPoolPct) ? r.top10NonPoolPct : sm.top10NonPoolPct;
    if (e.maxTopHolderPct != null) need("13", num(top) && top <= e.maxTopHolderPct, "Holder terbesar (non-pool) " + (num(top) ? top.toFixed(1) + "%" : "UNKNOWN") + " > " + e.maxTopHolderPct + "%");
    if (e.maxTop10Pct != null) need("14", num(top10) && top10 <= e.maxTop10Pct, "10 holder teratas " + (num(top10) ? top10.toFixed(1) + "%" : "UNKNOWN") + " > " + e.maxTop10Pct + "%");
    if (e.maxInsiderPct != null) need("15", num(sm.insiderPct) && sm.insiderPct <= e.maxInsiderPct, "Insider " + (num(sm.insiderPct) ? sm.insiderPct.toFixed(1) + "%" : "UNKNOWN") + " > " + e.maxInsiderPct + "%");
    if (e.minLpLockedPct != null) need("16", num(r.lpLockedPct) && r.lpLockedPct >= e.minLpLockedPct, "LP terkunci " + (num(r.lpLockedPct) ? r.lpLockedPct.toFixed(0) + "%" : "UNKNOWN") + " < " + e.minLpLockedPct + "%");
    if (e.requireLaunch) need("24", !!sg.launch, "Bukan token pump.fun baru/menjelang lulus atau pool segar (sinyal peluncuran tidak ada)");
    const st = smartState(ctx.smart);
    if (e.smartMoney === "require_if_available" && st === "NO_HIT") why.push({ rule: P + "17", text: "Smart money tersambung tetapi TIDAK mengonfirmasi" });
    return {
      ok: why.length === 0, reasons: why,
      meta: { preset: preset.id, score: ctx.score, smartMoney: st, accel: sg.accel, buyRatioM5: sg.buyRatioM5, ageMin: sg.ageMin, launch: sg.launch,
        smartMoneyNote: st === "UNKNOWN" ? "Smart money NOT CONNECTED: filter ini TIDAK aktif (label UNKNOWN)" : st === "HIT" ? "Smart money mengonfirmasi" : "Smart money tersambung, tidak mengonfirmasi" },
    };
  }
  /* Kategori token (bukan jaminan kualitas: potensi naik besar != token bagus). AVOID mengunci semua entri. */
  const CATS = ["EXTREME OPPORTUNITY", "MOMENTUM", "HIGH RISK", "WATCHLIST", "AVOID"];
  function classify(ctx) {
    const m = ctx.market || {}, r = ctx.risk || {}, sm = ctx.smart || {}, sg = signals(m), why = [];
    if (ctx.veto) return { category: "AVOID", why: ["Diveto Risk Guard"] };
    if (ctx.marketOk === false) return { category: "AVOID", why: ["Data pasar tidak tersedia"] };
    if (ctx.score == null) return { category: "AVOID", why: ["Skor UNKNOWN"] };
    if (ctx.downgrade) return { category: "AVOID", why: ["Debate: kontradiksi besar antar laporan"] };
    if (m.liquidityUsd == null || m.liquidityUsd < 5000) return { category: "AVOID", why: ["Likuiditas " + (m.liquidityUsd == null ? "UNKNOWN" : "$" + Math.round(m.liquidityUsd)) + " < $5000"] };
    if (ctx.score < 40) return { category: "AVOID", why: ["Skor " + ctx.score + " < 40"] };
    const h1 = sg.changeH1, accel = sg.accel;
    if (ctx.score >= 50 && sg.ageMin != null && sg.ageMin <= 360 && accel != null && accel >= 3 && sg.buyRatioM5 != null && sg.buyRatioM5 >= 0.6 && sg.txnsM5 != null && sg.txnsM5 >= 20 && h1 != null && h1 >= 10 && h1 <= 400 && m.liquidityUsd >= 8000)
      return { category: "EXTREME OPPORTUNITY", why: ["Volume 5m " + accel.toFixed(1) + "x rata-rata 1j, rasio beli 5m " + sg.buyRatioM5.toFixed(2) + ", umur " + Math.round(sg.ageMin) + " mnt (potensi besar, risiko besar)"] };
    if (ctx.score >= 45 && accel != null && accel >= 1.5 && sg.buyRatioH1 != null && sg.buyRatioH1 >= 0.5 && h1 != null && h1 > 5)
      return { category: "MOMENTUM", why: ["Percepatan " + accel.toFixed(1) + "x, rasio beli 1j " + sg.buyRatioH1.toFixed(2) + ", 1j " + h1.toFixed(0) + "%"] };
    const top = r.topNonPoolPct != null ? r.topNonPoolPct : sm.topNonPoolPct;
    if ((sg.ageMin != null && sg.ageMin < 60) || m.liquidityUsd < 15000 || (top != null && top > 20) || (sg.volatility != null && sg.volatility > 80)) {
      if (sg.ageMin != null && sg.ageMin < 60) why.push("umur < 60 mnt");
      if (m.liquidityUsd < 15000) why.push("likuiditas tipis");
      if (top != null && top > 20) why.push("holder teratas " + top.toFixed(0) + "%");
      if (sg.volatility != null && sg.volatility > 80) why.push("volatilitas ekstrem");
      return { category: "HIGH RISK", why: why };
    }
    return { category: "WATCHLIST", why: ["Lolos dasar, belum ada percepatan yang jelas"] };
  }
  root.D3CAT = { CATS: CATS, classify: classify };
  function extremeCandidate(t) {
    if (!t || t.category === "AVOID" || t.status === "AVOID") return false;
    const e = PRESETS.extreme.entry, sg = signals(t.market || {});
    return e.categories.indexOf(t.category) >= 0 && !!sg.launch && sg.ageMin != null && sg.ageMin <= e.maxAgeMin;
  }
  root.D3PRESETS = { extremeCandidate: extremeCandidate, controlPick: controlPick, AUTO: ORDER.concat(["control"]), MIN_SAMPLE: MIN_SAMPLE, ORDER: ORDER, EXTRA: EXTRA, ALL: ALL, PRESETS: PRESETS, entryCheck: entryCheck, signals: signals, smartState: smartState };
})(typeof self !== "undefined" ? self : globalThis);
