/* D3RS agent host (Web Worker). Satu worker = satu agen; agen melakukan fetch sendiri.
   Laporan dikirim dengan pola commit -> reveal (SHA-256) agar agen tidak bisa melihat
   laporan agen lain sebelum berkomitmen. Status: SIMULATED-INDEPENDENT (modul klien). */
"use strict";
const ALLOWED = { scout: "agent-scout.js", market: "agent-market.js", smartmoney: "agent-smartmoney.js", risk: "agent-risk.js", debate: "agent-debate.js", report: "agent-report.js" };
/* Nama agen dari opsi Worker {name}. (Query string tidak dipakai: respons dari cache service worker kehilangan ?query.) */
const NAME = self.name;
if (!ALLOWED[NAME]) throw new Error("agen tidak dikenal");
importScripts("util.js", "net.js", "ticket.js", "scoring.js", "independence.js", ALLOWED[NAME]);
const pending = new Map();
const NONCE = D3U.uuid();   // unik per worker: bukti lingkup global terpisah (A1)
let signer = null;
const NEEDLE = function (p) { return p && (p.mint || p.pairAddress) || null; };
/* Event audit bertanda tangan (A6) + waktu hash/tanda tangan untuk panel latensi. */
async function audit(kind, input, output, status) {
  if (!signer) return null;
  const t0 = performance.now(); const ev = await signer.event(kind, input, output, status);
  return { event: ev, ms: performance.now() - t0 };
}
self.onmessage = async function (ev) {
  const msg = ev.data || {};
  const reply = function (o) { o.id = msg.id; self.postMessage(o); };
  try {
    if (msg.type === "reveal") {
      const rep = pending.get(msg.payload && msg.payload.commitId);
      if (!rep) return reply({ ok: false, error: "commit tidak ditemukan" });
      pending.delete(msg.payload.commitId);
      return reply({ ok: true, result: rep });
    }
    if (msg.type === "identity") {
      const p = msg.payload || {}; signer = new D3I.Signer(NAME, p.sessionId, p.head); signer.cfg = p.configHash || null;
      const rec = await signer.init(); return reply({ ok: true, result: { key: rec, head: signer.head() } });
    }
    if (msg.type === "config") { if (signer) signer.cfg = (msg.payload || {}).configHash || null; return reply({ ok: true, result: true }); }
    if (msg.type === "head") return reply({ ok: true, result: signer ? signer.head() : null });
    /* v0.5.4: event yang sudah ditandatangani tetapi balasannya hilang (call timeout / tab di-suspend) diambil ulang dari cincin worker. */
    if (msg.type === "audit_since") return reply({ ok: true, result: signer ? signer.since((msg.payload || {}).after) : { events: [], oldest: null, head: null } });
    /* v0.5.4: event 'reanchor' bertanda tangan: mencatat celah rantai lama + ringkasan arsip, lalu segmen baru berlanjut dari ekor arsip. */
    if (msg.type === "reanchor") { if (!signer) return reply({ ok: false, error: "belum ada identitas" }); const au = await audit("reanchor", msg.payload, { anchorId: (msg.payload || {}).anchorId || null }, "OK"); return reply({ ok: true, result: { audit: au.event, auditMs: au.ms } }); }
    if (msg.type === "rotate") { if (!signer) return reply({ ok: false, error: "belum ada identitas" }); return reply({ ok: true, result: await signer.rotate() }); }
    if (msg.type === "probe") {
      const others = Object.keys(ALLOWED).filter(function (k) { return k !== NAME; });
      return reply({ ok: true, result: { name: NAME, nonce: NONCE, hasDocument: typeof self.document !== "undefined", hasWindow: typeof self.window !== "undefined", sharedGlobal: typeof self.__d3probe, hasCore: typeof self.D3Core !== "undefined",
        exportBlocked: signer ? await signer.probeExport() : null, kid: signer && signer.key ? signer.key.kid : null, isWorker: typeof self.importScripts === "function" && typeof self.document === "undefined", otherAgentsLoaded: others.filter(function (k) { return typeof self["__agent_" + k] !== "undefined"; }) } });
    }
    if (msg.type === "ping") return reply({ ok: true, result: { name: NAME, at: Date.now() } });
    if (msg.type === "analyze") {
      const startedAt = Date.now();
      const pl = msg.payload || {};
      const report = await self.AGENT.analyze(pl);
      report.agent = NAME; report.startedAt = startedAt; report.endedAt = Date.now();
      /* A3: provenance input. Respons provider yang diambil worker ini selama analisis + input dari core (rcInput) bila ada. Masuk ke hash commit. */
      const needle = NEEDLE(pl); let inputs = D3N.inputsBetween ? D3N.inputsBetween(startedAt, report.endedAt, needle) : [];
      if (!inputs.length && D3N.inputsBetween && needle) inputs = D3N.inputsBetween(startedAt, report.endedAt, null);
      if (pl.rcInput) inputs.push(pl.rcInput);
      report.inputs = inputs.slice(0, 16);
      const hash = await D3U.sha256(D3U.canon(report));
      const commitId = D3U.uuid();
      pending.set(commitId, report);
      const au = await audit("analyze", { payload: Object.assign({}, pl, { rcReport: pl.rcReport ? "[hash]" : undefined }), inputs: report.inputs }, hash, "OK");
      if (pending.size > 200) pending.delete(pending.keys().next().value);
      return reply({ ok: true, result: { commitId: commitId, commit: hash, agent: NAME, audit: au ? au.event : null, auditMs: au ? au.ms : null } });
    }
    if (self.AGENT.handle) {
      const r = await self.AGENT.handle(msg.type, msg.payload || {});
      if (msg.type === "authorize" && r && typeof r === "object" && signer) { const au = await audit("authorize", msg.payload, { ok: r.ok, ticket: r.ticket ? r.ticket.id : null, reasons: r.reasons || null }, r.ok ? "OK" : "REJECTED"); r.audit = au.event; r.auditMs = au.ms; }
      return reply({ ok: true, result: r });
    }
    reply({ ok: false, error: "tipe pesan tidak dikenal" });
  } catch (e) {
    reply({ ok: false, error: String(e && e.message || e) });
  }
};
