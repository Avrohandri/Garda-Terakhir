# Catatan perubahan

Ringkasan perubahan besar Garda Terakhir (terbaru di atas). Detail desain ada di [`CLAUDE.md`](CLAUDE.md).

## Desember 2026

- **Repo publik** di GitHub.
- **Performa tanpa turun kualitas**: data ke GPU per frame ±7× lebih kecil (hanya instance yang hidup), langit/air/outline
  digambar setelah objek padat supaya piksel tertutup tidak dihitung, slot tersembunyi tidak diperbarui. Gambar identik.
- **Poles tampilan**: bar progres & HP boss bergaya stiker (bar boss bergetar saat mengamuk), tombol jeda & ikon koin
  baru, kilatan moncong senjata & percikan senada laser, koin berkilau, barrel penyok saat ditembak, cincin merah
  saat pasukan terkena, ledakan hantu sesuai ukuran tubuhnya, bintang hasil muncul satu per satu.
- **Gerombolan 3× lebih besar**: peluru yang membunuh meneruskan sisa damage ke hantu di belakangnya; semua level
  dikalibrasi ulang dengan bot (L1 555 … L6 1338 hantu).
- **Laser kuning neon**: tiap penjaga menembakkan aliran laser yang menyambung.
- **Game feel**: hantu meletup "poof", cincin kejut, efek rekrut & naik senjata, pasukan condong & terdorong
  tembakan, zoom kamera di momen besar, koin HUD meloncat.
- **Suara**: "pop" kombo yang naik nada, chime rekrut, power-up, ting koin, whoosh gerbang, ledakan boss.
- **Gaya kartun**: shading bertingkat, outline tinta di semua karakter & props, palet cerah.
- **Koin dikurangi**: pecahan koin per hantu, boss 30 + 15 per bintang.
- **6 level + Babi Ngepet**: boss berganti tiap level, hantu baru diperkenalkan per level.
- **Lobby & UI stiker**: menu lobby, peta level, kartu level dengan lencana "Baru!", angka gaya stiker,
  layar hasil dengan statistik, banner boss.
- **Rebalance**: gelombang hantu padat & bervariasi, setiap hadiah dijaga gerombolan, pasukan mulai 2 penjaga.
