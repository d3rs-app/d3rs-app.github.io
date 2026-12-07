/* D3RS wallet: HANYA connect Phantom (baca alamat publik) + saldo SOL lewat RPC baca.
   Tidak ada tanda tangan, tidak ada transaksi, tidak ada private key / seed phrase.
   Connect hanya dari ketukan pengguna. Reconnect diam-diam hanya onlyIfTrusted
   dan hanya jika pengguna sebelumnya sudah connect sendiri. Real Mode tetap terkunci. */
(function (root) {
  "use strict";
  const PK_KEY = "d3rs.wallet.pk"; // hanya alamat publik (opsional, lokal)
  const ev = {};
  const st = { status: "IDLE", publicKey: null, balanceSol: null, balanceAt: null, balanceError: null, error: null };
  let bound = null;
  function emit() { (ev.change || []).forEach(function (f) { try { f(st); } catch (e) { console.error(e); } }); }
  function provider() {
    const p = root.phantom && root.phantom.solana;
    return p && p.isPhantom ? p : null;
  }
  function isIOS() { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
  /* Format dari docs Phantom: https://phantom.com/ul/browse/<url>?ref=<ref> (keduanya URL-encoded). */
  function browseLink() { return "https://phantom.com/ul/browse/" + encodeURIComponent(location.href.split("#")[0]) + "?ref=" + encodeURIComponent(location.origin); }
  function pkString(pk) { const s = pk && typeof pk.toString === "function" ? pk.toString() : String(pk || ""); return root.D3U.isMint(s) ? s : null; }
  function setConnected(pk) {
    st.publicKey = pk; st.status = "CONNECTED"; st.error = null; st.balanceSol = null;
    try { localStorage.setItem(PK_KEY, pk); } catch (e) {}
    emit(); refreshBalance();
  }
  function setDisconnected(note) {
    st.publicKey = null; st.status = provider() ? "DISCONNECTED" : "NO_PROVIDER"; st.balanceSol = null; st.balanceAt = null; st.error = note || null;
    emit();
  }
  function bind(p) {
    if (bound === p || !p.on) return;
    bound = p;
    p.on("accountChanged", function (pk) {
      const s = pkString(pk);
      if (s) setConnected(s);
      else {
        /* Akun yang dipilih belum diizinkan: coba onlyIfTrusted, kalau gagal anggap terputus. */
        p.connect({ onlyIfTrusted: true }).then(function (r) { const k = pkString(r && r.publicKey); if (k) setConnected(k); else setDisconnected("Akun di Phantom diganti; ketuk Connect lagi."); })
          .catch(function () { setDisconnected("Akun di Phantom diganti; ketuk Connect lagi."); });
      }
    });
    p.on("disconnect", function () { try { localStorage.removeItem(PK_KEY); } catch (e) {} setDisconnected(); });
  }
  async function init() {
    const p = provider();
    if (!p) { st.status = "NO_PROVIDER"; emit(); return st; }
    bind(p);
    st.status = "DISCONNECTED";
    let had = null; try { had = localStorage.getItem(PK_KEY); } catch (e) {}
    if (had) {
      try { const r = await p.connect({ onlyIfTrusted: true }); const k = pkString(r && r.publicKey); if (k) { setConnected(k); return st; } } catch (e) { /* tidak dipercaya lagi: tetap terputus */ }
    }
    emit();
    return st;
  }
  /* Dipanggil HANYA dari handler ketukan tombol Connect. */
  async function connect() {
    const p = provider();
    if (!p) { st.status = "NO_PROVIDER"; emit(); return st; }
    bind(p);
    st.status = "CONNECTING"; st.error = null; emit();
    try {
      const r = await p.connect();
      const k = pkString(r && r.publicKey) || pkString(p.publicKey);
      if (!k) throw new Error("alamat publik tidak sah");
      setConnected(k);
    } catch (e) {
      st.status = "DISCONNECTED";
      st.error = e && e.code === 4001 ? "Permintaan connect ditolak di Phantom." : "Connect gagal: " + (e && e.message || e);
      emit();
    }
    return st;
  }
  async function disconnect() {
    const p = provider();
    try { localStorage.removeItem(PK_KEY); } catch (e) {}
    try { if (p && p.disconnect) await p.disconnect(); } catch (e) {}
    setDisconnected();
    return st;
  }
  async function refreshBalance() {
    if (!st.publicKey) return st;
    const pk = st.publicKey;
    const r = await root.D3N.rpc("getBalance", [pk, { commitment: "confirmed" }]);
    if (st.publicKey !== pk) return st;
    if (r.ok && r.data && r.data.result && typeof r.data.result.value === "number") { st.balanceSol = r.data.result.value / 1e9; st.balanceAt = r.fetchedAt; st.balanceError = null; }
    else { st.balanceSol = null; st.balanceError = r.error || "tidak tersedia"; }
    emit();
    return st;
  }
  function short(pk) { return pk ? pk.slice(0, 4) + "…" + pk.slice(-4) : ""; }
  root.D3W = { init: init, connect: connect, disconnect: disconnect, refreshBalance: refreshBalance, state: function () { return st; }, on: function (n, f) { (ev[n] = ev[n] || []).push(f); },
    hasProvider: function () { return !!provider(); }, isIOS: isIOS, browseLink: browseLink, short: short };
})(typeof self !== "undefined" ? self : globalThis);
