import { cache } from "react";
import { revalidatePath, revalidateTag, unstable_cache } from "next/cache";
import { Prisma } from "@/generated/prisma/client";

/**
 * Public site verisi için ortak cache katmanı.
 *
 * Neon ücretsiz planında asıl darboğaz "network transfer" (DB → uygulama veri çıkışı).
 * Public sorgular Next Data Cache'te tutulur; DB'ye yalnızca:
 *   - admin bir kayıt değiştirdiğinde (revalidatePublicSite), veya
 *   - PUBLIC_DATA_REVALIDATE_SECONDS dolduğunda (güvenlik ağı)
 * gidilir.
 *
 * Not: unstable_cache yalnızca Next runtime içinde çalışır; tsx ile çalışan
 * prisma/ scriptlerinden bu modülü kullanan repository fonksiyonlarını çağırmayın.
 */

export const PUBLIC_CONTENT_TAG = "public-content";

/** Veri cache'i için zaman bazlı güvenlik ağı (1 gün). Asıl tazeleme admin kayıtlarında yapılır. */
const PUBLIC_DATA_REVALIDATE_SECONDS = 86400;

const DATE_MARKER = "__$date";
const DECIMAL_MARKER = "__$decimal";

/**
 * unstable_cache sonucu JSON olarak saklar; Date → string, Decimal → string olur.
 * Prisma sonuçlarının tipini korumak için bu türleri işaretleyip geri dönüştürüyoruz.
 */
function encode(value: unknown): string | undefined {
  return JSON.stringify(value, function (this: Record<string, unknown>, key, current) {
    const raw = this[key];
    if (raw instanceof Date) return { [DATE_MARKER]: raw.toISOString() };
    if (Prisma.Decimal.isDecimal(raw)) return { [DECIMAL_MARKER]: raw.toString() };
    return current;
  });
}

function decode<T>(serialized: string | undefined): T {
  if (serialized === undefined) return undefined as T;
  return JSON.parse(serialized, (_key, value) => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      if (DATE_MARKER in value) return new Date(value[DATE_MARKER] as string);
      if (DECIMAL_MARKER in value) return new Prisma.Decimal(value[DECIMAL_MARKER] as string);
    }
    return value;
  }) as T;
}

/**
 * Public okuma sorgusunu hem istek içi (React cache) hem istekler arası (Next Data Cache)
 * cache'ler. Hatalar cache'lenmez; çağıran taraf fallback'ini kendisi uygular.
 *
 * Argümanlar JSON-serileştirilebilir olmalı (cache anahtarı `JSON.stringify(args)` ile üretilir).
 * Binary (Bytes) alan döndüren sorguları sarmalamayın.
 *
 * `force-dynamic` sayfalarda (admin paneli) Next bu cache'i otomatik atlar, admin her zaman taze veri görür.
 */
export function publicQuery<A extends unknown[], R>(
  name: string,
  query: (...args: A) => Promise<R>,
): (...args: A) => Promise<R> {
  const cached = unstable_cache(
    async (...args: A) => encode(await query(...args)),
    ["public-query", name],
    { tags: [PUBLIC_CONTENT_TAG], revalidate: PUBLIC_DATA_REVALIDATE_SECONDS },
  );
  return cache(async (...args: A) => decode<R>(await cached(...args)));
}

/**
 * Admin tarafında herhangi bir içerik değiştiğinde çağrılır: tüm public veri cache'ini
 * ve tüm sayfaları (ISR) geçersiz kılar. Yenileme lazy'dir — sayfa bir sonraki ziyarette üretilir,
 * dolayısıyla toplu bir DB yükü oluşturmaz.
 *
 * Server Action ve Route Handler içinde çağrılabilir.
 */
export function revalidatePublicSite() {
  revalidateTag(PUBLIC_CONTENT_TAG, { expire: 0 });
  revalidatePath("/", "layout");
}
