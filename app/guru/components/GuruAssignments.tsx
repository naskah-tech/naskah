"use client";

import { useState } from "react";
import type {
  Assignment,
  ClassRoom,
  Student,
  StudentDoc,
} from "../../lib/types";

type AssignmentInput = Omit<Assignment, "id">;
type Props = {
  classes: ClassRoom[];
  students: Student[];
  assignments: Assignment[];
  docs: StudentDoc[];
  onCreate: (input: AssignmentInput) => Promise<void>;
  onUpdate: (id: string, input: AssignmentInput) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onToast: (message: string) => void;
};

// Tanggal "YYYY-MM-DD" dibaca sebagai waktu lokal agar tidak bergeser sehari

function parseDate(iso: string): Date {
  if (!iso) return new Date(NaN);

  const dateOnly = iso.slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) {
    return new Date(NaN);
  }

  return new Date(`${dateOnly}T00:00:00`);
}

function formatDate(iso: string) {
  const date = parseDate(iso);

  if (Number.isNaN(date.getTime())) {
    return "Belum ditentukan";
  }

  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function daysLeft(iso: string): number {
  const date = parseDate(iso);

  if (Number.isNaN(date.getTime())) {
    return NaN;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return Math.round(
    (date.getTime() - today.getTime()) / 86400000
  );
}

function dueLabel(iso: string) {
  const diff = daysLeft(iso);

  if (Number.isNaN(diff)) return "Tenggat belum ditentukan";
  if (diff < 0) return `Lewat ${Math.abs(diff)} hari`;
  if (diff === 0) return "Hari ini";
  if (diff === 1) return "Besok";

  return `${diff} hari lagi`;
}

function isSubmissionLate(
  submittedAt: string,
  dueDate: string
): boolean {
  const deadline = parseDate(dueDate);

  if (Number.isNaN(deadline.getTime())) return false;

  // Tenggat tanggal berlaku sampai pukul 23.59.59 waktu lokal.
  deadline.setHours(23, 59, 59, 999);

  return new Date(submittedAt).getTime() > deadline.getTime();
}

export default function GuruAssignments({
  classes,
  students,
  assignments,
  docs,
  onCreate,
  onUpdate,
  onDelete,
  onToast,
}: Props) {
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "late">("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [formMode, setFormMode] = useState<"create" | "edit" | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formClass, setFormClass] = useState("");
  const [formTitle, setFormTitle] = useState("");
  const [formInstructions, setFormInstructions] = useState("");
  const [formDue, setFormDue] = useState("");
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Assignment | null>(null);
  const [deleting, setDeleting] = useState(false);
  const className = (id: string) =>
    classes.find((room) => room.id === id)?.name || "Kelas dihapus";

  function openCreate() {
    setEditingId(null);
    setFormClass(classes[0]?.id || "");
    setFormTitle("");
    setFormInstructions("");
    setFormDue("");
    setFormMode("create");
  }

  function openEdit(item: Assignment) {
    setEditingId(item.id);
    setFormClass(item.classId);
    setFormTitle(item.title);
    setFormInstructions(item.instructions);
    setFormDue(item.dueDate ? item.dueDate.slice(0, 10) : "");
    setFormMode("edit");
  }

  async function submitForm() {
    const title = formTitle.trim();

    if (!formClass) return onToast("Pilih kelas terlebih dahulu.");
    if (!title) return onToast("Judul tugas tidak boleh kosong.");
    if (!formDue) return onToast("Tentukan tenggat pengumpulan.");

const input: AssignmentInput = {
  classId: formClass,
  title,
  instructions: formInstructions.trim(),
  dueDate: formDue,
};

    setSaving(true);

    try {
      if (formMode === "edit" && editingId) {
        await onUpdate(editingId, input);
      } else {
        await onCreate(input);
      }
      setFormMode(null);
    } catch (error) {
      console.error("Gagal menyimpan tugas:", error);
      onToast("Gagal menyimpan tugas. Coba lagi.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;

    setDeleting(true);

    try {
      await onDelete(deleteTarget.id);
      setDeleteTarget(null);
    } catch (error) {
      console.error("Gagal menghapus tugas:", error);
      onToast("Gagal menghapus tugas. Coba lagi.");
    } finally {
      setDeleting(false);
    }
  }

  // Status pengumpulan tiap murid untuk satu tugas
  function submissions(item: Assignment) {
    const room = classes.find((entry) => entry.id === item.classId);
    const classStudents = students.filter((student) =>
      room?.studentIds.includes(student.id)
    );

    return classStudents.map((student) => {
      const doc = docs.find(
        (entry) =>
          entry.studentId === student.id && entry.assignmentId === item.id
      );

let state: "none" | "progress" | "completed" = "none";

if (doc?.status === "completed") {
  state = "completed";
} else if (doc?.status === "progress") {
  state = "progress";
}

      return { student, doc, state };
    });
  }

  const query = search.trim().toLowerCase();

  const filtered = assignments
    .filter((item) => {
      const diff = daysLeft(item.dueDate);
      const late = Number.isFinite(diff) && diff < 0;

      return (
        (classFilter === "all" || item.classId === classFilter) &&
        (statusFilter === "all" ||
          (statusFilter === "late" ? late : !late)) &&
        (item.title.toLowerCase().includes(query) ||
          className(item.classId).toLowerCase().includes(query))
      );
    })
    .sort(
      (a, b) =>
        parseDate(a.dueDate).getTime() - parseDate(b.dueDate).getTime()
    );

  const activeCount = assignments.filter(
    (item) => daysLeft(item.dueDate) >= 0
  ).length;
  const lateCount = assignments.length - activeCount;

  return (
    <>
      <div className="g-heading">
        <div>
          <p className="g-eyebrow">✦ TUGAS</p>
          <h1>Tugas</h1>
          <p>Buat tugas, atur tenggat, dan pantau pengumpulan murid.</p>
        </div>

        <button
          type="button"
          className="g-primary"
          disabled={classes.length === 0}
          onClick={openCreate}
        >
          ＋ Buat Tugas Baru
        </button>
      </div>

      {classes.length === 0 && (
        <p className="g-hint" style={{ marginTop: 0, marginBottom: 16 }}>
          ✦ Buat kelas dulu di menu Kelas Saya sebelum membuat tugas.
        </p>
      )}

      {/* FILTER */}
      <div className="g-toolbar">
        <input
          type="search"
          className="g-search"
          placeholder="⌕  Cari judul tugas atau nama kelas..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />

        <select
          className="g-select"
          value={classFilter}
          onChange={(event) => setClassFilter(event.target.value)}
          aria-label="Filter kelas"
        >
          <option value="all">Semua kelas</option>
          {classes.map((room) => (
            <option key={room.id} value={room.id}>
              {room.name}
            </option>
          ))}
        </select>
      </div>

      <div className="g-chips">
        {[
          { id: "all", label: `Semua (${assignments.length})` },
          { id: "active", label: `Aktif (${activeCount})` },
          { id: "late", label: `Lewat tenggat (${lateCount})` },
        ].map((chip) => (
          <button
            key={chip.id}
            type="button"
            className={statusFilter === chip.id ? "active" : ""}
            onClick={() => setStatusFilter(chip.id as "all" | "active" | "late")}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* DAFTAR */}
      {filtered.length === 0 ? (
        <section className="g-panel g-empty">
          <div className="g-empty-icon">▣</div>
          <h3>
            {assignments.length === 0 ? "Belum ada tugas" : "Tugas tidak ditemukan"}
          </h3>
          <p>
            {assignments.length === 0
              ? "Buat tugas pertamamu, lalu murid di kelas itu akan melihatnya."
              : "Coba ubah filter atau kata kunci."}
          </p>
        </section>
      ) : (
        <div className="g-task-list">
          {filtered.map((item) => {
            const diff = daysLeft(item.dueDate);
            const late = Number.isFinite(diff) && diff < 0;
            const rows = submissions(item);
            const turnedIn = rows.filter((row) => row.state === "completed").length;
            const percent = rows.length
              ? Math.round((turnedIn / rows.length) * 100)
              : 0;
            const open = expandedId === item.id;

            return (
              <article className="g-task-card" key={item.id}>
                <div className="g-task-card-main">
                  <span className={`g-task-icon ${late ? "late" : ""}`}>▣</span>

                  <div className="g-task-card-copy">
                    <div className="g-task-tags">
                      <span className="g-tag">{className(item.classId)}</span>
                      <span
                        className={`g-due ${
                          late ? "late" : Number.isFinite(diff) && diff <= 2 ? "soon" : ""
                        }`}
                      >
                        {dueLabel(item.dueDate)}
                      </span>
                    </div>

                    <h3>{item.title}</h3>
                    <p>{item.instructions || "Tanpa instruksi tambahan."}</p>
                    <small>Tenggat {formatDate(item.dueDate)}</small>
                  </div>

                  <div className="g-task-actions">
                    <button
                      type="button"
                      title="Ubah tugas"
                      onClick={() => openEdit(item)}
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      title="Hapus tugas"
                      className="danger"
                      onClick={() => setDeleteTarget(item)}
                    >
                      ⌫
                    </button>
                  </div>
                </div>

                <div className="g-progress-row">
                  <div className="g-progress">
                    <span style={{ width: `${percent}%` }} />
                  </div>
                  <small>
                    {turnedIn}/{rows.length} selesai
                  </small>
                  <button
                    type="button"
                    className="g-link"
                    onClick={() => setExpandedId(open ? null : item.id)}
                  >
                    {open ? "Sembunyikan ▴" : "Lihat pengumpulan ▾"}
                  </button>
                </div>

                {open && (
                  <div className="g-submissions">
                    {rows.length === 0 ? (
                      <p className="g-muted">Belum ada murid di kelas ini.</p>
                    ) : (
                      rows.map(({ student, doc, state }) => {
  const lateSubmission = Boolean(
    doc?.submittedAt &&
    isSubmissionLate(doc.submittedAt, item.dueDate)
  );

  const deadlinePassed = daysLeft(item.dueDate) < 0;

  let statusText = "Belum mengumpulkan";
  let statusClass = "progress";

  if (lateSubmission) {
    statusText = "Terlambat dikumpulkan";
    statusClass = "late";
  } else if (state === "completed") {
    statusText = "Selesai · Tepat waktu";
    statusClass = "completed";
  } else if (state === "progress" && deadlinePassed) {
    statusText = "Belum mengumpulkan · Tenggat lewat";
    statusClass = "late";
  } else if (state === "progress") {
    statusText = "Dikerjakan";
    statusClass = "draft";
  } else if (deadlinePassed) {
    statusText = "Belum mengumpulkan · Tenggat lewat";
    statusClass = "late";
  }

  return (
    <div className="g-submission" key={student.id}>
      <span className="g-student-avatar">
        {(student.name[0] || "M").toUpperCase()}
      </span>

      <div className="g-row-copy">
        <b>{student.name}</b>
        <small>
  {doc && state !== "none"
    ? doc.title
    : "Belum ada naskah"}
</small>

        {doc?.submittedAt && (
          <small>
            Dikumpulkan{" "}
            {new Intl.DateTimeFormat("id-ID", {
              day: "numeric",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            }).format(new Date(doc.submittedAt))}
          </small>
        )}
      </div>

      <span className={`g-status ${statusClass}`}>
        {statusText}
      </span>
    </div>
  );
})
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* DIALOG BUAT / UBAH */}
      {formMode && (
        <div
          className="g-backdrop"
          onClick={() => !saving && setFormMode(null)}
        >
          <div
            className="g-dialog g-dialog-wide"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <h2>{formMode === "create" ? "Buat tugas baru" : "Ubah tugas"}</h2>
            <p>Tugas akan muncul di kelas yang dipilih.</p>

            <div className="g-field">
              <label htmlFor="g-task-class">Kelas</label>
              <select
                id="g-task-class"
                value={formClass}
                onChange={(event) => setFormClass(event.target.value)}
              >
                {classes.map((room) => (
                  <option key={room.id} value={room.id}>
                    {room.name}
                    {room.subject ? ` · ${room.subject}` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="g-field">
              <label htmlFor="g-task-title">Judul tugas</label>
              <input
                id="g-task-title"
                type="text"
                maxLength={80}
                placeholder="Contoh: Esai Dampak Teknologi"
                value={formTitle}
                onChange={(event) => setFormTitle(event.target.value)}
                autoFocus
              />
            </div>

            <div className="g-field">
              <label htmlFor="g-task-instructions">Instruksi</label>
              <textarea
                id="g-task-instructions"
                rows={4}
                maxLength={400}
                placeholder="Jelaskan apa yang harus ditulis murid..."
                value={formInstructions}
                onChange={(event) => setFormInstructions(event.target.value)}
              />
              <small>{formInstructions.length}/400</small>
            </div>

            <div className="g-field">
              <label htmlFor="g-task-due">Tenggat pengumpulan</label>
              <input
                id="g-task-due"
                type="date"
                value={formDue}
                onChange={(event) => setFormDue(event.target.value)}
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
                    ? "Buat tugas"
                    : "Simpan"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DIALOG HAPUS */}
      {deleteTarget && (
        <div
          className="g-backdrop"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="g-dialog"
            role="dialog"
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <h2>Hapus tugas ini?</h2>
            <p>
              "{deleteTarget.title}" akan hilang dari daftar tugas murid.
              Tindakan ini tidak bisa dibatalkan.
            </p>

            <div className="g-dialog-footer">
              <button
                type="button"
                className="g-btn-ghost"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="g-btn-solid"
                disabled={deleting}
                onClick={confirmDelete}
              >
                {deleting ? "Menghapus..." : "Hapus tugas"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}