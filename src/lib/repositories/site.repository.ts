import { prisma } from "@/lib/prisma";
import { publicQuery } from "@/lib/cache/public-cache";

export const findSitePageBySlug = publicQuery("findSitePageBySlug", ["sitePages"], async (slug: string) => {
  return prisma.sitePage.findFirst({
    where: { slug, isActive: true },
  });
});

export const findSitePageRecordBySlug = publicQuery("findSitePageRecordBySlug", ["sitePages"], async (slug: string) => {
  return prisma.sitePage.findFirst({
    where: { slug },
  });
});

export async function findSiteSettings() {
  return prisma.siteSetting.findMany();
}
