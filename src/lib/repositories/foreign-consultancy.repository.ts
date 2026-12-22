import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { publicQuery } from "@/lib/cache/public-cache";
import type { ForeignConsultancyCategory } from "@/generated/prisma/client";
import {
  buildAdminStringSearchWhere,
  normalizeAdminSearchQuery,
  resolveForeignConsultancyCategoryFilter,
} from "@/lib/admin-list-filters";
import { foreignConsultancySlugToCategory } from "@/lib/foreign-consultancy-categories";
import {
  parseForeignConsultancyTranslationsJson,
  serializeForeignConsultancyTranslations,
  type ForeignConsultancyTranslatableFields,
  type ForeignConsultancyTranslations,
} from "@/lib/i18n/foreign-consultancy/translations";

const active = { isActive: true };

const listSelect = {
  id: true,
  name: true,
  slug: true,
  excerpt: true,
  shortDescription: true,
  processingTime: true,
  category: true,
  sortOrder: true,
  publishedAt: true,
  translationsJson: true,
} as const;

export async function findForeignConsultancyContentById(id: string) {
  return prisma.foreignConsultancyContent.findUnique({ where: { id } });
}

export const findForeignConsultancyContentBySlug = publicQuery("findForeignConsultancyContentBySlug", ["foreignConsultancy"], 
  async (categorySlug: string, slug: string) => {
    const category = foreignConsultancySlugToCategory(categorySlug);
    if (!category) return null;

    return prisma.foreignConsultancyContent.findFirst({
      where: {
        slug,
        category: category as ForeignConsultancyCategory,
        ...active,
      },
    });
  },
);

export type AdminForeignConsultancyListFilters = {
  q?: string;
  fcCategory?: string;
};

function buildForeignConsultancyAdminWhere(
  filters?: AdminForeignConsultancyListFilters,
): Prisma.ForeignConsultancyContentWhereInput {
  const and: Prisma.ForeignConsultancyContentWhereInput[] = [];
  const q = normalizeAdminSearchQuery(filters?.q);
  const searchWhere = buildAdminStringSearchWhere(q, ["name", "slug"]);
  if (searchWhere) and.push(searchWhere);

  const category = resolveForeignConsultancyCategoryFilter(filters?.fcCategory ?? "");
  if (category) {
    and.push({ category });
  }

  if (and.length === 0) return {};
  if (and.length === 1) return and[0];
  return { AND: and };
}

export async function listForeignConsultancyContentsForAdmin(
  options?: { skip?: number; take?: number } & AdminForeignConsultancyListFilters,
) {
  const { skip, take, q, fcCategory } = options ?? {};
  return prisma.foreignConsultancyContent.findMany({
    where: buildForeignConsultancyAdminWhere({ q, fcCategory }),
    orderBy: [{ category: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    skip,
    take,
    select: {
      id: true,
      name: true,
      slug: true,
      category: true,
      isActive: true,
      sortOrder: true,
    },
  });
}

export async function countForeignConsultancyContentsForAdmin(
  filters?: AdminForeignConsultancyListFilters,
) {
  return prisma.foreignConsultancyContent.count({
    where: buildForeignConsultancyAdminWhere(filters),
  });
}

/** Liste/panel kartlarının kullandığı çeviri alanları. */
const LIST_TRANSLATION_FIELDS = ["name", "excerpt", "shortDescription", "processingTime"] as const;

/**
 * `translationsJson` tüm dillerde tam içeriği (bölüm metinleri dahil, kayıt başına 30–130 KB) taşır.
 * Listeler yalnızca başlık/özet çevirisini kullandığı için cache'e kırpılmış hali yazılır:
 * aksi halde liste cache kaydı Next'in 2 MB sınırını aşıp hiç cache'lenmez ve her sayfa
 * üretiminde DB'den MB'larca veri çekilir.
 */
function pickListTranslationsJson(json: string | null): string | null {
  const translations = parseForeignConsultancyTranslationsJson(json);
  const picked: ForeignConsultancyTranslations = {};

  for (const [locale, fields] of Object.entries(translations) as Array<
    [keyof ForeignConsultancyTranslations, ForeignConsultancyTranslatableFields | undefined]
  >) {
    if (!fields) continue;
    const listFields: ForeignConsultancyTranslatableFields = {};
    for (const key of LIST_TRANSLATION_FIELDS) {
      if (fields[key] !== undefined) listFields[key] = fields[key];
    }
    picked[locale] = listFields;
  }

  return serializeForeignConsultancyTranslations(picked);
}

export const findActiveForeignConsultancyContentsByCategorySlug = publicQuery("findActiveForeignConsultancyContentsByCategorySlug", ["foreignConsultancy"], async (
  categorySlug: string,
) => {
  const category = foreignConsultancySlugToCategory(categorySlug);
  if (!category) return [];

  const rows = await prisma.foreignConsultancyContent.findMany({
    where: {
      ...active,
      category: category as ForeignConsultancyCategory,
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: listSelect,
  });

  return rows.map((row) => ({
    ...row,
    translationsJson: pickListTranslationsJson(row.translationsJson),
  }));
});

export async function findForeignConsultancyContentsForSitemap() {
  return prisma.foreignConsultancyContent.findMany({
    where: active,
    select: {
      slug: true,
      category: true,
      updatedAt: true,
    },
    orderBy: { updatedAt: "desc" },
  });
}

export const findForeignConsultancyCategoryPageByCategorySlug = publicQuery("findForeignConsultancyCategoryPageByCategorySlug", ["foreignConsultancy"], 
  async (categorySlug: string) => {
    const category = foreignConsultancySlugToCategory(categorySlug);
    if (!category) return null;

    return prisma.foreignConsultancyCategoryPage.findUnique({
      where: { category: category as ForeignConsultancyCategory },
    });
  },
);

export async function findForeignConsultancyCategoryPageForAdmin(categorySlug: string) {
  const category = foreignConsultancySlugToCategory(categorySlug);
  if (!category) return null;

  return prisma.foreignConsultancyCategoryPage.findUnique({
    where: { category: category as ForeignConsultancyCategory },
  });
}
