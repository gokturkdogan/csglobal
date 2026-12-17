import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/services/seo.service";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // /fc-i18n/: Yabancı Danışmanlık dil sürümlerinin dahili rotası (kullanıcı URL'i /yabanci-danismanlik).
      disallow: ["/admin", "/admin/", "/api/", "/asset/", "/fc-i18n/"],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
