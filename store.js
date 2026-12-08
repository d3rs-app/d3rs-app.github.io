/* D3RS penyimpanan lokal (IndexedDB "d3rs"). Semua data tetap di perangkat ini.
   Log sistem berantai hash (setiap entri memuat hash entri sebelumnya). */
(function (root) {
  "use strict";
  const NAME = "d3rs", VER = 5;
  const STORES = { audit_events: "id", audit_archive: "id", audit_anchors: "id", commitments: "id", agent_keys: "id", revocations: "id", config_history: "id", sessions: "id", selftests: "id", replay_inputs: "id", market_data: "mint", agent_reports: "rid", risk_reports: "mint", paper_portfolio: "k", sim_trades: "id", sim_trades_momentum: "id", sim_trades_early: "id", sim_trades_breakout: "id", sim_trades_volflip: "id", sim_trades_rotation: "id", sim_trades_manual: "id", sim_trades_control: "id", logos: "mint", system_logs: "seq", tokens: "mint", tickets: "id" };
  const CAPS = { commitments: 1500, replay_inputs: 250, market_data: 400, agent_reports: 600, risk_reports: 400, system_logs: 2000, tokens: 600 };
  let db = null, head = "0", seq = 0;
  function req2p(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
  async function open() {
    if (db) return db;
    db = await new Promise(function (res, rej) {
      const r = indexedDB.open(NAME, VER);
      r.onupgradeneeded = function () {
        const d = r.result;
        Object.keys(STORES).forEach(function (s) { if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: STORES[s] }); });
      };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    });
    const last = await lastOf("system_logs");
    if (last) { head = last.hash; seq = last.seq; }
    return db;
  }
  function tx(store, mode) { return db.transaction(store, mode).objectStore(store); }
  function put(store, v) { return req2p(tx(store, "readwrite").put(v)); }
  function get(store, k) { return req2p(tx(store, "readonly").get(k)); }
  function all(store) { return req2p(tx(store, "readonly").getAll()); }
  function count(store) { return req2p(tx(store, "readonly").count()); }
  function del(store, k) { return req2p(tx(store, "readwrite").delete(k)); }
  function clear(store) { return req2p(tx(store, "readwrite").clear()); }
  function lastOf(store) {
    return new Promise(function (res, rej) {
      const r = tx(store, "readonly").openCursor(null, "prev");
      r.onsuccess = function () { res(r.result ? r.result.value : null); }; r.onerror = function () { rej(r.error); };
    });
  }
  async function trim(store) {
    const cap = CAPS[store]; if (!cap) return;
    const n = await count(store); if (n <= cap) return;
    let drop = n - cap;
    await new Promise(function (res, rej) {
      const r = tx(store, "readwrite").openCursor();
      r.onsuccess = function () { const c = r.result; if (c && drop > 0) { c.delete(); drop--; c.continue(); } else res(); };
      r.onerror = function () { rej(r.error); };
    });
  }
  let chain = Promise.resolve();
  function log(level, agent, msg, data) {
    const entry = { level: level, agent: agent, msg: msg, data: data === undefined ? null : data, at: Date.now() };
    chain = chain.then(async function () {
      entry.seq = ++seq; entry.prev = head;
      entry.hash = await root.D3U.sha256(head + root.D3U.canon({ seq: entry.seq, level: level, agent: agent, msg: msg, data: entry.data, at: entry.at }));
      head = entry.hash;
      await put("system_logs", entry);
      if (seq % 100 === 0) await trim("system_logs");
    }).catch(function () {});
    return entry;
  }
  async function verifyChain() {
    const logs = await all("system_logs");
    let ok = 0, bad = 0;
    for (let i = 0; i < logs.length; i++) {
      const e = logs[i];
      const h = await root.D3U.sha256(e.prev + root.D3U.canon({ seq: e.seq, level: e.level, agent: e.agent, msg: e.msg, data: e.data, at: e.at }));
      if (h === e.hash && (i === 0 || logs[i - 1].hash === e.prev)) ok++; else bad++;
    }
    return { ok: ok, bad: bad, head: head };
  }
  root.D3DB = { open: open, del: del, put: put, get: get, all: all, count: count, clear: clear, trim: trim, log: log, verifyChain: verifyChain, flush: function () { return chain; }, head: function () { return head; } };
})(typeof self !== "undefined" ? self : globalThis);
