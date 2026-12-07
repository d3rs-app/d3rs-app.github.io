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
      "WATCHLIST": "Skor cukup tapi belum layak beli, atau data belum tersedia. Dicek ulang sekali beberapa menit lagi.",
      "PAPER BUY": "Risk Guard menerbitkan tiket; pembelian SIMULASI sedang dicatat.",
      "HOLDING (SIMULATED)": "Posisi simulasi terbuka. Tidak ada uang sungguhan.",
      "PAPER SELL": "Posisi simulasi sudah ditutup.",
      "SKIPPED": "Dilewati: skor rendah, data kurang (UNKNOWN), atau tiket ditolak.",
      "AVOID": "Diveto Risk Guard atau kategori AVOID. Tidak akan dibeli oleh buku mana pun.",
    },
    categories: {
      "EXTREME OPPORTUNITY": "Volume 5 menit jauh di atas rata-rata 1 jam, pembeli dominan, token masih muda. Potensi besar = risiko besar.",
      "MOMENTUM": "Percepatan volume dan rasio beli sehat, harga naik. Bukan jaminan lanjut.",
      "HIGH RISK": "Lolos dasar tetapi muda, likuiditas tipis, holder terkonsentrasi, atau sangat bergejolak.",
      "WATCHLIST": "Lolos dasar, belum ada percepatan yang jelas.",
      "AVOID": "Veto Risk Guard, data tidak tersedia, skor rendah, atau likuiditas < $5.000. Tidak dibeli profil mana pun.",
    },
    mode: "PAPER MODE = SIMULASI. Saldo virtual, harga pasar nyata dari provider publik. Tidak ada wallet yang terhubung dan tidak ada transaksi.",
    score: "Skor 0-100 dari 7 dimensi: likuiditas 20, aktivitas 15, holder 15, risiko kontrak 20, momentum 10, smart money 10, keandalan data 10. Dimensi tanpa data = UNKNOWN dan tidak dihitung. Skor total UNKNOWN jika cakupan < 60% atau data kontrak/likuiditas UNKNOWN. Bobot = ESTIMATE.",
    ticket: "Setiap paper BUY/SELL wajib membawa Tiket Eksekusi yang ditandatangani Risk Guard (ECDSA P-256, kunci privat tidak bisa diekspor, hanya ada di worker Risk Guard). Tiket berlaku 60 detik, sekali pakai, terikat ke token dan sisi transaksi.",
    wallet: "Trading di aplikasi ini PAPER saja. Aplikasi tidak menandatangani apa pun, tidak mengirim transaksi, dan tidak pernah meminta seed phrase atau private key. Dompet autopilot di bawah hanya DIBACA lewat RPC publik; tombol Hubungkan Phantom hanya meminta alamat publik atas ketukan Anda.",
    real: "Real Mode TERKUNCI. Tidak ada swap Jupiter, tidak ada transfer, tidak ada transaksi blockchain; semua beli/jual bersifat virtual. Mengaktifkannya butuh versi baru dan persetujuan eksplisit Anda.",
    fees: "Asumsi simulasi (HYPOTHESIS/ESTIMATE): biaya pump.fun 1,25% per sisi (+0,45% hanya bila rute = aplikasi pump.fun), DEX lain 1,0% per sisi, prioritas $0,15; slippage = dampak pool + 1–1,5%; latensi sebelum fill dan sebelum jual; tx gagal 5% = ESTIMATE belum terkalibrasi. Ukuran posisi, TP bertahap, SL, trailing, dan time stop berbeda per profil, dihitung dari harga FILL. Harga mark bisa basi (ditandai MARK STALE).",
  };
})(typeof self !== "undefined" ? self : globalThis);
