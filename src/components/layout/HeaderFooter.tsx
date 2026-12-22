import Link from "@/components/ui/IntentLink";
import type { SiteSettingsMap } from "@/lib/site-settings.shared";
import { buildWhatsAppUrl } from "@/lib/site-settings.shared";
import { siteImages } from "@/lib/media";
import { SiteImage } from "@/components/ui/SiteImage";
import { WhatsAppIcon, whatsappButtonClass } from "@/components/ui/WhatsAppIcon";
import { LegalDisclaimer } from "@/components/layout/LegalDisclaimer";
import { FixedAboutSection } from "@/components/layout/FixedAboutSection";
import { GeneralInfoNotice } from "@/components/layout/GeneralInfoNotice";
import { CurrentYear } from "@/components/layout/CurrentYear";
import { VIZE_CONSULTANCY_LIST_PATH } from "@/lib/paths";
import type { FixedAboutContent } from "@/lib/fixed-about";

const navItems = [
  { href: "/yabanci-danismanlik", label: "Yabancı Danışmanlık" },
  { href: VIZE_CONSULTANCY_LIST_PATH, label: "Vize danışmanlık" },
  { href: "/hakkimizda", label: "Hakkımızda" },
  { href: "/bloglar", label: "Bloglar" },
  { href: "/araclar", label: "Araçlar" },
  { href: "/iletisim", label: "İletişim" },
];

export function Header({
  siteName,
  whatsappNumber,
  whatsappMessage,
  logoUrl,
}: Pick<SiteSettingsMap, "siteName" | "whatsappNumber" | "whatsappMessage"> & {
  logoUrl?: string;
}) {
  const whatsappUrl = buildWhatsAppUrl(whatsappNumber, whatsappMessage);
  const trimmedLogo = logoUrl?.trim();
  const logo =
    trimmedLogo && !trimmedLogo.includes("lheader-logo.jpg")
      ? trimmedLogo
      : siteImages.headerLogo;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white">
      <div className="site-container flex items-center justify-between gap-4 py-3">
        <Link href="/" className="flex shrink-0 cursor-pointer items-center" aria-label={siteName}>
          <SiteImage
            src={logo}
            alt={siteName}
            width={440}
            height={124}
            sizes="(max-width: 768px) 180px, 220px"
            className="h-10 w-auto max-w-[180px] object-contain md:h-12 md:max-w-[220px]"
          />
        </Link>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Ana menü">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="cursor-pointer rounded-md px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 hover:text-csg-blue"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2 sm:flex">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={whatsappButtonClass}
          >
            <WhatsAppIcon className="h-4 w-4 shrink-0" />
            WhatsApp
          </a>
          <Link
            href="/iletisim"
            className="cursor-pointer rounded-md bg-csg-red px-4 py-2 text-sm font-semibold text-white transition hover:bg-csg-red-dark"
          >
            Danışmanlık Al
          </Link>
        </div>

        <details className="relative lg:hidden">
          <summary className="list-none cursor-pointer rounded-md border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700">
            Menü
          </summary>
          <nav className="absolute right-0 mt-2 w-52 rounded-lg border border-slate-200 bg-white py-2 shadow-lg">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="block cursor-pointer px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </details>
      </div>
    </header>
  );
}

export function Footer({
  siteName,
  contactPhone,
  contactEmail,
  fixedAbout,
}: Pick<SiteSettingsMap, "siteName" | "contactPhone" | "contactEmail"> & {
  fixedAbout: FixedAboutContent;
}) {
  return (
    <footer className="border-t border-slate-200 bg-slate-50">
      <div className="site-container grid gap-10 py-14 md:grid-cols-3">
        <div>
          <p className="text-base font-semibold text-slate-900">{siteName}</p>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Vize, oturum, çalışma izni ve vatandaşlık süreçleriniz için kurumsal danışmanlık.
          </p>
        </div>
        <div>
          <p className="text-sm font-semibold text-slate-900">Bağlantılar</p>
          <ul className="mt-3 space-y-2 text-sm text-slate-600">
            <li>
              <Link href={VIZE_CONSULTANCY_LIST_PATH} className="cursor-pointer hover:text-csg-blue">
                Vize danışmanlık
              </Link>
            </li>
            <li><Link href="/hizmetlerimiz" className="cursor-pointer hover:text-csg-blue">Vize Programları</Link></li>
            <li><Link href="/yabanci-danismanlik" className="cursor-pointer hover:text-csg-blue">Yabancı Danışmanlık</Link></li>
            <li><Link href="/araclar" className="cursor-pointer hover:text-csg-blue">Araçlar</Link></li>
            <li><Link href="/hakkimizda" className="cursor-pointer hover:text-csg-blue">Hakkımızda</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold text-slate-900">İletişim</p>
          <ul className="mt-3 space-y-2 text-sm text-slate-600">
            {contactPhone && (
              <li>
                <a href={`tel:${contactPhone.replace(/\s/g, "")}`} className="cursor-pointer hover:text-csg-blue">
                  {contactPhone}
                </a>
              </li>
            )}
            {contactEmail && (
              <li>
                <a href={`mailto:${contactEmail}`} className="cursor-pointer hover:text-csg-blue">
                  {contactEmail}
                </a>
              </li>
            )}
          </ul>
        </div>
      </div>
      <FixedAboutSection content={fixedAbout} />
      <GeneralInfoNotice />
      <LegalDisclaimer />
      <div className="border-t border-slate-200 bg-slate-50 py-6 text-center text-xs text-slate-500">
        © <CurrentYear /> {siteName}
      </div>
    </footer>
  );
}
