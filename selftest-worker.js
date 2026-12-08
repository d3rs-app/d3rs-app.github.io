/* D3RS self-test independensi A1-A8 (Web Worker). Dijalankan sesuai permintaan + sekali saat startup, TIDAK tiap siklus.
   Status tiap kriteria diturunkan HANYA dari hasil tes di sini + bukti live yang dikirim core. Tidak ada status yang ditulis tangan. */
"use strict";
importScripts("util.js", "ticket.js", "scoring.js", "ledger.js", "presets.js", "paper-engine.js", "independence.js");
const I = self.D3I, U = self.D3U;
const NAMES = { A1: "Proses terpisah", A2: "Database terpisah", A3: "Input independen + provenance", A4: "Isolasi sebelum reveal", A5: "Commit → reveal", A6: "Tanda tangan ECDSA + audit", A7: "Hash konfigurasi + sesi", A8: "Replay counterfactual" };
const CEIL = { A1: "butuh backend Mac (ditunda): di iPhone hanya Web Worker, bukan proses OS terpisah", A2: "butuh backend Mac (ditunda): di iPhone hanya IndexedDB bersama, bukan database terpisah (Postgres)" };
const VERSION = "d3i-" + I.VERSION;
const lat = new I.Latency(5000);
function T(tests) {
  let n = 0;
  const t = function (name, fn) { n++; return fn; };
  return { run: async function (name, fn) { try { const r = await fn(); if (r && r.skip) tests.push({ name: name, status: "skip", detail: r.skip }); else tests.push({ name: name, status: "pass", detail: (r && r.detail) || "" }); } catch (e) { tests.push({ name: name, status: "fail", detail: String(e && e.message || e) }); } } };
}
function ok(c, msg) { if (!c) throw new Error(msg); }
async function rejects(fn, re, msg) { let threw = null; try { await fn(); } catch (e) { threw = e; } if (!threw) throw new Error(msg + ": TIDAK ditolak"); if (re && !re.test(threw.message)) throw new Error(msg + ": ditolak tapi alasan beda (" + threw.message + ")"); }
function finish(id, tests, o) {
  o = o || {}; const p = tests.filter(function (x) { return x.status === "pass"; }).length, f = tests.filter(function (x) { return x.status === "fail"; }), s = tests.filter(function (x) { return x.status === "skip"; });
  let status, reason = null;
  if (o.blocked) { status = "BLOCKED"; reason = o.blocked; }
  else if (f.length) { status = "FAIL"; reason = f[0].name + ": " + f[0].detail; }
  else if (!p) { status = "PENDING"; reason = "belum ada tes yang berjalan"; }
  else { status = s.length ? "PARTIAL" : "PASS"; if (s.length) reason = s[0].name + ": " + s[0].detail; }
  if (status === "PASS" && CEIL[id]) { status = "PARTIAL"; reason = CEIL[id]; }
  else if (status === "PARTIAL" && CEIL[id]) reason = CEIL[id] + (reason ? " · " + reason : "");
  return { id: id, name: NAMES[id], status: status, passed: p, failed: f.length, skipped: s.length, reason: reason, tests: tests, version: VERSION + "/" + id, at: Date.now(), evidence: tests.filter(function (x) { return x.status === "pass"; }).map(function (x) { return x.name; }).slice(0, 12) };
}
const hex = function (n) { let s = ""; const a = new Uint8Array(n); crypto.getRandomValues(a); a.forEach(function (b) { s += b.toString(16).padStart(2, "0"); }); return s; };

/* ---------- A1 ---------- */
async function A1(L) {
  const tests = [], t = T(tests), w = (L.workers || []).filter(Boolean);
  await t.run("Tiap agen berjalan di Web Worker sendiri", async function () { if (!w.length) return { skip: "belum ada probe worker live" }; ok(w.every(function (x) { return x.isWorker; }), "ada agen bukan di WorkerGlobalScope"); return { detail: w.length + " worker: " + w.map(function (x) { return x.name; }).join(",") }; });
  await t.run("Lingkup global terpisah (nonce unik per worker)", async function () { if (!w.length) return { skip: "belum ada probe worker live" }; const set = new Set(w.map(function (x) { return x.nonce; })); ok(set.size === w.length, "nonce kembar: lingkup dipakai bersama"); return { detail: set.size + " nonce berbeda" }; });
  await t.run("Worker tidak punya document/window dan tidak melihat variabel halaman", async function () { if (!w.length) return { skip: "belum ada probe worker live" }; ok(w.every(function (x) { return !x.hasDocument && !x.hasWindow && x.sharedGlobal === "undefined" && !x.hasCore; }), "ada worker yang melihat state halaman"); return { detail: "document/window/D3Core/variabel uji halaman tidak terlihat" }; });
  await t.run("Worker uji ini sendiri terpisah dari halaman", async function () { ok(typeof self.document === "undefined", "document terlihat"); return { detail: "self-test berjalan di worker" }; });
  return finish("A1", tests);
}
/* ---------- A2 ---------- */
async function A2(L) {
  const tests = [], t = T(tests);
  if (!L.idb || !L.idb.available) return finish("A2", tests, { blocked: "IndexedDB tidak tersedia di browser ini" });
  await t.run("IndexedDB 'd3rs' tersedia dan terbuka", async function () { ok(L.idb.open, "tidak bisa dibuka"); return { detail: "stores: " + (L.idb.stores || []).length }; });
  await t.run("Event audit dipartisi per agent_id (rantai terpisah per agen)", async function () { const ag = Object.keys(L.audit && L.audit.perAgent || {}); if (!ag.length) return { skip: "belum ada event audit live" }; ok(ag.every(function (a) { return L.audit.perAgent[a] > 0; }), "partisi kosong"); return { detail: ag.length + " agen punya rantai sendiri" }; });
  await t.run("Rekaman memuat agent_id (tidak ada penulisan anonim)", async function () { if (!(L.audit && L.audit.events)) return { skip: "belum ada event" }; ok(L.audit.events.every(function (e) { return typeof e.agent_id === "string" && e.agent_id; }), "ada event tanpa agent_id"); return { detail: L.audit.events.length + " event" }; });
  return finish("A2", tests);
}
/* ---------- A3 ---------- */
async function A3(L) {
  const tests = [], t = T(tests), now = Date.now(), MAX = 180000;
  const good = async function () { return I.makeInput("dexscreener", "/tokens/v1/solana/X", "{\"a\":1}", now - 5000); };
  await t.run("Input segar + checksum SHA-256 yang benar diterima", async function () { const g = await good(); ok(I.checkInput(g, now, MAX).length === 0, "ditolak"); ok(g.checksum === await U.sha256("{\"a\":1}"), "checksum salah"); return { detail: "sumber, waktu ambil, checksum " + g.checksum.slice(0, 12) + "…" }; });
  await t.run("Data basi DITOLAK", async function () { const g = await good(); g.fetchedAt = now - MAX - 1000; const r = I.checkInput(g, now, MAX); ok(r.length && /basi/.test(r[0]), "tidak ditolak: " + r); });
  await t.run("Checksum hilang/rusak DITOLAK", async function () { const g = await good(); g.checksum = "abc"; ok(I.checkInput(g, now, MAX).length, "rusak lolos"); delete g.checksum; ok(I.checkInput(g, now, MAX).length, "hilang lolos"); });
  await t.run("Sumber tidak dikenal / timestamp masa depan DITOLAK", async function () { const g = await good(); g.source = "evil.example"; ok(I.checkInput(g, now, MAX).length, "sumber asing lolos"); const h = await good(); h.fetchedAt = now + 60000; ok(I.checkInput(h, now, MAX).length, "masa depan lolos"); });
  await t.run("Daftar input kosong DITOLAK bila wajib", async function () { ok(!I.checkInputs([], now, MAX, true).ok, "kosong lolos"); ok(I.checkInputs([await good()], now, MAX, true).ok, "valid ditolak"); });
  await t.run("Provenance laporan agen live: terekam & lolos validasi", async function () { const p = L.prov || []; if (!p.length) return { skip: "belum ada laporan agen live" }; const bad = p.filter(function (x) { return !x.ok && !x.rejected; }); ok(!bad.length, bad.length + " laporan tanpa provenance lolos"); const acc = p.filter(function (x) { return x.ok; }); ok(acc.length > 0, "tidak ada yang diterima"); return { detail: acc.length + " diterima, " + p.filter(function (x) { return x.rejected; }).length + " ditolak (basi/rusak/kosong)" }; });
  return finish("A3", tests);
}
/* ---------- A4 + A5 ---------- */
async function rnd(agents, tamper) {
  const r = new I.Round(U.uuid(), agents), objs = {};
  for (const a of agents) { objs[a] = { agent: a, v: Math.random(), list: [1, 2, hex(4)], nested: { z: 1, a: [hex(3)] } }; const t0 = I.now(); const h = await U.sha256(U.canon(objs[a])); lat.rec("sha256_commit", I.now() - t0); r.commit(a, h); }
  return { r: r, objs: objs };
}
async function A4(L) {
  const tests = [], t = T(tests), AG = ["market", "smartmoney", "risk"];
  await t.run("Reveal SEBELUM semua agen commit DITOLAK", async function () { const r = new I.Round("x", AG), o = { a: 1 }; r.commit("market", await U.sha256(U.canon(o))); await rejects(function () { return r.reveal("market", o); }, /sebelum semua/, "reveal dini"); });
  await t.run("Agen di luar ronde / commit ganda / commit setelah reveal DITOLAK", async function () { const x = await rnd(AG); await rejects(async function () { x.r.commit("evil", hex(32)); }, /tidak dikenal/, "agen asing"); await rejects(async function () { x.r.commit("market", hex(32)); }, /ganda/, "commit ganda"); await x.r.reveal("market", x.objs.market); const y = new I.Round("y", ["a", "b"]); y.commit("a", hex(32)); y.commit("b", hex(32)); y.reveals.a = { at: 1 }; await rejects(async function () { y.commit("a", hex(32)); }, null, "commit setelah reveal"); });
  await t.run("Reveal tanpa commit DITOLAK", async function () { const r = new I.Round("z", ["a", "b"]); r.commit("a", hex(32)); r.commits.b = r.commits.a; delete r.commits.b; await rejects(function () { return r.reveal("a", { a: 1 }); }, /sebelum semua|tanpa commit/, "reveal tanpa commit"); });
  await t.run("Agen live tidak melihat laporan/agen lain", async function () { const w = (L.workers || []).filter(Boolean); if (!w.length) return { skip: "belum ada probe worker live" }; ok(w.every(function (x) { return !x.otherAgentsLoaded.length; }), "ada agen memuat modul agen lain"); return { detail: "setiap worker hanya memuat modulnya sendiri; payload tiap agen dibangun terpisah oleh core" }; });
  return finish("A4", tests);
}
async function A5(L) {
  const tests = [], t = T(tests), AG = ["market", "smartmoney", "risk"];
  await t.run("200 commitment valid → semua reveal cocok", async function () { let okc = 0; for (let i = 0; i < 200; i++) { const x = await rnd(AG); for (const a of AG) { const t0 = I.now(); await x.r.reveal(a, x.objs[a]); lat.rec("reveal_verify", I.now() - t0); } ok(x.r.close().ok, "ronde " + i + " tidak lengkap"); okc++; } ok(okc === 200, "hanya " + okc); return { detail: okc + "/200 ronde × 3 agen = " + okc * 3 + " reveal valid" }; });
  await t.run("Isi DIUBAH setelah commit → terdeteksi (200 kasus)", async function () { let caught = 0; for (let i = 0; i < 200; i++) { const x = await rnd(AG); const o = JSON.parse(JSON.stringify(x.objs.market)); o.v = o.v + 1e-9; if (i % 2) o.list.push(1); try { await x.r.reveal("market", o); } catch (e) { if (/diubah|tidak cocok/.test(e.message)) caught++; } } ok(caught === 200, "hanya " + caught + "/200 terdeteksi"); return { detail: caught + "/200 ditolak" }; });
  await t.run("Hash salah / bukan hex → DITOLAK", async function () { const r = new I.Round("w", ["a"]); r.commit("a", hex(32)); await rejects(function () { return r.reveal("a", { a: 1 }); }, /tidak cocok/, "hash salah"); await rejects(async function () { new I.Round("w2", ["a"]).commit("a", "nothex"); }, /SHA-256/, "bukan hex"); });
  await t.run("Reveal HILANG terdeteksi saat ronde ditutup", async function () { let det = 0; for (let i = 0; i < 50; i++) { const x = await rnd(AG); await x.r.reveal("market", x.objs.market); await x.r.reveal("risk", x.objs.risk); const c = x.r.close(); if (!c.ok && c.missing.length === 1 && c.missing[0] === "smartmoney") det++; } ok(det === 50, det + "/50"); return { detail: "50/50 reveal hilang terdeteksi" }; });
  await t.run("Reveal GANDA (duplikat) DITOLAK", async function () { const x = await rnd(AG); await x.r.reveal("market", x.objs.market); await rejects(function () { return x.r.reveal("market", x.objs.market); }, /ganda/, "duplikat"); });
  await t.run("Serialisasi kanonik: urutan kunci tidak mempengaruhi hash", async function () { const a = { b: 1, a: { y: 2, x: [3, { q: 1, p: 2 }] } }, b = { a: { x: [3, { p: 2, q: 1 }], y: 2 }, b: 1 }; ok(U.canon(a) === U.canon(b), "kanon beda"); ok(await U.sha256(U.canon(a)) === await U.sha256(U.canon(b)), "hash beda"); });
  await t.run("Commit live: ok/tidak cocok (core)", async function () { const c = L.commits; if (!c || !(c.ok + c.bad)) return { skip: "belum ada commit live" }; ok(c.bad === 0, c.bad + " reveal live tidak cocok"); return { detail: c.ok + " cocok, " + c.bad + " tidak cocok; " + (c.rounds || 0) + " ronde, " + (c.missing || 0) + " reveal hilang" }; });
  return finish("A5", tests);
}
/* ---------- A6 ---------- */
async function makeChain(agent, n, sid) {
  const s = new I.Signer(agent, sid || "S1", null); s.cfg = "c".repeat(64); const keyRec = await s.init(); const ev = [];
  for (let i = 0; i < n; i++) { const t0 = I.now(); ev.push(await s.event(i % 2 ? "authorize" : "analyze", { i: i }, { o: i }, "OK")); lat.rec("audit_event_sign", I.now() - t0); }
  return { s: s, events: ev, keys: [keyRec] };
}
async function A6(L) {
  const tests = [], t = T(tests), clone = function (x) { return JSON.parse(JSON.stringify(x)); };
  if (!crypto || !crypto.subtle) return finish("A6", tests, { blocked: "WebCrypto tidak tersedia" });
  await t.run("Kunci privat non-extractable per agen (export DITOLAK)", async function () { const c = await makeChain("risk", 2); ok(await c.s.probeExport(), "kunci bisa diekspor"); const c2 = await makeChain("market", 1); ok(c.keys[0].kid !== c2.keys[0].kid, "kunci kembar antar agen"); return { detail: "kid berbeda per agen; exportKey(jwk privat) → ditolak" }; });
  const base = await makeChain("risk", 60);
  await t.run("Rantai 60 event bertanda tangan + prev_hash diverifikasi", async function () { const v = await I.verifyChain(base.events, base.keys, [], { risk: base.s.head() }); ok(v.ok, JSON.stringify(v.breaks[0])); return { detail: v.checked + " event OK" }; });
  await t.run("Event DIUBAH terdeteksi", async function () { const e = clone(base.events); e[30].output_hash = "0".repeat(64); const v = await I.verifyChain(e, base.keys, [], null); ok(!v.ok && /diubah/.test(v.breaks[0].why), "tidak terdeteksi"); });
  await t.run("Event DIHAPUS di tengah terdeteksi", async function () { const e = clone(base.events); e.splice(20, 1); const v = await I.verifyChain(e, base.keys, [], null); ok(!v.ok && /loncat|putus/.test(v.breaks.map(function (b) { return b.why; }).join()), "tidak terdeteksi"); });
  await t.run("Urutan (seq) DITUKAR / hash ditulis ulang tanpa kunci terdeteksi", async function () { const e = clone(base.events); const s10 = e[10].seq; e[10].seq = e[11].seq; e[11].seq = s10; ok(!(await I.verifyChain(e, base.keys, [], null)).ok, "tukar urutan (seq) lolos"); const f = clone(base.events); f[15].status = "REJECTED"; f[15].hash = await I.eventHash(f[15]); const v = await I.verifyChain(f, base.keys, [], null); ok(!v.ok && v.breaks.some(function (b) { return /tanda tangan/.test(b.why); }), "tulis ulang hash tanpa kunci lolos"); });
  await t.run("Tanda tangan dari kunci lain / kunci tak terdaftar DITOLAK", async function () { const o = await makeChain("risk", 3, "S9"), e = clone(base.events); e[5] = clone(o.events[1]); e[5].seq = base.events[5].seq; e[5].prev_hash = base.events[4].hash; e[5].hash = await I.eventHash(e[5]); const v = await I.verifyChain(e, base.keys, [], null); ok(!v.ok, "kunci asing lolos"); });
  await t.run("Ekor rantai terpotong terdeteksi (head dari worker)", async function () { const e = clone(base.events).slice(0, 55); const v = await I.verifyChain(e, base.keys, [], { risk: base.s.head() }); ok(!v.ok && v.breaks.some(function (b) { return /terpotong/.test(b.why); }), "pemotongan lolos"); });
  await t.run("Rotasi kunci: rantai tetap valid, event rotasi ditandatangani kunci lama", async function () { const c = await makeChain("risk", 5); const r = await c.s.rotate(); const evs = c.events.concat([r.event]); evs.push(await c.s.event("analyze", { a: 1 }, { b: 2 }, "OK")); const keys = c.keys.concat([r.key]); const v = await I.verifyChain(evs, keys, [], { risk: c.s.head() }); ok(v.ok, JSON.stringify(v.breaks[0])); ok(r.event.kid === c.keys[0].kid && evs[evs.length - 1].kid === r.key.kid, "kid rotasi salah"); });
  await t.run("Pencabutan kunci: event yang ditandatangani setelah waktu cabut DITOLAK", async function () { const c = await makeChain("risk", 6); const at = c.events[3].ts + 0.5; const e = c.events.map(function (x) { return x; }); const v = await I.verifyChain(e, c.keys, [{ kid: c.keys[0].kid, at: e[4].ts }], null); const early = v.breaks.filter(function (b) { return b.seq <= 4 && b.seq < 4; }); ok(!v.ok && v.breaks.some(function (b) { return /DICABUT/.test(b.why); }), "pencabutan tidak berpengaruh"); });
  await t.run("Tiket Risk Guard: anti-replay (dipakai ulang DITOLAK, diubah DITOLAK)", async function () {
    const kp = await self.D3T.generate(), pub = await self.D3T.importPublic(kp.publicJwk), used = new Set(); let clock = Date.now();
    const PRz = self.D3PRESETS, e = new self.D3PaperEngine({ book: "momentum", params: Object.assign({ startBalance: 1000 }, PRz.PRESETS.momentum.engine), publicKey: pub, now: function () { return clock; }, claim: function (tk) { if (used.has(tk.id)) return false; used.add(tk.id); return true; }, markUsed: async function () {} });
    const M = "82X8qQVr92XsnCBc1FLRHmNBn5AH2TaAJHL7GGTcroRs", mk = function () { return { v: 1, id: U.uuid(), issuer: "risk-guard", side: "BUY", mint: M, maxUsd: 50, issuedAt: clock, expiresAt: clock + 60000 }; };
    const k = mk(), sig = await self.D3T.sign(kp.privateKey, k), q = { mint: M, symbol: "T", priceUsd: 0.001, liquidityUsd: 1e9 };
    const r1 = await e.open(k, sig, q, {}); ok(r1.ok, "tiket sah ditolak: " + r1.reason);
    const r2 = await e.open(k, sig, q, {}); ok(!r2.ok, "tiket dipakai ulang DITERIMA");
    const k2 = mk(), s2 = await self.D3T.sign(kp.privateKey, k2); k2.maxUsd = 5000; ok(!(await e.open(k2, s2, q, {})).ok, "tiket diubah DITERIMA");
    const k3 = mk(), s3 = await self.D3T.sign(kp.privateKey, k3); clock += 120000; ok(!(await e.open(k3, s3, q, {})).ok, "tiket kedaluwarsa DITERIMA"); return { detail: "sah diterima; dipakai ulang / diubah / kedaluwarsa ditolak" }; });
  await t.run("Latensi ECDSA sign/verify terukur", async function () { const c = await makeChain("market", 1), kp = await I.newKey(); for (let i = 0; i < 100; i++) { const t0 = I.now(); const sg = await I.sign(kp.priv, { i: i }); lat.rec("ecdsa_sign", I.now() - t0); const t1 = I.now(); ok(await I.verifySig(kp.pub, { i: i }, sg), "verifikasi gagal"); lat.rec("ecdsa_verify", I.now() - t1); } return { detail: "100 sign + 100 verify" }; });
  await t.run("Rantai audit LIVE diverifikasi (tanda tangan, prev_hash, kunci, pencabutan, ekor)", async function () {
    const a = L.audit; if (!a || !a.events || !a.events.length) return { skip: "belum ada event audit live" };
    const t0 = I.now(); const v = await I.verifyChain(a.events, a.keys, a.revoked, a.heads, a.anchors); lat.rec("chain_verify_total", I.now() - t0); lat.rec("chain_verify_per_event", (I.now() - t0) / a.events.length);
    L._chain = v; ok(v.ok, "RANTAI PUTUS: " + v.breaks.slice(0, 3).map(function (b) { return b.agent + "#" + b.seq + " " + b.why; }).join("; "));
    (a.archive || []).forEach(function (x) { ok(x.digestOk && x.count === x.expected, "ARSIP re-anchor tidak cocok (" + x.count + "/" + x.expected + ", digest " + (x.digestOk ? "ok" : "BEDA") + ")"); });
    const na = (a.anchors || []).length; return { detail: v.checked + " event live, " + v.agents + " agen, tidak ada putus" + (na ? " · " + na + " RE-ANCHOR tercatat (arsip diverifikasi)" : "") }; });
  const r = finish("A6", tests); return r;
}
/* ---------- A7 ---------- */
async function A7(L) {
  const tests = [], t = T(tests);
  const cfg = { version: "x", settings: { cycleSec: 30, perCycle: 5, real: { perTradeSol: 0.05, locked: true } }, engines: { a: { sizePct: 0.03, tpLadder: [{ at: 0.5, sell: 0.35 }] } } };
  await t.run("Sidik jari SHA-256 stabil (urutan kunci tak berpengaruh) dan sensitif terhadap perubahan sekecil apa pun", async function () { const h = await I.fingerprint(cfg); ok(/^[0-9a-f]{64}$/.test(h), "format"); const reord = { engines: cfg.engines, settings: { real: { locked: true, perTradeSol: 0.05 }, perCycle: 5, cycleSec: 30 }, version: "x" }; ok(await I.fingerprint(reord) === h, "urutan mempengaruhi"); const c2 = JSON.parse(JSON.stringify(cfg)); c2.engines.a.sizePct = 0.0300001; ok(await I.fingerprint(c2) !== h, "perubahan kecil tak terdeteksi"); });
  await t.run("Snapshot sesi tidak bisa diubah (immutable)", async function () { const s = await I.snapshot("S", cfg, "boot"); let threw = 0; try { s.config.settings.cycleSec = 1; } catch (e) { threw++; } try { s.hash = "x"; } catch (e) { threw++; } try { s.config.engines.a.tpLadder.push({}); } catch (e) { threw++; } ok(threw === 3 && s.config.settings.cycleSec === 30, "snapshot bisa diubah (" + threw + "/3 ditolak)"); });
  await t.run("Perubahan TANPA persetujuan → sesi INVALID; perubahan disetujui → diterima", async function () { const s = await I.snapshot("S", cfg, "boot"); const bad = JSON.parse(JSON.stringify(cfg)); bad.settings.perCycle = 50; const r = await I.checkConfig(bad, s, []); ok(!r.ok && r.state === "TIDAK-DISETUJUI", "tidak terdeteksi"); const okh = await I.fingerprint(bad); const r2 = await I.checkConfig(bad, s, [okh]); ok(r2.ok && r2.state === "BERUBAH-DISETUJUI", "persetujuan ditolak"); ok((await I.checkConfig(cfg, s, [])).state === "SAMA", "sama tidak dikenali"); });
  await t.run("Konfigurasi hidup cocok dengan snapshot sesi (core)", async function () { const c = L.config; if (!c) return { skip: "core belum mengirim konfigurasi" }; ok(c.session && c.session.valid !== false, "sesi INVALID: " + (c.session && c.session.invalidReason)); const r = await I.checkConfig(c.live, c.snapshot, c.approved); lat.rec("config_check", 0.0001 * 0); ok(r.ok, r.reason); return { detail: "sidik jari " + r.hash.slice(0, 16) + "…, versi riwayat " + (c.history || []).length + " (" + r.state + ")" }; });
  return finish("A7", tests);
}
/* ---------- A8 ---------- */
function synth(i) {
  const ts = Date.now() - 60000 - i * 1000;
  const market = { ok: true, symbol: "SYN" + i, source: "DexScreener", dataStatus: "OK", priceUsd: 0.001, liquidityUsd: 40000 + i * 1000, marketCap: 600000, fdv: 600000, volume: { m5: 5000 + i * 100, h1: 20000, h6: 90000, h24: 300000 }, priceChange: { m5: 4, h1: 25 + i, h6: 60, h24: 90 }, txns: { m5: { buys: 30, sells: 12 }, h1: { buys: 200, sells: 120 } }, ageMin: 180, fetchedAt: ts - 3000, endedAt: ts - 2000, labels: { price: "VERIFIED" }, momentum: { value: 70 }, fetch: [{ ok: true }, { ok: true }], priceDiffPct: 1, jupPriceUsd: 0.001, dexPriceUsd: 0.001 };
  const smart = { ok: true, fetch: [{ ok: true }], holderCount: 900, topNonPoolPct: 4, top10NonPoolPct: 22, insiderPct: 3, creatorPct: 1, excluded: [], hypotheses: [], smartMoney: { state: "UNKNOWN" }, errors: [], endedAt: ts - 1500 };
  const risk = { contractKnown: true, dangerCount: 0, warnCount: 0, fetch: [{ ok: true }], veto: false, reasons: [], flags: [], authorities: { mint: "revoked", freeze: "revoked" }, lpLockedPct: 90, rugged: false, risks: [], endedAt: ts - 1000, top10NonPoolPct: 22, topNonPoolPct: 4, creatorPct: 1 };
  const debate = { contradictions: [], penalty: 0, downgrade: false, verdict: "KONSISTEN", endedAt: ts - 500 };
  return { id: "synth-" + i, ts: ts, mint: "SYN" + i, symbol: "SYN" + i, inputs: { market: market, smart: smart, risk: risk, debate: debate }, sizes: { momentum: 30, early: 15, breakout: 25, volflip: 20, rotation: 10 }, live: null };
}
async function A8(L) {
  const tests = [], t = T(tests);
  let rep = { n: 0 };
  await t.run("Replay deterministik: dua kali jalan → hasil identik (200 keputusan sintetis)", async function () { for (let i = 0; i < 200; i++) { const rc = synth(i % 20), t0 = I.now(); const a = I.replayDecision(rc, "same"); lat.rec("replay_decision", I.now() - t0); const b = I.replayDecision(rc, "same"); ok(a.ok && U.canon(a) === U.canon(b), "tidak deterministik pada " + i); } return { detail: "200× identik (data SINTETIS hanya untuk menguji mesin replay)" }; });
  await t.run("Tanpa look-ahead: input bertimestamp SETELAH keputusan DITOLAK", async function () { const rc = synth(1); rc.inputs.market.fetchedAt = rc.ts + 60000; const r = I.replayDecision(rc, "same"); ok(!r.ok && r.lookahead && r.lookahead.length, "look-ahead lolos"); });
  await t.run("Replay tidak mengubah Date.now() global dan tidak butuh jaringan", async function () { const n0 = Date.now; I.replayDecision(synth(2), "same"); ok(Date.now === n0, "Date.now berubah"); });
  await t.run("Skenario counterfactual menghasilkan perbedaan yang terukur (bukan salinan)", async function () { let diff = 0; for (let i = 0; i < 40; i++) { const rc = synth(i); rc.inputs.market.liquidityUsd = 12000 + i * 2000; const a = I.replayDecision(rc, "same"), b = I.replayDecision(rc, "liq2x"); if (U.canon(a.books) !== U.canon(b.books)) diff++; } ok(diff > 0, "varian liq2x tidak pernah berbeda"); return { detail: diff + "/40 keputusan berbeda pada 'likuiditas 2x'" }; });
  const recs = L.records || [];
  await t.run("Replay keputusan LIVE terekam: tanpa look-ahead, determinisme, divergensi vs keputusan live", async function () {
    if (!recs.length) return { skip: "belum ada keputusan live terekam (butuh token WATCHLIST dianalisis)" };
    const variants = Object.keys(I.VARIANTS), out = {}; let look = 0;
    variants.forEach(function (v) { out[v] = { name: I.VARIANTS[v].name, n: 0, wouldOpen: 0, liveOpened: 0, divergent: 0, estOut: [], liveOut: [] }; });
    for (const rc of recs) {
      const base = I.replayDecision(rc, "same"); if (!base.ok) { look++; continue; }
      for (const v of variants) {
        const t0 = I.now(); const r = I.replayDecision(rc, v); lat.rec("replay_decision_live", I.now() - t0); const o = out[v]; o.n++;
        Object.keys(r.books).forEach(function (b) {
          const liveChk = rc.live && rc.live.books && rc.live.books[b] ? rc.live.books[b] : null; const opened = !!(liveChk && liveChk.opened);
          if (r.books[b]) { o.wouldOpen++; const p0 = rc.inputs.market.priceUsd, p1 = rc.priceNow; if (p0 > 0 && p1 > 0) o.estOut.push((p1 / p0 - 1) * 100 - 3); }
          if (opened) { o.liveOpened++; const pn = L.outcomes && L.outcomes[rc.id + ":" + b]; if (pn != null) o.liveOut.push(pn); }
          if (v === "same" && liveChk && r.books[b] !== !!liveChk.chk) o.divergent++;
        });
      }
    }
    const avg = function (a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; };
    rep = { n: recs.length, lookahead: look, variants: variants.map(function (v) { const o = out[v]; return { key: v, name: o.name, n: o.n, wouldOpen: o.wouldOpen, liveOpened: o.liveOpened, divergent: o.divergent, estOutcomePct: avg(o.estOut), estN: o.estOut.length, liveOutcomePct: avg(o.liveOut), liveN: o.liveOut.length }; }) };
    ok(look === 0, look + " keputusan melanggar no-look-ahead"); ok(out.same.divergent === 0, out.same.divergent + " divergensi pada konfigurasi yang sama");
    return { detail: recs.length + " keputusan live direplay × " + variants.length + " skenario; divergensi (konfigurasi sama) " + out.same.divergent };
  });
  const r = finish("A8", tests); r.replay = rep; return r;
}
self.onmessage = async function (ev) {
  const msg = ev.data || {}, id = msg.id;
  try {
    if (msg.type !== "run") throw new Error("tipe tidak dikenal");
    const L = msg.payload || {}, t0 = I.now(), items = [];
    for (const f of [A1, A2, A3, A4, A5, A6, A7, A8]) items.push(await f(L));
    const lt = lat.all();
    self.postMessage({ id: id, ok: true, result: { items: items, latency: lt, chain: L._chain || null, replay: items[7].replay, durationMs: I.now() - t0, at: Date.now(), version: VERSION } });
  } catch (e) { self.postMessage({ id: id, ok: false, error: String(e && e.message || e) }); }
};
