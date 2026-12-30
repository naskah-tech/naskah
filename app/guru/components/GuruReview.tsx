"use client";

import { useState } from "react";
import type {
  Assignment,
  ClassRoom,
  CommentStatus,
  DocComment,
  ReviewStatus,
  Student,
  StudentDoc,
} from "../../lib/types";
import GuruReviewWorkspace from "./GuruReviewWorkspace";

type NewComment = Omit<DocComment, "id" | "status" | "createdAt"> & {
  submissionId: string;
};

type Props = {
  classes: ClassRoom[];
  students: Student[];
  assignments: Assignment[];
  docs: StudentDoc[];
  comments: DocComment[];
  teacherName: string;
  onAddComment: (input: NewComment) => Promise<void>;
  onDeleteComment: (id: string) => Promise<void>;
  onSetCommentStatus: (id: string, status: CommentStatus) => Promise<void>;
  onSetReviewStatus: (docId: string, status: ReviewStatus) => Promise<void>;
  onSaveSuggestions: (
  submissionId: string,
  docId: string,
  suggestions: import("../../lib/suggestions").SuggestionItem[]
) => Promise<void>;
  onToast: (message: string) => void;
};

const reviewLabel: Record<ReviewStatus, string> = {
  waiting: "Menunggu tinjauan",
  reviewed: "Sudah ditinjau",
  none: "Draft",
};

const reviewClass: Record<ReviewStatus, string> = {
  waiting: "progress",
  reviewed: "completed",
  none: "draft",
};

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

export default function GuruReview({
  classes,
  students,
  assignments,
  docs,
  comments,
  teacherName,
  onAddComment,
  onDeleteComment,
  onSetCommentStatus,
  onSetReviewStatus,
  onSaveSuggestions,
  onToast,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "waiting" | "reviewed">("all");

  const studentName = (id: string) =>
    students.find((item) => item.id === id)?.name || "Murid";
  const className = (id: string) =>
    classes.find((item) => item.id === id)?.name || "Kelas";
  const assignmentTitle = (id?: string) =>
    assignments.find((item) => item.id === id)?.title || "";

  const selectedDoc = docs.find((doc) => doc.id === selectedId) || null;

  /* ================= WORKSPACE TINJAUAN ================= */
  if (selectedDoc) {
    return (
      <GuruReviewWorkspace
        key={selectedDoc.id}
        doc={selectedDoc}
        studentName={studentName(selectedDoc.studentId)}
        className={className(selectedDoc.classId)}
        assignmentTitle={assignmentTitle(selectedDoc.assignmentId)}
        comments={comments.filter((item) => item.docId === selectedDoc.id)}
        teacherName={teacherName}
        onBack={() => setSelectedId(null)}
        onSaveSuggestions={onSaveSuggestions}
        onSetReviewStatus={onSetReviewStatus}
        onAddComment={onAddComment}
        onDeleteComment={onDeleteComment}
        onSetCommentStatus={onSetCommentStatus}
        onToast={onToast}
      />
    );
  }

  /* ================= DAFTAR NASKAH ================= */
  const query = search.trim().toLowerCase();

  const filtered = docs
    .filter(
      (doc) =>
        (classFilter === "all" || doc.classId === classFilter) &&
        (statusFilter === "all" || doc.reviewStatus === statusFilter) &&
        (doc.title.toLowerCase().includes(query) ||
          studentName(doc.studentId).toLowerCase().includes(query))
    )
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );

  const waitingCount = docs.filter((doc) => doc.reviewStatus === "waiting").length;
  const reviewedCount = docs.filter((doc) => doc.reviewStatus === "reviewed").length;

  return (
    <>
      <div className="g-heading">
        <div>
          <p className="g-eyebrow">✦ TINJAUAN</p>
          <h1>Tinjau Naskah</h1>
          <p>Baca naskah murid, revisi langsung, dan beri komentar pada teksnya.</p>
        </div>
      </div>

      <div className="g-toolbar">
        <input
          type="search"
          className="g-search"
          placeholder="⌕  Cari judul naskah atau nama murid..."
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
          { id: "all", label: `Semua (${docs.length})` },
          { id: "waiting", label: `Menunggu (${waitingCount})` },
          { id: "reviewed", label: `Sudah ditinjau (${reviewedCount})` },
        ].map((chip) => (
          <button
            key={chip.id}
            type="button"
            className={statusFilter === chip.id ? "active" : ""}
            onClick={() =>
              setStatusFilter(chip.id as "all" | "waiting" | "reviewed")
            }
          >
            {chip.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <section className="g-panel g-empty">
          <div className="g-empty-icon">✎</div>
          <h3>{docs.length === 0 ? "Belum ada naskah" : "Naskah tidak ditemukan"}</h3>
          <p>
            {docs.length === 0
              ? "Naskah murid akan muncul di sini setelah mereka menulis."
              : "Coba ubah filter atau kata kunci."}
          </p>
        </section>
      ) : (
<div className="g-doc-grid">
  {filtered.map((doc) => {
    const docComments = comments.filter((item) => item.docId === doc.id);

    return (
      <article
        key={doc.id}
        className="g-doc"
        tabIndex={0}
        role="button"
        onClick={() => setSelectedId(doc.id)}
        onKeyDown={(event) => {
          if (event.key === "Enter") setSelectedId(doc.id);
        }}
      >
        <div className="g-doc-preview">
          <div className="g-doc-paper">
            <div
              className="g-doc-paper-content"
              dangerouslySetInnerHTML={{
                __html: doc.content || "<p>Belum ada isi naskah</p>",
              }}
            />
          </div>
        </div>

        <div className="g-doc-body">
          <h3 title={doc.title}>{doc.title}</h3>
          <p>
            {studentName(doc.studentId)} · {className(doc.classId)}
            {docComments.length > 0 ? ` · ${docComments.length} komentar` : ""}
          </p>
        </div>

        <div className="g-doc-bottom">
          <small>{formatDate(doc.updatedAt)}</small>
          <span className={`g-status ${reviewClass[doc.reviewStatus]}`}>
            {reviewLabel[doc.reviewStatus]}
          </span>
        </div>
      </article>
    );
  })}
</div>
      )}
    </>
  );
}