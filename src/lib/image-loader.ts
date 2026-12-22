"use client";

import {
  buildCloudinaryResizedUrl,
  buildUnsplashResizedUrl,
  isCloudinaryImageUrl,
  isUnsplashImageUrl,
} from "./image-cdn";

type ImageLoaderParams = {
  src: string;
  width: number;
  quality?: number;
};

/**
 * next/image için global loader (next.config.ts → images.loaderFile).
 *
 * Cloudinary ve Unsplash görselleri kendi CDN'lerinde boyutlandırılır; Vercel Image Optimization
 * (dönüştürme + cache okuma/yazma kotası) hiç kullanılmaz. Diğer kaynaklar (yerel /images, bayraklar,
 * statik harita) bileşenlerde `unoptimized` ile işaretlenir ve olduğu gibi sunulur.
 */
export default function imageLoader({ src, width, quality }: ImageLoaderParams): string {
  if (isCloudinaryImageUrl(src)) return buildCloudinaryResizedUrl(src, width);
  if (isUnsplashImageUrl(src)) return buildUnsplashResizedUrl(src, width, quality);
  return src;
}
