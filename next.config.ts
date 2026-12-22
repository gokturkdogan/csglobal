import type { NextConfig } from "next";
import {
  FOREIGN_CONSULTANCY_DEFAULT_LOCALE,
  FOREIGN_CONSULTANCY_LOCALE_COOKIE,
  FOREIGN_CONSULTANCY_LOCALES,
} from "./src/lib/i18n/foreign-consultancy/locales";

/**
 * Yabancı Danışmanlık dil sürümleri: kullanıcı URL'i (/yabanci-danismanlik/...) aynı kalır,
 * `fc_locale` cookie'sine göre dahili /fc-i18n/{locale}/... rotasına yönlendirilir.
 * Rewrite'lar Vercel'in yönlendirme katmanında çalışır (function çalıştırmaz) ve her dil
 * ayrı bir statik/ISR sayfası olarak CDN'de cache'lenir.
 * Not: beforeFiles kuralları zincirlenir; hedef (/fc-i18n) kaynakla eşleşmediği için döngü oluşmaz.
 */
const FC_PUBLIC_BASE = "/yabanci-danismanlik";
const FC_INTERNAL_BASE = "/fc-i18n";
const fcAlternateLocalePattern = FOREIGN_CONSULTANCY_LOCALES.filter(
  (locale) => locale !== FOREIGN_CONSULTANCY_DEFAULT_LOCALE,
).join("|");
const fcLocaleCookie = {
  type: "cookie" as const,
  key: FOREIGN_CONSULTANCY_LOCALE_COOKIE,
  value: `(?<locale>${fcAlternateLocalePattern})`,
};

const foreignConsultancyRewrites = [
  {
    source: FC_PUBLIC_BASE,
    has: [fcLocaleCookie],
    destination: `${FC_INTERNAL_BASE}/:locale`,
  },
  {
    source: `${FC_PUBLIC_BASE}/:path+`,
    has: [fcLocaleCookie],
    destination: `${FC_INTERNAL_BASE}/:locale/:path+`,
  },
  {
    source: FC_PUBLIC_BASE,
    destination: `${FC_INTERNAL_BASE}/${FOREIGN_CONSULTANCY_DEFAULT_LOCALE}`,
  },
  {
    source: `${FC_PUBLIC_BASE}/:path+`,
    destination: `${FC_INTERNAL_BASE}/${FOREIGN_CONSULTANCY_DEFAULT_LOCALE}/:path+`,
  },
];

/**
 * public/ altındaki dosyalar için tarayıcı cache'i. Varsayılan (max-age=0) her sayfa
 * görüntülemesinde CDN'e yeniden doğrulama isteği attırır (Edge Requests).
 */
const STATIC_PUBLIC_ASSET_CACHE = "public, max-age=604800, stale-while-revalidate=86400";

const securityHeaders = [
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "X-Frame-Options",
    value: "SAMEORIGIN",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
];

const nextConfig: NextConfig = {
  async redirects() {
    return [
      {
        source: "/araclar/goc-idaresi-rehberi",
        destination: "/araclar/goc-idaresi-bul",
        permanent: true,
      },
      {
        source: "/araclar/tehdit-kodlari",
        destination: "/araclar/tahdit-kodlari",
        permanent: true,
      },
      {
        source: "/ulkeler",
        destination: "/vize-danismanlik",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return {
      beforeFiles: foreignConsultancyRewrites,
    };
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      {
        source: "/images/:path*",
        headers: [{ key: "Cache-Control", value: STATIC_PUBLIC_ASSET_CACHE }],
      },
      {
        source: "/downloads/:path*",
        headers: [{ key: "Cache-Control", value: STATIC_PUBLIC_ASSET_CACHE }],
      },
    ];
  },
  // Video: server action + middleware/proxy gövde buffer (admin matcher)
  experimental: {
    serverActions: {
      bodySizeLimit: "500mb",
    },
    proxyClientMaxBodySize: "500mb",
  },
  /**
   * Görseller Vercel Image Optimization'dan GEÇMEZ (dönüştürme + cache okuma/yazma kotası harcanmaz):
   * - Cloudinary ve Unsplash görselleri custom loader ile kendi CDN'lerinde boyutlandırılır
   *   (f_auto,q_auto,c_limit,w_… / ?w=&auto=format) → src/lib/image-loader.ts
   * - Yerel /images, bayraklar ve statik harita bileşenlerde `unoptimized` ile olduğu gibi sunulur.
   * deviceSizes/imageSizes hâlâ srcset genişliklerini belirler: az varyant = daha az Cloudinary dönüşümü.
   */
  images: {
    loader: "custom",
    loaderFile: "./src/lib/image-loader.ts",
    formats: ["image/webp"],
    minimumCacheTTL: 2678400,
    qualities: [75],
    deviceSizes: [640, 828, 1200, 1920],
    imageSizes: [32, 64, 128, 256, 384],
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "plus.unsplash.com" },
      { protocol: "https", hostname: "flagcdn.com" },
      { protocol: "https", hostname: "res.cloudinary.com" },
      { protocol: "https", hostname: "staticmap.openstreetmap.de" },
    ],
  },
};

export default nextConfig;
