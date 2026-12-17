import { ForeignConsultancyLanguageSwitcher } from "@/components/foreign-consultancy/ForeignConsultancyLanguageSwitcher";
import {
  generateForeignConsultancyLocaleParams,
  getForeignConsultancyLocale,
} from "@/lib/i18n/foreign-consultancy/server";
import { isRtlForeignConsultancyLocale } from "@/lib/i18n/foreign-consultancy/locales";

/** Her dil için ayrı statik sürüm; URL eşlemesi next.config.ts rewrite kurallarında. */
export function generateStaticParams() {
  return generateForeignConsultancyLocaleParams();
}

export default async function ForeignConsultancyLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const locale = await getForeignConsultancyLocale(params);
  const isRtl = isRtlForeignConsultancyLocale(locale);

  return (
    <div dir={isRtl ? "rtl" : "ltr"} lang={locale}>
      <div className="border-b border-slate-200/80 bg-slate-50">
        <div className="site-container py-2.5">
          <ForeignConsultancyLanguageSwitcher locale={locale} />
        </div>
      </div>
      {children}
    </div>
  );
}
