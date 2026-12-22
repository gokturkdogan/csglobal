import { NextResponse } from "next/server";
import {
  buildCloudinaryDeliveryUrlCandidates,
  enrichCloudinaryAssetFromApi,
} from "@/lib/cloudinary/delivery-url";
import {
  findSiteAssetFileData,
  findSiteAssetForPublicView,
} from "@/lib/repositories/site-asset.repository";

/**
 * CDN cache politikası: dosya içeriği DB'den (Neon) geliyorsa her istek network transfer
 * kotasından yer. Sürümlü URL (`v` = updatedAt) değişmez içerik demektir → uzun süre cache'lenir.
 * Sürümsüz eski linkler için daha kısa süre + stale-while-revalidate.
 */
function buildFileCacheControl(isVersioned: boolean): string {
  return isVersioned
    ? "public, max-age=86400, s-maxage=31536000, immutable"
    : "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";
}

/** Bulunamayan dosyalar için kısa CDN cache'i: botların aynı URL'i tekrar tekrar DB'ye düşürmesini önler. */
function notFoundResponse(message = "Not found") {
  return new NextResponse(message, {
    status: 404,
    headers: { "Cache-Control": "public, max-age=60, s-maxage=600" },
  });
}

type RouteContext = {
  params: Promise<{ id: string }>;
};

async function fetchFirstAvailableUrl(urls: string[]): Promise<Response | null> {
  for (const url of urls) {
    try {
      const response = await fetch(url, { redirect: "follow" });
      if (response.ok && response.body) {
        return response;
      }
    } catch {
      continue;
    }
  }
  return null;
}

/** Stream parça boyutu. */
const STREAM_CHUNK_BYTES = 256 * 1024;

/**
 * Vercel function yanıtları tek parça (buffer) gönderildiğinde 4,5 MB ile sınırlı; aşan dosyalar
 * FUNCTION_RESPONSE_PAYLOAD_TOO_LARGE hatası verir. Yükleme sınırı 10 MB olduğu için (EAGVS'ten
 * içe aktarılan PDF'ler dahil) içerik stream olarak gönderilir; stream yanıtlarda bu sınır yoktur.
 */
function bytesToStream(bytes: Uint8Array): ReadableStream<Uint8Array> {
  let offset = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.byteLength) {
        controller.close();
        return;
      }
      const end = Math.min(offset + STREAM_CHUNK_BYTES, bytes.byteLength);
      controller.enqueue(bytes.subarray(offset, end));
      offset = end;
    },
  });
}

function streamFromDatabase(
  fileData: Uint8Array | Buffer,
  mimeType: string | null,
  fileName: string,
  cacheControl: string,
) {
  const headers = new Headers();
  headers.set("Content-Type", mimeType ?? "application/pdf");
  headers.set("Cache-Control", cacheControl);
  headers.set(
    "Content-Disposition",
    `inline; filename="${fileName.replace(/"/g, "")}"`,
  );

  return new NextResponse(bytesToStream(fileData), { status: 200, headers });
}

export async function GET(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const assetId = Number.parseInt(id, 10);
  if (!Number.isFinite(assetId)) {
    return notFoundResponse();
  }

  const { searchParams } = new URL(request.url);
  const countrySlug = searchParams.get("countrySlug")?.trim();
  const fileName = searchParams.get("fileName")?.trim();
  if (!countrySlug || !fileName) {
    return notFoundResponse();
  }
  const cacheControl = buildFileCacheControl(Boolean(searchParams.get("v")));

  // Metadata cache'ten gelir (binary içermez); dosya içeriği yalnızca gerektiğinde çekilir.
  const asset = await findSiteAssetForPublicView(assetId, countrySlug, fileName);
  if (!asset) {
    return notFoundResponse();
  }

  // Panelden / EAGVS ile yüklenen dosyalar DB'de saklanır (cloudinaryPublicId = null).
  if (!asset.cloudinaryPublicId) {
    const fileData = await findSiteAssetFileData(asset.id);
    if (!fileData || fileData.length === 0) {
      return notFoundResponse("Dosya bulunamadı");
    }
    return streamFromDatabase(fileData, asset.mimeType, asset.fileName, cacheControl);
  }

  let candidates = buildCloudinaryDeliveryUrlCandidates({
    fileUrl: asset.fileUrl,
    cloudinaryPublicId: asset.cloudinaryPublicId,
    mimeType: asset.mimeType,
    fileName: asset.fileName,
  });

  if (!asset.fileUrl.includes("/v")) {
    const meta = await enrichCloudinaryAssetFromApi(
      asset.cloudinaryPublicId,
      asset.mimeType,
    );
    if (meta.version || meta.secureUrl) {
      candidates = buildCloudinaryDeliveryUrlCandidates({
        fileUrl: meta.secureUrl ?? asset.fileUrl,
        cloudinaryPublicId: asset.cloudinaryPublicId,
        mimeType: asset.mimeType,
        fileName: asset.fileName,
      });
    }
  }

  const upstream = await fetchFirstAvailableUrl(candidates);
  if (!upstream?.body) {
    return notFoundResponse("Dosya bulunamadı");
  }

  const contentType =
    upstream.headers.get("content-type") ??
    asset.mimeType ??
    "application/octet-stream";

  const headers = new Headers();
  headers.set("Content-Type", contentType);
  headers.set("Cache-Control", cacheControl);
  headers.set(
    "Content-Disposition",
    `inline; filename="${asset.fileName.replace(/"/g, "")}"`,
  );

  return new NextResponse(upstream.body, { status: 200, headers });
}
