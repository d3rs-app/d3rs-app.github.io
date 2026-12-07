/* D3RS metrik perbandingan buku paper. Fungsi murni (tanpa DOM, tanpa jaringan) agar bisa diuji.
   Semua angka dihitung dari trade tertutup + kurva ekuitas simulasi. Biaya/slippage = ESTIMATE. */
(function (root) {
  "use strict";
  const MIN_SAMPLE = 20, ZERO_MULT = 0.10, SIG_Z = 2;
  function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
  function variance(a) { if (a.length < 2) return null; const m = mean(a); return a.reduce(function (s, x) { return s + (x - m) * (x - m); }, 0) / (a.length - 1); }
  function maxDrawdownPct(curve) {
    let peak = -Infinity, mdd = 0;
    (curve || []).forEach(function (pt) { peak = Math.max(peak, pt.e); if (peak > 0) mdd = Math.max(mdd, (peak - pt.e) / peak); });
    return mdd * 100;
  }
  /* state = state paper engine; solUsd = harga SOL (null jika UNKNOWN). */
  function compute(state, solUsd) {
    const rp = root.D3L.replay(state.ledger), cl = rp.closed, n = cl.length;   // SATU sumber: ledger
    const wins = cl.filter(function (t) { return t.pnlUsd > 0; }), losses = cl.filter(function (t) { return t.pnlUsd <= 0; });
    const gw = wins.reduce(function (a, t) { return a + t.pnlUsd; }, 0), gl = losses.reduce(function (a, t) { return a + t.pnlUsd; }, 0);
    const net = gw + gl, start = rp.start;
    const pcts = cl.map(function (t) { return t.pnlPct; });
    const mults = cl.map(function (t) { return t.costUsd > 0 ? t.proceedsUsd / t.costUsd : 0; });
    const zero = mults.filter(function (x) { return x <= ZERO_MULT; }).length;
    let pf = null;
    if (n) pf = gl < 0 ? gw / -gl : (gw > 0 ? Infinity : null);
    const open = Object.keys(rp.positions).length;
    let unreal = 0; Object.keys(rp.positions).forEach(function (k) { const q = rp.positions[k], mk = state.positions && state.positions[k]; unreal += q.qty * (mk ? mk.lastPrice : 0) - q.costLeft; });
    const v = variance(pcts);
    return {
      trades: n, wins: wins.length, losses: losses.length, open: open,
      winRate: n ? wins.length / n * 100 : null,
      netUsd: net, netPct: start ? net / start * 100 : null, netSol: solUsd > 0 ? net / solUsd : null,
      avgWinUsd: wins.length ? gw / wins.length : null, avgLossUsd: losses.length ? gl / losses.length : null,
      avgWinPct: wins.length ? mean(wins.map(function (t) { return t.pnlPct; })) : null, avgLossPct: losses.length ? mean(losses.map(function (t) { return t.pnlPct; })) : null,
      expectancyUsd: n ? net / n : null, expectancyPct: n ? mean(pcts) : null, expectancySe: v != null ? Math.sqrt(v / n) : null,
      profitFactor: pf, maxDrawdownPct: maxDrawdownPct(state.curve),
      bestMultiple: n ? Math.max.apply(null, mults) : null, zeroCount: zero, zeroPct: n ? zero / n * 100 : null,
      unrealizedUsd: unreal, sampleOk: n >= MIN_SAMPLE, minSample: MIN_SAMPLE,
      label: n === 0 ? "UNKNOWN" : n >= MIN_SAMPLE ? "ESTIMATE" : "HYPOTHESIS",
    };
  }
  /* Siapa unggul? Hanya jika SEMUA buku yang dibandingkan punya n >= MIN_SAMPLE. */
  function leader(list) {
    const small = list.filter(function (x) { return !x.m.sampleOk; });
    if (small.length) return { ready: false, text: "Belum bisa menyebut mana yang unggul: sampel terlalu kecil (" + list.map(function (x) { return x.name + " " + x.m.trades + "/" + MIN_SAMPLE; }).join(", ") + ")." };
    const sorted = list.slice().sort(function (a, b) { return b.m.expectancyPct - a.m.expectancyPct; });
    const a = sorted[0], b = sorted[1];
    const diff = a.m.expectancyPct - b.m.expectancyPct;
    const se = Math.sqrt(Math.pow(a.m.expectancySe || 0, 2) + Math.pow(b.m.expectancySe || 0, 2));
    const sig = se > 0 && diff > SIG_Z * se;
    return { ready: true, leader: a.id, significant: sig, diff: diff,
      text: a.name + " unggul berdasarkan expectancy per trade (" + a.m.expectancyPct.toFixed(2) + "% vs " + b.m.expectancyPct.toFixed(2) + "% milik " + b.name + ")" + (sig ? "." : ", tetapi selisihnya BELUM signifikan secara statistik (bisa kebetulan).") };
  }
  /* Candlestick ekuitas dari riwayat NYATA (kurva ledger). Bucket otomatis 1m/5m/15m/1j sesuai rentang (<= ~70 candle).
     open = ekuitas terakhir sebelum bucket (atau titik pertama bucket), high/low = ekstrem titik dalam bucket, close = titik terakhir.
     Bucket tanpa titik dilewati (tidak dibuat candle palsu). Kurang dari 2 titik = tidak ada candle. */
  const BUCKETS = [60000, 300000, 900000, 3600000, 4 * 3600000];
  function pickBucket(spanMs) { for (let i = 0; i < BUCKETS.length; i++) if (spanMs / BUCKETS[i] <= 70) return BUCKETS[i]; return BUCKETS[BUCKETS.length - 1]; }
  function candles(curve, bucketMs) {
    const pts = (curve || []).filter(function (p) { return p && isFinite(p.t) && isFinite(p.e); });
    if (pts.length < 2) return { bucketMs: null, candles: [], reason: pts.length ? "baru 1 titik riwayat" : "belum ada riwayat ekuitas" };
    const span = pts[pts.length - 1].t - pts[0].t, b = bucketMs || pickBucket(Math.max(span, 1));
    const out = []; let prevClose = null, cur = null;
    pts.forEach(function (p) {
      const k = Math.floor(p.t / b) * b;
      if (!cur || cur.t !== k) { if (cur) { out.push(cur); prevClose = cur.c; } cur = { t: k, o: prevClose != null ? prevClose : p.e, h: p.e, l: p.e, c: p.e, n: 1 }; if (prevClose != null) { cur.h = Math.max(cur.h, prevClose); cur.l = Math.min(cur.l, prevClose); } }
      else { cur.h = Math.max(cur.h, p.e); cur.l = Math.min(cur.l, p.e); cur.c = p.e; cur.n++; }
    });
    if (cur) out.push(cur);
    return { bucketMs: b, candles: out, reason: out.length ? null : "kosong" };
  }
  root.D3M = { candles: candles, pickBucket: pickBucket, MIN_SAMPLE: MIN_SAMPLE, ZERO_MULT: ZERO_MULT, compute: compute, leader: leader, maxDrawdownPct: maxDrawdownPct };
})(typeof self !== "undefined" ? self : globalThis);
