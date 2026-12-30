import { supabase } from "./supabase";
import type {
  Assignment,
  ClassRoom,
  CommentStatus,
  DocComment,
  DocStatus,
  ReviewStatus,
  Student,
  StudentDoc,
} from "./types";

// Semua fungsi dibuat async dari awal.
// Nanti isinya tinggal diganti query Supabase.

const classes: ClassRoom[] = [
  { id: "c1", name: "XI IPA 1", subject: "Bahasa Indonesia", code: "NSK-7F2A", studentIds: ["s1", "s2", "s3", "s4"] },
  { id: "c2", name: "XI IPS 2", subject: "Bahasa Indonesia", code: "NSK-3K9D", studentIds: ["s5", "s6", "s7"] },
  { id: "c3", name: "X MIPA 3", subject: "Menulis Kreatif", code: "NSK-8M1X", studentIds: ["s8", "s1"] },
];

const students: Student[] = [
  { id: "s1", name: "Aulia Rahma", email: "aulia@sekolah.id", classIds: ["c1", "c3"] },
  { id: "s2", name: "Bima Pratama", email: "bima@sekolah.id", classIds: ["c1"] },
  { id: "s3", name: "Citra Lestari", email: "citra@sekolah.id", classIds: ["c1"] },
  { id: "s4", name: "Dimas Saputra", email: "dimas@sekolah.id", classIds: ["c1"] },
  { id: "s5", name: "Erika Putri", email: "erika@sekolah.id", classIds: ["c2"] },
  { id: "s6", name: "Fajar Nugroho", email: "fajar@sekolah.id", classIds: ["c2"] },
  { id: "s7", name: "Gita Maharani", email: "gita@sekolah.id", classIds: ["c2"] },
  { id: "s8", name: "Hana Salsabila", email: "hana@sekolah.id", classIds: ["c3"] },
];

const assignments: Assignment[] = [
  { id: "a1", classId: "c1", title: "Esai: Dampak Teknologi bagi Pelajar", instructions: "Tulis esai 500 kata dengan 3 argumen.", dueDate: "2026-11-12" },
  { id: "a2", classId: "c2", title: "Cerpen Bertema Lingkungan", instructions: "Tulis cerpen 2 halaman.", dueDate: "2026-11-20" },
  { id: "a3", classId: "c3", title: "Puisi Bebas", instructions: "Tulis puisi minimal 3 bait.", dueDate: "2026-11-28" },
  { id: "a4", classId: "c1", title: "Resensi Buku", instructions: "Resensi satu buku fiksi.", dueDate: "2026-11-02" },
];

const docs: StudentDoc[] = [
  { id: "d1", submissionId: "mock-submission-d1", studentId: "s1", classId: "c1", assignmentId: "a1", title: "Teknologi dan Masa Depan Pelajar", status: "progress", reviewStatus: "waiting", updatedAt: "2026-11-07T08:10:00", content:
  "<p>Teknologi telah mengubah cara belajar para pelajar di seluruh dunia. Dahulu, pengetahuan hanya bisa didapat dari buku dan penjelasan guru di kelas. Kini, siapa pun dapat mengakses ribuan sumber belajar hanya dengan sebuah gawai.</p><p>Namun, kemudahan ini membawa tantangan baru. Banyak pelajar yang mudah terdistraksi oleh media sosial dan permainan daring. Akibatnya, waktu belajar menjadi tidak efektif dan konsentrasi menurun.</p><p>Oleh karena itu, pelajar perlu belajar mengelola teknologi dengan bijak. Teknologi seharusnya menjadi alat bantu, bukan tujuan.</p>", },
  { id: "d2", submissionId: "mock-submission-d2", studentId: "s2", classId: "c1", assignmentId: "a1", title: "Gawai di Ruang Kelas", status: "completed", reviewStatus: "waiting", updatedAt: "2026-11-06T19:30:00", content: "<p>Gawai memiliki dua sisi...</p>" },
  { id: "d3", submissionId: "mock-submission-d3", studentId: "s5", classId: "c2", assignmentId: "a2", title: "Sungai yang Kembali Jernih", status: "progress", reviewStatus: "waiting", updatedAt: "2026-11-05T14:00:00", content: "<p>Pagi itu sungai...</p>" },
  { id: "d4", submissionId: "mock-submission-d4", studentId: "s3", classId: "c1", assignmentId: "a4", title: "Resensi Laskar Pelangi", status: "completed", reviewStatus: "reviewed", updatedAt: "2026-11-01T10:00:00", content: "<p>Novel ini bercerita...</p>" },
  { id: "d5", submissionId: "mock-submission-d5", studentId: "s8", classId: "c3", assignmentId: "a3", title: "Hujan di Ujung Senja", status: "draft", reviewStatus: "none", updatedAt: "2026-11-04T09:00:00", content: "<p>Hujan turun pelan...</p>" },
];

const comments: DocComment[] = [
  { id: "k1", docId: "d4", quote: "Novel ini bercerita", from: 3, to: 22, text: "Tambahkan nama pengarangnya di kalimat pembuka.", status: "pending", createdAt: "2026-11-02T10:00:00" },
  { id: "k2", docId: "d4", quote: "bercerita", from: 14, to: 23, text: "Pilih kata yang lebih spesifik.", status: "accepted", createdAt: "2026-11-02T10:05:00" },
];

export async function getClasses(): Promise<ClassRoom[]> {
  return [...classes];
}


type TipTapNode = {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: {
    type: string;
    attrs?: Record<string, unknown>;
  }[];
  content?: TipTapNode[];
};

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[char];
  });
}

function safeUrl(value: unknown): string {
  const url = String(value ?? "").trim();

  if (
    /^(https?:\/\/|mailto:|tel:|\/|#)/i.test(url)
  ) {
    return escapeHtml(url);
  }

  return "";
}

function safeImageUrl(value: unknown): string {
  const url = String(value ?? "").trim();

  // Izinkan gambar upload berbentuk Base64.
  // SVG sengaja tidak diizinkan.
  if (
    /^data:image\/(png|jpe?g|gif|webp|bmp|avif);base64,[a-z0-9+/]+={0,2}$/i.test(url)
  ) {
    return escapeHtml(url);
  }

  // Pertahankan dukungan gambar dari URL biasa.
  return safeUrl(url);
}

function getBlockStyle(attrs: Record<string, unknown>): string {
  const styles: string[] = [];

  const align = String(attrs.textAlign || "");

  if (["left", "center", "right", "justify"].includes(align)) {
    styles.push(`text-align:${align}`);
  }

  if (attrs.lineHeight) {
    styles.push(`line-height:${escapeHtml(attrs.lineHeight)}`);
  }

  const indent = Number(attrs.indent);

  if (Number.isFinite(indent) && indent > 0) {
    styles.push(`margin-left:${indent * 36}px`);
  }

  const firstLineIndent = Number(attrs.firstLineIndent);

  if (
    Number.isFinite(firstLineIndent) &&
    firstLineIndent > 0
  ) {
    styles.push(`text-indent:${firstLineIndent}px`);
  }

  return styles.length
    ? ` style="${styles.join(";")}"`
    : "";
}

function tiptapNodeToHtml(node: TipTapNode): string {
  if (node.type === "text") {
    let html = escapeHtml(node.text);

    for (const mark of node.marks || []) {
      const attrs = mark.attrs || {};

      switch (mark.type) {
        case "bold":
          html = `<strong>${html}</strong>`;
          break;

        case "italic":
          html = `<em>${html}</em>`;
          break;

        case "strike":
          html = `<s>${html}</s>`;
          break;

        case "underline":
          html = `<u>${html}</u>`;
          break;

        case "code":
          html = `<code>${html}</code>`;
          break;

        case "superscript":
          html = `<sup>${html}</sup>`;
          break;

        case "subscript":
          html = `<sub>${html}</sub>`;
          break;

        case "highlight": {
          const color = attrs.color
            ? `background-color:${escapeHtml(attrs.color)};`
            : "background-color:#fff0a6;";

          html = `<mark style="${color}">${html}</mark>`;
          break;
        }

        case "textStyle": {
          const styles: string[] = [];

          if (attrs.color) {
            styles.push(`color:${escapeHtml(attrs.color)}`);
          }

          if (attrs.fontFamily) {
            styles.push(`font-family:${escapeHtml(attrs.fontFamily)}`);
          }

          if (attrs.fontSize) {
            styles.push(`font-size:${escapeHtml(attrs.fontSize)}`);
          }

          if (styles.length) {
            html = `<span style="${styles.join(";")}">${html}</span>`;
          }

          break;
        }

        case "link": {
          const href = safeUrl(attrs.href);

          if (href) {
            html = `<a href="${href}" target="_blank" rel="noopener noreferrer">${html}</a>`;
          }

          break;
        }
      }
    }

    return html;
  }

  const children = (node.content || [])
    .map(tiptapNodeToHtml)
    .join("");

  const attrs = node.attrs || {};

  switch (node.type) {
    case "doc":
      return children;

case "paragraph": {
  const style = getBlockStyle(attrs);

  return `<p${style}>${children || ""}</p>`;
}

case "heading": {
  const level = Math.min(
    6,
    Math.max(1, Number(attrs.level) || 1)
  );

  const style = getBlockStyle(attrs);

  return `<h${level}${style}>${children}</h${level}>`;
}

    case "bulletList":
      return `<ul>${children}</ul>`;

    case "orderedList":
      return `<ol>${children}</ol>`;

    case "listItem":
      return `<li>${children}</li>`;

    case "blockquote":
      return `<blockquote>${children}</blockquote>`;

    case "codeBlock":
      return `<pre><code>${children}</code></pre>`;

    case "hardBreak":
      return "<br>";

    case "horizontalRule":
      return "<hr>";

      case "pageBreak":
  return '<div data-type="page-break  "></div>';

case "image": {
  const src = safeImageUrl(attrs.src);

  if (!src) return "";

  const styles: string[] = [
    "height:auto",
    "max-width:100%",
  ];

  const width = Number(attrs.width);

  if (Number.isFinite(width) && width > 0) {
    styles.push(`width:${width}px`);
  }

  const height = Number(attrs.height);

  if (Number.isFinite(height) && height > 0) {
    styles.push(`height:${height}px`);
  }

  return `
    <img
      src="${src}"
      alt="${escapeHtml(attrs.alt || "")}"
      style="${styles.join(";")}"
    />
  `;
}

default:
  return children;
}
}

function tiptapJsonToHtml(content: unknown): string {
  let parsed = content;

  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return `<p>${escapeHtml(parsed)}</p>`;
    }
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    !("type" in parsed)
  ) {
    return "<p>Belum ada isi naskah</p>";
  }

  return tiptapNodeToHtml(parsed as TipTapNode);
}

function mapDocStatus(status: string): DocStatus {
  if (status === "completed") return "completed";

  if (
    status === "progress" ||
    status === "in_progress"
  ) {
    return "progress";
  }

  return "draft";
}

export async function getStudents(
  classIds: string[]
): Promise<Student[]> {
  if (classIds.length === 0) return [];

  // Ambil seluruh anggota kelas milik guru.
  const { data: memberRows, error: memberError } =
    await supabase
      .from("class_members")
      .select("class_id, student_id")
      .in("class_id", classIds);

  if (memberError) throw memberError;

  const studentIds = [
    ...new Set((memberRows || []).map((item) => item.student_id)),
  ];

  if (studentIds.length === 0) return [];

  // Ambil identitas murid.
  const { data: profileRows, error: profileError } =
    await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", studentIds)
      .eq("role", "murid");

  if (profileError) throw profileError;

  return (profileRows || []).map((profile) => ({
    id: profile.id,
    name: profile.full_name || "Murid",
    email: "",
    classIds: (memberRows || [])
      .filter((member) => member.student_id === profile.id)
      .map((member) => member.class_id),
  }));
}

export async function getAssignments(): Promise<Assignment[]> {
  return [...assignments];
}

export async function getStudentDocs(
  teacherId: string
): Promise<StudentDoc[]> {
  type SubmissionRow = {
    id: string;
    assignment_id: string;
    student_id: string;
    document_id: string;
    status: string;
    submitted_at: string | null;

    assignments: {
      id: string;
      class_id: string;
      teacher_id: string;
      title: string;
    };

    documents: {
      id: string;
      user_id: string;
      title: string;
      status: string;
      content: unknown;
      updated_at: string;
    };
  };

  const { data, error } = await supabase
    .from("submissions")
    .select(`
      id,
      assignment_id,
      student_id,
      document_id,
      status,
      submitted_at,
      assignments!inner (
        id,
        class_id,
        teacher_id,
        title
      ),
      documents!inner (
        id,
        user_id,
        title,
        status,
        content,
        updated_at
      )
    `)
    .eq("assignments.teacher_id", teacherId)
    .order("submitted_at", { ascending: false });

  if (error) {
    console.error("Gagal mengambil submission:", error);
    throw error;
  }

  const rows = (data || []) as unknown as SubmissionRow[];

  return rows.map((item) => {
  const assignment = item.assignments;
  const document = item.documents;

  const submissionStatus = (
    item.status || ""
  ).toLowerCase();

  const reviewStatus: ReviewStatus =
    submissionStatus === "reviewed"
      ? "reviewed"
      : submissionStatus === "submitted"
        ? "waiting"
        : "none";

return {
  id: document.id,
  submissionId: item.id,
  studentId: item.student_id,
  classId: assignment.class_id,
  assignmentId: assignment.id,
  title: document.title || assignment.title,
  status: mapDocStatus(document.status || "draft"),
  reviewStatus,
  updatedAt:
    item.submitted_at ||
    document.updated_at ||
    new Date().toISOString(),
  submittedAt: item.submitted_at,
  content: tiptapJsonToHtml(document.content),
};
});
}

type NewComment = Omit<DocComment, "id" | "status" | "createdAt"> & {
  submissionId: string;
};

// AMBIL KOMENTAR DARI SUPABASE
export async function getComments(): Promise<DocComment[]> {
  const { data, error } = await supabase
    .from("doc_comments")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Gagal mengambil komentar:", error);
    throw error;
  }

  return (data || []).map((row) => ({
    id: row.id,
    docId: row.document_id,
    quote: row.quote_text || "",
    from: row.selection_from ?? 0,
    to: row.selection_to ?? 0,
    text: row.content,
    status: row.status as CommentStatus,
    createdAt: row.created_at,
  }));
}

// ---------- Operasi kelas ----------
// Nanti isi fungsi-fungsi ini diganti query Supabase.

function makeClassCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // tanpa O/0/I/1 agar tidak membingungkan
  let out = "";
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return `NSK-${out}`;
}

export async function createClassRoom(input: {
  name: string;
  subject: string;
}): Promise<ClassRoom> {
  const room: ClassRoom = {
    id: `c${Date.now()}`,
    name: input.name,
    subject: input.subject,
    code: makeClassCode(),
    studentIds: [],
  };
  classes.push(room);
  return { ...room };
}

export async function updateClassRoom(
  id: string,
  input: { name: string; subject: string }
): Promise<ClassRoom> {
  const room = classes.find((item) => item.id === id);
  if (!room) throw new Error("Kelas tidak ditemukan.");
  room.name = input.name;
  room.subject = input.subject;
  return { ...room };
}

export async function regenerateClassCode(id: string): Promise<string> {
  const room = classes.find((item) => item.id === id);
  if (!room) throw new Error("Kelas tidak ditemukan.");
  room.code = makeClassCode();
  return room.code;
}

export async function deleteClassRoom(id: string): Promise<void> {
  const index = classes.findIndex((item) => item.id === id);
  if (index !== -1) classes.splice(index, 1);
}

// ---------- Operasi tugas ----------
// Nanti isi fungsi-fungsi ini diganti query Supabase.

export async function createAssignment(
  input: Omit<Assignment, "id">
): Promise<Assignment> {
  const item: Assignment = { id: `a${Date.now()}`, ...input };
  assignments.push(item);
  return { ...item };
}

export async function updateAssignment(
  id: string,
  input: Omit<Assignment, "id">
): Promise<Assignment> {
  const item = assignments.find((entry) => entry.id === id);
  if (!item) throw new Error("Tugas tidak ditemukan.");
  Object.assign(item, input);
  return { ...item };
}

export async function deleteAssignment(id: string): Promise<void> {
  const index = assignments.findIndex((entry) => entry.id === id);
  if (index !== -1) assignments.splice(index, 1);
}

// ---------- Operasi komentar & tinjauan ----------
// Nanti isi fungsi-fungsi ini diganti query Supabase.

// SIMPAN KOMENTAR KE SUPABASE
export async function addComment(
  input: NewComment
): Promise<DocComment> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) throw authError;
  if (!user) throw new Error("Sesi guru tidak ditemukan.");

  const { data, error } = await supabase
    .from("doc_comments")
    .insert({
      submission_id: input.submissionId,
      document_id: input.docId,
      teacher_id: user.id,
      content: input.text,
      quote_text: input.quote,
      selection_from: input.from,
      selection_to: input.to,
      status: "pending",
    })
    .select("*")
    .single();

  if (error) {
    console.error("Gagal menyimpan komentar:", error);
    throw error;
  }

  return {
    id: data.id,
    docId: data.document_id,
    quote: data.quote_text || "",
    from: data.selection_from ?? 0,
    to: data.selection_to ?? 0,
    text: data.content,
    status: data.status as CommentStatus,
    createdAt: data.created_at,
  };
}

// HAPUS KOMENTAR
export async function deleteComment(id: string): Promise<void> {
  const { error } = await supabase
    .from("doc_comments")
    .delete()
    .eq("id", id);

  if (error) {
    console.error("Gagal menghapus komentar:", error);
    throw error;
  }
}

// PERBARUI STATUS KOMENTAR
export async function setCommentStatus(
  id: string,
  status: CommentStatus
): Promise<DocComment> {
  const { data, error } = await supabase
    .from("doc_comments")
    .update({ status })
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    console.error("Gagal memperbarui status komentar:", error);
    throw error;
  }

  return {
    id: data.id,
    docId: data.document_id,
    quote: data.quote_text || "",
    from: data.selection_from ?? 0,
    to: data.selection_to ?? 0,
    text: data.content,
    status: data.status as CommentStatus,
    createdAt: data.created_at,
  };
}


export async function setDocReviewStatus(
  docId: string,
  status: ReviewStatus
): Promise<void> {
  const submissionStatus =
    status === "reviewed" ? "reviewed" : "submitted";

  const { data, error } = await supabase
    .from("submissions")
    .update({ status: submissionStatus })
    .eq("document_id", docId)
    .select("id");

  if (error) {
    console.error("Gagal memperbarui status peninjauan:", error);
    throw error;
  }

  if (!data || data.length === 0) {
    throw new Error(
      "Submission tidak ditemukan atau tidak memiliki izin untuk diperbarui."
    );
  }
}


export async function updateDocContent(
  docId: string,
  content: string
): Promise<void> {
  const item = docs.find((entry) => entry.id === docId);
  if (!item) throw new Error("Naskah tidak ditemukan.");
  item.content = content;
}