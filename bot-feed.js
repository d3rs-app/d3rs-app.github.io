/* D3RS v0.5.3 - Bot D3RS (komputer Grok Bot): pembaca umpan aktivitas NYATA daemon autopilot via ntfy.sh (hanya-baca, polling).
   Tidak pernah membuat aktivitas simulasi/palsu. Jika topik kosong atau tidak ada event 3 menit -> OFFLINE / data tidak tersedia. */
(function (root) {
  "use strict";
  const BOT_FEED_TOPIC = "d3rs-bot-b9b5f0a8e5f69583";   // dari /workspace/d3rs-flip/config.json → relay.topic (umpan publik paper-event)            // <-- diisi oleh parent (topik ntfy.sh). Kosong = panel menampilkan "umpan belum dikonfigurasi".
  const BASE = "https://ntfy.sh/";
  const POLL_MS = 15000, OFFLINE_MS = 180000, SINCE = "12h", MAX_EVENTS = 20;

  function parseLine(line) {
    let m; try { m = JSON.parse(line); } catch (e) { return null; }
    if (!m || m.event !== "message") return null;
    let body = m.message, d = null;
    if (typeof body === "string") { try { d = JSON.parse(body); } catch (e) { d = null; } }
    const at = (m.time || 0) * 1000;
    return { id: m.id, at: at, title: m.title || "", text: typeof body === "string" ? body : "", data: d && typeof d === "object" ? d : null };
  }
  function typeOf(ev) { const d = ev.data || {}; return String(d.ev || d.type || String(ev.title || "").replace(/^D3RS\s+/i, "")).toUpperCase(); }
  function modeTag(d) { return d.mode === "DRY_RUN" ? " (DRY_RUN)" : ""; }
  function describe(ev) {
    const d = ev.data || {}, t = typeOf(ev), sym = d.symbol ? String(d.symbol) : (d.mint ? String(d.mint).slice(0, 6) + "…" : "");
    const reasons = Array.isArray(d.reasons) ? d.reasons.join("; ") : (d.reason || "");
    const money = function (v) { return typeof v === "number" ? (v >= 0 ? "+$" : "-$") + Math.abs(v).toFixed(2) : null; };
    if (t === "SKIP" || t === "REJECT" || t === "TOLAK") return { kind: "tolak", text: "Tolak " + sym + (reasons ? " — " + reasons : "") };
    if (t === "BUY" || t === "ENTRY" || t === "PAPER_BUY" || t === "WOULD_BUY") return { kind: "beli", text: "Beli paper" + modeTag(d) + " " + sym + (typeof d.usd === "number" ? " $" + d.usd.toFixed(2) : "") };
    if (t === "SELL" || t === "EXIT" || t === "PAPER_SELL" || t === "CLOSE" || t === "WOULD_SELL") { const pv = d.pnlUsd != null ? d.pnlUsd : d.pnl; const p = money(pv); return { kind: "jual", text: "Jual paper" + modeTag(d) + " " + sym + (p ? " · P/L " + p : "") + (reasons ? " — " + reasons : ""), pnl: pv }; }
    if (t === "MARK") return { kind: "mark", text: "Mark posisi " + sym + (typeof d.chPct === "number" ? " · " + (d.chPct >= 0 ? "+" : "") + d.chPct.toFixed(1) + "%" : "") };
    if (t === "CYCLE") { const c = d.counters || {}; return { kind: "cek", text: "Heartbeat siklus #" + (d.cycle != null ? d.cycle : d.n != null ? d.n : "?") + " · dicek siklus ini " + (d.evaluated != null ? d.evaluated : "?") + (d.open != null ? " · posisi terbuka " + d.open : "") + (d.halted ? " · DIHENTIKAN" : "") }; }
    if (t === "START") return { kind: "info", text: "Daemon mulai" + modeTag(d) };
    if (t === "STOP") return { kind: "info", text: "Daemon berhenti" + (d.code != null ? " (kode " + d.code + ")" : "") };
    if (t === "KILL_SET") return { kind: "info", text: "Kill-switch AKTIF" };
    if (t === "ORDER_BLOCKED") return { kind: "tolak", text: "Order diblokir" + (reasons ? " — " + reasons : "") };
    if (t === "NOTE") return { kind: "info", text: "Catatan: " + String(d.msg || ev.text).slice(0, 200) };
    return { kind: "info", text: (t ? t + ": " : "") + String(ev.text || "").slice(0, 200) };
  }
  function summarize(events, now) {
    now = now || Date.now();
    const sorted = events.slice().sort(function (a, b) { return b.at - a.at; });
    const last = sorted.length ? sorted[0].at : null;
    let dicek = 0, lolos = null, entry = 0, skips = 0, cum = null;
    events.forEach(function (ev) {
      const t = typeOf(ev), d = ev.data || {};
      if (t === "CYCLE") { if (typeof d.evaluated === "number") dicek += d.evaluated; if (d.counters && typeof d.counters.evaluated === "number") cum = d.counters; }
      else if (t === "SKIP" || t === "REJECT") skips++;
      else if (t === "BUY" || t === "ENTRY" || t === "PAPER_BUY" || t === "WOULD_BUY") entry++;
    });
    if (!dicek && skips) dicek = skips;
    if (cum) { dicek = cum.evaluated; if (typeof cum.skips === "number") lolos = Math.max(0, cum.evaluated - cum.skips); }
    return {
      online: last != null && now - last <= OFFLINE_MS, lastAt: last, ageSec: last != null ? Math.round((now - last) / 1000) : null,
      dicek: dicek, lolos: lolos, entry: entry, total: events.length, cumulative: !!cum,
      recent: sorted.slice(0, MAX_EVENTS).map(function (ev) { const x = describe(ev); return { at: ev.at, kind: x.kind, text: x.text, pnl: x.pnl }; })
    };
  }
  /* ---------- v0.5.5: posisi bot (paper) direkonstruksi dari riwayat umpan ntfy (12 jam) + snapshot POSITIONS ---------- */
  function evTime(ev) { const d = ev.data || {}; const t = d.t ? Date.parse(d.t) : NaN; return isFinite(t) ? t : ev.at; }
  function num(x) { return typeof x === "number" && isFinite(x) ? x : null; }
  function botPositions(events, now) {
    now = now || Date.now();
    const list = events.slice().sort(function (a, b) { return evTime(a) - evTime(b); });
    const open = {}, closed = [], byMint = {}, sold = {}; let cash = null, snap = null, solUsd = null, snapAt = null;
    function keyFor(d, t) { return d.positionId || (t === "EXIT" ? d.id : null) || null; }   // d.id hanya id posisi pada EXIT; event lain memakai id ntfy
    function findOpenByMint(mint) { const ks = Object.keys(open).filter(function (k) { return open[k].mint === mint; }); return ks.length ? ks[ks.length - 1] : null; }
    list.forEach(function (ev) {
      const d = ev.data || {}, t = typeOf(ev), at = evTime(ev);
      if (typeof d.solUsd === "number") solUsd = d.solUsd;
      if (t === "WOULD_BUY") {
        const k = keyFor(d, t) || ("mint:" + d.mint + ":" + at);
        open[k] = { key: k, idKnown: !!keyFor(d), mint: d.mint, symbol: d.symbol || "?", openedAt: d.openedAt || at, sizeSol: num(d.sol), sizeUsd: num(d.usd), entryPriceUsd: num(d.priceUsd), tokensBase: num(d.tokensOutBase),
          markValueSol: null, markAt: null, markOk: null, realizedSol: 0, exitPlan: d.exitPlan || null, partials: [] };
      } else if (t === "MARK") {
        const k = keyFor(d, t) || findOpenByMint(d.mint); if (!k || !open[k]) return; const p = open[k];
        p.markValueSol = num(d.valueSol); p.markAt = at; p.markOk = d.valueSol != null && !(d.noQuote > 0);
        if (d.exitPlan) p.exitPlan = d.exitPlan; if (d.pnlSol != null) p.pnlSolD = num(d.pnlSol); if (d.pnlUsd != null) p.pnlUsdD = num(d.pnlUsd); if (d.pnlPct != null) p.pnlPctD = num(d.pnlPct);
      } else if (t === "WOULD_SELL") {
        const k = keyFor(d, t) || findOpenByMint(d.mint); if (!k || !open[k]) return; const p = open[k];
        if (num(d.solOut) != null) p.realizedSol += d.solOut; p.partials.push({ at: at, reason: d.reason || null, solOut: num(d.solOut), partial: d.partial === true });
      } else if (t === "EXIT") {
        let k = keyFor(d, t); if (!k || !open[k]) k = findOpenByMint(d.mint); const p = k ? open[k] : null;
        closed.push({ key: k, mint: d.mint, symbol: d.symbol || (p && p.symbol) || "?", openedAt: d.openedAt || (p && p.openedAt) || null, closedAt: d.closedAt || at, costSol: num(d.costSol) != null ? num(d.costSol) : (p ? p.sizeSol : null), proceedsSol: num(d.proceedsSol), pnlSol: num(d.pnlSol), pnlUsd: num(d.pnlUsd), pnlPct: num(d.pnlPct), reason: d.reason || null, entryPriceUsd: p ? p.entryPriceUsd : null });
        if (p) delete open[k];
      } else if (t === "POSITIONS") {
        snap = d; snapAt = at;
        if (typeof d.dryCashSol === "number") cash = d.dryCashSol;
        const ids = {}; (d.positions || []).forEach(function (x) { ids[x.positionId] = x; });
        /* snapshot = kebenaran: posisi yang tidak ada di snapshot sudah tidak terbuka (event keluar terlewat); posisi baru di snapshot ditambahkan */
        Object.keys(open).forEach(function (k) { const p = open[k]; const hit = ids[p.key] || Object.keys(ids).map(function (i) { return ids[i]; }).find(function (x) { return x.mint === p.mint; }); if (!hit) delete open[k]; });
        (d.positions || []).forEach(function (x) {
          let k = x.positionId && open[x.positionId] ? x.positionId : findOpenByMint(x.mint);
          if (!k) { k = x.positionId || ("mint:" + x.mint + ":" + (x.openedAt || at)); open[k] = { key: k, idKnown: !!x.positionId, mint: x.mint, symbol: x.symbol || "?", openedAt: x.openedAt || null, sizeSol: num(x.sizeSol), sizeUsd: num(x.sizeUsd), entryPriceUsd: num(x.entryPriceUsd), realizedSol: num(x.realizedSol) || 0, partials: [], fromSnapshot: true }; }
          const p = open[k]; p.markValueSol = num(x.markValueSol); p.markAt = x.markAt || (x.markValueSol != null ? at : null); p.markOk = x.markValueSol != null;
          if (x.exitPlan) p.exitPlan = x.exitPlan; if (x.entryPriceUsd != null) p.entryPriceUsd = x.entryPriceUsd; if (x.sizeSol != null) p.sizeSol = x.sizeSol; if (x.sizeUsd != null) p.sizeUsd = x.sizeUsd;
          if (x.openedAt) p.openedAt = x.openedAt; if (x.realizedSol != null) p.realizedSol = x.realizedSol;
        });
      } else if (t === "CYCLE") { if (typeof d.dryCashSol === "number") cash = d.dryCashSol; }
    });
    const openArr = Object.keys(open).map(function (k) {
      const p = open[k]; const fresh = p.markAt != null && now - p.markAt <= 120000 && p.markOk !== false;
      let pnlSol = null;
      if (p.markValueSol != null && p.sizeSol != null) pnlSol = p.markValueSol + (p.realizedSol || 0) - p.sizeSol;
      return Object.assign({}, p, { fresh: fresh, ageSec: p.markAt != null ? Math.round((now - p.markAt) / 1000) : null, pnlSol: pnlSol, pnlPct: pnlSol != null && p.sizeSol ? pnlSol / p.sizeSol * 100 : null, pnlUsd: pnlSol != null && solUsd ? pnlSol * solUsd : null, heldSec: p.openedAt ? Math.round((now - p.openedAt) / 1000) : null });
    }).sort(function (a, b) { return (b.openedAt || 0) - (a.openedAt || 0); });
    closed.sort(function (a, b) { return (b.closedAt || 0) - (a.closedAt || 0); });
    const realizedSol = closed.reduce(function (s, c) { return s + (c.pnlSol || 0); }, 0), realizedUsd = closed.every(function (c) { return c.pnlUsd != null; }) ? closed.reduce(function (s, c) { return s + c.pnlUsd; }, 0) : null;
    return { open: openArr, closed: closed, dryCashSol: cash, snapshotAt: snapAt, snapshot: snap, solUsd: solUsd, realizedSol: closed.length ? realizedSol : (closed.length === 0 ? 0 : null), realizedUsd: realizedUsd };
  }
  function create(opts) {
    opts = opts || {};
    const topic = opts.topic != null ? opts.topic : BOT_FEED_TOPIC;
    const fx = opts.fetch || (typeof fetch === "function" ? fetch.bind(root) : null);
    const st = { topic: topic, configured: !!topic, events: {}, error: null, fetchedAt: null, timer: null };
    async function poll() {
      if (!st.configured || !fx) return;
      const ctl = typeof AbortController === "function" ? new AbortController() : null;
      const to = setTimeout(function () { ctl && ctl.abort(); }, 10000);
      try {
        const r = await fx(BASE + encodeURIComponent(topic) + "/json?poll=1&since=" + SINCE, { cache: "no-store", signal: ctl ? ctl.signal : undefined });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const txt = await r.text();
        txt.split("\n").forEach(function (l) { if (!l.trim()) return; const ev = parseLine(l); if (ev && ev.id) st.events[ev.id] = ev; });
        const cut = Date.now() - 13 * 3600000;   // v0.5.5: simpan 12 jam riwayat untuk rekonstruksi posisi bot Object.keys(st.events).forEach(function (k) { if (st.events[k].at < cut) delete st.events[k]; });
        st.error = null;
      } catch (e) { st.error = String(e && e.message || e).slice(0, 120); }
      clearTimeout(to); st.fetchedAt = Date.now();
      if (opts.onUpdate) opts.onUpdate(api.summary());
    }
    const api = {
      state: st, poll: poll,
      summary: function () { const s = summarize(Object.keys(st.events).map(function (k) { return st.events[k]; })); s.configured = st.configured; s.error = st.error; s.fetchedAt = st.fetchedAt; s.positions = botPositions(Object.keys(st.events).map(function (k) { return st.events[k]; })); return s; },
      start: function () { if (st.timer) return; poll(); st.timer = setInterval(poll, POLL_MS); },
      stop: function () { clearInterval(st.timer); st.timer = null; }
    };
    return api;
  }
  root.D3BotFeed = { BOT_FEED_TOPIC: BOT_FEED_TOPIC, create: create, parseLine: parseLine, summarize: summarize, describe: describe, botPositions: botPositions, OFFLINE_MS: OFFLINE_MS, POLL_MS: POLL_MS };
})(typeof self !== "undefined" ? self : this);
