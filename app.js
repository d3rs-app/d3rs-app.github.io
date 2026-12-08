/* D3RS v0.5.5 UI: satu layar + bottom sheet. PAPER MODE (HIGH-RISK FLIP, simulasi). Tidak ada kode wallet; Phantom tidak dimuat/dihubungkan. */
(function () {
  "use strict";
  const DUMMY = {};
  const $ = function (id) { return document.getElementById(id) || DUMMY[id] || (DUMMY[id] = document.createElement("div")); };   // elemen yang tidak ada di layar ini -> penampung kosong, tidak error
  const META = window.D3CORE_META, STR = window.D3STR, PR = window.D3PRESETS;
  const core = new D3Core();
  const VKEY = "d3rs.view";
  let sheetStack = [], scanCat = "Semua", lastTape = "", eqShown = null, eqAnim = null, resetArmed = 0;
  let view = (function () { try { const v = localStorage.getItem(VKEY); return PR.ORDER.indexOf(v) >= 0 ? v : PR.ORDER[0]; } catch (e) { return PR.ORDER[0]; } })();
  let nav = "home", tab = "watch", chipF = null;
  const CHIPS = ["Trending", "Baru", "pump.fun", "Momentum", "Extreme", "Avoid"];
  const CATS = ["EXTREME OPPORTUNITY", "MOMENTUM", "HIGH RISK", "WATCHLIST", "AVOID"];

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function usd(x, d) { if (x == null || !isFinite(x)) return "UNKNOWN"; return (x < 0 ? "-$" : "$") + Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d }); }
  function sgn(x, d) { if (x == null || !isFinite(x)) return "UNKNOWN"; return (x >= 0 ? "+" : "-") + usd(Math.abs(x), d); }
  function big(x) { if (x == null || !isFinite(x)) return "UNKNOWN"; const a = Math.abs(x); return a >= 1e9 ? "$" + (x / 1e9).toFixed(2) + "B" : a >= 1e6 ? "$" + (x / 1e6).toFixed(2) + "M" : a >= 1e3 ? "$" + (x / 1e3).toFixed(1) + "K" : "$" + x.toFixed(0); }
  function price(x) { if (x == null || !isFinite(x)) return "UNKNOWN"; if (x >= 1) return "$" + x.toFixed(x >= 100 ? 2 : 4); const s = x.toPrecision(4); return "$" + (Number(s) < 1e-6 ? Number(s).toExponential(3) : s); }
  function pct(x, d) { if (x == null || !isFinite(x)) return "UNKNOWN"; return (x >= 0 ? "+" : "") + x.toFixed(d == null ? 2 : d) + "%"; }
  function num(x, d) { return x == null || !isFinite(x) ? "—" : x.toFixed(d == null ? 2 : d); }
  function cls(x) { return x == null ? "flat" : x > 0.0001 ? "up" : x < -0.0001 ? "down" : "flat"; }
  function p2(n) { return String(n).padStart(2, "0"); }
  function hhmm(t) { const d = new Date(t); return p2(d.getHours()) + ":" + p2(d.getMinutes()); }
  function hhmmss(t) { const d = new Date(t); return p2(d.getHours()) + ":" + p2(d.getMinutes()) + ":" + p2(d.getSeconds()); }
  function ago(t) { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? s + " dtk" : s < 3600 ? Math.round(s / 60) + " mnt" : Math.round(s / 3600) + " jam"; }
  function statCls(s) { return { "HOLDING (SIMULATED)": "s-hold", "PAPER BUY": "s-buy", "PAPER SELL": "s-sell", "AVOID": "s-risk", "WATCHLIST": "s-watch", "ANALYZING": "s-work", "RUG CHECK": "s-work", "SCANNING": "s-work" }[s] || ""; }
  function chip(s) { return '<span class="chip ' + statCls(s) + '">' + esc(s) + "</span>"; }
  function catChip(c) { return c ? '<span class="chip c-' + esc(String(c).split(" ")[0]) + '">' + esc(c) + "</span>" : ""; }
  function lab(l) { return '<span class="chip l-' + esc(l) + '">' + esc(l) + "</span>"; }
  function toast(msg, kind) {
    const el = document.createElement("div");
    el.className = "toast " + (kind || ""); el.textContent = msg;
    $("toasts").appendChild(el);
    setTimeout(function () { el.remove(); }, 4200);
  }
  function eng(b) { return core.engines[b || view] || core.engine; }
  function bookName(b) { return PR.PRESETS[b].short; }
  /* Logo token: lingkaran inisial netral di bawah; <img> hanya bila URL lolos allowlist (cdn.dexscreener.com / static.datapi.jup.ag). Gagal muat -> disembunyikan, inisial tetap. */
  function ico(mint, symbol, big_) {
    const url = core.logoFor(mint);
    return '<span class="ico' + (big_ ? " lg" : "") + '" data-mint="' + esc(mint) + '"><span class="ini">' + esc(D3U.initials(symbol, mint)) + "</span>" + (url ? '<img src="' + esc(url) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : "") + "</span>";
  }
  document.addEventListener("error", function (e) {
    const el = e.target;
    if (el && el.tagName === "IMG" && el.parentNode && el.parentNode.classList && el.parentNode.classList.contains("ico")) { core.logoFailed(el.parentNode.dataset.mint); el.remove(); }
  }, true);
  const dupSyms = function () { const c = {}; core.tokens.forEach(function (t) { const k = String(t.symbol || "").toLowerCase(); c[k] = (c[k] || 0) + 1; }); return c; };
  function symLabel(t, dup) { const k = String(t.symbol || "").toLowerCase(); return esc(t.symbol || "?") + (dup && dup[k] > 1 ? '<span class="dis">…' + esc(t.mint.slice(-4)) + "</span>" : ""); }

  /* ---------- Ikon agen: monoline emas orisinal (bukan logo Grok/xAI) ---------- */
  const SV = function (inner) { return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + "</svg>"; };
  const AICON = {
    scout: SV('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12l6-6"/><circle cx="12" cy="12" r=".9" fill="currentColor"/>'),
    market: SV('<path d="M6 4v3M6 15v4M12 6v2M12 16v3M18 3v4M18 13v5"/><rect x="4.5" y="7" width="3" height="8" rx=".6"/><rect x="10.5" y="8" width="3" height="8" rx=".6"/><rect x="16.5" y="7" width="3" height="6" rx=".6"/>'),
    smartmoney: SV('<path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M12 10.2v3.6M10.6 11.3c.4-.5 2.4-.5 2.8 0M10.6 12.7c.4.5 2.4.5 2.8 0" stroke-width="1"/>'),
    risk: SV('<path d="M12 3l7.5 2.8v5.6c0 4.6-3.2 7.8-7.5 9.6-4.3-1.8-7.5-5-7.5-9.6V5.8z"/><path d="M8.6 12.2l2.5 2.5 4.4-5"/>'),
    debate: SV('<path d="M3 5.5h11v7H8l-3 2.5v-2.5H3z"/><path d="M17 9.5h4v7h-2v2.2l-2.6-2.2H11v-2"/>'),
    report: SV('<path d="M4 20V4M4 20h16"/><rect x="7" y="12" width="2.6" height="5.5" rx=".5"/><rect x="12" y="9" width="2.6" height="8.5" rx=".5"/><path d="M6.5 8l4-3 3.5 2.2L19 3.5"/>'),
  };
  const CORE_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5z"/><circle cx="12" cy="12" r="2.6"/><path d="M12 9.4V2.5M14.3 13.3l5.9 3.4M9.7 13.3l-5.9 3.4"/></svg>';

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
  function renderSeg() {
    $("seg-book").innerHTML = PR.ORDER.map(function (b) { return '<button type="button" role="tab" data-act="view" data-book="' + b + '" class="b-' + b + (b === view ? " on" : "") + '">' + esc(bookName(b)) + "</button>"; }).join("");
  }
  function renderBanner() {
    const msgs = [], bad = [];
    const ds = core.dataState();
    if (ds.state === "DEMO DATA") msgs.push("DEMO DATA: " + ds.why);
    if (core.ready && !core.risk.ready) bad.push("Risk Guard TIDAK TERSEDIA (" + (core.risk.error || "?") + "): entri & keluar diblokir (tanpa tiket); mencoba lagi otomatis.");
    if (core.ready) core.books().forEach(function (b) { const s = eng(b).stats(); if (!s.ledgerOk) bad.push("LEDGER MISMATCH di buku " + bookName(b) + ": " + s.ledgerDiffs.join("; ")); });
    if (core.ready) core.books().forEach(function (b) { const dl = eng(b).dailyLoss(); if (dl.hit) bad.push("DAILY LOSS LIMIT HIT (" + bookName(b) + "): rugi " + dl.lossPct.toFixed(1) + "% dari total saldo awal hari (batas " + dl.limitPct.toFixed(0) + "%). BUY baru dihentikan sampai " + hhmm(dl.resetAt) + " besok; posisi terbuka tidak dijual paksa."); });
    if (core.halt) bad.unshift((core.halt.mode === "EMERGENCY" ? "PAUSE DARURAT" : "KEGAGALAN VALIDASI KRITIS") + ": " + core.halt.reason + " · keputusan & BUY baru dihentikan; posisi terbuka tidak dijual paksa. Buka Agents → Independensi untuk melanjutkan.");
    if (core.ready && (core.anchors || []).length) msgs.push("Rantai audit di-RE-ANCHOR " + core.anchors.length + "× (celah dicatat, arsip disimpan): lihat Agents → Independensi.");
    const el = $("banner");
    if (!msgs.length && !bad.length) { el.hidden = true; return; }
    el.hidden = false; el.className = "banner" + (bad.length ? " bad" : ""); el.textContent = bad.concat(msgs).join(" · ");
  }
  function renderChip() {
    const ds = core.dataState(), el = $("data-chip");
    el.textContent = ds.state; el.className = "dchip " + (ds.state === "LIVE DATA" ? "live" : ds.state === "DEMO DATA" ? "demo" : "none");
    el.title = ds.why;
    $("data-why").textContent = ds.at ? "fetch terakhir " + hhmmss(ds.at) : ds.why;
  }
  function renderProg() {
    const p = core.progress, el = $("core-prog"), pf = core.pump && core.pump.status();
    const a = "diproses " + p.processed + " · sisa antrean " + core.queue.length + " · gagal " + p.failed + " · data tak tersedia " + p.dataUnavailable + " · dibuang " + p.dropped;
    const pump = pf ? " · pump.fun: " + (pf.state === "LIVE" ? "LIVE " + pf.counts.create + " baru/" + pf.counts.migrate + " lulus" : pf.state === "DIJEDA" || pf.state === "MENUNGGU" ? pf.state : "TIDAK TERSEDIA (" + (pf.error || "?") + ")") : "";
    el.textContent = a + pump;
  }
  /* v0.5.3: TOTAL semua buku PAPER. Tiap buku (6 profil + Manual + Control) punya alokasi awal sendiri (mis. $1,000), jadi total = jumlah ekuitas kini (kas + nilai posisi ter-mark) vs jumlah alokasi awal. Tidak ada modal yang dihitung dua kali. */
  function totalBooks() {
    const rows = [];
    core.accountBooks().forEach(function (b) {
      const e = eng(b); if (!e) return;
      const eq = e.equity(), start = e.state.startBalance;
      let stale = false; const ps = e.state.positions; Object.keys(ps).forEach(function (m) { const p = ps[m]; if (!p.markAt || p.markOk === false || Date.now() - p.markAt > 30000) stale = true; });
      rows.push({ b: b, name: bookName(b), eq: eq, start: start, pnl: eq - start, stale: stale, open: Object.keys(ps).length });
    });
    const start = core.accountStart(), eq = core.poolEquity();   // v0.5.3 t151u: SATU akun $1,000 bersama (profil + Manual), Control di luar
    const ctl = eng("control") ? { eq: eng("control").equity(), start: eng("control").state.startBalance } : null;
    return { rows: rows, ctl: ctl, eq: eq, start: start, pnl: eq - start, pct: start ? (eq - start) / start * 100 : null, stale: rows.some(function (r) { return r.stale; }), traded: rows.some(function (r) { return r.open || Math.abs(r.pnl) > 0.005; }) };
  }
  function totalCurve() {
    const books = core.accountBooks().filter(function (b) { return !!eng(b); }), ev = [], base = core.accountStart();
    books.forEach(function (b, i) { (eng(b).state.curve || []).forEach(function (p) { ev.push({ t: p.t, i: i, e: p.e }); }); });
    ev.sort(function (x, y) { return x.t - y.t; });
    const cur = books.map(function (b) { return eng(b).state.startBalance; }), out = [];
    ev.forEach(function (x) { cur[x.i] = x.e; const sum = base + cur.reduce(function (s, v, i) { return s + (v - eng(books[i]).state.startBalance); }, 0); if (out.length && out[out.length - 1].t === x.t) out[out.length - 1].e = sum; else out.push({ t: x.t, e: sum, k: "mark" }); });
    return out;
  }
  function totalStart() { return core.accountStart(); }
  /* v0.5.3 (t145u–t148u): Home satu layar seperti versi lama — status, posisi terbuka, trade selesai, kandidat; detail lanjutan di <details>. Hanya tampilan. */
  function renderAllInOne() {
    const sl = $("status-line");
    let seen = 0, passed = 0; const sc = eng(view).state.screen || { seen: 0, passed: 0 }; seen = sc.seen; passed = sc.passed;
    const started = core.cycleN > 0 || core.tokens.size > 0 || core.books().some(function (k) { return eng(k).state.curve.length > 1; });
    const state = core.busy ? "mencari koin" : core.running ? "berjalan · menunggu siklus berikutnya" : core.cycleN ? "dijeda" : "belum dimulai: tekan " + (started ? "Lanjutkan" : "Mulai") + " Simulasi";
    sl.textContent = state + " · profil dipilih " + bookName(view) + " · dicek " + seen + " · lolos " + passed + (core.tokens.size ? " · token ditemukan " + core.tokens.size : "");
    const o = openSection(core.books());
    $("home-open").innerHTML = o.n ? o.h : '<p class="empty">Tidak ada posisi terbuka.</p>';
    $("ho-note").textContent = o.n ? o.n + " posisi · semua buku" : "";
    const rows = allClosed(core.books(), 5);
    $("home-closed").innerHTML = rows.length ? '<ul class="list pr-list">' + rows.map(function (r) { return closedRow(r.t, r.b); }).join("") + "</ul>" : '<p class="empty">Belum ada trade selesai.</p>';
    $("hc-note").textContent = rows.length ? rows.length + " terakhir · semua buku" : "";
    $("cand-note").textContent = tokenList("watch").length + " watchlist";
    renderBotPositions();
  }
  /* v0.5.5 (t154u/t155u): Posisi Bot D3RS — posisi PAPER daemon di komputer Grok Bot, dibaca dari umpan ntfy. Hanya-baca, terpisah dari akun $1,000 pengguna (tidak dijumlahkan, tanpa tombol Jual). */
  function solFmt(x, d) { return x == null || !isFinite(x) ? "DATA TIDAK TERSEDIA" : (x >= 0 ? "+" : "-") + Math.abs(x).toFixed(d == null ? 4 : d) + " SOL"; }
  function solAbs(x, d) { return x == null || !isFinite(x) ? "DATA TIDAK TERSEDIA" : x.toFixed(d == null ? 4 : d) + " SOL"; }
  function durTxt(sec) { if (sec == null) return "?"; if (sec < 60) return sec + " dtk"; if (sec < 3600) return Math.floor(sec / 60) + " mnt"; return (sec / 3600).toFixed(1) + " jam"; }
  function exitPlanTxt(ep) {
    if (!ep) return "rencana keluar: DATA TIDAK TERSEDIA";
    const tp = (ep.tpLadder || []).map(function (t) { return t.mult + "x jual " + t.sellPct + "%" + (t.done ? " ✓" : ""); }).join(", ");
    return "rencana keluar: SL " + ep.stopLossPct + "%" + (tp ? " · TP " + tp : "") + (ep.trailPct != null ? " · trailing " + ep.trailPct + "% (mulai +" + ep.trailStartPct + "%)" : "") + (ep.noProgress ? " · tanpa progres <+" + ep.noProgress.gain * 100 + "% dalam " + ep.noProgress.min + " mnt" : "") + (ep.timeStopMin ? " · time-stop " + ep.timeStopMin + " mnt" : "");
  }
  function renderBotPositions() {
    const el = $("bot-positions"), note = $("bp-note");
    if (!botFeed) { el.innerHTML = '<p class="empty">DATA TIDAK TERSEDIA (modul umpan bot tidak dimuat).</p>'; return; }
    const s = botFeed.summary(), P = s.positions;
    if (!s.configured) { el.innerHTML = '<p class="empty">DATA TIDAK TERSEDIA — umpan aktivitas bot belum dikonfigurasi.</p>'; return; }
    if (!P) return;
    let h = '<p class="bp-l">Posisi <b>bot</b> (paper) di komputer Grok Bot — hanya-baca, <b>terpisah</b> dari akun $1,000 Anda (tidak dijumlahkan ke total di atas).</p>';
    if (s.error && !P.open.length && !P.closed.length) h += '<p class="err">Gagal mengambil umpan: ' + esc(s.error) + "</p>";
    if (!P.open.length) h += '<p class="empty">Bot belum punya posisi terbuka.</p>';
    P.open.forEach(function (p) {
      const age = p.heldSec != null ? durTxt(p.heldSec) : "?";
      const fresh = p.markAt == null ? '<span class="err">DATA TIDAK TERSEDIA (belum ada mark)</span>' : p.fresh ? "diperbarui " + p.ageSec + " dtk lalu" : '<span class="err">DATA TIDAK TERSEDIA (mark terakhir ' + durTxt(p.ageSec) + " lalu)</span>";
      const pl = p.fresh && p.pnlSol != null ? '<b class="' + cls(p.pnlSol) + '">' + solFmt(p.pnlSol) + (p.pnlPct != null ? " (" + (p.pnlPct >= 0 ? "+" : "") + p.pnlPct.toFixed(2) + "%)" : "") + (p.pnlUsd != null ? " · " + sgn(p.pnlUsd) : "") + "</b>" : '<b class="flat">P/L: DATA TIDAK TERSEDIA</b>';
      h += '<div class="bp-row"><div class="bp-h"><span class="bp-sym">' + esc(p.symbol) + '<span class="ro">BOT · PAPER</span></span>' + pl + "</div>" +
        '<div class="bp-l">ukuran ' + solAbs(p.sizeSol) + (p.sizeUsd != null ? " (≈" + usd(p.sizeUsd) + " saat masuk)" : "") + " · masuk " + (p.openedAt ? hhmm(p.openedAt) : "?") + " · umur " + age + "</div>" +
        '<div class="bp-l">harga masuk ' + (p.entryPriceUsd != null ? "$" + p.entryPriceUsd.toPrecision(5) : "DATA TIDAK TERSEDIA") + " · nilai mark kini " + (p.fresh && p.markValueSol != null ? solAbs(p.markValueSol) + " (kuotasi jual)" : "DATA TIDAK TERSEDIA") + " · " + fresh + "</div>" +
        (p.partials && p.partials.length ? '<div class="bp-l">jual parsial: ' + p.partials.length + "× · terealisasi " + solFmt(p.realizedSol) + "</div>" : "") +
        '<div class="bp-l">' + esc(exitPlanTxt(p.exitPlan)) + "</div></div>";
    });
    if (P.closed.length) {
      h += '<div class="bp-foot"><b>Trade bot selesai terakhir</b></div>';
      P.closed.slice(0, 5).forEach(function (c) {
        h += '<div class="bp-row"><div class="bp-h"><span class="bp-sym">' + esc(c.symbol) + '<span class="ro">BOT · PAPER</span></span><b class="' + cls(c.pnlSol || 0) + '">' + solFmt(c.pnlSol) + (c.pnlPct != null ? " (" + (c.pnlPct >= 0 ? "+" : "") + c.pnlPct.toFixed(2) + "%)" : "") + (c.pnlUsd != null ? " · " + sgn(c.pnlUsd) : "") + "</b></div>" +
          '<div class="bp-l">' + (c.openedAt ? hhmm(c.openedAt) : "?") + " → " + (c.closedAt ? hhmm(c.closedAt) : "?") + " · modal " + solAbs(c.costSol) + (c.proceedsSol != null ? " · hasil " + solAbs(c.proceedsSol) : "") + (c.reason ? " · " + esc(c.reason) : "") + "</div></div>";
      });
    }
    const unreal = P.open.filter(function (p) { return p.fresh && p.pnlSol != null; }), unrealSol = unreal.reduce(function (x, p) { return x + p.pnlSol; }, 0), allFresh = unreal.length === P.open.length;
    const rcls = cls(P.realizedSol || 0);
    h += '<div class="bp-foot">Kas kering bot: <b>' + (P.dryCashSol != null ? solAbs(P.dryCashSol) : "DATA TIDAK TERSEDIA") + '</b> · P/L bot terealisasi (trade selesai di riwayat 12 jam): <b class="' + rcls + '">' + solFmt(P.realizedSol) + '</b>' +
      (P.open.length ? ' · belum terealisasi: <b>' + (allFresh ? solFmt(unrealSol) : "DATA TIDAK TERSEDIA") + '</b>' : "") + '</div>';
    el.innerHTML = h;
    note.textContent = P.snapshotAt ? "snapshot bot " + ago(P.snapshotAt) : "tanpa snapshot (riwayat event)";
  }
  /* v0.5.3 (t149u/t150u): panel Bot D3RS (komputer Grok Bot) — hanya aktivitas NYATA dari umpan ntfy.sh. */
  const botFeed = window.D3BotFeed ? window.D3BotFeed.create({ onUpdate: function () { renderBotPanel(); renderBotPositions(); } }) : null;
  function renderBotPanel() {
    const st = $("bot-status"), ct = $("bot-counters"), ul = $("bot-events");
    if (!botFeed) { st.textContent = "Bot OFFLINE / data tidak tersedia (modul umpan tidak dimuat)"; st.className = "botstat off"; return; }
    const s = botFeed.summary();
    if (!s.configured) { st.textContent = "Bot OFFLINE / data tidak tersedia — umpan aktivitas bot belum dikonfigurasi"; st.className = "botstat off"; ct.textContent = ""; ul.innerHTML = ""; return; }
    if (!s.online) { st.textContent = "Bot OFFLINE / data tidak tersedia" + (s.lastAt ? " · event terakhir " + ago(s.lastAt) : " · belum ada event dalam 2 jam") + (s.error ? " · gagal mengambil umpan: " + s.error : ""); st.className = "botstat off"; }
    else { st.textContent = "Bot ONLINE · heartbeat " + ago(s.lastAt) + (s.error ? " · gagal mengambil umpan terakhir: " + s.error : ""); st.className = "botstat on"; }
    ct.textContent = s.total ? (s.cumulative ? "Penghitung daemon (kumulatif sejak daemon mulai): " : "Event 2 jam terakhir: ") + "dicek " + s.dicek + " · lolos " + (s.lolos == null ? "tidak dilaporkan" : s.lolos) + " · entry " + s.entry : "";
    ul.innerHTML = s.recent.map(function (e) { return '<li><span class="bt">' + hhmmss(e.at) + '</span><span class="bk">' + esc(e.kind) + "</span><span>" + esc(e.text) + "</span></li>"; }).join("");
  }
  function renderHome() {
    if (!core.engine) return;
    renderSeg(); renderBanner(); renderChip();
    const e = eng(), st = e.stats(), dc = core.decisions();
    const T = totalBooks();
    setEquity(T.eq);
    $("pnl-since").textContent = "1 AKUN PAPER " + usd(T.start, 0) + " • dipakai bersama semua profil + Manual";
    $("eq-books").innerHTML = "P/L per buku: " + T.rows.map(function (r) { return esc(r.name) + ' <span class="' + (Math.abs(r.pnl) > 0.005 ? cls(r.pnl) : "") + '">' + (Math.abs(r.pnl) > 0.005 ? sgn(r.pnl) : "$0") + "</span>" + (r.stale ? ' <span class="err">harga?</span>' : ""); }).join(" · ") + (T.stale ? ' · <span class="err">ada posisi dengan harga tidak segar (DATA TIDAK TERSEDIA)</span>' : "") + (T.ctl ? ' · <span class="ctl">Control (terpisah, di luar akun) P/L ' + (Math.abs(T.ctl.eq - T.ctl.start) > 0.005 ? sgn(T.ctl.eq - T.ctl.start) : "$0") + "</span>" : "");
    const pp = $("pnl-pct");
    if (st.dailyLoss.hit) { pp.textContent = "DAILY LOSS LIMIT HIT"; pp.className = "pill down"; }
    else if (!T.traded) { pp.textContent = "NO TRADE"; pp.className = "pill flat"; } else { pp.textContent = pct(T.pct); pp.className = "pill " + cls(T.pnl); }
    const sol = core.sol && core.sol.priceUsd;
    $("pnl-sol").textContent = st.status === "NO_TRADE" ? "belum ada entri" : sol ? (st.pnl >= 0 ? "+" : "") + (st.pnl / sol).toFixed(3) + " SOL (ESTIMATE)" : "SOL: UNKNOWN";
    $("pnl-sol").className = "num sub " + (sol && st.status !== "NO_TRADE" ? cls(st.pnl) : "");
    $("roi").textContent = "ROI " + st.roi.toFixed(2) + "x";
    $("eq-note").textContent = st.status === "NO_TRADE" ? "Saldo virtual " + usd(st.start, 0) + " · kas " + usd(st.cash) : "Kas " + usd(st.cash) + " + posisi " + usd(st.positionsValue) + " (mark ESTIMATE" + (st.marks.stale || st.marks.entryOnly ? " · MARK STALE " + (st.marks.stale + st.marks.entryOnly) : "") + ")";
    if (st.best) { $("st-best").textContent = pct(st.best.pnlPct, 1); $("st-best").className = "v num " + cls(st.best.pnlPct); $("st-best-s").textContent = st.best.symbol; }
    else { $("st-best").textContent = "—"; $("st-best").className = "v num"; $("st-best-s").textContent = st.status === "NO_TRADE" ? "NO TRADE" : "belum ada selesai"; }
    if (st.worst) { $("st-worst").textContent = pct(st.worst.pnlPct, 1); $("st-worst").className = "v num " + cls(st.worst.pnlPct); $("st-worst-s").textContent = st.worst.symbol; }
    else { $("st-worst").textContent = "—"; $("st-worst").className = "v num"; $("st-worst-s").textContent = st.status === "NO_TRADE" ? "NO TRADE" : "belum ada selesai"; }
    $("st-win").textContent = st.winRate == null ? "—" : st.winRate.toFixed(0) + "%";
    $("st-win-s").textContent = st.closedCount ? st.closedCount + " trade · " + st.open + " buka" : st.open ? "BELUM ADA TRADE SELESAI · " + st.open + " buka" : "NO TRADE";
    $("st-skip").textContent = String((dc["SKIPPED"] || 0) + (dc["AVOID"] || 0));
    $("st-skip-s").textContent = (dc["AVOID"] || 0) + " avoid";
    $("q-scan").textContent = String(core.tokens.size);
    let open = 0; core.books().forEach(function (b) { open += Object.keys(eng(b).state.positions).length; });
    const ob = core.books().filter(function (b) { return b !== view && Object.keys(eng(b).state.positions).length; });
    if (!Object.keys(eng(view).state.positions).length && ob.length) { $("eq-note").textContent += " · Posisi terbuka ada di buku lain: " + ob.map(function (b) { return bookName(b) + " (" + Object.keys(eng(b).state.positions).length + ")"; }).join(", ") ; }
    $("q-pos").textContent = String(open);
    const tcv = totalCurve(), cr = D3M.candles(tcv);
    let dd = null, pk = null; tcv.forEach(function (p) { pk = pk == null ? p.e : Math.max(pk, p.e); if (pk > 0) dd = Math.max(dd || 0, (pk - p.e) / pk * 100); });
    $("chart-dd").textContent = "Grafik: 1 akun paper · Max DD " + (dd == null ? "—" : dd.toFixed(2) + "%") + (chartMode() === "candle" && cr.candles.length ? " · candle " + bucketLabel(cr.bucketMs) + " · " + cr.candles.length : chartMode() === "line" ? " · garis" : "");
    renderCurve(); renderRun(); renderMeta(); renderProg(); renderCmpMini(); renderDone(); renderTrades(); renderTape(); renderDot();
    renderAllInOne(); renderBotPanel(); renderHero(st, e, T); renderTopTrades(); renderList(); renderViews(); renderBell();
  }
  /* ---------- Tampilan baru (gaya aplikasi bersih): hero, Top Trades, tab, chip, baris token ---------- */
  function renderHero(st, e, T) {
    const cv = totalCurve(), el = $("chg24");
    T = T || totalBooks();
    if (!T.traded) { el.innerHTML = '<span class="flat">NO TRADE · belum ada perubahan (1 akun paper)</span>'; return; }
    el.innerHTML = '<span class="' + cls(T.pnl) + '">' + (T.pnl >= 0 ? "▲ " : "▼ ") + usd(Math.abs(T.pnl)) + " (" + pct(T.pct) + ')</span> <span class="sub">total sejak modal awal ' + usd(T.start, 0) + (T.stale ? " · harga posisi tidak segar" : "") + "</span>";
  }
  function allOpen() { const o = []; core.books().forEach(function (b) { const ps = eng(b).state.positions; Object.keys(ps).forEach(function (m) { o.push({ p: ps[m], b: b }); }); }); return o; }
  function renderTopTrades() {
    const arr = [], tn = $("tt-note");
    core.books().forEach(function (b) { (eng(b).state.closed || []).forEach(function (t) { arr.push({ mint: t.mint, sym: t.symbol, pnl: t.pnlUsd, pct: t.pnlPct, b: b, open: false }); }); });
    allOpen().forEach(function (x) { const p = x.p, v = p.qty * p.lastPrice - p.costUsd; arr.push({ mint: p.mint, sym: p.symbol, pnl: v, pct: p.costUsd ? v / p.costUsd * 100 : null, b: x.b, open: true }); });
    arr.sort(function (a, b) { return b.pnl - a.pnl; });
    const top = arr.slice(0, 10);
    $("toptrades").innerHTML = top.length ? top.map(function (x) { return '<button type="button" class="tcard" data-act="token" data-mint="' + esc(x.mint) + '">' + ico(x.mint, x.sym) + '<span class="ts">' + esc(x.sym) + '</span><span class="tp num ' + cls(x.pnl) + '">' + sgn(x.pnl) + '</span><span class="tb">' + esc(bookName(x.b)) + (x.open ? " · OPEN" : "") + "</span></button>"; }).join("") : '<div class="tempty">NO TRADE · belum ada trade paper tercatat. Kartu ini hanya diisi dari trade paper nyata.</div>';
    tn.textContent = top.length ? "dari " + arr.length + " trade tercatat" : "";
  }
  function catBadge(c) { return c ? '<span class="cb c-' + esc(String(c).split(" ")[0]) + '">' + esc(c === "EXTREME OPPORTUNITY" ? "EXTREME" : c) + "</span>" : ""; }
  function fRow(t) {
    const m = t.market || {}, pc = m.priceChange || {}, ch = pc.h24 != null ? pc.h24 : pc.h1, chl = pc.h24 != null ? "24j" : "1j", vol = m.volume ? (m.volume.h24 != null ? m.volume.h24 : m.volume.h1) : null;
    const px = m.priceUsd != null ? price(m.priceUsd) : t.status === "SCANNING" || t.status === "ANALYZING" ? "menunggu" : "UNKNOWN";
    return '<li><button type="button" class="row-btn frow" data-act="token" data-mint="' + esc(t.mint) + '">' + ico(t.mint, t.symbol) + '<div class="fmid"><div class="fsym">' + esc(t.symbol || t.mint.slice(0, 4) + "…") + " " + catBadge(t.category) + '</div><div class="fsub">Vol ' + (vol == null ? "UNKNOWN" : big(vol)) + " · MC " + (m.marketCap == null ? "UNKNOWN" : big(m.marketCap)) + '</div></div><div class="frt"><div class="fpx num">' + px + '</div><div class="fch num ' + cls(ch) + '">' + (ch == null ? "—" : (ch >= 0 ? "▲ " : "▼ ") + Math.abs(ch).toFixed(1) + "% " + chl) + "</div></div></button></li>";
  }
  function chipMatch(t, f) {
    const src = (t.sources || []).join("|");
    if (f === "Trending") return /trending/i.test(src);
    if (f === "Baru") return /new_pools|via PumpPortal \(LIVE\)/.test(src) && !/graduation/.test(src) || Date.now() - (t.firstSeen || 0) < 1800000;
    if (f === "pump.fun") return /pump/i.test(src) || !!t.pump;
    if (f === "Momentum") return t.category === "MOMENTUM";
    if (f === "Extreme") return D3PRESETS.extremeCandidate(t);   // kandidat EXTREME MODE (pre-filter; Risk Guard tetap memutuskan)
    if (f === "Avoid") return t.category === "AVOID" || t.status === "AVOID";
    return true;
  }
  function tokenList(which, q) {
    let arr = Array.from(core.tokens.values());
    if (which === "watch") arr = arr.filter(function (t) { return ["WATCHLIST", "HOLDING (SIMULATED)", "PAPER BUY"].indexOf(t.status) >= 0 && t.category !== "AVOID"; });
    if (chipF && which !== "search") arr = arr.filter(function (t) { return chipMatch(t, chipF); });
    if (q) { const s = q.toLowerCase(); arr = arr.filter(function (t) { return String(t.symbol || "").toLowerCase().indexOf(s) >= 0 || String(t.name || "").toLowerCase().indexOf(s) >= 0 || String(t.mint).toLowerCase().indexOf(s) >= 0; }); }
    arr.sort(function (a, b) { return (b.analyzedAt || b.firstSeen || 0) - (a.analyzedAt || a.firstSeen || 0); });
    return arr;
  }
  function renderList() {
    document.querySelectorAll(".tabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.tab === tab); });
    $("chips").hidden = tab === "pos";
    $("chips").innerHTML = CHIPS.map(function (c) { return '<button type="button" class="chipb' + (chipF === c ? " on" : "") + '" data-act="chipf" data-chip="' + esc(c) + '">' + esc(c) + "</button>"; }).join("");
    const el = $("list");
    if (tab === "pos") { const o = openSection(core.books()); el.innerHTML = o.n ? o.h : '<p class="empty">Belum ada posisi paper terbuka.</p>'; return; }
    const arr = tokenList(tab), shown = arr.slice(0, 40);
    el.innerHTML = shown.length ? '<ul class="list">' + shown.map(fRow).join("") + "</ul>" + (arr.length > shown.length ? '<p class="note">' + shown.length + " dari " + arr.length + " token. Gunakan Cari untuk menemukan token lain.</p>" : "") : '<p class="empty">' + (tab === "watch" ? "Watchlist kosong: belum ada token yang lolos analisis" + (chipF ? " untuk filter " + esc(chipF) : "") + "." : "Belum ada token" + (chipF ? " untuk filter " + esc(chipF) : "") + ". Tekan Mulai Simulasi.") + "</p>";
  }
  function renderBell() { const bad = !!core.halt || core.books().some(function (b) { return !eng(b).stats().ledgerOk; }); $("bell-dot").hidden = !bad; }
  function showView(v) {
    nav = v;
    ["home", "search", "agents", "history", "settings"].forEach(function (n) { $("view-" + n).hidden = n !== v; });
    document.querySelectorAll(".tabbar button").forEach(function (b) { b.classList.toggle("on", b.dataset.view === v); });
    window.scrollTo(0, 0); renderViews(true);
  }
  function renderViews(force) {
    if (nav === "history") { const el = $("history-body"); el.innerHTML = '<h2 class="vt">Riwayat trade</h2>' + renderHistory(); }
    else if (nav === "settings") { if (force || !document.activeElement || !document.activeElement.matches("input,textarea")) { const el = $("settings-body"), y = window.scrollY; el.innerHTML = '<h2 class="vt">Pengaturan</h2>' + renderSettings(); if (!force) window.scrollTo(0, y); } }
    else if (nav === "search") renderSearch();
  }
  function renderSearch() { const q = $("q").value.trim(), el = $("search-body"); if (D3U.isMint(q)) { el.innerHTML = '<div class="btns"><button class="btn primary" type="button" data-act="buy-open" data-mint="' + esc(q) + '">Beli (PAPER) CA ini</button></div>'; return; } const arr = tokenList("search", q).slice(0, 40); el.innerHTML = arr.length ? '<ul class="list">' + arr.map(fRow).join("") + "</ul>" : '<p class="empty">' + (q ? "Tidak ada token yang cocok di data yang sudah dipindai." : "Ketik simbol, nama, atau mint. Hanya token yang sudah dipindai yang bisa dicari.") + "</p>"; }
  function ext(mint, short) {
    if (!D3U.isMint(mint)) return "";
    const m = encodeURIComponent(mint);
    return '<div class="ext"><a class="lnk" href="https://pump.fun/coin/' + m + '" target="_blank" rel="noopener noreferrer">Buka di pump.fun</a><a class="lnk" href="https://gmgn.ai/sol/token/' + m + '" target="_blank" rel="noopener noreferrer">Buka di GMGN</a><a class="lnk" href="https://dexscreener.com/solana/' + m + '" target="_blank" rel="noopener noreferrer">Buka di DexScreener</a><a class="lnk" href="https://birdeye.so/token/' + m + '?chain=solana" target="_blank" rel="noopener noreferrer">Birdeye</a></div>' + (short ? "" : '<p class="note">Tautan membuka situs luar di tab baru; D3RS tidak mengirim data apa pun ke situs itu.</p>');
  }
  /* Candlestick SVG murni (tanpa pustaka). Hijau = naik (close >= open), merah = turun; sumbu pendek = high/low dalam bucket. */
  function candleSvg(cs, W, H, base) {
    let lo = Infinity, hi = -Infinity;
    cs.forEach(function (c) { lo = Math.min(lo, c.l); hi = Math.max(hi, c.h); });
    if (base != null) { lo = Math.min(lo, base); hi = Math.max(hi, base); }
    const rng = hi - lo || Math.max(Math.abs(hi) * 0.002, 1e-12), pad = rng * 0.12; lo -= pad; hi += pad;
    const y = function (v) { return (H - 4 - ((v - lo) / (hi - lo)) * (H - 8)).toFixed(1); };
    const n = cs.length, step = W / n, bw = Math.max(1.5, Math.min(14, step * 0.62));
    let g = base != null ? '<line x1="0" x2="' + W + '" y1="' + y(base) + '" y2="' + y(base) + '" stroke="#333" stroke-dasharray="3 4" stroke-width="1"/>' : "";
    cs.forEach(function (c, i) {
      const x = (i + 0.5) * step, up = c.c >= c.o, col = up ? "#39ff88" : "#ff4d5e";
      const yo = Number(y(c.o)), yc = Number(y(c.c)), top = Math.min(yo, yc), hgt = Math.max(1, Math.abs(yo - yc));
      g += '<line x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="' + y(c.h) + '" y2="' + y(c.l) + '" stroke="' + col + '" stroke-width="1.2" vector-effect="non-scaling-stroke"/><rect x="' + (x - bw / 2).toFixed(1) + '" y="' + top.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + hgt.toFixed(1) + '" fill="' + col + '"/>';
    });
    return g;
  }
  function bucketLabel(ms) { return ms == null ? "" : ms >= 3600000 ? ms / 3600000 + "j" : ms / 60000 + "m"; }
  function renderCurve() {
    const svg = $("curve"), W = 360, H = 110, TC = totalCurve(), TS = totalStart();
    $("chart-seg").innerHTML = chartSegInner();
    const r = D3M.candles(TC);
    if (!r.candles.length) { svg.innerHTML = '<text class="chart-empty" x="180" y="58" text-anchor="middle">NO TRADE · belum ada riwayat ekuitas akun untuk dibuat candle</text>'; return; }
    svg.dataset.mode = chartMode();
    svg.innerHTML = chartMode() === "line" ? lineSvg(TC.map(function (p) { return { t: p.t, v: p.e }; }), W, H, TS, "g") : candleSvg(r.candles, W, H, TS);
    svg.dataset.candles = String(r.candles.length);
  }
  function chartMode() { return core.settings.chartMode === "line" ? "line" : "candle"; }
  /* Toggle 'Candle | Garis' (pilihan disimpan di settings.chartMode, localStorage). */
  function chartSegInner() { const m = chartMode(); return '<button type="button" role="tab" data-act="chart-mode" data-mode="candle" class="' + (m === "candle" ? "on" : "") + '" aria-selected="' + (m === "candle") + '">Candle</button><button type="button" role="tab" data-act="chart-mode" data-mode="line" class="' + (m === "line" ? "on" : "") + '" aria-selected="' + (m === "line") + '">Garis</button>'; }
  function chartSeg() { return '<div class="seg chart-seg" role="tablist" aria-label="Jenis grafik">' + chartSegInner() + "</div>"; }
  /* Garis/area cyan (gaya lama): titik = {t, v}; garis putus-putus = nilai awal. */
  function lineSvg(pts, W, H, base, gid) {
    if (pts.length < 2) pts = pts.length ? [pts[0], { t: pts[0].t + 1, v: pts[0].v }] : [];
    let lo = Infinity, hi = -Infinity; pts.forEach(function (p) { lo = Math.min(lo, p.v); hi = Math.max(hi, p.v); }); if (base != null) { lo = Math.min(lo, base); hi = Math.max(hi, base); }
    const pad = Math.max((hi - lo) * 0.15, Math.abs(hi) * 0.002, 1e-12); lo -= pad; hi += pad;
    const t0 = pts[0].t, t1 = pts[pts.length - 1].t || t0 + 1, y = function (v) { return H - 4 - ((v - lo) / (hi - lo)) * (H - 8); };
    const d = pts.map(function (p, i) { return (i ? "L" : "M") + (((p.t - t0) / Math.max(1, t1 - t0)) * W).toFixed(1) + " " + y(p.v).toFixed(1); }).join(" ");
    return '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2de2ff" stop-opacity=".28"/><stop offset="1" stop-color="#2de2ff" stop-opacity="0"/></linearGradient></defs>' +
      (base != null ? '<line x1="0" x2="' + W + '" y1="' + y(base).toFixed(1) + '" y2="' + y(base).toFixed(1) + '" stroke="#333" stroke-dasharray="3 4" stroke-width="1"/>' : "") +
      '<path d="' + d + " L" + W + " " + H + " L0 " + H + ' Z" fill="url(#' + gid + ')"/><path d="' + d + '" fill="none" stroke="#2de2ff" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>';
  }
  function renderRun() {
    const b = $("run-btn");
    b.disabled = !core.ready;
    const started = core.cycleN > 0 || core.tokens.size > 0 || core.books().some(function (k) { return eng(k).state.curve.length > 1; });
    b.textContent = core.running ? "Jeda Simulasi" : started ? "Lanjutkan Simulasi" : "Mulai Simulasi";
    b.className = "run big" + (core.running ? " pause" : "");
    $("core-spin").className = "core-ico" + (core.busy ? " on" : core.running ? "" : " paused");
  }
  function renderMeta() {
    let m;
    if (!core.ready) m = "Menyiapkan agen…";
    else if (core.busy) m = "Siklus #" + core.cycleN + " berjalan · antrean " + core.queue.length;
    else if (core.running && core.nextCycleAt) { const lim = core.settings.cycleSec, over = core.lastCycleMs > lim * 1000, left = Math.max(0, Math.round((core.nextCycleAt - Date.now()) / 1000)); m = "Siklus #" + core.cycleN + " selesai dalam " + Math.round((core.lastCycleMs || 0) / 1000) + " dtk (target " + lim + " dtk" + (over ? ", MELEBIHI → berikutnya langsung" : "") + ") · berikutnya " + (over && left === 0 ? "sekarang" : left + " dtk") + " · antrean " + core.queue.length + " · " + core.settings.perCycle + " token/siklus"; }
    else if (core.cycleN) m = "Dijeda · " + core.cycleN + " siklus (pemantauan keluar posisi ikut berhenti saat dijeda)";
    else m = "Belum dimulai. Tekan Mulai Simulasi.";
    $("core-meta").textContent = m;
  }
  function renderSteps() {
    const order = ["scout", "market", "smartmoney", "risk", "debate", "report"];
    const ic = { done: "✓", run: "", fail: "✕", veto: "!", warn: "!", wait: "" };
    $("steps").innerHTML = order.map(function (a) {
      const s = core.steps.find(function (x) { return x.agent === a; }), am = core.agentMeta[a] || {};
      let st = s ? s.state : "wait", tx = s ? s.text : (core.running ? "menunggu giliran" : META.AGENTS[a].role);
      if (a === "risk" && core.ready && !core.risk.ready) { st = "fail"; tx = "TIDAK TERSEDIA: " + core.risk.error + " (percobaan " + core.risk.attempts + "). Entri/keluar dijeda; mencoba lagi otomatis."; }
      else if ((am.state === "TIDAK TERSEDIA" || am.state === "GAGAL") && st !== "run") { st = "fail"; tx = am.state + ": " + (am.lastError || "?"); }
      return '<li class="ag st-' + st + '"><span class="av">' + AICON[a] + '</span><div class="mid"><div class="an">' + esc(META.AGENTS[a].title) + (st === "veto" ? " · VETO" : "") + '</div><div class="tx">' + esc(tx) + '</div></div><span class="sc" aria-hidden="true">' + ic[st] + "</span></li>";
    }).join("");
  }
  function cmpLine(x) {
    const m = x.m, n = m.trades;
    return '<span class="k"><b class="b-' + x.id + '">' + esc(bookName(x.id)) + "</b></span>" +
      '<span class="v">' + n + (m.sampleOk ? "" : "/" + m.minSample) + '</span><span class="v ' + (n ? cls(m.netUsd) : "flat") + '">' + (n ? pct(m.netPct, 2) : "—") + '</span><span class="v">' + (m.winRate == null ? "—" : m.winRate.toFixed(0) + "%") + "</span>";
  }
  function renderCmpMini() {
    if (!core.ready) return;
    const c = core.compare();
    $("cmp-mini").innerHTML = '<div class="cmp"><span class="h">Profil</span><span class="h r">Trade</span><span class="h r">PnL</span><span class="h r">Win</span>' + c.list.map(cmpLine).join("") + '</div><p class="cmp-note">' + esc(c.leader.text) + " Trade selesai dihitung dari ledger; posisi terbuka belum dihitung. Metrik dengan sampel &lt; " + D3M.MIN_SAMPLE + " = HYPOTHESIS.</p>";
  }
  function doneRow(d) {
    return '<li><button class="row-btn ico-row" type="button" data-act="token" data-mint="' + esc(d.mint) + '">' + ico(d.mint, d.symbol) + '<span class="mm"><span class="sym">' + esc(d.symbol || "?") + "</span>" + catChip(d.category) + chip(d.status) + '</span><span class="rt">' + (d.score == null ? "skor UNKNOWN" : "skor " + d.score) + " · " + hhmmss(d.at) + '</span><span class="why">' + esc(d.why || "") + "</span></button></li>";
  }
  function renderDone() {
    const el = $("done");
    const rows = core.done.slice(0, 6).map(function (d) { const t = core.tokens.get(d.mint); return Object.assign({}, d, t ? { status: t.status, why: t.why, category: t.category } : {}); });
    el.innerHTML = rows.length ? rows.map(doneRow).join("") : '<li class="empty">Belum ada token yang selesai dianalisis.</li>';
  }
  /* ---------- Baris gaya Phantom: logo | simbol + harga | PnL $ & % (MC sekunder) ---------- */
  function mcOf(mint) { const t = core.tokens.get(mint); const m = t && t.market; return m ? (m.marketCap != null ? m.marketCap : m.fdv) : null; }
  function nameOf(mint, fb) { const t = core.tokens.get(mint); return (t && t.name) || fb || ""; }
  function qtyFmt(q) { if (q == null || !isFinite(q)) return "UNKNOWN"; const a = Math.abs(q); return a >= 1e9 ? (q / 1e9).toFixed(2) + "B" : a >= 1e6 ? (q / 1e6).toFixed(2) + "M" : a >= 1e3 ? (q / 1e3).toFixed(1) + "K" : q.toFixed(a >= 100 ? 0 : 2); }
  /* v0.5.2: umur harga terakhir per posisi. Gagal/basi (> 30 dtk) = DATA TIDAK TERSEDIA, bukan angka beku. */
  function markAgeText(p) {
    if (!p.markAt) return { bad: true, text: "harga terakhir: DATA TIDAK TERSEDIA (belum ada mark)" };
    const s = Math.round((Date.now() - p.markAt) / 1000);
    if (p.markOk === false) return { bad: true, text: "harga terakhir: DATA TIDAK TERSEDIA (kuotasi gagal" + (p.markFailWhy ? ": " + p.markFailWhy : p.srcConflict ? ": sumber berbeda" : "") + "; terakhir berhasil " + s + " dtk lalu)" };
    if (s > 30) return { bad: true, text: "harga terakhir diperbarui " + s + " dtk lalu (BASI)" };
    return { bad: false, text: "harga terakhir diperbarui " + s + " dtk lalu" };
  }
  function liveChip(p) {
    const age = p.markAt ? Date.now() - p.markAt : null;
    if (age == null) return '<span class="chip l-UNKNOWN">DATA UNAVAILABLE</span>';
    return age < 180000 ? '<span class="chip s-hold" title="' + esc(p.markSource || "") + '">LIVE ' + esc((p.markSource || "").replace(/ \(.*$/, "")) + "</span>" : '<span class="chip s-watch">MARK STALE ' + hhmmss(p.markAt) + "</span>";
  }
  function posStatus(p, b) {
    const en = eng(b).params, chips = [];
    const tr = p.peakPrice && p.midAtEntry && (p.peakPrice / p.midAtEntry - 1) >= en.trailStart;
    if (p.tiersDone && p.tiersDone.length) chips.push("TP" + p.tiersDone.length);
    if (tr) chips.push("TRAIL");
    if (!chips.length) chips.push("OPEN");
    return chips.map(function (c) { return '<span class="chip st-' + c.slice(0, 2) + '">' + c + "</span>"; }).join("");
  }
  function openRow(p, b, withClose) {
    const v = p.qty * p.lastPrice, pl = v + (p.realizedProceeds || 0) - p.costUsd, cost = p.costUsd, pp = cost ? pl / cost * 100 : null;
    return '<li class="pr"><button class="row-btn pr-b" type="button" data-act="token" data-mint="' + esc(p.mint) + '">' + ico(p.mint, p.symbol, true) +
      '<span class="mid"><span class="sym">' + esc(p.symbol) + '<span class="tag b-' + b + '">' + esc(bookName(b)) + "</span>" + (p.manual && b !== "manual" ? '<span class="tag b-manual">MANUAL</span>' : "") + "</span>" + (nameOf(p.mint, p.name) ? '<span class="sub2 nm">' + esc(nameOf(p.mint, p.name)) + "</span>" : "") +
      '<span class="sub2">' + price(p.fillPrice) + " → " + price(p.lastPrice) + '</span><span class="sub2">' + usd(p.costUsd) + " · " + qtyFmt(p.qty) + " token · MC " + big(mcOf(p.mint)) + '</span><span class="sub2">masuk ' + hhmmss(p.openedAt) + '</span><span class="chips">' + posStatus(p, b) + liveChip(p) + '</span><span class="sub2 markage' + (markAgeText(p).bad ? " err" : "") + '">' + esc(markAgeText(p).text) + "</span></span>" +
      (markAgeText(p).bad ? '<span class="rr"><b class="flat">DATA TIDAK TERSEDIA</b><span class="lbl2">P/L tidak dihitung: harga tidak segar</span></span>' : '<span class="rr"><b class="' + cls(pl) + '">' + sgn(pl) + '</b><span class="' + cls(pl) + '">' + pct(pp, 1) + '</span><span class="lbl2">belum realisasi' + (p.realizedProceeds ? " + parsial" : "") + "</span></span>") + "</button>" +
      (withClose ? '<button class="btn sm" type="button" data-act="close-pos" data-mint="' + esc(p.mint) + '" data-book="' + b + '">Jual</button>' : "") + ext(p.mint, true) + "</li>";
  }
  function closedRow(t, b) {
    const mult = t.costUsd > 0 ? t.proceedsUsd / t.costUsd : null, qty = t.entryFill > 0 ? t.costUsd / t.entryFill : null;
    return '<li class="pr"><div class="row-btn pr-b">' + ico(t.mint, t.symbol, true) +
      '<span class="mid"><span class="sym">' + esc(t.symbol) + '<span class="tag b-' + b + '">' + esc(bookName(b)) + "</span>" + (t.rugged ? '<span class="tag b-rug">RUGGED</span>' : "") + (t.manual ? '<span class="tag b-manual">MANUAL</span>' : "") + "</span>" + (nameOf(t.mint, t.name) ? '<span class="sub2 nm">' + esc(nameOf(t.mint, t.name)) + "</span>" : "") +
      '<span class="sub2">' + price(t.entryFill) + " → " + price(t.exitMid) + '</span><span class="sub2">' + usd(t.costUsd) + " · ≈" + qtyFmt(qty) + " token · MC " + big(mcOf(t.mint)) + '</span><span class="sub2">' + hhmmss(t.openedAt) + " → " + hhmmss(t.closedAt) + '</span><span class="chips"><span class="chip st-CL">CLOSED</span><span class="chip">' + esc(t.reason) + "</span>" + (t.partials && t.partials.length ? '<span class="chip st-TP">TP×' + t.partials.length + "</span>" : "") + "</span></span>" +
      '<span class="rr"><b class="' + cls(t.pnlUsd) + '">' + sgn(t.pnlUsd) + '</b><span class="' + cls(t.pnlUsd) + '">' + (mult == null ? "" : mult.toFixed(2) + "x · ") + pct(t.pnlPct, 1) + '</span><span class="lbl2">terealisasi</span></span></div></li>';
  }
  function allClosed(books, n) {
    const out = []; books.forEach(function (b) { eng(b).state.closed.forEach(function (t) { out.push({ t: t, b: b }); }); });
    out.sort(function (a, c) { return c.t.closedAt - a.t.closedAt; }); return out.slice(0, n || 100);
  }
  function renderTrades() {
    const rows = allClosed(core.books(), 6), el = $("trades");
    let open = 0; core.books().forEach(function (b) { open += Object.keys(eng(b).state.positions).length; });
    el.innerHTML = rows.length ? rows.map(function (r) { return closedRow(r.t, r.b); }).join("") : '<li class="empty">' + (open ? "BELUM ADA TRADE SELESAI (" + open + " posisi terbuka)." : "NO TRADE: belum ada entri.") + "</li>";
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

  /* ---------- Independensi A1-A8 / Replay / Sumber Data ---------- */
  function ist(s) { return '<span class="chip ist-' + esc(s) + '">' + esc(s) + "</span>"; }
  function indSummary() {
    const ind = core.independence();
    return '<p class="note">Status keseluruhan: ' + ist(ind.overall) + (ind.at ? " · tes terakhir " + hhmmss(ind.at) : " · self-test belum berjalan") + " · diturunkan hanya dari hasil tes, tidak pernah diisi manual.</p><ul class=\"list\">" + ind.items.map(function (x) { return "<li><b>" + x.id + "</b> " + esc(x.name) + " " + ist(x.status) + "</li>"; }).join("") + "</ul>";
  }
  function fmtMs(x) { return x == null ? "—" : x < 1 ? x.toFixed(3) : x < 100 ? x.toFixed(2) : x.toFixed(0); }
  function latRows(map, only) {
    const k = Object.keys(map || {}).filter(function (n) { return !only || only.test(n); });
    if (!k.length) return '<p class="note">Belum ada sampel. Angka hanya muncul setelah diukur.</p>';
    return '<div class="tbl"><div class="tr th"><span>metrik</span><span>n</span><span>P50</span><span>P95</span><span>P99</span></div>' + k.map(function (n) { const v = map[n]; return '<div class="tr"><span>' + esc(n) + "</span><span>" + v.n + "</span><span>" + fmtMs(v.p50) + "</span><span>" + fmtMs(v.p95) + "</span><span>" + fmtMs(v.p99) + "</span></div>"; }).join("") + '</div><p class="note">ms, nearest-rank. n kecil (< 20) = belum representatif.</p>';
  }
  /* v0.5.4: bukti jujur bahwa RE-ANCHOR terjadi (rantai lama diarsipkan, celah dicatat, segmen baru bertanda tangan). */
  function reanchorSec() {
    const an = core.anchors || []; if (!an.length) return "";
    return '<div class="sec"><h3>RE-ANCHOR RANTAI AUDIT <span class="chip ist-PARTIAL">' + an.length + "×</span></h3>" +
      '<p class="note">Rantai audit lama pernah terputus (bug v0.5.3: event yang sudah ditandatangani tidak tercatat karena balasan agen datang terlambat). Tidak ada bukti perubahan isi/tanda tangan; <b>penyebabnya tidak bisa dibuktikan secara kriptografis</b>, hanya konsisten dengan bug itu. Event lama DIARSIPKAN (bukan dihapus), celah dicatat apa adanya, lalu segmen baru dimulai dengan event \'reanchor\' bertanda tangan yang tersambung ke ekor arsip. Posisi, ledger, dan Risk Guard tidak berubah.</p>' +
      '<ul class="list">' + an.map(function (a) { return "<li><b>" + esc(a.agent) + "</b> · " + new Date(a.at).toLocaleString("id-ID") + " · v" + esc(a.version) + " · diarsipkan " + a.archivedCount + " event (seq " + a.firstSeq + "–" + a.lastSeq + ") · celah: " + a.gaps.map(function (g) { return g.from + "→" + g.to + " (" + g.missing + " hilang)"; }).join(", ") + " · total hilang " + a.missingTotal + " · " + (a.eventId ? "event reanchor " + esc(a.eventId.slice(0, 8)) + " tercatat" : '<span class="err">event reanchor belum tercatat</span>') + "</li>"; }).join("") + "</ul></div>";
  }
  function renderIndependence() {
    const ind = core.independence(), r = core.indep || {}, h = core.halt;
    let o = '<div class="sec"><h3>STATUS ' + ist(ind.overall) + '</h3><p class="note">Di iPhone A1 dan A2 maksimal PARTIAL: agen = Web Worker (bukan proses OS) dan data = IndexedDB (bukan Postgres) — butuh backend Mac (ditunda). Status lain naik ke PASS hanya jika semua tesnya lulus dan ada bukti live.</p>' +
      '<dl class="kv"><dt>Tes terakhir</dt><dd>' + (ind.at ? new Date(ind.at).toLocaleString("id-ID") + " (" + esc(ind.trigger || "?") + ", " + (ind.durationMs != null ? ind.durationMs.toFixed(0) + " ms di worker" : "") + ")" : "belum pernah") + "</dd><dt>Versi implementasi</dt><dd>d3i-" + esc(D3I.VERSION) + "</dd></dl>" + (ind.error ? '<p class="err">' + esc(ind.error) + "</p>" : "") +
      '<div class="btns"><button class="btn" type="button" data-act="indep-run"' + (ind.busy ? " disabled" : "") + ">" + (ind.busy ? "Menjalankan…" : "Jalankan self-test sekarang") + '</button></div><p class="note">Berjalan di worker sekali saat startup dan sesuai permintaan, tidak tiap siklus.</p></div>';
    o += '<div class="sec"><h3>KENDALI DARURAT ' + (h ? '<span class="chip ist-FAIL">' + esc(h.mode) + "</span>" : '<span class="chip ist-PASS">NORMAL</span>') + "</h3>" + (h ? '<p class="err">' + esc(h.reason) + "</p>" : "") +
      '<div class="btns"><button class="btn' + (h ? "" : " danger") + '" type="button" data-act="halt-toggle">' + (h ? "Lanjutkan trading (setujui konfigurasi + tes ulang)" : "PAUSE DARURAT") + '</button></div><p class="note">Pause/kegagalan validasi kritis menghentikan analisis dan BUY baru. Posisi terbuka tetap dipantau dan tidak dijual paksa.</p><ul class="list">' +
      Object.keys(META.AGENTS).map(function (a) { const off = !!core.stopped[a]; return '<li><b>' + esc(META.AGENTS[a].title) + "</b> " + (off ? '<span class="chip ist-FAIL">DIHENTIKAN</span>' : '<span class="chip ist-PASS">AKTIF</span>') + ' <button class="btn sm" type="button" data-act="agent-stop" data-agent="' + a + '">' + (off ? "Jalankan" : "Stop") + '</button> <button class="btn sm" type="button" data-act="key-rotate" data-agent="' + a + '">Rotasi kunci</button> <button class="btn sm" type="button" data-act="key-revoke" data-agent="' + a + '">Cabut kunci</button></li>'; }).join("") + "</ul></div>";
    ind.items.forEach(function (x) {
      o += '<div class="sec"><h3>' + x.id + " · " + esc(x.name) + " " + ist(x.status) + '</h3><dl class="kv"><dt>Lulus / gagal / lewati</dt><dd>' + x.passed + " / " + x.failed + " / " + x.skipped + "</dd><dt>Tes terakhir</dt><dd>" + (x.at ? hhmmss(x.at) : "—") + "</dd><dt>Versi</dt><dd>" + esc(x.version) + "</dd></dl>" + (x.reason ? '<p class="note">' + (x.status === "FAIL" ? "Alasan gagal: " : "Catatan: ") + esc(x.reason) + "</p>" : "") +
        (x.tests && x.tests.length ? '<details><summary>Bukti / tes (' + x.tests.length + ")</summary><ul class=\"list\">" + x.tests.map(function (y) { return "<li>" + (y.status === "pass" ? "✓" : y.status === "fail" ? "✕" : "–") + " " + esc(y.name) + (y.detail ? '<div class="sub2">' + esc(y.detail) + "</div>" : "") + "</li>"; }).join("") + "</ul></details>" : "") + "</div>";
    });
    const s = core.session, cfg = core.cfgHistory || [];
    o += '<div class="sec"><h3>A7 · KONFIGURASI & SESI</h3><dl class="kv"><dt>Sidik jari SHA-256</dt><dd class="num">' + esc((core.curCfgHash || "").slice(0, 32)) + "…</dd><dt>Sesi</dt><dd>" + (s ? esc(s.snap.sid.slice(-8)) + " · " + (s.valid ? '<span class="chip ist-PASS">VALID</span>' : '<span class="chip ist-FAIL">INVALID</span>') + " · " + esc(s.approvedBy) : "—") + "</dd><dt>Versi disetujui</dt><dd>" + cfg.length + "</dd></dl>" + (s && !s.valid ? '<p class="err">' + esc(s.invalidReason) + "</p>" : "") +
      '<ul class="list">' + cfg.slice(-5).reverse().map(function (c) { return "<li>v" + c.ver + " · " + esc(c.hash.slice(0, 12)) + "… · " + hhmmss(c.at) + " · " + esc(c.approvedBy) + "</li>"; }).join("") + '</ul><div class="btns"><button class="btn" type="button" data-act="cfg-approve">Setujui konfigurasi saat ini</button></div></div>';
    o += reanchorSec();
    o += '<div class="sec"><h3>A6 · RANTAI AUDIT LIVE</h3>' + (r.chain ? '<p class="note">' + (r.chain.ok ? "Terverifikasi: " : "RANTAI PUTUS: ") + r.chain.checked + " event, " + r.chain.agents + " agen" + (r.chain.ok ? "." : ". " + esc((r.chain.breaks[0] || {}).why || "")) + "</p>" : '<p class="note">Belum ada event terverifikasi.</p>') + '<p class="note">Batas jujur: tanda tangan + rantai hash mendeteksi perubahan, penghapusan, dan pemotongan riwayat. Koordinator yang seluruhnya disusupi dan menulis ulang SEMUA store dengan kunci baru tidak bisa dicegah di browser (butuh jangkar eksternal/backend).</p></div>';
    o += '<div class="sec"><h3>LATENSI (diukur, ms)</h3><p class="note">Self-test di worker (kripto & protokol):</p>' + latRows(r.latency, null) + '<p class="note">Live di aplikasi (RTT agen, siklus, provider):</p>' + latRows(core.lat.all(), null) + "</div>";
    return o;
  }
  function renderReplay() {
    const r = (core.indep || {}).replay;
    let o = '<div class="sec"><h3>REPLAY COUNTERFACTUAL (A8) · TERPISAH dari hasil live</h3><p class="note">Memutar ulang input TEREKAM tiap keputusan (skor → kategori → filter 5 profil) secara deterministik, tanpa look-ahead (input bertimestamp setelah keputusan ditolak, Date.now dikunci ke waktu keputusan) dan tanpa jaringan. Hasil di bawah adalah SIMULASI ULANG, bukan trade.</p></div>';
    if (!r || !r.n) return o + '<p class="empty">Belum ada keputusan terekam atau self-test belum dijalankan. Jalankan simulasi lalu self-test.</p><div class="btns"><button class="btn" type="button" data-act="indep-run">Jalankan self-test</button></div>';
    o += '<div class="sec"><dl class="kv"><dt>Keputusan terekam direplay</dt><dd>' + r.n + "</dd><dt>Pelanggaran look-ahead</dt><dd>" + r.lookahead + "</dd><dt>Latensi replay per keputusan</dt><dd>" + (function () { const l = (core.indep.latency || {}).replay_decision_live; return l ? "P50 " + fmtMs(l.p50) + " · P95 " + fmtMs(l.p95) + " · P99 " + fmtMs(l.p99) + " ms (n " + l.n + ")" : "—"; })() + "</dd></dl></div>";
    o += '<div class="sec"><h3>DIVERGENSI & HASIL PER SKENARIO</h3>' + r.variants.map(function (v) {
      return '<div class="bookbox"><h4>' + esc(v.name) + "</h4><dl class=\"kv\"><dt>Entri di replay</dt><dd>" + v.wouldOpen + "</dd><dt>Entri live (dibuka)</dt><dd>" + v.liveOpened + "</dd>" + (v.key === "same" ? "<dt>Divergensi vs keputusan live</dt><dd>" + v.divergent + "</dd>" : "") +
        "<dt>Hasil live (PNL% posisi nyata)</dt><dd>" + (v.liveOutcomePct == null ? "—" : pct(v.liveOutcomePct, 1) + " (n " + v.liveN + ")") + "</dd><dt>Hasil counterfactual</dt><dd>" + (v.estOutcomePct == null ? "—" : pct(v.estOutcomePct, 1) + " (n " + v.estN + ") " + lab("ESTIMATE")) + "</dd></dl></div>";
    }).join("") + '<p class="note">Hasil counterfactual = harga sekarang vs harga saat keputusan − biaya pulang-pergi ±3% (ESTIMATE; tanpa jalur keluar nyata). Bukan bukti profit.</p></div>';
    return o;
  }
  function renderSources() {
    const pf = core.pump && core.pump.status(), ds = core.dataState();
    let o = '<div class="sec"><h3>SUMBER DATA ' + '<span class="dchip ' + (ds.state === "LIVE DATA" ? "live" : "none") + '">' + esc(ds.state) + '</span></h3><p class="note">' + esc(ds.why) + "</p>" + provRows() + "</div>";
    o += '<div class="sec"><h3>pump.fun via PumpPortal ' + (pf && pf.state === "LIVE" ? '<span class="chip s-hold">LIVE</span>' : '<span class="chip l-UNKNOWN">' + esc(pf ? pf.state === "DIJEDA" || pf.state === "MENUNGGU" ? pf.state : "TIDAK TERSEDIA" : "TIDAK TERSEDIA") + "</span>") + "</h3>" + (pf ? '<dl class="kv"><dt>Koneksi</dt><dd>' + esc(pf.state) + (pf.error ? " · " + esc(pf.error) : "") + "</dd><dt>Token baru / graduasi</dt><dd>" + pf.counts.create + " / " + pf.counts.migrate + "</dd><dt>Reconnect</dt><dd>" + pf.counts.reconnects + " (auto, backoff)</dd><dt>Terakhir menerima</dt><dd>" + (pf.lastMsgAt ? hhmmss(pf.lastMsgAt) : "—") + "</dd><dt>Antre / siap</dt><dd>" + pf.buffered + " / " + pf.ready + '</dd></dl><p class="note">WebSocket data gratis PumpPortal (subscribeNewToken, subscribeMigration) memasok Scout. Aliran per-trade butuh API key, jadi tidak dipakai.</p>' : '<p class="note">Umpan belum dimulai.</p>') + "</div>";
    o += '<div class="sec"><h3>GMGN <span class="chip l-UNKNOWN">TIDAK TERSEDIA</span></h3><p class="note"><b>GMGN: tidak tersedia dari browser.</b> Diuji dari box pada 8 Des 2026 (WITA): endpoint publik gmgn.ai (rank/quotation, token_info) membalas HTTP 403 (halaman Cloudflare) tanpa header CORS, jadi tidak bisa dipanggil dari situs statis tanpa kunci atau proxy. Tidak memakai proxy/scraping. Hasil ini hasil uji, bukan status live. Tombol "Buka di GMGN" tetap membuka situs GMGN di tab baru.</p></div>';
    o += '<div class="sec"><h3>X (Twitter)</h3><p class="note">TIDAK ADA: butuh API key yang tidak bisa disimpan di situs statis publik.</p></div>';
    return o;
  }
  /* ---------- Beli manual & keranjang (PAPER) ---------- */
  let mbState = { mint: "", amt: "", unit: "usd", busy: false, html: "" };
  let basket = null;   // { mints, pct, pre: {mint: result}, busy, results }
  function reasonList(rs) { return '<ul class="list">' + (rs || []).map(function (r) { return "<li>" + esc(r) + "</li>"; }).join("") + "</ul>"; }
  function preRow(m, r) {
    const stx = basket && basket.busy && basket.stage && basket.stage[m];
    const stageHtml = stx ? '<span class="sub2">' + (stx.stage === "latency" ? "menunggu latensi " + Math.max(0, Math.ceil((stx.until - Date.now()) / 1000)) + " dtk" : stx.stage === "done" ? (basket.part[m] && basket.part[m].ok ? "TERISI" : "tidak dibeli") : "pra-cek + tiket berjalan…") + "</span>" : "";
    const st = basket && basket.stage && basket.stage[m];
    if (!r && st && basket.busy && st.stage !== "done") { const left = st.until ? Math.max(0, Math.ceil((st.until - Date.now()) / 1000)) : null; return '<li class="pr"><span class="mid"><span class="sym num">' + esc(m.slice(0, 6) + "…" + m.slice(-4)) + '</span><span class="sub2">' + (st.stage === "latency" ? "menunggu latensi " + left + " dtk" : st.stage === "done" ? "selesai" : "pra-cek + tiket berjalan…") + '</span></span></li>'; }
    if (!r) return '<li class="pr"><span class="mid"><span class="sym num">' + esc(m.slice(0, 6) + "…" + m.slice(-4)) + '</span><span class="sub2">pra-cek berjalan…</span></span></li>';
    return '<li class="pr"><span class="mid"><span class="sym">' + esc(r.symbol && r.symbol !== "?" ? r.symbol : m.slice(0, 6) + "…") + " " + (r.ok ? '<span class="chip ist-PASS">LOLOS PRA-CEK</span>' : '<span class="chip ist-FAIL">DITOLAK</span>') + '</span><span class="sub2 num">' + esc(m) + '</span><span class="sub2">harga ' + (r.priceUsd != null ? price(r.priceUsd) : "UNKNOWN") + " · likuiditas " + (r.liquidityUsd != null ? big(r.liquidityUsd) : "UNKNOWN") + " · umur " + (r.ageMin != null ? Math.round(r.ageMin) + " mnt" : "UNKNOWN") + (r.category ? " · " + esc(r.category) : "") + (r.sell ? " · rute jual Jupiter " + (r.sell.ok ? "ADA" + (r.sell.impactPct != null ? " (dampak " + r.sell.impactPct.toFixed(2) + "%)" : "") : "TIDAK") : "") + "</span>" + (r.ok ? "" : reasonList(r.reasons)) + stageHtml + "</span></li>";
  }
  function renderBuy(arg) {
    if (arg && arg !== mbState.mint) mbState = { mint: arg, amt: mbState.amt, unit: mbState.unit, busy: false, html: "" };
    const e = eng("manual"), cash = e ? e.cash() : 0;
    return '<p class="note">PAPER saja: tidak ada wallet, tidak ada transaksi nyata. Tetap lewat Risk Guard (tiket bertanda tangan sekali pakai), model biaya/slippage, latensi ' + core.settings.latencySec + " dtk dan peluang gagal-tx " + Math.round((core.settings.failProb || 0) * 100) + "%. Posisi ditandai MANUAL; keluar otomatis (TP/trailing/RUGGED) berlaku; ada tombol tutup manual di Posisi.</p>" +
      '<dl class="kv"><dt>Kas buku Manual</dt><dd>' + usd(cash) + "</dd></dl>" +
      '<div class="field"><label for="mb-mint">CA / mint token</label><input id="mb-mint" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(mbState.mint) + '" placeholder="tempel alamat token"></div>' +
      '<div class="field"><label for="mb-amt">Jumlah</label><input id="mb-amt" type="number" min="1" step="1" value="' + esc(mbState.amt) + '" placeholder="mis. 50"></div>' +
      '<div class="seg" role="tablist"><button type="button" data-act="mb-unit" data-u="usd" class="' + (mbState.unit === "usd" ? "on" : "") + '">$ USD</button><button type="button" data-act="mb-unit" data-u="pct" class="' + (mbState.unit === "pct" ? "on" : "") + '">% dari kas</button></div>' +
      '<div class="btns"><button class="btn" type="button" data-act="mb-check"' + (mbState.busy ? " disabled" : "") + '>Pra-cek Risk Guard</button><button class="btn primary" type="button" data-act="mb-buy"' + (mbState.busy ? " disabled" : "") + ">" + (mbState.busy ? "Memproses…" : "Beli (PAPER)") + '</button></div><div id="mb-out">' + mbState.html + "</div>";
  }
  function markGapText() {
    let mx = 0, last = null, n = 0;
    core.books().forEach(function (b) { const ps = eng(b).state.positions; Object.keys(ps).forEach(function (k) { n++; if (ps[k].maxMarkGapSec > mx) mx = ps[k].maxMarkGapSec; if (ps[k].lastMarkGapSec != null) last = ps[k].lastMarkGapSec; }); });
    return n ? "terpanjang " + mx.toFixed(0) + " dtk · terakhir " + (last != null ? last.toFixed(0) : "?") + " dtk (target " + (core.settings.fastMarkSec || 8) + " dtk; loop mark berjalan terpisah dari siklus scan)" : "belum ada posisi terbuka";
  }
  function renderBasket() {
    if (!basket) return '<p class="empty">Tidak ada keranjang. Buka tautan dengan ?basket=&lt;mint1&gt;,&lt;mint2&gt;&amp;pct=20.</p>';
    const e = eng("manual"), cash = e ? e.cash() : 0, each = cash * basket.pct / 100;
    const capUsd = core.manualCapUsd(), overCap = each > capUsd + 1e-9;
    let h = (overCap ? '<div class="warnbox"><b>Peringatan ukuran.</b> ' + basket.pct + "% per token ($" + each.toFixed(2) + ") melebihi batas wajar per token Manual (" + (core.settings.maxPerTokenManualPct || 10) + "% = $" + capUsd.toFixed(2) + "). Diizinkan karena persentase eksplisit di tautan; kecilkan pct bila ragu.</div>" : "") + '<p class="note">Keranjang dari tautan. TIDAK ADA pembelian otomatis: pembelian hanya terjadi setelah Anda mengetuk "Beli semua (PAPER)". Tiap token tetap lewat Risk Guard + tiket bertanda tangan + biaya/latensi yang sama; yang ditolak menampilkan aturan persisnya.</p><dl class="kv"><dt>Per token</dt><dd>' + basket.pct + "% kas Manual ≈ " + usd(each) + " (dari " + usd(cash) + ")</dd><dt>Token</dt><dd>" + basket.mints.length + "</dd></dl>";
    h += '<ul class="list">' + basket.mints.map(function (m) { return preRow(m, basket.pre[m]); }).join("") + "</ul>";
    const rn = riskNote(); if (rn) h += '<div class="warnbox"><b>' + esc(rn) + '.</b> Tiket tidak bisa diterbitkan; pembelian ditolak sampai Risk Guard pulih.</div>';
    if (basket.watchdogMsg) h += '<div class="warnbox">' + esc(basket.watchdogMsg) + "</div>";
    if (basket.results) h += '<div class="sec"><h3>HASIL</h3><ul class="list">' + basket.results.results.map(function (r) { return "<li><b>" + esc(r.symbol || r.mint.slice(0, 6)) + "</b> " + (r.ok ? '<span class="chip ist-PASS">TERISI</span> ' + usd(r.position.costUsd) + " @ " + price(r.position.fillPrice) : '<span class="chip ist-FAIL">TIDAK</span>' + reasonList(r.reasons)) + "</li>"; }).join("") + "</ul></div>";
    h += '<div class="btns"><button class="btn" type="button" data-act="basket-check"' + (basket.checking ? " disabled" : "") + '>Cek ulang</button><button class="btn primary" type="button" data-act="basket-buy"' + (basket.busy || basket.results ? " disabled" : "") + ">" + (basket.busy ? "Memproses… (" + countdownText() + ")" : basket.results ? "Selesai" : "Beli semua (PAPER)") + "</button></div>";
    return h;
  }
  function cashEach() { const e = eng("manual"); return e ? e.cash() * basket.pct / 100 : 0; }
  function withT(p, ms, fb) { let tm; return Promise.race([Promise.resolve(p).catch(function (e) { return { ok: false, reasons: ["gagal: " + (e && e.message || e)] }; }), new Promise(function (r) { tm = setTimeout(function () { r(fb); }, ms); })]).then(function (v) { clearTimeout(tm); return v; }); }
  function riskNote() { const rs = core.riskStatus ? core.riskStatus() : null; return rs && !rs.ready ? "Risk Guard TIDAK TERSEDIA" + (rs.error ? ": " + rs.error : "") : ""; }
  async function basketCheck() {
    if (!basket || basket.checking) return; basket.checking = true; basket.pre = {}; redraw();
    const ms = core.settings.precheckTimeoutMs || 25000;
    await Promise.all(basket.mints.map(async function (m) {   // paralel: satu token macet tidak menahan yang lain
      const r = await withT(core.manualPrecheck(m, cashEach()), ms + 1000, { mint: m, ok: false, timeout: true, reasons: ["DATA TIDAK TERSEDIA: pra-cek melebihi " + Math.round(ms / 1000) + " dtk (batas waktu)" + (riskNote() ? "; " + riskNote() : "") + " — ditolak"] });
      basket.pre[m] = r; redraw();
    }));
    basket.checking = false; redraw();
  }
  function redraw() { if (!$("sheet-root").hidden) drawSheet(); }
  function startCountdown() {
    clearInterval(basket.cdTimer);
    basket.cdTimer = setInterval(function () { if (!basket || !basket.busy) { clearInterval(basket.cdTimer); return; } redraw(); }, 500);
  }
  function countdownText() {
    const now = Date.now(); let best = null;
    Object.keys(basket.stage || {}).forEach(function (m) { const s = basket.stage[m]; if (s.stage === "latency" && s.until) { const left = Math.max(0, (s.until - now) / 1000); if (best == null || left > best) best = left; } });
    const el = Math.round((now - basket.buyAt) / 1000);
    return best != null ? "latensi " + Math.ceil(best) + " dtk" : "berjalan " + el + " dtk";
  }
  function parseBasket() {
    try {
      const u = new URLSearchParams(location.search), b = u.get("basket"); if (!b) return null;
      const mints = Array.from(new Set(b.split(",").map(function (x) { return x.trim(); }).filter(Boolean))).slice(0, 10);
      const pct = Math.max(1, Math.min(100, Number(u.get("pct")) || 10));
      return { mints: mints.filter(function (m) { return D3U.isMint(m); }), bad: mints.filter(function (m) { return !D3U.isMint(m); }), pct: pct, pre: {}, busy: false, results: null };
    } catch (e) { return null; }
  }
  let rvHtml = "";   // hasil tampilan dompet disimpan agar tidak hilang saat sheet digambar ulang
  function rvSet(h) { rvHtml = h; const o = $("rv-out"); if (o) o.innerHTML = h; }
  async function walletLoad(addr) {
    rvSet('<p class="note">Memuat dari RPC publik…</p>');
    const v = await D3RV.view(addr);
    if (!v.ok) { rvSet('<p class="err">' + esc(v.error) + "</p>"); return; }
    let px = {};
    try { const q = await core.call("market", "quotes", { mints: v.tokens.map(function (t) { return t.mint; }).slice(0, 30), withSol: true }); px = q.quotes || {}; if (q.sol) core.sol = q.sol; } catch (e) { /* harga tidak tersedia */ }
    const solUsd = core.sol && core.sol.priceUsd;
    let h = '<dl class="kv"><dt>Alamat</dt><dd class="num">' + esc(v.address) + "</dd><dt>SOL</dt><dd>" + (v.sol == null ? "UNKNOWN" : v.sol.toFixed(4) + (solUsd ? " ≈ " + usd(v.sol * solUsd) : "")) + "</dd><dt>Dibaca</dt><dd>" + hhmmss(v.fetchedAt) + " · " + esc(v.source) + "</dd></dl>";
    const tokErr = v.errors.some(function (e) { return /akun token/.test(e); });
    h += "<h4>Posisi token (" + (tokErr && !v.tokens.length ? "DATA TIDAK TERSEDIA" : v.tokens.length) + ")</h4>" + (tokErr && !v.tokens.length ? '<p class="err">Saldo token tidak bisa dibaca dari RPC publik saat ini (lihat alasan di bawah). Bukan berarti kosong.</p>' : v.tokens.length ? '<ul class="list">' + v.tokens.map(function (t) { const q = px[t.mint]; return '<li><span class="num">' + esc(q && q.symbol || t.mint.slice(0, 6) + "…") + "</span> " + t.amount.toLocaleString("en-US", { maximumFractionDigits: 4 }) + (q && q.priceUsd ? " ≈ " + usd(t.amount * q.priceUsd) + ' <span class="lbl2">DexScreener</span>' : ' <span class="lbl2">harga UNKNOWN</span>') + ext(t.mint, true) + "</li>"; }).join("") + "</ul>" : '<p class="note">Tidak ada token.</p>');
    h += "<h4>Riwayat transaksi (20 terakhir)</h4>" + (!v.txs.length && v.errors.some(function (e) { return /riwayat/.test(e); }) ? '<p class="err">Riwayat transaksi tidak tersedia dari RPC publik saat ini (bukan berarti kosong).</p>' : v.txs.length ? '<ul class="list">' + v.txs.map(function (x) { return "<li>" + (x.time ? new Date(x.time).toLocaleString("id-ID") : "?") + " · " + (x.ok ? "OK" : "GAGAL") + ' · <a class="ext2" href="https://solscan.io/tx/' + encodeURIComponent(x.sig) + '" target="_blank" rel="noopener noreferrer">' + esc(x.sig.slice(0, 10)) + "… ↗</a></li>"; }).join("") + "</ul>" : '<p class="note">Belum ada transaksi.</p>');
    if (v.errors.length) h += '<p class="note">Tidak tersedia: ' + esc(v.errors.join("; ")) + "</p>";
    rvSet(h);
  }
  /* ---------- Sheets ---------- */
  const SHEETS = {
    scanner: { title: "Scanner", render: renderScanner },
    extreme: { title: "EXTREME MODE — kandidat", render: function () { return rankList("extreme"); } },
    momentum: { title: "Top Momentum", render: function () { return rankList("momentum"); } },
    consensus: { title: "AI Consensus (ESTIMATE)", render: renderConsensus },
    token: { title: "Detail token", render: renderToken },
    portfolio: { title: "Portofolio simulasi", render: renderPortfolio },
    positions: { title: "Posisi terbuka", render: renderPositions },
    history: { title: "Riwayat trade", render: renderHistory },
    compare: { title: "Perbandingan strategi", render: renderCompare },
    strategy: { title: "Profil strategi", render: renderStrategy },
    activity: { title: "Aktivitas & log", render: renderActivity },
    settings: { title: "Pengaturan", render: renderSettings },
    providers: { title: "Provider data", render: renderProviders },
    wallet: { title: "Wallet", render: renderWallet },
    help: { title: "Tentang mode ini", render: renderHelp },
    independence: { title: "Independensi A1–A8", render: renderIndependence },
    buy: { title: "Beli (PAPER) manual", render: renderBuy },
    basket: { title: "Keranjang (PAPER)", render: renderBasket },
    replay: { title: "Replay counterfactual (A8)", render: renderReplay },
    sources: { title: "Sumber Data", render: renderSources },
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
  function closeSheet() { sheetStack = []; $("sheet-root").hidden = true; $("sheet-body").dataset.name = ""; document.body.classList.remove("lock"); }
  function refreshSheet() { if (!$("sheet-root").hidden && !document.activeElement.matches("input")) drawSheet(); }

  function tokRow(t, dup) {
    const m = t.market || {};
    return '<li><button class="row-btn ico-row" type="button" data-act="token" data-mint="' + esc(t.mint) + '">' + ico(t.mint, t.symbol) + '<span class="mm"><span class="sym">' + symLabel(t, dup) + "</span>" + catChip(t.category) + chip(t.status) + '</span><span class="rt">' + (t.score ? (t.score.total == null ? "UNKNOWN" : "skor " + t.score.total) : "—") + '</span><span class="why">' +
      (t.analyzedAt ? hhmmss(t.analyzedAt) + " · " : "") + esc(m.dataStatus ? m.dataStatus + " · " : "") + esc(m.liquidityUsd != null ? "Lik " + big(m.liquidityUsd) + " · " : "") + esc(m.ageMin != null ? "umur " + ago(Date.now() - m.ageMin * 60000) + " · " : "") + esc(t.why || (t.sources || []).join(", ")) + "</span></button></li>";
  }
  function renderScanner() {
    const cnt = {}; CATS.forEach(function (c) { cnt[c] = 0; }); let pump = 0;
    core.tokens.forEach(function (t) { if (t.category) cnt[t.category] = (cnt[t.category] || 0) + 1; if ((t.sources || []).join("|").indexOf("pump.fun") >= 0) pump++; });
    const fl = ["Semua"].concat(CATS.filter(function (c) { return cnt[c]; })).concat(pump ? ["pump.fun"] : []).concat(["Belum dianalisis"]);
    let toks = Array.from(core.tokens.values());
    if (scanCat === "pump.fun") toks = toks.filter(function (t) { return (t.sources || []).join("|").indexOf("pump.fun") >= 0; });
    else if (scanCat === "Belum dianalisis") toks = toks.filter(function (t) { return !t.category; });
    else if (scanCat !== "Semua") toks = toks.filter(function (t) { return t.category === scanCat; });
    toks.sort(function (a, b) { return (b.analyzedAt || b.statusAt || b.firstSeen || 0) - (a.analyzedAt || a.statusAt || a.firstSeen || 0); });
    const dup = dupSyms(), pf = core.pump && core.pump.status();
    return '<div class="filters">' + fl.map(function (f) { const n = f === "Semua" ? core.tokens.size : f === "pump.fun" ? pump : f === "Belum dianalisis" ? core.tokens.size - Object.keys(cnt).reduce(function (a, k) { return a + cnt[k]; }, 0) : cnt[f]; return '<button type="button" data-act="filter" data-f="' + esc(f) + '" class="' + (f === scanCat ? "on" : "") + '">' + esc(f) + " " + n + "</button>"; }).join("") + "</div>" +
      (toks.length ? '<ul class="list">' + toks.slice(0, 150).map(function (t) { return tokRow(t, dup); }).join("") + "</ul>" : '<p class="note">Belum ada token' + (scanCat === "Semua" ? ". Tekan Start untuk mulai scan." : " di filter ini.") + "</p>") +
      '<p class="note">Sumber: GeckoTerminal (new &amp; trending pools), DexScreener (token profiles), ' + (pf ? esc(pf.label) + (pf.state !== "LIVE" && pf.error ? ": " + esc(pf.error) : "") : "pump.fun TIDAK TERSEDIA") + '. Kategori = klasifikasi risiko/peluang simulasi, BUKAN rekomendasi; potensi naik tinggi ≠ kualitas.</p>';
  }
  function rankList(kind) {
    const arr = core.rank(kind, 30), dup = dupSyms();
    return '<p class="note">' + (kind === "extreme" ? "<b>High risk — bukan prediksi 100x; mayoritas token seperti ini ke nol.</b> Kandidat EXTREME MODE (HYPOTHESIS): pump.fun baru/menjelang lulus atau pool segar, umur ≤ 120 mnt, kategori EXTREME/MOMENTUM. Token berkategori EXTREME OPPORTUNITY: volume 5 menit jauh di atas rata-rata 1 jam, rasio beli tinggi. Potensi besar = risiko besar. Risk Guard tetap memveto." : "Urut kenaikan harga 1 jam (data DexScreener/GeckoTerminal, ESTIMATE), tanpa AVOID.") + "</p>" +
      (arr.length ? '<ul class="list">' + arr.map(function (t) { const m = t.market; return tokRow(t, dup).replace('<span class="rt">', '<span class="rt ' + cls(m.priceChange.h1) + '">' + pct(m.priceChange.h1, 0) + " · "); }).join("") + "</ul>" : '<p class="note">Belum ada token yang cocok. ' + (core.running ? "Scan berjalan." : "Tekan Start.") + "</p>");
  }
  function consBlock(c) {
    return '<div class="cons"><div><b>' + esc(c.verdict) + "</b> " + lab("ESTIMATE") + '</div><ul class="list">' + c.votes.map(function (v) { return "<li><b>" + esc(v.agent) + '</b> <span class="chip v-' + esc(v.vote) + '">' + esc(v.vote) + '</span><div class="sub">' + esc(v.why) + "</div></li>"; }).join("") + '</ul><p class="note">' + esc(c.note) + (c.at ? " Dianalisis " + hhmmss(c.at) + "." : "") + "</p></div>";
  }
  function renderConsensus() {
    const arr = Array.from(core.tokens.values()).filter(function (t) { return t.analyzedAt; }).sort(function (a, b) { return b.analyzedAt - a.analyzedAt; }).slice(0, 15);
    return '<p class="note">Konsensus = agregasi aturan DETERMINISTIK atas laporan Market, Smart Money, Risk Guard, dan Debate. Ini bukan LLM, bukan prediksi, dan agen tanpa data abstain (UNKNOWN). Veto Risk Guard selalu menang.</p>' +
      (arr.length ? arr.map(function (t) { return '<div class="sec"><button class="row-btn ico-row" type="button" data-act="token" data-mint="' + esc(t.mint) + '">' + ico(t.mint, t.symbol) + '<span class="mm"><span class="sym">' + esc(t.symbol) + "</span>" + catChip(t.category) + "</span></button>" + consBlock(core.consensus(t.mint)) + "</div>"; }).join("") : '<p class="note">Belum ada token yang dianalisis.</p>');
  }
  function dimRow(name, d, w) {
    const v = d.value;
    return '<div class="dim-row"><span>' + esc(name) + ' <span class="sub">(' + w + ')</span></span><svg viewBox="0 0 100 6" preserveAspectRatio="none"><rect width="100" height="6" rx="3" fill="#222"/>' + (v == null ? "" : '<rect width="' + v + '" height="6" rx="3" fill="' + (v >= 65 ? "#39ff88" : v >= 40 ? "#ffb547" : "#ff4d5e") + '"/>') + '</svg><span class="val">' + (v == null ? "—" : v) + " " + lab(d.label) + "</span></div>";
  }
  function renderToken(mint) {
    const t = core.tokens.get(mint);
    if (!t) return '<p class="note">Token tidak ditemukan.</p>';
    const m = t.market || {}, s = t.smart || {}, r = t.risk || {}, d = t.debate || {}, sc = t.score;
    const dup = dupSyms();
    let h = '<div class="sec"><div class="tk-h">' + ico(mint, t.symbol, true) + '<div><span class="sym bigscore">' + symLabel(t, dup) + "</span> " + catChip(t.category) + " " + chip(t.status) + '</div></div><div class="sub">' + esc(t.name || "") + '</div><div class="mint">' + esc(mint) + '</div><p class="note">' + esc(STR.statuses[t.status] || "") + "</p>" + (t.why ? '<p class="note"><b>Alasan:</b> ' + esc(t.why) + "</p>" : "") + (t.categoryWhy ? '<p class="note"><b>Kategori:</b> ' + esc(t.categoryWhy.join("; ")) + "</p>" : "") +
      '<p class="note">' + (t.analyzedAt ? "Dianalisis " + new Date(t.analyzedAt).toLocaleString("id-ID") + " (" + hhmmss(t.analyzedAt) + ")" : "Belum dianalisis") + (m.dataStatus ? " · data " + esc(m.dataStatus) + " via " + esc(m.source || "?") : "") + "</p>" + (m.unavailableReason ? '<p class="note">⚑ DATA TIDAK TERSEDIA: ' + esc(m.unavailableReason) + "</p>" : "") +
      (t.pump ? '<p class="note">pump.fun via PumpPortal (LIVE): ' + (t.pump.graduated ? "baru lulus ke AMM" : "token baru di bonding curve") + (t.pump.mcSol != null ? " · MC awal " + num(t.pump.mcSol, 1) + " SOL" : "") + (t.pump.initialBuySol != null ? " · beli awal kreator " + num(t.pump.initialBuySol, 2) + " SOL" : "") + " " + lab("ESTIMATE") + "</p>" : "") + "</div>";
    if (t.analyzedAt) h += '<div class="sec"><h3>AI CONSENSUS</h3>' + consBlock(core.consensus(mint)) + "</div>";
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
    h += posBlock(mint) + tokenChart(mint);
    h += '<div class="btns"><button class="btn primary" type="button" data-act="buy-open" data-mint="' + esc(mint) + '">Beli (PAPER) manual</button></div>';
    h += '<div class="sec"><h3>BUKA DI SITUS LAIN</h3>' + ext(mint) + (m.url ? '<p class="note"><a class="ext2" href="' + esc(m.url) + '" target="_blank" rel="noopener noreferrer">DexScreener (tautan pair) ↗</a> · <a class="ext2" href="https://rugcheck.xyz/tokens/' + esc(mint) + '" target="_blank" rel="noopener noreferrer">RugCheck ↗</a></p>' : '') + '</div>';
    return h;
  }
  function posBlock(mint) {
    let h = "", any = false;
    core.books().forEach(function (b) {
      const p = eng(b).state.positions[mint]; if (!p) return; any = true;
      h += '<dl class="kv"><dt>Buku</dt><dd><span class="tag b-' + b + '">' + esc(PR.PRESETS[b].name) + "</span></dd><dt>Modal</dt><dd>" + usd(p.costUsd) + "</dd><dt>Harga isi (fill)</dt><dd>" + price(p.fillPrice) + "</dd><dt>Harga terakhir</dt><dd>" + price(p.lastPrice) + " <span class=\"sub\">" + (p.markAt ? hhmmss(p.markAt) : "") + "</span></dd><dt>Nilai</dt><dd>" + usd(p.qty * p.lastPrice) + "</dd><dt>TP bertahap</dt><dd>" + (p.tiersDone && p.tiersDone.length ? p.tiersDone.length + " tingkat terjual" : "belum") + '</dd></dl><div class="btns"><button class="btn" type="button" data-act="close-pos" data-mint="' + esc(mint) + '" data-book="' + b + '">Tutup di ' + esc(bookName(b)) + " (simulasi)</button></div>";
    });
    return any ? '<div class="sec"><h3>POSISI SIMULASI</h3>' + h + "</div>" : "";
  }
  const tokCharts = {};
  function tokenChart(mint) {
    const t = core.tokens.get(mint); if (!t) return "";
    let c = tokCharts[mint];
    if (!c || (!c.loading && Date.now() - c.at > 90000)) {
      tokCharts[mint] = { loading: true, at: Date.now(), prev: c && c.res };
      core.ohlcv(mint).then(function (r) { tokCharts[mint] = { loading: false, at: Date.now(), res: r }; schedule(); }).catch(function (e) { tokCharts[mint] = { loading: false, at: Date.now(), res: { ok: false, state: "DATA UNAVAILABLE", reason: String(e && e.message || e) } }; schedule(); });
      c = tokCharts[mint];
    }
    const r = c.loading ? c.prev : c.res;
    let body;
    if (!r) body = '<p class="note">Memuat candle dari GeckoTerminal…</p>';
    else if (!r.ok) body = '<p class="note">⚑ DATA UNAVAILABLE: ' + esc(r.reason) + "</p>";
    else {
      const cs = r.candles, last = cs[cs.length - 1];
      body = chartSeg() + '<svg class="tkc" data-mode="' + chartMode() + '" viewBox="0 0 360 150" preserveAspectRatio="none" aria-label="Grafik harga token">' + (chartMode() === "line" ? lineSvg(cs.map(function (k) { return { t: k.t, v: k.c }; }), 360, 150, null, "gt") : candleSvg(cs, 360, 150, null)) + '</svg><p class="note">Candle ' + r.aggMin + " menit · " + cs.length + " bar · terakhir " + hhmmss(last.t) + " · O " + price(last.o) + " H " + price(last.h) + " L " + price(last.l) + " C " + price(last.c) + " · sumber " + esc(r.source) + " (diambil " + hhmmss(r.at) + ")</p>";
    }
    return '<div class="sec"><h3>GRAFIK HARGA ' + (r && r.ok ? '<span class="chip s-hold">LIVE</span>' : r ? '<span class="chip l-UNKNOWN">DATA UNAVAILABLE</span>' : "") + "</h3>" + body + "</div>";
  }
  function sumKv(st, m, e) {
    return '<dl class="kv"><dt>Ekuitas</dt><dd>' + usd(st.equity) + "</dd><dt>Kas (ledger)</dt><dd>" + usd(st.cash) + "</dd><dt>Nilai posisi (mark ESTIMATE)</dt><dd>" + usd(st.positionsValue) + (st.marks.stale || st.marks.entryOnly ? ' <span class="chip s-watch">MARK STALE</span>' : "") + "</dd><dt>P/L total</dt><dd class=\"" + cls(st.pnl) + '">' + (st.status === "NO_TRADE" ? "NO TRADE" : usd(st.pnl) + " (" + pct(st.pnlPct) + ")") + "</dd><dt>P/L terealisasi</dt><dd>" + usd(st.realized) + "</dd><dt>P/L belum terealisasi</dt><dd>" + usd(st.unrealized) + "</dd><dt>Win rate</dt><dd>" + (st.winRate == null ? "— (belum ada trade selesai)" : st.winRate.toFixed(1) + "% (" + st.wins + "/" + st.closedCount + ")") + "</dd><dt>Max drawdown</dt><dd>" + (st.maxDrawdownPct == null ? "—" : st.maxDrawdownPct.toFixed(2) + "%") + "</dd><dt>Expectancy / trade</dt><dd>" + (m.expectancyPct == null ? "—" : pct(m.expectancyPct, 2) + " " + lab(m.label)) + "</dd><dt>Profit factor</dt><dd>" + (m.profitFactor == null ? "—" : m.profitFactor === Infinity ? "∞ (tanpa rugi)" : m.profitFactor.toFixed(2)) + "</dd><dt>Ledger</dt><dd>" + (st.ledgerOk ? '<span class="chip s-hold">COCOK</span> ' + st.ledgerEntries + " entri" : '<span class="chip s-risk">MISMATCH</span> ' + esc(st.ledgerDiffs.join("; "))) + "</dd><dt>Mulai</dt><dd>" + new Date(st.startedAt).toLocaleString("id-ID") + "</dd></dl>";
  }
  function viewSeg(act) { return '<div class="seg in-sheet">' + PR.ORDER.map(function (b) { return '<button type="button" data-act="' + (act || "view") + '" data-book="' + b + '" class="b-' + b + (b === view ? " on" : "") + '">' + esc(bookName(b)) + "</button>"; }).join("") + "</div>"; }
  function openSection(books) {
    let n = 0, h = "";
    books.forEach(function (b) { const ps = eng(b).state.positions; Object.keys(ps).forEach(function (k) { n++; h += openRow(ps[k], b, true); }); });
    return { n: n, h: n ? '<ul class="list pr-list">' + h + "</ul>" : '<p class="note">Tidak ada posisi terbuka.</p>' };
  }
  function closedSection(books) {
    const rows = allClosed(books, 100);
    return { n: rows.length, h: rows.length ? '<ul class="list pr-list">' + rows.map(function (r) { return closedRow(r.t, r.b); }).join("") + "</ul>" : '<p class="note">BELUM ADA TRADE SELESAI.</p>' };
  }
  function renderPortfolio() {
    const e = eng(), st = e.stats(), solUsd = core.sol && core.sol.priceUsd || null, m = D3M.compute(e.state, solUsd);
    const cl = e.state.closed, fees = cl.reduce(function (a, t) { return a + t.feesUsd; }, 0);
    const o = openSection([view]), c = closedSection([view]);
    let h = '<div class="warnbox">SIMULASI. Saldo virtual, tidak ada uang atau wallet sungguhan. ' + esc(STR.fees) + "</div>" + viewSeg() +
      '<div class="sec"><h3>RINGKASAN · ' + esc(PR.PRESETS[view].name).toUpperCase() + "</h3>" + sumKv(st, m, e) + '<p class="note">Total biaya trade selesai (ESTIMATE): ' + usd(fees) + ". Angka diturunkan dari ledger append-only (satu sumber).</p></div>";
    h += '<div class="sec"><h3>POSISI TERBUKA (' + o.n + ")</h3>" + o.h + "</div>";
    h += '<div class="sec"><h3>RIWAYAT (' + c.n + ")</h3>" + c.h + "</div>";
    if (core.lastReport) h += '<div class="sec"><h3>PERFORMANCE & REPORTING</h3>' + core.lastReport.lines.map(function (l) { return '<p class="note">' + esc(l) + "</p>"; }).join("") + core.lastReport.mistakes.map(function (l) { return '<p class="note">⚑ ' + esc(l) + "</p>"; }).join("") + "</div>";
    h += '<div class="sec"><h3>AKSI</h3><div class="btns"><button class="btn" type="button" data-act="export" data-fmt="json">Export laporan (JSON)</button><button class="btn" type="button" data-act="export" data-fmt="csv">Export trade (CSV)</button><button class="btn danger' + (resetArmed > Date.now() ? " armed" : "") + '" type="button" data-act="reset">' + (resetArmed > Date.now() ? "Ketuk lagi untuk reset" : "Reset SEMUA buku simulasi") + "</button></div></div>";
    return h;
  }
  function renderPositions() { const o = openSection(core.books()); return '<p class="note">Semua posisi terbuka di keenam profil (tiap profil punya kas & ledger sendiri). Harga terakhir = mark ESTIMATE.</p>' + o.h; }
  function renderHistory() { const c = closedSection(core.books()); return '<p class="note">Semua trade selesai (' + c.n + "). P/L termasuk hasil jual parsial (TP bertahap), biaya, dan slippage (ESTIMATE). Multiple = hasil jual ÷ modal.</p>" + c.h; }
  function metricsBox(x, leaderId) {
    const m = x.m, sc = x.screen || {}, tc = x.m;
    const rules = Object.keys(sc.byRule || {}).sort(function (a, b) { return sc.byRule[b] - sc.byRule[a]; }).slice(0, 4).map(function (k) { return k + "×" + sc.byRule[k]; }).join(", ");
    return '<div class="bookbox"><h4><span class="tag b-' + x.id + '">' + esc(bookName(x.id)) + "</span> " + esc(x.name) + " " + lab(m.label) + (leaderId === x.id ? ' <span class="chip s-hold">UNGGUL</span>' : "") + "</h4>" +
      (m.sampleOk ? "" : '<p class="note">Sampel terlalu kecil: ' + m.trades + " dari " + m.minSample + " trade. Metrik = HYPOTHESIS, jangan disimpulkan.</p>") +
      '<dl class="kv"><dt>Trade selesai</dt><dd>' + m.trades + " (" + m.wins + " menang / " + m.losses + " kalah) " + lab(m.countLabel || "ESTIMATE") + "</dd><dt>Posisi terbuka</dt><dd>" + m.open + "</dd><dt>Win rate</dt><dd>" + (m.winRate == null ? "—" : m.winRate.toFixed(0) + "%") + "</dd><dt>Net PnL</dt><dd class=\"" + cls(m.netUsd) + '">' + (m.trades ? usd(m.netUsd) + " · " + pct(m.netPct) + " · " + (m.netSol == null ? "SOL UNKNOWN" : num(m.netSol, 3) + " SOL (ESTIMATE)") : "—") + "</dd><dt>Expectancy</dt><dd>" + (m.expectancyUsd == null ? "—" : usd(m.expectancyUsd) + " · " + pct(m.expectancyPct) + (m.expectancySe != null ? " ±" + num(m.expectancySe, 1) + "%" : "")) + "</dd><dt>Profit factor</dt><dd>" + (m.profitFactor == null ? "—" : m.profitFactor === Infinity ? "∞" : m.profitFactor.toFixed(2)) + "</dd><dt>Avg menang / kalah</dt><dd>" + (m.avgWinPct == null ? "—" : pct(m.avgWinPct, 1)) + " / " + (m.avgLossPct == null ? "—" : pct(m.avgLossPct, 1)) + "</dd><dt>Max drawdown</dt><dd>" + (m.maxDrawdownPct == null ? "—" : m.maxDrawdownPct.toFixed(2) + "%") + "</dd><dt>Multiple terbaik</dt><dd>" + (m.bestMultiple == null ? "—" : m.bestMultiple.toFixed(2) + "x") + "</dd><dt>Hasil ≈ 0 (rug/mati)</dt><dd>" + (m.zeroPct == null ? "—" : m.zeroCount + " (" + m.zeroPct.toFixed(0) + "%)") + "</dd><dt>Belum terealisasi</dt><dd>" + usd(m.unrealizedUsd) + "</dd><dt>Corong</dt><dd>dilihat " + (sc.seen || 0) + " · lolos filter " + (sc.passed || 0) + " · dibuka " + (sc.opened || 0) + "</dd><dt>Penolakan terbanyak</dt><dd>" + esc(rules || "—") + "</dd></dl></div>";
  }
  function renderCompare() {
    const c = core.compare();
    return '<p class="note">Enam profil (termasuk EXTREME MODE) berjalan paralel, masing-masing dengan kas, ledger, dan tiket Risk Guard sendiri (tidak saling memengaruhi). Semua angka dari ledger; ini simulasi, bukan hasil nyata.</p><div class="' + (c.leader.ready ? "okbox" : "warnbox") + '">' + esc(c.leader.text) + "</div>" + c.list.map(function (x) { return metricsBox(x, c.leader.ready ? c.leader.leader : null); }).join("") +
      '<p class="note">Aturan: pemenang hanya disebut bila SEMUA profil punya ≥ ' + D3M.MIN_SAMPLE + " trade selesai dan dinilai dari expectancy per trade; selisih dalam 2× galat baku ditandai belum signifikan. Tidak ada target profit harian.</p>";
  }
  const ENTRY_LBL = { categories: "Kategori", minScore: "Skor min", minCoverage: "Cakupan data min (%)", minLiquidityUsd: "Likuiditas min ($)", minAgeMin: "Umur min (mnt)", maxAgeMin: "Umur maks (mnt)", minAccel: "Percepatan volume min (x)", minTxnsM5: "Transaksi 5m min", minTxnsH1: "Transaksi 1j min", minBuyRatioM5: "Rasio beli 5m min", minBuyRatioH1: "Rasio beli 1j min", minChangeH1: "Δ1j min (%)", maxChangeH1: "Δ1j maks (%)", minChangeM5: "Δ5m min (%)", minVolatility: "Volatilitas min", maxImpactPct: "Dampak harga maks (%)", maxPriceDiffPct: "Selisih harga DEX–Jupiter maks (%)", maxTopHolderPct: "Holder terbesar maks (%)", maxTop10Pct: "10 holder maks (%)", maxInsiderPct: "Insider maks (%)", requireJupiterPrice: "Wajib harga Jupiter", smartMoney: "Smart money" };
  /* v0.5.2: kenapa buku tidak masuk: penghitung langsung (dicek · lolos filter · dilewati gerbang ukuran) + alasan terbanyak + peringatan modal < minimum. */
  function gateBox(b) {
    const e = eng(b); if (!e) return "";
    const sc = e.state.screen || { seen: 0, passed: 0 }, gk = e.state.gateSkip || { n: 0, byReason: {} };
    const top = Object.keys(gk.byReason).sort(function (x, y) { return gk.byReason[y] - gk.byReason[x]; })[0];
    const minE = core.minEntryUsdFor(b), eq = e.equity(), si = core.solUsdInfo();
    let h = '<p class="note gate">Dicek ' + sc.seen + " · lolos filter " + sc.passed + " · dilewati gerbang ukuran/kas " + gk.n + (top ? " · alasan terbanyak: " + esc(top) + " (" + gk.byReason[top] + "×)" : "") + "</p>";
    if (b !== "manual" && minE == null) h += '<div class="warnbox">Harga SOL tidak tersedia: minimum entri (0,10 SOL) tidak bisa dikonversi — entri otomatis dilewati.</div>';
    else if (b !== "manual" && minE > 0 && eq + 1e-9 < minE) h += '<div class="warnbox"><b>Modal tidak cukup untuk minimum entri.</b> Ekuitas buku ' + usd(eq) + " < minimum " + usd(minE) + (b === "extreme" ? " (EXTREME MODE)" : " (0,10 SOL × harga SOL " + (si.priceUsd ? "$" + si.priceUsd.toFixed(2) + " " + si.label : "?") + ")") + ". Tidak ada entri sampai modal ditambah (reset dengan modal lebih besar).</div>";
    return h;
  }
  function renderStrategy() {
    return '<div class="warnbox"><b>Catatan jujur.</b> Studi independen (mis. studi pre-registered arrowalgo, 416 strategi) tidak menemukan filter, timing masuk, atau aturan keluar yang untung SETELAH biaya pada memecoin Solana baru, dan ±90% koin pump.fun yang lulus turun ke <= 20% harga migrasi. Semua profil di sini adalah HYPOTHESIS untuk diuji, bukan janji. Tidak ada win rate yang dijanjikan.</div>' + '<p class="note">Filter profil hanya MENAMBAH syarat di atas Risk Guard (R1–R12, veto, tiket sekali pakai) dan tidak pernah melonggarkannya. Kategori AVOID tidak dibeli profil mana pun. Data yang hilang pada filter aktif = ditolak. Smart money tidak tersambung = filter tidak aktif (UNKNOWN), tidak dikarang.</p>' + PR.ORDER.map(function (b) {
      const p = PR.PRESETS[b], en = p.engine, f = function (x) { return x == null ? "—" : Math.round(x * 100) + "%"; };
      return gateBox(b) + '<div class="bookbox"><h4><span class="tag b-' + b + '">' + esc(p.short) + "</span> " + esc(p.name) + '</h4><p class="note">' + esc(p.desc) + '</p><dl class="kv"><dt>Ukuran posisi</dt><dd>' + f(en.sizePct) + " ekuitas · maks " + en.maxOpen + " posisi" + (en.maxExposurePct ? " · eksposur ≤ " + f(en.maxExposurePct) : "") + "</dd><dt>TP bertahap</dt><dd>" + (en.tpLadder || []).map(function (t) { return "+" + Math.round(t.at * 100) + "% jual " + Math.round(t.sell * 100) + "%"; }).join(" · ") + "</dd><dt>Stop loss</dt><dd>-" + f(en.stopLoss) + "</dd><dt>Trailing</dt><dd>" + f(en.trailPct) + " setelah +" + f(en.trailStart) + "</dd><dt>Time stop</dt><dd>" + en.timeStopMin + " mnt</dd><dt>Batas rugi harian</dt><dd>" + core.settings.dailyLossPct + "% dari total saldo awal hari (global, Pengaturan)</dd>" + (en.cooldownAfterLossMin ? "<dt>Jeda setelah rugi</dt><dd>" + en.cooldownAfterLossMin + " mnt</dd>" : "") + Object.keys(p.entry).map(function (k) { const v = p.entry[k]; return "<dt>" + esc(ENTRY_LBL[k] || k) + "</dt><dd>" + esc(Array.isArray(v) ? v.join(", ") : v === true ? "ya" : String(v)) + "</dd>"; }).join("") + "</dl></div>";
    }).join("");
  }
  function renderActivity() {
    return '<div class="btns"><button class="btn" type="button" data-act="verify-log">Verifikasi rantai log (hash)</button></div><p class="note" id="chain-res"></p><ul class="list">' +
      (core.logs.length ? core.logs.slice(0, 200).map(function (e) { return '<li class="log-row ' + esc(e.level) + '"><span class="t">' + hhmmss(e.at) + "</span>[" + esc(e.agent) + "] " + esc(e.msg) + "</li>"; }).join("") : '<li class="note">Belum ada aktivitas di sesi ini.</li>') + "</ul>";
  }
  function provRows() {
    const names = { dexscreener: "DexScreener", geckoterminal: "GeckoTerminal", rugcheck: "RugCheck", jupiter: "Jupiter Price v3", publicnode: "Solana RPC (PublicNode)" };
    const pf = core.pump && core.pump.status();
    return '<ul class="list">' + Object.keys(names).map(function (k) {
      const p = core.providers[k];
      const st = p ? p.status : "BELUM DICEK";
      return "<li><b>" + esc(names[k]) + '</b> <span class="chip ' + (st === "CONNECTED" ? "s-hold" : st === "BELUM DICEK" ? "" : "s-risk") + '">' + esc(st) + '</span><div class="sub">' + (p ? "OK " + p.ok + " · gagal " + p.err + (p.ms != null ? " · " + p.ms + " ms" : "") + (p.lastAt ? " · " + ago(p.lastAt) + " lalu" : "") + (p.lastError ? " · error terakhir: " + esc(p.lastError) : "") : "Belum ada permintaan") + "</div></li>";
    }).join("") + (pf ? "<li><b>pump.fun via PumpPortal</b> <span class=\"chip " + (pf.state === "LIVE" ? "s-hold" : pf.state === "TIDAK TERSEDIA" ? "s-risk" : "") + '">' + esc(pf.state === "LIVE" ? "LIVE" : pf.state) + '</span><div class="sub">WebSocket publik pihak ketiga (bukan API resmi pump.fun, yang memblokir CORS). Token baru &amp; kelulusan ke AMM. ' + (pf.state === "LIVE" ? "Diterima: " + pf.counts.create + " baru, " + pf.counts.migrate + " lulus · pesan terakhir " + (pf.lastMsgAt ? ago(pf.lastMsgAt) + " lalu" : "—") : pf.state === "TIDAK TERSEDIA" ? "DATA TIDAK TERSEDIA: " + esc(pf.error || "?") + " · percobaan ulang " + pf.attempt : "Aktif saat scan berjalan.") + " Feed transaksi per token butuh kunci API berdana: tidak dipakai.</div></li>" : "") +
      META.NOT_CONNECTED.map(function (n) { return "<li><b>" + esc(n.name) + '</b> <span class="chip">NOT CONNECTED</span><div class="sub">' + esc(n.why) + "</div></li>"; }).join("") + '<li><b>X (Twitter)</b> <span class="chip">NOT CONNECTED</span><div class="sub">Butuh kunci API yang tidak boleh disimpan di situs statis publik. Tidak dipakai.</div></li></ul>';
  }
  function renderProviders() { return provRows() + '<div class="btns"><button class="btn" type="button" data-act="probe">Cek ulang provider</button></div>'; }
  function renderSettings() {
    const s = core.settings;
    return '<div class="sec"><h3>MODE</h3><div class="lockbox"><b>PAPER MODE · HIGH-RISK FLIP · aktif</b><p class="note">' + esc(STR.mode) + '</p><button class="btn" type="button" data-act="sheet" data-sheet="wallet" data-push="1">Wallet (dinonaktifkan) & Real Mode TERKUNCI ›</button></div></div>' +
      '<div class="sec"><h3>PROVIDER</h3>' + provRows() + "</div>" +
      '<div class="sec"><h3>AGEN (SIMULATED-INDEPENDENT · modul klien)</h3><ul class="list">' + Object.keys(META.AGENTS).map(function (a) { const m = core.agentMeta[a] || {}; const bad = m.state === "TIDAK TERSEDIA" || m.state === "GAGAL"; return '<li class="ag-set"><span class="av sm">' + AICON[a] + "</span><div><b>" + esc(META.AGENTS[a].title) + '</b> <span class="chip ' + (bad ? "s-risk" : "") + '">' + esc(m.state || "?") + '</span><div class="sub">' + esc(META.AGENTS[a].role) + " · Web Worker · panggilan " + (m.calls || 0) + " · error " + (m.errors || 0) + (m.respawns ? " · dimulai ulang " + m.respawns + "x" : "") + (bad && m.lastError ? " · " + esc(m.lastError) : "") + "</div></div></li>"; }).join("") + "</ul>" + (core.risk.ready ? "" : '<p class="note">⚑ Risk Guard TIDAK TERSEDIA: ' + esc(core.risk.error) + ". Entri/keluar diblokir sampai pulih (tanpa tiket tidak ada transaksi).</p>") + "</div>" +
      '<div class="sec"><h3>KRITERIA INDEPENDENSI A1–A8</h3>' + indSummary() + '<div class="btns"><button class="btn" type="button" data-act="sheet" data-sheet="independence">Buka panel independensi</button><button class="btn" type="button" data-act="sheet" data-sheet="sources">Sumber Data</button></div></div>' +
      '<div class="sec"><h3>PARAMETER GLOBAL</h3><dl class="kv"><dt>Biaya</dt><dd>token pump.fun 1,25% / sisi (+0,45% HANYA bila rute = aplikasi pump.fun; saat ini ' + (s.pumpAppRoute ? 'AKTIF' : 'mati: eksekusi lewat Phantom/Jupiter') + '); DEX lain 1,0% / sisi; prioritas $0,15 / tx (HYPOTHESIS)</dd><dt>Slippage</dt><dd>1% (likuiditas >= $30 rb) / 1,5% (tipis) + dampak pool</dd><dt>Latensi & gagal-tx</dt><dd>' + s.latencySec + ' dtk sebelum fill DAN sebelum jual (kuotasi segar, gap-through) · ' + Math.round((s.failProb || 0) * 100) + '% tx gagal = ESTIMATE, belum terkalibrasi (biaya prioritas tetap dibayar; jual yang gagal dicoba lagi tanpa tiket)</dd><dt>Selang mark terpanjang</dt><dd>' + markGapText() + '</dd><dt>Siklus</dt><dd>' + s.cycleSec + " dtk · " + s.perCycle + " token/siklus · paralel " + (s.concurrency || 2) + '</dd></dl><p class="note">Parameter tiap profil: lihat Profil strategi.</p><button class="btn" type="button" data-act="sheet" data-sheet="strategy" data-push="1">Profil strategi ›</button>' +
      '<div class="field"><label for="f-start">Modal virtual awal per profil (berlaku saat reset)</label><input id="f-start" type="number" min="100" max="1000000" step="100" value="' + esc(s.startBalance) + '"></div><div class="btns"><button class="btn sm" type="button" data-act="start-preset" data-v="500">$500</button><button class="btn sm" type="button" data-act="start-preset" data-v="1000">$1.000</button></div>' +
      '<div class="field"><label for="f-minusd">Min per trade (USD)</label><input id="f-minusd" type="number" min="0" max="1000" step="1" value="' + esc(s.minTradeUsd) + '"></div><p class="note">Trade yang ukurannya (dihitung) di bawah nilai ini dilewati; alasan dicatat: "di bawah min per trade".</p><p class="err" id="f-err-minTradeUsd"></p>' +
      (function () { const si = core.solUsdInfo(), std = core.minEntryUsdFor("momentum"); return '<div class="field"><label for="f-minx">Minimum entri EXTREME MODE (USD)</label><input id="f-minx" type="number" min="0" max="100000" step="10" value="' + esc(s.minEntryExtremeUsd) + '"></div>' +
      '<div class="field"><label for="f-minsol">Minimum entri profil lain (SOL)</label><input id="f-minsol" type="number" min="0" max="100" step="0.01" value="' + esc(s.minEntrySol) + '"></div>' +
      '<p class="note">Harga SOL: ' + (si.priceUsd ? "$" + si.priceUsd.toFixed(2) + " (" + si.label + ")" : "DATA TIDAK TERSEDIA") + " → minimum profil lain ≈ " + (std != null ? "$" + std.toFixed(2) : "UNKNOWN") + ". Ukuran entri = maksimum(ukuran profil, minimum). Bila kas tidak cukup untuk minimum: dilewati dengan alasan (tidak pernah diperkecil di bawah minimum). Buku Manual tidak memakai minimum ini.</p>"; })() +
      '<div class="field"><label for="f-dloss">Batas rugi harian (% dari total saldo)</label><input id="f-dloss" type="number" min="1" max="100" step="1" value="' + esc(s.dailyLossPct) + '"></div><p class="note" id="f-dloss-eq">' + paperLossEq(s.dailyLossPct) + '</p><p class="err" id="f-err-dailyLossPct"></p>' +
      '<p class="note">Rugi = realisasi + belum realisasi dibanding ekuitas total (kas + posisi di-mark) saat tengah malam lokal. Bila tercapai: status DAILY LOSS LIMIT HIT, Risk Guard menolak BUY baru sampai hari lokal berikutnya (tidak bisa dilewati, tidak pulih walau harga rebound). Posisi terbuka TIDAK dijual paksa. Aturan anti-rug tidak berubah.</p>' +
      '<div class="btns"><button class="btn" type="button" data-act="save-paper">Simpan</button></div></div>' +
      '<div class="sec"><h3>LABEL DATA</h3><ul class="list">' + Object.keys(STR.labels).map(function (k) { return "<li>" + lab(k) + " " + esc(STR.labels[k]) + "</li>"; }).join("") + "</ul></div>" +
      '<div class="sec"><h3>TENTANG</h3><dl class="kv"><dt>Versi</dt><dd>' + esc(META.VERSION) + "</dd><dt>Hash konfigurasi</dt><dd>" + esc((core.configHash || "").slice(0, 16)) + "…</dd><dt>Kunci tiket Risk Guard</dt><dd>" + esc(core.riskKeyId || "—") + '</dd></dl><p class="note">' + esc(STR.ticket) + "</p></div>";
  }
  function renderWallet() {
    const r = core.settings.real;
    return '<div class="sec"><h3>PHANTOM</h3><div class="lockbox"><b>Trading PAPER · Phantom hanya-lihat (tanpa tanda tangan)</b><p class="note">' + esc(STR.wallet) + '</p></div></div><div class="warnbox">' + esc(STR.real) + "</div>" +
      '<div class="sec"><h3>DOMPET AUTOPILOT (HANYA-BACA)</h3><p class="note">Eksekusi nyata dijalankan oleh bot di sisi server lewat Phantom MCP pada dompet flip khusus, BUKAN oleh aplikasi ini, dan hanya setelah audit disetujui pemilik. Di sini Anda hanya MELIHAT saldo, posisi dan riwayat dompet itu dari RPC publik berdasarkan alamat. Aplikasi ini tidak pernah meminta tanda tangan dan tidak menyimpan kunci/seed.</p><div class="field"><label for="rv-addr">Alamat dompet</label><input id="rv-addr" type="text" autocomplete="off" spellcheck="false" value="' + esc(r.watchAddress || D3RV.DEFAULT_WATCH) + '" placeholder="alamat publik Solana"></div><div class="btns"><button class="btn" type="button" data-act="rv-load">Muat (hanya-baca)</button><button class="btn" type="button" data-act="rv-phantom">Hubungkan Phantom (lihat saja)</button></div><div id="rv-out">' + rvHtml + '</div><p class="note"><b>Tarik dana:</b> buka aplikasi Phantom Anda dan kirim dari sana (<a class="ext2" href="https://phantom.com/" target="_blank" rel="noopener noreferrer">phantom.com ↗</a>). Aplikasi ini tidak bisa memindahkan dana.</p><p class="note">Trading Real Mode di aplikasi: <b>TERKUNCI</b>.</p><p class="note">Kebijakan autopilot sisi-bot (informasi, bukan kontrol di aplikasi): batas rugi harian default <b>' + D3RV.AUTOPILOT.dailyLossPct + '%</b> (rentang 1–100%); promosi fase-1 butuh <b>≥ ' + D3RV.AUTOPILOT.phase1.minPaperTrades + ' trade PAPER</b> dan mengalahkan buku Control; saklar-mati: berkas bendera di box + ketik <b>STOP</b> di chat.</p></div>' +
      '<div class="sec"><h3>RENCANA MULTI-WALLET (TERKUNCI, tidak aktif di v0.5.2)</h3><p class="note">Koneksi wallet TERKUNCI. Desain Real Mode nanti memakai Solana Wallet Standard (satu antarmuka untuk Phantom, Solflare, Backpack, dll.) dengan sambung manual oleh pengguna, tanpa auto-connect, hanya alamat publik dan baca saldo, setiap transaksi disetujui di wallet. Tidak ada kode koneksi wallet yang dimuat di versi ini.</p></div>' +
      '<div class="sec"><h3>BATAS REAL MODE (disimpan, belum aktif)</h3>' +
      '<div class="field"><label for="r-min">Min per trade (SOL)</label><input id="r-min" type="number" min="0" step="0.001" value="' + esc(r.minPerTradeSol) + '"></div><p class="err" id="r-err-minPerTradeSol"></p>' +
      '<div class="field"><label for="r-per">Maks per trade (SOL)</label><input id="r-per" type="number" min="0" step="0.01" value="' + esc(r.perTradeSol) + '"></div><p class="err" id="r-err-perTradeSol"></p>' +
      '<div class="field"><label for="r-slip">Slippage maks (%)</label><input id="r-slip" type="number" min="0.1" max="3" step="0.1" value="' + esc(r.slippagePct) + '"></div><p class="err" id="r-err-slippagePct"></p>' +
      '<div class="field"><label for="r-loss">Batas rugi harian (% dari total saldo)</label><input id="r-loss" type="number" min="1" max="100" step="1" value="' + esc(r.dailyLossPct) + '"></div><p class="note" id="r-loss-eq">' + lossEq(r.dailyLossPct) + '</p><p class="err" id="r-err-dailyLossPct"></p>' +
      '<div class="btns"><button class="btn" type="button" data-act="save-real">Simpan batas</button></div><p class="note">Isi Min dan Maks per trade saja: 0 &lt; min ≤ maks. Batas rugi harian = persentase dari TOTAL saldo wallet (1–100%, bawaan 50%); mencapainya hanya memblokir pembelian BARU, tidak pernah menjual paksa. Menyimpan batas TIDAK membuka Real Mode (tetap TERKUNCI); aturan anti-rug Risk Guard tidak berubah.</p></div>';
  }
  function lossEq(pctV) {
    const p = Number(pctV); if (!(p >= 1 && p <= 100)) return "Isi 1–100%";
    return core.walletBalanceSol != null ? "= " + (core.walletBalanceSol * p / 100).toFixed(4) + " SOL dari saldo " + core.walletBalanceSol.toFixed(4) + " SOL (dibaca read-only)" : p + "% dari total saldo · saldo belum diketahui (wallet tidak dihubungkan di PAPER MODE), jadi tidak ada padanan SOL";
  }
  function paperLossEq(pctV) {
    const p = Number(pctV); if (!(p >= 1 && p <= 100)) return "Isi 1–100%";
    const e = eng(), dl = e.dailyLoss();
    return "= " + usd(dl.startEquity * p / 100) + " dari ekuitas total awal hari " + usd(dl.startEquity) + " (kas + posisi di-mark, buku " + bookName(view) + ")";
  }
  function renderHelp() {
    return '<div class="warnbox"><b>Catatan jujur.</b> Studi independen (mis. studi pre-registered arrowalgo, 416 strategi) tidak menemukan filter, timing masuk, atau aturan keluar yang untung SETELAH biaya pada memecoin Solana baru, dan ±90% koin pump.fun yang lulus turun ke <= 20% harga migrasi. Semua profil di sini adalah HYPOTHESIS untuk diuji, bukan janji. Tidak ada win rate yang dijanjikan.</div>' + '<p class="note">' + esc(STR.mode) + '</p><div class="sec"><h3>HIGH-RISK FLIP MODE</h3><p class="note">Lima profil simulasi berjalan paralel dengan buku terpisah. Mengincar potensi naik tinggi berarti risiko tinggi; potensi naik BUKAN ukuran kualitas. Tidak ada target profit harian dan tidak ada jaminan hasil.</p></div><div class="sec"><h3>KATEGORI</h3><ul class="list">' + CATS.map(function (c) { return "<li>" + catChip(c) + " " + esc(STR.categories[c]) + "</li>"; }).join("") + '</ul></div><div class="sec"><h3>STATUS TOKEN</h3><ul class="list">' + META.STATUSES.map(function (s) { return "<li>" + chip(s) + " " + esc(STR.statuses[s]) + "</li>"; }).join("") + '</ul></div><div class="sec"><h3>SKOR</h3><p class="note">' + esc(STR.score) + '</p></div><div class="sec"><h3>TIKET RISK GUARD</h3><p class="note">' + esc(STR.ticket) + "</p></div>";
  }

  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /* ---------- Events ---------- */
  document.addEventListener("toggle", function (e) { if (e.target && e.target.id === "adv-detail" && e.target.open) renderCurve(); }, true);
  document.addEventListener("click", async function (e) {
    const b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
    const act = b.dataset.act;
    if (act === "sheet") return openSheet(b.dataset.sheet, null, !!b.dataset.push);
    if (act === "close") return closeSheet();
    if (act === "back") { sheetStack.pop(); return drawSheet(); }
    if (act === "token") return openSheet("token", b.dataset.mint, !$("sheet-root").hidden);
    if (act === "filter") { scanCat = b.dataset.f; return drawSheet(); }
    if (act === "start-preset") { const f = $("f-start"); if (f) f.value = b.dataset.v; return toast("Modal awal $" + b.dataset.v + " diisi; tekan Simpan, lalu Reset agar berlaku", ""); }
    if (act === "buy-open") { mbState = { mint: b.dataset.mint || "", amt: mbState.amt, unit: mbState.unit, busy: false, html: "" }; return openSheet("buy", b.dataset.mint || null, !$("sheet-root").hidden); }
    if (act === "mb-unit") { mbState.mint = $("mb-mint").value.trim(); mbState.amt = $("mb-amt").value; mbState.unit = b.dataset.u; return drawSheet(); }
    if (act === "mb-check" || act === "mb-buy") {
      mbState.mint = $("mb-mint").value.trim(); mbState.amt = $("mb-amt").value; const n = Number(mbState.amt);
      if (!D3U.isMint(mbState.mint)) { mbState.html = '<p class="err">CA/mint tidak sah.</p>'; return drawSheet(); }
      const cash = eng("manual").cash(), usdAmt = mbState.unit === "pct" ? cash * n / 100 : n;
      if (act === "mb-buy" && !(usdAmt >= 1)) { mbState.html = '<p class="err">Jumlah tidak sah (minimal $1).</p>'; return drawSheet(); }
      mbState.busy = true; mbState.html = '<p class="note">' + (act === "mb-buy" ? "Pra-cek + tiket Risk Guard, lalu menunggu latensi simulasi " + core.settings.latencySec + " dtk…" : "Menganalisis token (6 agen) + Risk Guard…") + "</p>"; drawSheet();
      try {
        if (act === "mb-check") { const r = await core.manualPrecheck(mbState.mint, usdAmt || 10); mbState.html = '<ul class="list">' + preRow(mbState.mint, r) + "</ul>"; }
        else { const r = await core.manualBuy(mbState.mint, mbState.unit === "pct" ? { pct: n } : { usd: n }); mbState.html = r.ok ? '<p class="note"><span class="chip ist-PASS">TERISI (PAPER)</span> ' + esc(r.symbol || "") + " " + usd(r.position.costUsd) + " @ " + price(r.position.fillPrice) + " · tiket " + esc(r.position.ticketId.slice(0, 8)) + "</p>" : '<p class="err">Ditolak:</p>' + reasonList(r.reasons); }
      } catch (err) { mbState.html = '<p class="err">' + esc(err.message) + "</p>"; }
      mbState.busy = false; renderHome(); return drawSheet();
    }
    if (act === "basket-check") return basketCheck();
    if (act === "basket-buy") {
      if (!basket || basket.busy || basket.results) return;
      basket.busy = true; basket.buyAt = Date.now(); basket.stage = {}; basket.part = {}; basket.watchdogMsg = null; drawSheet(); startCountdown();
      const wd = core.settings.basketWatchdogMs || 45000;
      const hooks = { onToken: function (m, stage, data) { basket.stage[m] = { stage: stage, until: data && data.until }; if (stage === "done") basket.part[m] = data; redraw(); } };
      const watchdog = new Promise(function (r) { setTimeout(function () { r({ __wd: true }); }, wd); });
      let res;
      try { res = await Promise.race([core.basketBuy(basket.mints, basket.pct, hooks), watchdog]); } catch (err) { res = { error: err.message }; }
      if (res && res.__wd) {   // watchdog: sheet tidak boleh tinggal di "Memproses" > ~45 dtk; tampilkan hasil per token yang sudah ada
        basket.watchdogMsg = "Watchdog " + Math.round(wd / 1000) + " dtk: proses dihentikan menunggu. Hasil per token di bawah; token tanpa hasil = belum selesai (cek Posisi sebelum membeli lagi).";
        res = { pct: basket.pct, results: basket.mints.map(function (m) { return basket.part[m] || { mint: m, ok: false, reasons: ["belum selesai setelah " + Math.round(wd / 1000) + " dtk (watchdog)" + (riskNote() ? "; " + riskNote() : "")] }; }) };
      } else if (res && res.error) { res = { pct: basket.pct, results: basket.mints.map(function (m) { return { mint: m, ok: false, reasons: ["gagal: " + res.error] }; }) }; }
      basket.results = res; basket.busy = false; clearInterval(basket.cdTimer); renderHome(); return drawSheet();
    }
    if (act === "rv-load") { const a2 = $("rv-addr").value.trim(); if (D3RV.isAddr(a2)) core.saveSettings({ real: { watchAddress: a2 } }); return walletLoad(a2); }
    if (act === "rv-phantom") { const r = await D3RV.phantomAddress(window); if (!r.ok) { rvSet('<p class="err">' + esc(r.error) + "</p>"); return; } $("rv-addr").value = r.address; core.saveSettings({ real: { watchAddress: r.address } }); return walletLoad(r.address); }
    if (act === "chart-mode") { core.saveSettings({ chartMode: b.dataset.mode }); renderCurve(); renderHome(); if (!$("sheet-root").hidden) drawSheet(); return; }
    if (act === "nav") return showView(b.dataset.view);
    if (act === "tab") { tab = b.dataset.tab; return renderList(); }
    if (act === "chipf") { chipF = chipF === b.dataset.chip ? null : b.dataset.chip; return renderList(); }
    if (act === "indep-run") { toast("Self-test independensi berjalan di worker…"); await core.runIndependence("manual"); return refreshSheet(); }
    if (act === "halt-toggle") { if (core.halt) { const r = await core.resumeTrading(); toast(r.ok ? "Trading dilanjutkan" : "Tetap dihentikan: " + (r.reason || "?"), r.ok ? "good" : "bad"); } else core.emergencyPause("Pause darurat oleh pengguna"); return refreshSheet(); }
    if (act === "agent-stop") { core.stopAgent(b.dataset.agent, !!core.stopped[b.dataset.agent]); return refreshSheet(); }
    if (act === "key-rotate" || act === "key-revoke") { try { await core.rotateKey(b.dataset.agent, act === "key-revoke"); toast(act === "key-revoke" ? "Kunci dicabut dan diganti" : "Kunci dirotasi", "good"); } catch (e) { toast("Gagal: " + e.message, "bad"); } return refreshSheet(); }
    if (act === "cfg-approve") { await core.approveConfig("pengguna menyetujui konfigurasi saat ini"); toast("Konfigurasi disetujui; sesi baru dibuat", "good"); return refreshSheet(); }
    if (act === "view") { view = b.dataset.book; try { localStorage.setItem(VKEY, view); } catch (x) {} eqShown = null; renderHome(); if (!$("sheet-root").hidden) drawSheet(); return; }
    if (act === "run") { core.running ? core.pause() : core.start(); return renderHome(); }
    if (act === "close-pos") {
      b.disabled = true;
      const r = await core.sell(b.dataset.mint, "manual (pengguna)", undefined, b.dataset.book, 1);
      if (r && r.pending) toast("Order jual tertunda " + (r.latencySec || 0) + " dtk (latensi simulasi); fill pada harga segar", "good"); else if (!r || !r.ok) toast("Gagal menutup: " + ((r && (r.reason || (r.reasons || []).join(", "))) || "?"), "bad");
      return refreshSheet();
    }
    if (act === "reset") {
      if (resetArmed > Date.now()) { resetArmed = 0; await core.resetPortfolio(); eqShown = null; toast("Semua buku simulasi direset", "good"); renderHome(); return drawSheet(); }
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
    if (act === "save-start" || act === "save-paper") {
      const v = Number($("f-start").value); if (!(v >= 100 && v <= 1e6)) return toast("Modal awal 100 – 1.000.000", "bad");
      const pe = {}, mu = Number($("f-minusd").value), dl = Number($("f-dloss").value);
      if (!(mu >= 0 && mu <= 1000)) pe.minTradeUsd = "Min per trade (USD) harus 0–1000";
      if (!(dl >= 1 && dl <= 100)) pe.dailyLossPct = "Batas rugi harian harus 1–100% dari total saldo";
      ["minTradeUsd", "dailyLossPct"].forEach(function (k) { const el = $("f-err-" + k); if (el) el.textContent = pe[k] || ""; });
      if (Object.keys(pe).length) return toast("Tidak disimpan: " + Object.values(pe)[0], "bad");
      const mx = $("f-minx") ? Number($("f-minx").value) : core.settings.minEntryExtremeUsd, ms = $("f-minsol") ? Number($("f-minsol").value) : core.settings.minEntrySol;
      if (!(mx >= 0 && mx <= 100000)) return toast("Minimum entri EXTREME (USD) harus 0–100000", "bad");
      if (!(ms >= 0 && ms <= 100)) return toast("Minimum entri profil lain (SOL) harus 0–100", "bad");
      const r = core.saveSettings({ startBalance: v, minTradeUsd: mu, dailyLossPct: dl, minEntryExtremeUsd: mx, minEntrySol: ms }); core.applyMinEntries();
      return r.ok ? toast("Disimpan. Modal awal berlaku saat reset; min trade & batas rugi berlaku langsung.", "good") : toast("Tidak disimpan: periksa isian", "bad");
    }
    if (act === "save-real") {
      const val = { minPerTradeSol: $("r-min").value, perTradeSol: $("r-per").value, slippagePct: $("r-slip").value, dailyLossPct: $("r-loss").value };
      const v = core.validateReal(Object.assign({}, core.settings.real, val));
      ["minPerTradeSol", "perTradeSol", "slippagePct", "dailyLossPct"].forEach(function (k) { const el = $("r-err-" + k); if (el) el.textContent = v.errors[k] || ""; });
      if (!v.ok) return toast("Batas tidak disimpan: " + Object.values(v.errors)[0], "bad");
      core.saveSettings({ real: val }); return toast("Batas disimpan. Real Mode tetap terkunci.", "good");
    }
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(); });
  document.addEventListener("input", function (e) {
    const id = e.target && e.target.id;
    if (id === "q") renderSearch();
    if (id === "r-loss" && $("r-loss-eq")) $("r-loss-eq").textContent = lossEq(e.target.value);
    if (id === "f-dloss" && $("f-dloss-eq")) $("f-dloss-eq").textContent = paperLossEq(e.target.value);
  });

  let raf = 0;
  function schedule() { if (raf) return; raf = requestAnimationFrame(function () { raf = 0; renderHome(); renderSteps(); refreshSheet(); }); }
  ["state", "steps", "token", "providers"].forEach(function (ev) { core.on(ev, schedule); });
  core.on("log", function () { if (!$("sheet-root").hidden && sheetStack.length && sheetStack[sheetStack.length - 1].name === "activity") schedule(); });
  core.on("trade", function (t) {
    const bn = t.book ? " [" + bookName(t.book) + "]" : "";
    if (t.side === "BUY") toast("PAPER BUY " + t.symbol + " " + usd(t.position.costUsd) + bn + " (simulasi)", "good");
    else toast((t.side === "PARTIAL" ? "PAPER SELL SEBAGIAN " : "PAPER SELL ") + t.symbol + " " + sgn(t.trade ? t.trade.pnlUsd : t.pnlUsd) + bn + " (" + (t.trade ? t.trade.reason : t.reason) + ")", (t.trade ? t.trade.pnlUsd : t.pnlUsd) >= 0 ? "good" : "bad");
  });
  setInterval(function () { if (core.ready) { renderMeta(); renderChip(); } }, 1000);
  /* v0.5.2: iOS Safari PWA setelah kembali dari background: timer bisa tertahan. Saat halaman terlihat lagi / pageshow / fokus: mark posisi segera + gambar ulang. Juga jam cadangan bila requestAnimationFrame tertahan. */
  function wakeMarks() { if (!core.ready) return; raf = 0; core.syncAuditAll().catch(function () {}); if (core.hasOpenPositions()) core.markPositions({ fast: true }).catch(function () {}); renderHome(); renderSteps(); if (!$("sheet-root").hidden) drawSheet(); }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") wakeMarks(); });
  window.addEventListener("pageshow", wakeMarks); window.addEventListener("focus", wakeMarks);
  setInterval(function () { if (core.ready) core.syncAuditAll().catch(function () {}); }, 60000);   // v0.5.4: tarik event audit yang balasannya terlewat
  setInterval(function () { if (core.ready && core.hasOpenPositions() && Date.now() - (core.lastMarkDoneAt || 0) > 20000) core.markPositions({ fast: true }).catch(function () {}); }, 10000);

  /* ---------- Boot ---------- */
  async function boot() {
    const ul = $("splash-checks");
    const names = ["DexScreener", "GeckoTerminal", "RugCheck", "Jupiter Price", "Solana RPC (PublicNode)"];
    ul.innerHTML = names.map(function (n) { return '<li class="wait" data-n="' + esc(n) + '"><span>' + esc(n) + "</span><b>…</b></li>"; }).join("") + '<li class="wait" data-n="agents"><span>6 agen (Web Worker)</span><b>…</b></li>';
    function mark(n, ok, txt) { const li = ul.querySelector('[data-n="' + n + '"]'); if (!li) return; li.className = ok ? "ok" : "bad"; li.querySelector("b").textContent = txt; }
    const t0 = Date.now();
    let initErr = null;
    const pInit = core.init().then(function () { if (core.risk.ready) mark("agents", true, "SIAP"); else mark("agents", false, "RISK GUARD TIDAK TERSEDIA"); }).catch(function (e) { initErr = e; mark("agents", false, "GAGAL"); });
    const pProbe = core.probe(function (r) { mark(r.name, r.ok, r.ok ? r.ms + " ms" : "NOT CONNECTED"); });
    await Promise.all([pInit, pProbe]);
    await new Promise(function (r) { setTimeout(r, Math.max(0, 1200 - (Date.now() - t0))); });
    $("app").hidden = false;
    $("splash").classList.add("out");
    setTimeout(function () { $("splash").hidden = true; }, 400);
    if (initErr) { toast("GROK CORE gagal dimulai: " + initErr.message, "bad"); $("core-meta").textContent = "Gagal dimulai: " + initErr.message; return; }
    renderHome(); renderSteps();
    if (botFeed) botFeed.start();
    basket = parseBasket();
    if (basket) { if (basket.bad.length) toast(basket.bad.length + " alamat di tautan tidak sah dan diabaikan", "bad"); openSheet("basket"); basketCheck(); }   // v0.5.2: selalu jalan; bila Risk Guard belum siap, tiap token selesai cepat dengan alasan (tidak menggantung)
    if (!core.risk.ready) toast("Risk Guard TIDAK TERSEDIA: " + core.risk.error + ". Mode terdegradasi.", "bad");
  }
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js").catch(function () {});
    let reloaded = false;
    /* Versi baru aktif: muat ulang sekali (hanya jika sebelumnya sudah ada versi lama). */
    navigator.serviceWorker.addEventListener("controllerchange", function () { if (reloaded || !hadController) return; reloaded = true; location.reload(); });
  }
  window.D3RS = {
    botFeed: botFeed,
    status: function () { return core.status(); },
    core: core,
    tryOpen: function (ticket, sig, quote) { return core.engine.open(ticket, sig, quote); },
    tryClose: function (ticket, sig, quote) { return core.engine.close(ticket, sig, quote, "uji"); },
    tickets: function () { return D3DB.all("tickets"); },
    trades: function () { return Promise.all(core.books().map(function (b) { return D3DB.all("sim_trades_" + b); })).then(function (a) { return [].concat.apply([], a); }); },
    verifyLog: function () { return D3DB.verifyChain(); },
    independence: function () { return core.independence(); },
    selfTest: function () { return core.selfTest(); },
    openSheet: function (n, a) { openSheet(n, a); },
    setView: function (b) { view = b; renderHome(); },
  };
  boot();
})();
