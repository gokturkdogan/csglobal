import { notFound } from "next/navigation";
import {
  FOREIGN_CONSULTANCY_LOCALES,
  isForeignConsultancyLocale,
  type ForeignConsultancyLocale,
} from "@/lib/i18n/foreign-consultancy/locales";

/**
 * Dil, cookie yerine route parametresinden okunur.
 *
 * Kullanıcının gördüğü URL değişmez (/yabanci-danismanlik/...). next.config.ts içindeki
 * rewrite, `fc_locale` cookie'sine göre isteği dahili `/fc-i18n/{locale}/...` rotasına yönlendirir.
 * Böylece her dil sürümü statik/ISR olarak CDN'de cache'lenir; eskiden cookies() okunduğu için
 * bu sayfalar her istekte sunucuda render ediliyordu (Vercel function + DB maliyeti).
 */
export async function getForeignConsultancyLocale(
  params: Promise<{ locale: string }>,
): Promise<ForeignConsultancyLocale> {
  const { locale } = await params;
  if (!isForeignConsultancyLocale(locale)) notFound();
  return locale;
}

export function generateForeignConsultancyLocaleParams() {
  return FOREIGN_CONSULTANCY_LOCALES.map((locale) => ({ locale }));
}
