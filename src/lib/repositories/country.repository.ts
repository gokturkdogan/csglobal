import { prisma } from "@/lib/prisma";
import { publicQuery } from "@/lib/cache/public-cache";

const activeCountry = { isActive: true };

/**
 * Aktif ülke slug listesi (tek hafif sorgu, cache'li).
 * `[countrySlug]` rotası bilinmeyen tüm üst seviye URL'leri yakaladığı için (bot taramaları,
 * /wp-login.php vb.) slug önce bu listeden kontrol edilir; geçersizse DB'ye hiç gidilmez.
 */
const findActiveCountrySlugs = publicQuery("active-country-slugs", ["countries"], async () => {
  const rows = await prisma.country.findMany({
    where: activeCountry,
    select: { slug: true },
  });
  return rows.map((row) => row.slug);
});

export async function isActiveCountrySlug(slug: string): Promise<boolean> {
  const slugs = await findActiveCountrySlugs();
  return slugs.includes(slug);
}

export const findActiveCountries = publicQuery("active-countries", ["countries", "visaPrograms"], async () => {
  const countries = await prisma.country.findMany({
    where: activeCountry,
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      slug: true,
      shortDescription: true,
      flag: true,
      itemImage: true,
    },
  });

  if (countries.length === 0) return [];

  const counts = await prisma.visaProgram.groupBy({
    by: ["countryId"],
    where: {
      isActive: true,
      countryId: { in: countries.map((country) => country.id) },
    },
    _count: { _all: true },
  });
  const countMap = new Map(counts.map((row) => [row.countryId, row._count._all]));

  return countries.map((country) => ({
    ...country,
    visaPrograms: Array.from({ length: countMap.get(country.id) ?? 0 }, (_, index) => ({
      id: `${country.id}-${index}`,
    })),
  }));
});

/** Program/kategori sayfaları için hafif ülke kaydı (büyük metin/JSON kolonları çekilmez). */
export const findCountryBySlug = publicQuery("country-by-slug", ["countries"], async (slug: string) => {
  if (!(await isActiveCountrySlug(slug))) return null;
  return prisma.country.findFirst({
    where: { slug, ...activeCountry },
    select: {
      id: true,
      name: true,
      slug: true,
      flag: true,
      heroImage: true,
      itemImage: true,
      shortDescription: true,
    },
  });
});

/** Ülke detay sayfası: ülkeye özel SSS dahil */
export const findCountryPageBySlug = publicQuery("country-page-by-slug", ["countries", "faqs"], async (slug: string) => {
  if (!(await isActiveCountrySlug(slug))) return null;
  return prisma.country.findFirst({
    where: { slug, ...activeCountry },
    include: {
      faqs: {
        where: {
          isActive: true,
          visaProgramId: null,
          categoryId: null,
        },
        orderBy: { sortOrder: "asc" },
        take: 5,
        select: { id: true, question: true, answer: true },
      },
    },
  });
});

export async function findCountryById(id: string) {
  return prisma.country.findUnique({
    where: { id },
    include: {
      faqs: {
        where: { visaProgramId: null, categoryId: null },
        orderBy: { sortOrder: "asc" },
        take: 5,
      },
    },
  });
}

export async function countActiveCountries() {
  return prisma.country.count({ where: activeCountry });
}
