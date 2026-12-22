import Image from "next/image";

type Props = {
  flag: string;
  /** Görüntülenen genişlik (px). CDN kaynağı retina için 2x seçilir. */
  displayWidth: number;
  className?: string;
  alt?: string;
};

/** flagcdn.com yalnızca w20, w40, w80, w160 genişliklerini destekler. */
const FLAGCDN_WIDTHS = [20, 40, 80, 160] as const;

function flagCdnWidth(displayWidth: number): number {
  const retinaWidth = Math.ceil(displayWidth * 2);
  const target = Math.max(20, Math.min(160, retinaWidth));
  return FLAGCDN_WIDTHS.find((w) => w >= target) ?? 160;
}

/** Bayrak ikonları; flagcdn zaten doğru genişlikte küçük PNG verdiği için doğrudan yüklenir (Vercel görsel kotası kullanılmaz). */
export function FlagImage({
  flag,
  displayWidth,
  className = "",
  alt = "",
}: Props) {
  const cdnWidth = flagCdnWidth(displayWidth);
  const code = flag.toLowerCase();
  const intrinsicHeight = Math.round(cdnWidth / 2);
  const src = `https://flagcdn.com/w${cdnWidth}/${code}.png`;

  return (
    <span
      className={`inline-block shrink-0 leading-none ${className}`}
      style={{ width: displayWidth }}
    >
      <Image
        src={src}
        alt={alt}
        width={cdnWidth}
        height={intrinsicHeight}
        sizes={`${displayWidth}px`}
        unoptimized
        className="h-auto w-full"
      />
    </span>
  );
}
