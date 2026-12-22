/**
 * Kendi görsel dönüştürme servisi olan kaynaklar. next/image bu kaynakları Vercel Image
 * Optimization yerine doğrudan kendi CDN'lerinde boyutlandırır (bkz. src/lib/image-loader.ts),
 * böylece Vercel görsel dönüştürme/cache kotası kullanılmaz.
 *
 * Bu modül direktifsizdir: hem sunucu bileşenleri (SiteImage) hem client loader kullanır.
 */

const CLOUDINARY_HOST = "res.cloudinary.com";
const CLOUDINARY_IMAGE_UPLOAD = "/image/upload/";
const UNSPLASH_HOSTS = ["images.unsplash.com", "plus.unsplash.com"];

/** Yalnızca teslimat ayarı içeren dönüşüm parçaları (f_auto, q_auto, w_1200, dpr_2…). */
const DELIVERY_ONLY_SEGMENT = /^(?:f|q|w|dpr)_[^,/]+(?:,(?:f|q|w|dpr)_[^,/]+)*$/;
/** Herhangi bir Cloudinary dönüşüm parçası (c_fill,g_face,w_400 gibi). Klasör adları eşleşmez. */
const TRANSFORMATION_SEGMENT = /^[a-z]{1,3}_[^,/]+(?:,[a-z]{1,3}_[^,/]+)*$/;

function parseUrl(src: string): URL | null {
  try {
    return new URL(src);
  } catch {
    return null;
  }
}

export function isCloudinaryImageUrl(src: string): boolean {
  const url = parseUrl(src);
  return url?.hostname === CLOUDINARY_HOST && url.pathname.includes(CLOUDINARY_IMAGE_UPLOAD);
}

export function isUnsplashImageUrl(src: string): boolean {
  const url = parseUrl(src);
  return url != null && UNSPLASH_HOSTS.includes(url.hostname);
}

/** Loader'ın genişliğe göre boyutlandırabildiği kaynak mı? Değilse görsel olduğu gibi sunulmalı. */
export function canResizeOnImageCdn(src: string): boolean {
  return isCloudinaryImageUrl(src) || isUnsplashImageUrl(src);
}

/**
 * Cloudinary URL'ine genişlik sınırlı, otomatik format/kalite dönüşümü ekler.
 * - URL'de yalnızca teslimat ayarı (optimizeCloudinaryDeliveryUrl'in eklediği f_auto,q_auto,w_…) varsa
 *   o parça yeni genişlikle değiştirilir.
 * - Kırpma gibi başka dönüşümler korunur; boyutlandırma onların ARDINA zincirlenir.
 * - c_limit: görsel hiçbir zaman orijinalinden büyütülmez.
 */
export function buildCloudinaryResizedUrl(src: string, width: number): string {
  const markerIndex = src.indexOf(CLOUDINARY_IMAGE_UPLOAD);
  if (markerIndex === -1) return src;

  const base = src.slice(0, markerIndex + CLOUDINARY_IMAGE_UPLOAD.length);
  const segments = src.slice(markerIndex + CLOUDINARY_IMAGE_UPLOAD.length).split("/");

  const kept: string[] = [];
  while (segments.length > 1 && TRANSFORMATION_SEGMENT.test(segments[0])) {
    const segment = segments.shift()!;
    if (!DELIVERY_ONLY_SEGMENT.test(segment)) kept.push(segment);
  }

  return `${base}${[...kept, `f_auto,q_auto,c_limit,w_${width}`, ...segments].join("/")}`;
}

/** Unsplash'in kendi boyutlandırma parametreleri (imgix). */
export function buildUnsplashResizedUrl(src: string, width: number, quality?: number): string {
  const url = parseUrl(src);
  if (!url) return src;
  url.searchParams.set("w", String(width));
  url.searchParams.set("q", String(quality ?? 75));
  url.searchParams.set("auto", "format");
  if (!url.searchParams.has("fit")) url.searchParams.set("fit", "max");
  return url.toString();
}
