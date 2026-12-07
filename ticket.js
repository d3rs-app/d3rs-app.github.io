/* D3RS Tiket Eksekusi. Hanya worker Risk Guard yang memegang kunci privat (non-extractable).
   Paper engine hanya punya kunci publik untuk memeriksa. */
(function (root) {
  "use strict";
  const ALG = { name: "ECDSA", namedCurve: "P-256" };
  const SIG = { name: "ECDSA", hash: "SHA-256" };
  async function generate() {
    const kp = await crypto.subtle.generateKey(ALG, false, ["sign", "verify"]);
    const jwk = await crypto.subtle.exportKey("jwk", kp.publicKey);
    return { privateKey: kp.privateKey, publicJwk: jwk };
  }
  async function importPublic(jwk) {
    return crypto.subtle.importKey("jwk", jwk, ALG, false, ["verify"]);
  }
  async function sign(privateKey, ticket) {
    const data = new TextEncoder().encode(root.D3U.canon(ticket));
    return root.D3U.b64(await crypto.subtle.sign(SIG, privateKey, data));
  }
  async function verify(publicKey, ticket, sig) {
    if (!ticket || typeof sig !== "string") return false;
    try {
      const data = new TextEncoder().encode(root.D3U.canon(ticket));
      return await crypto.subtle.verify(SIG, publicKey, root.D3U.unb64(sig), data);
    } catch (e) { return false; }
  }
  root.D3T = { generate: generate, importPublic: importPublic, sign: sign, verify: verify };
})(typeof self !== "undefined" ? self : globalThis);
