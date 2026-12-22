import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { publicQuery } from "@/lib/cache/public-cache";
import {
  buildAdminStringSearchWhere,
  normalizeAdminSearchQuery,
} from "@/lib/admin-list-filters";
import { visaProgramPublicDetailSelect } from "@/lib/repositories/public-selects";

const active = { isActive: true };

const programListInclude = {
  country: { select: { name: true, slug: true, itemImage: true, heroImage: true } },
  categoryLinks: { select: { categoryId: true } },
} as const;

/** Path çözümleme için hafif slug kontrolü (tam detay yüklemez). */
export const findVisaProgramSlugExists = publicQuery("findVisaProgramSlugExists", ["visaPrograms"], async (countryId: string, slug: string) => {
  return prisma.visaProgram.findFirst({
    where: { countryId, slug, ...active },
    select: { id: true, slug: true },
  });
});

export const findVisaProgramByCountryAndSlug = publicQuery("findVisaProgramByCountryAndSlug", ["visaPrograms", "countries", "categories", "faqs"], async (countryId: string, slug: string) => {
  return prisma.visaProgram.findFirst({
    where: { countryId, slug, ...active },
    select: visaProgramPublicDetailSelect,
  });
});

export async function findProgramsByCategory(categoryId: string) {
  return prisma.visaProgram.findMany({
    where: {
      ...active,
      OR: [{ categoryId }, { categoryLinks: { some: { categoryId } } }],
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}

export const findProgramsByCountryAndCategory = publicQuery("findProgramsByCountryAndCategory", ["visaPrograms"], async (countryId: string, categoryId: string) => {
  return prisma.visaProgram.findMany({
    where: {
      countryId,
      ...active,
      OR: [{ categoryId }, { categoryLinks: { some: { categoryId } } }],
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      slug: true,
      shortDescription: true,
      processingTime: true,
    },
  });
});

export const findFeaturedPrograms = publicQuery("findFeaturedPrograms", ["visaPrograms", "countries"], async (limit?: number) => {
  return prisma.visaProgram.findMany({
    where: { isFeatured: true, ...active },
    orderBy: { sortOrder: "asc" },
    ...(limit ? { take: limit } : {}),
    select: {
      id: true,
      name: true,
      slug: true,
      shortDescription: true,
      processingTime: true,
      country: { select: { name: true, slug: true, itemImage: true, heroImage: true } },
    },
  });
});

export async function findAllActivePrograms() {
  return prisma.visaProgram.findMany({
    where: active,
    include: { country: { select: { slug: true, isActive: true } } },
  });
}

export const findAllProgramsForListing = publicQuery("findAllProgramsForListing", ["visaPrograms", "countries", "categories"], async () => {
  return prisma.visaProgram.findMany({
    where: {
      ...active,
      country: { isActive: true },
    },
    orderBy: [
      { country: { name: "asc" } },
      { category: { sortOrder: "asc" } },
      { sortOrder: "asc" },
      { name: "asc" },
    ],
    select: {
      id: true,
      name: true,
      slug: true,
      shortDescription: true,
      processingTime: true,
      country: { select: { name: true, slug: true, itemImage: true, heroImage: true } },
      category: { select: { name: true, slug: true } },
    },
  });
});

export async function findLatestPublishedPrograms(limit?: number) {
  return prisma.visaProgram.findMany({
    where: { isActive: true },
    orderBy: [{ publishedAt: "desc" }, { updatedAt: "desc" }],
    take: limit,
    include: {
      country: { select: { name: true, slug: true, itemImage: true, heroImage: true } },
    },
  });
}

export const findPublishedProgramsByCountryId = publicQuery("findPublishedProgramsByCountryId", ["visaPrograms", "countries"], async (countryId: string) => {
  return prisma.visaProgram.findMany({
    where: { isActive: true, countryId },
    orderBy: [{ publishedAt: "desc" }, { updatedAt: "desc" }],
    select: {
      id: true,
      name: true,
      slug: true,
      excerpt: true,
      publishedAt: true,
      country: { select: { name: true } },
    },
  });
});

/** Ülke panelinde kategori altında listelenecek yayınlanmış programlar. */
export const findPanelProgramsByCountry = publicQuery("findPanelProgramsByCountry", ["visaPrograms"], async (countryId: string) => {
  return prisma.visaProgram.findMany({
    where: {
      countryId,
      isActive: true,
      showInCategoryPanel: true,
      OR: [
        { categoryLinks: { some: {} } },
        { categoryId: { not: "" } },
      ],
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      slug: true,
      name: true,
      shortDescription: true,
      processingTime: true,
      categoryId: true,
      categoryLinks: {
        select: { categoryId: true },
      },
    },
  });
});

export async function findAllPublishedProgramsForSitemap() {
  return prisma.visaProgram.findMany({
    where: { isActive: true },
    select: { slug: true, publishedAt: true, country: { select: { slug: true } } },
  });
}

export async function findVisaProgramById(id: string) {
  return prisma.visaProgram.findUnique({
    where: { id },
    include: {
      sections: { orderBy: { sortOrder: "asc" } },
      fees: true,
      faqs: { orderBy: { sortOrder: "asc" } },
      programDocuments: {
        include: { document: true, applicantProfile: true },
        orderBy: { sortOrder: "asc" },
      },
      country: true,
      category: true,
      categoryLinks: { select: { categoryId: true } },
    },
  });
}

export type AdminVisaProgramListFilters = {
  q?: string;
  countryId?: string;
  categoryId?: string;
};

function buildVisaProgramAdminWhere(
  filters?: AdminVisaProgramListFilters,
): Prisma.VisaProgramWhereInput {
  const and: Prisma.VisaProgramWhereInput[] = [];
  const q = normalizeAdminSearchQuery(filters?.q);
  const searchWhere = buildAdminStringSearchWhere(q, ["name", "slug"]);
  if (searchWhere) and.push(searchWhere);

  if (filters?.countryId?.trim()) {
    and.push({ countryId: filters.countryId.trim() });
  }

  if (filters?.categoryId?.trim()) {
    const categoryId = filters.categoryId.trim();
    and.push({
      OR: [{ categoryId }, { categoryLinks: { some: { categoryId } } }],
    });
  }

  if (and.length === 0) return {};
  if (and.length === 1) return and[0];
  return { AND: and };
}

export async function listVisaProgramsForAdmin(
  options?: { skip?: number; take?: number } & AdminVisaProgramListFilters,
) {
  const { skip, take, q, countryId, categoryId } = options ?? {};
  return prisma.visaProgram.findMany({
    where: buildVisaProgramAdminWhere({ q, countryId, categoryId }),
    orderBy: [{ countryId: "asc" }, { sortOrder: "asc" }],
    skip,
    take,
    select: {
      id: true,
      name: true,
      slug: true,
      isActive: true,
      sortOrder: true,
      countryId: true,
      categoryId: true,
      showInCategoryPanel: true,
      country: { select: { name: true, slug: true, itemImage: true, heroImage: true } },
      category: { select: { name: true } },
      categoryLinks: { select: { categoryId: true } },
    },
  });
}

export async function countVisaProgramsForAdmin(filters?: AdminVisaProgramListFilters) {
  return prisma.visaProgram.count({
    where: buildVisaProgramAdminWhere(filters),
  });
}

export async function listCategoriesForVisaProgramAdmin() {
  return prisma.category.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      isActive: true,
    },
  });
}
