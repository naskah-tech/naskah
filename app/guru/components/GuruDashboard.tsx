"use client";

import type {
  Assignment,
  ClassRoom,
  DocComment,
  Student,
  StudentDoc,
} from "../../lib/types";
import type { GuruView } from "./GuruSidebar";

type Props = {
  firstName: string;
  classes: ClassRoom[];
  students: Student[];
  assignments: Assignment[];
  docs: StudentDoc[];
  comments: DocComment[];
  onNavigate: (view: GuruView) => void;
  onToast: (message: string) => void;
};

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
  }).format(new Date(iso));
}

export default function GuruDashboard({
  firstName,
  classes,
  students,
  assignments,
  docs,
  comments,
  onNavigate,
  onToast,
}: Props) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const activeAssignments = assignments.filter(
    (item) => new Date(item.dueDate) >= today
  );
  const waitingDocs = docs.filter((doc) => doc.reviewStatus === "waiting");
  const pendingComments = comments.filter(
    (item) => item.status === "pending"
  ).length;

  const studentName = (id: string) =>
    students.find((item) => item.id === id)?.name || "Murid";
  const className = (id: string) =>
    classes.find((item) => item.id === id)?.name || "Kelas";

  const stats = [
    { icon: "◈", tone: "pink", label: "Kelas Diampu", value: classes.length, note: "kelas aktif" },
    { icon: "☺", tone: "blue", label: "Total Murid", value: students.length, note: "murid terdaftar" },
    { icon: "▣", tone: "yellow", label: "Tugas Aktif", value: activeAssignments.length, note: "belum lewat tenggat" },
    { icon: "✎", tone: "green", label: "Menunggu Tinjauan", value: waitingDocs.length, note: "naskah perlu dibaca" },
  ];

  return (
    <>
      <div className="g-heading">
        <div>
          <p className="g-eyebrow">✦ RUANG PEMBIMBING</p>
          <h1>Halo, {firstName}!</h1>
          <p>Pantau kelas, tugas, dan perkembangan tulisan murid-murid anda.</p>
        </div>

        <button
          type="button"
          className="g-primary"
          onClick={() => onNavigate("assignments")}
        >
          ＋ Buat Tugas Baru
        </button>
      </div>

      {/* BANNER */}
      <section className="g-hero">
        <span className="g-spark s1">✦</span>
        <span className="g-spark s2">✧</span>
        <span className="g-spark s3">✦</span>

        <div className="g-hero-text">
          <span className="g-sticker">✦ PEMBIMBING NASKAH</span>
          <h2>
            Bimbing karya mereka
            <br />
            <em>satu kalimat demi kalimat.</em>
          </h2>
          <p>
            {waitingDocs.length > 0
              ? `Ada ${waitingDocs.length} naskah yang menunggu tinjauanmu hari ini.`
              : "Semua naskah sudah ditinjau. Kerja bagus!"}
          </p>
          <button
            type="button"
            className="g-hero-button"
            onClick={() => onNavigate("review")}
          >
            Mulai tinjau naskah　↗
          </button>
        </div>

        <img
          className="g-mascot"
          src="/assets/nara_tulis.png"
          alt=""
        />
      </section>

      {/* STATISTIK */}
      <div className="g-stats">
        {stats.map((item) => (
          <article className="g-stat" key={item.label}>
            <span className={`g-stat-icon ${item.tone}`}>{item.icon}</span>
            <div>
              <small>{item.label}</small>
              <strong>{item.value}</strong>
              <p>{item.note}</p>
            </div>
          </article>
        ))}
      </div>

      <div className="g-columns">
        {/* NASKAH MENUNGGU TINJAUAN */}
        <section className="g-panel">
          <div className="g-panel-head">
            <div>
              <h2>Perlu Ditinjau</h2>
              <p>Naskah murid yang menunggu komentarmu.</p>
            </div>
            <button
              type="button"
              className="g-circle"
              onClick={() => onNavigate("review")}
            >
              →
            </button>
          </div>

          {waitingDocs.length === 0 ? (
            <p className="g-muted">Belum ada naskah yang menunggu.</p>
          ) : (
            waitingDocs.map((doc) => (
              <div className="g-row" key={doc.id}>
                <span className="g-row-icon">▤</span>
                <div className="g-row-copy">
                  <b>{doc.title}</b>
                  <small>
                    {studentName(doc.studentId)} · {className(doc.classId)} ·{" "}
                    {formatDate(doc.updatedAt)}
                  </small>
                </div>
                <span className={`g-status ${doc.status}`}>
                  {doc.status === "completed" ? "Selesai" : "Dikerjakan"}
                </span>
              </div>
            ))
          )}

          <p className="g-hint">
            ✦ {pendingComments} komentar menunggu respons murid
          </p>
        </section>

        {/* KELAS SAYA */}
        <section className="g-panel">
          <div className="g-panel-head">
            <div>
              <h2>Kelas Saya</h2>
              <p>Kelas yang sedang kamu bimbing.</p>
            </div>
            <button
              type="button"
              className="g-circle"
              onClick={() => onNavigate("classes")}
            >
              →
            </button>
          </div>

          {classes.map((room) => (
            <div className="g-class" key={room.id}>
              <div>
                <b>{room.name}</b>
                <small>{room.subject}</small>
              </div>
              <div className="g-class-meta">
                <span>{room.studentIds.length} murid</span>
                <code>{room.code}</code>
              </div>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}