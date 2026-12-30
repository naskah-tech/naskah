
import { NextRequest } from "next/server";

export const runtime = "nodejs";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

function isAllowedHost(hostname: string) {
  const host = hostname.toLowerCase();

  const allowedHosts = [
    "googleusercontent.com",
    ...(process.env.NEXT_PUBLIC_SUPABASE_URL
      ? [new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname]
      : []),
  ];

  return allowedHosts.some(
    (allowed) =>
      host === allowed ||
      host.endsWith(`.${allowed}`)
  );
}

export async function GET(request: NextRequest) {
  try {
    const src = request.nextUrl.searchParams.get("src");

    if (!src) {
      return new Response("URL gambar tidak tersedia.", {
        status: 400,
      });
    }

    let currentUrl = new URL(src);

    if (
      currentUrl.protocol !== "https:" ||
      !isAllowedHost(currentUrl.hostname)
    ) {
      return new Response("Host gambar tidak diizinkan.", {
        status: 403,
      });
    }

    let response: Response | null = null;

    for (let attempt = 0; attempt < 4; attempt++) {
      response = await fetch(currentUrl, {
        redirect: "manual",
        signal: AbortSignal.timeout(10000),
      });

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");

        if (!location || attempt === 3) {
          return new Response("Redirect gambar tidak valid.", {
            status: 400,
          });
        }

        currentUrl = new URL(location, currentUrl);

        if (
          currentUrl.protocol !== "https:" ||
          !isAllowedHost(currentUrl.hostname)
        ) {
          return new Response("Redirect gambar tidak diizinkan.", {
            status: 403,
          });
        }

        continue;
      }

      break;
    }

    if (!response?.ok || !response.body) {
      return new Response("Gambar gagal diambil.", {
        status: 404,
      });
    }

    const contentType = (
      response.headers.get("content-type") || ""
    )
      .split(";")[0]
      .trim()
      .toLowerCase();

    const allowedTypes = [
      "image/png",
      "image/jpeg",
      "image/gif",
      "image/bmp",
    ];

    if (!allowedTypes.includes(contentType)) {
      return new Response("Format gambar tidak didukung.", {
        status: 415,
      });
    }

    const declaredSize = Number(
      response.headers.get("content-length") || 0
    );

    if (declaredSize > MAX_IMAGE_SIZE) {
      return new Response("Ukuran gambar terlalu besar.", {
        status: 413,
      });
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalSize = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();

        if (done) break;
        if (!value) continue;

        totalSize += value.byteLength;

        if (totalSize > MAX_IMAGE_SIZE) {
          await reader.cancel();

          return new Response("Ukuran gambar terlalu besar.", {
            status: 413,
          });
        }

        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    const image = new Uint8Array(totalSize);
    let offset = 0;

    for (const chunk of chunks) {
      image.set(chunk, offset);
      offset += chunk.byteLength;
    }

    return new Response(image, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("PDF image proxy error:", error);

    return new Response("Gagal mengambil gambar.", {
      status: 500,
    });
  }
}
