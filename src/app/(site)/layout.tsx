import { Header, Footer } from "@/components/layout/HeaderFooter";
import { SiteContentProtection } from "@/components/layout/SiteContentProtection";
import { SiteCopyAttribution } from "@/components/layout/SiteCopyAttribution";
import { FloatingPhone, FloatingWhatsApp } from "@/components/domain/ContactCTA";
import { getSiteSettings } from "@/lib/settings";
import { resolveFixedAbout } from "@/lib/fixed-about";

/**
 * ISR güvenlik ağı: sayfalar en geç günde bir yeniden üretilir.
 * Asıl tazeleme admin kayıtlarında revalidatePublicSite() ile anında yapılır
 * (bkz. src/lib/cache/public-cache.ts). Eskiden 60 sn idi; botlar/ziyaretçiler her dakika
 * sayfaları yeniden ürettirip Neon network transfer kotasını tüketiyordu.
 */
export const revalidate = 86400;

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSiteSettings();

  return (
    <>
      <SiteContentProtection />
      <SiteCopyAttribution />
      <Header
        siteName={settings.siteName}
        whatsappNumber={settings.whatsappNumber}
        whatsappMessage={settings.whatsappMessage}
        logoUrl={settings.headerLogoUrl}
      />
      <main className="min-h-[60vh]">{children}</main>
      <Footer
        siteName={settings.siteName}
        contactPhone={settings.contactPhone}
        contactEmail={settings.contactEmail}
        fixedAbout={resolveFixedAbout(settings)}
      />
      <FloatingPhone settings={settings} />
      <FloatingWhatsApp settings={settings} />
    </>
  );
}
