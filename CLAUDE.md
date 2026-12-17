# Garda Terakhir — panduan untuk Claude Code

**Garda Terakhir** (nama final; working title di PRD: "Zombie Gate Runner") adalah game hyper-casual **runner shooter 3D** (mobile portrait 9:16, juga browser desktop). Pemain hanya
menggeser pasukan kiri-kanan; senjata menembak otomatis; keputusan utama = **gerbang mana yang
dilewati** dan **target mana yang ditembak**. 1 level = 45–90 detik, diakhiri boss.

Spesifikasi lengkap: [`docs/PRD.md`](docs/PRD.md). Selalu baca bagian PRD yang relevan sebelum
mengerjakan milestone. Semua angka di PRD adalah titik awal tuning.

## Bahasa

- Bicara dengan user dalam **Bahasa Indonesia**.
- Kode, identifier, nama file, dan komentar kode dalam **English**.

## Perintah

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Dev server Vite di http://localhost:5173 (juga terbuka di LAN untuk tes di HP) |
| `npm test` | Vitest (logika murni di `tests/`) |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run check` | typecheck + lint + test — **wajib lolos sebelum milestone dianggap selesai** |
| `npm run build` | Build produksi ke `dist/` |
| `npm run clean` | Hapus `dist/`, `coverage/` dan cache Vite |
| `npx vercel deploy --prod --yes` | Deploy web ke https://garda-terakhir.vercel.app (proyek Vercel `garda-terakhir`, akun avrohandri; konfigurasi `vercel.json`) |
| `npm run android:sync` | Build + salin ke proyek Android (`android/`, Capacitor) |
| `npm run android:apk` | Sync + `gradlew assembleDebug` → `android/app/build/outputs/apk/debug/app-debug.apk` (butuh JDK 21 + Android SDK) |
| `npm run android:open` | Buka proyek Android di Android Studio |

`?quality=0..3` mengunci level grafis (tes). Mode debug: buka `?debug` di URL (otomatis aktif di `npm run dev`). Menampilkan FPS, draw call,
segitiga, dan panel lil-gui untuk tuning runtime.

## Stack

TypeScript (strict) · Vite · Three.js · Vitest · ESLint · lil-gui (debug) · localStorage.
Pasca-MVP: Capacitor untuk Android/iOS. Tanpa physics engine — tabrakan lingkaran/AABB di bidang XZ.

## Aturan arsitektur (wajib)

1. **Logika terpisah dari render.** State game = objek data biasa. `src/logic/` berisi fungsi murni
   **tanpa import `three`** dan semuanya dites. Three.js hanya menggambar state (`src/render/`).
2. **Fixed timestep 60 Hz** (`core/FixedTimestep`); render mengikuti `requestAnimationFrame` dan
   menginterpolasi dengan `alpha`.
3. **Urutan sistem per tick:** Input → Squad → LevelRunner → Targeting → Weapon → Projectile →
   Enemy → Gate → Barrel → Collision → Effects → UI. Lapisan output tidak pernah mengubah state.
4. **Tidak ada alokasi di loop.** Pakai object pool (peluru, zombie, angka damage, partikel) dan
   objek sementara yang dipakai ulang (`Vector3` scratch, dsb).
5. **InstancedMesh** untuk Walker, Runner, prajurit, peluru. Brute/boss boleh mesh biasa.
6. **Spatial hash grid** (sel 2 m) untuk target terdekat & tabrakan — jangan loop semua-ke-semua.
7. **Data-driven.** Angka balancing ada di `src/data/*.json` (`tuning.json`, nanti `weapons.json`,
   `enemies.json`, `levels/level_XX.json`). Jangan hardcode angka balancing di kode.
8. **State machine game:** `Menu → Playing → BossFight → Win | Lose → Menu`
   (Win/Lose juga boleh langsung ke `Playing` untuk Next/Retry).

## Konvensi dunia

- Satuan: meter dan detik. Sumbu: **+X kanan, +Y atas, −Z ke depan** (arah lari).
- Pasukan diam di `z = 0`. Dunia bergerak ke arah kamera (**+Z**) dengan `scrollSpeed`.
  `state.distance` = jarak total yang sudah ditempuh.
- Jalan lebar 9 m (`|x| ≤ 4.5`), 3 lajur logis di x = −3, 0, +3; pasukan tidak snap ke lajur.
- Pasukan: `state.squadCount` = N logis (maks 200), digambar maks 60 prajurit (`logic/formation.ts`,
  slot hex terurut dari tengah, jadi prajurit lama tidak bergeser saat N berubah). `squadTargetX` digeser
  input, `squadX` mengejar dengan lerp 12/detik, keduanya di-clamp agar seluruh formasi tetap di jalan.
- Debug GUI (folder Squad): slider N 1–200 dan tombol +5 / −3 / ×2 / ÷2 untuk menguji.
- Combat: tiap prajurit terlihat menembak sendiri (`fireRate`, timer di-stagger), target = zombie
  terdekat dalam jangkauan & kerucut ±25°, tembakan hampir lurus (10% homing, lihat catatan di bawah), hit pakai swept
  segment-vs-circle lewat `SpatialGrid`. N > 60 → damage tiap peluru ×N/60. Zombie bergerak
  `scrollSpeed + speed`. Kontak = zombie mati & N −`contactDamage`; N = 0 → fase `Lose`.
- Simulasi tidak memanggil render: ia mendorong event (`ZombieKilled`, `ZombieContact`,
  `BulletHit`, `GatePassed`, `RewardGiven`, `BarrelDestroyed`, `BarrelCrashed`, `BossAttack`, `BossKilled`) ke `game.events`.
- Gerbang (`logic/gateMath.ts`, `systems/GateSystem.ts`): spec `{kind: 'squad'|'power', op, value}`;
  `op` squad = `add` (nilai negatif = −n) / `mul` / `div`, power = `dmg` (persen) / `rate` (pengali).
  Diterapkan sekali saat pusat pasukan melewati bidang gerbang; pasangan ikut hilang (pair dibelah di
  x = 0). **Keputusan user: gerbang TIDAK bisa ditembak** (menggantikan PRD 4.3) — peluru menembus,
  gerbang bukan target. Jangan menambahkan kembali gerbang yang bisa ditembak.
- Barrel (`entities/Barrels.ts`, `systems/BarrelSystem.ts`, `data/barrels.json`): `kind` = `barrel`
  (Weapon/Recruit/Power, 1 hadiah) / `stack` (Reward Stack, 2–3 hadiah di 66/33/0% HP) / `barricade`
  (rintangan, 0 hadiah). Hadiah `{type: 'weapon', id} | {type: 'soldiers', value} | {type: 'power',
  op: 'dmg'|'rate', value}` (`logic/rewards.ts`). Senjata tidak pernah turun tier: hadiah senjata
  yang tidak lebih kuat → +10% damage. Barrel utuh yang menabrak pasukan → pecah tanpa hadiah, N −2.
  Warna baju sorjan pasukan ikut tier senjata (toska → kuning → ungu). Target = zombie, barrel, atau boss terdekat.
- Event simulasi dibaca semua view lalu dihapus sekali oleh `GameView.render` (`game.events.clear()`).
- **Level** (`data/levels/level_XX.json`, skema zod di `level/schema.ts`): daftar segmen terurut `z`, diakhiri satu
  `bossArena`. `LevelRunner` memunculkan zombie lebih lambat dari objek diam supaya semua tiba di pasukan tepat di `z`.
  `toughness` = pengali HP per horde. Kecepatan jalan **selalu** lewat `game.scrollSpeed` (0 di luar fase `Playing`).
- **Musuh = hantu nusantara** (keputusan user; id di `enemies.json`, model di `render/ghosts.ts`): `pocong` (melompat,
  musuh dasar), `kuntilanak` (melayang cepat), `tuyul` (kecil, sangat cepat, HP rendah, datang bergerombol),
  `banaspati` (tengkorak api melayang, kontak −2), `genderuwo` (raksasa berbulu, HP 200, kontak −3, kebal knockback),
  `babi` = **Babi Ngepet** (ditambah Des 2026, user: "tambah 1 hantu mitologi Indonesia"; babi hutan hitam jelmaan
  pesugihan: bulu kasar, mata merah, taring) — **menyeruduk lurus tanpa berbelok** (`seekSpeed` 0, kecepatan 6,
  kontak −2, kebal knockback, gerak `gallop`), jadi harus dihindari atau ditembak; datang berbaris di satu lajur.
  Di kode simulasi namanya tetap "zombie" (pool `Zombies`, event `ZombieKilled`).
- **Balancing level pakai bot** (`tests/helpers/bot.ts`, `playLevel(level, {wrongPairs, skipBarrels})`). Tes di
  `tests/level/levels.test.ts` menjamin: permainan baik menang **tetapi tidak mudah** (boss bertahan > 10 detik dan
  sempat memukul), level 1–2: satu gerbang salah tetap sampai ke boss dengan ≥ 3 prajurit, selalu salah = kalah, dan
  diam di tempat menang dari paling banyak satu posisi. Ubah angka level → jalankan tes ini.
- **Rebalance Des 2026 (user: "damage awal terlalu besar, player OP dari awal")**: sebelumnya bot tidak pernah
  kehilangan prajurit dan musuh mati di jarak maksimum (~22 m). Pistol 10 → 7, SMG 8 → 6 damage, HP barrel ×0,72,
  gerbang merugikan di level 1–3 diperhalus. `toughness` tiap horde mengikuti DPS pasukan saat horde itu tiba,
  dikalikan satu faktor per level yang dicari bot supaya musuh mati rata-rata ±15–20 m dan level tetap lolos tes.
- **6 level (Des 2026, user: "buat levelnya 6 saja")**: hadiah/gerbang/barrel & panjang diambil dari level lama
  1, 3, 5, 7, 9, 10 (300 … 600 m), kesulitan naik merata. Hantu baru per level: L1 pocong/tuyul/kuntilanak, L2 +babi
  ngepet, L3 +banaspati, L4+ +genderuwo (setelah 35% level). Hantu L1 185 … L6 934. Save lama (unlock/bintang level
  7–10) dirapikan saat start (`fitSaveToLevels`). Bot penguji menghindari babi ngepet dan memilih sisi kosong saat
  menghindari barrel.
- **Rebalance kedua & ketiga Des 2026 (user: "musuh terlalu sedikit/kosong, buat bervariasi dan susah dari awal —
  itu hook-nya"; "power-up awal terlalu banyak, setiap power-up harus dihalangi musuh")**: semua horde disusun ulang
  jadi **arus gelombang padat** (hantu pertama di 10 m, jeda maks 20 m, tiap ±10–14 m satu gelombang) dengan pola
  bervariasi: rombongan tuyul di satu sisi, dinding pocong lebar, kuntilanak dari dua sisi, campuran pocong + tuyul,
  barisan babi ngepet, banaspati, genderuwo + kawalan pocong (jenis per level: lihat "6 level"); serbuan tuyul di 55%
  dan dinding pocong + kuntilanak sebelum boss. Jenis hantu L1 = 3, L2 = 4, L3 = 5, L4+ = 6 (dikunci tes). Kepadatan
  naik bertahap di 45% awal level. Pasukan mulai **2 penjaga**; gerbang `add` sebelum 100 m maks +4; L1 punya barrel
  SMG. **Setiap gerbang/barrel menguntungkan dijaga horde yang tiba 7 m sebelumnya** di sisi yang layak diambil.
  Aturan "satu gerbang salah tetap sampai boss dengan ≥ 3" kini hanya L1–2 (mulai L3 salah pilih bisa fatal).
  **Kalibrasi:** `npm run levels:calibrate` (opsional `LEVELS=2,5`, `TRACE=1`) = `tests/tools/calibrate.levels.ts`:
  kecilkan horde yang mustahil ditembak habis (min 2, genderuwo min 1), tipiskan semua horde bila hantu ber-HP minimum pun sudah terlalu
  dekat (batas = jumlah tembakan, bukan HP), cari `toughness` (∝ DPS saat horde tiba) supaya rata-rata hantu mati
  ±15 m, HP boss supaya bertahan 12–18 detik, lalu cek aturan tes bot; menulis ulang JSON level. Jalankan setelah
  mengubah susunan level.
- **Gerombolan 3× (Des 2026, user: "musuh terlalu sedikit, pasukan OP — tambah jumlah seperti iklan Last Z")**:
  peluru yang membunuh **meneruskan sisa damage** ke hantu berikutnya (`tuning.combat.overkillCarry`, tidak memakai
  `pierce`; peluru lanjut dari posisi hantu yang mati) — jadi gerombolan padat ber-HP rendah bisa disapu, bukan
  dibatasi jumlah tembakan. Horde diperbesar ×3 (L1–3), ×2,6 (L4), ×1,8 setelah gerbang pertama (L5, boss −5/pukulan
  butuh pasukan cukup), ×2,3 (L6), baris lebih lebar (`perRow` ×1,5), lalu dikalibrasi ulang (`KILL_TARGET` 12).
  Total hantu L1–6 = 555 / 1041 / 1308 / 1086 / 959 / 1338 (dikunci tes); puncak ±175–300 hantu sekaligus,
  `maxZombies` 450. Gerombolan sebelum gerbang pertama tetap kecil: 2 penjaga dengan tembakan hampir lurus tak bisa
  menjangkau ujung baris yang lebar.
- **Boss** (`systems/BossSystem.ts`, angka di `enemies.json`): jalan berhenti, boss menyerbu lalu mendekat (1,6 m/detik)
  dan memukul tiap 1,5 detik; level 6 *enrage* di HP < 30%. **Boss berganti tiap level** (`enemies.bosses`,
  `bossIndexForLevel`): Pocong Raksasa (L1, −2/pukulan), Kuntilanak Raksasa (L2, −3), Tuyul Raksasa (L3, −3),
  Banaspati Raksasa (L4, −4), Babi Ngepet Raksasa (L5, −5), Genderuwo Raksasa (L6, −6) = model hantu yang sama
  diperbesar (`render/BossView.ts`).
  Mati → sisa hantu ikut mati, bintang & koin, fase `Win`.
- URL: tanpa parameter → menu utama. `?level=N` melewati menu langsung ke level N (untuk tes, tanpa cek unlock),
  `?sandbox` = spawn acak tanpa akhir (`tuning.sandbox`).
- **Meta & save (M6):** `src/App.ts` memegang loop luar (menu → level → hasil → menu) dan semua layar HTML di `ui/`.
  Save = `save/SaveData.ts` (skema zod, fungsi murni: `applyRunResult`, `buyUpgrade`) + `save/SaveManager.ts`
  (localStorage key `garda-terakhir.save`; storage rusak/penuh tetap aman). Koin disimpan saat run berakhir, **menang
  atau kalah**; keluar lewat menu jeda = koin run itu hangus. **Koin dikurangi (Des 2026, user: "dapat koin lebih
  sedikit")**: per hantu pecahan (pocong/kuntilanak ¼, tuyul ⅛, babi/banaspati ½, genderuwo 2; nilai biner pas supaya
  jumlahnya tidak melenceng), boss 30 + 15/bintang (`enemies.json` `coin`/`starCoin`); koin di jalan muncul tiap
  pecahan genap 1. Menang L1 ±110 koin (dulu ±585). Upgrade (`logic/upgrades.ts`, angka di `data/meta.json`):
  biaya `round(50 × 1,35^lvl)`, maks lvl 20, diterapkan lewat `game.bonus` saat run dimulai. Level dikalibrasi tanpa
  upgrade, jadi upgrade murni mempermudah.
- Jeda: tombol di HUD, Esc/P, dan otomatis saat tab/app disembunyikan.
- **UI lobby (Des 2026, user: "jangan flat / jangan kaku seperti buatan AI")**: gaya **stiker** khas game mobile —
  warna rata + garis tinta tebal (`--ink`) + bayangan keras tanpa blur, tekstur garis miring **parang** (`--parang`)
  menggantikan gradien glossy, kilau kecil di pojok tombol, panel indigo berjahit putus-putus, sedikit miring
  (jangan semua lurus simetris). Font **Lilita One** (OFL, `@fontsource/lilita-one`), teks bergaris tepi
  (`--outline`). Ikon = SVG inline buatan sendiri (`ui/icons.ts`). Potret dirender sekali dari model 3D
  (`render/portraits.ts`, 512 px, outline sendiri). **Menu = lobby** (`ui/MainMenu.ts`): kartu pemain (avatar + pangkat per wilayah
  Hansip→Pahlawan + bar bintang), koin, gerigi; logo GARDA emas + pita merah TERAKHIR; penjaga di podium dengan
  siluet hantu mengintai dalam **formasi 4 slot** (2 baris mengapit penjaga, belakang lebih kecil/gelap, ukuran sesuai
  tinggi asli, menghadap penjaga; isi slot diacak tiap menu dibuka, boss di poster tidak ikut; banaspati tetap menyala); poster boss wilayah berikutnya; bar bawah Upgrade (titik merah bila ada upgrade terbeli) ·
  **tombol play tanpa tulisan** (ikon ▶ + pelat "Level N", keputusan user) · Peta. **Pilih Level**
  (`ui/LevelSelect.ts`): peta jalan berkelok per wilayah (1 wilayah = 1 level = 1 boss), node belah ketupat (emas selesai,
  toska aktif + pin penjaga, abu bergembok), ketuk → kartu level. Ukuran pakai `cqw/cqh` (`#game` = container).
  Referensi gaya (Birdie Queue dll.) hanya untuk kualitas, jangan tiru karakter/logo/layout spesifik.
- **Angka di dunia 3D (Des 2026)** memakai gaya stiker yang sama lewat `render/canvasText.ts` (`stickerText`,
  `GAME_FONT` = Lilita One): angka damage (atlas di `Effects`, kuning → oranye ≥ 50 → merah ≥ 150, meletup lalu
  melayang menyebar, makin besar bila jauh dari kamera), label gerbang (putih + cincin biru/merah + garis tinta),
  HP barrel dan nama hadiah. Label jumlah pasukan (`ui/SquadLabel.ts`) = lencana kepala berblangkon + angka;
  bertambah → hijau + pop "+N", berkurang → merah + goyang + "−N" (perubahan < 0,6 detik digabung).
- **Petunjuk & umpan balik (Des 2026):** `render/ChargeWarning.ts` = jalur merah bergaris panah di lajur babi ngepet
  yang akan menyeruduk; dengusan saat serudukan pertama mendekat & pekik saat mati (`Feedback`/`AudioManager`);
  `ui/BossIntro.ts` = pita merah berpotret + nama boss + "−N penjaga" ±2,6 detik saat boss muncul; kartu level memberi
  jumlah hantu di jalan dan lencana "Baru!" + tips untuk hantu yang pertama muncul di level itu (`ENEMY_TIPS`); layar hasil menampilkan hantu
  dibasmi (`state.kills`) dan penjaga selamat / pasukan terbanyak. Acak hantu lobby = `logic/lineup.ts` (dites).
- **Game feel (M7):** `render/Effects.ts` = partikel + koin + angka damage (2 draw call, pool tetap, dibatasi 40
  angka/detik). Kilatan moncong senjata di `SquadView.updateFlashes` (dibaca dari `game.cooldowns`, tanpa event).
  Shake (berbasis trauma, `logic/feel.ts`) dan slow-motion 0,3 detik saat boss mati ada di `GameView`; shake
  dikecilkan bila `prefers-reduced-motion`. Kilat putih kena tembak 0,05 detik.
- **Game feel tahap 2 (Des 2026, user: "lebih satisfying", referensi 2 short iklan runner-shooter — hanya rasa, bukan
  tampilan)**: tracer = **laser kuning neon** (user: "seperti laser kuning neon agak tebal, samakan dengan video";
  `BulletView`: pita silang lebar 0,42 m, cahaya aditif kuning dengan inti putih-kuning — user memilih versi
  tipis bercahaya ini; versi kuning pekat *normal blending* 0,46 m ditolak karena terlalu tebal —, ekor menyambung hampir ke peluru sebelumnya = jarak tembak − 0,9 m, dibatasi 3,5–12 m (`logic/tracer.ts`, dites), jadi
  tiap penjaga tampak menembakkan aliran laser; sama untuk semua senjata); kill = "poof" (kilat putih + serpihan + roh melayang naik, `Effects.poof`, maks 36/detik,
  sisanya versi ringan); hantu kena tembak penyok sesaat (`ZombieView`, 0,12 detik); cincin kejut di tanah
  (`Effects.ring`: gerbang, barrel pecah, pukulan & kematian boss); garis cahaya = `GlowSprites` yang bisa memanjang
  (`add(..., height)`); **rekrutan baru** → cincin emas + garis cahaya + penjaga baru melompat masuk & berkilau emas;
  **naik senjata** → dua cincin + mahkota garis cahaya + semua penjaga berkilau (`GameView.celebrate`, dibaca dari
  state, bukan event); pasukan **condong** saat digeser & **terdorong** tiap menembak; percikan api di moncong senjata
  (`Effects.muzzle`, maks 70/detik); kamera **punch** (zoom-in FOV sesaat) di gerbang/barrel/boss; koin HUD meloncat
  tiap bertambah. SFX: kill = "pop" yang **naik nada selama kombo** (`AudioManager.kill(step)`, langkah dari `nextCombo` di `logic/feel.ts`, jeda < 0,45 detik,
  tangga nada musik), chime rekrut, power-up saat naik senjata, "ting" koin, whoosh gerbang, ledakan kematian boss,
  barrel pecah + gemerincing.
- **Audio (M7):** suara tembakan = **MP3 milik user** di `src/assets/sfx/{pistol,smg,rifle,shotgun,minigun}.mp3`
  (lisensinya tanggung jawab user), dipotong & dinormalisasi saat dimuat (`SAMPLES` di `audio/AudioManager.ts`; synth
  dipakai sampai file selesai dimuat). Suara lain tetap disintesis Web Audio. Mulai setelah ketukan/tombol pertama.
  Hujan **tanpa suara rintik** (keputusan user); hanya guntur. Maks 8 suara tembakan bersamaan (`VoiceLimiter`). Tembakan dibaca dari
  `state.shots` (terlalu banyak untuk event queue). Musik = dua loop bernuansa gamelan (`audio/music.ts`).
  `audio/Feedback.ts` mengubah event jadi suara + getar, dan **harus jalan sebelum `GameView.render`** (yang
  menghapus event). Event `GatePassed.a` = +1 menguntungkan / −1 merugikan.
- **Arah visual (identitas sendiri, jangan kembali ke tampilan iklan referensi):** jalan layang beton di atas kampung
  terendam saat sore, **penjaga kampung Jawa** (keputusan user: corak Indonesia) — blangkon batik dengan mondolan,
  baju sorjan lurik berwarna tier (toska → kuning → ungu), stagen + timang, kain samping batik parang, celana komprang
  hitam, selop, keris terselip di punggung. Corak lurik & batik digambar prosedural di shader (`render/batik.ts`,
  atribut `motif` per vertex, tanpa tekstur/UV). drum desa, gerobak karung, barikade karung
  pasir, hantu nusantara (pocong putih, kuntilanak berambut hitam, genderuwo gelap, tuyul, banaspati api).
  Semua warna di `render/palette.ts`.
- **Grafis:** bayangan matahari sungguhan (PCF — three.js sudah menghapus PCF soft, shadow map 2048, 1024 di HP; zombie tidak memberi bayangan di HP),
  Neutral tone mapping, langit shader + bukit & awan jauh, air banjir realistis (`createWater` di `render/environment.ts`:
  shader fragmen di bidang datar — gelombang & riak di world space, Fresnel ke pantulan langit, jalur kilau matahari,
  bayangan jalan layang, cincin rintik saat hujan), aspal bertekstur canvas yang
  teksturnya digeser mengikuti jalan. Karakter dibuat dari kapsul/elipsoid/lathe (`render/geometry.ts`) dengan kaki
  instanced terpisah yang melangkah. Proporsi realistis (±1,8 m), penjaga dalam pose membidik. Anggaran: penjaga
  ±1200 segitiga, hantu ±700; cek `?debug` saat menambah detail.
- **Gaya kartun (Des 2026, user: "lebih kartunis, untuk remaja & anak-anak, tambah outline")** — `render/toon.ts`:
  semua karakter, props, boss, jalan layang & gerbang pakai `toonMaterial` (`MeshToonMaterial` + ramp 3 tingkat
  bersama, bukan PBR) dan **outline tinta** `--ink` lewat *inverted hull* (`addOutline`/`outlineAll`: salinan mesh
  bernormal halus, sisi belakang, didorong keluar; versi instanced berbagi `instanceMatrix` dengan sumbernya, jadi
  hanya +1 draw call per mesh). Tebal ±4–5 cm di jarak kamera 18 m dan menebal bila jauh supaya lebar garis di layar
  tetap. Api (banaspati) tanpa outline. Tone mapping **Neutral** (ACES memudarkan warna), palet lebih cerah & jenuh
  (langit biru, air toska, beton krem, atap oranye). Biaya: 300 hantu ±290k → ±460k segitiga. **Outline harus konsisten**
  (user: "musuh di level awal belum ada outline-nya, samakan semua"): hantu, pasukan, boss & props semua bergaris di
  kualitas 0–2, hanya kualitas 3 tanpa outline (`setOutlineQuality`); dulu outline gerombolan hilang lebih dulu begitu
  governor turun ke kualitas 1 (sering terjadi saat level baru dimuat).
  Cahaya berpendar (kilatan, kepala tracer, percikan, kilat benturan, bola api) lewat `render/GlowSprites.ts`
  (billboard aditif, tanpa post-processing supaya ringan di HP). Angka damage pada target yang sama digabung.
- **Sinematik & cuaca:** matahari sore rendah di **depan-kiri** (pasukan dan zombie tersorot dari belakang, bayangan
  panjang ke arah kamera) + cahaya isi biru dari belakang kamera, vignette CSS di `#ui-root::before`.
  `render/Weather.ts` (murni kosmetik, tidak menyentuh simulasi): debu melayang; **langit jadi malam saat boss battle**
  (keputusan user: mulai di 95% progres, ±3,5 detik; langit ungu-hitam, bulan merah darah di posisi matahari, cahaya bulan
  dingin, lampu jalan menyala, kembali sore ±5 detik setelah boss); dan hujan sebagai **event acak 15% per run** (kapan
  saja, mulai detik 10–45, lama 25–40 detik, tidak pernah dua run berturut-turut). Hujan **bertahap** (jangan instan):
  mendung ±10 detik, gerimis mulai di 30% lalu deras, reda ±18 detik (rintik berhenti dulu, cahaya kembali terakhir),
  aspal mengering perlahan. `Environment.setMood(wet, flash, night)` mencampur sore/malam × kering/hujan. Efek: cahaya gelap, kabut rapat, lampu menyala, percikan, petir
  hanya saat deras, suara hujan & guntur. `Environment.setMood(wet, flash)` mengatur semua lerp-nya.
  Debug GUI: World → rain (random/on/off).
- Tembakan **hampir lurus, 10% homing** (keputusan user): bidikan hanya berbelok `aimAssist` 0,1 dari lurus ke depan
  menuju titik temu dengan target (lead), sebaran ±1,5°, lalu peluru berbelok sangat pelan (`homingDegPerSec` 9 = 10%
  dari 90 awal). Posisi pasukan menentukan apa yang kena. Peluru keluar dari ujung laras. Ekor tracer dipotong sejauh jarak tempuh
  (`Bullets.age`) supaya tidak menjorok ke belakang penembak.
- Referensi visual dari user (screenshot iklan Last Z) hanya dipakai untuk **tingkat kualitas**, bukan untuk ditiru:
  jangan pakai seragam biru berompi, tong kayu berkartu senjata, potret rekrutan, atau jembatan di atas laut.
- **Performa (M8):** anggaran PRD 7 diukur dengan skenario terburuk (200 prajurit + minigun, 300 hantu campur, hujan):
  ±280k segitiga (maks 291k, batas 300k), ±58 draw call (batas 150), 60 fps; build ±1 MB; muat < 0,3 detik.
  `logic/quality.ts` = governor kualitas otomatis (dites): rata-rata frame > 1/48 detik → turun satu level, naik lagi
  hanya setelah 12 detik mulus, level yang gagal dua kali tidak dicoba lagi. Level 0 penuh, 1 DPR ≤ 1,5 + hantu tanpa
  bayangan, 2 DPR ≤ 1,25 + shadow map 1024, 3 DPR 1 tanpa bayangan (`GameView.applyQuality`). Bayangan prajurit dari
  proxy low-poly tak terlihat (`SquadView.shadowCaster`), bukan model 1200 segitiga. Semua shader dikompilasi saat
  start (`GameView.precompileShaders`) supaya hantu/boss pertama tidak membuat HP tersendat. Cek angka di `?debug`
  (baris `q` = level kualitas).
- **Optimasi tanpa turun kualitas (Des 2026, user: "optimalkan performa tanpa mengurangi kualitas")**: diukur di L6
  (±120 hantu, 120 penjaga): simulasi ±0,1–0,2 ms/frame, jadi bebannya di render. (1) Buffer instanced hanya
  mengunggah bagian yang hidup (`render/instancing.ts` `uploadInstances`, **pakai ini, jangan `needsUpdate = true`**
  untuk buffer instanced): ±31 → ±4,5 MB/detik ke GPU. (2) Langit di *far plane* dan digambar terakhir
  (`renderOrder` 3), air banjir `renderOrder` 2, outline `renderOrder` 1: uji depth melewati piksel yang tertutup
  (kamera gameplay tidak pernah melihat langit, dulu shader langit tetap jalan di seluruh layar); hasil per piksel
  sama (3–5 dari 1,16 juta piksel beda di tepi antialiasing). (3) Slot kolam yang tersembunyi (barrel, gerbang, boss:
  ±360 dari ±440 node) tidak dihitung ulang matriksnya (`render/sceneGraph.ts`): 0,081 → 0,035 ms/frame.
- **Android (Capacitor 9):** `capacitor.config.json` (appId `com.gardaterakhir.game`), proyek di `android/` (portrait
  terkunci, layar penuh, layar tetap menyala, izin VIBRATE di `MainActivity`/`AndroidManifest`). Aset web hasil sync
  (`android/app/src/main/assets/public`) tidak di-commit.
  Toolchain di Mac ini: JDK 21 (`brew openjdk@21`) dan Android SDK (`brew --cask android-commandlinetools`, root
  `/opt/homebrew/share/android-commandlinetools`, platform `android-37.0`, build-tools 37.0.0). Sebelum `npm run android:apk`:
  `export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home`; `android/local.properties` (tidak
  di-commit) berisi `sdk.dir`. Pasang ke HP: `adb install -r android/app/build/outputs/apk/debug/app-debug.apk`.
- Kamera: FOV 50°, 14 m di atas, 12 m di belakang, melihat **7 m** di depan, ikut X pasukan 30%.
  (PRD bagian 6 menulis 10 m, tetapi itu menaruh pasukan di ~17% dari bawah layar; bagian 3
  meminta ~25%. Nilai 7 m memenuhi bagian 3 dan dikunci oleh tes di `tests/logic/camera.test.ts`.)
  FOV vertikal dilebarkan otomatis di layar yang lebih tinggi dari 9:16 agar lebar jalan tetap
  terlihat (`logic/camera.ts`).

## Struktur folder

```
src/
  main.ts        bootstrap + game loop
  App.ts         loop luar: menu, layar, save
  core/          Game (urutan tick), StateMachine, FixedTimestep, SpatialGrid, EventQueue
  systems/       Input, Squad, Spawn (+ sandbox), Targeting, Weapon, Projectile, Enemy, Gate, Barrel
  entities/      pool struct-of-arrays: Zombies, Bullets; Gates & Barrels (objek pra-alokasi)
  logic/         fungsi murni & dites (gateMath, damage, formation, economy, camera, treadmill)
  level/         LevelRunner, skema & pemuat level
  render/        scene, environment, highway, BossView, instancing, portraits (potret UI), asset loader
  ui/            Hud, BossBar, MainMenu, LevelSelect, Upgrade/Settings/Pause/ResultScreen, icons (SVG), debug overlay
  audio/         AudioManager (synth + musik), Feedback (event → suara & getar)
  data/          tuning.json, weapons.json, enemies.json, levels/
  save/          SaveData (skema + aturan), SaveManager (localStorage)
tests/           vitest, cermin struktur src/ (core/, logic/, data/, level/)
```

## Alur kerja per sesi

1. Kerjakan **satu milestone per sesi** (lihat PRD bagian 8). Jangan lanjut sebelum acceptance
   criteria milestone saat ini lolos.
2. Tulis/perbarui unit test untuk setiap logika baru di `src/logic/` atau `src/level/`.
3. Jalankan `npm run check`, lalu cek visual di browser (`npm run dev`, pakai `?debug`).
4. Laporkan acceptance criteria mana yang lolos, dan perbarui tabel status di bawah.

## Status milestone

| # | Milestone | Status |
| --- | --- | --- |
| M0 | Setup proyek: Vite + TS + Three.js, scene jembatan, kamera, CLAUDE.md | ✅ selesai |
| M1 | Kontrol & pasukan: drag/keyboard, formasi hex, label N | ✅ selesai |
| M2 | Tembak & zombie: Pistol, targeting, peluru homing, Walker, tabrakan | ✅ selesai |
| M3 | Gerbang: pair/single, + − × ÷ | ✅ selesai |
| M4 | Barrel & senjata: 5 senjata, 3 jenis barrel, Reward Stack, skin per tier | ✅ selesai |
| M5 | Level & boss: LevelRunner + JSON level (10, sejak Des 2026 jadi 6), boss arena, menang/kalah | ✅ selesai |
| M6 | UI, meta, save | ✅ selesai |
| M7 | Game feel & audio | ✅ selesai |
| M8 | Performa & build mobile | 🟡 performa lolos, APK debug jadi (5 MB); tinggal tes di HP Android |

## Git & GitHub

- Remote: `origin` = https://github.com/Avrohandri/Garda-Terakhir (**publik** sejak Des 2026, user: "buat repo menjadi
  publik"), branch `main`. Jangan commit rahasia (token, `.env`, `android/local.properties`).
- Commit + push setiap milestone selesai agar progres tercatat.
- **Jangan tambahkan baris `Co-Authored-By` (atau atribusi Claude lain) di pesan commit.** Hanya
  pemilik repo yang boleh tampil sebagai kontributor.

## Batas IP (penting)

Gameplay boleh mirip genre runner-shooter di iklan, tetapi **nama, karakter, model, logo, UI, dan
audio harus buatan sendiri** atau aset berlisensi bebas (Kenney, Quaternius, CC0). Jangan pernah
memakai nama, aset, atau UI dari "Last Z" atau game lain.
