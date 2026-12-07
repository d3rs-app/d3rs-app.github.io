/* D3RS Real Mode — PENAMPIL HANYA-BACA dompet autopilot (v0.5.1).
   - Membaca saldo SOL, akun token, dan riwayat tanda tangan transaksi dari RPC publik BERDASARKAN ALAMAT (tanpa kunci, tanpa koneksi wallet).
   - "Hubungkan Phantom (lihat saja)" hanya meminta ALAMAT PUBLIK lewat window.phantom.solana.connect() atas ketukan pengguna.
     Modul ini TIDAK PERNAH memanggil signTransaction / signAllTransactions / signMessage / signAndSendTransaction.
   - Trading di aplikasi tetap TERKUNCI (REAL_LOCKED). Eksekusi autopilot dilakukan di sisi bot (lihat SECURITY-AUDIT-REAL-v050.md), bukan di PWA. */
(function (root) {
  "use strict";
  const DEFAULT_WATCH = "GCUVnFqAQoPEFmuA15sf2qbsgv18KrPnATxKk69eUtw3";   // dompet flip autopilot (alamat publik; hanya dibaca lewat RPC publik)
  const REAL_LOCKED = true;   // dikunci keras; tidak ada jalur kode di PWA yang membuka trading nyata
  const TOKEN_PROGRAMS = ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"];
  function isAddr(a) { return typeof a === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a.trim()); }
  async function view(addr, rpc) {
    rpc = rpc || root.D3N.rpc;
    addr = String(addr || "").trim();
    if (!isAddr(addr)) return { ok: false, error: "alamat Solana tidak sah" };
    const out = { ok: true, address: addr, fetchedAt: Date.now(), sol: null, tokens: [], txs: [], errors: [], source: "Solana RPC publik (PublicNode), hanya-baca" };
    const b = await rpc("getBalance", [addr, { commitment: "confirmed" }]);
    if (b.ok && b.data && b.data.result) out.sol = b.data.result.value / 1e9; else out.errors.push("saldo SOL: " + (b.error || "tidak tersedia"));
    for (const pid of TOKEN_PROGRAMS) {
      const r = await rpc("getTokenAccountsByOwner", [addr, { programId: pid }, { encoding: "jsonParsed", commitment: "confirmed" }]);
      if (!r.ok || !r.data || !r.data.result) { out.errors.push("akun token (" + pid.slice(0, 6) + "…): " + (r.error || "tidak tersedia")); continue; }
      (r.data.result.value || []).forEach(function (a) {
        const info = a.account && a.account.data && a.account.data.parsed && a.account.data.parsed.info; if (!info || !info.tokenAmount) return;
        const ui = Number(info.tokenAmount.uiAmountString || info.tokenAmount.uiAmount || 0);
        if (ui > 0) out.tokens.push({ mint: info.mint, amount: ui, decimals: info.tokenAmount.decimals, account: a.pubkey });
      });
    }
    const s = await rpc("getSignaturesForAddress", [addr, { limit: 20 }]);
    if (s.ok && s.data && Array.isArray(s.data.result)) out.txs = s.data.result.map(function (x) { return { sig: x.signature, time: x.blockTime ? x.blockTime * 1000 : null, ok: !x.err, memo: x.memo || null }; });
    else out.errors.push("riwayat transaksi: " + (s.error || "tidak tersedia"));
    return out;
  }
  /* Hanya alamat publik. Tidak pernah menandatangani. Tidak diuji dengan Phantom sungguhan saat build (aturan t48u #8). */
  async function phantomAddress(win) {
    win = win || root;
    const p = win.phantom && win.phantom.solana;
    if (!p || !p.isPhantom) return { ok: false, error: "Phantom tidak terdeteksi di browser ini. Buka situs ini dari browser di dalam aplikasi Phantom, atau tempel alamat dompet secara manual." };
    try { const r = await p.connect(); const pk = r && r.publicKey ? String(r.publicKey.toString()) : null; if (!isAddr(pk)) return { ok: false, error: "alamat dari Phantom tidak sah" }; return { ok: true, address: pk }; }
    catch (e) { return { ok: false, error: "Koneksi ditolak/dibatalkan: " + (e && e.message || e) }; }
  }
  function canTradeInApp() { return false; }   // REAL_LOCKED: selalu false di v0.5.1
  /* Konstanta kebijakan autopilot SISI-BOT (v0.5.1). Hanya informasi/tampilan: PWA tidak menegakkan apa pun dan tidak bisa berdagang. Lihat SECURITY-AUDIT-REAL-v050.md bagian 3. */
  const AUTOPILOT = Object.freeze({
    dailyLossPct: 20, dailyLossRange: [1, 100],            // batas rugi harian default 20% (pengguna boleh 1–100%)
    minPerTradeSol: 0.01, maxPerTradeSol: 0.05, maxSlippagePct: 3,
    phase1: Object.freeze({ minPaperTrades: 200, mustBeatControl: true }),   // promosi fase-1 butuh >= 200 trade PAPER dan mengalahkan buku Control
    killFlagFile: "/workspace/d3rs-flip/KILL", stopWord: "STOP"             // saklar-mati sisi-bot: berkas bendera di box + kata STOP di chat
  });
  root.D3RV = { AUTOPILOT: AUTOPILOT, DEFAULT_WATCH: DEFAULT_WATCH, REAL_LOCKED: REAL_LOCKED, isAddr: isAddr, view: view, phantomAddress: phantomAddress, canTradeInApp: canTradeInApp };
})(typeof self !== "undefined" ? self : globalThis);
