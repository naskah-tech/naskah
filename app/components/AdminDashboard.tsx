
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../lib/supabase";

type Teacher = {
  id: string;
  full_name: string | null;
  role: string;
  approved: boolean;
  institution: string | null;
  whatsapp_phone: string | null;
  whatsapp_opt_in: boolean;
  created_at: string;
};

type AdminStats = {
  totalStudents: number;
  totalTeachers: number;
  pendingTeachers: number;
  approvedTeachers: number;
};

type RegistrationActivity = {
  id: string;
  full_name: string | null;
  role: "murid" | "guru";
  approved: boolean;
  created_at: string;
};

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }

    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";

    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();

    const copied = document.execCommand("copy");
    document.body.removeChild(textarea);

    return copied;
  } catch {
    return false;
  }
}

export default function AdminDashboard() {
  const router = useRouter();

  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [stats, setStats] = useState<AdminStats>({
  totalStudents: 0,
  totalTeachers: 0,
  pendingTeachers: 0,
  approvedTeachers: 0,
});

const [recentActivity, setRecentActivity] = useState<
  RegistrationActivity[]
>([]);
  const [loading, setLoading] = useState(true);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadTeachers = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        router.replace("/login/admin");
        return;
      }

      const response = await fetch("/api/admin/teachers", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        cache: "no-store",
      });

      const result = await response.json();

      if (response.status === 403 || response.status === 401) {
        setError("Akses ditolak. Silakan masuk menggunakan akun administrator.");
        return;
      }

      if (!response.ok) {
        throw new Error(result.error || "Gagal mengambil data guru.");
      }

      setTeachers(result.teachers ?? []);
    setStats(result.stats);
    setRecentActivity(result.recentActivity ?? []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan saat mengambil data."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadTeachers();
  }, [loadTeachers]);

  const pendingCount = teachers.filter(
    (teacher) => !teacher.approved
  ).length;

  const approvedCount = teachers.filter(
    (teacher) => teacher.approved
  ).length;

  const filteredTeachers = useMemo(() => {
    return teachers.filter((teacher) => {
      const keyword = search.toLowerCase();

      const matchesSearch =
        (teacher.full_name ?? "").toLowerCase().includes(keyword) ||
        (teacher.institution ?? "").toLowerCase().includes(keyword) ||
        (teacher.whatsapp_phone ?? "").includes(keyword);

      const matchesFilter =
        filter === "all" ||
        (filter === "pending" && !teacher.approved) ||
        (filter === "approved" && teacher.approved);

      return matchesSearch && matchesFilter;
    });
  }, [teachers, search, filter]);

  async function approveTeacher(teacherId: string) {
    setApprovingId(teacherId);
    setMessage("");
    setError("");

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        router.replace("/login/admin");
        return;
      }

      const response = await fetch("/api/admin/approve", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ teacherId }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Persetujuan gagal.");
      }

      setMessage("Akun guru berhasil disetujui.");
      await loadTeachers();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menyetujui akun."
      );
    } finally {
      setApprovingId(null);
    }
  }

async function copyWhatsAppPhone(teacher: Teacher) {
  const phone = teacher.whatsapp_phone?.trim();

  if (!phone) {
    setError("Nomor WhatsApp tidak tersedia.");
    setMessage("");
    return;
  }

  const copied = await copyText(phone);

  if (copied) {
    setMessage(`Nomor WhatsApp ${teacher.full_name || "guru"} berhasil disalin!`);
    setError("");
  } else {
    setError("Nomor gagal disalin. Silakan salin secara manual.");
    setMessage("");
  }
}

async function copyWhatsAppTemplate(teacher: Teacher) {
  const name = teacher.full_name?.trim() || "Bapak/Ibu";

  const template = `Halo, Bapak/Ibu ${name}! 👋

Terima kasih telah mendaftarkan diri di NASKAH.

Akun pembimbing Anda telah berhasil disetujui dan kini dapat digunakan untuk mengakses seluruh fitur NASKAH.

Silakan login menggunakan email dan kata sandi yang telah didaftarkan.

Selamat bergabung bersama NASKAH! 🎉`;

  const copied = await copyText(template);

  if (copied) {
    setMessage(`Template WhatsApp untuk ${name} berhasil disalin!`);
    setError("");
  } else {
    setError("Template gagal disalin. Silakan coba kembali.");
    setMessage("");
  }
}

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/login/admin");
    router.refresh();
  }

  function formatDate(date: string) {
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(date));
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#F6EFE3",
        color: "#2B1A1D",
        fontFamily: "Arial, sans-serif",
      }}
    >
      <header
        style={{
          background: "#7B1E2B",
          color: "white",
          padding: "20px 5%",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <div>
          <div style={{ fontWeight: 800, letterSpacing: 3 }}>
            NASKAH
          </div>
          <div style={{ fontSize: 13, opacity: 0.8 }}>
            Administrator Dashboard
          </div>
        </div>

        <button
          onClick={handleLogout}
          style={{
            padding: "10px 16px",
            background: "transparent",
            color: "white",
            border: "1px solid rgba(255,255,255,.5)",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          Keluar
        </button>
      </header>

      <div
        style={{
          maxWidth: 1200,
          margin: "0 auto",
          padding: "36px 5%",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 16,
            flexWrap: "wrap",
            marginBottom: 28,
          }}
        >
          <div>
            <p
              style={{
                color: "#A62639",
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: 2,
              }}
            >
              PANEL PENGELOLAAN
            </p>
            <h1 style={{ fontSize: 30, margin: "6px 0" }}>
              Dashboard Admin
            </h1>
            <p style={{ color: "#6E5A5E", margin: 0 }}>
              Kelola pendaftaran dan persetujuan akun pembimbing.
            </p>
          </div>

          <button
            onClick={() => void loadTeachers()}
            disabled={loading}
            style={{
              padding: "11px 17px",
              border: "1px solid #D8C9BD",
              borderRadius: 9,
              background: "white",
              cursor: "pointer",
            }}
          >
            {loading ? "Memuat..." : "↻ Perbarui data"}
          </button>
        </div>

        {error && (
          <div
            role="alert"
            style={{
              padding: 14,
              background: "#FDEBEC",
              color: "#A62639",
              borderRadius: 9,
              marginBottom: 18,
            }}
          >
            {error}
          </div>
        )}

        {message && (
          <div
            role="status"
            style={{
              padding: 14,
              background: "#E8F5EC",
              color: "#246B3B",
              borderRadius: 9,
              marginBottom: 18,
            }}
          >
            {message}
          </div>
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
            gap: 16,
            marginBottom: 32,
          }}
        >
 {[
  {
    label: "Total Pengguna",
    value: stats.totalStudents + stats.totalTeachers,
  },
  {
    label: "Total Murid",
    value: stats.totalStudents,
  },
  {
    label: "Total Guru",
    value: stats.totalTeachers,
  },
  {
    label: "Menunggu Persetujuan",
    value: stats.pendingTeachers,
  },
  {
    label: "Guru Disetujui",
    value: stats.approvedTeachers,
  },
].map((stat) => (
  <section
    key={stat.label}
    style={{
      background: "white",
      padding: 22,
      borderRadius: 13,
      border: "1px solid #E9DED3",
    }}
  >
    <p style={{ color: "#6E5A5E", margin: 0, fontSize: 13 }}>
      {stat.label}
    </p>

    <div
      style={{
        fontSize: 32,
        fontWeight: 800,
        marginTop: 10,
        color: "#7B1E2B",
      }}
    >
      {loading ? "—" : stat.value}
    </div>
  </section>
))}
        </div>


<section
  style={{
    background: "white",
    borderRadius: 14,
    padding: 22,
    border: "1px solid #E9DED3",
    marginBottom: 24,
  }}
>
  <h2 style={{ margin: "0 0 6px", fontSize: 20 }}>
    Aktivitas Pendaftaran Terbaru
  </h2>

  <p style={{ color: "#6E5A5E", fontSize: 13, margin: "0 0 18px" }}>
    Delapan akun terakhir yang mendaftar di NASKAH.
  </p>

  {loading ? (
    <p style={{ color: "#6E5A5E" }}>Memuat aktivitas...</p>
  ) : recentActivity.length === 0 ? (
    <p style={{ color: "#6E5A5E" }}>
      Belum ada aktivitas pendaftaran.
    </p>
  ) : (
    <div style={{ display: "grid", gap: 12 }}>
      {recentActivity.map((activity) => (
        <div
          key={activity.id}
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            padding: "13px 0",
            borderBottom: "1px solid #F0E8E0",
          }}
        >
          <div>
            <strong style={{ fontSize: 14 }}>
              {activity.full_name || "Nama belum tersedia"}
            </strong>

            <p
              style={{
                margin: "5px 0 0",
                color: "#6E5A5E",
                fontSize: 12,
              }}
            >
              {activity.role === "guru" ? "Guru" : "Murid"}
              {" · "}
              {new Intl.DateTimeFormat("id-ID", {
                dateStyle: "medium",
                timeStyle: "short",
              }).format(new Date(activity.created_at))}
            </p>
          </div>

          <span
            style={{
              padding: "6px 10px",
              borderRadius: 20,
              fontSize: 11,
              fontWeight: 700,
              background:
                activity.role === "murid"
                  ? "#EAF1FC"
                  : activity.approved
                    ? "#E8F5EC"
                    : "#FFF2D9",
              color:
                activity.role === "murid"
                  ? "#315A91"
                  : activity.approved
                    ? "#246B3B"
                    : "#946200",
            }}
          >
            {activity.role === "murid"
              ? "Murid Terdaftar"
              : activity.approved
                ? "Guru Disetujui"
                : "Menunggu Persetujuan"}
          </span>
        </div>
      ))}
    </div>
  )}
</section>

        <section
          style={{
            background: "white",
            borderRadius: 14,
            padding: 22,
            border: "1px solid #E9DED3",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 16,
              flexWrap: "wrap",
              marginBottom: 20,
            }}
          >
            <div>
              <h2 style={{ margin: "0 0 6px", fontSize: 20 }}>
                Pendaftaran Guru
              </h2>
              <p style={{ color: "#6E5A5E", fontSize: 13, margin: 0 }}>
                Daftar akun pembimbing yang terdaftar di NASKAH.
              </p>
            </div>

            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              style={{
                padding: 11,
                border: "1px solid #D8C9BD",
                borderRadius: 8,
                background: "white",
              }}
            >
              <option value="all">Semua akun</option>
              <option value="pending">Menunggu persetujuan</option>
              <option value="approved">Sudah disetujui</option>
            </select>
          </div>

          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari nama, institusi, atau nomor WhatsApp..."
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: 13,
              border: "1px solid #D8C9BD",
              borderRadius: 9,
              marginBottom: 20,
            }}
          />

          {loading ? (
            <p style={{ color: "#6E5A5E" }}>Memuat daftar guru...</p>
          ) : filteredTeachers.length === 0 ? (
            <div
              style={{
                padding: 35,
                textAlign: "center",
                color: "#6E5A5E",
                background: "#FBF7EE",
                borderRadius: 10,
              }}
            >
              Tidak ada akun guru yang ditemukan.
            </div>
          ) : (
            <div style={{ display: "grid", gap: 14 }}>
              {filteredTeachers.map((teacher) => (
                <article
                  key={teacher.id}
                  style={{
                    border: "1px solid #E9DED3",
                    borderRadius: 11,
                    padding: 18,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <h3 style={{ margin: "0 0 7px", fontSize: 17 }}>
                        {teacher.full_name || "Nama belum tersedia"}
                      </h3>

                      <p style={{ margin: "4px 0", color: "#6E5A5E", fontSize: 13 }}>
                        Institusi: {teacher.institution || "Belum diisi"}
                      </p>

                      <p style={{ margin: "4px 0", color: "#6E5A5E", fontSize: 13 }}>
                        WhatsApp: {teacher.whatsapp_phone || "Belum diisi"}
                      </p>

                      <p style={{ margin: "4px 0", color: "#6E5A5E", fontSize: 13 }}>
                        Persetujuan kontak:{" "}
                        {teacher.whatsapp_opt_in ? "Ya" : "Tidak"}
                      </p>

                      <p style={{ margin: "4px 0", color: "#6E5A5E", fontSize: 12 }}>
                        Mendaftar: {formatDate(teacher.created_at)}
                      </p>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                      <span
                        style={{
                          padding: "7px 11px",
                          borderRadius: 20,
                          textAlign: "center",
                          fontSize: 12,
                          fontWeight: 700,
                          background: teacher.approved ? "#E8F5EC" : "#FFF2D9",
                          color: teacher.approved ? "#246B3B" : "#946200",
                        }}
                      >
                        {teacher.approved ? "Disetujui" : "Menunggu"}
                      </span>

 {teacher.whatsapp_opt_in && teacher.whatsapp_phone && (
  <button
    onClick={() => void copyWhatsAppPhone(teacher)}
    style={{
      padding: "10px 13px",
      border: "1px solid #7B1E2B",
      borderRadius: 8,
      background: "white",
      color: "#7B1E2B",
      fontWeight: 700,
      cursor: "pointer",
    }}
  >
    Salin Nomor WA
  </button>
)}

{teacher.approved &&
  teacher.whatsapp_opt_in &&
  teacher.whatsapp_phone && (
    <button
      onClick={() => void copyWhatsAppTemplate(teacher)}
      style={{
        padding: "10px 13px",
        border: "1px solid #246B3B",
        borderRadius: 8,
        background: "white",
        color: "#246B3B",
        fontWeight: 700,
        cursor: "pointer",
      }}
    >
      Salin Template WA
    </button>
  )}

{!teacher.approved && (
  <button
    onClick={() => void approveTeacher(teacher.id)}
    disabled={approvingId !== null}
    style={{
      padding: "10px 13px",
      border: "none",
      borderRadius: 8,
      background: "#7B1E2B",
      color: "white",
      fontWeight: 700,
      cursor: "pointer",
      opacity: approvingId !== null ? 0.6 : 1,
    }}
  >
    {approvingId === teacher.id
      ? "Menyetujui..."
      : "Setujui akun"}
  </button>
)}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
