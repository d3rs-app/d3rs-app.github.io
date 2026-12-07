/* D3RS util: canonical JSON, SHA-256, small helpers. Dipakai halaman utama dan worker. */
(function (root) {
  "use strict";
  const enc = new TextEncoder();
  function canon(v) {
    if (v === undefined) return "null";
    if (v === null || typeof v !== "object") return JSON.stringify(v);
    if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
    return "{" + Object.keys(v).sort().filter(function (k) { return v[k] !== undefined; })
      .map(function (k) { return JSON.stringify(k) + ":" + canon(v[k]); }).join(",") + "}";
  }
  async function sha256(str) {
    const buf = await crypto.subtle.digest("SHA-256", enc.encode(str));
    return Array.from(new Uint8Array(buf)).map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
  }
  function num(x) {
    if (x === null || x === undefined || x === "") return null;
    const n = Number(x);
    return Number.isFinite(n) ? n : null;
  }
  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(b).map(function (x) { return x.toString(16).padStart(2, "0"); }).join("");
  }
  function b64(buf) {
    let s = ""; const a = new Uint8Array(buf);
    for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
    return btoa(s);
  }
  function unb64(str) {
    const s = atob(str); const a = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return a;
  }
  /* Alamat Solana: base58, 32-44 karakter. Dipakai untuk menolak input aneh dari provider. */
  const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  function isMint(s) { return typeof s === "string" && MINT_RE.test(s); }
  /* Logo token: hanya https dari host CDN yang diizinkan CSP (img-src). Selain itu dianggap TIDAK ADA (tidak dikarang). */
  const IMG_HOSTS = { "cdn.dexscreener.com": 1, "static.datapi.jup.ag": 1 };
  function safeImgUrl(u) {
    if (typeof u !== "string" || u.length < 12 || u.length > 400 || /[\s"'<>\\]/.test(u)) return null;
    let x; try { x = new URL(u); } catch (e) { return null; }
    if (x.protocol !== "https:" || x.username || x.password || x.port || !IMG_HOSTS[x.hostname]) return null;
    return x.href;
  }
  /* Inisial untuk lingkaran netral (pengganti logo yang tidak ada / gagal dimuat). */
  function initials(symbol, mint) {
    const s = String(symbol || "").replace(/[^A-Za-z0-9]/g, "");
    if (s) return s.slice(0, 2).toUpperCase();
    return String(mint || "?").slice(0, 2).toUpperCase();
  }
  root.D3U = { safeImgUrl: safeImgUrl, initials: initials, IMG_HOSTS: IMG_HOSTS, canon: canon, sha256: sha256, num: num, uuid: uuid, b64: b64, unb64: unb64, isMint: isMint };
})(typeof self !== "undefined" ? self : globalThis);
