# Garda Terakhir

Game *runner shooter* 3D untuk HP (portrait 9:16) dan browser. Kamu memimpin regu **penjaga kampung Jawa**
(blangkon, sorjan lurik, kain batik) yang berjaga di jalan layang di atas kampung banjir, menahan serbuan
**hantu nusantara** sampai bertemu hantu raksasa di ujung jalan.

Main langsung di browser: **https://garda-terakhir.vercel.app**

## Cara main

- **Geser kiri–kanan** (sentuh/drag, atau tombol panah / A–D) untuk menggerakkan regu. Senjata menembak sendiri.
- **Pilih gerbang**: biru menambah penjaga atau kekuatan, merah mengurangi. Setiap hadiah dijaga gerombolan hantu.
- **Tembak barrel** untuk senjata baru (Pistol → SMG → Rifle → Shotgun → Minigun), penjaga tambahan, atau power-up.
- **Sapu gerombolan**: peluru yang membunuh meneruskan sisa damage ke hantu di belakangnya, jadi barisan padat bisa
  ditembus sekaligus. Tiap level berisi ratusan sampai seribu lebih hantu.
- **Kalahkan boss** di akhir tiap level. Koin dipakai untuk upgrade permanen di menu.
- Jeda: tombol di HUD, Esc atau P.

## Hantu

| Hantu | Perilaku |
| --- | --- |
| Pocong | Melompat pelan, musuh dasar |
| Kuntilanak | Melayang cepat, datang dari dua sisi |
| Tuyul | Kecil, sangat cepat, bergerombol |
| Babi Ngepet | Menyeruduk lurus di satu lajur, tidak berbelok: hindari atau tembak |
| Banaspati | Tengkorak api, kontak −2 penjaga |
| Genderuwo | Raksasa berbulu, HP besar, kontak −3 |

Enam level, tiap level memperkenalkan hantu baru dan punya boss raksasa sendiri: Pocong, Kuntilanak, Tuyul,
Banaspati, Babi Ngepet, dan Genderuwo (mengamuk).

## Pengembangan

Stack: TypeScript · Vite · Three.js · Vitest · Capacitor (Android).
Riwayat perubahan ada di [`CHANGELOG.md`](CHANGELOG.md).

```bash
npm install
npm run dev          # http://localhost:5173 (?debug untuk panel debug, ?level=N untuk langsung ke level N)
npm run check        # typecheck + lint + test
npm run build        # build produksi ke dist/
npm run levels:calibrate   # setel ulang HP hantu & boss dengan bot penguji
npm run android:apk  # APK debug (butuh JDK 21 + Android SDK)
```

Arsitektur, aturan kode, dan catatan desain ada di [`CLAUDE.md`](CLAUDE.md); spesifikasi awal di
[`docs/PRD.md`](docs/PRD.md).

## Aset

Semua model, ikon, dan UI dibuat sendiri secara prosedural (tanpa file 3D). Font
[Lilita One](https://fonts.google.com/specimen/Lilita+One) berlisensi SIL OFL. Suara tembakan memakai file MP3
milik pemilik proyek; suara lain disintesis dengan Web Audio.
