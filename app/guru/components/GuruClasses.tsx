"use client";

import { useState } from "react";
import type {
  Assignment,
  ClassRoom,
  Student,
  StudentDoc,
} from "../../lib/types";

type ClassInput = { name: string; subject: string };

type Props = {
  classes: ClassRoom[];
  students: Student[];
  assignments: Assignment[];
  docs: StudentDoc[];
  onCreate: (input: ClassInput) => Promise<void>;
  onUpdate: (id: string, input: ClassInput) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onRegenerateCode: (id: string) => Promise<void>;
  onToast: (message: string) => void;
};

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

export default function GuruClasses({
  classes,
  students,
  assignments,
  docs,
  onCreate,
  onUpdate,
  onDelete,
  onRegenerateCode,
  onToast,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const [formMode, setFormMode] = useState<"create" | "edit" | null>(null);
  const [formName, setFormName] = useState("");
  const [formSubject, setFormSubject] = useState("");
  const [saving, setSaving] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const selected = classes.find((room) => room.id === selectedId) || null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  function stats(room: ClassRoom) {
    const classAssignments = assignments.filter(
      (item) => item.classId === room.id
    );
    return {
      students: room.studentIds.length,
      assignments: classAssignments.length,
      activeAssignments: classAssignments.filter(
        (item) => new Date(item.dueDate) >= today
      ).length,
      waiting: docs.filter(
        (doc) => doc.classId === room.id && doc.reviewStatus === "waiting"
      ).length,
    };
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      onToast(`Kode ${code} disalin!`);
    } catch {
      onToast("Tidak bisa menyalin. Salin kode secara manual.");
    }
  }

  function openCreate() {
    setFormName("");
    setFormSubject("");
    setFormMode("create");
  }

  function openEdit() {
    if (!selected) return;
    setFormName(selected.name);
    setFormSubject(selected.subject);
    setFormMode("edit");
  }

  async function submitForm() {
    const name = formName.trim();
    const subject = formSubject.trim();

    if (!name) {
      onToast("Nama kelas tidak boleh kosong.");
      return;
    }

    setSaving(true);

    try {
      if (formMode === "create") {
        await onCreate({ name, subject });
      } else if (selected) {
        await onUpdate(selected.id, { name, subject });
      }
      setFormMode(null);
    } catch (error) {
      console.error("Gagal menyimpan kelas:", error);
      onToast("Gagal menyimpan kelas. Coba lagi.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!selected) return;

    setDeleting(true);

    try {
      await onDelete(selected.id);
      setDeleteOpen(false);
      setSelectedId(null);
    } catch (error) {
      console.error("Gagal menghapus kelas:", error);
      onToast("Gagal menghapus kelas. Coba lagi.");
    } finally {
      setDeleting(false);
    }
  }

  const query = search.trim().toLowerCase();
  const filtered = classes.filter(
    (room) =>
      room.name.toLowerCase().includes(query) ||
      room.subject.toLowerCase().includes(query)
  );

  return (
    <>
      {!selected ? (
        /* ================= DAFTAR KELAS ================= */
        <>
          <div className="g-heading">
            <div>
              <p className="g-eyebrow">✦ KELAS</p>
              <h1>Kelas Saya</h1>
              <p>Kelola kelas, kode gabung, dan daftar murid.</p>
            </div>

            <button type="button" className="g-primary" onClick={openCreate}>
              ＋ Buat Kelas Baru
            </button>
          </div>

          <div className="g-toolbar">
            <input
              type="search"
              className="g-search"
              placeholder="⌕  Cari nama kelas atau mata pelajaran..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <span className="g-toolbar-count">{filtered.length} kelas</span>
          </div>

          {filtered.length === 0 ? (
            <section className="g-panel g-empty">
              <div className="g-empty-icon">◈</div>
              <h3>{classes.length === 0 ? "Belum ada kelas" : "Kelas tidak ditemukan"}</h3>
              <p>
                {classes.length === 0
                  ? "Buat kelas pertamamu, lalu bagikan kode gabung ke murid."
                  : "Coba kata kunci lain."}
              </p>
            </section>
          ) : (
            <div className="g-class-grid">
              {filtered.map((room) => {
                const s = stats(room);

                return (
                  <article
                    key={room.id}
                    className="g-class-card"
                    tabIndex={0}
                    role="button"
                    onClick={() => setSelectedId(room.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") setSelectedId(room.id);
                    }}
                  >
                    <div className="g-class-card-top">
                      <span className="g-class-card-icon">◈</span>
                      <div>
                        <h3>{room.name}</h3>
                        <small>{room.subject || "Tanpa mata pelajaran"}</small>
                      </div>
                    </div>

                    <div className="g-class-card-stats">
                      <div>
                        <strong>{s.students}</strong>
                        <small>murid</small>
                      </div>
                      <div>
                        <strong>{s.activeAssignments}</strong>
                        <small>tugas aktif</small>
                      </div>
                      <div>
                        <strong>{s.waiting}</strong>
                        <small>perlu ditinjau</small>
                      </div>
                    </div>

                    <div className="g-class-card-code">
                      <span>Kode gabung</span>
                      <code>{room.code}</code>
                      <button
                        type="button"
                        title="Salin kode"
                        onClick={(event) => {
                          event.stopPropagation();
                          copyCode(room.code);
                        }}
                      >
                        ⧉
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* ================= DETAIL KELAS ================= */
        (() => {
          const s = stats(selected);
          const classStudents = students.filter((student) =>
            selected.studentIds.includes(student.id)
          );
          const classAssignments = assignments.filter(
            (item) => item.classId === selected.id
          );

          return (
            <>
              <button
                type="button"
                className="g-back"
                onClick={() => setSelectedId(null)}
              >
                ⬅ Semua kelas
              </button>

              <section className="g-class-hero">
                <div>
                  <span className="g-sticker">✦ KELAS</span>
                  <h1>{selected.name}</h1>
                  <p>{selected.subject || "Tanpa mata pelajaran"}</p>
                </div>

                <div className="g-class-hero-actions">
                  <button type="button" className="g-hero-ghost" onClick={openEdit}>
                    ✎ Ubah
                  </button>
                  <button
                    type="button"
                    className="g-hero-ghost danger"
                    onClick={() => setDeleteOpen(true)}
                  >
                    ⌫ Hapus
                  </button>
                </div>
              </section>

              <div className="g-detail-grid">
                {/* KOLOM KIRI: MURID */}
                <section className="g-panel">
                  <div className="g-panel-head">
                    <div>
                      <h2>Daftar Murid</h2>
                      <p>{s.students} murid tergabung di kelas ini.</p>
                    </div>
                  </div>

                  {classStudents.length === 0 ? (
                    <p className="g-muted">
                      Belum ada murid. Bagikan kode gabung agar murid bisa masuk.
                    </p>
                  ) : (
                    classStudents.map((student) => {
                      const studentDocs = docs.filter(
                        (doc) =>
                          doc.studentId === student.id &&
                          doc.classId === selected.id
                      );
                      const waiting = studentDocs.filter(
                        (doc) => doc.reviewStatus === "waiting"
                      ).length;

                      return (
                        <div className="g-row" key={student.id}>
                          <span className="g-student-avatar">
                            {(student.name[0] || "M").toUpperCase()}
                          </span>
                          <div className="g-row-copy">
                            <b>{student.name}</b>
                            <small>{student.email}</small>
                          </div>
                          <span className="g-doc-count">
                            {studentDocs.length} naskah
                          </span>
                          <span
                            className={`g-status ${
                              waiting > 0 ? "progress" : "completed"
                            }`}
                          >
                            {waiting > 0 ? "Perlu ditinjau" : "Terkini"}
                          </span>
                        </div>
                      );
                    })
                  )}
                </section>

                {/* KOLOM KANAN */}
                <div className="g-detail-side">
                  <section className="g-panel">
                    <div className="g-panel-head">
                      <div>
                        <h2>Kode Gabung</h2>
                        <p>Bagikan ke murid agar bisa masuk.</p>
                      </div>
                    </div>

                    <div className="g-code-box">
                      <code>{selected.code}</code>
                    </div>

                    <div className="g-code-actions">
                      <button
                        type="button"
                        className="g-btn-solid"
                        onClick={() => copyCode(selected.code)}
                      >
                        ⧉ Salin kode
                      </button>
                      <button
                        type="button"
                        className="g-btn-ghost"
                        onClick={() => onRegenerateCode(selected.id)}
                      >
                        ↻ Buat ulang
                      </button>
                    </div>

                    <p className="g-hint">
                      ✦ Membuat ulang kode membuat kode lama tidak berlaku lagi.
                    </p>
                  </section>

                  <section className="g-panel">
                    <div className="g-panel-head">
                      <div>
                        <h2>Tugas Kelas</h2>
                        <p>{classAssignments.length} tugas diberikan.</p>
                      </div>
                    </div>

                    {classAssignments.length === 0 ? (
                      <p className="g-muted">Belum ada tugas untuk kelas ini.</p>
                    ) : (
                      classAssignments.map((item) => {
                        const late = new Date(item.dueDate) < today;

                        return (
                          <div className="g-task" key={item.id}>
                            <b>{item.title}</b>
                            <small>
                              Tenggat {formatDate(item.dueDate)}
                              {late ? " · lewat" : ""}
                            </small>
                          </div>
                        );
                      })
                    )}
                  </section>
                </div>
              </div>
            </>
          );
        })()
      )}

      {/* ================= DIALOG BUAT / UBAH ================= */}
      {formMode && (
        <div
          className="g-backdrop"
          onClick={() => !saving && setFormMode(null)}
        >
          <div
            className="g-dialog"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <h2>{formMode === "create" ? "Buat kelas baru" : "Ubah kelas"}</h2>
            <p>
              {formMode === "create"
                ? "Kode gabung akan dibuat otomatis."
                : "Perbarui nama dan mata pelajaran kelas."}
            </p>

            <div className="g-field">
              <label htmlFor="g-class-name">Nama kelas</label>
              <input
                id="g-class-name"
                type="text"
                maxLength={40}
                placeholder="Contoh: XI IPA 1"
                value={formName}
                onChange={(event) => setFormName(event.target.value)}
                autoFocus
              />
            </div>

            <div className="g-field">
              <label htmlFor="g-class-subject">Mata pelajaran</label>
              <input
                id="g-class-subject"
                type="text"
                maxLength={40}
                placeholder="Contoh: Bahasa Indonesia"
                value={formSubject}
                onChange={(event) => setFormSubject(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") submitForm();
                }}
              />
            </div>

            <div className="g-dialog-footer">
              <button
                type="button"
                className="g-btn-ghost"
                disabled={saving}
                onClick={() => setFormMode(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="g-btn-solid"
                disabled={saving}
                onClick={submitForm}
              >
                {saving
                  ? "Menyimpan..."
                  : formMode === "create"
                    ? "Buat kelas"
                    : "Simpan"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= DIALOG HAPUS ================= */}
      {deleteOpen && selected && (
        <div
          className="g-backdrop"
          onClick={() => !deleting && setDeleteOpen(false)}
        >
          <div
            className="g-dialog"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <h2>Hapus kelas "{selected.name}"?</h2>
            <p>
              Tugas dan naskah yang terkait kelas ini ikut tidak tampil lagi.
              Tindakan ini tidak bisa dibatalkan.
            </p>

            <div className="g-dialog-footer">
              <button
                type="button"
                className="g-btn-ghost"
                disabled={deleting}
                onClick={() => setDeleteOpen(false)}
              >
                Batal
              </button>
              <button
                type="button"
                className="g-btn-solid"
                disabled={deleting}
                onClick={confirmDelete}
              >
                {deleting ? "Menghapus..." : "Hapus kelas"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}