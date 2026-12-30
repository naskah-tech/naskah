
import { NextResponse } from "next/server";
import { verifyAdmin } from "../../../lib/admin-server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const auth = await verifyAdmin(request);

    if (!auth) {
      return NextResponse.json(
        { error: "Akses admin ditolak." },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => null);
    const teacherId = body?.teacherId;

    if (
      typeof teacherId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        teacherId
      )
    ) {
      return NextResponse.json(
        { error: "ID guru tidak valid." },
        { status: 400 }
      );
    }

    // Pastikan target benar-benar akun guru.
    const { data: teacher, error: lookupError } =
      await auth.adminClient
        .from("profiles")
        .select("id, role, approved")
        .eq("id", teacherId)
        .maybeSingle();

    if (lookupError) {
      console.error("Teacher lookup error:", lookupError);

      return NextResponse.json(
        { error: "Gagal memeriksa akun guru." },
        { status: 500 }
      );
    }

    if (!teacher || teacher.role !== "guru") {
      return NextResponse.json(
        { error: "Akun guru tidak ditemukan." },
        { status: 404 }
      );
    }

    if (teacher.approved) {
      return NextResponse.json({
        ok: true,
        message: "Akun guru sudah disetujui sebelumnya.",
      });
    }

    const { error: updateError } =
      await auth.adminClient
        .from("profiles")
        .update({ approved: true })
        .eq("id", teacherId)
        .eq("role", "guru")
        .eq("approved", false);

    if (updateError) {
      console.error("Teacher approval error:", updateError);

      return NextResponse.json(
        { error: "Gagal menyetujui akun guru." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      message: "Akun guru berhasil disetujui.",
    });
  } catch (error) {
    console.error("Admin approval API error:", error);

    return NextResponse.json(
      { error: "Terjadi kesalahan pada server." },
      { status: 500 }
    );
  }
}
