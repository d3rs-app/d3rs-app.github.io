/* D3RS teks bantuan (Bahasa Indonesia). */
(function (root) {
  "use strict";
  root.D3STR = {
    labels: {
      VERIFIED: "Dicek dari 2 sumber yang cocok.",
      ESTIMATE: "Dari 1 sumber atau hasil hitungan/asumsi. Bisa meleset.",
      HYPOTHESIS: "Dugaan dari pola data. Belum terbukti.",
      UNKNOWN: "Data tidak ada. Tidak dikarang, tidak dihitung sebagai 0.",
    },
    statuses: {
      "SCANNING": "Baru ditemukan Scout, menunggu dianalisis.",
      "ANALYZING": "Market Analyst & Smart Money sedang mengambil data.",
      "RUG CHECK": "Risk Guard memeriksa kontrak, LP, dan holder.",
      "WATCHLIST": "Skor cukup tapi belum layak beli (atau terlalu baru). Dicek ulang sekali ±10 menit lagi.",
      "PAPER BUY": "Risk Guard menerbitkan tiket; pembelian SIMULASI sedang dicatat.",
      "HOLDING (SIMULATED)": "Posisi simulasi terbuka. Tidak ada uang sungguhan.",
      "PAPER SELL": "Posisi simulasi sudah ditutup.",
      "SKIPPED": "Dilewati: skor rendah, data kurang (UNKNOWN), atau tiket ditolak.",
      "HIGH RISK": "Diveto Risk Guard. Tidak akan dibeli.",
    },
    mode: "PAPER MODE = SIMULASI. Saldo virtual, harga pasar nyata dari provider publik. Tidak ada wallet yang terhubung dan tidak ada transaksi.",
    score: "Skor 0-100 dari 7 dimensi: likuiditas 20, aktivitas 15, holder 15, risiko kontrak 20, momentum 10, smart money 10, keandalan data 10. Dimensi tanpa data = UNKNOWN dan tidak dihitung. Skor total UNKNOWN jika cakupan < 60% atau data kontrak/likuiditas UNKNOWN. Bobot = ESTIMATE.",
    ticket: "Setiap paper BUY/SELL wajib membawa Tiket Eksekusi yang ditandatangani Risk Guard (ECDSA P-256, kunci privat tidak bisa diekspor, hanya ada di worker Risk Guard). Tiket berlaku 60 detik, sekali pakai, terikat ke token dan sisi transaksi.",
    wallet: "Connect Phantom = aplikasi hanya membaca ALAMAT PUBLIK wallet Anda dan saldo SOL (lewat RPC baca). Tidak ada tanda tangan, tidak ada transaksi, private key / seed phrase tidak pernah diminta atau disimpan. Real Mode (trading sungguhan) tetap TERKUNCI.",
    real: "Real Mode TERKUNCI. Tahap 6 (Phantom + Jupiter) belum dimulai dan butuh persetujuan Anda. Versi ini hanya bisa connect (baca alamat publik); tidak ada kode tanda tangan atau pengiriman transaksi.",
    fees: "Asumsi simulasi (ESTIMATE): biaya 0,5% per sisi + $0,05 prioritas; slippage = dampak pool + 1%; ukuran 5% ekuitas; maks 5 posisi; TP +40%, SL -25%, trailing 20% setelah +20%, time stop 4 jam.",
  };
})(typeof self !== "undefined" ? self : globalThis);
