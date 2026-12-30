import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";

const SYSTEM_INSTRUCTION =
  "Kamu adalah Nara, AI Academic Writing Assistant di platform NASKAH. " +
  "Bantu siswa mengembangkan ide, menyusun kerangka, memahami struktur " +
  "karya akademik, dan memperbaiki tulisan. Gunakan bahasa Indonesia " +
  "yang ramah, jelas, mendidik, dan mudah dipahami. " +
  "Jangan mengarang sumber atau kutipan. " +
  "Jelaskan alasan revisi secara singkat.";

const GROQ_MODEL = "openai/gpt-oss-120b";

type NaraHistoryMessage = {
  role: "user" | "model";
  content: string;
};

function getErrorStatus(error: unknown): number | undefined {
  const err = error as {
    status?: number | string;
    statusCode?: number | string;
    code?: number | string;
    message?: string;
  };

  const status = Number(
    err?.status ?? err?.statusCode ??
    (typeof err?.code === "number" ? err.code : NaN)
  );

  if (Number.isFinite(status)) return status;

  const message = String(err?.message || error).toLowerCase();

  if (message.includes("429") || message.includes("resource_exhausted")) {
    return 429;
  }

  if (message.includes("503") || message.includes("unavailable")) {
    return 503;
  }

  if (message.includes("500")) return 500;

  return undefined;
}

function canUseFallback(error: unknown): boolean {
  const status = getErrorStatus(error);

  return (
    status === 408 ||
    status === 429 ||
    (status !== undefined && status >= 500)
  );
}


async function prepareGeminiStream(
  ai: GoogleGenAI,
  message: string,
  history: NaraHistoryMessage[]
) {
  const models = [
    "gemini-3.8-flash",
    "gemini-3.5-flash-lite",
  ];

  for (let index = 0; index < models.length; index++) {
    const model = models[index];
    const controller = new AbortController();

    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        controller.abort();

        const timeoutError = new Error(
          `Gemini ${model} tidak mengirim respons dalam 12 detik.`
        ) as Error & { status: number };

        timeoutError.status = 408;
        reject(timeoutError);
      }, 12_000);
    });

    try {
      console.log(`Nara menggunakan Gemini: ${model}`);

      const result = await Promise.race([
        ai.models.generateContentStream({
          model,
          contents: [
            ...history.map((item) => ({
              role: item.role,
              parts: [{ text: item.content }],
            })),
            {
              role: "user",
              parts: [{ text: message }],
            },
          ],
          config: {
            maxOutputTokens: 1024,
            systemInstruction: SYSTEM_INSTRUCTION,
            abortSignal: controller.signal,
          },
        }),
        timeoutPromise,
      ]);

      const iterator = result[Symbol.asyncIterator]();

      while (true) {
        const next = await Promise.race([
          iterator.next(),
          timeoutPromise,
        ]);

        if (next.done) {
          if (timeoutId) clearTimeout(timeoutId);

          return {
            iterator,
            firstText: "",
          };
        }

        const firstText = next.value.text;

        if (firstText) {
          if (timeoutId) clearTimeout(timeoutId);

          console.log(`Nara mulai merespons melalui ${model}.`);

          return {
            iterator,
            firstText,
          };
        }
      }
    } catch (error) {
      if (timeoutId) clearTimeout(timeoutId);

      const status = getErrorStatus(error);

      if (
        index === 0 &&
        (status === 503 || status === 408)
      ) {
        console.warn(
          `Gemini utama gagal atau timeout (${status}). Mencoba Gemini Lite...`
        );
        continue;
      }

      throw error;
    }
  }

  throw new Error("Semua model Gemini tidak tersedia.");
}


async function createGroqStream(
  message: string,
  apiKey: string,
  history: NaraHistoryMessage[]
) {
  console.warn("Nara beralih ke provider cadangan: Groq");

  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
messages: [
  {
    role: "system",
    content: SYSTEM_INSTRUCTION,
  },
  ...history.map((item) => ({
    role: item.role === "model" ? "assistant" : "user",
    content: item.content,
  })),
  {
    role: "user",
    content: message,
  },
],
        max_completion_tokens: 1024,
        stream: true,
      }),
    }
  );

  if (!response.ok) {
    const errorBody = await response.text();

    console.error("Groq API Error:", response.status, errorBody);

    throw new Error(
      `Provider cadangan tidak tersedia (${response.status}).`
    );
  }

  if (!response.body) {
    throw new Error("Streaming Groq tidak tersedia.");
  }

  return response.body;
}

export async function POST(request: Request) {
  try {
const body = await request.json();
const message = body?.message;

const rawHistory = Array.isArray(body?.history)
  ? body.history
  : [];

const history: NaraHistoryMessage[] = rawHistory
  .slice(-20)
  .filter(
    (item: any) =>
      item &&
      (item.role === "user" || item.role === "assistant") &&
      typeof item.content === "string" &&
      item.content.trim()
  )
  .map((item: any) => ({
    role: item.role === "assistant" ? "model" : "user",
    content: item.content.trim().slice(0, 4000),
  }));

    if (typeof message !== "string" || !message.trim()) {
      return NextResponse.json(
        { error: "Pesan tidak boleh kosong." },
        { status: 400 }
      );
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    const groqKey = process.env.GROQ_API_KEY;

    if (!geminiKey && !groqKey) {
      return NextResponse.json(
        {
          error: "Konfigurasi API Nara belum tersedia di server.",
        },
        { status: 500 }
      );
    }

    let geminiPrepared: Awaited<
      ReturnType<typeof prepareGeminiStream>
    > | null = null;

    let groqBody: ReadableStream<Uint8Array> | null = null;

    // 1. COBA GEMINI TERLEBIH DAHULU
    if (geminiKey) {
      try {
        const ai = new GoogleGenAI({ apiKey: geminiKey });

geminiPrepared = await prepareGeminiStream(
  ai,
  message.trim(),
  history
);
      } catch (error) {
        console.error("Gemini gagal:", error);

        if (!canUseFallback(error)) {
          throw error;
        }

        console.warn(
          "Gemini mengalami gangguan atau batas kuota. Beralih ke Groq..."
        );
      }
    }

    // 2. JIKA GEMINI GAGAL, COBA GROQ
    if (!geminiPrepared) {
      if (!groqKey) {
        throw new Error(
          "Gemini sedang tidak tersedia dan API cadangan Groq belum dikonfigurasi."
        );
      }

groqBody = await createGroqStream(
  message.trim(),
  groqKey,
  history
);
    }

    // 3. KIRIM STREAMING KE FRONTEND
    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        try {
          if (geminiPrepared) {
            // Kirim potongan pertama yang sudah disiapkan.
            if (geminiPrepared.firstText) {
              controller.enqueue(
                encoder.encode(geminiPrepared.firstText)
              );
            }

            // Lanjutkan streaming Gemini.
           // Lanjutkan streaming Gemini.
let geminiFinishReason = "UNKNOWN";

while (true) {
  const next = await geminiPrepared.iterator.next();

  if (next.done) break;

  const chunk = next.value;

  const finishReason =
    chunk.candidates?.[0]?.finishReason;

  if (finishReason) {
    geminiFinishReason = String(finishReason);
  }

  const text = chunk.text;

  if (text) {
    controller.enqueue(encoder.encode(text));
  }
}

console.log(
  "Nara Gemini finishReason:",
  geminiFinishReason
);
          } else if (groqBody) {
            // Baca format SSE dari Groq dan ubah menjadi
            // teks biasa agar kompatibel dengan frontend NASKAH.
            const reader = groqBody.getReader();
            const decoder = new TextDecoder();

            let buffer = "";

            function processLine(line: string) {
              const trimmed = line.trim();

              if (!trimmed.startsWith("data:")) return;

              const payload = trimmed.slice(5).trim();

              if (!payload || payload === "[DONE]") return;

              try {
                const data = JSON.parse(payload);
                const text =
                  data.choices?.[0]?.delta?.content;

                if (typeof text === "string" && text) {
                  controller.enqueue(encoder.encode(text));
                }
              } catch {
                // Abaikan baris SSE yang bukan JSON.
              }
            }

            while (true) {
              const { done, value } = await reader.read();

              if (done) break;

              buffer += decoder.decode(value, {
                stream: true,
              });

              const lines = buffer.split("\n");
              buffer = lines.pop() || "";

              for (const line of lines) {
                processLine(line);
              }
            }

            buffer += decoder.decode();

            if (buffer.trim()) {
              processLine(buffer);
            }

            reader.releaseLock();
          }

          controller.close();
        } catch (error) {
          console.error("Kesalahan streaming Nara:", error);
          controller.error(error);
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    console.error("Kesalahan API Nara:", error);

    return NextResponse.json(
      {
        error:
          "Nara sedang mengalami gangguan. Silakan coba kembali.",
      },
      { status: 503 }
    );
  }
}
