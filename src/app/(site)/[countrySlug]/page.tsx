import { notFound } from "next/navigation";
import { CountryDetailPage } from "@/components/country/CountryDetailPage";
import { findCountryPageBySlug } from "@/lib/repositories/country.repository";
import { loadCountryCategoryPanelData } from "@/lib/country-page/load-category-panel";
import { buildEntityMetadata, buildBreadcrumbJsonLd, buildFaqJsonLd, siteUrl } from "@/lib/services/seo.service";
import { getSiteSettings } from "@/lib/settings";
import { pickCountryDetailPopularCountries } from "@/lib/country-detail-popular";
import { findActiveCountries } from "@/lib/repositories/country.repository";
import { SeoEntityType } from "@/generated/prisma/client";

type Props = { params: Promise<{ countrySlug: string }> };

/** Boş liste: sayfalar ilk ziyarette üretilir ve ISR ile CDN'de cache'lenir (aksi halde her istekte render edilir). */
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Props) {
  const { countrySlug } = await params;
  const country = await findCountryPageBySlug(countrySlug);
  if (!country) return {};

  return buildEntityMetadata({
    entityType: SeoEntityType.COUNTRY,
    entityId: country.id,
    path: `/${countrySlug}`,
    fallbackTitle: `${country.name} Vize ve Göçmenlik`,
    fallbackDescription: country.shortDescription ?? undefined,
  });
}

export default async function CountryPage({ params }: Props) {
  const { countrySlug } = await params;
  const country = await findCountryPageBySlug(countrySlug);
  if (!country) notFound();

  const [settings, countryCatalog] = await Promise.all([
    getSiteSettings(),
    findActiveCountries(),
  ]);
  const popularCountries = pickCountryDetailPopularCountries(
    countryCatalog,
    settings.countryDetailPopularCountrySlugsJson,
    countrySlug,
  );
  const { panelCategories, consulates, documents } = await loadCountryCategoryPanelData(
    country.id,
    countrySlug,
  );
  const programCount = panelCategories.reduce((n, cat) => n + cat.programs.length, 0);
  const categoryCount = panelCategories.length;
  const faqs = country.faqs.map((f) => ({
    question: f.question,
    answer: f.answer,
  }));
  const faqJsonLd = buildFaqJsonLd(faqs);
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Anasayfa", url: `${siteUrl}/` },
    { name: country.name, url: `${siteUrl}/${countrySlug}` },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      {faqJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
        />
      )}
      <CountryDetailPage
        country={{
          id: country.id,
          name: country.name,
          slug: country.slug,
          flag: country.flag,
          heroImage: country.heroImage,
          shortDescription: country.shortDescription,
          visaRegion: country.visaRegion,
          requiresAppointment: country.requiresAppointment,
          averageProcessingTime: country.averageProcessingTime,
          detailParagraph1: country.detailParagraph1,
          detailParagraph2: country.detailParagraph2,
          importantNotesJson: country.importantNotesJson,
          detailSectionsJson: country.detailSectionsJson,
          featureMediaJson: country.featureMediaJson,
          featureImage1: country.featureImage1,
          featureImage1Title: country.featureImage1Title,
          featureImage1Text: country.featureImage1Text,
          featureImage2: country.featureImage2,
          featureImage2Title: country.featureImage2Title,
          featureImage2Text: country.featureImage2Text,
          faqs,
        }}
        settings={settings}
        serviceCount={programCount}
        categoryCount={categoryCount}
        categories={panelCategories}
        consulates={consulates}
        documents={documents}
        popularCountries={popularCountries}
      />
    </>
  );
}
