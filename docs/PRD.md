# PRD — Zombie Gate Runner (Last Z-style)

Dec 2, 2026 · @Faisol

## 1. Ringkasan & visi produk

Zombie Gate Runner adalah game *hyper-casual runner shooter* 3D: pemain hanya menggeser pasukan ke kiri-kanan, senjata menembak otomatis, dan keputusan utamanya adalah **gerbang mana yang dilewati** dan **target mana yang ditembak**. Satu level berdurasi 45–90 detik dan berakhir dengan boss.

**Fantasi pemain:** mulai dari 1 orang dengan pistol, lalu tumbuh menjadi pasukan puluhan orang bersenjata minigun yang menyapu gerombolan zombie di jembatan.

**Pilar desain**

1. **Satu jari, keputusan cepat.** Input hanya geser horizontal. Tidak ada tombol tembak, lompat, atau skill aktif.
2. **Matematika yang terasa.** Setiap gerbang (+, −, ×, ÷) langsung terlihat pengaruhnya pada jumlah pasukan dan kekuatan tembak.
3. **Risiko vs hadiah.** Menembak barrel atau gerbang negatif berarti tidak menembak zombie. Posisi pasukan menentukan apa yang kena peluru.
4. **Kekacauan yang terbaca.** Banyak zombie dan peluru di layar, tetapi angka, warna merah/biru, dan ikon hadiah tetap jelas.

**Target**

| Aspek | Keputusan |
| --- | --- |
| Platform utama | Mobile portrait 9:16 (Android/iOS), dimainkan juga di browser desktop |
| Kontrol | Drag/swipe horizontal; keyboard A/D atau panah untuk desktop |
| Sesi | 1 level = 45–90 detik; 1 sesi main = 5–10 menit |
| Monetisasi (pasca-MVP) | Rewarded ads (×3 koin, revive), interstitial antar level |
| Ruang lingkup MVP | 10 level, 5 senjata, 4 jenis zombie, 1 boss, upgrade meta sederhana |

**Di luar cakupan MVP:** base building, PvP, aliansi, gacha hero, dan elemen strategi 4X dari Last Z versi penuh. Game ini hanya mengambil mode *runner shooter* yang tampil di iklannya.

## 2. Analisis referensi

Kedua video menunjukkan satu loop yang sama: pasukan kecil maju di jembatan, gerbang dan target ber-HP datang dari depan, dan pemain memilih jalur. Video "Level 13" adalah pondasi struktur level; video "survival shooter" menunjukkan pertumbuhan pasukan dan boss.

| Observasi dari video / screenshot | Keputusan untuk game kita |
| --- | --- |
| Gerbang berpasangan merah (−8, −5, −12, ÷2) dan biru (+5, +10, ×3) melintang selebar jalan | Gate pair kiri/kanan, merah = negatif, biru = positif. Operasi: +, −, ×, ÷ |
| Angka gerbang merah naik saat ditembak (contoh −11 terkena peluru) | Setiap gerbang punya HP kecil; tiap X damage menaikkan nilainya +1. Gerbang −5 bisa "dicuci" jadi +3 jika ditembak cukup lama |
| Barrel dan tumpukan ban dengan angka HP (9, 22, 86, 141, 734) dan ikon senjata di atasnya | Barrel = target hadiah. HP habis → hadiah di atasnya diberikan (senjata, prajurit, atau buff) |
| Peti merah bertingkat berisi turret, tank, dan pesawat dengan HP 202 yang terus turun | Reward Stack: satu target ber-HP besar dengan beberapa hadiah bertingkat. Tiap ambang HP memberi satu hadiah |
| Satu jalur berisi gerombolan zombie rapat, jalur lain berisi peti hadiah | Keputusan jalur: tembak hadiah (risiko zombie lolos) atau bersihkan horde (aman, tanpa hadiah) |
| Peluru melengkung mengejar target terdekat | Auto-aim ringan: tiap prajurit menembak target terdekat di kerucut depan, bukan lurus mati |
| Pasukan berubah warna: biru → krem → hijau tentara | Tier pasukan terlihat dari skin; naik tier saat senjata di-upgrade |
| Formasi rapat, jumlah 1 sampai sekitar 40 prajurit | Formasi grid/hex rapat yang melebar saat pasukan bertambah |
| Boss mutan merah raksasa dengan HP 999 di depan horde | Boss di akhir level dengan HP besar dan bar HP di atas kepala |
| Kamera tinggi di belakang, sudut sekitar 45°, jembatan merah di atas laut | Kamera third-person top-down miring, jalan lurus 3 lajur, setting jembatan |

Yang **tidak** terlihat di video dan menjadi keputusan desain kita sendiri: rumus damage, kecepatan maju, hukuman saat zombie menyentuh pasukan, dan sistem meta antar level. Semua angka di PRD ini adalah titik awal untuk di-tuning.

## 3. Core gameplay loop & kontrol

Pemain hanya mengatur posisi horizontal pasukan; semua tembakan, pergerakan maju, dan efek gerbang terjadi otomatis. Level menang saat boss mati dan kalah saat jumlah prajurit mencapai 0.

&#91;embedded content: core loop · 1 level + loop meta\]

Loop dalam (segmen demi segmen) berlangsung 45–90 detik; loop luar (koin → upgrade → level berikutnya) yang membuat pemain kembali.

**Kontrol**

- **Drag relatif:** pergeseran jari di sumbu X diterjemahkan ke posisi X pasukan (sensitivitas default 1,2). Pasukan tidak "teleport" ke posisi jari.
- **Smoothing:** posisi target di-*lerp* dengan faktor 12/detik agar gerak terasa responsif tapi halus.
- **Batas:** X pasukan di-*clamp* ke lebar jalan dikurangi setengah lebar formasi, jadi prajurit tidak keluar dari jembatan.
- **Desktop:** A/D atau panah kiri/kanan dengan kecepatan 8 m/detik.
- Tidak ada input lain selama level berjalan, kecuali tombol pause.

**Gerak maju**

- Pasukan diam di posisi Z tetap di layar (sekitar 25% dari bawah). Dunia (jalan, gerbang, barrel) bergerak ke arah kamera dengan kecepatan `scrollSpeed` (default 6 m/detik).
- Zombie punya kecepatan sendiri yang ditambahkan ke `scrollSpeed`, sehingga horde terasa menyerbu.
- Saat boss muncul, scroll berhenti (*boss arena*) dan boss berjalan pelan ke arah pasukan.

**Tembakan otomatis**

- Tiap prajurit menembak sesuai `fireRate` senjatanya, tanpa input.
- Target = objek *shootable* terdekat (zombie, barrel, gerbang) di dalam jangkauan `range` dan kerucut ±25° di depan prajurit itu. Tidak ada target → tembak lurus ke depan.
- (Des 2026, keputusan user) Tembakan **hampir lurus (10% homing)**: bidikan hanya berbelok 10% ke arah target dan peluru berbelok maks 9°/detik (10% dari 90°/detik awal yang terasa terlalu "magnet"), dengan sebaran kecil, jadi posisi pasukan menentukan apa yang kena.

**Aturan tabrakan**

| Kejadian | Akibat |
| --- | --- |
| Zombie biasa menyentuh pasukan | Zombie mati, pasukan −1 prajurit (Brute −3, boss −5 per pukulan) |
| Pusat pasukan melewati bidang gerbang | Operasi gerbang diterapkan sekali; gerbang di sisi lain ikut hilang |
| Barrel / Reward Stack yang belum hancur mencapai pasukan | Pecah tanpa hadiah, pasukan −2 prajurit |
| Jumlah prajurit = 0 | Game over, tampil layar kalah + opsi revive (rewarded ad, pasca-MVP) |
| Boss HP = 0 | Menang, tampil layar hasil dengan koin dan bintang |

**Aturan pembulatan matematika:** hasil ÷ dibulatkan ke bawah dengan minimum 1. Hasil − boleh menjadi 0 (langsung kalah). Hasil × dan + dibatasi `maxSoldiers` (default 200 logis).

## 4. Sistem game

Kekuatan tembak total ditentukan oleh empat angka: jumlah prajurit, senjata, pengali damage, dan pengali fire rate. Semua gerbang, barrel, dan upgrade hanya mengubah salah satu dari empat angka ini.

```latex
\text{DPS} = N \times \text{damage} \times \text{fireRate} \times \text{pellets} \times \text{dmgMult} \times \text{rateMult}
```

### 4.1 Pasukan (Squad)

- `N` = jumlah prajurit logis, mulai dari 1 (bisa dinaikkan lewat upgrade meta).
- Formasi hex rapat dengan jarak 0,6 m; lebar formasi tumbuh kira-kira sebanding √N. Saat N berubah, prajurit baru muncul dengan animasi *pop* dan prajurit yang hilang jatuh/memudar.
- Label angka N selalu tampil di atas pasukan.
- **Batas render:** maksimal 60 prajurit terlihat. Jika N > 60, tiap prajurit terlihat mewakili N/60 prajurit (damage dikalikan), agar tetap 60 fps di HP kelas menengah.
- Semua prajurit memakai senjata yang sama. Skin pasukan mengikuti tier senjata (toska → kuning → ungu).

### 4.2 Senjata

Senjata tidak pernah turun tier: hadiah senjata yang lebih lemah dari senjata saat ini diubah menjadi +10% damage.

| Tier | Senjata | Damage | Tembakan/detik | Pellet | Jangkauan (m) | Khusus | DPS per prajurit | Skin |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Pistol | 10 | 2 | 1 | 22 | — | 20 | Biru |
| 2 | SMG | 8 | 5 | 1 | 24 | — | 40 | Biru |
| 3 | Assault Rifle | 15 | 4 | 1 | 28 | Menembus 1 musuh | 60 | Krem |
| 4 | Shotgun | 12 | 1,5 | 5 (sebar 20°) | 18 | Knockback | 90 | Krem |
| 5 | Minigun | 9 | 12 | 1 | 30 | — | 108 | Hijau |
| 6 (pasca-MVP) | Rocket Launcher | 60 | 1 | 1 | 32 | Ledakan radius 2 m | 60 + area | Hijau |

### 4.3 Gerbang matematika (Gate)

- **Gate pair:** dua gerbang berdampingan selebar jalan; pemain harus memilih salah satu. **Single gate:** satu gerbang di satu lajur, lajur lain kosong atau berisi rintangan (seperti −22 di video Level 13).
- **Squad gate** mengubah N: `+n`, `−n`, `×n`, `÷n`.
- **Power gate** (ikon peluru) mengubah kekuatan: `+20% DMG`, `×1.5 RATE`, atau `−20% DMG`.
> **Keputusan desain (Des 2026, menggantikan dua poin di bawah):** gerbang **tidak bisa ditembak**. Peluru menembus gerbang; yang bisa ditembak hanya zombie, barrel, Reward Stack, dan Barikade. Nilai gerbang tetap seperti saat muncul. Alasan: menembak gerbang ×/+ merusak keputusan inti memilih jalur.

- ~~**Gerbang bisa ditembak:**~~ *(dibatalkan, lihat catatan di atas)* gerbang `+`/`−` punya `stepHP` (default 15). Setiap 15 damage, nilainya naik +1, sampai batas `maxValue`. Saat nilai berubah dari negatif ke positif, warna berubah dari merah ke biru dengan efek kilat.
- Gerbang `×` dan `÷` statis, tidak berubah saat ditembak.
- Warna: merah = merugikan, biru = menguntungkan. Angka ditulis besar dengan outline putih agar terbaca dari jauh.

### 4.4 Barrel & Reward Stack

Barrel adalah target ber-HP yang memberi hadiah jika dihancurkan sebelum mencapai pasukan. Hadiah selalu terlihat sebagai ikon di atasnya, jadi pemain tahu apa yang dikejar.

| Jenis | HP (level 1) | Hadiah | Catatan |
| --- | --- | --- | --- |
| Weapon Barrel | 20–150 | Senjata tier tertentu (ikon senjata) | Paling sering muncul |
| Recruit Barrel | 30–100 | +3 sampai +10 prajurit (ikon wajah prajurit) |  |
| Power Barrel | 40–120 | +15% damage atau ×1.2 fire rate |  |
| Reward Stack | 150–800 | 2–3 hadiah bertingkat, satu tiap ambang HP (66%, 33%, 0%) | Dari video: tumpukan turret, tank, pesawat |
| Barikade (rintangan) | 50–700 | Tidak ada / senjata kecil | Menghalangi lajur; harus dihancurkan atau dihindari |

Pasca-MVP, Reward Stack dapat memberi **unit pendukung** seperti di video: Turret (menembak otomatis 10 detik), Tank (peluru besar 8 detik), Airstrike (pesawat membom satu lajur).

### 4.5 Zombie & boss

HP semua musuh dikalikan `1 + 0,15 × (level − 1)`.

| Jenis | HP | Kecepatan (m/detik, di atas scroll) | Damage kontak | Catatan |
| --- | --- | --- | --- | --- |
| Walker | 20 | 1,5 | −1 prajurit | Paling umum, muncul dalam kelompok |
| Runner | 12 | 4 | −1 prajurit | Muncul mendadak dari kejauhan |
| Brute | 200 | 1 | −3 prajurit | Ukuran 1,8×, kebal knockback |
| Horde Block | 20 per zombie | 1,2 | −1 per zombie | Formasi grid rapat 6×10 sampai 8×30 zombie, seperti di video |
| Buto Rawa | 999 | 0,8 | −5 per pukulan tiap 1,5 detik | Bar HP besar, muncul di akhir level |

Zombie mati memunculkan koin kecil (1 koin, Brute 10, boss 100) dan efek jatuh/larut yang singkat.

**Perubahan Des 2026 (keputusan user):** musuh diganti **hantu nusantara** supaya bervariasi: Walker → **Pocong**, Runner → **Kuntilanak**, Brute → **Genderuwo**, ditambah **Tuyul** (HP 7, kecepatan 5, bergerombol) dan **Banaspati** (HP 40, kecepatan 2,5, kontak −2). Boss Buto Rawa diganti **lima hantu raksasa yang berganti tiap 2 level**: Pocong (L1–2), Kuntilanak (L3–4), Tuyul (L5–6), Banaspati (L7–8), Genderuwo (L9–10); pukulan −2/−3/−4/−5/−6 prajurit, kecepatan boss 1,6 m/detik. Langit menjadi malam selama boss battle. Pistol 7 dan SMG 6 damage (awal game terasa terlalu mudah). Angka HP di tabel di bawah sudah tidak berlaku; lihat `src/data/levels/`.

**Perubahan Des 2026 (kedua):** game dipangkas jadi **6 level** dan ditambah hantu keenam, **Babi Ngepet** (menyeruduk lurus, kontak −2, kebal knockback). Boss kini **berganti tiap level**: Pocong (L1), Kuntilanak (L2), Tuyul (L3), Banaspati (L4), Babi Ngepet (L5), Genderuwo (L6, *enrage*); pukulan −2/−3/−3/−4/−5/−6 prajurit.

### 4.6 Ekonomi & meta (MVP sederhana)

- Koin dari kill + bonus akhir level: `100 × bintang` (sejak Des 2026: pecahan koin per hantu, boss 30, `15 × bintang`; angka di `src/data/enemies.json`). Bintang: 1 = menang, 2 = sisa prajurit ≥ 50% dari puncak, 3 = ≥ 80%.
- Upgrade permanen di menu utama, biaya `50 × 1,35^lvl`: **Prajurit awal** (+1), **Damage dasar** (+5%), **Fire rate** (+5%).
- Senjata awal tetap Pistol; senjata lebih kuat hanya didapat di dalam level supaya keputusan barrel tetap penting.
- (M6) Biaya dibulatkan, level upgrade maksimal 20. Koin run tetap disimpan walau kalah; keluar dari menu jeda membuang koin run itu.

## 5. Desain level & progresi

Setiap level adalah jalan lurus 300–600 m yang disusun dari **segmen** data-driven, diakhiri boss arena. Satu elemen baru diperkenalkan per level sampai level 10 (sejak Des 2026: 6 level, hantu baru di L1–L4, lihat `CLAUDE.md`), lalu level berikutnya mengombinasikan elemen dengan angka lebih berat.

**Aturan ruang**

- Lebar jalan 9 m. Untuk penempatan objek dipakai 3 lajur logis di x = −3, 0, +3 m, tetapi pasukan bergerak bebas (tidak *snap* ke lajur).
- Jarak minimal antar segmen 20 m (sekitar 3 detik) agar pemain sempat bereaksi.
- Pola ritme: tekanan → keputusan → jeda. Contoh: horde → gate pair → barrel → jeda singkat → horde lebih besar.

**Jenis segmen**

| Segmen | Isi | Panjang (m) |
| --- | --- | --- |
| `horde` | Kelompok zombie (jenis, jumlah, formasi, lajur) | 15–40 |
| `gatePair` | Dua gerbang kiri/kanan (operasi + nilai + shootable) | 5 |
| `singleGate` | Satu gerbang di satu lajur | 5 |
| `barrelRow` | 1–3 barrel berdampingan dengan HP dan hadiah | 5 |
| `splitLane` | Satu sisi Reward Stack, sisi lain horde/gerbang (pola video Level 13) | 40–60 |
| `obstacle` | Barikade yang menghalangi lajur | 5 |
| `breather` | Kosong, tempat koin/efek visual | 10–20 |
| `bossArena` | Scroll berhenti, boss + sisa horde | — |

**Kurva 10 level pertama**

HP boss di-set per level di config (menggantikan rumus skala di 4.5). Targetnya, dengan jalur rata-rata, boss mati dalam 6–12 detik. Angka di tabel dikalibrasi ulang di M5 (Des 2026) dengan bot simulasi; angka awal (999–7.500) membuat boss mati dalam 2–4 detik.

| Level | Panjang (m) | Elemen baru | Gerbang | Barrel | Zombie total | HP boss |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 300 | Gate pair +/−, Walker | 3 | 0 | 40 | 1.000 |
| 2 | 330 | Weapon Barrel (SMG) | 3 | 2 | 55 | 2.900 |
| 3 | 360 | ~~Gerbang bisa ditembak~~ → Recruit Barrel (gerbang tidak bisa ditembak) | 4 | 2 | 70 | 5.800 |
| 4 | 390 | Runner, gerbang × dan ÷ | 4 | 3 | 90 | 9.500 |
| 5 | 420 | Split lane + Reward Stack | 4 | 3 | 110 | 26.800 |
| 6 | 450 | Brute, Recruit Barrel | 5 | 4 | 130 | 35.100 |
| 7 | 480 | Power gate, Power Barrel | 5 | 4 | 150 | 22.500 |
| 8 | 510 | Horde Block besar (8×20) | 5 | 4 | 220 | 52.200 |
| 9 | 540 | Barikade rintangan | 6 | 5 | 250 | 58.400 |
| 10 | 600 | Boss *enrage* (lebih cepat di HP < 30%) | 6 | 5 | 300 | 123.500 |

**Contoh layout Level 5** (posisi Z dari start)

1. **0–30 m:** jeda, pasukan 1 prajurit dengan Pistol.
2. **30 m:** gate pair `+5` | `−3` (shootable).
3. **55–85 m:** horde 12 Walker di tengah.
4. **100 m:** barrel row: SMG (HP 40) di kiri, Recruit +4 (HP 60) di kanan.
5. **130 m:** gate pair `×2` | `−6`.
6. **160–210 m:** split lane: Reward Stack HP 400 (SMG → +6 prajurit → Assault Rifle) di kiri, horde block 6×8 + single gate `−10` di kanan.
7. **230 m:** gate pair `+8` | `÷2`.
8. **255–300 m:** horde 20 Walker + 6 Runner.
9. **320 m:** barrel row: Shotgun (HP 120).
10. **345 m:** gate pair `×3` | `+10`.
11. **370–400 m:** horde 25 Walker.
12. **420 m:** boss arena, Buto Rawa.

**Uji kelayakan level:** setiap level harus bisa dimenangkan dengan jalur "cukup baik" (bukan hanya jalur sempurna). Level 1–3 harus tetap bisa dimenangkan walau pemain memilih 1 gerbang merah.

## 6. UI/UX, kamera, art, audio & game feel

Tampilan harus terbaca dalam sepersekian detik: angka besar, warna merah/biru tegas, dan HUD minimal. Prototipe boleh memakai bentuk primitif (kapsul, silinder) sebelum aset 3D masuk.

**Layar**

| Layar | Isi |
| --- | --- |
| Menu utama | Tombol Play besar, nomor level, koin, tombol Upgrade, Settings |
| HUD in-game | Progress bar level di atas, koin, tombol pause; angka N di atas pasukan; bar HP boss saat boss muncul |
| Upgrade | 3 kartu upgrade (Prajurit awal, Damage, Fire rate) dengan level dan biaya |
| Menang | Bintang 1–3, koin didapat, tombol Next (pasca-MVP: tombol ×3 koin via iklan) |
| Kalah | Progress tercapai (%), tombol Retry (pasca-MVP: Revive via iklan) |
| Settings | Suara, musik, getar |

**Kamera**

- Perspektif FOV 50°, posisi 14 m di atas dan 12 m di belakang pasukan, melihat titik 10 m di depan pasukan.
- Kamera mengikuti X pasukan hanya 30% agar jalan tetap terlihat utuh.
- Camera shake ringan saat melewati gerbang, barrel pecah, dan pukulan boss.

**Art direction**

- Low-poly stylized dengan **identitas sendiri** (M5, tidak meniru iklan referensi): jalan layang beton di atas kampung yang terendam, rumah beratap joglo dan pohon kelapa, cahaya sore.
- Pasukan = penjaga kampung bertopi caping, warna per tier: toska → kuning → ungu. Boss = Buto Rawa, raksasa rawa bertanduk. Barrel = drum desa, Reward Stack = gerobak karung, rintangan = barikade karung pasir.
- Zombie abu-abu/coklat agar kontras dengan pasukan toska/kuning/ungu dan peluru kuning.
- Aset: paket low-poly berlisensi bebas (misalnya Kenney atau Quaternius) dalam format glTF/GLB, animasi lari/tembak/mati.

**Game feel (wajib di MVP)**

- Angka damage kecil melayang saat target kena; flash putih 0,05 detik pada target.
- Angka N di atas pasukan di-*tween* (naik/turun bertahap) dengan efek *punch scale*.
- Gerbang pecah menjadi partikel saat dilewati; barrel meledak dan ikon hadiah terbang ke pasukan.
- Muzzle flash dan tracer peluru kuning.
- Slow-motion 0,3 detik saat boss mati.
- Getar perangkat (vibration API) saat kehilangan prajurit dan saat menang.

**Audio**

- SFX: tembakan per senjata, zombie kena/mati, gerbang positif/negatif, barrel pecah, hadiah, raungan boss, jingle menang/kalah.
- Maksimal 8 suara tembakan bersamaan agar tidak memekakkan.
- 1 musik loop untuk level, 1 untuk menu.
- (M7) Semua suara dan musik disintesis lewat Web Audio di dalam kode (nuansa gamelan, tangga nada mirip slendro), jadi tidak ada file audio berlisensi.

**Aksesibilitas:** gerbang selalu memakai simbol (+, −, ×, ÷), tidak hanya warna, untuk pemain buta warna.

## 7. Spesifikasi teknis untuk Claude Code

Rekomendasi stack: **TypeScript + Vite + Three.js**, karena seluruh game berupa kode teks yang bisa ditulis, dijalankan, dan dites penuh oleh Claude Code tanpa editor visual. Build mobile dibungkus dengan Capacitor setelah MVP stabil di browser.

| Komponen | Pilihan | Alasan |
| --- | --- | --- |
| Bahasa | TypeScript (strict) | Tipe membantu refactor besar oleh AI |
| Bundler / dev server | Vite | Hot reload cepat, setup minimal |
| Rendering 3D | Three.js | Ringan, dokumentasi luas, cocok untuk WebGL mobile |
| Fisika | Tanpa engine; tabrakan lingkaran/AABB di bidang XZ | Semua objek di satu bidang, lebih cepat dan bisa ditebak |
| Tes | Vitest untuk logika murni (matematika gerbang, damage, parser level) | Aturan game bisa diverifikasi tanpa render |
| Tuning | lil-gui (hanya mode debug) | Ubah angka saat runtime |
| Simpan data | localStorage | Koin, upgrade, level tercapai |
| Mobile | Capacitor (Android/iOS), pasca-MVP | Bungkus build web jadi app |

**Prinsip arsitektur**

- **Logika terpisah dari render.** State game (posisi, HP, N) ada di objek data biasa; Three.js hanya menggambar. Fungsi aturan (`applyGate`, `computeDps`) murni dan dites.
- **Fixed timestep 60 Hz** dengan accumulator; render mengikuti `requestAnimationFrame`.
- **Urutan sistem per tick:** Input → Squad (formasi) → LevelRunner (spawn/despawn) → Targeting → Weapon (tembak) → Projectile (gerak, homing, hit) → Enemy (gerak, serang) → Gate → Barrel → Collision → Effects → UI.
- **Spatial hash grid** (sel 2 m) untuk mencari target terdekat dan tabrakan, bukan loop semua-ke-semua.
- **Object pooling** untuk peluru, zombie, angka damage, dan partikel. Tidak ada alokasi objek baru di dalam loop.
- **InstancedMesh** untuk Walker, Runner, prajurit, dan peluru. Brute dan boss memakai skinned mesh biasa.
- **Data-driven:** senjata, musuh, dan level dibaca dari JSON, jadi balancing tidak perlu mengubah kode.
- **LevelRunner** men-spawn segmen saat masuk 60 m di depan pasukan dan menghapusnya 10 m di belakang kamera.
- **State machine game:** `Menu → Playing → BossFight → Win | Lose → Menu`.

&#91;embedded content: arsitektur · data, 10 sistem logika, output\]

Urutan 1–10 dijalankan setiap tick; lapisan output tidak pernah mengubah state, sehingga logika bisa dites tanpa membuka browser.

**Struktur folder**

```
garda-terakhir/
  index.html
  package.json
  vite.config.ts
  CLAUDE.md                 # ringkasan PRD + aturan kode untuk Claude Code
  src/
    main.ts                 # bootstrap, game loop
    core/                   # Game, StateMachine, Time, Pool, SpatialHash, EventBus
    systems/                # InputSystem, SquadSystem, TargetingSystem, WeaponSystem,
                            # ProjectileSystem, EnemySystem, GateSystem, BarrelSystem,
                            # CollisionSystem, EffectsSystem, CameraSystem
    entities/               # Soldier, Zombie, Boss, Bullet, Gate, Barrel, RewardStack
    logic/                  # gateMath.ts, damage.ts, formation.ts, economy.ts (murni, dites)
    level/                  # LevelRunner.ts, segment builders, level schema (zod)
    render/                 # scene, lights, materials, instancing, assets loader
    ui/                     # HUD, menus, damage numbers (HTML/CSS overlay)
    audio/                  # AudioManager, pembatas suara bersamaan
    data/
      weapons.json
      enemies.json
      tuning.json           # scrollSpeed, maxSoldiers, stepHP, dll.
      levels/level_01.json ... level_10.json
    save/                   # SaveManager (localStorage)
  public/assets/            # models (.glb), textures, sfx, music
  tests/                    # vitest untuk folder logic/ dan level/
```

**Contoh skema level (`level_05.json`, dipotong)**

```json
{
  "id": 5,
  "length": 420,
  "scrollSpeed": 6,
  "startSoldiers": 1,
  "segments": [
    { "z": 30, "type": "gatePair",
      "left":  { "kind": "squad", "op": "add", "value": 5 },
      "right": { "kind": "squad", "op": "add", "value": -3, "shootable": true, "maxValue": 5 } },
    { "z": 55, "type": "horde", "enemy": "walker", "count": 12, "formation": "cluster", "lane": 0 },
    { "z": 100, "type": "barrelRow", "barrels": [
      { "lane": -1, "hp": 40, "reward": { "type": "weapon", "id": "smg" } },
      { "lane": 1,  "hp": 60, "reward": { "type": "soldiers", "value": 4 } } ] },
    { "z": 160, "type": "splitLane", "length": 50,
      "left":  { "type": "rewardStack", "hp": 400,
                 "rewards": [ { "type": "weapon", "id": "smg" }, { "type": "soldiers", "value": 6 }, { "type": "weapon", "id": "rifle" } ] },
      "right": { "type": "horde", "enemy": "walker", "formation": "grid", "rows": 8, "cols": 6 } },
    { "z": 420, "type": "bossArena", "boss": "mutant", "hp": 2800 }
  ]
}
```

**Anggaran performa (target HP Android kelas menengah)**

| Metrik | Batas |
| --- | --- |
| Frame rate | 60 fps stabil, tidak pernah < 45 fps |
| Zombie hidup bersamaan | 300 |
| Peluru hidup bersamaan | 600 |
| Draw call | < 150 |
| Segitiga di layar | < 300.000 |
| Ukuran build awal | < 25 MB |
| Waktu muat level | < 2 detik |

Alternatif jika ingin langsung rilis native: Unity (C#) dengan arsitektur yang sama. Konsekuensinya, setup scene, prefab, dan import aset perlu dikerjakan manual di Unity Editor, sehingga Claude Code tidak bisa menjalankan dan menguji game sendiri.

## 8. Roadmap, acceptance criteria, metrik & risiko

MVP dibangun dalam 9 milestone berurutan. Kerjakan satu milestone per sesi Claude Code, dan jangan lanjut sebelum acceptance criteria-nya lolos.

| # | Milestone | Hasil | Acceptance criteria |
| --- | --- | --- | --- |
| M0 | Setup proyek | Vite + TS + Three.js, scene jembatan, kamera, `CLAUDE.md` | `npm run dev` menampilkan jembatan di 60 fps; `npm test` dan lint lolos |
| M1 | Kontrol & pasukan | Drag/keyboard, formasi hex, label N | N bisa diubah via debug GUI 1→200, formasi tidak keluar jalan, gerak halus |
| M2 | Tembak & zombie | Pistol, targeting, peluru homing, Walker, tabrakan | 50 Walker ditembak dan mati; kontak mengurangi N; tetap 60 fps |
| M3 | Gerbang | Gate pair/single, +−×÷, gerbang bisa ditembak, ganti warna | Unit test `applyGate` untuk semua operasi dan pembulatan; nilai naik +1 per 15 damage |
| M4 | Barrel & senjata | 5 senjata, 3 jenis barrel, Reward Stack, skin per tier | Hadiah diberikan hanya jika HP habis; senjata tidak pernah turun tier |
| M5 | Level & boss | LevelRunner + JSON level 1–10, boss arena, menang/kalah | Level 1–10 bisa dimainkan dari awal sampai layar hasil; level JSON divalidasi skema |
| M6 | UI, meta, save | Menu, HUD, layar hasil, upgrade, localStorage | Koin dan upgrade tersimpan setelah reload; biaya upgrade sesuai rumus |
| M7 | Game feel & audio | Partikel, angka damage, shake, slow-mo, SFX, musik, getar | Semua item "Game feel" di bagian 6 aktif; maks 8 suara tembakan bersamaan |
| M8 | Performa & build mobile | Profiling, pooling final, Capacitor Android | Lolos anggaran performa bagian 7 di HP Android uji; APK terpasang dan jalan |

**Cara memakai PRD ini di Claude Code**

1. Ekspor dokumen ini ke Markdown dan simpan sebagai `docs/PRD.md` di repo.
2. Minta Claude Code membuat `CLAUDE.md` berisi ringkasan aturan game, stack, struktur folder, dan perintah `dev`/`test`.
3. Tiap sesi, beri prompt per milestone, contoh: *"Baca docs/PRD.md bagian 3, 4.3, dan 8. Kerjakan M3. Tulis unit test untuk logic/gateMath.ts, jalankan test, lalu laporkan acceptance criteria mana yang sudah lolos."*
4. Simpan semua angka balancing di `data/*.json` agar tuning tidak memerlukan perubahan kode.

**Metrik keberhasilan (playtest MVP)**

| Metrik | Target |
| --- | --- |
| Penyelesaian level 1 | ≥ 90% pemain |
| Penyelesaian level 5 | ≥ 60% pemain |
| Rata-rata level dimainkan per sesi | ≥ 4 |
| Pemain paham barrel harus ditembak untuk dapat hadiah tanpa diberi tahu (level 2) | ≥ 50% |
| Frame rate di HP uji | ≥ 55 fps rata-rata |
| Retensi D1 (setelah rilis soft launch) | ≥ 35% |

**Risiko & mitigasi**

| Risiko | Dampak | Mitigasi |
| --- | --- | --- |
| Ratusan zombie dan peluru membuat HP lambat | Tinggi | InstancedMesh, pooling, spatial hash, batas render 60 prajurit, uji performa sejak M2 |
| Gerbang × membuat pasukan meledak dan game terlalu mudah | Sedang | `maxSoldiers`, HP musuh naik per level, HP boss per level di config |
| Layar terlalu ramai, angka gerbang tidak terbaca | Sedang | Angka besar ber-outline, zombie warna kusam, batasi partikel |
| Kemiripan dengan Last Z (nama, aset, UI) | Tinggi | Gameplay boleh mirip, tetapi nama, karakter, model, logo, dan UI harus buatan sendiri; jangan pakai aset atau nama Last Z |
| Scope membengkak (base building, hero, PvP) | Sedang | Semua itu di luar MVP (bagian 1); catat sebagai backlog |

**Pertanyaan terbuka**

- [x] Konfirmasi engine: Three.js (web-first).
- [ ] Platform rilis pertama: Android saja, atau Android + iOS.
- [x] Nama final game: **Garda Terakhir**. Gaya art: low-poly cerah seperti video (prototipe primitif dulu).
- [ ] Iklan di MVP atau ditunda sampai soft launch.
