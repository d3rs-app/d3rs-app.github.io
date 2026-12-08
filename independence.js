/* D3RS independence.js (D3I): fungsi murni + protokol untuk kriteria A1-A8 yang BISA dibuktikan di browser.
   Dipakai halaman utama, worker agen, dan worker self-test. Tidak ada angka/hasil yang ditulis tangan: status berasal dari hasil tes. */
(function (root) {
  "use strict";
  const VERSION = "1.0.0";
  const U = function () { return root.D3U; };
  const HEX64 = /^[0-9a-f]{64}$/;
  const now = function () { return typeof performance !== "undefined" ? performance.now() : Date.now(); };

  /* ---------- Latensi terukur (P50/P95/P99, nearest-rank). Tanpa data -> null, tidak pernah diisi angka. ---------- */
  function pct(sorted, p) { const n = sorted.length; return n ? sorted[Math.min(n - 1, Math.max(0, Math.ceil(p / 100 * n) - 1))] : null; }
  function Latency(cap) { this.cap = cap || 500; this.m = {}; }
  Latency.prototype.rec = function (name, ms) { if (!Number.isFinite(ms)) return; const a = this.m[name] || (this.m[name] = []); a.push(ms); if (a.length > this.cap) a.shift(); };
  Latency.prototype.time = async function (name, fn) { const t = now(); try { return await fn(); } finally { this.rec(name, now() - t); } };
  Latency.prototype.stats = function (name) { const a = (this.m[name] || []).slice().sort(function (x, y) { return x - y; }); return { n: a.length, p50: pct(a, 50), p95: pct(a, 95), p99: pct(a, 99) }; };
  Latency.prototype.all = function () { const o = {}, self = this; Object.keys(this.m).forEach(function (k) { o[k] = self.stats(k); }); return o; };
  Latency.fromSamples = function (obj) { const l = new Latency(5000); Object.keys(obj || {}).forEach(function (k) { l.m[k] = obj[k].slice(); }); return l; };

  /* ---------- A3: provenance input (sumber, waktu ambil, kesegaran, checksum SHA-256) ---------- */
  const SOURCES = { dexscreener: 1, geckoterminal: 1, rugcheck: 1, jupiter: 1, publicnode: 1, core: 1 };
  async function makeInput(source, url, text, fetchedAt) { return { source: source, url: url, fetchedAt: fetchedAt, bytes: String(text).length, checksum: await U().sha256(String(text)) }; }
  function checkInput(inp, nowMs, maxAgeMs) {
    const r = [];
    if (!inp || typeof inp !== "object") return ["input kosong"];
    if (!SOURCES[inp.source]) r.push("sumber tidak dikenal (" + inp.source + ")");
    if (!Number.isFinite(inp.fetchedAt) || inp.fetchedAt > nowMs + 5000) r.push("timestamp tidak sah");
    else if (nowMs - inp.fetchedAt > maxAgeMs) r.push("data basi (" + Math.round((nowMs - inp.fetchedAt) / 1000) + " dtk > " + Math.round(maxAgeMs / 1000) + " dtk)");
    if (typeof inp.checksum !== "string" || !HEX64.test(inp.checksum)) r.push("checksum SHA-256 tidak sah");
    return r;
  }
  function checkInputs(list, nowMs, maxAgeMs, required) {
    if (!Array.isArray(list) || (required && !list.length)) return { ok: false, reasons: ["tanpa provenance input"] };
    const reasons = []; list.forEach(function (i, k) { checkInput(i, nowMs, maxAgeMs).forEach(function (x) { reasons.push("input[" + k + "] " + x); }); });
    return { ok: reasons.length === 0, reasons: reasons };
  }

  /* ---------- A4/A5: commit-reveal. Commitment disimpan terpisah; reveal hanya setelah SEMUA commit. ---------- */
  function Round(id, agents) { this.id = id; this.expected = agents.slice(); this.commits = {}; this.reveals = {}; this.closed = false; }
  Round.prototype.commit = function (agent, hash, at) {
    if (this.expected.indexOf(agent) < 0) throw new Error("agen tidak dikenal di ronde: " + agent);
    if (this.commits[agent]) throw new Error("commit ganda: " + agent);
    if (Object.keys(this.reveals).length) throw new Error("commit setelah reveal dimulai");
    if (typeof hash !== "string" || !HEX64.test(hash)) throw new Error("commit bukan SHA-256 hex");
    this.commits[agent] = { agent: agent, hash: hash, at: at || Date.now() };
    return this.commits[agent];
  };
  Round.prototype.allCommitted = function () { const c = this.commits; return this.expected.every(function (a) { return c[a]; }); };
  Round.prototype.reveal = async function (agent, obj) {
    if (!this.allCommitted()) throw new Error("reveal sebelum semua agen commit");
    if (!this.commits[agent]) throw new Error("reveal tanpa commit: " + agent);
    if (this.reveals[agent]) throw new Error("reveal ganda (duplikat): " + agent);
    const h = await U().sha256(U().canon(obj));
    if (h !== this.commits[agent].hash) throw new Error("hash reveal tidak cocok dengan commit (isi diubah): " + agent);
    this.reveals[agent] = { agent: agent, at: Date.now() };
    return true;
  };
  Round.prototype.missing = function () { const r = this.reveals; return this.expected.filter(function (a) { return !r[a]; }); };
  Round.prototype.close = function () { this.closed = true; const m = this.missing(); return { ok: m.length === 0, missing: m }; };

  /* ---------- A6: kunci ECDSA P-256 per agen (non-extractable), event audit bertanda tangan + rantai hash ---------- */
  const ALG = { name: "ECDSA", namedCurve: "P-256" }, SIG = { name: "ECDSA", hash: "SHA-256" };
  const enc = new TextEncoder();
  const BODY_KEYS = ["v", "agent_id", "session_id", "event_id", "seq", "ts", "kind", "input_hash", "output_hash", "config_hash", "prev_hash", "kid", "status"];
  function body(ev) { const o = {}; BODY_KEYS.forEach(function (k) { o[k] = ev[k]; }); return o; }
  async function eventHash(ev) { return U().sha256(U().canon(body(ev))); }
  async function newKey() {
    const kp = await crypto.subtle.generateKey(ALG, false, ["sign", "verify"]);
    const pub = await crypto.subtle.exportKey("jwk", kp.publicKey);
    const kid = (await U().sha256(U().canon(pub))).slice(0, 16);
    return { priv: kp.privateKey, pub: pub, kid: kid };
  }
  async function sign(priv, obj) { return U().b64(await crypto.subtle.sign(SIG, priv, enc.encode(U().canon(obj)))); }
  async function verifySig(pubJwk, obj, sig) {
    try { const k = await crypto.subtle.importKey("jwk", pubJwk, ALG, false, ["verify"]); return await crypto.subtle.verify(SIG, k, U().unb64(sig), enc.encode(U().canon(obj))); } catch (e) { return false; }
  }
  /* Signer: hidup di dalam worker agen. Kunci privat tidak pernah keluar (non-extractable). */
  function Signer(agent, sessionId, head) { this.agent = agent; this.sid = sessionId; this.seq = head && head.seq || 0; this.prev = head && head.hash || "0"; this.cfg = null; this.key = null; this.keys = []; this.recent = []; }
  Signer.prototype.init = async function () { this.key = await newKey(); const rec = await this._record(null); return rec; };
  Signer.prototype._record = async function (rotatedFrom) {
    const k = this.key, base = { kid: k.kid, agent_id: this.agent, session_id: this.sid, created_at: Date.now(), pub: k.pub, rotated_from: rotatedFrom || null };
    base.proof = await sign(k.priv, { kid: k.kid, agent_id: this.agent, session_id: this.sid, created_at: base.created_at });   // bukti kepemilikan kunci
    base.status = "active"; this.keys.push(k.kid); return base;
  };
  /* Semua event/rotasi diserialkan lewat antrean agar seq + prev_hash tidak balapan walau banyak analisis paralel. */
  Signer.prototype._q = function (fn) { const run = (this.q || Promise.resolve()).then(fn); this.q = run.catch(function () {}); return run; };
  Signer.prototype._event = async function (kind, input, output, status) {
    const ev = { v: 1, agent_id: this.agent, session_id: this.sid, event_id: U().uuid(), seq: this.seq + 1, ts: Math.max(Date.now(), this.lastTs || 0), kind: kind,
      input_hash: await U().sha256(U().canon(input === undefined ? null : input)), output_hash: await U().sha256(U().canon(output === undefined ? null : output)),
      config_hash: this.cfg, prev_hash: this.prev, kid: this.key.kid, status: status || "OK" };
    ev.hash = await eventHash(ev); ev.sig = await sign(this.key.priv, body(ev));
    this.seq = ev.seq; this.prev = ev.hash; this.lastTs = ev.ts;
    /* v0.5.4: cincin event terbaru. Bila balasan worker->core hilang (call sudah timeout / tab di-suspend), core mengambil event yang terlewat dari sini sehingga rantai tetap berurutan. */
    this.recent.push(ev); if (this.recent.length > 1000) this.recent.shift();
    return ev;
  };
  Signer.prototype.since = function (after) { const a = Number(after) || 0; return { events: this.recent.filter(function (e) { return e.seq > a; }).slice(0, 500), oldest: this.recent.length ? this.recent[0].seq : null, head: this.head() }; };
  Signer.prototype.event = function (kind, input, output, status) { const self = this; return this._q(function () { return self._event(kind, input, output, status); }); };
  /* Rotasi: event 'rotate' ditandatangani kunci LAMA dan memuat kunci baru; kunci baru memberi bukti kepemilikan. */
  Signer.prototype.rotate = function () {
    const self = this;
    return this._q(async function () {
      const old = self.key, nk = await newKey();
      const ev = await self._event("rotate", { from: old.kid }, { to: nk.kid, pub: nk.pub }, "OK");
      self.key = nk; const rec = await self._record(old.kid); return { event: ev, key: rec, from: old.kid };
    });
  };
  Signer.prototype.head = function () { return { seq: this.seq, hash: this.prev, kid: this.key && this.key.kid }; };
  Signer.prototype.probeExport = async function () { try { await crypto.subtle.exportKey("jwk", this.key.priv); return false; } catch (e) { return true; } };

  /* Verifikasi rantai audit. events: semua event; keys: registri kunci; revoked: [{kid, at}]; heads: {agent: {seq, hash}} dari worker (opsional). */
  async function verifyChain(events, keys, revoked, heads, anchors) {
    const byAgent = {}, kmap = {}, rev = {}, breaks = [];
    (keys || []).forEach(function (k) { kmap[k.kid] = k; });
    (revoked || []).forEach(function (r) { rev[r.kid] = r.at; });
    (events || []).forEach(function (e) { (byAgent[e.agent_id] || (byAgent[e.agent_id] = [])).push(e); });
    let checked = 0;
    for (const agent of Object.keys(byAgent)) {
      const list = byAgent[agent].slice().sort(function (a, b) { return a.seq - b.seq; });
      /* v0.5.4: segmen baru setelah RE-ANCHOR. Event pertama rantai live HARUS event 'reanchor' yang tersambung (seq+1, prev_hash) ke ekor arsip; tidak cocok = putus. */
      const an = (anchors || []).filter(function (x) { return x.agent === agent; }).sort(function (x, y) { return y.lastSeq - x.lastSeq; })[0];
      if (an && list.length) {
        const f = list[0];
        if (f.kind !== "reanchor" || f.seq !== an.lastSeq + 1 || f.prev_hash !== an.lastHash || (an.eventId && f.event_id !== an.eventId)) breaks.push({ agent: agent, seq: f.seq, event_id: f.event_id, why: "jangkar re-anchor tidak cocok (event pertama segmen baru bukan 'reanchor' yang tersambung ke arsip seq " + an.lastSeq + ")" });
      }
      for (let i = 0; i < list.length; i++) {
        const e = list[i]; checked++;
        const bad = function (why) { breaks.push({ agent: agent, seq: e.seq, event_id: e.event_id, why: why }); };
        const h = await eventHash(e);
        if (h !== e.hash) { bad("isi event diubah (hash tidak cocok)"); continue; }
        const k = kmap[e.kid];
        if (!k) bad("kunci tidak terdaftar"); else {
          if (k.agent_id !== agent) bad("kunci milik agen lain");
          if (rev[e.kid] != null && e.ts >= rev[e.kid]) bad("ditandatangani kunci yang sudah DICABUT");
          if (!(await verifySig(k.pub, body(e), e.sig))) bad("tanda tangan tidak sah");
        }
        if (i > 0) {
          const p = list[i - 1];
          if (e.seq !== p.seq + 1) bad("urutan loncat (event dihapus/disisipkan): " + p.seq + " -> " + e.seq);
          else if (e.prev_hash !== p.hash) bad("prev_hash tidak cocok (rantai putus)");
          if (e.ts < p.ts) bad("waktu mundur");
        }
      }
      const hd = heads && heads[agent], last = list[list.length - 1];
      if (hd && last && (hd.seq !== last.seq || hd.hash !== last.hash) && hd.seq >= 1) breaks.push({ agent: agent, seq: last.seq, why: hd.seq > last.seq ? "ekor rantai terpotong (worker mencatat seq " + hd.seq + ", tersimpan " + last.seq + ")" : "ekor rantai tidak cocok dengan worker" });
    }
    return { ok: breaks.length === 0, checked: checked, agents: Object.keys(byAgent).length, breaks: breaks };
  }

  /* v0.5.4: ringkasan arsip (urutan hash event) agar arsip lama bisa dicek ulang; dan deteksi celah seq "bug v0.5.3" yang aman di-re-anchor.
     Syarat: SEMUA temuan verifyChain pada agen itu hanya 'urutan loncat' maju (isi, tanda tangan, kunci, pencabutan, waktu, prev_hash semua sah). Selain itu = TIDAK dipulihkan otomatis. */
  async function archiveDigest(events) { const l = events.slice().sort(function (a, b) { return a.seq - b.seq; }).map(function (e) { return e.seq + ":" + e.hash; }); return U().sha256(l.join("|")); }
  async function scanKnownGap(events, keys, revoked, anchors, agents) {
    const out = [], byAgent = {};
    (events || []).forEach(function (e) { (byAgent[e.agent_id] || (byAgent[e.agent_id] = [])).push(e); });
    for (const agent of Object.keys(byAgent)) {
      if (agents && agents.indexOf(agent) < 0) continue;
      const list = byAgent[agent].slice().sort(function (a, b) { return a.seq - b.seq; });
      const v = await verifyChain(list, keys, revoked, null, anchors);
      if (v.ok) continue;
      const onlyGaps = v.breaks.every(function (b) { return /^urutan loncat/.test(b.why); });
      const gaps = []; for (let i = 1; i < list.length; i++) if (list[i].seq !== list[i - 1].seq + 1 && list[i].seq > list[i - 1].seq) gaps.push({ from: list[i - 1].seq, to: list[i].seq, missing: list[i].seq - list[i - 1].seq - 1, at: list[i].ts });
      const last = list[list.length - 1];
      out.push({ agent: agent, eligible: onlyGaps && gaps.length > 0 && gaps.length === v.breaks.length, breaks: v.breaks.map(function (b) { return b.why; }).slice(0, 5), gaps: gaps, missingTotal: gaps.reduce(function (s, g) { return s + g.missing; }, 0), count: list.length, firstSeq: list[0].seq, lastSeq: last.seq, lastHash: last.hash });
    }
    return out;
  }

  /* ---------- A7: sidik jari konfigurasi + snapshot sesi yang tidak bisa diubah ---------- */
  function deepFreeze(o) { if (o && typeof o === "object" && !Object.isFrozen(o)) { Object.freeze(o); Object.keys(o).forEach(function (k) { deepFreeze(o[k]); }); } return o; }
  async function fingerprint(cfg) { return U().sha256(U().canon(cfg)); }
  async function snapshot(sid, cfg, approvedBy) { return deepFreeze({ sid: sid, hash: await fingerprint(cfg), config: JSON.parse(JSON.stringify(cfg)), at: Date.now(), approvedBy: approvedBy || "boot" }); }
  /* Bandingkan konfigurasi hidup dengan snapshot sesi. approvedHashes = riwayat versi yang disetujui. */
  async function checkConfig(liveCfg, snap, approvedHashes) {
    const h = await fingerprint(liveCfg);
    if (h === snap.hash) return { ok: true, hash: h, state: "SAMA" };
    if (approvedHashes && approvedHashes.indexOf(h) >= 0) return { ok: true, hash: h, state: "BERUBAH-DISETUJUI" };
    return { ok: false, hash: h, state: "TIDAK-DISETUJUI", reason: "konfigurasi berubah tanpa persetujuan (" + h.slice(0, 12) + " != " + snap.hash.slice(0, 12) + ")" };
  }

  /* ---------- A8: replay counterfactual deterministik dari input terekam (tanpa look-ahead) ---------- */
  function lookahead(rec) {
    const v = [], ts = rec.ts;
    Object.keys(rec.inputs || {}).forEach(function (k) { const x = rec.inputs[k]; const t = x && (x.fetchedAt != null ? x.fetchedAt : x.at != null ? x.at : x.endedAt); if (Number.isFinite(t) && t > ts + 1000) v.push(k + " @" + t + " > keputusan @" + ts); });
    return v;
  }
  function variantPresets(variant) {
    const PR = root.D3PRESETS, out = {};
    PR.AUTO.forEach(function (b) { const p = JSON.parse(JSON.stringify(PR.PRESETS[b])); if (variant && variant.mutate) variant.mutate(p); out[b] = p; });
    return out;
  }
  const VARIANTS = {
    same: { name: "Konfigurasi sama (uji determinisme)", mutate: null },
    score10: { name: "Ambang skor +10", mutate: function (p) { if (p.entry.minScore != null) p.entry.minScore += 10; } },
    liq2x: { name: "Likuiditas minimum 2x", mutate: function (p) { if (p.entry.minLiquidityUsd != null) p.entry.minLiquidityUsd *= 2; } },
    loose: { name: "Ambang skor -10 (lebih longgar)", mutate: function (p) { if (p.entry.minScore != null) p.entry.minScore -= 10; } },
  };
  /* Murni: hanya memakai rec. Date.now dikunci ke waktu keputusan selama evaluasi sinkron. */
  function replayDecision(rec, variantKey) {
    const PR = root.D3PRESETS, S = root.D3S, C = root.D3CAT, v = VARIANTS[variantKey || "same"], P = variantPresets(v);
    const viol = lookahead(rec); if (viol.length) return { ok: false, lookahead: viol };
    const realNow = Date.now; Date.now = function () { return rec.ts; };
    try {
      const i = rec.inputs, sc = S.score({ market: i.market, smart: i.smart, risk: i.risk, debate: i.debate });
      const cat = C.classify({ veto: i.risk.veto, marketOk: i.market.ok, score: sc.total, downgrade: i.debate.downgrade, market: i.market, risk: i.risk, smart: i.smart });
      const books = {};
      PR.AUTO.forEach(function (b) {
        if (rec.risk_veto || cat.category === "AVOID" || sc.total == null || i.market.dataConflict) { books[b] = false; return; }
        if (P[b].controlBook && !PR.controlPick(rec.mint)) { books[b] = false; return; }
        const cx = rec.ctx || {};
        const chk = PR.entryCheck(P[b], { score: sc.total, coverage: sc.coverage, category: cat.category, market: i.market, smart: i.smart, risk: i.risk, quoteAgeSec: cx.quoteAgeSec, sell: cx.sell, sizeUsd: rec.sizes && rec.sizes[b] != null ? rec.sizes[b] : 0 });
        books[b] = !!chk.ok;
      });
      return { ok: true, score: sc.total, category: cat.category, books: books };
    } finally { Date.now = realNow; }
  }

  root.D3I = { VERSION: VERSION, Latency: Latency, pct: pct, now: now, makeInput: makeInput, checkInput: checkInput, checkInputs: checkInputs, SOURCES: SOURCES,
    Round: Round, Signer: Signer, newKey: newKey, sign: sign, verifySig: verifySig, eventHash: eventHash, verifyChain: verifyChain, scanKnownGap: scanKnownGap, archiveDigest: archiveDigest,
    fingerprint: fingerprint, snapshot: snapshot, checkConfig: checkConfig, deepFreeze: deepFreeze, replayDecision: replayDecision, lookahead: lookahead, VARIANTS: VARIANTS };
})(typeof self !== "undefined" ? self : globalThis);
