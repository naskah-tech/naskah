"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../lib/supabase";
import { avatarStyle } from "../lib/avatar";
import GuruSettings from "./components/GuruSettings";

import type {
  Assignment,
  ClassRoom,
  CommentStatus,
  DocComment,
  ReviewStatus,
  Student,
  StudentDoc,
} from "../lib/types";
import {
  addComment,
  deleteComment,
  getComments,
  getStudentDocs,
  getStudents,
  setCommentStatus,
  setDocReviewStatus,
} from "../lib/mock-data";
import type { SuggestionItem } from "../lib/suggestions";
import GuruReview from "./components/GuruReview";
import GuruAssignments from "./components/GuruAssignments";
import GuruClasses from "./components/GuruClasses";
import GuruSidebar, { type GuruView } from "./components/GuruSidebar";
import GuruDashboard from "./components/GuruDashboard";
import ComingSoon from "./components/ComingSoon";
import "./guru.css";

const viewLabels: Record<GuruView, string> = {
  dashboard: "Dashboard",
  classes: "Kelas Saya",
  assignments: "Tugas",
  review: "Tinjau Naskah",
  settings: "Pengaturan",
};

export default function GuruPage() {
  const router = useRouter();

  const [activeView, setActiveView] = useState<GuruView>("dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [today, setToday] = useState("");
  const [authorized, setAuthorized] = useState(false);

  const [teacherName, setTeacherName] = useState("Guru NASKAH");
  const [teacherEmail, setTeacherEmail] = useState("Akun pembimbing");

  const [teacherBio, setTeacherBio] = useState("Membimbing karya, satu kalimat demi kalimat.");
  const [avatarColor, setAvatarColor] = useState("#d7b36a");

  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [docs, setDocs] = useState<StudentDoc[]>([]);
  const [comments, setComments] = useState<DocComment[]>([]);

  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  function toast(message: string) {
    setToastMessage(message);
    window.setTimeout(() => setToastMessage(""), 2400);
  }

  function changeView(view: GuruView) {
    setActiveView(view);
    setSidebarOpen(false);
  }

  // Judul tab browser mengikuti halaman
  useEffect(() => {
    document.title = `${viewLabels[activeView]} · Pembimbing`;
  }, [activeView]);

  // Sesi login + tanggal
  useEffect(() => {
    setToday(
      new Intl.DateTimeFormat("id-ID", {
        weekday: "short",
        day: "numeric",
        month: "short",
      }).format(new Date())
    );

    let cancelled = false;

    async function loadSession() {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (cancelled) return;

    if (error) {
      console.error("Gagal membaca sesi:", error.message);
      return;
    }

    const user = data.session?.user;

    if (!user) {
      router.replace("/login/guru");
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role, approved")
      .eq("id", user.id)
      .maybeSingle();

    if (cancelled) return;

    if (
      profileError ||
      !profile ||
      profile.role !== "guru" ||
      profile.approved !== true
    ) {
      // murid dikembalikan ke ruangnya, sisanya ke login guru
      router.replace(profile?.role === "murid" ? "/murid" : "/login/guru");
      return;
    }

    setTeacherName(
      user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        "Guru NASKAH"
    );
    setTeacherEmail(user.email || "Akun pembimbing");
    setTeacherBio(
  user.user_metadata?.bio || "Membimbing karya, satu kalimat demi kalimat."
);
    setAuthorized(true);
  } catch (error) {
    console.error("Gagal memuat sesi:", error);
  }
}

    loadSession();

    return () => {
      cancelled = true;
    };
  }, [router]);


  
  // Data kelas, tugas, murid, dan naskah dari Supabase
  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      try {
        // 1. Identifikasi guru yang sedang login.
        const { data: userData, error: userError } =
          await supabase.auth.getUser();

        if (userError) throw userError;

        const user = userData.user;
        if (!user) return;

        // 2. Ambil kelas dan tugas milik guru.
        const [
          { data: classRows, error: classError },
          { data: assignmentRows, error: assignmentError },
        ] = await Promise.all([
          supabase
            .from("classes")
            .select("id, name, subject, join_code")
            .eq("teacher_id", user.id)
            .order("created_at", { ascending: true }),

supabase
  .from("assignments")
  .select("id, class_id, title, instructions, due_date, format_rules")
  .eq("teacher_id", user.id)
  .order("created_at", { ascending: true }),
        ]);

        if (classError) throw classError;
        if (assignmentError) throw assignmentError;

        const classIds = (classRows || []).map(
          (item) => item.id
        );

        // 3. Bentuk data kelas.
        const mappedClasses: ClassRoom[] = (
          classRows || []
        ).map((item) => ({
          id: item.id,
          name: item.name,
          subject: item.subject || "",
          code: item.join_code || "",
          studentIds: [],
        }));

        // 4. Bentuk data tugas.
const mappedAssignments: Assignment[] = (
  assignmentRows || []
).map((item) => ({
  id: item.id,
  classId: item.class_id,
  title: item.title,
  instructions: item.instructions || "",
  dueDate: item.due_date,
  formatRules: item.format_rules || undefined,
}));

        // 5. Ambil murid, submission/naskah, dan komentar.
        const [studentData, docData, commentData] =
          await Promise.all([
            getStudents(classIds),
            getStudentDocs(user.id),
            getComments(),
          ]);

        if (cancelled) return;

        // 6. Masukkan daftar murid ke masing-masing kelas.
        const finalClasses = mappedClasses.map((room) => ({
          ...room,
          studentIds: studentData
            .filter((student) =>
              student.classIds.includes(room.id)
            )
            .map((student) => student.id),
        }));

        // 7. Simpan seluruh data ke state.
        setClasses(finalClasses);
        setStudents(studentData);
        setAssignments(mappedAssignments);
        setDocs(docData);
        setComments(commentData);

        console.log("Data guru berhasil dimuat:", {
          classes: finalClasses.length,
          students: studentData.length,
          assignments: mappedAssignments.length,
          submissions: docData.length,
        });

      } catch (error) {
        console.error("Gagal memuat data:", error);

        if (!cancelled) {
          toast("Gagal memuat data dari database.");
        }
      }
    }

    loadData();

    return () => {
      cancelled = true;
    };
  }, []);


  // Sinkronkan submission terbaru saat guru membuka Tinjau Naskah.
  useEffect(() => {
    if (!authorized || activeView !== "review") return;

    let cancelled = false;
    let refreshing = false;

    async function refreshReviewData() {
      if (refreshing) return;
      refreshing = true;

      try {
        const { data: userData, error: userError } =
          await supabase.auth.getUser();

        if (userError) throw userError;
        if (!userData.user) return;

        const [latestDocs, latestComments] = await Promise.all([
          getStudentDocs(userData.user.id),
          getComments(),
        ]);

        if (cancelled) return;

        setDocs(latestDocs);
        setComments(latestComments);
      } catch (error) {
        console.error("Gagal menyegarkan tinjauan:", error);
      } finally {
        refreshing = false;
      }
    }

    // Muat ulang ketika menu Tinjau Naskah dibuka.
    void refreshReviewData();

    // Muat ulang ketika guru kembali ke tab browser.
    const handleFocus = () => {
      void refreshReviewData();
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void refreshReviewData();
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);

    // Pantau perubahan submission dari database.
    const channel = supabase
      .channel("guru-submission-refresh")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "submissions",
        },
        () => {
          void refreshReviewData();
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener(
        "visibilitychange",
        handleVisibility
      );
      void supabase.removeChannel(channel);
    };
  }, [authorized, activeView]);


  async function logout() {
    setLoggingOut(true);

    try {
      const { error } = await supabase.auth.signOut();

      if (error) {
        toast("Gagal keluar: " + error.message);
        return;
      }

      setLogoutOpen(false);
      router.replace("/login/guru");
    } catch (error) {
      console.error("Gagal keluar:", error);
      toast("Gagal keluar. Silakan coba lagi.");
    } finally {
      setLoggingOut(false);
    }
  }

  function makeClassCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "NSK-";

  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }

  return code;
}

async function getTeacherId() {
  const { data, error } = await supabase.auth.getUser();

  if (error) throw error;
  if (!data.user) throw new Error("Sesi guru tidak ditemukan.");

  return data.user.id;
}

async function handleCreateClass(input: {
  name: string;
  subject: string;
}) {
  const teacherId = await getTeacherId();

  const { data, error } = await supabase
    .from("classes")
    .insert({
      teacher_id: teacherId,
      name: input.name,
      subject: input.subject,
      join_code: makeClassCode(),
    })
    .select("id, name, subject, join_code")
    .single();

  if (error) throw error;

  const room: ClassRoom = {
    id: data.id,
    name: data.name,
    subject: data.subject || "",
    code: data.join_code || "",
    studentIds: [],
  };

  setClasses((previous) => [...previous, room]);
  toast(`Kelas ${room.name} dibuat. Kode: ${room.code}`);
}

async function handleUpdateClass(
  id: string,
  input: { name: string; subject: string }
) {
  const teacherId = await getTeacherId();

  const { data, error } = await supabase
    .from("classes")
    .update({
      name: input.name,
      subject: input.subject,
    })
    .eq("id", id)
    .eq("teacher_id", teacherId)
    .select("id, name, subject, join_code")
    .single();

  if (error) throw error;

  setClasses((previous) =>
    previous.map((item) =>
      item.id === id
        ? {
            ...item,
            name: data.name,
            subject: data.subject || "",
            code: data.join_code || "",
          }
        : item
    )
  );

  toast("Kelas berhasil diperbarui.");
}

async function handleRegenerateCode(id: string) {
  const teacherId = await getTeacherId();

  const { data, error } = await supabase
    .from("classes")
    .update({ join_code: makeClassCode() })
    .eq("id", id)
    .eq("teacher_id", teacherId)
    .select("join_code")
    .single();

  if (error) throw error;

  const code = data.join_code;

  setClasses((previous) =>
    previous.map((item) =>
      item.id === id ? { ...item, code } : item
    )
  );

  toast(`Kode baru: ${code}`);
}

async function handleDeleteClass(id: string) {
  const teacherId = await getTeacherId();

  const { error } = await supabase
    .from("classes")
    .delete()
    .eq("id", id)
    .eq("teacher_id", teacherId);

  if (error) throw error;

  setClasses((previous) =>
    previous.filter((item) => item.id !== id)
  );

  setAssignments((previous) =>
    previous.filter((item) => item.classId !== id)
  );

  setDocs((previous) =>
    previous.filter((item) => item.classId !== id)
  );

  toast("Kelas berhasil dihapus.");
}

async function getCurrentTeacherId() {
  const { data, error } = await supabase.auth.getUser();

  if (error) throw error;
  if (!data.user) throw new Error("Sesi guru tidak ditemukan.");

  return data.user.id;
}

async function handleCreateAssignment(input: Omit<Assignment, "id">) {
  const teacherId = await getCurrentTeacherId();

  const { data, error } = await supabase
    .from("assignments")
.insert({
  class_id: input.classId,
  teacher_id: teacherId,
  title: input.title,
  instructions: input.instructions,
  due_date: input.dueDate,
  format_rules: input.formatRules ?? null,
})
    .select("id, class_id, title, instructions, due_date, format_rules")
    .single();

  if (error) throw error;

  const item: Assignment = {
    id: data.id,
    classId: data.class_id,
    title: data.title,
    instructions: data.instructions || "",
    dueDate: data.due_date,
    formatRules: data.format_rules || undefined,
  };

  setAssignments((previous) => [...previous, item]);
  toast("Tugas berhasil dibuat.");
}

async function handleUpdateAssignment(
  id: string,
  input: Omit<Assignment, "id">
) {
  try {
    const teacherId = await getCurrentTeacherId();

    const { data, error } = await supabase
      .from("assignments")
      .update({
        class_id: input.classId,
        title: input.title,
        instructions: input.instructions,
        due_date: input.dueDate || null,
        format_rules: input.formatRules ?? null,
      })
      .eq("id", id)
      .eq("teacher_id", teacherId)
      .select("id, class_id, title, instructions, due_date, format_rules")
      .single();

    if (error) throw error;

    setAssignments((previous) =>
      previous.map((item) =>
        item.id === id
          ? {
              id: data.id,
              classId: data.class_id,
              title: data.title,
              instructions: data.instructions || "",
              dueDate: data.due_date,
              formatRules: data.format_rules || undefined,
            }
          : item
      )
    );

    toast("Tugas berhasil diperbarui.");
  } catch (error) {
    console.error("Gagal memperbarui tugas:", error);
    toast("Gagal memperbarui tugas.");
  }
}

async function handleDeleteAssignment(id: string) {
  const teacherId = await getCurrentTeacherId();

  const { error } = await supabase
    .from("assignments")
    .delete()
    .eq("id", id)
    .eq("teacher_id", teacherId);

  if (error) throw error;

  setAssignments((previous) =>
    previous.filter((entry) => entry.id !== id)
  );

  toast("Tugas berhasil dihapus.");
}

async function handleAddComment(
  input: Omit<DocComment, "id" | "status" | "createdAt"> & {
    submissionId: string;
  }
) {
  const item = await addComment(input);

  setComments((previous) => [...previous, item]);
  toast("Komentar berhasil disimpan.");
}

async function handleDeleteComment(id: string) {
  await deleteComment(id);
  setComments((previous) => previous.filter((item) => item.id !== id));
  toast("Komentar dihapus.");
}

async function handleSetCommentStatus(id: string, status: CommentStatus) {
  const item = await setCommentStatus(id, status);
  setComments((previous) =>
    previous.map((entry) => (entry.id === id ? item : entry))
  );
}

async function handleSetReviewStatus(docId: string, status: ReviewStatus) {
  await setDocReviewStatus(docId, status);
  setDocs((previous) =>
    previous.map((doc) =>
      doc.id === docId ? { ...doc, reviewStatus: status } : doc
    )
  );
  toast(
    status === "reviewed"
      ? "Naskah ditandai sudah ditinjau."
      : "Naskah dibuka kembali untuk ditinjau."
  );
}

async function handleSaveSuggestions(
  submissionId: string,
  docId: string,
  suggestions: SuggestionItem[]
) {
  const teacherId = await getCurrentTeacherId();

  if (!suggestions.length) {
    toast("Belum ada saran revisi untuk disimpan.");
    return;
  }

  // Ambil saran yang sudah tersimpan agar tidak membuat duplikat.
  const { data: existing, error: existingError } = await supabase
    .from("document_suggestions")
    .select("suggestion_key")
    .eq("submission_id", submissionId);

  if (existingError) throw existingError;

  const existingKeys = new Set(
    (existing || []).map((item) => item.suggestion_key)
  );

  const newSuggestions = suggestions.filter(
    (item) => !existingKeys.has(item.id)
  );

  if (newSuggestions.length === 0) {
    toast("Semua saran revisi sudah tersimpan.");
    return;
  }

  const rows = newSuggestions.map((item) => ({
    submission_id: submissionId,
    document_id: docId,
    teacher_id: teacherId,
    suggestion_key: item.id,
    suggestion_type: item.type,
    payload: item,
    status: "pending",
  }));

  const { error } = await supabase
    .from("document_suggestions")
    .insert(rows);

  if (error) {
    console.error("Gagal menyimpan saran revisi:", error);
    throw error;
  }

  toast(`${newSuggestions.length} saran revisi berhasil disimpan.`);
}

async function handleSaveProfile(name: string, bio: string) {
  const { data, error } = await supabase.auth.updateUser({
    data: { full_name: name, name, bio },
  });

  if (error) throw error;

  setTeacherName(data.user.user_metadata?.full_name || name);
  setTeacherBio(bio);
  toast("Profil berhasil diperbarui!");
}

function pickAvatarColor(hex: string) {
  setAvatarColor(hex);
  try {
    localStorage.setItem("naskah-guru-avatar-color", hex);
  } catch {}
}

  const initial = (teacherName.trim()[0] || "G").toUpperCase();
  const firstName = teacherName.trim().split(/\s+/)[0] || "Pembimbing";
  const reviewCount = docs.filter((doc) => doc.reviewStatus === "waiting").length;

  useEffect(() => {
  try {
    const saved = localStorage.getItem("naskah-guru-avatar-color");
    if (saved && /^#[0-9a-f]{6}$/i.test(saved)) setAvatarColor(saved);
  } catch {}
}, []);

  if (!authorized) {
  return <div className="g-checking">Memeriksa akses…</div>;
  }

  return (
    <div className={`g-layout ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
      <GuruSidebar
        avatarStyle={avatarStyle(avatarColor)}
        activeView={activeView}
        onChange={changeView}
        name={teacherName}
        email={teacherEmail}
        initial={initial}
        classCount={classes.length}
        reviewCount={reviewCount}
        open={sidebarOpen}
        onLogout={() => setLogoutOpen(true)}
      />

      <main className="g-main">
        <header className="g-topbar">
          <button
            type="button"
            className="g-menu"
            aria-label="Buka navigasi"
            onClick={() => setSidebarOpen((value) => !value)}
          >
            ☰
          </button>

          <button
  type="button"
  className="g-sidebar-collapse"
  aria-label={sidebarCollapsed ? "Buka sidebar" : "Tutup sidebar"}
  aria-expanded={!sidebarCollapsed}
  onClick={() => setSidebarCollapsed((value) => !value)}
  title={sidebarCollapsed ? "Buka sidebar" : "Tutup sidebar"}
>
  {sidebarCollapsed ? "☰" : "◧"}
</button>

          <div className="g-crumb">
            Ruang Pembimbing <span>/</span> <b>{viewLabels[activeView]}</b>
          </div>

          <div className="g-top-right">
            <span>{today}</span>
            <span className="g-top-initial" style={avatarStyle(avatarColor)}>{initial}</span>
          </div>
        </header>

        <section className="g-view">
          {activeView === "dashboard" && (
            <GuruDashboard
              firstName={firstName}
              classes={classes}
              students={students}
              assignments={assignments}
              docs={docs}
              comments={comments}
              onNavigate={changeView}
              onToast={toast}
            />
          )}

          {activeView === "classes" && (
          <GuruClasses
            classes={classes}
            students={students}
            assignments={assignments}
            docs={docs}
            onCreate={handleCreateClass}
            onUpdate={handleUpdateClass}
            onDelete={handleDeleteClass}
            onRegenerateCode={handleRegenerateCode}
            onToast={toast}
          />
        )}

          {activeView === "assignments" && (
  <GuruAssignments
    classes={classes}
    students={students}
    assignments={assignments}
    docs={docs}
    onCreate={handleCreateAssignment}
    onUpdate={handleUpdateAssignment}
    onDelete={handleDeleteAssignment}
    onToast={toast}
  />
)}

          {activeView === "review" && (
  <GuruReview
    teacherName={teacherName}
    onSaveSuggestions={handleSaveSuggestions}
    classes={classes}
    students={students}
    assignments={assignments}
    docs={docs}
    comments={comments}
    onAddComment={handleAddComment}
    onDeleteComment={handleDeleteComment}
    onSetCommentStatus={handleSetCommentStatus}
    onSetReviewStatus={handleSetReviewStatus}
    onToast={toast}
  />
)}

          {activeView === "settings" && (
  <GuruSettings
    name={teacherName}
    email={teacherEmail}
    bio={teacherBio}
    initial={initial}
    avatarColor={avatarColor}
    stats={{
      classes: classes.length,
      students: students.length,
      assignments: assignments.length,
    }}
    onSave={handleSaveProfile}
    onPickColor={pickAvatarColor}
    onToast={toast}
  />
)}
        </section>
      </main>

      {logoutOpen && (
        <div
          className="g-backdrop"
          onClick={() => !loggingOut && setLogoutOpen(false)}
        >
          <div
            className="g-dialog"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <h2>Keluar dari NASKAH?</h2>
            <p>Kamu akan kembali ke halaman login pembimbing.</p>

            <div className="g-dialog-account">
              <span className="g-profile-avatar" style={avatarStyle(avatarColor)}>{initial}</span>
              <div>
                <strong>{teacherName}</strong>
                <small>{teacherEmail}</small>
              </div>
            </div>

            <div className="g-dialog-footer">
              <button
                type="button"
                className="g-btn-ghost"
                disabled={loggingOut}
                onClick={() => setLogoutOpen(false)}
              >
                Batal
              </button>
              <button
                type="button"
                className="g-btn-solid"
                disabled={loggingOut}
                onClick={logout}
              >
                {loggingOut ? "Keluar..." : "Keluar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMessage && (
        <div className="g-toast" role="status">
          {toastMessage}
        </div>
      )}

      {sidebarOpen && (
        <button
          type="button"
          className="g-sidebar-backdrop"
          aria-label="Tutup navigasi"
          onClick={() => setSidebarOpen(false)}
        />
      )}
    </div>
  );
}