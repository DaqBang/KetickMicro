# Ketick4Micro

PWA POS, inventori & ERP mikro untuk peniaga kecil. Semua data disimpan dalam telefon (localStorage) dan app boleh digunakan offline.

## Struktur

```
index.html          UI utama
sw.js               Service worker (cache offline)
manifest.json       PWA manifest
css/style.css
js/app.js           Pengawal app (UI, event)
js/dev-tools.js     Dev Panel (tukar pelan semasa ujian)
plans/*.js          Konfigurasi ciri setiap pakej
modules/
  utils.js          Storage selamat, nombor, tarikh, escape HTML
  plan-manager.js   Satu-satunya sumber pelan pengguna
  pos.js inventory.js kupon.js crm.js buku555.js history.js
  billing.js (PDF)  printer.js (Bluetooth ESC/POS)  lhdn.js  wablast.js
  dashboard.js settings.js sync.js
```

## Pelan & aktivasi

Sistem activation key lama (`license.js` + `theme-config.html`) telah dibuang.
Pelan kini dibaca dari `PlanManager` (`modules/plan-manager.js`), dengan `BASIC` sebagai lalai.
Sistem aktivasi baru hanya perlu mengubah `getStatus()` / `activate()` dalam fail itu.

## Dev Panel

- Automatik di `localhost` (cth. preview Acode), atau buka sekali dengan `?dev=1` (`?dev=0` untuk tutup).
- Tekan logo **KETICK** 5 kali dalam 2 saat untuk buka panel.

> Sementara aktivasi baru belum siap, pelan disimpan di localStorage. Ia boleh diubah oleh pengguna yang mahir.

## Deploy

Setiap kali deploy, naikkan `CACHE_NAME` dalam `sw.js` supaya pengguna menerima versi baru.
