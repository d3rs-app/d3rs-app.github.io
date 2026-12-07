/* D3RS v0.4.0 UI: satu layar + bottom sheet. PAPER MODE. Tidak ada kode wallet di file ini. */
(function () {
  "use strict";
  const $ = function (id) { return document.getElementById(id); };
  const META = window.D3CORE_META, STR = window.D3STR;
  const core = new D3Core();
  let sheetStack = [], scanFilter = "Semua", lastTape = "", eqShown = null, eqAnim = null, resetArmed = 0;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function usd(x, d) { if (x == null || !isFinite(x)) return "UNKNOWN"; return (x < 0 ? "-$" : "$") + Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d }); }
  function big(x) { if (x == null || !isFinite(x)) return "UNKNOWN"; const a = Math.abs(x); return a >= 1e9 ? "$" + (x / 1e9).toFixed(2) + "B" : a >= 1e6 ? "$" + (x / 1e6).toFixed(2) + "M" : a >= 1e3 ? "$" + (x / 1e3).toFixed(1) + "K" : "$" + x.toFixed(0); }
  function price(x) { if (x == null || !isFinite(x)) return "UNKNOWN"; if (x >= 1) return "$" + x.toFixed(x >= 100 ? 2 : 4); const s = x.toPrecision(4); return "$" + (Number(s) < 1e-6 ? Number(s).toExponential(3) : s); }
  function pct(x, d) { if (x == null || !isFinite(x)) return "UNKNOWN"; return (x >= 0 ? "+" : "") + x.toFixed(d == null ? 2 : d) + "%"; }
  function cls(x) { return x == null ? "flat" : x > 0.0001 ? "up" : x < -0.0001 ? "down" : "flat"; }
  function hhmm(t) { const d = new Date(t); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }
  function ago(t) { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + " dtk" : s < 3600 ? Math.round(s / 60) + " mnt" : Math.round(s / 3600) + " jam"; }
  function chipCls(s) { return { "HOLDING (SIMULATED)": "s-hold", "PAPER BUY": "s-buy", "PAPER SELL": "s-sell", "HIGH RISK": "s-risk", "WATCHLIST": "s-watch", "ANALYZING": "s-work", "RUG CHECK": "s-work", "SCANNING": "s-work" }[s] || ""; }
  function chip(s) { return '<span class="chip ' + chipCls(s) + '">' + esc(s) + "</span>"; }
  function lab(l) { return '<span class="chip l-' + esc(l) + '">' + esc(l) + "</span>"; }
  function toast(msg, kind) {
    const el = document.createElement("div");
    el.className = "toast " + (kind || ""); el.textContent = msg;
    $("toasts").appendChild(el);
    setTimeout(function () { el.remove(); }, 4200);
  }

  /* ---------- Home ---------- */
  function setEquity(v) {
    if (eqShown === null) { eqShown = v; $("equity").textContent = usd(v); return; }
    if (Math.abs(v - eqShown) < 0.005) return;
    const from = eqShown, to = v, t0 = performance.now();
    eqShown = v; cancelAnimationFrame(eqAnim);
    (function step(t) {
      const k = Math.min(1, (t - t0) / 700), e = 1 - Math.pow(1 - k, 3);
      $("equity").textContent = usd(from + (to - from) * e);
      if (k < 1) eqAnim = requestAnimationFrame(step);
    })(t0);
  }
  function renderHome() {
    if (!core.engine) return;
    const st = core.engine.stats(), dc = core.decisions();
    setEquity(st.equity);
    $("pnl-since").textContent = "PNL • SEJAK " + hhmm(st.startedAt);
    const pp = $("pnl-pct"); pp.textContent = pct(st.pnlPct); pp.className = "pill " + cls(st.pnlPct);
    const sol = core.sol && core.sol.priceUsd;
    $("pnl-sol").textContent = sol ? (st.pnl >= 0 ? "+" : "") + (st.pnl / sol).toFixed(3) + " SOL" : "SOL: UNKNOWN";
    $("pnl-sol").className = "num sub " + (sol ? cls(st.pnl) : "");
    $("roi").textContent = "ROI " + st.roi.toFixed(2) + "x";
    $("eq-note").textContent = "Saldo virtual " + usd(st.start, 0) + " · kas " + usd(st.cash);
    if (st.best) { $("st-best").textContent = pct(st.best.pnlPct, 1); $("st-best").className = "v num " + cls(st.best.pnlPct); $("st-best-s").textContent = st.best.symbol; }
    else { $("st-best").textContent = "—"; $("st-best").className = "v num"; $("st-best-s").textContent = "belum ada"; }
    if (st.worst) { $("st-worst").textContent = pct(st.worst.pnlPct, 1); $("st-worst").className = "v num " + cls(st.worst.pnlPct); $("st-worst-s").textContent = st.worst.symbol; }
    else { $("st-worst").textContent = "—"; $("st-worst").className = "v num"; $("st-worst-s").textContent = "belum ada"; }
    $("st-win").textContent = st.winRate == null ? "—" : st.winRate.toFixed(0) + "%";
    $("st-win-s").textContent = st.closedCount + " trade · " + st.open + " buka";
    $("st-skip").textContent = String((dc["SKIPPED"] || 0) + (dc["HIGH RISK"] || 0));
    $("st-skip-s").textContent = (dc["HIGH RISK"] || 0) + " high risk";
    $("q-scan").textContent = String(core.tokens.size);
    $("q-pos").textContent = String(st.open);
    renderWalletBtn();
    $("chart-dd").textContent = "Max DD " + st.maxDrawdownPct.toFixed(2) + "%";
    renderCurve();
    renderRun();
    renderMeta();
    renderDone();
    renderTape();
    renderDot();
  }
  function renderWalletBtn() {
    const w = D3W.state();
    $("q-wal").textContent = w.status === "CONNECTED" ? D3W.short(w.publicKey) : "Connect";
    $("q-wal").className = "qn" + (w.status === "CONNECTED" ? " on" : "");
  }
  function renderCurve() {
    const c = core.engine.state.curve, W = 360, H = 110, svg = $("curve");
    let pts = c.length >= 2 ? c : [c[0], { t: c[0].t + 1, e: c[0].e }];
    let lo = Infinity, hi = -Infinity;
    pts.forEach(function (p) { lo = Math.min(lo, p.e); hi = Math.max(hi, p.e); });
    const pad = Math.max((hi - lo) * 0.15, hi * 0.002, 0.5); lo -= pad; hi += pad;
    const t0 = pts[0].t, t1 = pts[pts.length - 1].t || t0 + 1;
    const xy = pts.map(function (p) { return [((p.t - t0) / Math.max(1, t1 - t0)) * W, H - 4 - ((p.e - lo) / (hi - lo)) * (H - 8)]; });
    const d = xy.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(" ");
    const base = H - 4 - ((core.engine.state.startBalance - lo) / (hi - lo)) * (H - 8);
    svg.innerHTML = '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2de2ff" stop-opacity=".28"/><stop offset="1" stop-color="#2de2ff" stop-opacity="0"/></linearGradient></defs>' +
      '<line x1="0" x2="' + W + '" y1="' + base.toFixed(1) + '" y2="' + base.toFixed(1) + '" stroke="#333" stroke-dasharray="3 4" stroke-width="1"/>' +
      '<path d="' + d + " L" + W + " " + H + " L0 " + H + ' Z" fill="url(#g)"/>' +
      '<path d="' + d + '" fill="none" stroke="#2de2ff" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>';
  }
  function renderRun() {
    const b = $("run-btn");
    b.disabled = !core.ready;
    const started = core.cycleN > 0 || core.engine.state.curve.length > 1 || core.tokens.size > 0;
    b.textContent = core.running ? "Pause" : started ? "Resume" : "Start";
    b.className = "run" + (core.running ? " pause" : "");
    const sp = $("core-spin"); sp.className = "spin" + (core.busy ? " on" : core.running ? "" : " paused");
  }
  function renderMeta() {
    let m;
    if (!core.ready) m = "Menyiapkan agen…";
    else if (core.busy) m = "Siklus #" + core.cycleN + " berjalan · antrean " + core.queue.length;
    else if (core.running && core.nextCycleAt) m = "Siklus #" + core.cycleN + " selesai · berikutnya " + Math.max(0, Math.round((core.nextCycleAt - Date.now()) / 1000)) + " dtk · antrean " + core.queue.length;
    else if (core.cycleN) m = "Dijeda · " + core.cycleN + " siklus";
    else m = "Belum dimulai. Tekan Start.";
    $("core-meta").textContent = m;
  }
  function renderSteps() {
    const order = ["scout", "market", "smartmoney", "risk", "debate", "report"];
    const ic = { done: "✓", run: "", fail: "✕", veto: "!", warn: "!", wait: "" };
    $("steps").innerHTML = order.map(function (a) {
      const s = core.steps.find(function (x) { return x.agent === a; });
      const st = s ? s.state : "wait";
      return '<li class="st-' + st + '"><span class="ic">' + ic[st] + '</span><div><div class="an">' + esc(META.AGENTS[a].title) + (st === "veto" ? " · VETO" : "") + '</div><div class="tx">' + esc(s ? s.text : (core.running ? "menunggu giliran" : META.AGENTS[a].role)) + "</div></div></li>";
    }).join("");
  }
  function renderDone() {
    const el = $("done");
    if (!core.done.length) {
      const fromTokens = Array.from(core.tokens.values()).filter(function (t) { return t.score; }).sort(function (a, b) { return (b.statusAt || 0) - (a.statusAt || 0); }).slice(0, 6)
        .map(function (t) { return { mint: t.mint, symbol: t.symbol, status: t.status, score: t.score.total, why: t.why, at: t.statusAt }; });
      if (!fromTokens.length) { el.innerHTML = '<li class="empty">Belum ada token yang selesai dianalisis.</li>'; return; }
      el.innerHTML = fromTokens.map(doneRow).join(""); return;
    }
    el.innerHTML = core.done.slice(0, 6).map(function (d) { const t = core.tokens.get(d.mint); return doneRow(Object.assign({}, d, t ? { status: t.status, why: t.why } : {})); }).join("");
  }
  function doneRow(d) {
    return '<li><button class="row-btn" type="button" data-act="token" data-mint="' + esc(d.mint) + '"><span><span class="sym">' + esc(d.symbol || "?") + "</span>" + chip(d.status) + '</span><span class="rt">' + (d.score == null ? "skor UNKNOWN" : "skor " + d.score) + " · " + hhmm(d.at) + '</span><span class="why">' + esc(d.why || "") + "</span></button></li>";
  }
  function renderTape() {
    const items = [];
    if (core.sol && core.sol.priceUsd) items.push(["SOL", price(core.sol.priceUsd), core.sol.change24]);
    Object.keys(core.ticker || {}).forEach(function (m) { const q = core.ticker[m]; if (q && q.priceUsd) items.push([q.symbol || "?", price(q.priceUsd), q.change24]); });
    const html = items.length ? items.map(function (i) { return "<span><b>" + esc(i[0]) + "</b>" + esc(i[1]) + '<i class="' + cls(i[2]) + '">' + (i[2] == null ? "" : esc(pct(i[2], 1))) + "</i></span>"; }).join("") : "<span>Menunggu data harga dari provider…</span>";
    if (html === lastTape) return;
    lastTape = html;
    $("tape").innerHTML = html + html;
  }
  function provSummary() {
    const names = ["dexscreener", "geckoterminal", "rugcheck", "jupiter", "publicnode"];
    let g = 0, bad = 0, seen = 0;
    names.forEach(function (n) { const p = core.providers[n]; if (!p) return; seen++; if (p.status === "CONNECTED") g++; else bad++; });
    return { g: g, bad: bad, seen: seen, total: names.length };
  }
  function renderDot() {
    const s = provSummary();
    $("pdot").className = "pdot " + (!s.seen ? "" : s.g === s.total ? "g" : s.g ? "a" : "r");
  }

  /* ---------- Sheets ---------- */
  const SHEETS = {
    scanner: { title: "Scanner", render: renderScanner },
    token: { title: "Detail token", render: renderToken },
    portfolio: { title: "Portofolio simulasi", render: renderPortfolio },
    activity: { title: "Aktivitas & log", render: renderActivity },
    settings: { title: "Pengaturan", render: renderSettings },
    providers: { title: "Provider data", render: renderProviders },
    wallet: { title: "Wallet", render: renderWallet },
    help: { title: "Tentang mode ini", render: renderHelp },
  };
  function openSheet(name, arg, push) {
    if (!push) sheetStack = [];
    sheetStack.push({ name: name, arg: arg });
    drawSheet();
    $("sheet-root").hidden = false;
    document.body.classList.add("lock");
  }
  function drawSheet() {
    const top = sheetStack[sheetStack.length - 1]; if (!top) return;
    const sh = SHEETS[top.name];
    $("sheet-title").textContent = typeof sh.title === "function" ? sh.title(top.arg) : sh.title;
    $("sheet-back").hidden = sheetStack.length < 2;
    const body = $("sheet-body"), y = body.scrollTop, same = body.dataset.name === top.name + (top.arg || "");
    body.innerHTML = sh.render(top.arg);
    body.dataset.name = top.name + (top.arg || "");
    if (same) body.scrollTop = y; else body.scrollTop = 0;
  }
  function closeSheet() { sheetStack = []; $("sheet-root").hidden = true; $("sheet-body").dataset.name = ""; }
  function refreshSheet() { if (!$("sheet-root").hidden && !document.activeElement.matches("input")) drawSheet(); }

  function renderScanner() {
    const dc = core.decisions();
    const fl = ["Semua"].concat(META.STATUSES.filter(function (s) { return dc[s]; }));
    let toks = Array.from(core.tokens.values());
    if (scanFilter !== "Semua") toks = toks.filter(function (t) { return t.status === scanFilter; });
    toks.sort(function (a, b) { return (b.statusAt || b.firstSeen || 0) - (a.statusAt || a.firstSeen || 0); });
    return '<div class="filters">' + fl.map(function (f) { return '<button type="button" data-act="filter" data-f="' + esc(f) + '" class="' + (f === scanFilter ? "on" : "") + '">' + esc(f) + " " + (f === "Semua" ? core.tokens.size : dc[f]) + "</button>"; }).join("") + "</div>" +
      (toks.length ? '<ul class="list">' + toks.slice(0, 150).map(function (t) {
        const m = t.market || {};
        return '<li><button class="row-btn" type="button" data-act="token" data-mint="' + esc(t.mint) + '"><span><span class="sym">' + esc(t.symbol || "?") + "</span>" + chip(t.status) + '</span><span class="rt">' + (t.score ? (t.score.total == null ? "UNKNOWN" : "skor " + t.score.total) : "—") + '</span><span class="why">' + esc(m.liquidityUsd != null ? "Lik " + big(m.liquidityUsd) + " · " : "") + esc(m.ageMin != null ? "umur " + ago(Date.now() - m.ageMin * 60000) + " · " : "") + esc(t.why || (t.sources || []).join(", ")) + "</span></button></li>";
      }).join("") + "</ul>" : '<p class="note">Belum ada token. Tekan Start untuk mulai scan.</p>') +
      '<p class="note">Sumber: GeckoTerminal (new & trending pools), DexScreener (token profiles). Pump.fun: NOT CONNECTED.</p>';
  }
  function dimRow(name, d, w) {
    const v = d.value;
    return '<div class="dim-row"><span>' + esc(name) + ' <span class="sub">(' + w + ')</span></span><svg viewBox="0 0 100 6" preserveAspectRatio="none"><rect width="100" height="6" rx="3" fill="#222"/>' + (v == null ? "" : '<rect width="' + v + '" height="6" rx="3" fill="' + (v >= 65 ? "#39ff88" : v >= 40 ? "#ffb547" : "#ff4d5e") + '"/>') + '</svg><span class="val">' + (v == null ? "—" : v) + " " + lab(d.label) + "</span></div>";
  }
  function renderToken(mint) {
    const t = core.tokens.get(mint);
    if (!t) return '<p class="note">Token tidak ditemukan.</p>';
    const m = t.market || {}, s = t.smart || {}, r = t.risk || {}, d = t.debate || {}, sc = t.score;
    const held = core.engine.state.positions[mint];
    let h = '<div class="sec"><div><span class="sym bigscore">' + esc(t.symbol || "?") + "</span> " + chip(t.status) + '</div><div class="sub">' + esc(t.name || "") + '</div><div class="mint">' + esc(mint) + '</div><p class="note">' + esc(STR.statuses[t.status] || "") + "</p>" + (t.why ? '<p class="note"><b>Alasan:</b> ' + esc(t.why) + "</p>" : "") + "</div>";
    if (sc) {
      h += '<div class="sec"><h3>SKOR</h3><div><span class="bigscore">' + (sc.total == null ? "UNKNOWN" : sc.total) + '</span> <span class="sub">/100 · cakupan data ' + sc.coverage + "%</span></div>" + (sc.unknownReason ? '<p class="note">' + esc(sc.unknownReason) + "</p>" : "");
      const W = D3S.WEIGHTS, D = sc.dims;
      h += dimRow("Likuiditas", D.liquidity, W.liquidity) + dimRow("Aktivitas pasar", D.activity, W.activity) + dimRow("Distribusi holder", D.holders, W.holders) + dimRow("Risiko kontrak", D.contract, W.contract) + dimRow("Momentum", D.momentum, W.momentum) + dimRow("Smart money", D.smartMoney, W.smartMoney) + dimRow("Keandalan data", D.reliability, W.reliability);
      h += '<p class="note">' + esc(STR.score) + "</p></div>";
    }
    if (t.risk) {
      h += '<div class="sec"><h3>RISK GUARD ' + (r.veto ? '<span class="chip s-risk">VETO</span>' : '<span class="chip s-hold">LOLOS ATURAN</span>') + "</h3>";
      if (r.reasons && r.reasons.length) h += '<ul class="list">' + r.reasons.map(function (x) { return "<li><b>" + esc(x.rule) + "</b> " + esc(x.text) + "</li>"; }).join("") + "</ul>";
      (r.flags || []).forEach(function (f) { h += '<p class="note">⚑ ' + esc(f.rule + " " + f.text) + "</p>"; });
      h += '<dl class="kv"><dt>Mint authority</dt><dd>' + (r.authorities ? (r.authorities.mint ? "AKTIF" : "dicabut") : "UNKNOWN") + " " + lab(r.labels ? r.labels.authorities : "UNKNOWN") + "</dd><dt>Freeze authority</dt><dd>" + (r.authorities ? (r.authorities.freeze ? "AKTIF" : "dicabut") : "UNKNOWN") + "</dd><dt>LP terkunci</dt><dd>" + (r.lpLockedPct == null ? "UNKNOWN" : r.lpLockedPct.toFixed(1) + "%") + "</dd><dt>Holder teratas (non-pool)</dt><dd>" + (r.topNonPoolPct == null ? "UNKNOWN" : r.topNonPoolPct.toFixed(1) + "%") + "</dd><dt>10 teratas (non-pool)</dt><dd>" + (r.top10NonPoolPct == null ? "UNKNOWN" : r.top10NonPoolPct.toFixed(1) + "%") + "</dd><dt>Kreator</dt><dd>" + (r.creatorPct == null ? "UNKNOWN" : r.creatorPct.toFixed(2) + "%") + "</dd><dt>Likuiditas (RugCheck)</dt><dd>" + big(r.rcLiquidityUsd) + "</dd><dt>Rugged</dt><dd>" + (r.rugged == null ? "UNKNOWN" : r.rugged ? "YA" : "tidak") + "</dd></dl>";
      if (r.risks && r.risks.length) h += '<p class="note">RugCheck: ' + esc(r.risks.map(function (x) { return x.name + " (" + x.level + ")"; }).join(", ")) + "</p>";
      h += "</div>";
    }
    if (t.market) {
      h += '<div class="sec"><h3>MARKET ANALYST</h3><dl class="kv"><dt>Harga</dt><dd>' + price(m.priceUsd) + " " + lab(m.labels.price) + "</dd><dt>DexScreener / Jupiter</dt><dd>" + price(m.dexPriceUsd) + " / " + price(m.jupPriceUsd) + "</dd><dt>Likuiditas</dt><dd>" + big(m.liquidityUsd) + " " + lab(m.labels.liquidity) + "</dd><dt>Market cap</dt><dd>" + big(m.marketCap != null ? m.marketCap : m.fdv) + " " + lab(m.labels.mcap) + "</dd><dt>Volume 1j / 24j</dt><dd>" + big(m.volume.h1) + " / " + big(m.volume.h24) + "</dd><dt>Perubahan 1j / 24j</dt><dd>" + pct(m.priceChange.h1, 1) + " / " + pct(m.priceChange.h24, 1) + "</dd><dt>Transaksi 1j (beli/jual)</dt><dd>" + (m.txns.h1 ? m.txns.h1.buys + "/" + m.txns.h1.sells : "UNKNOWN") + "</dd><dt>Umur pair</dt><dd>" + (m.ageMin == null ? "UNKNOWN" : Math.round(m.ageMin) + " mnt") + "</dd><dt>Momentum</dt><dd>" + (m.momentum.value == null ? "UNKNOWN" : Math.round(m.momentum.value)) + " " + lab(m.labels.momentum) + "</dd></dl>" + (m.momentum.why ? '<p class="note">' + esc(m.momentum.why) + "</p>" : "") + "</div>";
    }
    if (t.smart) {
      h += '<div class="sec"><h3>SMART MONEY INTELLIGENCE</h3><dl class="kv"><dt>Jumlah holder</dt><dd>' + (s.holderCount == null ? "UNKNOWN" : s.holderCount.toLocaleString("en-US")) + "</dd><dt>Insider (non-pool)</dt><dd>" + (s.insiderPct == null ? "UNKNOWN" : s.insiderPct.toFixed(1) + "%") + "</dd><dt>Akun pool dikecualikan</dt><dd>" + (s.excludedCount || 0) + "</dd><dt>Smart money</dt><dd>" + lab("UNKNOWN") + '</dd></dl><p class="note">' + esc(s.smartMoney ? s.smartMoney.note : "") + "</p>" + (s.hypotheses || []).map(function (x) { return '<p class="note">' + lab("HYPOTHESIS") + " " + esc(x.text) + "</p>"; }).join("") + "</div>";
    }
    if (t.debate) {
      h += '<div class="sec"><h3>DEBATE & VALIDATION · ' + esc(d.verdict) + "</h3>" + (d.contradictions.length ? '<ul class="list">' + d.contradictions.map(function (x) { return "<li>" + (x.label ? lab(x.label) + " " : "") + "<b>" + esc(x.severity) + "</b> " + esc(x.text) + "</li>"; }).join("") + "</ul>" : '<p class="note">Tidak ada kontradiksi antar laporan.</p>') + "</div>";
    }
    if (held) h += '<div class="sec"><h3>POSISI SIMULASI</h3><dl class="kv"><dt>Modal</dt><dd>' + usd(held.costUsd) + "</dd><dt>Harga isi (fill)</dt><dd>" + price(held.fillPrice) + "</dd><dt>Harga terakhir</dt><dd>" + price(held.lastPrice) + "</dd><dt>Nilai</dt><dd>" + usd(held.qty * held.lastPrice) + '</dd></dl><div class="btns"><button class="btn" type="button" data-act="close-pos" data-mint="' + esc(mint) + '">Tutup posisi (simulasi)</button></div></div>';
    if (m.url) h += '<p><a class="ext" href="' + esc(m.url) + '" target="_blank" rel="noopener noreferrer">Buka di DexScreener ↗</a> · <a class="ext" href="https://rugcheck.xyz/tokens/' + esc(mint) + '" target="_blank" rel="noopener noreferrer">RugCheck ↗</a></p>';
    return h;
  }
  function renderPortfolio() {
    const st = core.engine.stats(), ps = core.engine.state.positions, cl = core.engine.state.closed;
    const fees = cl.reduce(function (a, t) { return a + t.feesUsd; }, 0);
    let h = '<div class="warnbox">SIMULASI. Saldo virtual, tidak ada uang atau wallet sungguhan. ' + esc(STR.fees) + "</div>";
    h += '<div class="sec"><h3>RINGKASAN</h3><dl class="kv"><dt>Ekuitas</dt><dd>' + usd(st.equity) + "</dd><dt>Kas</dt><dd>" + usd(st.cash) + "</dd><dt>P/L total</dt><dd class=\"" + cls(st.pnl) + '">' + usd(st.pnl) + " (" + pct(st.pnlPct) + ")</dd><dt>P/L terealisasi</dt><dd>" + usd(st.realized) + "</dd><dt>Win rate</dt><dd>" + (st.winRate == null ? "— (belum ada trade)" : st.winRate.toFixed(1) + "% (" + st.wins + "/" + st.closedCount + ")") + "</dd><dt>Max drawdown</dt><dd>" + st.maxDrawdownPct.toFixed(2) + "%</dd><dt>Total biaya (ESTIMATE)</dt><dd>" + usd(fees) + "</dd><dt>Mulai</dt><dd>" + new Date(st.startedAt).toLocaleString("id-ID") + "</dd></dl></div>";
    const keys = Object.keys(ps);
    h += '<div class="sec"><h3>POSISI TERBUKA (' + keys.length + ")</h3>" + (keys.length ? '<ul class="list">' + keys.map(function (k) {
      const p = ps[k], v = p.qty * p.lastPrice, pl = v - p.costUsd;
      return '<li><button class="row-btn" type="button" data-act="token" data-mint="' + esc(k) + '"><span class="sym">' + esc(p.symbol) + '</span><span class="rt ' + cls(pl) + '">' + usd(pl) + " (" + pct(pl / p.costUsd * 100, 1) + ')</span><span class="why">Modal ' + usd(p.costUsd) + " · nilai " + usd(v) + " · buka " + hhmm(p.openedAt) + " · tiket " + esc(p.ticketId.slice(0, 8)) + '</span></button><button class="btn" type="button" data-act="close-pos" data-mint="' + esc(k) + '">Tutup (simulasi)</button></li>';
    }).join("") + "</ul>" : '<p class="note">Tidak ada posisi terbuka.</p>') + "</div>";
    h += '<div class="sec"><h3>RIWAYAT (' + cl.length + ")</h3>" + (cl.length ? '<ul class="list">' + cl.slice().reverse().slice(0, 100).map(function (t) {
      return '<li><div class="row-btn"><span class="sym">' + esc(t.symbol) + '</span><span class="rt ' + cls(t.pnlUsd) + '">' + usd(t.pnlUsd) + " (" + pct(t.pnlPct, 1) + ')</span><span class="why">' + esc(t.reason) + " · " + hhmm(t.openedAt) + "→" + hhmm(t.closedAt) + " · biaya " + usd(t.feesUsd) + "</span></div></li>";
    }).join("") + "</ul>" : '<p class="note">Belum ada trade tertutup.</p>') + "</div>";
    if (core.lastReport) h += '<div class="sec"><h3>PERFORMANCE & REPORTING</h3>' + core.lastReport.lines.map(function (l) { return '<p class="note">' + esc(l) + "</p>"; }).join("") + core.lastReport.mistakes.map(function (l) { return '<p class="note">⚑ ' + esc(l) + "</p>"; }).join("") + "</div>";
    h += '<div class="sec"><h3>AKSI</h3><div class="btns"><button class="btn" type="button" data-act="export" data-fmt="json">Export laporan (JSON)</button><button class="btn" type="button" data-act="export" data-fmt="csv">Export trade (CSV)</button><button class="btn danger' + (resetArmed > Date.now() ? " armed" : "") + '" type="button" data-act="reset">' + (resetArmed > Date.now() ? "Ketuk lagi untuk reset" : "Reset portofolio simulasi") + "</button></div></div>";
    return h;
  }
  function renderActivity() {
    return '<div class="btns"><button class="btn" type="button" data-act="verify-log">Verifikasi rantai log (hash)</button></div><p class="note" id="chain-res"></p><ul class="list">' +
      (core.logs.length ? core.logs.slice(0, 200).map(function (e) { return '<li class="log-row ' + esc(e.level) + '"><span class="t">' + hhmm(e.at) + "</span>[" + esc(e.agent) + "] " + esc(e.msg) + "</li>"; }).join("") : '<li class="note">Belum ada aktivitas di sesi ini.</li>') + "</ul>";
  }
  function provRows() {
    const names = { dexscreener: "DexScreener", geckoterminal: "GeckoTerminal", rugcheck: "RugCheck", jupiter: "Jupiter Price v3", publicnode: "Solana RPC (PublicNode)" };
    return '<ul class="list">' + Object.keys(names).map(function (k) {
      const p = core.providers[k];
      const st = p ? p.status : "BELUM DICEK";
      return "<li><b>" + esc(names[k]) + '</b> <span class="chip ' + (st === "CONNECTED" ? "s-hold" : st === "BELUM DICEK" ? "" : "s-risk") + '">' + esc(st) + '</span><div class="sub">' + (p ? "OK " + p.ok + " · gagal " + p.err + (p.ms != null ? " · " + p.ms + " ms" : "") + (p.lastAt ? " · " + ago(p.lastAt) + " lalu" : "") + (p.lastError ? " · error terakhir: " + esc(p.lastError) : "") : "Belum ada permintaan") + "</div></li>";
    }).join("") + META.NOT_CONNECTED.map(function (n) { return "<li><b>" + esc(n.name) + '</b> <span class="chip">NOT CONNECTED</span><div class="sub">' + esc(n.why) + "</div></li>"; }).join("") + "</ul>";
  }
  function renderProviders() { return provRows() + '<div class="btns"><button class="btn" type="button" data-act="probe">Cek ulang provider</button></div>'; }
  function renderSettings() {
    const P = core.engine.params, s = core.settings;
    const ind = core.independence();
    return '<div class="sec"><h3>MODE</h3><div class="lockbox"><b>PAPER MODE · aktif</b><p class="note">' + esc(STR.mode) + '</p><button class="btn" type="button" data-act="sheet" data-sheet="wallet" data-push="1">Wallet (connect saja) & Real Mode TERKUNCI ›</button></div></div>' +
      '<div class="sec"><h3>PROVIDER</h3>' + provRows() + "</div>" +
      '<div class="sec"><h3>AGEN (SIMULATED-INDEPENDENT · modul klien)</h3><ul class="list">' + Object.keys(META.AGENTS).map(function (a) { const m = core.agentMeta[a] || {}; return "<li><b>" + esc(META.AGENTS[a].title) + '</b> <span class="chip">' + esc(m.state || "?") + '</span><div class="sub">' + esc(META.AGENTS[a].role) + " · Web Worker · panggilan " + (m.calls || 0) + " · error " + (m.errors || 0) + "</div></li>"; }).join("") + "</ul></div>" +
      '<div class="sec"><h3>KRITERIA INDEPENDENSI A1–A8</h3><ul class="list">' + ind.map(function (x) { return "<li><b>" + x.id + " " + esc(x.name) + '</b> <span class="chip ' + (x.result === "PASS" ? "s-hold" : x.result === "FAIL" ? "s-risk" : "s-watch") + '">' + esc(x.result) + '</span><div class="sub">' + esc(x.note) + "</div></li>"; }).join("") + '</ul><p class="note">Status keseluruhan: SIMULATED-INDEPENDENT. Independensi penuh butuh server (BLOCKED).</p></div>' +
      '<div class="sec"><h3>PARAMETER PAPER (ESTIMATE)</h3><dl class="kv"><dt>Ukuran posisi</dt><dd>' + (P.sizePct * 100) + "% ekuitas</dd><dt>Maks posisi</dt><dd>" + P.maxOpen + "</dd><dt>Biaya</dt><dd>" + (P.feePct * 100) + "% + $" + P.priorityUsd + "</dd><dt>Slippage dasar</dt><dd>" + (P.baseSlip * 100) + "% + dampak pool</dd><dt>TP / SL</dt><dd>+" + (P.takeProfit * 100) + "% / -" + (P.stopLoss * 100) + "%</dd><dt>Trailing</dt><dd>" + (P.trailPct * 100) + "% setelah +" + (P.trailStart * 100) + "%</dd><dt>Time stop</dt><dd>" + P.timeStopMin + " mnt</dd><dt>Batas rugi harian</dt><dd>" + (P.dailyLossPct * 100) + "%</dd><dt>Siklus</dt><dd>" + s.cycleSec + " dtk · " + s.perCycle + " token</dd></dl>" +
      '<div class="field"><label for="f-start">Modal virtual awal (berlaku saat reset)</label><input id="f-start" type="number" min="100" max="1000000" step="100" value="' + esc(s.startBalance) + '"></div><div class="btns"><button class="btn" type="button" data-act="save-start">Simpan</button></div></div>' +
      '<div class="sec"><h3>LABEL DATA</h3><ul class="list">' + Object.keys(STR.labels).map(function (k) { return "<li>" + lab(k) + " " + esc(STR.labels[k]) + "</li>"; }).join("") + "</ul></div>" +
      '<div class="sec"><h3>TENTANG</h3><dl class="kv"><dt>Versi</dt><dd>' + esc(META.VERSION) + "</dd><dt>Hash konfigurasi</dt><dd>" + esc((core.configHash || "").slice(0, 16)) + "…</dd><dt>Kunci tiket Risk Guard</dt><dd>" + esc(core.riskKeyId || "") + '</dd></dl><p class="note">' + esc(STR.ticket) + "</p></div>";
  }
  function renderWallet() {
    const r = core.settings.real, w = D3W.state();
    let c = "";
    if (w.status === "CONNECTED") {
      c = '<dl class="kv"><dt>Status</dt><dd><span class="chip s-hold">TERHUBUNG</span></dd><dt>Alamat publik</dt><dd>' + esc(D3W.short(w.publicKey)) + '</dd><dt>Saldo SOL</dt><dd>' + (w.balanceSol == null ? (w.balanceError ? "UNKNOWN" : "memuat…") : w.balanceSol.toLocaleString("en-US", { maximumFractionDigits: 9 }) + " SOL") + '</dd></dl><div class="mint">' + esc(w.publicKey) + '</div><p class="note">Saldo dibaca dari Solana RPC (PublicNode, getBalance)' + (w.balanceAt ? " · " + hhmm(w.balanceAt) : "") + (w.balanceError ? " · error: " + esc(w.balanceError) : "") + '</p><div class="btns"><button class="btn" type="button" data-act="wallet-balance">Muat ulang saldo</button><button class="btn danger" type="button" data-act="wallet-disconnect">Disconnect</button></div>';
    } else if (w.status === "NO_PROVIDER") {
      c = D3W.isIOS()
        ? '<p class="note">Phantom tidak terdeteksi di browser ini. Di iPhone, buka D3RS di dalam aplikasi Phantom (browser di dalam Phantom), lalu ketuk Connect di sana.</p><div class="btns"><a class="btn" href="' + esc(D3W.browseLink()) + '" rel="noopener noreferrer">Buka di aplikasi Phantom</a></div>'
        : '<p class="note">Ekstensi Phantom tidak terdeteksi. Pasang Phantom untuk browser ini dari situs resminya, lalu muat ulang halaman.</p><div class="btns"><a class="btn" href="https://phantom.com/download" target="_blank" rel="noopener noreferrer">Install Phantom ↗</a></div>';
    } else {
      c = '<div class="btns"><button class="btn" type="button" data-act="wallet-connect"' + (w.status === "CONNECTING" ? " disabled" : "") + ">" + (w.status === "CONNECTING" ? "Menunggu persetujuan di Phantom…" : "Connect Phantom") + "</button></div>";
    }
    if (w.error) c += '<p class="note">' + esc(w.error) + "</p>";
    return '<div class="sec"><h3>PHANTOM (CONNECT SAJA)</h3><div class="lockbox">' + c + '<p class="note">' + esc(STR.wallet) + '</p></div></div>' +
      '<div class="warnbox">' + esc(STR.real) + '</div>' +
      '<div class="sec"><h3>BATAS REAL MODE (disimpan, belum aktif)</h3>' +
      '<div class="field"><label for="r-max">Maks total belanja (SOL)</label><input id="r-max" type="number" min="0" max="0.5" step="0.01" value="' + esc(r.maxSpendSol) + '"></div>' +
      '<div class="field"><label for="r-per">Maks per trade (SOL)</label><input id="r-per" type="number" min="0" max="0.5" step="0.01" value="' + esc(r.perTradeSol) + '"></div>' +
      '<div class="field"><label for="r-slip">Slippage maks (%)</label><input id="r-slip" type="number" min="0.1" max="3" step="0.1" value="' + esc(r.slippagePct) + '"></div>' +
      '<div class="field"><label for="r-loss">Batas rugi harian (SOL)</label><input id="r-loss" type="number" min="0" max="0.5" step="0.01" value="' + esc(r.dailyLossSol) + '"></div>' +
      '<div class="btns"><button class="btn" type="button" data-act="save-real">Simpan batas</button></div><p class="note">Nilai dibatasi: total ≤ 0,5 SOL, slippage ≤ 3%. Menyimpan batas TIDAK membuka Real Mode.</p></div>';
  }
  function renderHelp() {
    return '<p class="note">' + esc(STR.mode) + '</p><div class="sec"><h3>STATUS TOKEN</h3><ul class="list">' + META.STATUSES.map(function (s) { return "<li>" + chip(s) + " " + esc(STR.statuses[s]) + "</li>"; }).join("") + '</ul></div><div class="sec"><h3>SKOR</h3><p class="note">' + esc(STR.score) + '</p></div><div class="sec"><h3>TIKET RISK GUARD</h3><p class="note">' + esc(STR.ticket) + "</p></div>";
  }

  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /* ---------- Events ---------- */
  document.addEventListener("click", async function (e) {
    const b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
    const act = b.dataset.act;
    if (act === "sheet") return openSheet(b.dataset.sheet, null, !!b.dataset.push);
    if (act === "close") return closeSheet();
    if (act === "back") { sheetStack.pop(); return drawSheet(); }
    if (act === "token") return openSheet("token", b.dataset.mint, !$("sheet-root").hidden);
    if (act === "filter") { scanFilter = b.dataset.f; return drawSheet(); }
    if (act === "run") { core.running ? core.pause() : core.start(); return renderHome(); }
    if (act === "close-pos") {
      b.disabled = true;
      const r = await core.sell(b.dataset.mint, "manual (pengguna)");
      if (!r || !r.ok) toast("Gagal menutup: " + ((r && (r.reason || (r.reasons || []).join(", "))) || "?"), "bad");
      return refreshSheet();
    }
    if (act === "reset") {
      if (resetArmed > Date.now()) { resetArmed = 0; await core.resetPortfolio(); eqShown = null; toast("Portofolio simulasi direset", "good"); renderHome(); return drawSheet(); }
      resetArmed = Date.now() + 4000; drawSheet(); setTimeout(function () { if (resetArmed && resetArmed <= Date.now()) { resetArmed = 0; refreshSheet(); } }, 4100); return;
    }
    if (act === "export") {
      const r = await core.exportReport(), ts = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
      if (b.dataset.fmt === "csv") download("d3rs-trades-" + ts + ".csv", r.csv, "text/csv"); else download("d3rs-laporan-" + ts + ".json", r.json, "application/json");
      core.log("info", "core", "Laporan diekspor (" + b.dataset.fmt + ")");
      return toast("Laporan diekspor", "good");
    }
    if (act === "verify-log") { const r = await D3DB.verifyChain(); const el = $("chain-res"); if (el) el.textContent = "Rantai log: " + r.ok + " entri valid, " + r.bad + " tidak valid."; return; }
    if (act === "probe") { await core.probe(); return refreshSheet(); }
    if (act === "save-start") { const v = Number($("f-start").value); if (!(v >= 100 && v <= 1e6)) return toast("Nilai 100 – 1.000.000", "bad"); core.saveSettings({ startBalance: v }); return toast("Disimpan. Berlaku saat reset.", "good"); }
    if (act === "wallet-connect") { await D3W.connect(); return; }
    if (act === "wallet-disconnect") { await D3W.disconnect(); return toast("Phantom terputus", "good"); }
    if (act === "wallet-balance") { await D3W.refreshBalance(); return; }
    if (act === "save-real") { core.saveSettings({ real: { maxSpendSol: $("r-max").value, perTradeSol: $("r-per").value, slippagePct: $("r-slip").value, dailyLossSol: $("r-loss").value } }); drawSheet(); return toast("Batas disimpan. Real Mode tetap terkunci.", "good"); }
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(); });

  let raf = 0;
  function schedule() { if (raf) return; raf = requestAnimationFrame(function () { raf = 0; renderHome(); renderSteps(); refreshSheet(); }); }
  ["state", "steps", "token", "providers"].forEach(function (ev) { core.on(ev, schedule); });
  core.on("log", function () { if (!$("sheet-root").hidden && sheetStack.length && sheetStack[sheetStack.length - 1].name === "activity") schedule(); });
  core.on("trade", function (t) {
    if (t.side === "BUY") toast("PAPER BUY " + t.symbol + " " + usd(t.position.costUsd) + " (simulasi)", "good");
    else toast("PAPER SELL " + t.symbol + " " + usd(t.trade.pnlUsd) + " (" + t.trade.reason + ")", t.trade.pnlUsd >= 0 ? "good" : "bad");
  });
  setInterval(function () { if (core.ready) renderMeta(); }, 1000);
  D3W.on("change", function () { renderWalletBtn(); if (!$("sheet-root").hidden && sheetStack.length && sheetStack[sheetStack.length - 1].name === "wallet") drawSheet(); });

  /* ---------- Boot ---------- */
  async function boot() {
    const ul = $("splash-checks");
    const names = ["DexScreener", "GeckoTerminal", "RugCheck", "Jupiter Price", "Solana RPC (PublicNode)"];
    ul.innerHTML = names.map(function (n) { return '<li class="wait" data-n="' + esc(n) + '"><span>' + esc(n) + "</span><b>…</b></li>"; }).join("") + '<li class="wait" data-n="agents"><span>6 agen (Web Worker)</span><b>…</b></li>';
    function mark(n, ok, txt) { const li = ul.querySelector('[data-n="' + n + '"]'); if (!li) return; li.className = ok ? "ok" : "bad"; li.querySelector("b").textContent = txt; }
    const t0 = Date.now();
    let initErr = null;
    const pInit = core.init().then(function () { mark("agents", true, "SIAP"); }).catch(function (e) { initErr = e; mark("agents", false, "GAGAL"); });
    const pProbe = core.probe(function (r) { mark(r.name, r.ok, r.ok ? r.ms + " ms" : "NOT CONNECTED"); });
    await Promise.all([pInit, pProbe]);
    await new Promise(function (r) { setTimeout(r, Math.max(0, 1200 - (Date.now() - t0))); });
    $("app").hidden = false;
    $("splash").classList.add("out");
    setTimeout(function () { $("splash").hidden = true; }, 400);
    if (initErr) { toast("GROK CORE gagal dimulai: " + initErr.message, "bad"); $("core-meta").textContent = "Gagal dimulai: " + initErr.message; return; }
    renderHome(); renderSteps();
    D3W.init();
  }
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js").catch(function () {});
    let reloaded = false;
    /* Versi baru aktif: muat ulang sekali (hanya jika sebelumnya sudah ada versi lama). */
    navigator.serviceWorker.addEventListener("controllerchange", function () { if (reloaded || !hadController) return; reloaded = true; location.reload(); });
  }
  window.D3RS = {
    status: function () { return core.status(); },
    tryOpen: function (ticket, sig, quote) { return core.engine.open(ticket, sig, quote); },
    tryClose: function (ticket, sig, quote) { return core.engine.close(ticket, sig, quote, "uji"); },
    tickets: function () { return D3DB.all("tickets"); },
    trades: function () { return D3DB.all("sim_trades"); },
    verifyLog: function () { return D3DB.verifyChain(); },
    independence: function () { return core.independence(); },
    selfTest: function () { return core.selfTest(); },
    wallet: function () { return D3W.state(); },
  };
  boot();
})();
