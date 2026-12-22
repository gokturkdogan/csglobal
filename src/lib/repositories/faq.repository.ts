import { prisma } from "@/lib/prisma";
import { publicQuery } from "@/lib/cache/public-cache";

export const findHomepageFaqs = publicQuery("findHomepageFaqs", ["faqs"], async (limit: number = 6) => {
  return prisma.faq.findMany({
    where: {
      isActive: true,
      countryId: null,
      categoryId: null,
      visaProgramId: null,
    },
    orderBy: { sortOrder: "asc" },
    take: limit,
    select: { id: true, question: true, answer: true },
  });
});
