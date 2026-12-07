/* D3RS agent host (Web Worker). Satu worker = satu agen; agen melakukan fetch sendiri.
   Laporan dikirim dengan pola commit -> reveal (SHA-256) agar agen tidak bisa melihat
   laporan agen lain sebelum berkomitmen. Status: SIMULATED-INDEPENDENT (modul klien). */
"use strict";
const ALLOWED = { scout: "agent-scout.js", market: "agent-market.js", smartmoney: "agent-smartmoney.js", risk: "agent-risk.js", debate: "agent-debate.js", report: "agent-report.js" };
/* Nama agen dari opsi Worker {name}. (Query string tidak dipakai: respons dari cache service worker kehilangan ?query.) */
const NAME = self.name;
if (!ALLOWED[NAME]) throw new Error("agen tidak dikenal");
importScripts("util.js", "net.js", "ticket.js", "scoring.js", ALLOWED[NAME]);
const pending = new Map();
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
    if (msg.type === "analyze") {
      const startedAt = Date.now();
      const report = await self.AGENT.analyze(msg.payload || {});
      report.agent = NAME; report.startedAt = startedAt; report.endedAt = Date.now();
      const hash = await D3U.sha256(D3U.canon(report));
      const commitId = D3U.uuid();
      pending.set(commitId, report);
      if (pending.size > 200) pending.delete(pending.keys().next().value);
      return reply({ ok: true, result: { commitId: commitId, commit: hash, agent: NAME } });
    }
    if (self.AGENT.handle) {
      const r = await self.AGENT.handle(msg.type, msg.payload || {});
      return reply({ ok: true, result: r });
    }
    reply({ ok: false, error: "tipe pesan tidak dikenal" });
  } catch (e) {
    reply({ ok: false, error: String(e && e.message || e) });
  }
};
