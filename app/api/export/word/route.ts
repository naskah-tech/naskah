
import { convertHtmlToDocx } from "dom-docx";
import { load } from "cheerio";
import {
  strFromU8,
  strToU8,
  unzipSync,
  zipSync,
} from "fflate";

export const runtime = "nodejs";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const PAGE_BREAK_MARKER = "NASKAH_INTERNAL_PAGE_BREAK_7F3A91";


function isAllowedImageHost(hostname: string) {
  const host = hostname.toLowerCase();

  const allowedHosts = [
  "googleusercontent.com",
  "gstatic.com",
];

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

  if (supabaseUrl) {
    try {
      allowedHosts.push(
        new URL(supabaseUrl).hostname.toLowerCase()
      );
    } catch {
      // Abaikan URL konfigurasi yang tidak valid.
    }
  }

  return allowedHosts.some(
    (allowed) =>
      host === allowed ||
      host.endsWith(`.${allowed}`)
  );
}

async function resolveRemoteImage(src: string) {
  let currentUrl: URL;

  try {
    currentUrl = new URL(src);
  } catch {
    return null;
  }

  if (
    currentUrl.protocol !== "https:" ||
    !isAllowedImageHost(currentUrl.hostname)
  ) {
    return null;
  }

  let response: Response | null = null;

  for (let attempt = 0; attempt < 4; attempt++) {
    if (
      currentUrl.protocol !== "https:" ||
      !isAllowedImageHost(currentUrl.hostname)
    ) {
      return null;
    }

    response = await fetch(currentUrl, {
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");

      if (!location || attempt === 3) return null;

      currentUrl = new URL(location, currentUrl);
      continue;
    }

    break;
  }

  if (!response?.ok) return null;

  const contentType = (response.headers.get("content-type") || "")
    .split(";")[0]
    .trim()
    .toLowerCase();

  const imageTypes: Record<string, "png" | "jpg" | "gif" | "bmp"> = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/gif": "gif",
    "image/bmp": "bmp",
  };

  const type = imageTypes[contentType];

  if (!type) return null;

  const declaredSize = Number(
    response.headers.get("content-length") || 0
  );

  if (declaredSize > MAX_IMAGE_SIZE || !response.body) {
    return null;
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
        return null;
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const data = new Uint8Array(totalSize);
  let offset = 0;

  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { data, type };
}

// Ubah ukuran CSS menjadi satuan TWIPS milik Microsoft Word.
function cssIndentToTwips(value: string | undefined) {
  if (!value) return 0;

  const match = value.trim().match(
    /^(-?\d+(?:\.\d+)?)\s*(px|pt|in|cm|mm)?$/i
  );

  if (!match) return 0;

  const amount = Number(match[1]);
  const unit = (match[2] || "px").toLowerCase();

  let twips = amount;

  switch (unit) {
    case "px":
      twips = amount * 15;
      break;
    case "pt":
      twips = amount * 20;
      break;
    case "in":
      twips = amount * 1440;
      break;
    case "cm":
      twips = amount * 566.929;
      break;
    case "mm":
      twips = amount * 56.693;
      break;
  }

  return Math.round(twips);
}

function decodeXmlText(value: string) {
  return value.replace(
    /&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi,
    (entity, code) => {
      if (code.startsWith("#x")) {
        return String.fromCodePoint(
          parseInt(code.slice(2), 16)
        );
      }

      if (code.startsWith("#")) {
        return String.fromCodePoint(
          parseInt(code.slice(1), 10)
        );
      }

      const entities: Record<string, string> = {
        amp: "&",
        lt: "<",
        gt: ">",
        quot: '"',
        apos: "'",
      };

      return entities[code.toLowerCase()] ?? entity;
    }
  );
}

function normalizeParagraphText(value: string) {
  return value
    .replace(/\u00a0/g, " ")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
}

// Ambil teks dari satu paragraf Word.
function getWordParagraphText(xml: string) {
  const textParts =
    xml.match(/<w:t(?:\s[^>]*)?>[\s\S]*?<\/w:t>/g) || [];

  return normalizeParagraphText(
    textParts
      .map((part) =>
        decodeXmlText(
          part
            .replace(/^<w:t(?:\s[^>]*)?>/, "")
            .replace(/<\/w:t>$/, "")
        )
      )
      .join("")
  );
}

// Tambahkan firstLine ke properti paragraf Word.
function applyWordFirstLineIndent(
  paragraphXml: string,
  twips: number
) {
  if (twips === 0) return paragraphXml;

  const existingIndent = paragraphXml.match(
    /<w:ind\b([^>]*?)\/>/
  );

  if (existingIndent) {
    let attributes = existingIndent[1];

    if (/\bw:firstLine=/.test(attributes)) {
      attributes = attributes.replace(
        /\bw:firstLine="[^"]*"/,
        `w:firstLine="${twips}"`
      );
    } else {
      attributes += ` w:firstLine="${twips}"`;
    }

    return paragraphXml.replace(
      existingIndent[0],
      `<w:ind${attributes}/>`
    );
  }

  if (/<w:pPr(?:\s[^>]*)?>/.test(paragraphXml)) {
    return paragraphXml.replace(
      /(<w:pPr(?:\s[^>]*)?>)/,
      `$1<w:ind w:firstLine="${twips}"/>`
    );
  }

  return paragraphXml.replace(
    /^(<w:p(?:\s[^>]*)?>)/,
    `$1<w:pPr><w:ind w:firstLine="${twips}"/></w:pPr>`
  );
}

// Cocokkan paragraf HTML dengan paragraf Word berdasarkan teksnya.
function applyFirstLineIndents(
  html: string,
  documentXml: string
) {
  const $ = load(html);

  const sourceParagraphs: {
    text: string;
    indent: number;
  }[] = [];

  $("p, h1, h2, h3, h4, h5, h6").each((_, element) => {
    const style = $(element).attr("style") || "";
    const textIndent = style.match(
      /(?:^|;)\s*text-indent\s*:\s*([^;]+)/i
    );

    const dataIndent = $(element).attr(
      "data-first-line-indent"
    );

    const indent = cssIndentToTwips(
      textIndent?.[1] || (dataIndent ? `${dataIndent}px` : undefined)
    );

    sourceParagraphs.push({
      text: normalizeParagraphText($(element).text()),
      indent,
    });
  });

  let sourceIndex = 0;
  let appliedCount = 0;

  const updatedXml = documentXml.replace(
    /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g,
    (paragraphXml) => {
      const wordText = getWordParagraphText(paragraphXml);

      if (!wordText) return paragraphXml;

      // Cari paragraf HTML yang teksnya cocok dengan paragraf Word.
      let matchedIndex = -1;

      for (
        let i = sourceIndex;
        i < sourceParagraphs.length;
        i++
      ) {
        if (sourceParagraphs[i].text === wordText) {
          matchedIndex = i;
          break;
        }
      }

      if (matchedIndex === -1) return paragraphXml;

      sourceIndex = matchedIndex + 1;

      const indent = sourceParagraphs[matchedIndex].indent;

      if (indent <= 0) return paragraphXml;

      appliedCount++;

      return applyWordFirstLineIndent(
        paragraphXml,
        indent
      );
    }
  );

  console.log(
    `Word export: ${appliedCount} paragraf First Line Indent diterapkan.`
  );

  return updatedXml;
}

function prepareWordPageBreaks(html: string) {
  const $ = load(html);

  $('div[data-type="page-break"]').each((_, element) => {
    $(element).replaceWith(`<p>${PAGE_BREAK_MARKER}</p>`);
  });

  return $.html();
}

function applyWordPageBreaks(documentXml: string) {
  return documentXml.replace(
    /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g,
    (paragraphXml) => {
      if (!paragraphXml.includes(PAGE_BREAK_MARKER)) {
        return paragraphXml;
      }

      return `<w:p><w:r><w:br w:type="page"/></w:r></w:p>`;
    }
  );
}

export async function POST(request: Request) {
  try {
    const { html } = await request.json();

    if (!html || typeof html !== "string") {
      return Response.json(
        { error: "Konten dokumen kosong." },
        { status: 400 }
      );
    }

    const htmlWithWordPageBreaks = prepareWordPageBreaks(html);
    const docxBytes = await convertHtmlToDocx(htmlWithWordPageBreaks, {
      pageSize: "a4",
      orientation: "portrait",
      margins: {
        top: 1,
        right: 1,
        bottom: 1,
        left: 1,
      },
      defaultFont: {
        family: "Arial",
        sizePt: 12,
      },
      lang: "id",
      metadata: {
        title: "Dokumen NASKAH",
        creator: "NASKAH",
      },
      imageResolver: async (src) => {
        try {
          return await resolveRemoteImage(src);
        } catch (error) {
          console.error(
            "Gagal mengambil gambar Word:",
            src,
            error
          );
          return null;
        }
      },
      onWarning: (message) =>
        console.warn("Word export warning:", message),
    });

    // Buka struktur DOCX.
    const zipFiles = unzipSync(
      new Uint8Array(docxBytes)
    );

    const documentFile = zipFiles["word/document.xml"];

    if (!documentFile) {
      throw new Error("word/document.xml tidak ditemukan.");
    }

    // Terapkan First Line Indent ke paragraf Word.
    const documentXml = strFromU8(documentFile);

const documentXmlWithPageBreaks =
  applyWordPageBreaks(documentXml);

zipFiles["word/document.xml"] = strToU8(
  applyFirstLineIndents(html, documentXmlWithPageBreaks)
);

    // Simpan kembali sebagai DOCX.
    const finalDocx = zipSync(zipFiles, {
      level: 6,
    });

    return new Response(new Uint8Array(finalDocx), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition":
          'attachment; filename="naskah.docx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Word export error:", error);

    return Response.json(
      { error: "Gagal membuat dokumen Word." },
      { status: 500 }
    );
  }
}
