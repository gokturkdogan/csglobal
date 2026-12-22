import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { publicQuery } from "@/lib/cache/public-cache";
import {
  defaultSiteSettings,
  type SiteSettingsMap,
  buildWhatsAppUrl,
} from "@/lib/site-settings.shared";

export type { SiteSettingsMap };
export { buildWhatsAppUrl };

/** Hata durumunda cache'e default yazılmaması için sorgu ayrı cache'lenir; fallback dışarıda uygulanır. */
const findSiteSettingRows = publicQuery("site-settings", ["settings"], async () =>
  prisma.siteSetting.findMany({ select: { key: true, value: true } }),
);

export const getSiteSettings = cache(async (): Promise<SiteSettingsMap> => {
  try {
    const rows = await findSiteSettingRows();
    const map = { ...defaultSiteSettings };
    for (const row of rows) {
      const key = row.key as keyof SiteSettingsMap;
      if (key in map) {
        map[key] = row.value;
      }
    }
    return map;
  } catch {
    return defaultSiteSettings;
  }
});
