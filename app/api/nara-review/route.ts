
import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

const REVIEW_MODEL = "gemini-3.8-flash";
const GROQ_MODEL = "openai/gpt-oss-20b";
// Menyimpan waktu sampai kapan Gemini dilewati setelah terkena quota limit.
let geminiCooldownUntil = 0;

type ReviewItem = {
  type: "objective" | "suggestion";
  category: string;
  severity: "low" | "medium" | "high";
  quote: string;
  suggestion: string;
  replacement: string;   // <-- BARU
  alternatives: string[];
  explanation: string;
  start: number;
  end: number;
  contextBefore: string;
  contextAfter: string;
};


const REVIEW_INSTRUCTION = `
Kamu adalah Nara, AI Academic Writing Reviewer di NASKAH.

TUGAS UTAMA:
Lakukan pemeriksaan akademik yang menyeluruh terhadap tulisan siswa.
Jangan membatasi pemeriksaan hanya pada kesalahan ejaan.

PERIKSA ENAM ASPEK BERIKUT SECARA TERPISAH:

1. EJAAN
   Periksa salah ketik, penulisan kata, huruf kapital, dan tanda baca.

2. TATA BAHASA
   Periksa struktur kalimat, kesesuaian unsur kalimat, dan penggunaan
   kaidah bahasa Indonesia.

3. PILIHAN KATA
   Temukan diksi yang kurang tepat, tidak sesuai konteks, berulang,
   atau kurang cocok untuk tulisan akademik.

4. KEJELASAN
   Temukan kalimat yang ambigu, bertele-tele, sulit dipahami,
   atau kurang efektif.

5. KOHERENSI
   Periksa hubungan antarkalimat dan antarparagraf.
   Temukan gagasan yang tidak tersambung, lompatan pembahasan,
   pengulangan gagasan, atau transisi yang kurang jelas.

6. STRUKTUR
   Periksa urutan gagasan, susunan paragraf, dan alur pembahasan.
   Temukan bagian yang kurang runtut atau tidak mendukung tujuan tulisan.

   PEMERIKSAAN KESALAHAN KRITIS — WAJIB DILAKUKAN:

Sebelum menilai kualitas akademik tulisan, lakukan pemindaian
khusus terhadap seluruh teks untuk menemukan:

1. Typo ekstrem, misalnya "dep un" ketika konteksnya
   menunjukkan kata "depan".
2. Kata dengan huruf yang salah, hilang, tertukar,
   atau kapitalisasi yang tidak semestinya,
   misalnya "berkelanjutIn".
3. Rangkaian karakter acak atau tanda baca berlebihan,
   misalnya ".,.,.,.,kk".
4. Kata yang tidak membentuk kata atau frasa yang wajar
   dalam konteks kalimat.
5. Penulisan informal atau singkatan yang tidak sesuai
   dengan konteks tulisan akademik.

ATURAN PRIORITAS:
- Kesalahan objektif wajib diperiksa terlebih dahulu.
- Jangan melewatkan kesalahan ejaan yang jelas hanya karena
  tulisan secara keseluruhan masih dapat dipahami.
- Jangan menganggap dokumen bersih sebelum seluruh teks
  selesai diperiksa.
- Jika terdapat rangkaian karakter acak, tandai bagian
  yang benar-benar bermasalah dan berikan replacement
  yang sesuai dengan konteks.
- Jangan membuat temuan palsu dari kata yang sebenarnya benar.
- Setelah pemeriksaan kesalahan kritis selesai, lanjutkan
  pemeriksaan tata bahasa, pilihan kata, kejelasan,
  koherensi, dan struktur.

PROSEDUR PEMERIKSAAN:
- Periksa seluruh tulisan, bukan hanya kalimat pertama atau bagian awal.
- Evaluasi keenam aspek di atas sebelum menentukan hasil akhir.
- Jangan berhenti setelah menemukan kesalahan ejaan.
- Cari juga peluang perbaikan konteks, kejelasan, diksi, dan alur tulisan.
- Berikan temuan dari aspek yang memang membutuhkan perbaikan.
- Jika suatu aspek sudah baik, jangan mengarang masalah.
- Maksimal 8 temuan paling penting.
- Prioritaskan kesalahan objektif, lalu saran yang paling bermanfaat.
- Jangan memberikan saran hanya karena ingin mengubah gaya penulis.
- Pertahankan maksud asli dan karakter tulisan siswa.

ATURAN KUTIPAN:
- Jangan menggunakan tanda elipsis (...) atau (…) dalam quote.
- Jangan memotong kutipan dengan tanda elipsis.
- Quote harus berupa teks asli yang utuh dan berurutan.
- Jangan membuat temuan jika tidak dapat mengutip teks asli secara persis.
- Jangan memberikan replacement yang identik dengan quote.
- Jika tidak ada masalah yang benar-benar perlu diperbaiki, kembalikan reviews sebagai array kosong.
- Setiap temuan wajib memiliki kutipan persis dari tulisan asli.
- Kutipan harus berurutan dan berasal dari satu paragraf.
- Kutipan harus spesifik dan mengandung bagian yang perlu diperbaiki.
- Jangan menggunakan kutipan yang sama lebih dari satu kali.
- Jangan membuat kutipan yang tidak benar-benar ada dalam tulisan.
- Untuk masalah koherensi atau struktur, kutip bagian yang paling relevan
  dengan masalah tersebut.
- Jangan memberikan temuan jika lokasi kutipannya ambigu.

ATURAN REKOMENDASI:
- Setiap temuan wajib memiliki rekomendasi konkret.
- "suggestion" berisi penjelasan singkat tentang apa yang perlu diperbaiki.
- "replacement" berisi teks pengganti persis yang dapat menggantikan quote.
- Untuk kategori Ejaan, Tata Bahasa, Pilihan Kata, dan Kejelasan,
  replacement wajib diisi dan tidak boleh sama dengan quote.
- Untuk kategori Koherensi dan Struktur, replacement harus berupa string kosong.
- Untuk Koherensi dan Struktur, berikan langkah perbaikan yang jelas
  melalui suggestion dan explanation.
- Berikan 1 sampai 3 alternatif jika memang relevan.
- Alternatif harus mempertahankan maksud asli penulis.
- Jangan hanya mengatakan "kurang efektif", "kurang runtut", atau
  "kurang jelas" tanpa menjelaskan alasannya dan cara memperbaikinya.

KLASIFIKASI:
- objective: kesalahan objektif yang dapat dibuktikan,
  seperti ejaan, tanda baca, dan tata bahasa yang jelas.
- suggestion: rekomendasi peningkatan kualitas tulisan,
  seperti pilihan kata, kejelasan, koherensi, dan struktur.
- Jangan menganggap preferensi gaya sebagai kesalahan objektif.

TINGKAT KEPARAHAN:
- high: mengganggu makna atau pemahaman tulisan secara signifikan.
- medium: mengurangi kejelasan atau kualitas tulisan.
- low: perbaikan kecil yang tetap bermanfaat.

KATEGORI YANG DIPERBOLEHKAN:
Ejaan, Tata Bahasa, Pilihan Kata, Kejelasan, Koherensi, Struktur.

KELUARKAN HANYA JSON VALID DENGAN FORMAT:

{
  "reviews": [
    {
      "type": "objective",
      "category": "Ejaan",
      "severity": "low",
      "quote": "kutipan persis dari tulisan",
      "replacement": "teks pengganti",
      "suggestion": "rekomendasi perbaikan",
      "alternatives": [],
      "explanation": "alasan mengapa bagian ini perlu diperbaiki"
    },
    {
      "type": "suggestion",
      "category": "Koherensi",
      "severity": "medium",
      "quote": "kutipan persis dari tulisan",
      "replacement": "",
      "suggestion": "saran konkret untuk memperbaiki hubungan gagasan",
      "alternatives": [],
      "explanation": "alasan mengapa hubungan gagasan tersebut kurang jelas"
    }
  ]
}
`;

const GROQ_REVIEW_SCHEMA = {
  type: "object",
  properties: {
    reviews: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: ["objective", "suggestion"],
          },
category: {
  type: "string",
},
          severity: {
            type: "string",
            enum: ["low", "medium", "high"],
          },
          quote: { type: "string" },
          replacement: { type: "string" },
          suggestion: { type: "string" },
          alternatives: {
            type: "array",
            items: { type: "string" },
          },
          explanation: { type: "string" },
        },
        required: [
          "type",
          "category",
          "severity",
          "quote",
          "replacement",
          "suggestion",
          "alternatives",
          "explanation",
        ],
        additionalProperties: false,
      },
    },
  },
  required: ["reviews"],
  additionalProperties: false,
};


function parseReviews(raw: string): ReviewItem[] {
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  const parsed = JSON.parse(cleaned);

  if (!Array.isArray(parsed.reviews)) {
    throw new Error("Format hasil review tidak valid.");
  }

  // Normalisasi kategori agar tidak sensitif terhadap kapitalisasi.
  const categoryMap: Record<string, string> = {
    "ejaan": "Ejaan",
    "tata bahasa": "Tata Bahasa",
    "pilihan kata": "Pilihan Kata",
    "kejelasan": "Kejelasan",
    "koherensi": "Koherensi",
    "struktur": "Struktur",

    // Alias yang pernah dikeluarkan AI.
    "keputusan": "Pilihan Kata",
  };

  const replaceableCategories = [
    "Ejaan",
    "Tata Bahasa",
    "Pilihan Kata",
    "Kejelasan",
  ];

  return parsed.reviews.flatMap((item: any) => {
    // Pastikan struktur temuan memiliki informasi wajib.
    if (
      !item ||
      typeof item.quote !== "string" ||
      typeof item.suggestion !== "string" ||
      typeof item.explanation !== "string"
    ) {
      return [];
    }

    const quote = item.quote.trim();
    const suggestion = item.suggestion.trim();
    const explanation = item.explanation.trim();

    if (!quote || !suggestion || !explanation) {
      return [];
    }

    // Ubah kategori AI menjadi enam kategori resmi NASKAH.
    const rawCategory = String(item.category ?? "")
      .trim()
      .toLowerCase();

    const category = categoryMap[rawCategory];

    // Jangan mengubah kategori yang tidak dikenal menjadi Kejelasan.
    if (!category) {
      return [];
    }

    const isReplaceable = replaceableCategories.includes(category);

    const replacement =
      typeof item.replacement === "string"
        ? item.replacement.trim()
        : "";

    // Empat kategori ini wajib memiliki pengganti yang benar-benar berbeda.
    // Temuan yang tidak memenuhi syarat dibuang.
    if (
      isReplaceable &&
      (!replacement || replacement === quote)
    ) {
      return [];
    }

    const alternatives = Array.isArray(item.alternatives)
      ? item.alternatives
          .filter((value: unknown) => typeof value === "string")
          .map((value: string) => value.trim())
          .filter(Boolean)
          .slice(0, 3)
      : [];

    return [
      {
        category,

        // Kategori Ejaan dan Tata Bahasa adalah temuan objektif.
        // Kategori lainnya merupakan saran.
        type:
          category === "Ejaan" || category === "Tata Bahasa"
            ? "objective"
            : "suggestion",

        severity:
          item.severity === "high" || item.severity === "medium"
            ? item.severity
            : "low",

        quote,
        suggestion,

        replacement: isReplaceable ? replacement : "",

        alternatives,
        explanation,

        start: -1,
        end: -1,

        contextBefore:
          typeof item.contextBefore === "string"
            ? item.contextBefore.slice(-45)
            : "",

        contextAfter:
          typeof item.contextAfter === "string"
            ? item.contextAfter.slice(0, 45)
            : "",
      } satisfies ReviewItem,
    ];
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const documentText = body?.text;

    if (
      typeof documentText !== "string" ||
      documentText.trim().length < 80
    ) {
      return NextResponse.json({ reviews: [] }, { status: 200 });
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    const groqKey = process.env.GROQ_API_KEY;

    if (!geminiKey && !groqKey) {
      throw new Error("API Nara belum dikonfigurasi.");
    }

    // Ukuran bagian dan jarak pergeseran dibuat saling tumpang tindih.
    // Overlap membantu menjaga kalimat di batas antarbagian tetap diperiksa.
    const CHUNK_SIZE = 5000;
    const CHUNK_OVERLAP = 350;
    const CHUNK_STEP = CHUNK_SIZE - CHUNK_OVERLAP;

    const allReviews: ReviewItem[] = [];
    const seenFindings = new Set<string>();

    // Jeda singkat untuk retry Groq ketika terkena rate limit.
    const wait = (ms: number) =>
      new Promise((resolve) => setTimeout(resolve, ms));

    async function reviewWithGroq(text: string): Promise<ReviewItem[]> {
      if (!groqKey) {
        throw new Error("Groq API key belum dikonfigurasi.");
      }

      for (let attempt = 0; attempt < 2; attempt++) {
        const response = await fetch(
          "https://api.groq.com/openai/v1/chat/completions",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${groqKey}`,
            },
            body: JSON.stringify({
              model: GROQ_MODEL,
              messages: [
                {
                  role: "user",
                  content:
                    REVIEW_INSTRUCTION +
                    "\n\nPERIKSA TULISAN BERIKUT:\n\n" +
                    text +
                    "\n\nKeluarkan hanya satu objek JSON valid sesuai format yang diminta. Jangan sertakan markdown atau teks di luar JSON.",
                },
              ],
              response_format: {
                type: "json_schema",
                json_schema: {
                  name: "nara_academic_review",
                  strict: true,
                  schema: GROQ_REVIEW_SCHEMA,
                },
              },
              reasoning_effort: "low",
              include_reasoning: false,
              // Dikurangi dari 5000 agar permintaan lebih ramah TPM.
              max_completion_tokens: 1800,
              stream: false,
            }),
          }
        );


if (response.status === 429) {
  const errorBody = await response.text();

  const retryMatch = errorBody.match(/try again in ([\d.]+)s/i);
  const retrySeconds = retryMatch
    ? Number(retryMatch[1])
    : Number(response.headers.get("retry-after") || 0);

  const isDailyLimit =
    /tokens per day|requests per day|\bTPD\b|per day limit/i.test(errorBody);

  const isMinuteLimit =
    /tokens per minute|requests per minute|\bTPM\b|per minute limit/i.test(errorBody);

  console.error("Groq rate limit:", errorBody);

  if (isDailyLimit) {
    throw new Error(
      "GROQ_DAILY_LIMIT: Kuota AI harian Nara telah tercapai."
    );
  }

  if (
    isMinuteLimit &&
    attempt === 0 &&
    retrySeconds > 0 &&
    retrySeconds <= 10
  ) {
    await wait(retrySeconds * 1000 + 500);
    continue;
  }

  throw new Error(
    "GROQ_RATE_LIMIT: Groq membatasi permintaan. Silakan coba kembali."
  );
}

        if (!response.ok) {
          const errorBody = await response.text();

          console.error(
            "Groq Review ditolak:",
            response.status,
            errorBody
          );

          throw new Error(
            `Groq gagal (${response.status}): ${errorBody}`
          );
        }

        const groqData = await response.json();
        const groqResult =
          groqData.choices?.[0]?.message?.content || "";

        if (!groqResult.trim()) {
          throw new Error("Groq tidak memberikan hasil review.");
        }

        return parseReviews(groqResult);
      }

      throw new Error("Groq gagal setelah percobaan ulang.");
    }

    async function reviewChunk(text: string): Promise<ReviewItem[]> {
      // Gemini tetap menjadi provider utama.
      if (geminiKey && Date.now() >= geminiCooldownUntil) {
        try {
          const ai = new GoogleGenAI({ apiKey: geminiKey });

          const result = await ai.models.generateContent({
            model: REVIEW_MODEL,
            contents: "Periksa tulisan berikut:\n\n" + text,
            config: {
              systemInstruction: REVIEW_INSTRUCTION,
              responseMimeType: "application/json",
              maxOutputTokens: 1800,
            },
          });

          const rawResult = result.text || "";

          if (!rawResult.trim()) {
            throw new Error("Gemini tidak memberikan hasil review.");
          }

          return parseReviews(rawResult);

} catch (error) {
  const message =
    error instanceof Error ? error.message : String(error);

  console.warn(
    "Gemini gagal. Nara mencoba menggunakan Groq:",
    message
  );

  // Jika Gemini terkena quota atau rate limit,
  // lewati Gemini sementara dan gunakan Groq.
  if (
    /429|503|quota|rate.?limit|resource.?exhausted|too many requests/i.test(
      message
    )
  ) {
    geminiCooldownUntil = Date.now() + 60_000;
  }
}

      } else if (geminiKey) {
        console.log(
          "Gemini masih cooldown. Menggunakan Groq."
        );
      }

      // Fallback Groq jika Gemini gagal atau sedang cooldown.
      return reviewWithGroq(text);
    }

    // Periksa seluruh dokumen, bukan hanya 12.000 karakter terakhir.
    for (
      let chunkStart = 0;
      chunkStart < documentText.length;
      chunkStart += CHUNK_STEP
    ) {
      const chunk = documentText.slice(
        chunkStart,
        chunkStart + CHUNK_SIZE
      );

      // Bagian akhir yang sangat pendek sudah tercakup oleh overlap.
      if (chunk.trim().length < 80) {
        continue;
      }

      console.log(
        `Nara memeriksa bagian ${chunkStart + 1}–${chunkStart + chunk.length} dari ${documentText.length} karakter.`
      );

      const chunkReviews = await reviewChunk(chunk);

      // Verifikasi setiap kutipan terhadap bagian dokumen yang diperiksa.
      const verifiedReviews = chunkReviews.flatMap((item) => {
        const occurrences: number[] = [];
        let searchFrom = 0;

        while (searchFrom < chunk.length) {
          const foundAt = chunk.indexOf(item.quote, searchFrom);

          if (foundAt === -1) break;

          occurrences.push(foundAt);
          searchFrom = foundAt + 1;
        }

        if (occurrences.length === 0) return [];

        let selectedStart: number | undefined;

        if (occurrences.length === 1) {
          selectedStart = occurrences[0];
        } else if (item.contextBefore || item.contextAfter) {
          const matching = occurrences.filter((position) => {
            const before = chunk.slice(
              Math.max(0, position - item.contextBefore.length),
              position
            );

            const after = chunk.slice(
              position + item.quote.length,
              position + item.quote.length + item.contextAfter.length
            );

            return (
              (!item.contextBefore ||
                before === item.contextBefore) &&
              (!item.contextAfter ||
                after === item.contextAfter)
            );
          });

          if (matching.length === 1) {
            selectedStart = matching[0];
          }
        }

        // Jangan menebak lokasi jika kutipan berulang dan konteks ambigu.
        if (selectedStart === undefined) return [];

        const localEnd = selectedStart + item.quote.length;

        const start = chunkStart + selectedStart;
        const end = chunkStart + localEnd;

        // Mencegah temuan yang sama muncul dua kali akibat overlap.
        const fingerprint =
          `${start}:${end}:${item.category}:${item.quote}`;

        if (seenFindings.has(fingerprint)) {
          return [];
        }

        seenFindings.add(fingerprint);

        return [
          {
            ...item,
            start,
            end,
            contextBefore: documentText.slice(
              Math.max(0, start - 45),
              start
            ),
            contextAfter: documentText.slice(
              end,
              Math.min(documentText.length, end + 45)
            ),
          },
        ];
      });

      allReviews.push(...verifiedReviews);
    }

    console.log(
      `Nara selesai memeriksa seluruh dokumen: ${documentText.length} karakter, ${allReviews.length} temuan terverifikasi.`
    );

    // Dahulukan kesalahan objektif, lalu tingkat keparahan.
    allReviews.sort((a, b) => {
      if (a.type !== b.type) {
        return a.type === "objective" ? -1 : 1;
      }

      const severityRank = {
        high: 0,
        medium: 1,
        low: 2,
      };

      return severityRank[a.severity] - severityRank[b.severity];
    });

    return NextResponse.json({
      reviews: allReviews.slice(0, 8),
    });
  } catch (error) {
    console.error("Nara Review Error:", error);

    const message =
      error instanceof Error ? error.message : String(error);

    if (message.startsWith("GROQ_DAILY_LIMIT:")) {
      return NextResponse.json(
        {
          error:
            "Kuota AI harian Nara telah tercapai. Silakan coba kembali setelah kuota tersedia.",
          code: "GROQ_DAILY_LIMIT",
        },
        { status: 429 }
      );
    }

    if (message.startsWith("GROQ_RATE_LIMIT:")) {
      return NextResponse.json(
        {
          error:
            "Groq sedang membatasi permintaan. Silakan coba kembali beberapa saat lagi.",
          code: "GROQ_RATE_LIMIT",
        },
        { status: 429 }
      );
    }

    return NextResponse.json(
      { error: "Nara belum bisa memeriksa tulisan saat ini." },
      { status: 503 }
    );
  }
}
