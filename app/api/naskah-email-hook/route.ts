
import { Webhook } from "standardwebhooks";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

type EmailHookPayload = {
  user?: {
    email?: string;
  };
  email_data?: {
    token_hash?: string;
    redirect_to?: string;
    site_url?: string;
    email_action_type?: string;
  };
};

export async function POST(request: Request) {
  const hookSecret = process.env.SUPABASE_SEND_EMAIL_HOOK_SECRET;
  const bridgeUrl = process.env.NASKAH_EMAIL_BRIDGE_URL;
  const bridgeSecret = process.env.NASKAH_EMAIL_BRIDGE_SECRET;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

  if (!hookSecret || !bridgeUrl || !bridgeSecret || !supabaseUrl) {
    return NextResponse.json(
      { error: "Konfigurasi email hook belum lengkap." },
      { status: 500 }
    );
  }

  const rawBody = await request.text();

  let payload: EmailHookPayload;

  try {
    const secret = hookSecret.replace(/^v1,whsec_/, "");
    const webhook = new Webhook(secret);

    payload = webhook.verify(
      rawBody,
      Object.fromEntries(request.headers.entries())
    ) as EmailHookPayload;
  } catch {
    return NextResponse.json(
      { error: "Verifikasi webhook gagal." },
      { status: 401 }
    );
  }

  const email = payload.user?.email;
  const emailData = payload.email_data;
  const actionType = emailData?.email_action_type;

  if (!email || !emailData?.token_hash) {
    return NextResponse.json(
      { error: "Payload email tidak lengkap." },
      { status: 400 }
    );
  }

  if (actionType !== "signup" && actionType !== "recovery") {
    return NextResponse.json(
      { error: "Jenis email belum didukung: " + actionType },
      { status: 400 }
    );
  }

  try {
    const response = await fetch(bridgeUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        bridgeSecret,
        event: payload,
        supabaseUrl,
      }),
      cache: "no-store",
    });

    const result = await response.json().catch(() => null);

    if (!response.ok || result?.ok !== true) {
      console.error("NASKAH email bridge error:", result);

      return NextResponse.json(
        { error: "Layanan pengiriman email gagal." },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("NASKAH email bridge request failed:", error);

    return NextResponse.json(
      { error: "Tidak dapat menghubungi layanan email." },
      { status: 502 }
    );
  }
}
