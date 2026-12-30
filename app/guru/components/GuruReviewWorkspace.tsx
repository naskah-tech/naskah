"use client";

import { useEffect, useRef, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import type { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import Superscript from "@tiptap/extension-superscript";
import Subscript from "@tiptap/extension-subscript";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyleKit } from "@tiptap/extension-text-style";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table/row";
import { TableHeader } from "@tiptap/extension-table/header";
import { TableCell } from "@tiptap/extension-table/cell";
import { PaginationPlus } from "tiptap-pagination-plus";
import type {
  CommentStatus,
  DocComment,
  ReviewStatus,
  StudentDoc,
} from "../../lib/types";
import {
  NaskahBlockStyle,
  NaskahImage,
  NaskahPageBreak,
  NaskahTableBorders,
} from "../../lib/naskah-extensions";
import {
  applyFormatSuggestion,
  formatLabels,
  listSuggestions,
  resolveSuggestion,
  SuggestionTracking,
  suggestionMarks,
  type FormatKind,
  type SuggestionItem,
} from "../../lib/suggestions";
import { CommentHighlight, locate, type TextSelection } from "./GuruReviewReader";

type NewComment = Omit<DocComment, "id" | "status" | "createdAt"> & {
  submissionId: string;
};

type Props = {
  doc: StudentDoc;
  studentName: string;
  className: string;
  assignmentTitle: string;
  comments: DocComment[];
  teacherName: string;
  onBack: () => void;
  onSetReviewStatus: (docId: string, status: ReviewStatus) => Promise<void>;
  onAddComment: (input: NewComment) => Promise<void>;
  onDeleteComment: (id: string) => Promise<void>;
  onSetCommentStatus: (id: string, status: CommentStatus) => Promise<void>;
  onToast: (message: string) => void;
  onSaveSuggestions: (
  submissionId: string,
  docId: string,
  suggestions: SuggestionItem[]
) => Promise<void>;
};

const commentLabel: Record<CommentStatus, string> = {
  pending: "Menunggu murid",
  accepted: "Diterima",
  declined: "Ditolak",
};

const fonts = [
  "Arial", "Georgia", "Times New Roman", "Courier New", "Verdana",
  "Tahoma", "Comic Sans MS", "Plus Jakarta Sans", "Sora",
];
const sizes = ["12px", "14px", "16px", "18px", "20px", "24px", "28px", "36px"];
const zoomPresets = [50, 75, 90, 100, 110, 125, 150];

function formatDateTime(iso: string) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

/* ---------------- ruler ---------------- */

function Ruler({ width, margin, zoom }: { width: number; margin: number; zoom: number }) {
  const step = 96 / 2.54 / 4; // tick tiap 0,25 cm
  const first = Math.ceil(-margin / step);
  const last = Math.floor((width - margin) / step);

  const ticks: { x: number; i: number }[] = [];
  for (let i = first; i <= last; i++) ticks.push({ x: margin + i * step, i });

  return (
    <div className="g-ruler" style={{ width, zoom }}>
      <div className="g-ruler-margin" style={{ left: 0, width: margin }} />
      <div className="g-ruler-margin" style={{ right: 0, width: margin }} />

      {ticks.map(({ x, i }) => {
        const cm = i % 4 === 0;
        const half = !cm && i % 2 === 0;

        return (
          <span key={i}>
            <i
              className={`g-ruler-tick ${cm ? "cm" : half ? "half" : "quarter"}`}
              style={{ left: x }}
            />
            {cm && i !== 0 && (
              <small className="g-ruler-num" style={{ left: x }}>
                {Math.abs(i / 4)}
              </small>
            )}
          </span>
        );
      })}

      <b className="g-ruler-handle" style={{ left: margin }} />
      <b className="g-ruler-handle" style={{ left: width - margin }} />
    </div>
  );
}

/* ---------------- komponen utama ---------------- */

export default function GuruReviewWorkspace({
  doc,
  studentName,
  className,
  assignmentTitle,
  comments,
  teacherName,
  onBack,
  onSaveSuggestions,
  onSetReviewStatus,
  onAddComment,
  onDeleteComment,
  onSetCommentStatus,
  onToast,
}: Props) {
  const [, setTick] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [activeSuggestionId, setActiveSuggestionId] = useState<string | null>(null);
  const [words, setWords] = useState(0);
  const [chars, setChars] = useState(0);

  const [panelOpen, setPanelOpen] = useState(true);
  const [panelTab, setPanelTab] = useState<"revisi" | "komentar">("revisi");

  const [zoom, setZoom] = useState(100);
  const [showRuler, setShowRuler] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);

  const [selection, setSelection] = useState<TextSelection | null>(null);
  const [draft, setDraft] = useState<TextSelection | null>(null);
  const [draftText, setDraftText] = useState("");
  const [sending, setSending] = useState(false);
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);

  const stateRef = useRef({ comments, activeId: activeCommentId });
  stateRef.current = { comments, activeId: activeCommentId };

  const authorRef = useRef(teacherName);
  authorRef.current = teacherName;

  function refresh(ed: Editor) {
    setSuggestions(listSuggestions(ed.state.doc));
    const text = ed.getText();
    setWords(text.trim() ? text.trim().split(/\s+/).length : 0);
    setChars(text.length);
  }

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4, 5, 6] },
        link: { openOnClick: false },
      }),
      PaginationPlus.configure({
        pageHeight: 1123,
        pageWidth: 794,
        pageGap: 32,
        pageGapBorderSize: 1,
        pageGapBorderColor: "#e2d8d0",
        pageBreakBackground: "#f1eae3",
        marginTop: 0,
        marginBottom: 0,
        marginLeft: 96,
        marginRight: 96,
        contentMarginTop: 96,
        contentMarginBottom: 96,
      }),
      NaskahPageBreak.configure({ shortcut: false }),
      NaskahBlockStyle,
      TextAlign.configure({
        types: ["heading", "paragraph"],
        alignments: ["left", "center", "right", "justify"],
      }),
      TextStyleKit,
      Highlight.configure({ multicolor: true }),
      Superscript,
      Subscript,
      NaskahImage.configure({ inline: true, allowBase64: true }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      NaskahTableBorders,
      ...suggestionMarks,
      SuggestionTracking.configure({
        getAuthor: () => authorRef.current,
        enabled: () => true,
      }),
      CommentHighlight.configure({
        getState: () => stateRef.current,
        onPick: (id) => {
          setActiveCommentId(id);
          setPanelTab("komentar");
        },
      }),
    ],
    content: doc.content || "<p></p>",
    immediatelyRender: false,
    editorProps: { attributes: { class: "g-ws-editable" } },

    onUpdate: ({ editor: ed }) => {
      setDirty(true);
      refresh(ed);
    },

    onSelectionUpdate: ({ editor: ed }) => {
      setTick((value) => value + 1);

      const { from, to, empty } = ed.state.selection;
      if (empty) {
        setSelection(null);
        return;
      }

      const quote = ed.state.doc.textBetween(from, to, "\n");
      setSelection(quote.trim() ? { from, to, quote } : null);
    },
  });

  
  // Sinkronkan isi editor ketika submission mendapatkan versi terbaru.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;

    const timer = window.setTimeout(() => {
      if (editor.isDestroyed) return;

      editor.commands.setContent(
        doc.content || "<p></p>",
        { emitUpdate: false }
      );

      refresh(editor);
      setDirty(false);
      setSuggestions(listSuggestions(editor.state.doc));
      setActiveSuggestionId(null);
      setSelection(null);
      setDraft(null);
      setDraftText("");
      setActiveCommentId(null);
    }, 10);

    return () => window.clearTimeout(timer);
  }, [
    editor,
    doc.id,
    doc.submissionId,
    doc.content,
    doc.updatedAt,
  ]);

  // segarkan highlight komentar
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.view.dispatch(editor.state.tr.setMeta("commentHighlight", Date.now()));
  }, [editor, comments, activeCommentId]);

  // gulir ke teks yang dikomentari
  useEffect(() => {
    if (!editor || editor.isDestroyed || !activeCommentId) return;

    const comment = comments.find((item) => item.id === activeCommentId);
    if (!comment) return;

    const range = locate(editor.state.doc, comment);
    if (!range) return;

    try {
      const { node } = editor.view.domAtPos(range.from);
      const el = node instanceof HTMLElement ? node : node.parentElement;
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
    } catch {
      // abaikan
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, activeCommentId]);

  /* ---------- aksi ---------- */

  function suggest(kind: FormatKind, value: string | null = null) {
    if (!editor) return;

    const result = applyFormatSuggestion(editor, kind, value, teacherName);

    if (result === "empty") onToast("Blok teksnya dulu untuk mengusulkan format.");
    if (result === "cancelled") onToast("Usulan format dibatalkan.");
  }

  function focusSuggestion(id: string) {
    if (!editor) return;
    setActiveSuggestionId(id);

    const nodes = editor.view.dom.querySelectorAll(`[data-sg-id="${id}"]`);
    nodes[0]?.scrollIntoView({ block: "center", behavior: "smooth" });

    nodes.forEach((el) => el.classList.add("sg-flash"));
    window.setTimeout(
      () => nodes.forEach((el) => el.classList.remove("sg-flash")),
      1600
    );
  }

  function withdraw(id: string) {
    if (!editor) return;
    resolveSuggestion(editor, id, "reject");
    onToast("Revisi ditarik kembali.");
  }

  function handleStageClick(event: React.MouseEvent) {
    const el = (event.target as HTMLElement).closest("[data-sg-id]");
    if (!el) return;

    setPanelOpen(true);
    setPanelTab("revisi");
    setActiveSuggestionId(el.getAttribute("data-sg-id"));
  }


async function save() {
  if (!editor) return;

  setSaving(true);

  try {
    const latestSuggestions = listSuggestions(editor.state.doc);

    await onSaveSuggestions(
      doc.submissionId,
      doc.id,
      latestSuggestions
    );

    setSuggestions(latestSuggestions);
    setDirty(false);
    onToast("Revisi berhasil disimpan.");
  } catch (error) {
    console.error("Gagal menyimpan revisi:", error);
    onToast("Gagal menyimpan revisi. Coba lagi.");
  } finally {
    setSaving(false);
  }
}

useEffect(() => {
  const handleSaveShortcut = (event: KeyboardEvent) => {
    if (
      (event.ctrlKey || event.metaKey) &&
      event.altKey &&
      event.key.toLowerCase() === "s"
    ) {
      event.preventDefault();
      event.stopPropagation();

      void save();
    }
  };

  window.addEventListener("keydown", handleSaveShortcut);

  return () => {
    window.removeEventListener("keydown", handleSaveShortcut);
  };
}, [save]);

  function back() {
    if (dirty && !window.confirm("Ada revisi yang belum disimpan. Tetap keluar?")) {
      return;
    }
    onBack();
  }

  async function sendComment() {
    if (!draft) return;

    const text = draftText.trim();
    if (!text) {
      onToast("Tulis komentar terlebih dahulu.");
      return;
    }

    setSending(true);
    try {
await onAddComment({
  submissionId: doc.submissionId,
  docId: doc.id,
  quote: draft.quote,
  from: draft.from,
  to: draft.to,
  text,
});
      setDraft(null);
      setDraftText("");
      setSelection(null);
    } catch (error) {
      console.error("Gagal menambah komentar:", error);
      onToast("Gagal menambah komentar. Coba lagi.");
    } finally {
      setSending(false);
    }
  }

  const isReviewed = doc.reviewStatus === "reviewed";
  const sortedComments = [...comments].sort(
  (a, b) =>
    new Date(b.createdAt).getTime() -
    new Date(a.createdAt).getTime()
);
  const active = (name: string) => (editor?.isActive(name) ? "is-active" : "");
  const locked = "Belum bisa diusulkan sebagai revisi";

  return (
    <>
      {/* ---------- HEADER ---------- */}
<div className="g-ws-head">
  <div className="g-ws-title">
    <button type="button" className="g-back" onClick={back}>
      ⬅ Semua naskah
    </button>
    <h1>{doc.title}</h1>
    <p>
      {studentName} · {className}
      {assignmentTitle ? ` · ${assignmentTitle}` : ""}
    </p>
  </div>

  <div className="g-ws-actions">
          <span className={`g-ws-dirty ${dirty ? "on" : ""}`}>
            {dirty ? "● Belum disimpan" : "● Tersimpan"}
          </span>

          <button
            type="button"
            className="g-btn-ghost"
            onClick={() => setPanelOpen((value) => !value)}
          >
            {panelOpen ? "Tutup panel" : "Buka panel"}
          </button>

          <button
            type="button"
            className="g-btn-ghost"
            onClick={() =>
              onSetReviewStatus(doc.id, isReviewed ? "waiting" : "reviewed")
            }
          >
            {isReviewed ? "↺ Buka kembali" : "✓ Tandai selesai ditinjau"}
          </button>

          <button
            title="Ctrl + Alt + S"
            type="button"
            className="g-btn-solid"
            disabled={saving}
            onClick={save}
          >
            {saving ? "Menyimpan..." : "Simpan revisi"}
          </button>
        </div>
      </div>

      <div className={`g-ws-grid ${panelOpen ? "" : "collapsed"}`}>
        {/* ---------- WORKSPACE ---------- */}
        <section className="g-ws">
          <div className="g-ws-tools">
            {/* MENUBAR */}
            <div className="g-ws-menubar" onMouseLeave={() => setMenu(null)}>
              {["File", "Edit", "View", "Format", "Tools"].map((name) => (
                <div className="g-ws-menu" key={name}>
                  <button
                    type="button"
                    className={menu === name ? "open" : ""}
                    onClick={() => setMenu(menu === name ? null : name)}
                  >
                    {name}
                  </button>

                  {menu === name && (
                    <div className="g-ws-dropdown">
                      {name === "File" && (
                        <button
                          title="Ctrl + Alt + S"
                          type="button"
                          onClick={() => {
                            save();
                            setMenu(null);
                          }}
                        >
                          <span>Simpan revisi</span>
                        </button>
                      )}

                      {name === "Edit" && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              editor?.chain().focus().undo().run();
                              setMenu(null);
                            }}
                          >
                            <span>Undo</span>
                            <small>Ctrl + Z</small>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              editor?.chain().focus().redo().run();
                              setMenu(null);
                            }}
                          >
                            <span>Redo</span>
                            <small>Ctrl + Y</small>
                          </button>
                        </>
                      )}

                      {name === "View" && (
                        <>
                          <div className="g-ws-zoom">
                            <button
                              type="button"
                              disabled={zoom <= 50}
                              onClick={() => setZoom((value) => Math.max(50, value - 10))}
                            >
                              −
                            </button>
                            <strong>{zoom}%</strong>
                            <button
                              type="button"
                              disabled={zoom >= 150}
                              onClick={() => setZoom((value) => Math.min(150, value + 10))}
                            >
                              +
                            </button>
                          </div>

                          <div className="g-ws-zoom-presets">
                            {zoomPresets.map((value) => (
                              <button
                                key={value}
                                type="button"
                                className={zoom === value ? "selected" : ""}
                                onClick={() => setZoom(value)}
                              >
                                {value}%
                              </button>
                            ))}
                          </div>

                          <div className="g-ws-sep" />

                          <button
                            type="button"
                            onClick={() => {
                              setShowRuler((value) => !value);
                              setMenu(null);
                            }}
                          >
                            <span>{showRuler ? "✓ Hide ruler" : "Show ruler"}</span>
                          </button>
                        </>
                      )}

                      {name === "Format" &&
                        (["bold", "italic", "underline", "strike"] as FormatKind[]).map(
                          (kind) => (
                            <button
                              key={kind}
                              type="button"
                              onClick={() => {
                                suggest(kind);
                                setMenu(null);
                              }}
                            >
                              <span>
                                {editor?.isActive(kind) ? "✓ " : ""}
                                {formatLabels[kind]}
                              </span>
                              <small>usulan</small>
                            </button>
                          )
                        )}

                      {name === "Tools" && (
                        <button
                          type="button"
                          onClick={() => {
                            onToast(`${words} kata · ${chars} karakter`);
                            setMenu(null);
                          }}
                        >
                          <span>Word count</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* TOOLBAR */}
            <div className="g-ws-toolbar">
              <div className="g-ws-group">
                <button
                  type="button"
                  title="Undo"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => editor?.chain().focus().undo().run()}
                  disabled={!editor?.can().undo()}
                >
                  ↶
                </button>
                <button
                  type="button"
                  title="Redo"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => editor?.chain().focus().redo().run()}
                  disabled={!editor?.can().redo()}
                >
                  ↷
                </button>
              </div>

              <span className="g-ws-divider" />

              <div className="g-ws-group">
                <button type="button" title="Tebal (usulan)" className={active("bold")}
                  onMouseDown={(e) => e.preventDefault()} onClick={() => suggest("bold")}>
                  <b>B</b>
                </button>
                <button type="button" title="Miring (usulan)" className={active("italic")}
                  onMouseDown={(e) => e.preventDefault()} onClick={() => suggest("italic")}>
                  <i>I</i>
                </button>
                <button type="button" title="Garis bawah (usulan)" className={active("underline")}
                  onMouseDown={(e) => e.preventDefault()} onClick={() => suggest("underline")}>
                  <u>U</u>
                </button>
                <button type="button" title="Coret (usulan)" className={active("strike")}
                  onMouseDown={(e) => e.preventDefault()} onClick={() => suggest("strike")}>
                  <s>S</s>
                </button>
                <button type="button" title="Stabilo (usulan)" className={active("highlight")}
                  onMouseDown={(e) => e.preventDefault()} onClick={() => suggest("highlight")}>
                  <span style={{ background: "#fff2a8", padding: "1px 4px" }}>H</span>
                </button>
                <button type="button" title="Superskrip (usulan)" className={active("superscript")}
                  onMouseDown={(e) => e.preventDefault()} onClick={() => suggest("superscript")}>
                  x<sup>2</sup>
                </button>
                <button type="button" title="Subskrip (usulan)" className={active("subscript")}
                  onMouseDown={(e) => e.preventDefault()} onClick={() => suggest("subscript")}>
                  x<sub>2</sub>
                </button>
              </div>

              <span className="g-ws-divider" />

              <div className="g-ws-group">
                <select
                  title="Jenis huruf (usulan)"
                  value=""
                  onChange={(event) => suggest("fontFamily", event.target.value)}
                >
                  <option value="">Font</option>
                  {fonts.map((font) => (
                    <option key={font} value={font} style={{ fontFamily: font }}>
                      {font}
                    </option>
                  ))}
                </select>

                <select
                  title="Ukuran huruf (usulan)"
                  value=""
                  onChange={(event) => suggest("fontSize", event.target.value)}
                >
                  <option value="">Ukuran</option>
                  {sizes.map((size) => (
                    <option key={size} value={size}>
                      {size.replace("px", "")}
                    </option>
                  ))}
                </select>

                <label className="g-ws-color" title="Warna teks (usulan)">
                  <span>A</span>
                  <input
                    type="color"
                    defaultValue="#351f23"
                    onChange={(event) => suggest("color", event.target.value)}
                  />
                </label>
              </div>

              <span className="g-ws-divider" />

              {/* struktur: belum bisa dilacak sebagai revisi */}
              <div className="g-ws-group">
                <select title={locked} disabled>
                  <option>Format</option>
                </select>
                <button type="button" title={locked} disabled>❝</button>
                <button type="button" title={locked} disabled>☰</button>
                <button type="button" title={locked} disabled>• List</button>
                <button type="button" title={locked} disabled>1. List</button>
              </div>
            </div>

            {showRuler && <Ruler width={794} margin={96} zoom={zoom / 100} />}
          </div>

          {/* KERTAS */}
          <div
            className="g-stage"
            style={{ zoom: zoom / 100 }}
            onClick={handleStageClick}
          >
            <EditorContent editor={editor} />
          </div>

          <div className="g-ws-counts">
            <span>{words} kata</span>
            <span>{chars} karakter</span>
            <span>{suggestions.length} revisi</span>
          </div>
        </section>

        {/* ---------- PANEL REVISI / KOMENTAR ---------- */}
        <aside className="g-review-side">
          <section className="g-panel">
            <div className="g-tabs">
              <button
                type="button"
                className={panelTab === "revisi" ? "active" : ""}
                onClick={() => setPanelTab("revisi")}
              >
                Revisi <span>{suggestions.length}</span>
              </button>
              <button
                type="button"
                className={panelTab === "komentar" ? "active" : ""}
                onClick={() => setPanelTab("komentar")}
              >
                Komentar <span>{comments.length}</span>
              </button>
            </div>

            {/* ===== TAB REVISI ===== */}
            {panelTab === "revisi" && (
              <>
                <p className="g-hint" style={{ marginTop: 0 }}>
                  ✦ Ketik, hapus, atau format langsung di naskah. Murid yang akan
                  menerima atau menolak tiap revisi.
                </p>

                {suggestions.length === 0 ? (
                  <p className="g-muted">Belum ada revisi.</p>
                ) : (
                  <div className="g-cmt-list">
                    {suggestions.map((item) => (
                      <div
                        key={item.id}
                        className={`g-sg-item ${item.type} ${
                          activeSuggestionId === item.id ? "active" : ""
                        }`}
                        onClick={() => focusSuggestion(item.id)}
                      >
                        {item.deleted && (
                          <p className="g-sg-del">− {item.deleted}</p>
                        )}
                        {item.inserted && (
                          <p className="g-sg-ins">+ {item.inserted}</p>
                        )}
                        {item.formats.map((f) => (
                          <p className="g-sg-fmt" key={f.kind}>
                            {f.on ? "" : "Hapus "}
                            {formatLabels[f.kind]}
                            {f.value ? ` → ${f.value}` : ""}: “{f.text}”
                          </p>
                        ))}

                        <div className="g-cmt-meta">
                          <span className="g-cmt-badge pending">
                            {item.type === "replace"
                              ? "Penggantian"
                              : item.type === "insert"
                                ? "Tambahan"
                                : item.type === "delete"
                                  ? "Hapus"
                                  : "Format"}
                          </span>
                          <small>{formatDateTime(item.createdAt)}</small>
                          <button
                            type="button"
                            title="Tarik kembali revisi"
                            onClick={(event) => {
                              event.stopPropagation();
                              withdraw(item.id);
                            }}
                          >
                            ↺
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* ===== TAB KOMENTAR ===== */}
            {panelTab === "komentar" && (
              <>
                {draft ? (
                  <div className="g-composer">
                    <blockquote>“{draft.quote}”</blockquote>

                    <textarea
                      rows={4}
                      maxLength={500}
                      autoFocus
                      placeholder="Tulis komentarmu untuk bagian ini..."
                      value={draftText}
                      onChange={(event) => setDraftText(event.target.value)}
                    />

                    <div className="g-composer-actions">
                      <small>{draftText.length}/500</small>
                      <button
                        type="button"
                        className="g-btn-ghost"
                        disabled={sending}
                        onClick={() => {
                          setDraft(null);
                          setDraftText("");
                        }}
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        className="g-btn-solid"
                        disabled={sending}
                        onClick={sendComment}
                      >
                        {sending ? "Mengirim..." : "Kirim"}
                      </button>
                    </div>
                  </div>
                ) : selection ? (
                  <div className="g-select-bar">
                    <small>Teks dipilih:</small>
                    <q>
                      {selection.quote.length > 90
                        ? `${selection.quote.slice(0, 90)}…`
                        : selection.quote}
                    </q>
                    <button
                      type="button"
                      className="g-btn-solid"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setDraft(selection);
                        setDraftText("");
                      }}
                    >
                      ✦ Komentari bagian ini
                    </button>
                  </div>
                ) : (
                  <p className="g-hint" style={{ marginTop: 0 }}>
                    ✦ Blok teks pada naskah, lalu klik “Komentari bagian ini”.
                  </p>
                )}

                {sortedComments.length === 0 ? (
                  <p className="g-muted">Belum ada komentar.</p>
                ) : (
                  <div className="g-cmt-list">
                    {sortedComments.map((item) => (
                      <div
                        key={item.id}
                        className={`g-cmt-item ${item.status} ${
                          activeCommentId === item.id ? "active" : ""
                        }`}
                        onClick={() => setActiveCommentId(item.id)}
                      >
                        <blockquote>“{item.quote}”</blockquote>
                        <p>{item.text}</p>

                        <div className="g-cmt-meta">
                          <span className={`g-cmt-badge ${item.status}`}>
                            {commentLabel[item.status]}
                          </span>
                          <small>{formatDateTime(item.createdAt)}</small>
                          <button
                            type="button"
                            title="Hapus komentar"
                            onClick={(event) => {
                              event.stopPropagation();
                              onDeleteComment(item.id);
                            }}
                          >
                            ⌫
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}