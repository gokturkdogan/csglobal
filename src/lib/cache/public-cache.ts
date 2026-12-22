import { cache } from "react";
import { revalidatePath, revalidateTag, unstable_cache } from "next/cache";
import { Prisma } from "@/generated/prisma/client";

/**
 * Public site verisi için ortak cache katmanı.
 *
 * Neon ücretsiz planında iki kota var: compute süresi (CU-saat) ve network transfer.
 * Compute, 5 dk boyunca hiç sorgu gelmezse uyur; dağınık tek tük sorgular onu gün boyu uyanık tutar.
 * Bu yüzden public sorgular Next Data Cache'te SÜRESİZ tutulur ve DB'ye yalnızca:
 *   - admin bir kayıt değiştirdiğinde (revalidatePublicSite, yalnızca ilgili kapsamlar), veya
 *   - admin "Site önbelleğini yenile" dediğinde (tüm kapsamlar)
 * gidilir. Zaman bazlı yenileme yok: botlar gün boyu sayfa gezdikçe süresi dolan kayıtlar
 * DB'yi tek tek uyandırıyordu.
 *
 * DB'yi admin paneli dışından değiştiren işlemler (prisma/ scriptleri, elle SQL) sonrasında
 * admin > Site Ayarları > "Site önbelleğini yenile" kullanılmalıdır.
 *
 * Not: unstable_cache yalnızca Next runtime içinde çalışır; tsx ile çalışan
 * prisma/ scriptlerinden bu modülü kullanan repository fonksiyonlarını çağırmayın.
 */

/** Tüm public sorgularda bulunan ortak etiket: tüm siteyi tek seferde geçersiz kılmak için. */
export const PUBLIC_CONTENT_TAG = "public-content";

/**
 * Tablo bazlı cache kapsamları. Her public sorgu, OKUDUĞU tabloların kapsamlarını taşır;
 * admin işlemleri de YAZDIĞI tabloların kapsamlarını geçersiz kılar.
 * Next bu etiketleri sayfanın ISR kaydına da işler: bir blog kaydı yalnızca blog verisini kullanan
 * sayfaları yeniler, ülke/program sayfalarına dokunmaz.
 */
export const PUBLIC_CACHE_SCOPES = {
  settings: "public:settings",
  sitePages: "public:site-pages",
  countries: "public:countries",
  categories: "public:categories",
  visaPrograms: "public:visa-programs",
  consulates: "public:consulates",
  faqs: "public:faqs",
  blogs: "public:blogs",
  foreignConsultancy: "public:foreign-consultancy",
  immigrationOffices: "public:immigration-offices",
  siteAssets: "public:site-assets",
  seo: "public:seo",
} as const;

export type PublicCacheScope = keyof typeof PUBLIC_CACHE_SCOPES;

/**
 * Cache anahtarı sürümü. Etiket/süre modeli değiştiğinde artırılır; eski kayıtlar
 * (eski etiketlerle yazılmış olanlar) okunmaz, yeni etiketlerle yeniden oluşturulur.
 */
const PUBLIC_QUERY_CACHE_VERSION = "v2";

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
 * `scopes`: sorgunun okuduğu TÜM tablolar (include/select ile çekilen ilişkiler dahil).
 * Eksik kapsam = o tablo değiştiğinde bu sorgu ve onu kullanan sayfalar eski kalır.
 *
 * `force-dynamic` sayfalarda (admin paneli) Next bu cache'i otomatik atlar, admin her zaman taze veri görür.
 */
export function publicQuery<A extends unknown[], R>(
  name: string,
  scopes: readonly PublicCacheScope[],
  query: (...args: A) => Promise<R>,
): (...args: A) => Promise<R> {
  const cached = unstable_cache(
    async (...args: A) => encode(await query(...args)),
    ["public-query", PUBLIC_QUERY_CACHE_VERSION, name],
    {
      tags: [PUBLIC_CONTENT_TAG, ...scopes.map((scope) => PUBLIC_CACHE_SCOPES[scope])],
      revalidate: false,
    },
  );
  return cache(async (...args: A) => decode<R>(await cached(...args)));
}

/**
 * Admin tarafında içerik değiştiğinde çağrılır. Yenileme lazy'dir: sayfa bir sonraki ziyarette
 * üretilir, dolayısıyla toplu bir DB yükü oluşturmaz.
 *
 * - Kapsam verilirse (önerilen): yalnızca o tabloları okuyan cache kayıtları ve sayfalar geçersiz olur.
 *   İşlemin YAZDIĞI tüm tabloları verin (ör. blog + SEO metadata → "blogs", "seo").
 * - Kapsam verilmezse: tüm public veri cache'i ve tüm sayfalar (ISR) geçersiz olur.
 *   Yalnızca elle önbellek yenileme ve neyi değiştirdiği bilinmeyen toplu işlemler için.
 *
 * Server Action ve Route Handler içinde çağrılabilir.
 */
export function revalidatePublicSite(...scopes: PublicCacheScope[]) {
  if (scopes.length === 0) {
    revalidateTag(PUBLIC_CONTENT_TAG, { expire: 0 });
    revalidatePath("/", "layout");
    return;
  }

  for (const scope of new Set(scopes)) {
    revalidateTag(PUBLIC_CACHE_SCOPES[scope], { expire: 0 });
  }
}
