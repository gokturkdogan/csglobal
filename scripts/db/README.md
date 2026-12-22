# Veritabanı snapshot / geri yükleme

Canlı veritabanının **birebir** kopyasını (şema, veri, `_prisma_migrations` geçmişi, sequence değerleri) tek bir SQL dosyasına alır ve herhangi bir boş PostgreSQL veritabanına (yeni Neon projesi, Supabase, RDS, lokal Postgres…) geri yükler.

## Neden `prisma migrate deploy` yetmiyor?

`prisma/migrations` bir başlangıç (init) migration'ı içermiyor. İlk migration (`20250814120000_…`) zaten var olan `services` / `articles` tablolarını değiştiriyor. DB ilk kurulumda `db push` ile oluşturulmuş. Bu yüzden boş bir DB'de `migrate deploy` hata verir. Ayrıca canlı DB, `schema.prisma`'dan farklı olabilir: rename'lerden kalan eski constraint adları ve `db push` ile eklenmiş kolonlar gibi. Snapshot bu yüzden şemayı `schema.prisma`'dan değil **canlı DB'den** okur.

## 1. Snapshot al

```bash
npm run db:snapshot                       # .env içindeki DATABASE_URL
npm run db:snapshot -- --url "postgresql://..." --out ./yedek-klasoru
```

Kaynak DB'ye yalnızca okuma yapar (tek `REPEATABLE READ READ ONLY` transaction = tutarlı anlık görüntü). Neon pooler adresi verilirse otomatik olarak direct endpoint kullanılır.

Çıktı: `prisma/snapshots/<tarih_saat>/`

| Dosya | İçerik |
|---|---|
| `dump.sql` | Şema + veri + sequence'ler; tek transaction, saf SQL (psql dışında da çalışır) |
| `schema.sql` | Yalnızca şema (Prisma'nın canlı DB'den ürettiği DDL), okumak/karşılaştırmak için |
| `manifest.json` | Tablo başına satır sayısı + checksum, migration listesi, PG sürümü, schema.prisma ile fark (drift) |

> `prisma/snapshots/` git'e girmez (`.gitignore`), çünkü `users` tablosundaki e-postaları ve parola hash'lerini içerir. Snapshot klasörünü güvenli bir yerde sakla (şifreli disk, kasa, özel bucket).

## 2. Yeni veritabanına yükle

Hedef **boş** olmalı. `public` şemasında tablo veya enum varsa script hiçbir şey yapmadan durur; mevcut bir DB'nin üzerine asla yazmaz.

```bash
# en son snapshot'ı yükler ve doğrular
npm run db:restore -- --url "postgresql://YENI_DB_ADRESI"

# belirli bir snapshot
npm run db:restore -- prisma/snapshots/2026-12-22_10-15-00 --url "postgresql://..."
```

`--url` verilmezse `.env` içindeki `DATABASE_URL` kullanılır. Yükleme tek transaction'dır: hata olursa hedef DB hiç değişmez. Bittiğinde her tablo satır sayısı + checksum ile, sequence'ler de son değerleriyle kaynağa karşı doğrulanır.

Node olmayan bir ortamda `psql` ile de yüklenebilir, ardından istenirse doğrulanır:

```bash
psql "postgresql://..." -v ON_ERROR_STOP=1 -f prisma/snapshots/<tarih_saat>/dump.sql
npm run db:restore -- prisma/snapshots/<tarih_saat> --url "postgresql://..." --verify-only
```

## 3. Sonrası

1. `.env` ve Vercel ortam değişkenlerinde `DATABASE_URL`'i yeni DB'ye çevir.
2. `npx prisma migrate status` çalıştır: migration geçmişi de kopyalandığı için "up to date" görünmeli. Sonraki migration'lar normal şekilde `migrate deploy` ile uygulanır.

## Notlar

- **PostgreSQL sürümü:** Hedefin sürümü kaynakla aynı ya da daha yeni olmalı (Neon'da proje oluştururken seçilir). Daha eskiyse restore uyarı verir.
- **Uyarılar:** Prisma şemasına girmeyen nesneler (view, trigger, function, extension, check constraint, RLS) varsa snapshot bunları listeler. Bunların hedefte elle oluşturulması gerekir. Şu an Prisma dışı bir nesne beklenmiyor.
- **Dosyalar:** Görseller Cloudinary'de durur, DB'de yalnızca URL'leri vardır. `site_assets.file_data` içindeki dosyalar ise dump'a dahildir.
