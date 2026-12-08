/* D3RS v0.5.3 - Bot D3RS (komputer Grok Bot): pembaca umpan aktivitas NYATA daemon autopilot via ntfy.sh (hanya-baca, polling).
   Tidak pernah membuat aktivitas simulasi/palsu. Jika topik kosong atau tidak ada event 3 menit -> OFFLINE / data tidak tersedia. */
(function (root) {
  "use strict";
  const BOT_FEED_TOPIC = "d3rs-bot-b9b5f0a8e5f69583";   // dari /workspace/d3rs-flip/config.json → relay.topic (umpan publik paper-event)            // <-- diisi oleh parent (topik ntfy.sh). Kosong = panel menampilkan "umpan belum dikonfigurasi".
  const BASE = "https://ntfy.sh/";
  const POLL_MS = 15000, OFFLINE_MS = 180000, SINCE = "2h", MAX_EVENTS = 20;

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
        const cut = Date.now() - 3 * 3600000; Object.keys(st.events).forEach(function (k) { if (st.events[k].at < cut) delete st.events[k]; });
        st.error = null;
      } catch (e) { st.error = String(e && e.message || e).slice(0, 120); }
      clearTimeout(to); st.fetchedAt = Date.now();
      if (opts.onUpdate) opts.onUpdate(api.summary());
    }
    const api = {
      state: st, poll: poll,
      summary: function () { const s = summarize(Object.keys(st.events).map(function (k) { return st.events[k]; })); s.configured = st.configured; s.error = st.error; s.fetchedAt = st.fetchedAt; return s; },
      start: function () { if (st.timer) return; poll(); st.timer = setInterval(poll, POLL_MS); },
      stop: function () { clearInterval(st.timer); st.timer = null; }
    };
    return api;
  }
  root.D3BotFeed = { BOT_FEED_TOPIC: BOT_FEED_TOPIC, create: create, parseLine: parseLine, summarize: summarize, describe: describe, OFFLINE_MS: OFFLINE_MS, POLL_MS: POLL_MS };
})(typeof self !== "undefined" ? self : this);
