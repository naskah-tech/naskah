export type DocStatus = "draft" | "progress" | "completed";
export type ReviewStatus = "waiting" | "reviewed" | "none";
export type CommentStatus = "pending" | "accepted" | "declined";

export type ClassRoom = {
  id: string;
  name: string;
  subject: string;
  code: string; // kode gabung kelas
  studentIds: string[];
};

export type Student = {
  id: string;
  name: string;
  email: string;
  classIds: string[];
};

export type Assignment = {
  id: string;
  classId: string;
  title: string;
  instructions: string;
  dueDate: string;

  formatRules?: {
    paperSize: "A4" | "Letter" | "Legal";
    marginTop: number;
    marginBottom: number;
    marginLeft: number;
    marginRight: number;
    fontFamily: string;
    fontSize: number;
    lineSpacing: number;
    minWordCount: number;
  };
};

export type StudentDoc = {
  id: string;
  submissionId: string;
  studentId: string;
  classId: string;
  assignmentId?: string;
  title: string;
  status: DocStatus;
  reviewStatus: ReviewStatus;
  updatedAt: string;
  submittedAt?: string | null;
  content: string;
};

// Komentar ala GDocs: menempel pada potongan teks tertentu.
// Guru menulis komentar, murid memilih terima atau tolak.
export type DocComment = {
  id: string;
  docId: string;
  quote: string; // potongan teks yang dikomentari
  from: number; // posisi awal di editor
  to: number; // posisi akhir di editor
  text: string; // isi komentar guru
  status: CommentStatus;
  createdAt: string;
};