
import { NextResponse } from "next/server";
import { verifyAdmin } from "../../../lib/admin-server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const auth = await verifyAdmin(request);

    if (!auth) {
      return NextResponse.json(
        { error: "Akses admin ditolak." },
        { status: 403 }
      );
    }

    const db = auth.adminClient;

    const [
      teachersResult,
      studentsCountResult,
      teachersCountResult,
      pendingCountResult,
      approvedCountResult,
      activityResult,
    ] = await Promise.all([
      db
        .from("profiles")
        .select(
          "id, full_name, role, approved, institution, whatsapp_phone, whatsapp_opt_in, created_at"
        )
        .eq("role", "guru")
        .order("created_at", { ascending: false }),

      db
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "murid"),

      db
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "guru"),

      db
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "guru")
        .eq("approved", false),

      db
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "guru")
        .eq("approved", true),

      db
        .from("profiles")
        .select("id, full_name, role, approved, created_at")
        .in("role", ["murid", "guru"])
        .order("created_at", { ascending: false })
        .limit(8),
    ]);

    const errors = [
      teachersResult.error,
      studentsCountResult.error,
      teachersCountResult.error,
      pendingCountResult.error,
      approvedCountResult.error,
      activityResult.error,
    ].filter(Boolean);

    if (errors.length > 0) {
      console.error("Admin dashboard query errors:", errors);

      return NextResponse.json(
        { error: "Gagal mengambil data dashboard." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      teachers: teachersResult.data ?? [],

      stats: {
        totalStudents: studentsCountResult.count ?? 0,
        totalTeachers: teachersCountResult.count ?? 0,
        pendingTeachers: pendingCountResult.count ?? 0,
        approvedTeachers: approvedCountResult.count ?? 0,
      },

      recentActivity: activityResult.data ?? [],
    });
  } catch (error) {
    console.error("Admin teachers API error:", error);

    return NextResponse.json(
      { error: "Terjadi kesalahan pada server." },
      { status: 500 }
    );
  }
}
