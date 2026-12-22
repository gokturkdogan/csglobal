import { Header, Footer } from "@/components/layout/HeaderFooter";
import { SiteContentProtection } from "@/components/layout/SiteContentProtection";
import { SiteCopyAttribution } from "@/components/layout/SiteCopyAttribution";
import { FloatingPhone, FloatingWhatsApp } from "@/components/domain/ContactCTA";
import { getSiteSettings } from "@/lib/settings";
import { resolveFixedAbout } from "@/lib/fixed-about";

/**
 * ISR: sayfalar süresiz cache'lenir, zaman bazlı yeniden üretim yok.
 * Tazeleme yalnızca admin kayıtlarında revalidatePublicSite(...kapsamlar) ile yapılır ve yalnızca
 * değişen veriyi kullanan sayfaları etkiler (bkz. src/lib/cache/public-cache.ts).
 * Eskiden 60 sn, sonra 1 gündü: botlar gün boyu sayfa gezdikçe süresi dolan sayfalar tek tek
 * yeniden üretiliyor, hem Vercel function hem Neon compute kotasını tüketiyordu.
 */
export const revalidate = false;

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
