"use client";

import {
  Node,
  Extension,
  mergeAttributes,
  type JSONContent,
} from "@tiptap/core";
import { applyStudentSuggestion } from "../lib/suggestions";
import { NodeSelection } from "@tiptap/pm/state";
import type { Editor } from "@tiptap/react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import { useRouter } from "next/navigation";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Image from "@tiptap/extension-image";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table/row";
import { TableHeader } from "@tiptap/extension-table/header";
import { TableCell } from "@tiptap/extension-table/cell";
import TextAlign from "@tiptap/extension-text-align";
import Highlight from "@tiptap/extension-highlight";
import Superscript from "@tiptap/extension-superscript";
import Subscript from "@tiptap/extension-subscript";
import { TextStyleKit } from "@tiptap/extension-text-style";
import { PaginationPlus } from "tiptap-pagination-plus";
import { supabase } from "../lib/supabase";
import { NaskahTableBorders } from "../lib/naskah-extensions";
import {
  NaraInline,
  naraInlinePluginKey,
  type NaraInlineFinding,
} from "../lib/nara-inline";
import "./murid.css";
import type { SuggestionItem } from "../lib/suggestions";

const NaskahImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),

      width: {
        default: null,
        parseHTML: (element) => {
          const width =
            element.getAttribute("width") ||
            element.style.width.replace("px", "");

          return width ? Number(width) : null;
        },
        renderHTML: (attributes) => {
          if (!attributes.width) return {};

          return {
            width: String(attributes.width),
            style: `width: ${attributes.width}px; height: auto; max-width: 100%;`,
          };
        },
      },
    };
  },
});


declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    pageBreak: {
      insertPageBreak: () => ReturnType;
    };
  }
}

const PAGE_HEIGHT = 1123;
const PAGE_GAP = 32;
const PAGE_BOTTOM_MARGIN = 96;

const NaskahPageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,

  parseHTML() {
    return [{ tag: 'div[data-type="page-break"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-type": "page-break" })];
  },

  addCommands() {
    return {
      insertPageBreak:
        () =>
        ({ commands }) =>
          commands.insertContent({ type: "pageBreak" }),
    };
  },

  addKeyboardShortcuts() {
    return {
      "Mod-Enter": () => this.editor.commands.insertPageBreak(),
    };
  },


addNodeView() {
  return ({ editor }) => {
    const dom = document.createElement("div");
    dom.setAttribute("data-type", "page-break");
    dom.contentEditable = "false";

    let frame = 0;

    const fit = () => {
      cancelAnimationFrame(frame);

      frame = requestAnimationFrame(() => {
        const root = editor.view.dom as HTMLElement;
        const stage = root.closest(".g-stage") as HTMLElement | null;

        const zoomValue = stage
          ? Number.parseFloat(getComputedStyle(stage).zoom)
          : 1;

        const scale =
          Number.isFinite(zoomValue) && zoomValue > 0
            ? zoomValue
            : 1;

        const rootRect = root.getBoundingClientRect();

        const y =
          (dom.getBoundingClientRect().top - rootRect.top) /
          scale;

        const period = PAGE_HEIGHT + PAGE_GAP;
        const pageIndex = Math.max(0, Math.floor(y / period));
        const target =
          pageIndex * period +
          PAGE_HEIGHT -
          PAGE_BOTTOM_MARGIN;

        const height = Math.max(24, Math.round(target - y));

        if (Math.abs(dom.offsetHeight - height) > 1) {
          dom.style.height = `${height}px`;
        }
      });
    };

    editor.on("update", fit);

    const observer = new ResizeObserver(fit);
    observer.observe(editor.view.dom);

    const stage = editor.view.dom.closest(".g-stage");

    if (stage) {
      observer.observe(stage);
    }

    const stageObserver = new MutationObserver(fit);

    if (stage) {
      stageObserver.observe(stage, {
        attributes: true,
        attributeFilter: ["style"],
      });
    }

    window.addEventListener("resize", fit);

    fit();

    return {
      dom,
      destroy() {
        cancelAnimationFrame(frame);
        editor.off("update", fit);
        observer.disconnect();
        stageObserver.disconnect();
        window.removeEventListener("resize", fit);
      },
    };
  };
},

});


// Line spacing + indent untuk paragraf & heading
const NaskahBlockStyle = Extension.create({
  name: "naskahBlockStyle",

  
addKeyboardShortcuts() {
  const changeFirstLineIndent = (direction: 1 | -1) => {
    const { $from } = this.editor.state.selection;
    const blockType = $from.parent.type.name;

    if (!["paragraph", "heading"].includes(blockType)) {
      return false;
    }

    const current =
      Number($from.parent.attrs.firstLineIndent) || 0;

    const next = Math.max(
      0,
      Math.min(180, current + direction * 36)
    );

    return this.editor.commands.updateAttributes(
      blockType,
      { firstLineIndent: next }
    );
  };

  return {
    Tab: () => changeFirstLineIndent(1),
    "Shift-Tab": () => changeFirstLineIndent(-1),
  };
},

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (element: HTMLElement) =>
              element.style.lineHeight || null,
            renderHTML: (attributes: Record<string, any>) =>
              attributes.lineHeight
                ? { style: `line-height: ${attributes.lineHeight}` }
                : {},
          },
          indent: {
            default: 0,
            parseHTML: (element: HTMLElement) => {
              const margin = parseInt(element.style.marginLeft || "0", 10);
              return margin ? Math.round(margin / 36) : 0;
            },
            renderHTML: (attributes: Record<string, any>) =>
              attributes.indent
                ? { style: `margin-left: ${attributes.indent * 36}px` }
                : {},
          },
          firstLineIndent: {
  default: 0,
  parseHTML: (element: HTMLElement) => {
    const value = parseFloat(element.style.textIndent || "0");
    return Number.isFinite(value) ? value : 0;
  },
  renderHTML: (attributes: Record<string, any>) =>
    attributes.firstLineIndent
      ? {
          style: `text-indent: ${attributes.firstLineIndent}px`,
        }
      : {},
},
        },
      },
    ];
  },
});


function getExportHTML(content: string) {
  return `
    <div class="naskah-export">
      <style>
        .naskah-export {
          box-sizing: border-box;
          width: 794px;
          min-height: 1123px;
          padding: 96px;
          background: #ffffff;
          color: #222222;
          font-family: Arial, sans-serif;
          font-size: 12pt;
          line-height: 1.5;
          overflow-wrap: break-word;
        }

        .naskah-export p {
          margin: 0 0 8pt;
          white-space: pre-wrap;
        }

        .naskah-export h1 {
          font-size: 24pt;
          font-weight: 700;
          margin: 18pt 0 10pt;
        }

        .naskah-export h2 {
          font-size: 20pt;
          font-weight: 700;
          margin: 16pt 0 8pt;
        }

        .naskah-export h3 {
          font-size: 16pt;
          font-weight: 700;
          margin: 14pt 0 8pt;
        }

        .naskah-export h4 {
          font-size: 14pt;
          font-weight: 700;
          margin: 12pt 0 6pt;
        }

        .naskah-export h5,
        .naskah-export h6 {
          font-size: 12pt;
          font-weight: 700;
          margin: 10pt 0 6pt;
        }

        .naskah-export ul,
        .naskah-export ol {
          padding-left: 28pt;
          margin: 6pt 0 10pt;
        }

        .naskah-export li {
          margin-bottom: 3pt;
        }

        .naskah-export blockquote {
          margin: 10pt 0;
          padding-left: 14pt;
          border-left: 3px solid #999999;
          color: #555555;
        }

        .naskah-export pre {
          white-space: pre-wrap;
          overflow-wrap: break-word;
          font-family: monospace;
        }

        .naskah-export img {
          max-width: 100%;
          height: auto;
          object-fit: contain;
        }

        .naskah-export table {
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
        }

        .naskah-export td,
        .naskah-export th {
          border: 1px solid #999999;
          padding: 6px;
          vertical-align: top;
        }

        .naskah-export mark {
          background-color: #fff0a6;
          color: inherit;
        }

        .naskah-export [data-type="page-break"] {
          break-before: page;
          page-break-before: always;
          height: 0 !important;
          min-height: 0 !important;
          margin: 0 !important;
          padding: 0 !important;
          border: 0 !important;
        }
      </style>

      ${content || "<p></p>"}
    </div>
  `;
}


function getWordExportHTML(
  content: string,
  layoutWidth = 794
) {
  const host = document.createElement("div");

  host.innerHTML = `
    <div class="naskah-word-export">
      <style>
        .naskah-word-export {
          font-family: Arial, sans-serif;
          font-size: 12pt;
          line-height: 1.5;
          color: #222222;
        }

        .naskah-word-export p {
          margin: 0 0 8pt;
          white-space: pre-wrap;
        }

        .naskah-word-export h1 {
          font-size: 24pt;
          margin: 18pt 0 10pt;
        }

        .naskah-word-export h2 {
          font-size: 20pt;
          margin: 16pt 0 8pt;
        }

        .naskah-word-export h3 {
          font-size: 16pt;
          margin: 14pt 0 8pt;
        }

        .naskah-word-export h4 {
          font-size: 14pt;
          margin: 12pt 0 6pt;
        }

        .naskah-word-export h5,
        .naskah-word-export h6 {
          font-size: 12pt;
          margin: 10pt 0 6pt;
        }

        .naskah-word-export ul,
        .naskah-word-export ol {
          padding-left: 28pt;
          margin: 6pt 0 10pt;
        }

        .naskah-word-export blockquote {
          margin: 10pt 0;
          padding-left: 14pt;
          border-left: 3px solid #999999;
          color: #555555;
        }

        .naskah-word-export img {
          max-width: 100%;
          height: auto;
        }

        .naskah-word-export table {
          width: 100%;
          border-collapse: collapse;
        }

        .naskah-word-export td,
        .naskah-word-export th {
          border: 1px solid #999999;
          padding: 6px;
          vertical-align: top;
        }
      </style>

      ${content || "<p></p>"}
    </div>
  `;

  host.style.position = "fixed";
  host.style.left = "-10000px";
  host.style.top = "0";
  host.style.width = `${layoutWidth}px`;

  document.body.appendChild(host);

  try {
    const root = host.querySelector(
      ".naskah-word-export"
    ) as HTMLElement;

    const properties = [
      "font-family",
      "font-size",
      "font-weight",
      "font-style",
      "color",
      "background-color",
      "text-align",
      "text-decoration",
      "line-height",
      "text-indent",
      "margin-top",
      "margin-right",
      "margin-bottom",
      "margin-left",
      "padding-top",
      "padding-right",
      "padding-bottom",
      "padding-left",
      "border-left-width",
      "border-left-style",
      "border-left-color",
      "border-top-width",
      "border-top-style",
      "border-top-color",
      "border-right-width",
      "border-right-style",
      "border-right-color",
      "border-bottom-width",
      "border-bottom-style",
      "border-bottom-color",
      "width",
      "height",
      "max-width",
      "vertical-align",
      "white-space",
      "list-style-type",
      "border-collapse",
    ];


    const elements = [
      root,
      ...Array.from(root.querySelectorAll("*")),
    ];

    for (const element of elements) {
      const htmlElement = element as HTMLElement;
      const computed = window.getComputedStyle(htmlElement);

      for (const property of properties) {
        const value = computed.getPropertyValue(property);

        if (
          value &&
          value !== "none" &&
          value !== "normal" &&
          value !== "auto"
        ) {
          htmlElement.style.setProperty(property, value);
        }
      }

      // Pastikan first-line indent dari HTML TipTap
      // dipertahankan secara eksplisit untuk Word.
      if (
        htmlElement.matches("p, h1, h2, h3, h4, h5, h6")
      ) {
        const inlineIndent =
          htmlElement.style.textIndent ||
          htmlElement.getAttribute("data-first-line-indent");

        if (inlineIndent) {
          htmlElement.style.setProperty(
            "text-indent",
            inlineIndent.includes("px")
              ? inlineIndent
              : `${inlineIndent}px`
          );
        }
      }
    }

    root.querySelectorAll("style").forEach((style) => {
      style.remove();
    });

    return root.innerHTML;
  } finally {
    host.remove();
  }
}

function getSafeFileName(title: string) {
  return (title.trim() || "Dokumen NASKAH")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ");
}


async function downloadAsPDF(content: string, title: string) {
  try {
    const module = await import("html2pdf.js");
    const html2pdf = module.default;

    // Gunakan HTML yang sama dengan proses ekspor Word.
    const wordHTML = getWordExportHTML(
      content || "<p></p>",
      602
    );

    const wrapper = document.createElement("div");

    wrapper.innerHTML = `
      <style>
        .naskah-pdf-content {
          box-sizing: border-box;
          width: 602px;
          background: #ffffff;
          color: #222222;
          font-family: Arial, sans-serif;
          font-size: 12pt;
          line-height: 1.5;
          overflow-wrap: break-word;
        }

        .naskah-pdf-content img {
          max-width: 100%;
          height: auto;
        }

        .naskah-pdf-content table {
          max-width: 100%;
          border-collapse: collapse;
        }

/* PAGE BREAK: hanya pindah satu halaman */
.naskah-pdf-content [data-type="page-break"] {
  display: block;
  height: 0 !important;
  min-height: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  break-before: page;
  page-break-before: always;
}

/* Paragraf boleh berlanjut ke halaman berikutnya */
.naskah-pdf-content p {
  break-inside: auto;
  page-break-inside: auto;
}

/* Heading tidak terpotong di tengah */
.naskah-pdf-content h1,
.naskah-pdf-content h2,
.naskah-pdf-content h3,
.naskah-pdf-content h4,
.naskah-pdf-content h5,
.naskah-pdf-content h6 {
  white-space: normal !important;
  overflow-wrap: anywhere;
  word-break: normal;
  line-height: 1.3 !important;
  break-inside: avoid;
  page-break-inside: avoid;
  break-after: avoid;
  page-break-after: avoid;
}

.naskah-pdf-content h1 {
  margin: 18pt 0 10pt !important;
}

.naskah-pdf-content h2 {
  margin: 16pt 0 8pt !important;
}

.naskah-pdf-content h3 {
  margin: 14pt 0 8pt !important;
}

.naskah-pdf-content h4 {
  margin: 12pt 0 6pt !important;
}

.naskah-pdf-content h5,
.naskah-pdf-content h6 {
  margin: 10pt 0 6pt !important;
}

/* Stabilo hanya mengikuti teks yang ditandai */
.naskah-pdf-content mark {
  display: inline !important;
  padding: 0 2px;
  border-radius: 3px;
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
}
      </style>

      <div class="naskah-pdf-content">
        ${wordHTML}
      </div>
    `;

    const exportElement = wrapper.querySelector(
      ".naskah-pdf-content"
    ) as HTMLElement | null;

    if (!exportElement) {
      throw new Error("Konten ekspor PDF tidak ditemukan.");
    }

    // Bersihkan background yang tidak semestinya menutupi blok teks.
// Background stabilo pada <mark> tetap dipertahankan.
exportElement
  .querySelectorAll<HTMLElement>("*")
  .forEach((element) => {
    if (element.tagName.toLowerCase() !== "mark") {
      const background = element.style.backgroundColor;

      if (
        background === "transparent" ||
        background === "rgba(0, 0, 0, 0)"
      ) {
        element.style.removeProperty("background-color");
      }
    } else {
      element.style.display = "inline";
    }
  });

    wrapper.style.position = "fixed";
    wrapper.style.left = "-10000px";
    wrapper.style.top = "0";
    wrapper.style.width = "602px";
    wrapper.style.background = "#ffffff";
    wrapper.style.zIndex = "-1";

    document.body.appendChild(wrapper);

    try {
      // Ubah gambar menjadi data URL agar html2canvas
      // tidak gagal karena pembatasan CORS.
      const images = Array.from(
        exportElement.querySelectorAll("img")
      );

      await Promise.all(
        images.map(async (img) => {
          try {
            const source =
              img.getAttribute("src") || img.src;

            if (!source || source.startsWith("data:")) {
              return;
            }

            const imageUrl = new URL(
              source,
              window.location.href
            );

            let response: Response;

            if (imageUrl.origin === window.location.origin) {
              response = await fetch(imageUrl.href);
            } else {
              response = await fetch(
                `/api/export/image?src=${encodeURIComponent(
                  imageUrl.href
                )}`
              );
            }

            if (!response.ok) {
              throw new Error(
                `Gagal mengambil gambar: ${response.status}`
              );
            }

            const blob = await response.blob();

            const dataUrl = await new Promise<string>(
              (resolve, reject) => {
                const reader = new FileReader();

                reader.onload = () => {
                  resolve(String(reader.result));
                };

                reader.onerror = () => {
                  reject(reader.error);
                };

                reader.readAsDataURL(blob);
              }
            );

            img.src = dataUrl;

            await img.decode();
          } catch (error) {
            console.warn(
              "Gambar gagal diproses untuk PDF:",
              img.currentSrc || img.src,
              error
            );
          }
        })
      );

      // Pastikan font selesai dimuat sebelum dirender.
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }

      await html2pdf()
        .set(({
          margin: [25.4, 25.4, 25.4, 25.4],

          filename: `${getSafeFileName(title)}.pdf`,

          image: {
            type: "jpeg",
            quality: 0.98,
          },

          html2canvas: {
            scale: 2,
            useCORS: true,
            allowTaint: false,
            backgroundColor: "#ffffff",
            imageTimeout: 15000,
            logging: false,
          },

          jsPDF: {
            unit: "mm",
            format: "a4",
            orientation: "portrait",
          },

pagebreak: {
  mode: ["css"],
},
        }) as any)
        .from(exportElement)
        .save();
    } finally {
      wrapper.remove();
    }
  } catch (error) {
    console.error("PDF export error:", error);

    alert("Gagal mengunduh PDF. Silakan coba lagi.");
  }
}

async function downloadAsWord(
  content: string,
  title: string
) {
  if (!content) content = "<p></p>";

  try {
    const html = getWordExportHTML(content);

    const response = await fetch("/api/export/word", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ html }),
    });

    if (!response.ok) {
      throw new Error("Gagal membuat file Word.");
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = `${getSafeFileName(title)}.docx`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);
  } catch (error) {
    console.error(error);
    alert("Gagal mengunduh dokumen Word.");
  }
}

type Doc = {
  id: string;
  title: string;
  status: "draft" | "progress" | "completed";
  date: string;
  kind?: string;
  desc?: string;
  content?: JSONContent;
  html?: string;
};

type StudentAssignment = {
  id: string;
  classId: string;
  className: string;
  title: string;
  instructions: string;
  dueDate: string | null;

  status: "not_started" | "in_progress" | "submitted" | "reviewed";
  documentId: string | null;
};

function isAssignmentOverdue(item: StudentAssignment) {
  if (
    !item.dueDate ||
    item.status === "submitted" ||
    item.status === "reviewed"
  ) {
    return false;
  }

  const dueDate = new Date(
    `${item.dueDate.slice(0, 10)}T00:00:00`
  );

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return (
    !Number.isNaN(dueDate.getTime()) &&
    dueDate < today
  );
}

type ChatMessage = {
  text: string;
  who: "user" | "nara";
  replyTo?: string;
};

function getNaraFollowUps(answer: string): string[] {
  const text = answer.toLowerCase();

  if (/struktur|kerangka|urutan|koherensi/.test(text)) {
    return [
      "Periksa struktur dan koherensinya",
      "Kembangkan setiap bagian tulisan",
      "Buat transisi antarparagraf lebih halus",
    ];
  }

  if (/paragraf|kalimat|kata|ejaan|tata bahasa/.test(text)) {
    return [
      "Perbaiki pilihan kata dan kalimat",
      "Buat versi yang lebih formal",
      "Periksa ejaan dan tanda baca",
    ];
  }

  if (/ide|topik|judul|tema/.test(text)) {
    return [
      "Kembangkan ide ini menjadi kerangka",
      "Buat beberapa alternatif judul",
      "Susun pendahuluan dari ide ini",
    ];
  }

  return [
    "Periksa struktur dan koherensinya",
    "Kembangkan jawaban ini lebih lanjut",
    "Buat versi yang lebih formal",
  ];
}

type StudentSuggestion = {
  id: string;
  submission_id: string;
  document_id: string;
  teacher_id: string;
  suggestion_key: string;
  suggestion_type: "format" | "insert" | "delete" | "replace";
  payload: SuggestionItem;
  status: "pending" | "accepted" | "declined";
  created_at: string;
};

type StudentComment = {
  id: string;
  submission_id: string;
  document_id: string;
  teacher_id: string;
  content: string;
  quote_text: string | null;
  selection_from: number | null;
  selection_to: number | null;
  status: "pending" | "accepted" | "declined";
  created_at: string;
};

const statusLabels = {
  draft: "Draft",
  progress: "Dikerjakan",
  completed: "Selesai",
};


function NaskahRuler({
  width,
  left,
  right,
  zoom,
}: {
  width: number;
  left: number;
  right: number;
  zoom: number;
}) {
  const pxPerCm = 96 / 2.54;
  const step = pxPerCm / 4; // tick tiap 0,25 cm

  const first = Math.ceil(-left / step);
  const last = Math.floor((width - left) / step);

  const ticks: { x: number; i: number }[] = [];
  for (let i = first; i <= last; i++) {
    ticks.push({ x: left + i * step, i });
  }

  return (
    <div className="nk-ruler" style={{ width, zoom }}>
      {/* area margin */}
      <div className="nk-ruler-margin" style={{ left: 0, width: left }} />
      <div className="nk-ruler-margin" style={{ right: 0, width: right }} />

      {/* tick + angka */}
      {ticks.map(({ x, i }) => {
        const isCm = i % 4 === 0;
        const isHalf = !isCm && i % 2 === 0;

        return (
          <span key={i}>
            <i
              className={`nk-ruler-tick ${
                isCm ? "cm" : isHalf ? "half" : "quarter"
              }`}
              style={{ left: x }}
            />
            {isCm && i !== 0 && (
              <small className="nk-ruler-num" style={{ left: x }}>
                {Math.abs(i / 4)}
              </small>
            )}
          </span>
        );
      })}

      {/* penanda margin */}
      <b className="nk-ruler-handle" style={{ left }} />
      <b className="nk-ruler-handle" style={{ left: width - right }} />
    </div>
  );
}

const avatarPalette = [
  "#d7b36a", "#f2d99d", "#f7c6a3", "#f0a35e",
  "#e89aab", "#c4364e", "#741323", "#b9a2dd",
  "#6b3fa0", "#98bbe0", "#2f5d9e", "#8fc6a1",
  "#2f7d5b", "#1f3d3a", "#2b2b3a", "#fffaf2",
];

function parseHex(hex: string) {
  const clean = hex.replace("#", "");
  const value = parseInt(clean, 16);
  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
  };
}

function mixHex(hex: string, target: string, amount: number) {
  const a = parseHex(hex);
  const b = parseHex(target);
  const mix = (x: number, y: number) =>
    Math.round(x + (y - x) * amount)
      .toString(16)
      .padStart(2, "0");
  return `#${mix(a.r, b.r)}${mix(a.g, b.g)}${mix(a.b, b.b)}`;
}

// Warna huruf otomatis: latar terang -> huruf gelap, latar gelap -> huruf terang
function getContrastColor(hex: string) {
  const { r, g, b } = parseHex(hex);
  const channel = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const luminance =
    0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  return luminance > 0.4 ? "#3a0f18" : "#fffaf2";
}

function avatarStyle(hex: string) {
  return {
    background: `linear-gradient(145deg, ${mixHex(hex, "#ffffff", 0.25)}, ${hex})`,
    color: getContrastColor(hex),
  };
}

export default function MuridPage() {
  const router = useRouter();

  const [teacherSuggestions, setTeacherSuggestions] = useState<StudentSuggestion[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [resolvingSuggestionId, setResolvingSuggestionId] = useState<string | null>(null);
  const [teacherComments, setTeacherComments] = useState<StudentComment[]>([]);
  const [loadingTeacherComments, setLoadingTeacherComments] = useState(false);
  const [resolvingCommentId, setResolvingCommentId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState("dashboard");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [naraCollapsed, setNaraCollapsed] = useState(false);
  const [assistantTab, setAssistantTab] = useState<"nara" | "comments" | "revisions">("nara");
  const [showRuler, setShowRuler] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(100);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isSubmittingAssignment, setIsSubmittingAssignment] = useState(false);

  const [rulerPage, setRulerPage] = useState({
  width: 794,
  left: 96,
  right: 96,
});

  const [docs, setDocs] = useState<Doc[]>([]);
  const [studentAssignments, setStudentAssignments] = useState<StudentAssignment[]>([]);
  const totalAssignments = studentAssignments.length;

const pendingAssignments = studentAssignments.filter(
  (item) => item.status === "not_started"
).length;

const inProgressAssignments = studentAssignments.filter(
  (item) => item.status === "in_progress"
).length;

const completedAssignments = studentAssignments.filter(
  (item) =>
    item.status === "submitted" ||
    item.status === "reviewed"
).length;
  const [activeAssignment, setActiveAssignment] =
  useState<StudentAssignment | null>(null);
  const [isLoadingAssignments, setIsLoadingAssignments] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [writingSeconds, setWritingSeconds] = useState(0);
  const lastWritingActivityRef = useRef<number | null>(null);
  const [activeDoc, setActiveDoc] = useState<string | null>(null);
  const [openDocMenuId, setOpenDocMenuId] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  const [profileName, setProfileName] = useState("Murid NASKAH");
  const [profileEmail, setProfileEmail] = useState("Akun pelajar");

  const [chatInput, setChatInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const naraMessagesRef = useRef<HTMLDivElement | null>(null);
  const [messageFeedback, setMessageFeedback] = useState<
  Record<number, "helpful" | "not-helpful" | undefined>
  >({});
  const [introVisible, setIntroVisible] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [isLoadingNaraHistory, setIsLoadingNaraHistory] = useState(false);

  const [saveState, setSaveState] = useState("● Draft lokal");
  const [toastMessage, setToastMessage] = useState("");
  const [wordCount, setWordCount] = useState(0);
  const [charCount, setCharCount] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [today, setToday] = useState("");

  const [settingsName, setSettingsName] = useState("Murid NASKAH");
  const [profileBio, setProfileBio] = useState("Menulis dan berkarya bersama NASKAH.");
  const [settingsBio, setSettingsBio] = useState("Menulis dan berkarya bersama NASKAH.");
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [avatarColor, setAvatarColor] = useState("#d7b36a");
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [assignmentFilter, setAssignmentFilter] = useState("all");
  const [joinClassOpen, setJoinClassOpen] = useState(false);
  const [joinClassCode, setJoinClassCode] = useState("");
  const [isJoiningClass, setIsJoiningClass] = useState(false);
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [formatSub, setFormatSub] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const docxImportInputRef = useRef<HTMLInputElement>(null);
  const [isImportingDocx, setIsImportingDocx] = useState(false);
  const [imageDialogOpen, setImageDialogOpen] = useState(false);
  const [imageSourceTab, setImageSourceTab] = useState<"upload" | "url">("upload");
  const [imageUrl, setImageUrl] = useState("");
  const [imagePreview, setImagePreview] = useState("");
  const [imageToolbarTick, setImageToolbarTick] = useState(0);
  const imageToolbarRef = useRef<HTMLDivElement>(null);

const [imageToolbarPosition, setImageToolbarPosition] = useState({
  top: 0,
  left: 0,
});

  const [pageSettingsOpen, setPageSettingsOpen] = useState(false);

  const [tablePickerSize, setTablePickerSize] = useState({
  rows: 0,
  cols: 0,
});

  const [tablePickerOpen, setTablePickerOpen] = useState(false);
  const [tableBorderColor, setTableBorderColor] = useState("#b9a9a2");
  const [tableBorderWidth, setTableBorderWidth] = useState("1");
  const [tableBorderStyle, setTableBorderStyle] = useState("solid");
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkText, setLinkText] = useState("");
  const [linkEditing, setLinkEditing] = useState(false);

  const [linkSelection, setLinkSelection] = useState({
    from: 0,
    to: 0,
  });

const [pageSize, setPageSize] = useState("A4");
const [pageOrientation, setPageOrientation] = useState<"portrait" | "landscape">("portrait");

const [pageMargins, setPageMargins] = useState({
  top: "2.54",
  right: "2.54",
  bottom: "2.54",
  left: "2.54",
});

const [findReplaceOpen, setFindReplaceOpen] = useState(false);
const [findText, setFindText] = useState("");
const [replaceText, setReplaceText] = useState("");

const [findMatches, setFindMatches] = useState<
  { from: number; to: number }[]
>([]);

const [currentMatch, setCurrentMatch] = useState(0);
const [activeFontSize, setActiveFontSize] = useState("");
const [activeFontFamily, setActiveFontFamily] = useState("");

type NaraReviewItem = {
  id: string;
  type: "objective" | "suggestion";
  category: string;
  severity: "low" | "medium" | "high";
  quote: string;
  suggestion: string;
  replacement: string;
  alternatives: string[];
  explanation: string;
  start: number;
  end: number;
  contextBefore: string;
  contextAfter: string;
  from?: number;
  to?: number;
};

type MappedNaraReviewItem = NaraReviewItem & {
  id: string;
  from: number;
  to: number;
};

const [naraReviewStatus, setNaraReviewStatus] = useState<
  "idle" | "checking" | "clean" | "issues" | "error"
>("idle");

const [naraReviewItems, setNaraReviewItems] = useState<
  MappedNaraReviewItem[]
>([]);

const [activeNaraFindingId, setActiveNaraFindingId] = useState<
  string | null
>(null);

const [naraReviewPopupOpen, setNaraReviewPopupOpen] = useState(false);
const [naraMascotPosition, setNaraMascotPosition] = useState({
  top: 100,
  left: 100,
});

const [naraPopupPosition, setNaraPopupPosition] = useState({
  top: 150,
  left: 100,
});

const naraReviewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
  null
);

const naraReviewAbortRef = useRef<AbortController | null>(null);
const naraReviewRequestRef = useRef(0);
const naraLastReviewedTextRef = useRef("");
const reviewedNaraFindingsRef = useRef<
  Array<{
    anchor: string;
    decision: "accepted" | "dismissed";
  }>
>([]);

function getNaraReviewAnchor(
  text: string,
  start: number,
  end: number
): string {
  if (
    start < 0 ||
    end > text.length ||
    end <= start
  ) {
    return "";
  }

  let sentenceStart = start;
  let sentenceEnd = end;

  while (sentenceStart > 0) {
    const char = text[sentenceStart - 1];

    if (/[.!?\n]/.test(char)) break;

    sentenceStart--;
  }

  while (sentenceEnd < text.length) {
    const char = text[sentenceEnd];

    if (/[.!?\n]/.test(char)) {
      sentenceEnd++;
      break;
    }

    sentenceEnd++;
  }

  return text
    .slice(sentenceStart, sentenceEnd)
    .trim();
}

function mapNaraReviewRange(
  currentEditor: Editor,
  item: NaraReviewItem
): { from: number; to: number } | null {
  const fullText = currentEditor.getText({
  blockSeparator: "\n",
});

  // Utamakan offset dari API jika kutipannya cocok.
  let textStart = -1;

  if (
    item.start >= 0 &&
    item.end <= fullText.length &&
    fullText.slice(item.start, item.end) === item.quote
  ) {
    textStart = item.start;
  } else {
    // Fallback: cari kutipan langsung di teks editor.
    const occurrences: number[] = [];
    let searchFrom = 0;

    while (true) {
      const found = fullText.indexOf(item.quote, searchFrom);
      if (found === -1) break;

      occurrences.push(found);
      searchFrom = found + 1;
    }

    if (occurrences.length === 0) return null;

    // Jika kutipan muncul berulang, pilih yang konteksnya paling cocok.
    const score = (position: number) => {
      const before = fullText.slice(
        Math.max(0, position - 80),
        position
      );
      const after = fullText.slice(
        position + item.quote.length,
        position + item.quote.length + 80
      );

      let result = 0;

      if (item.contextBefore) {
        const context = item.contextBefore.slice(-40);
        if (before.endsWith(context)) result += 3;
        else if (before.includes(context)) result += 1;
      }

      if (item.contextAfter) {
        const context = item.contextAfter.slice(0, 40);
        if (after.startsWith(context)) result += 3;
        else if (after.includes(context)) result += 1;
      }

      return result;
    };

    textStart = occurrences.reduce((best, current) =>
      score(current) > score(best) ? current : best
    );
  }

  const textEnd = textStart + item.quote.length;

  // Konversi offset teks menjadi posisi ProseMirror.
  const offsetToPosition = (target: number): number | null => {
    let globalOffset = 0;
    let result: number | null = null;

    currentEditor.state.doc.descendants((node, pos) => {
      if (!node.isTextblock || result !== null) return;

      const blockLength = node.textContent.length;

      if (
        target >= globalOffset &&
        target <= globalOffset + blockLength
      ) {
        const localTarget = target - globalOffset;

        if (localTarget === blockLength) {
          result = pos + 1 + blockLength;
          return;
        }

        let localCursor = 0;

        node.descendants((child, childPos) => {
          if (!child.isText || result !== null) return;

          const length = child.text?.length ?? 0;

          if (
            localTarget >= localCursor &&
            localTarget < localCursor + length
          ) {
            result =
              pos + 1 + childPos + (localTarget - localCursor);
          }

          localCursor += length;
        });
      }

      globalOffset += blockLength + 1;
    });

    return result;
  };

  const from = offsetToPosition(textStart);
  const to = offsetToPosition(textEnd);

  if (from === null || to === null || to <= from) {
    return null;
  }

  // Pastikan posisi yang ditemukan benar-benar sesuai kutipan.
  const actualQuote = currentEditor.state.doc.textBetween(
    from,
    to,
    "\n",
    "\n"
  );

  if (actualQuote !== item.quote) {
    return null;
  }

  return { from, to };
}


function scheduleNaraReview(currentEditor: Editor) {
  const text = currentEditor.getText({
  blockSeparator: "\n",
});

  if (text === naraLastReviewedTextRef.current) {
    return;
  }

  if (naraReviewTimerRef.current) {
    clearTimeout(naraReviewTimerRef.current);
  }

  naraReviewAbortRef.current?.abort();

  const requestId = ++naraReviewRequestRef.current;

  currentEditor.view.dispatch(
    currentEditor.state.tr.setMeta(
      naraInlinePluginKey,
      { type: "clear" }
    )
  );

  setNaraReviewItems([]);
  setActiveNaraFindingId(null);
  setNaraReviewPopupOpen(false);

  if (text.trim().length < 80) {
    setNaraReviewStatus("idle");
    return;
  }

  setNaraReviewStatus("checking");

  naraReviewTimerRef.current = setTimeout(async () => {
    const controller = new AbortController();
    naraReviewAbortRef.current = controller;

    try {
      const response = await fetch("/api/nara-review", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ text }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(
          `Nara Review API error: ${response.status}`
        );
      }

      const data = (await response.json()) as {
        reviews?: NaraReviewItem[];
      };

      if (
        requestId !== naraReviewRequestRef.current ||
        controller.signal.aborted
      ) {
        return;
      }

const reviews = Array.isArray(data.reviews)
  ? data.reviews
  : [];

// Petakan semua temuan berdasarkan posisi sebenarnya di editor.
const mappedCandidates: MappedNaraReviewItem[] = reviews.flatMap(
  (item, index) => {
    const range = mapNaraReviewRange(
      currentEditor,
      item
    );

    if (!range) return [];

    return [
      {
        ...item,
        id: `nara-${requestId}-${index}`,
        from: range.from,
        to: range.to,
      },
    ];
  }
);

// Saring berdasarkan kalimat yang benar-benar ditemukan di editor,
// bukan berdasarkan offset mentah dari API.
const seenAnchors = new Set<string>();

const mapped: MappedNaraReviewItem[] = mappedCandidates.filter(
  (item) => {
    const textOffset = currentEditor.state.doc
      .textBetween(0, item.from, "\n", "\n").length;

    const anchor = getNaraReviewAnchor(
      text,
      textOffset,
      textOffset + item.quote.length
    );

    if (!anchor) return false;

    const alreadyReviewed =
      reviewedNaraFindingsRef.current.some(
        (reviewed) => reviewed.anchor === anchor
      );

    if (alreadyReviewed || seenAnchors.has(anchor)) {
      return false;
    }

    seenAnchors.add(anchor);
    return true;
  }
);


mapped.sort((a, b) => a.from - b.from);

// Simpan hasil review ke state Workspace.
setNaraReviewItems(mapped);

// Kirim temuan ke plugin inline TipTap.
const findings: NaraInlineFinding[] = mapped.map(
  (item) => ({
    id: item.id,
    from: item.from,
    to: item.to,
    type: item.type,
    severity: item.severity,
  })
);

currentEditor.view.dispatch(
  currentEditor.state.tr.setMeta(naraInlinePluginKey, {
    type: "set",
    findings,
  })
);

naraLastReviewedTextRef.current = text;

setNaraReviewStatus(
  mapped.length > 0 ? "issues" : "clean"
);

    } catch (error) {
      if (controller.signal.aborted) return;

      if (requestId !== naraReviewRequestRef.current) {
        return;
      }

      console.error("Nara Inline Review gagal:", error);
      setNaraReviewStatus("error");
    }
  }, 1800);
}

useEffect(() => {
  return () => {
    if (naraReviewTimerRef.current) {
      clearTimeout(naraReviewTimerRef.current);
    }

    naraReviewAbortRef.current?.abort();
  };
}, []);

useEffect(() => {
  const handleNaraInlineClick = (event: Event) => {
    const customEvent = event as CustomEvent<{ id: string }>;
    const findingId = customEvent.detail?.id;

    if (!findingId) return;

    setActiveNaraFindingId(findingId);
    setNaraReviewPopupOpen(true);
  };

  window.addEventListener(
    "nara-inline-click",
    handleNaraInlineClick
  );

  return () => {
    window.removeEventListener(
      "nara-inline-click",
      handleNaraInlineClick
    );
  };
}, []);

function handleAcceptNaraFinding() {
  const finding = naraReviewItems.find(
    (item) => item.id === activeNaraFindingId
  );

if (!finding || !editor) return;

// Saran tanpa teks pengganti tidak boleh mengubah isi dokumen.
// Tombol "Mengerti" cukup menutup temuan tersebut.
if (!finding.replacement.trim()) {
  handleDeclineNaraFinding();
  return;
}

const currentText = editor.state.doc.textBetween(
    finding.from,
    finding.to,
    "\n",
    "\n"
  );

  if (currentText !== finding.quote) {
    setNaraReviewPopupOpen(false);
    setActiveNaraFindingId(null);
    scheduleNaraReview(editor);
    return;
  }

const acceptedTextOffset = editor.state.doc
  .textBetween(0, finding.from, "\n", "\n").length;

const delta =
  finding.replacement.length -
  (finding.to - finding.from);

  editor
    .chain()
    .focus()
    .insertContentAt(
      { from: finding.from, to: finding.to },
      finding.replacement
    )
    .run();

    // Simpan kalimat setelah koreksi diterapkan.
const updatedText = editor.getText({
  blockSeparator: "\n",
});

const updatedAnchor = getNaraReviewAnchor(
  updatedText,
  acceptedTextOffset,
  acceptedTextOffset + finding.replacement.length
);

if (updatedAnchor) {
  reviewedNaraFindingsRef.current = [
    ...reviewedNaraFindingsRef.current.filter(
      (item) => item.anchor !== updatedAnchor
    ),
    {
      anchor: updatedAnchor,
      decision: "accepted",
    },
  ];
}

  // Hentikan review lama yang mungkin terjadwal akibat perubahan teks.
  if (naraReviewTimerRef.current) {
    clearTimeout(naraReviewTimerRef.current);
    naraReviewTimerRef.current = null;
  }

  naraReviewAbortRef.current?.abort();
  naraReviewRequestRef.current += 1;

  naraLastReviewedTextRef.current = editor.getText({
  blockSeparator: "\n",
});

  // Sesuaikan posisi temuan lain setelah teks berubah.
  const remaining = naraReviewItems
    .filter((item) => item.id !== finding.id)
    .map((item) => {
      if (item.from >= finding.to) {
        return {
          ...item,
          from: item.from + delta,
          to: item.to + delta,
        };
      }

      return item;
    })
    .sort((a, b) => a.from - b.from);

  setNaraReviewItems(remaining);

  const findings: NaraInlineFinding[] = remaining.map(
    (item) => ({
      id: item.id,
      from: item.from,
      to: item.to,
      type: item.type,
      severity: item.severity,
    })
  );

  editor.view.dispatch(
    editor.state.tr.setMeta(naraInlinePluginKey, {
      type: "set",
      findings,
    })
  );

  if (remaining.length > 0) {
    setActiveNaraFindingId(remaining[0].id);
    setNaraReviewPopupOpen(true);
    setNaraReviewStatus("issues");
  } else {
    setActiveNaraFindingId(null);
    setNaraReviewPopupOpen(false);
    setNaraReviewStatus("clean");
  }
}

function handleDeclineNaraFinding() {
  const finding = naraReviewItems.find(
  (item) => item.id === activeNaraFindingId
);

if (finding && editor) {
  const currentText = editor.getText({
    blockSeparator: "\n",
  });

  const textOffset = editor.state.doc
    .textBetween(0, finding.from, "\n", "\n").length;

  const anchor = getNaraReviewAnchor(
    currentText,
    textOffset,
    textOffset + finding.quote.length
  );

  if (anchor) {
    reviewedNaraFindingsRef.current = [
      ...reviewedNaraFindingsRef.current.filter(
        (item) => item.anchor !== anchor
      ),
      {
        anchor,
        decision: "dismissed",
      },
    ];
  }
}
  const remaining = naraReviewItems
    .filter((item) => item.id !== activeNaraFindingId)
    .sort((a, b) => a.from - b.from);

  setNaraReviewItems(remaining);

  if (editor) {
    const findings: NaraInlineFinding[] = remaining.map(
      (item) => ({
        id: item.id,
        from: item.from,
        to: item.to,
        type: item.type,
        severity: item.severity,
      })
    );

    editor.view.dispatch(
      editor.state.tr.setMeta(naraInlinePluginKey, {
        type: "set",
        findings,
      })
    );
  }

  if (remaining.length > 0) {
    setActiveNaraFindingId(remaining[0].id);
    setNaraReviewPopupOpen(true);
    setNaraReviewStatus("issues");
  } else {
    setActiveNaraFindingId(null);
    setNaraReviewPopupOpen(false);
    setNaraReviewStatus("clean");
  }
}

const isWorkspace = activeView === "workspace";
const editor = useEditor({
  extensions: [
  StarterKit.configure({
  heading: {
    levels: [1, 2, 3, 4, 5, 6],
  },

  link: {
  openOnClick: false,
  autolink: true,
  defaultProtocol: "https",
  HTMLAttributes: {
    target: "_blank",
    rel: "noopener noreferrer nofollow",
    "data-tip": "Ctrl + klik untuk membuka tautan",
  },
},
}),

PaginationPlus.configure({
  pageHeight: 1123,
  pageWidth: 794,
  pageGap: 32,

  // Kunci layout menggunakan style page-break bawaan library untuk Next.js
  pageGapBorderSize: 1,
  pageGapBorderColor: "#e2d8d0",
  pageBreakBackground: "#f1eae3",

  // Pastikan margin tulisan diatur dari konfigurasi library, bukan CSS luar
marginTop: 96,
marginBottom: 96,
marginLeft: 96,
marginRight: 96,

contentMarginTop: 0,
contentMarginBottom: 0,
}),

  NaskahPageBreak,
  NaskahBlockStyle,

TextAlign.configure({
  types: ["heading", "paragraph"],
  alignments: ["left", "center", "right", "justify"],
}),

  TextStyleKit,

  Highlight.configure({
    multicolor: true,
  }),

  Superscript,
  Subscript,

  NaskahImage.configure({
  inline: true,
  allowBase64: true,
}),

Table.configure({
  resizable: true,
  HTMLAttributes: {
    class: "naskah-table",
  },
}),

TableRow,
TableHeader,
TableCell,
NaskahTableBorders,

  NaraInline,

  Placeholder.configure({
    placeholder:
      "Mulai tulis idemu di sini...\nTidak perlu sempurna di awal. Tuangkan saja pikiranmu.",
  }),
],

  immediatelyRender: false,
  

editorProps: {
  attributes: {
    class: "editable",
  },

  transformPastedHTML: (html) => {
    const parsed = new DOMParser().parseFromString(
      html,
      "text/html"
    );

    parsed.body
      .querySelectorAll<HTMLElement>("*")
      .forEach((element) => {
        // Pertahankan highlight asli dari fitur stabilo NASKAH.
        if (element.tagName.toLowerCase() === "mark") {
          return;
        }

        // Hilangkan background dekoratif dari sumber yang disalin.
        element.style.removeProperty("background");
        element.style.removeProperty("background-color");
        element.style.removeProperty("box-shadow");
        element.removeAttribute("bgcolor");
      });

    return parsed.body.innerHTML;
  },

  handleClick: (view, pos, event) => {

  const anchor = (event.target as HTMLElement).closest("a");
  if (!anchor) return false;

  // Ctrl / Cmd + klik membuka link (seperti Google Docs)
  if (event.ctrlKey || event.metaKey) {
    event.preventDefault();
    window.open(anchor.getAttribute("href") || "", "_blank", "noopener,noreferrer");
    return true;
  }

  return false;
},

handleKeyDown: (view, event) => {
  const modifier = event.ctrlKey || event.metaKey;

  if (!modifier || !event.altKey) return false;

  const shortcuts: Record<
    string,
    "left" | "center" | "right" | "justify"
  > = {
    l: "left",
    e: "center",
    r: "right",
    j: "justify",
  };

  const alignment = shortcuts[event.key.toLowerCase()];

  if (!alignment) return false;

  event.preventDefault();

  const { state } = view;
  const { from, to, $from } = state.selection;
  const tr = state.tr;
  const positions = new Set<number>();

  // Ambil semua paragraf atau heading yang terseleksi.
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.isTextblock) {
      positions.add(pos);
    }
  });

  // Pastikan blok tempat kursor berada ikut diproses.
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).isTextblock) {
      positions.add($from.before(depth));
      break;
    }
  }

  positions.forEach((pos) => {
    const node = state.doc.nodeAt(pos);

    if (!node?.isTextblock) return;

    tr.setNodeMarkup(pos, undefined, {
      ...node.attrs,
      textAlign: alignment,
    });
  });

  if (tr.docChanged) {
    view.dispatch(tr);
  }

  return true;
},
},

onSelectionUpdate: ({ editor }) => {
  setImageToolbarTick((value) => value + 1);

  const fontFamily =
    editor.getAttributes("textStyle").fontFamily || "";

  setActiveFontFamily(fontFamily);

  const fontSize =
    editor.getAttributes("textStyle").fontSize || "";

  setActiveFontSize(fontSize);
},

  onUpdate: ({ editor }) => {
    lastWritingActivityRef.current = Date.now();

    const text = editor.getText();

    const fontSize =
    editor.getAttributes("textStyle").fontSize || "";

    setActiveFontSize(fontSize);

    const fontFamily =
    editor.getAttributes("textStyle").fontFamily || "";

    setActiveFontFamily(fontFamily);

    setWordCount(
      text.trim() ? text.trim().split(/\s+/).length : 0
    );
    setCharCount(text.length);
    setSaveState("● Perubahan belum disimpan");
    scheduleNaraReview(editor);
  },
});

useEffect(() => {
  if (!editor) return;

  const updateNaraPosition = () => {

const workspace = document.querySelector(
  "#view-editor .editor"
);

const workspaceRect = workspace?.getBoundingClientRect();

// Dock berada di kanan bawah workspace,
// bukan di atas panel asisten.
const dockLeft = Math.max(
  12,
  Math.min(
    (workspaceRect?.right ?? window.innerWidth) - 88,
    window.innerWidth - 76
  )
);

const dockTop = Math.max(
  12,
  Math.min(
    (workspaceRect?.bottom ?? window.innerHeight) - 88,
    window.innerHeight - 92
  )
);

    const activeFinding = naraReviewItems.find(
      (item) => item.id === activeNaraFindingId
    );

    if (!naraReviewPopupOpen || !activeFinding) {
      setNaraMascotPosition({
        top: dockTop,
        left: dockLeft,
      });
      return;
    }

    try {
      const coords = editor.view.coordsAtPos(
        activeFinding.from
      );

      const mascotLeft = Math.max(
        12,
        Math.min(coords.left - 66, window.innerWidth - 76)
      );

      const mascotTop = Math.max(
        12,
        Math.min(coords.top - 18, window.innerHeight - 82)
      );

      setNaraMascotPosition({
        top: mascotTop,
        left: mascotLeft,
      });

      const popupWidth = Math.min(
        360,
        window.innerWidth - 32
      );

      const popupHeight = Math.min(
        430,
        window.innerHeight - 32
      );

      let popupLeft = coords.left + 12;

      if (popupLeft + popupWidth > window.innerWidth - 16) {
        popupLeft = coords.right - popupWidth;
      }

      popupLeft = Math.max(
        16,
        Math.min(
          popupLeft,
          window.innerWidth - popupWidth - 16
        )
      );

      let popupTop = coords.bottom + 12;

      if (popupTop + popupHeight > window.innerHeight - 16) {
        popupTop = coords.top - popupHeight - 12;
      }

      popupTop = Math.max(
        16,
        Math.min(
          popupTop,
          window.innerHeight - popupHeight - 16
        )
      );

      setNaraPopupPosition({
        top: popupTop,
        left: popupLeft,
      });
    } catch (error) {
      console.error(
        "Gagal memperbarui posisi Nara:",
        error
      );
    }
  };

  updateNaraPosition();

  // Mengikuti posisi teks ketika workspace atau halaman di-scroll.
  window.addEventListener(
    "scroll",
    updateNaraPosition,
    true
  );

  window.addEventListener(
    "resize",
    updateNaraPosition
  );

  const observer = new MutationObserver(() => {
    updateNaraPosition();
  });

  const editorElement = editor.view.dom;

  observer.observe(editorElement, {
    childList: true,
    subtree: true,
    characterData: true,
  });

  return () => {
    window.removeEventListener(
      "scroll",
      updateNaraPosition,
      true
    );

    window.removeEventListener(
      "resize",
      updateNaraPosition
    );

    observer.disconnect();
  };
}, [
  editor,
  activeNaraFindingId,
  naraReviewPopupOpen,
  naraReviewItems,
]);

// Memuat total waktu menulis selama 7 hari terakhir
useEffect(() => {
  if (!userId) return;

  let cancelled = false;

  async function loadWritingTime() {
    const today = new Date().toLocaleDateString("en-CA", {
      timeZone: "Asia/Jakarta",
    });

    const startDate = new Date(
      new Date().getTime() - 6 * 24 * 60 * 60 * 1000
    ).toLocaleDateString("en-CA", {
      timeZone: "Asia/Jakarta",
    });

    const { data, error } = await supabase
      .from("naskah_writing_time")
      .select("seconds")
      .eq("user_id", userId)
      .gte("activity_date", startDate)
      .lte("activity_date", today);

    if (cancelled) return;

    if (error) {
      console.error("Gagal memuat waktu menulis:", error);
      return;
    }

    const total = (data || []).reduce(
      (sum, item) => sum + item.seconds,
      0
    );

    setWritingSeconds(total);
  }

  loadWritingTime();

  return () => {
    cancelled = true;
  };
}, [userId]);

// Mencatat aktivitas menulis setiap 15 detik
useEffect(() => {
  if (!userId || !editor) return;

  const interval = window.setInterval(async () => {
    const lastActivity = lastWritingActivityRef.current;

    const isActivelyWriting =
      activeView === "workspace" &&
      editor.isFocused &&
      document.visibilityState === "visible" &&
      lastActivity !== null &&
      Date.now() - lastActivity <= 60_000;

    if (!isActivelyWriting) return;

    const { error } = await supabase.rpc(
      "record_naskah_writing_time",
      { p_seconds: 15 }
    );

    if (error) {
      console.error("Gagal mencatat waktu menulis:", error);
      return;
    }

    setWritingSeconds((previous) => previous + 15);
  }, 15_000);

  return () => {
    window.clearInterval(interval);
  };
}, [userId, editor, activeView]);


// Sinkronisasi status Full screen
useEffect(() => {
  function handleFullscreenChange() {
    const workspace = document.getElementById("view-editor");

    setIsFullscreen(
      document.fullscreenElement === workspace
    );
  }

  document.addEventListener(
    "fullscreenchange",
    handleFullscreenChange
  );

  return () => {
    document.removeEventListener(
      "fullscreenchange",
      handleFullscreenChange
    );
  };
}, []);

// Mengatur zoom tampilan halaman dan ruler
function isImageSelected() {
  if (!editor) return false;

  const selection = editor.state.selection;

  return (
    selection instanceof NodeSelection &&
    selection.node.type.name === "image"
  );
}

useEffect(() => {
  let cancelled = false;

  async function loadTeacherFeedback() {
    if (!activeDoc || !userId) {
      setTeacherSuggestions([]);
      setTeacherComments([]);
      setLoadingSuggestions(false);
      setLoadingTeacherComments(false);
      return;
    }

    setLoadingSuggestions(true);
    setLoadingTeacherComments(true);

    try {
      // Cari pengumpulan tugas milik murid untuk dokumen ini.
      const { data: submission, error: submissionError } =
        await supabase
          .from("submissions")
          .select("id")
          .eq("document_id", activeDoc)
          .eq("student_id", userId)
          .order("submitted_at", { ascending: false })
          .limit(1)
          .maybeSingle();

      if (submissionError) throw submissionError;

      if (!submission) {
        if (!cancelled) {
          setTeacherSuggestions([]);
          setTeacherComments([]);
        }
        return;
      }

      // AMBIL REVISI GURU
      try {
        const { data, error } = await supabase
          .from("document_suggestions")
          .select(`
            id,
            submission_id,
            document_id,
            teacher_id,
            suggestion_key,
            suggestion_type,
            payload,
            status,
            created_at
          `)
          .eq("submission_id", submission.id)
          .order("created_at", { ascending: false });

        if (error) throw error;

        if (!cancelled) {
          setTeacherSuggestions((data || []) as StudentSuggestion[]);
        }
      } catch (error) {
        console.error("Gagal mengambil revisi guru:", error);
        if (!cancelled) toast("Gagal memuat revisi dari guru.");
      } finally {
        if (!cancelled) setLoadingSuggestions(false);
      }

      // AMBIL KOMENTAR GURU
      try {
        const { data, error } = await supabase
          .from("doc_comments")
          .select(`
            id,
            submission_id,
            document_id,
            teacher_id,
            content,
            quote_text,
            selection_from,
            selection_to,
            status,
            created_at
          `)
          .eq("submission_id", submission.id)
          .order("created_at", { ascending: false });

        if (error) throw error;

        if (!cancelled) {
          setTeacherComments((data || []) as StudentComment[]);
        }
      } catch (error) {
        console.error("Gagal mengambil komentar guru:", error);
        if (!cancelled) toast("Gagal memuat komentar dari guru.");
      } finally {
        if (!cancelled) setLoadingTeacherComments(false);
      }
    } catch (error) {
      console.error("Gagal mencari pengumpulan dokumen:", error);

      if (!cancelled) {
        setTeacherSuggestions([]);
        setTeacherComments([]);
        setLoadingSuggestions(false);
        setLoadingTeacherComments(false);
        toast("Gagal memuat masukan dari guru.");
      }
    }
  }

  loadTeacherFeedback();

  return () => {
    cancelled = true;
  };
}, [activeDoc, userId]);

useEffect(() => {
  if (!editor || !isImageSelected()) return;

  let frame = 0;

  const updateImageToolbar = () => {
    cancelAnimationFrame(frame);

    frame = requestAnimationFrame(() => {
      if (!isImageSelected()) return;

      const selection = editor.state.selection;
      const imageElement = editor.view.nodeDOM(
        selection.from
      ) as HTMLElement | null;

      if (!imageElement) return;

      const imageRect = imageElement.getBoundingClientRect();
      const toolbar = imageToolbarRef.current;

      const toolbarWidth = toolbar?.offsetWidth || 360;
      const toolbarHeight = toolbar?.offsetHeight || 50;

      const sticky = document.querySelector(
        ".editor-sticky-tools"
      );

      const stickyBottom =
        sticky?.getBoundingClientRect().bottom || 0;

      let top = imageRect.top - toolbarHeight - 10;

      if (top < stickyBottom + 8) {
        top = imageRect.bottom + 10;
      }

      const left = Math.max(
        12,
        Math.min(
          imageRect.left + imageRect.width / 2 - toolbarWidth / 2,
          window.innerWidth - toolbarWidth - 12
        )
      );

      setImageToolbarPosition({ top, left });
    });
  };

  updateImageToolbar();

  window.addEventListener("scroll", updateImageToolbar, true);
  window.addEventListener("resize", updateImageToolbar);

  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("scroll", updateImageToolbar, true);
    window.removeEventListener("resize", updateImageToolbar);
  };
}, [editor, imageToolbarTick]);



    useEffect(() => {
    // KUNCI JUDUL TAB BROWSER KHUSUS HALAMAN INI DI SINI
    document.title = "Dashboard · Siswa";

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
      router.replace("/login/murid");
      return;
    }

    const { data: profile } = await supabase
  .from("profiles")
  .select("role")
  .eq("id", user.id)
  .maybeSingle();

if (cancelled) return;

if (profile?.role === "guru") {
  router.replace("/guru");
  return;
}
setUserId(user.id);

    const name =
      user.user_metadata?.full_name ||
      user.user_metadata?.name ||
      "Murid NASKAH";

    const bio =
      user.user_metadata?.bio ||
      "Menulis dan berkarya bersama NASKAH.";

    setProfileName(name);
    setSettingsName(name);
    setProfileEmail(user.email || "Akun pelajar");
    setProfileBio(bio);
    setSettingsBio(bio);
  } catch (error) {
    console.error("Gagal memuat sesi:", error);
  }
}

  loadSession();

  return () => {
    cancelled = true;
  };
}, [router]);


  // Menghitung jumlah halaman dokumen secara otomatis
useEffect(() => {
  if (!editor || activeView !== "workspace") return;

  const stage = document.querySelector(".page-stage");
  if (!stage) return;

  const updatePageCount = () => {
    const totalPages = stage.querySelectorAll(
      ".rm-pages-wrapper .page"
    ).length;

    setPageCount(Math.max(1, totalPages));
  };

  // Hitung pertama kali
  updatePageCount();

  // Pantau perubahan halaman dari PaginationPlus
  const observer = new MutationObserver(() => {
    updatePageCount();
  });

  observer.observe(stage, {
    childList: true,
    subtree: true,
  });

  return () => {
    observer.disconnect();
  };
}, [editor, activeView]);


useEffect(() => {
  let cancelled = false;

  async function loadNaraHistory() {
    if (!userId || !activeDoc) {
      setActiveConversationId(null);
      setMessages([]);
      setIntroVisible(true);
      setIsLoadingNaraHistory(false);
      return;
    }

    setIsLoadingNaraHistory(true);
    setActiveConversationId(null);
    setMessages([]);
    setIntroVisible(true);

    try {
      const { data: conversation, error: conversationError } =
        await supabase
          .from("nara_conversations")
          .select("id")
          .eq("user_id", userId)
          .eq("document_id", activeDoc)
          .maybeSingle();

      if (cancelled) return;

      if (conversationError) {
        throw conversationError;
      }

      // Dokumen belum memiliki percakapan.
      // finally tetap akan mematikan loading.
      if (!conversation) {
        return;
      }

      setActiveConversationId(conversation.id);

      const { data: history, error: historyError } =
        await supabase
          .from("nara_messages")
          .select("role, content")
          .eq("conversation_id", conversation.id)
          .order("created_at", { ascending: true });

      if (cancelled) return;

      if (historyError) {
        throw historyError;
      }

      const restoredMessages: ChatMessage[] = (history || []).map(
        (item) => ({
          text: item.content,
          who: item.role as "user" | "nara",
        })
      );

      setMessages(restoredMessages);
      setIntroVisible(restoredMessages.length === 0);

    } catch (error) {
      if (!cancelled) {
        console.error(
          "Kesalahan memuat riwayat Nara:",
          error
        );
      }
    } finally {
      if (!cancelled) {
        setIsLoadingNaraHistory(false);
      }
    }
  }

  loadNaraHistory();

  return () => {
    cancelled = true;
  };
}, [userId, activeDoc]);

// Otomatis arahkan percakapan Nara ke pesan terbaru.
useEffect(() => {
  if (isLoadingNaraHistory) return;

  const frame = requestAnimationFrame(() => {
    const chat = naraMessagesRef.current;

    if (chat) {
      chat.scrollTop = chat.scrollHeight;
    }
  });

  return () => cancelAnimationFrame(frame);
}, [messages, isLoadingNaraHistory, activeDoc]);

useEffect(() => {
  if (!editor) return;

  const doc = docs.find((item) => item.id === activeDoc);
  const initialContent =
  doc?.content || {
    type: "doc",
    content: [{ type: "paragraph" }],
  };

    // Beri jeda sekejap agar plugin Tiptap & PaginationPlus sempat menghitung tinggi halaman A4 murni
    setTimeout(() => {
  editor.commands.setContent(initialContent, {
    emitUpdate: false,
  });
    
    // Paksa editor fokus agar layout langsung ke-refresh sempurna
    editor.commands.focus();
  }, 10);

  const text = editor.getText();
  setWordCount(text.trim() ? text.trim().split(/\s+/).length : 0);
  setCharCount(text.length);
}, [activeDoc, editor]);

  // TAMBAHKAN FUNGSI INI DI SINI
  function toast(message: string) {
    setToastMessage(message);
    window.setTimeout(() => setToastMessage(""), 2400);
  }

  function changeZoom(value: number) {
  setZoomLevel(Math.min(150, Math.max(50, value)));
}

async function toggleWorkspaceFullscreen() {
  const workspace = document.getElementById("view-editor");

  if (!workspace) return;

  try {
    if (document.fullscreenElement === workspace) {
      await document.exitFullscreen();
    } else {
      await workspace.requestFullscreen();
    }

    setActiveMenu(null);
  } catch (error) {
    console.error("Fullscreen error:", error);
    toast("Mode layar penuh tidak dapat dibuka.");
  }
}

  function openLinkDialog() {
  if (!editor) return;

  const { from, to } = editor.state.selection;
  const currentHref = editor.getAttributes("link").href as
    | string
    | undefined;

  const selectedText = editor.state.doc.textBetween(from, to, " ");

  setLinkSelection({ from, to });
  setLinkUrl(currentHref || "");
  setLinkText(selectedText);
  setLinkEditing(Boolean(currentHref));
  setActiveMenu(null);
  setLinkDialogOpen(true);
}

function applyLink() {
  if (!editor) return;

  const rawUrl = linkUrl.trim();

  if (!rawUrl) {
    toast("Masukkan URL tautan terlebih dahulu.");
    return;
  }

  const finalUrl = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(rawUrl)
    ? rawUrl
    : `https://${rawUrl}`;

  let parsedUrl: URL;

  try {
    parsedUrl = new URL(finalUrl);

    if (!["http:", "https:", "mailto:"].includes(parsedUrl.protocol)) {
      toast("Gunakan tautan HTTP, HTTPS, atau email.");
      return;
    }
  } catch {
    toast("URL tautan tidak valid.");
    return;
  }

  const href = parsedUrl.href;
  const { from, to } = linkSelection;

  if (linkEditing) {
    editor
      .chain()
      .focus()
      .setTextSelection({ from, to })
      .extendMarkRange("link")
      .setLink({ href })
      .run();
  } else if (from !== to) {
    editor
      .chain()
      .focus()
      .setTextSelection({ from, to })
      .setLink({ href })
      .run();
  } else {
    if (!linkText.trim()) {
      toast("Masukkan teks yang ingin dijadikan tautan.");
      return;
    }

    editor
      .chain()
      .focus()
      .setTextSelection(from)
      .insertContent({
        type: "text",
        text: linkText.trim(),
        marks: [
          {
            type: "link",
            attrs: { href },
          },
        ],
      })
      .run();
  }

  setLinkDialogOpen(false);
  setSaveState("● Perubahan belum disimpan");
  toast("Tautan berhasil diterapkan!");
}

function removeLink() {
  if (!editor) return;

  const { from, to } = linkSelection;

  editor
    .chain()
    .focus()
    .setTextSelection({ from, to })
    .extendMarkRange("link")
    .unsetLink()
    .run();

  setLinkDialogOpen(false);
  setSaveState("● Perubahan belum disimpan");
  toast("Tautan berhasil dihapus.");
}

  

async function handleDocxImport(event: ChangeEvent<HTMLInputElement>) {
  const file = event.target.files?.[0];
  event.target.value = "";

  if (!file) return;
  if (!file.name.toLowerCase().endsWith(".docx")) {
    toast("Pilih file Microsoft Word berformat .docx.");
    return;
  }
  if (file.size > 3 * 1024 * 1024) {
    toast("Ukuran DOCX maksimal 3 MB untuk proses impor ini.");
    return;
  }
  if (!editor) {
    toast("Editor belum siap. Coba lagi sebentar.");
    return;
  }

  setIsImportingDocx(true);
  setActiveMenu(null);
  setSaveState("● Mengimpor dokumen Word...");

  try {
    const formData = new FormData();
    formData.append("file", file);

    const response = await fetch("/api/import-docx", {
      method: "POST",
      body: formData,
    });

    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(
        payload?.error || `Impor DOCX gagal (HTTP ${response.status}).`
      );
    }

    const importedDoc = payload?.doc as JSONContent | undefined;
    if (!importedDoc || importedDoc.type !== "doc") {
      throw new Error("Hasil konversi DOCX tidak memiliki struktur dokumen yang valid.");
    }

    const importedTitle =
      String(payload?.title || file.name.replace(/\.docx$/i, "")).trim() ||
      "Dokumen Impor";

    editor.commands.setContent(importedDoc, { emitUpdate: false });
    editor.commands.focus();
    setTitle(importedTitle);

    const importedText = editor.getText();
    setWordCount(
      importedText.trim() ? importedText.trim().split(/\s+/).length : 0
    );
    setCharCount(importedText.length);
    setSaveState("● Menyimpan dokumen impor...");

    const savedId = await saveDocument(importedTitle, true, "personal");
    if (!savedId) {
      setSaveState("● Impor berhasil — belum tersimpan");
      toast("Dokumen berhasil diimpor, tetapi belum tersimpan. Klik Simpan.");
      return;
    }

    toast("DOCX berhasil diimpor ke Workspace NASKAH!");
  } catch (error) {
    console.error("DOCX import error:", error);
    setSaveState("● Impor gagal");
    toast(
      error instanceof Error
        ? error.message
        : "Terjadi kesalahan saat mengimpor DOCX."
    );
  } finally {
    setIsImportingDocx(false);
  }
}

function handleImageFile(event: ChangeEvent<HTMLInputElement>) {
  const file = event.target.files?.[0];

  if (!file) return;

  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    toast("Format gambar harus PNG, JPG, atau WEBP.");
    event.target.value = "";
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    toast("Ukuran gambar maksimal 5 MB.");
    event.target.value = "";
    return;
  }

  if (file.type === "image/webp") {
    const objectUrl = URL.createObjectURL(file);
    const image = document.createElement("img");

    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;

      const context = canvas.getContext("2d");

      if (!context) {
        URL.revokeObjectURL(objectUrl);
        toast("Gagal memproses gambar.");
        return;
      }

      context.drawImage(image, 0, 0);

      setImagePreview(canvas.toDataURL("image/png"));
      setImageSourceTab("upload");
      setImageDialogOpen(true);

      URL.revokeObjectURL(objectUrl);
    };

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      toast("Gagal membaca gambar WEBP.");
    };

    image.src = objectUrl;
  } else {
    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result !== "string") {
        toast("Gagal membaca gambar.");
        return;
      }

      setImagePreview(reader.result);
      setImageSourceTab("upload");
      setImageDialogOpen(true);
    };

    reader.onerror = () => {
      toast("Gagal membaca file gambar.");
    };

    reader.readAsDataURL(file);
  }
}


function insertImageToEditor() {
  if (!editor || !imagePreview) return;

  editor.chain().focus().setImage({
    src: imagePreview,
    alt: "Gambar dokumen",
    width: 400,
  }).run();

  setImageDialogOpen(false);
  setImagePreview("");
  setImageUrl("");

  setSaveState("● Perubahan belum disimpan");
  toast("Gambar berhasil dimasukkan!");
}

function insertImageFromUrl() {
  if (!imageUrl.trim()) {
    toast("Masukkan URL gambar terlebih dahulu.");
    return;
  }

  try {
    const parsedUrl = new URL(imageUrl.trim());

    if (!["http:", "https:"].includes(parsedUrl.protocol)) {
      toast("URL gambar harus menggunakan HTTP atau HTTPS.");
      return;
    }

    setImagePreview(parsedUrl.href);
  } catch {
    toast("URL gambar tidak valid.");
  }
}

function changeImageWidth(width: number) {
  if (!editor || !isImageSelected()) return;

  editor.chain().focus().updateAttributes("image", {
    width,
  }).run();

  setSaveState("● Perubahan belum disimpan");
}

function alignImage(alignment: "left" | "center" | "right") {
  if (!editor || !isImageSelected()) return;
  editor.chain().focus().setTextAlign(alignment).run();

  setSaveState("● Perubahan belum disimpan");
}

  function updateCounts() {
    const text = editor?.getText() || "";
    setWordCount(text.trim() ? text.trim().split(/\s+/).length : 0);
    setCharCount(text.length);
  }

  async function handleJoinClass(event: React.FormEvent<HTMLFormElement>) {
  event.preventDefault();

  const code = joinClassCode.trim().toUpperCase();

  if (!code) {
    toast("Masukkan kode kelas terlebih dahulu.");
    return;
  }

  if (!userId) {
    toast("Sesi murid belum tersedia.");
    return;
  }

  setIsJoiningClass(true);

  try {
    const { data, error } = await supabase.rpc(
      "join_class_by_code",
      { p_code: code }
    );

    if (error) throw error;

    setJoinClassCode("");
    setJoinClassOpen(false);

    toast(`Berhasil bergabung dengan kelas ${data.class_name}!`);

    // Muat ulang halaman agar daftar tugas ikut diperbarui.
    window.location.reload();
  } catch (error) {
    console.error("Gagal bergabung dengan kelas:", error);

    toast(
      error instanceof Error
        ? error.message
        : "Gagal bergabung dengan kelas."
    );
  } finally {
    setIsJoiningClass(false);
  }
}

function changeView(view: string) {
  setActiveView(view);
  setSidebarOpen(false);

  const labels: Record<string, string> = {
    dashboard: "Dashboard · Siswa",
    documents: "Dokumen Saya · Siswa",
    workspace: "Workspace Editor · Siswa",
    assignments: "Tugas · Siswa",
    settings: "Pengaturan · Siswa",
  };

  document.title = labels[view] || "Ruang Murid";

  if (view !== "workspace") {
    setSidebarCollapsed(false);
  }
}

async function startAssignment(item: StudentAssignment) {
  if (!userId || !editor) {
    toast("Sesi pengguna belum siap. Coba lagi.");
    return;
  }

  setActiveAssignment(item);
  changeView("workspace");
  setSaveState("● Memuat tugas...");

  try {
    // 1. Periksa submission yang sudah ada
    const { data: existingSubmission, error: lookupError } =
      await supabase
        .from("submissions")
        .select("id, status, document_id")
        .eq("assignment_id", item.id)
        .eq("student_id", userId)
        .maybeSingle();

    if (lookupError) throw lookupError;

    // 2. Jika sudah punya dokumen, buka dokumen tersebut
    if (existingSubmission?.document_id) {
      const { data: existingTaskDoc, error: documentError } =
        await supabase
          .from("documents")
          .select("id, title, content")
          .eq("id", existingSubmission.document_id)
          .eq("user_id", userId)
          .single();

      if (documentError) throw documentError;

      setActiveDoc(existingTaskDoc.id);
      setTitle(existingTaskDoc.title || item.title);

      editor.commands.setContent(
        existingTaskDoc.content || {
          type: "doc",
          content: [{ type: "paragraph" }],
        },
        { emitUpdate: false }
      );

      const currentText = editor.getText();

      setWordCount(
        currentText.trim()
          ? currentText.trim().split(/\s+/).length
          : 0
      );

      setCharCount(currentText.length);

      const updatedAssignment: StudentAssignment = {
        ...item,
        status: existingSubmission.status as StudentAssignment["status"],
        documentId: existingTaskDoc.id,
      };

      setActiveAssignment(updatedAssignment);

      setStudentAssignments((previous) =>
        previous.map((task) =>
          task.id === item.id ? updatedAssignment : task
        )
      );

      setSaveState(
        existingSubmission.status === "reviewed"
          ? "● Sudah diperiksa guru"
          : existingSubmission.status === "submitted"
          ? "● Tugas sudah dikumpulkan"
          : "● Melanjutkan pengerjaan"
      );

      return;
    }

    // 3. Jika belum punya dokumen, siapkan editor kosong
    setActiveDoc(null);
    setTitle(item.title);

    editor.commands.setContent(
      {
        type: "doc",
        content: [{ type: "paragraph" }],
      },
      { emitUpdate: false }
    );

    setWordCount(0);
    setCharCount(0);

    // 4. Simpan dokumen baru
    const savedId = await saveDocument(item.title, true, "task");

    if (!savedId) return;

    // 5. Hubungkan dokumen dengan submission
    const submissionData = {
      assignment_id: item.id,
      student_id: userId,
      document_id: savedId,
      status: "in_progress",
    };

    if (existingSubmission) {
      const { error } = await supabase
        .from("submissions")
        .update(submissionData)
        .eq("id", existingSubmission.id);

      if (error) throw error;
    } else {
      const { error } = await supabase
        .from("submissions")
        .insert(submissionData);

      if (error) throw error;
    }

    // 6. Perbarui status di tampilan
    const updatedAssignment: StudentAssignment = {
      ...item,
      status: "in_progress",
      documentId: savedId,
    };

    setActiveAssignment(updatedAssignment);

    setStudentAssignments((previous) =>
      previous.map((task) =>
        task.id === item.id ? updatedAssignment : task
      )
    );

    setSaveState("● Sedang mengerjakan tugas");

  } catch (error) {
    console.error("Gagal membuka tugas:", error);
    toast("Tugas gagal dibuka. Silakan coba lagi.");
    setSaveState("● Gagal memuat tugas");
  }
}

function openEmptyWorkspace() {
  // Lepaskan konteks tugas dan dokumen sebelumnya
  setActiveAssignment(null);
  setActiveDoc(null);

  // Kosongkan editor
  setTitle("");

  editor?.commands.setContent(
    {
      type: "doc",
      content: [{ type: "paragraph" }],
    },
    { emitUpdate: false }
  );

  setWordCount(0);
  setCharCount(0);
  setSaveState("● Dokumen baru");

  // Buka workspace kosong
  changeView("workspace");
}

function openDocument(id: string) {
  const doc = docs.find((item) => item.id === id);
  if (!doc) return;

  setActiveDoc(id);
  setTitle(doc.title);
  setSaveState("● Draft lokal");
  setActiveAssignment(null);
  changeView("workspace");
} 

async function deleteDocument(id: string) {
  const target = docs.find((doc) => doc.id === id);
  if (!target) return;

  const confirmed = window.confirm(
    `Yakin ingin menghapus dokumen "${target.title}"?`
  );

  if (!confirmed) return;

  try {
    const { error } = await supabase
      .from("documents")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);

    if (error) throw error;

    setDocs((previous) =>
      previous.filter((doc) => doc.id !== id)
    );

    setOpenDocMenuId(null);

    if (activeDoc === id) {
      setActiveDoc(null);
      setTitle("");

      editor?.commands.setContent(
        {
          type: "doc",
          content: [{ type: "paragraph" }],
        },
        { emitUpdate: false }
      );

      changeView("documents");
    }

    toast("Dokumen berhasil dihapus!");
  } catch (error) {
    console.error("Gagal menghapus dokumen:", error);
    toast("Dokumen gagal dihapus dari database.");
  }
}

function createDocument() {
  setActiveDoc(null);
  setActiveAssignment(null);
  setTitle("");

  editor?.commands.setContent("<p></p>", {
    emitUpdate: false,
  });

  setWordCount(0);
  setCharCount(0);
  setSaveState("● Draft lokal");

  changeView("workspace");
}

async function saveDocument(
  titleOverride?: string,
  forceNew: boolean = false,
  documentKind: "personal" | "task" = activeAssignment
    ? "task"
    : "personal"
): Promise<string | null> {
  if (!editor || !userId) {
    toast("Sesi pengguna belum siap. Coba lagi.");
    return null;
  }

  const content = editor.getJSON();
  const html = editor.getHTML();
  const text = editor.getText();
  const cleanTitle =
  titleOverride?.trim() || title.trim() || "Naskah Tanpa Judul";

  const existingDoc = forceNew
  ? undefined
  : docs.find((doc) => doc.id === activeDoc);

  const isTaskDocument = documentKind === "task";

const nextStatus =
  existingDoc?.status === "completed"
    ? "completed"
    : isTaskDocument
      ? "in_progress"
      : "draft";

const nextLocalStatus =
  nextStatus === "in_progress"
    ? "progress"
    : nextStatus;

  setSaveState("● Menyimpan...");

  try {
    let savedId: string;

    if (existingDoc) {
      const { data, error } = await supabase
        .from("documents")
        .update({
          title: cleanTitle,
          content,
          status: nextStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingDoc.id)
        .eq("user_id", userId)
        .select("id")
        .single();

      if (error) throw error;

      savedId = data.id;
    } else {
      const { data, error } = await supabase
        .from("documents")
        .insert({
          user_id: userId,
          title: cleanTitle,
          content,
          status: nextStatus,
        })
        .select("id")
        .single();

      if (error) throw error;

      savedId = data.id;
    }

const savedDoc: Doc = {
  id: savedId,
  title: cleanTitle,
  content,
  html,
  status: nextLocalStatus,
      date: "Baru saja",
      desc: text.slice(0, 90) || "Naskah yang sedang dikembangkan.",
    };

    setDocs((previous) => {
      const exists = previous.some((doc) => doc.id === savedId);

      return exists
        ? previous.map((doc) =>
            doc.id === savedId ? savedDoc : doc
          )
        : [savedDoc, ...previous];
    });

    setActiveDoc(savedId);
    setSaveState("● Dokumen tersimpan");
    toast("Dokumen berhasil disimpan!");
    return savedId;
  } catch (error) {
    console.error("Gagal menyimpan dokumen:", error);
    setSaveState("● Gagal menyimpan");
    toast("Dokumen gagal disimpan. Periksa koneksi database.");
    return null;
  }
}

async function handleResolveTeacherSuggestion(
  suggestion: StudentSuggestion,
  decision: "accepted" | "declined"
) {
  if (!editor || !userId || resolvingSuggestionId) return;

  if (activeDoc !== suggestion.document_id) {
    toast("Buka dokumen yang sesuai untuk memproses revisi.");
    return;
  }

  const previousContent = editor.getJSON();
  let nextContent = previousContent;

  setResolvingSuggestionId(suggestion.id);

  try {
    // Terapkan revisi hanya jika murid memilih Setujui.
    if (decision === "accepted") {
      const applied = applyStudentSuggestion(
        editor,
        suggestion.payload
      );

      if (!applied) {
        toast(
          "Target revisi tidak ditemukan atau ambigu. Dokumen tidak diubah."
        );
        return;
      }

      nextContent = editor.getJSON();
    }

    // Simpan keputusan dan konten melalui satu transaksi database.
    const { data, error } = await supabase.rpc(
      "naskah_resolve_document_suggestion",
      {
        p_suggestion_id: suggestion.id,
        p_decision: decision,
        p_content: decision === "accepted" ? nextContent : null,
      }
    );

    if (error) throw error;

    if (!data?.success) {
      throw new Error("Keputusan revisi tidak berhasil diproses.");
    }

    // Perbarui daftar revisi di halaman murid.
    setTeacherSuggestions((previous) =>
      previous.map((item) =>
        item.id === suggestion.id
          ? { ...item, status: decision }
          : item
      )
    );

    // Sinkronkan isi dokumen lokal setelah berhasil disimpan.
    if (decision === "accepted") {
      setDocs((previous) =>
        previous.map((item) =>
          item.id === suggestion.document_id
            ? { ...item, content: nextContent }
            : item
        )
      );
    }

    toast(
      decision === "accepted"
        ? "Revisi guru berhasil disetujui!"
        : "Revisi guru berhasil ditolak."
    );
  } catch (error) {
    console.error("Gagal memproses revisi:", error);

    // Kembalikan editor jika penyimpanan database gagal.
    if (decision === "accepted") {
      editor.commands.setContent(previousContent, {
        emitUpdate: false,
      });
    }

    toast("Gagal memproses revisi. Silakan coba lagi.");
  } finally {
    setResolvingSuggestionId(null);
  }
}

async function handleResolveTeacherComment(
  comment: StudentComment,
  decision: "accepted" | "declined"
) {
  if (resolvingCommentId) return;

  setResolvingCommentId(comment.id);

  try {
    const { data, error } = await supabase
      .from("doc_comments")
      .update({ status: decision })
      .eq("id", comment.id)
      .eq("submission_id", comment.submission_id)
      .select("id, status")
      .single();

    if (error) throw error;

    setTeacherComments((previous) =>
      previous.map((item) =>
        item.id === comment.id
          ? {
              ...item,
              status: data.status as StudentComment["status"],
            }
          : item
      )
    );

    toast(
      decision === "accepted"
        ? "Komentar guru berhasil diterima."
        : "Komentar guru ditolak."
    );
} catch (error) {
  console.error("DETAIL ERROR KOMENTAR GURU:", error);

  const message =
    error instanceof Error
      ? error.message
      : JSON.stringify(error);

  toast(`Gagal memproses komentar: ${message}`);
}
}

async function submitAssignment() {
  if (!activeAssignment || !userId || !editor) {
    toast("Tugas belum siap dikumpulkan.");
    return;
  }

  if (!editor.getText().trim()) {
    toast("Tulis jawaban terlebih dahulu sebelum mengumpulkan.");
    return;
  }

  if (isSubmittingAssignment) return;

  setIsSubmittingAssignment(true);

  try {
    // 1. Simpan isi dokumen
    const savedId = await saveDocument();

    if (!savedId) return;

    // 2. Periksa pengumpulan sebelumnya
    const { data: existingSubmission, error: lookupError } =
      await supabase
        .from("submissions")
        .select("id")
        .eq("assignment_id", activeAssignment.id)
        .eq("student_id", userId)
        .maybeSingle();

    if (lookupError) throw lookupError;

    // 3. Simpan status pengumpulan
    const submissionData = {
      assignment_id: activeAssignment.id,
      student_id: userId,
      document_id: savedId,
      status: "submitted",
      submitted_at: new Date().toISOString(),
    };

    if (existingSubmission) {
      const { error } = await supabase
        .from("submissions")
        .update(submissionData)
        .eq("id", existingSubmission.id);

      if (error) throw error;
    } else {
      const { error } = await supabase
        .from("submissions")
        .insert(submissionData);

      if (error) throw error;
    }

    // 4. Ubah status dokumen dan pastikan UPDATE berhasil
    const { data: completedDocument, error: documentStatusError } =
      await supabase
        .from("documents")
        .update({
          status: "completed",
          updated_at: new Date().toISOString(),
        })
        .eq("id", savedId)
        .eq("user_id", userId)
        .select("id")
        .maybeSingle();

    if (documentStatusError) throw documentStatusError;

    if (!completedDocument) {
      throw new Error(
        "Status dokumen tidak berubah. Periksa UPDATE policy pada tabel documents."
      );
    }

    // 5. Sinkronkan tampilan Dokumen Saya dan Dashboard
    setDocs((previous) =>
      previous.map((doc) =>
        doc.id === savedId
          ? { ...doc, status: "completed" }
          : doc
      )
    );

    // 6. Sinkronkan status tugas
    setStudentAssignments((previous) =>
      previous.map((item) =>
        item.id === activeAssignment.id
          ? {
              ...item,
              status: "submitted",
              documentId: savedId,
            }
          : item
      )
    );

    setSaveState("● Tugas berhasil dikumpulkan");
    toast("Tugas berhasil dikumpulkan kepada guru!");

  } catch (error) {
    console.error("Gagal mengumpulkan tugas:", error);
    toast(
      error instanceof Error
        ? error.message
        : "Tugas gagal dikumpulkan. Silakan coba lagi."
    );
  } finally {
    setIsSubmittingAssignment(false);
  }
}


function applyTableBorders() {
  if (!editor) return;

  const { $from } = editor.state.selection;

  let tableDepth = -1;

  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === "table") {
      tableDepth = depth;
      break;
    }
  }

  if (tableDepth === -1) {
    toast("Letakkan kursor di dalam tabel terlebih dahulu.");
    return;
  }

  const tableNode = $from.node(tableDepth);
  const tablePosition = $from.before(tableDepth);
  const transaction = editor.state.tr;

  tableNode.descendants((node, position) => {
    if (
      node.type.name === "tableCell" ||
      node.type.name === "tableHeader"
    ) {
      transaction.setNodeMarkup(
        tablePosition + 1 + position,
        undefined,
        {
          ...node.attrs,
          borderColor: tableBorderColor,
          borderWidth: Number(tableBorderWidth),
          borderStyle: tableBorderStyle,
        }
      );
    }
  });

  editor.view.dispatch(transaction);

  setSaveState("● Perubahan belum disimpan");
  toast("Border tabel berhasil diperbarui!");
}

function runFormat(action: () => void) {
  action();
  setActiveMenu(null);
  setFormatSub(null);
  setSaveState("● Perubahan belum disimpan");
}

function setLineSpacing(value: string | null) {
  editor
    ?.chain()
    .focus()
    .updateAttributes("paragraph", { lineHeight: value })
    .updateAttributes("heading", { lineHeight: value })
    .run();
}

function changeIndent(delta: number) {
  if (!editor) return;

  const node = editor.state.selection.$from.parent;
  const type = node.type.name;

  if (type !== "paragraph" && type !== "heading") return;

  const next = Math.max(0, Math.min(8, (node.attrs.indent || 0) + delta));
  editor.chain().focus().updateAttributes(type, { indent: next }).run();
}

function runCommand(command: string) {
  const chain = editor?.chain().focus();

  if (!chain) return;

  switch (command) {
    case "bold":
      chain.toggleBold().run();
      break;

    case "italic":
      chain.toggleItalic().run();
      break;

    case "insertUnorderedList":
      chain.toggleBulletList().run();
      break;

    case "insertOrderedList":
      chain.toggleOrderedList().run();
      break;

    case "undo":
      chain.undo().run();
      break;

    case "redo":
      chain.redo().run();
      break;

    case "removeFormat":
      chain.unsetAllMarks().clearNodes().run();
      break;
  }

  setSaveState("● Perubahan belum disimpan");
}

function applyPageSettings() {
  if (!editor) {
    toast("Editor belum siap.");
    return;
  }

  const sizes: Record<string, { width: number; height: number }> = {
    A4: { width: 794, height: 1123 },
    A3: { width: 1123, height: 1591 },
    A5: { width: 419, height: 794 },
    Letter: { width: 818, height: 1060 },
    Legal: { width: 818, height: 1404 },
    Tabloid: { width: 1060, height: 1635 },
  };

  const selectedSize = sizes[pageSize];

  const width =
    pageOrientation === "portrait"
      ? selectedSize.width
      : selectedSize.height;

  const height =
    pageOrientation === "portrait"
      ? selectedSize.height
      : selectedSize.width;

  const cmToPx = (value: string) => Number(value) * 96 / 2.54;

  const margins = {
    top: cmToPx(pageMargins.top),
    right: cmToPx(pageMargins.right),
    bottom: cmToPx(pageMargins.bottom),
    left: cmToPx(pageMargins.left),
  };

  const marginValues = Object.values(margins);

  if (
    marginValues.some(
      (value) => !Number.isFinite(value) || value < 0 || value > 5 * 96 / 2.54
    )
  ) {
    toast("Margin harus berada di antara 0 sampai 5 cm.");
    return;
  }

  editor
    .chain()
    .updatePageWidth(width)
    .updatePageHeight(height)
.updateMargins({
  top: margins.top,
  bottom: margins.bottom,
  left: margins.left,
  right: margins.right,
})
.updateContentMargins({
  top: 0,
  bottom: 0,
})
    .run();

  // Sesuaikan aturan ukuran A4 lama pada elemen editor.
  const editorElement = editor.view.dom;

  editorElement.style.setProperty("box-sizing", "border-box", "important");
  editorElement.style.setProperty("width", `${width}px`, "important");
  editorElement.style.setProperty("min-width", `${width}px`, "important");
  editorElement.style.setProperty("min-height", `${height}px`, "important");
editorElement.style.setProperty(
  "padding-left",
  `${margins.left}px`,
  "important"
);

editorElement.style.setProperty(
  "padding-right",
  `${margins.right}px`,
  "important"
);

  setRulerPage({ width, left: margins.left, right: margins.right });

  setPageSettingsOpen(false);
  setSaveState("● Pengaturan halaman diperbarui");
  toast(`Pengaturan halaman berhasil diterapkan · ${pageSize} ${pageOrientation === "portrait" ? "Portrait" : "Landscape"}.`);
}

function getTextMatches(query: string) {
  if (!editor || !query.trim()) return [];

  const results: { from: number; to: number }[] = [];
  const keyword = query.toLocaleLowerCase();

  editor.state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;

    const text = node.text.toLocaleLowerCase();
    let index = 0;

    while ((index = text.indexOf(keyword, index)) !== -1) {
      results.push({
        from: pos + index,
        to: pos + index + keyword.length,
      });

      index += keyword.length;
    }
  });

  return results;
}

function searchInDocument() {
  if (!editor) return;

  if (!findText.trim()) {
    setFindMatches([]);
    setCurrentMatch(0);
    toast("Masukkan kata yang ingin dicari.");
    return;
  }

  const results = getTextMatches(findText);

  setFindMatches(results);
  setCurrentMatch(0);

  if (results.length > 0) {
    editor
      .chain()
      .focus()
      .setTextSelection({
        from: results[0].from,
        to: results[0].to,
      })
      .run();

    toast(`${results.length} hasil ditemukan.`);
  } else {
    toast("Kata tidak ditemukan.");
  }
}

function navigateFindMatch(direction: number) {
  if (!editor || findMatches.length === 0) return;

  const nextIndex =
    (currentMatch + direction + findMatches.length) %
    findMatches.length;

  setCurrentMatch(nextIndex);

  editor
    .chain()
    .focus()
    .setTextSelection({
      from: findMatches[nextIndex].from,
      to: findMatches[nextIndex].to,
    })
    .run();
}

function replaceCurrentMatch() {
  if (!editor || findMatches.length === 0) {
    toast("Cari kata terlebih dahulu.");
    return;
  }

  const match = findMatches[currentMatch];

  editor
    .chain()
    .focus()
    .insertContentAt(
      {
        from: match.from,
        to: match.to,
      },
      replaceText
    )
    .run();

  const updatedMatches = getTextMatches(findText);

  setFindMatches(updatedMatches);
  setCurrentMatch(0);

  if (updatedMatches.length > 0) {
    editor
      .chain()
      .focus()
      .setTextSelection({
        from: updatedMatches[0].from,
        to: updatedMatches[0].to,
      })
      .run();
  }

  toast("Satu teks berhasil diganti.");
}

function replaceAllMatches() {
  if (!editor || findMatches.length === 0) {
    toast("Tidak ada hasil yang bisa diganti.");
    return;
  }

  const total = findMatches.length;
  const transaction = editor.state.tr;

  [...findMatches]
    .reverse()
    .forEach((match) => {
      transaction.insertText(
        replaceText,
        match.from,
        match.to
      );
    });

  editor.view.dispatch(transaction);

  setFindMatches([]);
  setCurrentMatch(0);

  toast(`${total} teks berhasil diganti.`);
}

async function copyNaraMessage(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Jawaban Nara berhasil disalin.");
  } catch {
    toast("Gagal menyalin jawaban.");
  }
}

function rateNaraMessage(
  index: number,
  rating: "helpful" | "not-helpful"
) {
  setMessageFeedback((previous) => ({
    ...previous,
    [index]: previous[index] === rating ? undefined : rating,
  }));

  toast(
    rating === "helpful"
      ? "Terima kasih! Jawaban ini membantu."
      : "Terima kasih atas masukannya."
  );
}

function regenerateNaraMessage(prompt: string) {
  if (!prompt.trim()) {
    toast("Pertanyaan awal tidak ditemukan.");
    return;
  }

  sendMessage(prompt);
}

async function sendMessage(text: string) {
  const message = text.trim();

    // Ambil riwayat percakapan sebelum pesan terbaru ditambahkan.
  const conversationHistory = messages
    .slice(-20)
    .filter((item) => item.text.trim())
    .map((item) => ({
      role: item.who === "nara" ? "assistant" : "user",
      content: item.text,
    }));

  if (!message || isSending || isLoadingNaraHistory) return;

  if (!userId || !editor) {
    toast("Sesi pengguna belum siap. Silakan coba lagi.");
    return;
  }

setIsSending(true);

const naraAbortController = new AbortController();

const naraResponsePromise = fetch("/api/gemini", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
  message,
  history: conversationHistory,
}),
  signal: naraAbortController.signal,
});

// Tangani rejection lebih awal sambil proses database berjalan.
void naraResponsePromise.catch(() => undefined);

try {
    // Pastikan dokumen sudah memiliki ID database.
    let documentId = activeDoc;

    if (!documentId) {
      const savedId = await saveDocument();

      if (!savedId) {
        setChatInput(message);
        return;
      }

      documentId = savedId;
    }

    setIntroVisible(false);
    setChatInput("");

    setMessages((previous) => [
      ...previous,
      { text: message, who: "user" },
    ]);
    // =====================================
    // 1. SIAPKAN PERCAKAPAN DOKUMEN
    // =====================================

    let conversationId = activeConversationId;

    if (!conversationId) {
      const { data: newConversation, error: createError } =
        await supabase
          .from("nara_conversations")
          .insert({
            user_id: userId,
            document_id: documentId,
            title: message.slice(0, 60),
          })
          .select("id")
          .single();

      if (createError) throw createError;

      conversationId = newConversation.id;
      setActiveConversationId(conversationId);
    }

    // =====================================
    // 2. SIMPAN PESAN USER
    // =====================================
    const { error: userMessageError } = await supabase
      .from("nara_messages")
      .insert({
        conversation_id: conversationId,
        role: "user",
        content: message,
      });

    if (userMessageError) throw userMessageError;

    // =====================================
    // 3. KIRIM PESAN KE GEMINI
    // =====================================
    const response = await naraResponsePromise;

    if (!response.ok) {
      let errorMessage = "Nara gagal memberikan jawaban.";

      try {
        const data = await response.json();
        errorMessage = data?.error || errorMessage;
      } catch {}

      throw new Error(errorMessage);
    }

    if (!response.body) {
      throw new Error("Koneksi streaming Nara tidak tersedia.");
    }

    // =====================================
    // 4. TERIMA JAWABAN STREAMING
    // =====================================
    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    let fullAnswer = "";

    let pendingChunk = "";

let streamUpdateTimer: ReturnType<typeof setTimeout> | null = null;

const flushPendingChunk = () => {
  if (!pendingChunk) return;

  const textToAppend = pendingChunk;
  pendingChunk = "";

  setMessages((previous) => {
    const updated = [...previous];
    const lastIndex = updated.length - 1;

    if (
      lastIndex >= 0 &&
      updated[lastIndex].who === "nara"
    ) {
      updated[lastIndex] = {
        ...updated[lastIndex],
        text: updated[lastIndex].text + textToAppend,
      };
    }

    return updated;
  });
};

    setMessages((previous) => [
      ...previous,
      { text: "", who: "nara" },
    ]);

    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      const chunk = decoder.decode(value, {
        stream: true,
      });

if (chunk) {
  fullAnswer += chunk;
  pendingChunk += chunk;

  if (streamUpdateTimer === null) {
    streamUpdateTimer = setTimeout(() => {
      streamUpdateTimer = null;
      flushPendingChunk();
    }, 60);
  }
}
    }

 const remainingText = decoder.decode();

if (remainingText) {
  fullAnswer += remainingText;
  pendingChunk += remainingText;
}

if (streamUpdateTimer !== null) {
  clearTimeout(streamUpdateTimer);
  streamUpdateTimer = null;
}

flushPendingChunk();
    // =====================================
    // 5. SIMPAN JAWABAN NARA
    // =====================================
    if (fullAnswer.trim()) {
      const { error: naraMessageError } = await supabase
        .from("nara_messages")
        .insert({
          conversation_id: conversationId,
          role: "nara",
          content: fullAnswer,
        });

      if (naraMessageError) {
        console.error(
          "Jawaban Nara gagal disimpan:",
          naraMessageError.message
        );
      }
    }

    // =====================================
    // 6. PERBARUI AKTIVITAS PERCAKAPAN
    // =====================================

    const { error: updateError } = await supabase
      .from("nara_conversations")
      .update({
        updated_at: new Date().toISOString(),
      })
      .eq("id", conversationId);

    if (updateError) {
      console.error(
        "Gagal memperbarui percakapan:",
        updateError.message
      );
    }

    } catch (error) {
  naraAbortController.abort();

  console.warn("Nara gagal memproses pesan:", error);
  console.warn("Nara gagal memproses pesan:", error);

  const errorMessage =
    error instanceof Error ? error.message : "";

const isQuotaError =
  /429|RESOURCE_EXHAUSTED|quota exceeded|Too Many Requests/i.test(
    errorMessage
  );

const friendlyError = isQuotaError
  ? "Kuota harian Nara sedang habis. Silakan coba lagi setelah kuota Gemini direset."
  : errorMessage.includes("503") ||
      errorMessage.includes("UNAVAILABLE")
    ? "Nara sedang ramai digunakan. Coba kirim pesanmu kembali sebentar lagi, ya."
    : "Maaf, Nara belum bisa menjawab. Silakan coba lagi.";

  setMessages((previous) => [
    ...previous,
    {
      text: friendlyError,
      who: "nara",
    },
  ]);

} finally {
  setIsSending(false);
}
}

  async function logout() {
  setIsLoggingOut(true);

  try {
    const { error } = await supabase.auth.signOut();

    if (error) {
      toast("Gagal keluar: " + error.message);
      return;
    }

    setLogoutDialogOpen(false);
    router.replace("/login/murid");
  } catch (error) {
    console.error("Gagal keluar:", error);
    toast("Gagal keluar. Silakan coba lagi.");
  } finally {
    setIsLoggingOut(false);
  }
}

async function saveProfile() {
  const cleanName = settingsName.trim();
  const cleanBio = settingsBio.trim();

  if (!cleanName) {
    toast("Nama tidak boleh kosong.");
    return;
  }

  if (cleanName.length > 40) {
    toast("Nama maksimal 40 karakter.");
    return;
  }

  if (cleanBio.length > 90) {
    toast("Tagline maksimal 90 karakter.");
    return;
  }

  setIsSavingSettings(true);

  try {
    const { data, error } = await supabase.auth.updateUser({
      data: {
        full_name: cleanName,
        name: cleanName,
        bio: cleanBio,
      },
    });

    if (error) throw error;

    setProfileName(
      data.user.user_metadata?.full_name || cleanName
    );

    setProfileBio(cleanBio);
    setSettingsName(cleanName);
    setSettingsBio(cleanBio);
    setIsEditingProfile(false);

    toast("Profil berhasil diperbarui!");
  } catch (error) {
    console.error("Gagal memperbarui profil:", error);

    toast(
      error instanceof Error
        ? error.message
        : "Gagal menyimpan perubahan profil."
    );
  } finally {
    setIsSavingSettings(false);
  }
}

  const filteredDocs = docs.filter((doc) => {
    const query = search.toLowerCase();

    const matchesSearch =
      doc.title.toLowerCase().includes(query) ||
      (doc.desc || "").toLowerCase().includes(query);

    const matchesFilter =
      filter === "all" || doc.status === filter;

    return matchesSearch && matchesFilter;
  });

const firstName = profileName.trim().split(/\s+/)[0] || "Penulis";

function pickAvatarColor(hex: string) {
  setAvatarColor(hex);
  try {
    localStorage.setItem("naskah-avatar-color", hex);
  } catch {}
}

  const initial = (profileName.trim()[0] || "M").toUpperCase();


useEffect(() => {
  if (!userId || !editor) return;
  const currentEditor = editor;

  let cancelled = false;

  async function loadDocuments() {
    setSaveState("● Memuat dokumen...");

    const { data, error } = await supabase
      .from("documents")
      .select("id, title, status, content, updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false });

    if (cancelled) return;

    if (error) {
      console.error("Gagal memuat dokumen:", error);
      setSaveState("● Gagal memuat dokumen");
      toast("Dokumen gagal dimuat dari database.");
      return;
    }

    const loadedDocs: Doc[] = [];

    for (const row of data || []) {
      const jsonContent =
        row.content || { type: "doc", content: [] };

      currentEditor.commands.setContent(jsonContent, {
        emitUpdate: false,
      });

      loadedDocs.push({
        id: row.id,
        title: row.title,
        status:
          row.status === "in_progress"
            ? "progress"
            : row.status,
        date: new Date(row.updated_at).toLocaleDateString("id-ID", {
          day: "numeric",
          month: "short",
          year: "numeric",
        }),
        content: jsonContent,
        html: currentEditor.getHTML(),
        desc: currentEditor.getText().slice(0, 90),
      });
    }

    if (cancelled) return;

    setDocs(loadedDocs);

  currentEditor.commands.setContent({
  type: "doc",
  content: [{ type: "paragraph" }],
});

    setSaveState("● Semua perubahan tersimpan");
  }

  loadDocuments();

  return () => {
    cancelled = true;
  };
}, [userId, editor]);

// Memuat tugas dari kelas yang diikuti murid
useEffect(() => {
  if (!userId) return;

  let cancelled = false;

  async function loadStudentAssignments() {
    setIsLoadingAssignments(true);

    try {
      // 1. Ambil kelas yang diikuti murid
      const { data: memberships, error: memberError } =
        await supabase
          .from("class_members")
          .select("class_id")
          .eq("student_id", userId);

      if (memberError) throw memberError;

      const classIds = [
        ...new Set((memberships || []).map((item) => item.class_id)),
      ];

      if (classIds.length === 0) {
        if (!cancelled) setStudentAssignments([]);
        return;
      }

      // 2. Ambil nama kelas
      const { data: classRows, error: classError } =
        await supabase
          .from("classes")
          .select("id, name")
          .in("id", classIds);

      if (classError) throw classError;

      const classNames = new Map(
        (classRows || []).map((item) => [item.id, item.name])
      );

      // 3. Ambil tugas dari kelas tersebut
      const { data: assignmentRows, error: assignmentError } =
        await supabase
          .from("assignments")
          .select("id, class_id, title, instructions, due_date")
          .in("class_id", classIds)
          .order("created_at", { ascending: false });

      if (assignmentError) throw assignmentError;

// 4. Ambil status pengerjaan tugas milik murid
const { data: submissionRows, error: submissionError } =
  await supabase
    .from("submissions")
    .select("assignment_id, status, document_id")
    .eq("student_id", userId);

if (submissionError) throw submissionError;

const submissionMap = new Map(
  (submissionRows || []).map((item) => [
    item.assignment_id,
    {
      status: item.status,
      documentId: item.document_id,
    },
  ])
);

// 5. Gabungkan tugas dengan status submission
const mapped: StudentAssignment[] = (
  assignmentRows || []
).map((item) => {
  const submission = submissionMap.get(item.id);

return {
  id: item.id,
  classId: item.class_id,
  className: classNames.get(item.class_id) || "Kelas",
  title: item.title,
  instructions: item.instructions || "",
  dueDate: item.due_date,
  status: submission?.status || "not_started",
  documentId: submission?.documentId || null,
};
});

      if (!cancelled) setStudentAssignments(mapped);
    } catch (error) {
      console.error("Gagal memuat tugas Siswa:", error);

      if (!cancelled) {
        toast("Tugas gagal dimuat.");
      }
    } finally {
      if (!cancelled) setIsLoadingAssignments(false);
    }
  }

  loadStudentAssignments();

  return () => {
    cancelled = true;
  };
}, [userId]);

useEffect(() => {
  try {
    const saved = localStorage.getItem("naskah-avatar-color");
    if (saved && /^#[0-9a-f]{6}$/i.test(saved)) {
      setAvatarColor(saved);
    }
  } catch {}
}, []);

useEffect(() => {
  const log = (e: PromiseRejectionEvent) => {
    console.warn("UNHANDLED REJECTION:", e.reason);
    console.trace("Stack:");
  };
  window.addEventListener("unhandledrejection", log);
  return () => window.removeEventListener("unhandledrejection", log);
}, []);

useEffect(() => {
  function handleKeyboardShortcuts(event: KeyboardEvent) {
    const key = event.key.toLowerCase();
    const modifier = event.ctrlKey || event.metaKey;

    if (!modifier || !event.altKey) return;

    // Dokumen baru: Ctrl + Alt + N
    if (key === "n") {
      event.preventDefault();
      createDocument();
      setActiveMenu(null);
      return;
    }

    // Simpan: Ctrl + Alt + S
    if (key === "s") {
      event.preventDefault();
      saveDocument();
      setActiveMenu(null);
      return;
    }

    // Find and Replace: Ctrl + Alt + H
    if (key === "h") {
      event.preventDefault();
      setFindReplaceOpen(true);
      setActiveMenu(null);
    }
  }

  window.addEventListener("keydown", handleKeyboardShortcuts);

  return () => {
    window.removeEventListener("keydown", handleKeyboardShortcuts);
  };
}, [editor, activeDoc, title, docs]);


  return (
  <div className={`layout ${sidebarCollapsed ? "sidebar-collapsed" : ""} ${isWorkspace ? "workspace-active" : ""}`}>
      <aside
        className={`sidebar ${sidebarOpen ? "open" : ""}`}
        id="sidebar"
      >
        <div className="brand">
          <img src="/assets/naskah-logo&bg.png" alt="Logo NASKAH" />
        </div>

        <p className="nav-label">MENU</p>

        <button
          className={`nav ${activeView === "dashboard" ? "active" : ""}`}
          onClick={() => changeView("dashboard")}
        >
          ⌂　Dashboard
        </button>

        <button
          className={`nav ${activeView === "documents" ? "active" : ""}`}
          onClick={() => changeView("documents")}
        >
          ▤　Dokumen Saya <span>{docs.length}</span>
        </button>

        <button
  className={`nav ${activeView === "workspace" ? "active" : ""}`}
  onClick={openEmptyWorkspace}
>
  ✎　Workspace
</button>

        <button
          className={`nav ${activeView === "assignments" ? "active" : ""}`}
          onClick={() => changeView("assignments")}
        >
          ▣　Tugas
        </button>

        <p className="nav-label">PERSONAL</p>

        <button
          className={`nav ${activeView === "settings" ? "active" : ""}`}
          onClick={() => changeView("settings")}
        >
          ⚙　Pengaturan
        </button>

        <div className="side-bottom">
          <div className="profile">
            <span style={avatarStyle(avatarColor)}>{initial}</span>
            <div>
              <b>{profileName}</b>
              <br />
              <small>{profileEmail}</small>
            </div>
            <button onClick={() => setLogoutDialogOpen(true)} title="Keluar">
              ↪
            </button>
          </div>
        </div>
      </aside>

      <main>
        <header className="topbar">
          <button
            id="menu"
            className="menu"
            title="Buka / Tutup Sidebar"
            onClick={() => {
              if (window.innerWidth <= 760) {
                setSidebarOpen((value) => !value);
              } else if (isWorkspace) {
                setSidebarCollapsed((value) => !value);
              }
            }}
          >
            ☰
          </button>

          <div>
            Ruang Siswa <span>/</span>{" "}
            <b id="crumb">
              {{
                dashboard: "Dashboard",
                documents: "Dokumen Saya",
                workspace: "Workspace dan Nara AI",
                assignments: "Tugas ",
                settings: "Pengaturan",
              }[activeView]}
            </b>
          </div>

          <div className="top-right">
            <span>{today}</span>
            <span className="top-initial" style={avatarStyle(avatarColor)}>{initial}</span>
          </div>
        </header>

        {/* DASHBOARD */}
        <section
          id="view-dashboard"
          className={`view ${activeView === "dashboard" ? "active" : ""}`}
        >
          <div className="heading">
            <div>
              <p className="eyebrow2">✦ KONTROL AKTIVITAS</p>
              <h1>Halo, {profileName.split(/\s+/)[0]}!</h1>
              <p>
                Setiap karya besar dimulai dari satu kalimat. Yuk,
                lanjutkan idemu hari ini.
              </p>
            </div>

            <button className="primary" onClick={createDocument}>
              ＋ Buat Naskah Baru
            </button>
          </div>

          <div className="hero" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 250px", alignItems: "center", gap: "18px", position: "relative", overflow: "visible", background: "transparent", border: "none", boxShadow: "none", padding: "0" }}>
  
  {/* KOTAK MERAH HANYA MEMBUNGKUS TEKS */}
<div
  className="hero-content"
  style={{ maxWidth: "500px", width: "100%", boxSizing: "border-box" }}
>    

<span className="hero-spark s1">✦</span>
<span className="hero-spark s2">✧</span>
<span className="hero-spark s3">✦</span>

<span className="pill">✦ TEMAN MENULISMU</span>
    <h2>
      Ide cemerlangmu layak
      <br />
      <em>jadi karya hebat!</em>
    </h2>
    <p>
      Susun pikiran, rapikan tulisan, dan kembangkan ide
      bersama Nara — asisten menulis yang siap menemanimu.
    </p>
    <button className="hero-button" onClick={createDocument}>
      Mulai menulis bersama Nara　↗
    </button>
  </div>

  {/* MASKOT NARA DI SEBELAH KANAN */}
  <div className="hero-visual">
  <div className="mascot-stage">
    <img
      src="/assets/nara-mascot.png"
      alt="Nara, maskot AI NASKAH"
      className="mascot-float"
    />
  </div>
</div>

</div>


          <div className="stats">
            <article className="stat-card stat-total">
              <span className="stat-icon pink">▤</span>
              <div className="stat-info">
                <small>Total Dokumen</small>
                <strong>{docs.length}</strong>
                <p>naskah tersimpan</p>
              </div>
            </article>

            <article className="stat-card stat-progress">
              <span className="stat-icon yellow">✎</span>
              <div className="stat-info">
                <small>Sedang Dikerjakan</small>
                <strong>
                  {docs.filter((doc) => doc.status !== "completed").length}
                </strong>
                <p>masih berkembang</p>
              </div>
            </article>

            <article className="stat-card stat-done">
              <span className="stat-icon green">✓</span>
              <div className="stat-info">
                <small>Selesai</small>
                <strong>
                  {docs.filter((doc) => doc.status === "completed").length}
                </strong>
                <p>karya dituntaskan</p>
              </div>
            </article>


<article className="stat-card stat-time">
  <span className="stat-icon blue">◷</span>
  <div className="stat-info">
    <small>Waktu Menulis</small>
    <strong>
      {writingSeconds >= 3600
        ? `${Math.floor(writingSeconds / 3600)}`
        : writingSeconds >= 60
          ? `${Math.floor(writingSeconds / 60)}`
          : writingSeconds}
      <span className="stat-unit">
        {writingSeconds >= 3600
          ? " jam"
          : writingSeconds >= 60
            ? " menit"
            : " detik"}
      </span>
    </strong>
    <p>7 hari terakhir</p>
  </div>
</article>

          </div>

            <div className="columns">
              <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Dokumen Terbaru</h2>
                  <p>Tempat ide-ide kamu disimpan.</p>
                </div>
                <button className="circle" onClick={() => changeView("documents")}>
                  →
                </button>
              </div>

              <div id="recentDocs">
                {docs.slice(0, 3).map((doc) => (
                  <div className="doc-row" key={doc.id}>
                    <span className={`doc-icon ${doc.kind || ""}`}>▤</span>
                    <div className="doc-copy">
                      <b>{doc.title}</b>
                      <small>Diperbarui {doc.date}</small>
                    </div>
                    <span className={`status ${doc.status}`}>
                      {statusLabels[doc.status]}
                    </span>
                    <button
                      className="circle"
                      onClick={() => openDocument(doc.id)}
                    >
                      ›
                    </button>
                  </div>
                ))}
              </div>

              <button
                className="wide-button"
                onClick={() => changeView("documents")}
              >
                Buka semua dokumen →
              </button>
            </section>

              <section className="panel nara-tip">
              <span className="tip-label">✦ CATATAN DARI NARA</span>
              <h2>Mulai dari yang sederhana.</h2>
              <p>
                Jangan tunggu kalimat sempurna untuk mulai menulis.
                Tuangkan idemu dulu, lalu kita rapikan bersama.
              </p>
              <blockquote>
                “Setiap cerita besar selalu dimulai dari 
                keberanian untuk menuliskan kata pertama.”
              </blockquote>
              <div className="nara-foot">
                <img src="/assets/nara-mascot nobg.png" alt="" />
                <span>
                  <b>Nara</b>
                  <small>Teman menulismu</small>
                </span>
                <button onClick={openEmptyWorkspace}>Ngobrol ↗</button>
              </div>
            </section>
          </div>
        </section>

        {/* DOKUMEN */}
        <section
          id="view-documents"
          className={`view ${activeView === "documents" ? "active" : ""}`}
        >
          <div className="heading">
            <div>
              <p className="eyebrow2">✦ ARSIP KARYA</p>
              <h1>Dokumen Saya</h1>
              <p>Semua ide dan naskahmu di satu tempat.</p>
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                flexWrap: "wrap",
              }}
            >
              <button className="primary" onClick={createDocument}>
                ＋ Buat Naskah Baru
              </button>

              <button
                type="button"
                className="primary"
                disabled={isImportingDocx}
                onClick={() => docxImportInputRef.current?.click()}
                style={{
                  background: "#fff8f0",
                  color: "#7B1E2B",
                  border: "1px solid #e8d8c8",
                }}
              >
                {isImportingDocx ? "Mengimpor..." : "↑ Upload Dokumen Word"}
              </button>
            </div>
          </div>

          <div className="filters">
            <input
              type="search"
              placeholder="⌕  Cari judul dokumen..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />

            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            >
              <option value="all">Semua status</option>
              <option value="draft">Draft</option>
              <option value="progress">Dikerjakan</option>
              <option value="completed">Selesai</option>
            </select>
          </div>

          <div className="doc-grid" id="allDocs">
            {filteredDocs.length ? (
              filteredDocs.map((doc) => (
                <article
                  className="doc-card clickable-doc"
                  key={doc.id}
                  tabIndex={0}
                  role="button"
                  onClick={() => openDocument(doc.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") openDocument(doc.id);
                  }}
                >
                  
<div className="doc-preview">
  <div className="doc-paper">
    <div
      className="doc-paper-content"
      dangerouslySetInnerHTML={{
        __html: doc.html || "<p></p>" || "<p>Belum ada isi dokumen</p>",
      }}
    />
  </div>
</div>

<div className="doc-options">
    <button
      type="button"
      className="doc-options-trigger"
      title="Opsi dokumen"
      aria-label="Opsi dokumen"
      aria-expanded={openDocMenuId === doc.id}
      onClick={(event) => {
        event.stopPropagation();
        setOpenDocMenuId(
          openDocMenuId === doc.id ? null : doc.id
        );
      }}
    >
      ⋮
    </button>

    {openDocMenuId === doc.id && (
      <div
        className="doc-options-menu"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="delete-option"
          onClick={() => deleteDocument(doc.id)}
        >
          <span>Hapus dokumen</span>
          <small>⌫</small>
        </button>

        <div className="doc-options-divider" />

        <button
          type="button"
          onClick={() => {
            downloadAsPDF(
              doc.html || "<p></p>",
              doc.title
            );
            setOpenDocMenuId(null);
          }}
        >
          <span>Download as PDF</span>
          <small>.pdf</small>
        </button>

        <button
          type="button"
          onClick={() => {
            downloadAsWord(
              doc.html || "<p></p>",
              doc.title
            );
            setOpenDocMenuId(null);
          }}
        >
          <span>Download as Word</span>
          <small>.docx</small>
        </button>
      </div>
    )}
  </div>


                  <div className="doc-card-body">
                    <h3 title={doc.title}>{doc.title}</h3>
                  </div>

                  <div className="card-bottom">
                    <small>{doc.date}</small>
                    <span className={`status ${doc.status}`}>
                      {statusLabels[doc.status]}
                    </span>
                  </div>
                </article>
              ))
            ) : (
              <p className="empty-docs">
                Dokumen tidak ditemukan. Coba kata kunci lain.
              </p>
            )}
          </div>
        </section>

        {/* WORKSPACE */}
<section
  id="view-editor"
  className={`view ${activeView === "workspace" ? "active" : ""}`}
>
{activeAssignment && (
  <div className="assignment-work-banner">
    <div>
      <span>✦ TUGASMU</span>
      <h3>{activeAssignment.title}</h3>
      <p>{activeAssignment.className}</p>
    </div>

    <div className="assignment-work-actions">
      <button
        type="button"
        onClick={() => changeView("assignments")}
      >
        Kembali ke Tugas
      </button>

      <button
        type="button"
        className="primary small"
        onClick={submitAssignment}
        disabled={isSubmittingAssignment}
      >
        {isSubmittingAssignment
          ? "Mengumpulkan..."
          : "Kumpulkan Tugas"}
      </button>
    </div>
  </div>
)}

          <div className="heading">
            <div>
              <p className="eyebrow2">✦ RUANG BERKARYA</p>
              <h1>Workspace</h1>
              <p>
                Tulis dengan tenang. Nara siap membantu saat kamu
                membutuhkannya.
              </p>
            </div>
            <div className="workspace-heading-actions">
  <button
    type="button"
    className="nara-toggle"
    onClick={() => setNaraCollapsed((value) => !value)}
    aria-expanded={!naraCollapsed}
    title={naraCollapsed ? "Tampilkan panel" : "Sembunyikan panel"}
  >
    {naraCollapsed ? "✦ Tampilkan panel" : "Tutup panel"}
  </button>

  <span className="save-state">{saveState}</span>
</div>
          </div>

          <div className={`editor-layout ${naraCollapsed ? "nara-collapsed" : ""}`}>
            <section className="panel editor">
              <div className="editor-header">
              <input
                value={title || ""}
                onChange={(event) => {
                  setTitle(event.target.value);
                  setSaveState("● Perubahan belum disimpan");
                }}
                aria-label="Judul dokumen"
                placeholder="Naskah Tanpa Judul"
              />

                <button className="primary small" onClick={() => saveDocument()} title= "Ctrl + Alt + S">
                  Simpan
                </button>
                
              </div>

<div className="editor-sticky-tools">
  {/* NASKAH MENU BAR */}

<input
  ref={imageInputRef}
  type="file"
  accept="image/png,image/jpeg,image/webp"
  style={{ display: "none" }}
  onChange={handleImageFile}
/>

<input
  ref={docxImportInputRef}
  type="file"
  accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  style={{ display: "none" }}
  onChange={handleDocxImport}
/>

  <div className="naskah-menubar">
    {["File", "Edit", "View", "Insert", "Format", "Tools"].map((menu) => (
      <div className="menubar-item" key={menu}>
        <button
          type="button"
          className={activeMenu === menu ? "menu-open" : ""}
          onClick={() => {
          setActiveMenu(activeMenu === menu ? null : menu);
          setFormatSub(null);
  }}
        >
          {menu}
        </button>

        {activeMenu === menu && (
          <div className="menubar-dropdown">
            {menu === "File" && (
              <>
                <button onClick={() => { createDocument(); setActiveMenu(null); }}>
                  <span>Dokumen baru</span>
                  <small>Ctrl + Alt + N</small>
                </button>
                <button onClick={() => { saveDocument(); setActiveMenu(null); }}>
                  <span>Simpan</span>
                  <small>Ctrl + Alt + S</small>
                </button>
                <button
                  type="button"
                  disabled={isImportingDocx}
                  onClick={() => {
                    setActiveMenu(null);
                    docxImportInputRef.current?.click();
                  }}
                >
                  <span>{isImportingDocx ? "Mengimpor DOCX..." : "Impor dari Word"}</span>
                  <small>.docx</small>
                </button>
                <div className="menu-divider" />
                <button onClick={() => { downloadAsPDF(editor?.getHTML() || "<p></p>", title); setActiveMenu(null); }}>
                  <span>Download as PDF</span>
                  <small>.pdf</small>
                </button>
                <button onClick={() => { downloadAsWord(editor?.getHTML() || "<p></p>", title); setActiveMenu(null); }}>
                  <span>Download as Word</span>
                  <small>.docx</small>
                </button>
                <button onClick={() => { setPageSettingsOpen(true); setActiveMenu(null); }}>
                  <span>Pengaturan halaman</span>
                </button>
              </>
            )}

            {menu === "Edit" && (
              <>
                <button onClick={() => { runCommand("undo"); setActiveMenu(null); }}>
                  <span>Undo</span><small>Ctrl + Z</small>
                </button>
                <button onClick={() => { runCommand("redo"); setActiveMenu(null); }}>
                  <span>Redo</span><small>Ctrl + Y</small>
                </button>
                <div className="menu-divider" />
                <button onClick={() => { setFindReplaceOpen(true); setActiveMenu(null); }}>
                  <span>Find and replace</span>
                  <small>Ctrl + Alt + H</small>
                </button>
              </>
            )}

            {menu === "View" && (
  <>
    {/* ZOOM CONTROL */}
    <div className="zoom-control">
      <button
        type="button"
        title="Zoom out"
        disabled={zoomLevel <= 50}
        onClick={() => changeZoom(zoomLevel - 10)}
      >
        −
      </button>

      <strong>{zoomLevel}%</strong>

      <button
        type="button"
        title="Zoom in"
        disabled={zoomLevel >= 150}
        onClick={() => changeZoom(zoomLevel + 10)}
      >
        +
      </button>
    </div>

    <div className="zoom-presets">
      {[50, 75, 90, 100, 110, 125, 150].map((value) => (
        <button
          key={value}
          type="button"
          className={zoomLevel === value ? "selected" : ""}
          onClick={() => changeZoom(value)}
        >
          {value}%
        </button>
      ))}
    </div>

    <div className="menu-divider" />

    {/* RULER */}
    <button
      type="button"
      onClick={() => {
        setShowRuler((prev) => !prev);
        setActiveMenu(null);
      }}
    >
      <span>
        {showRuler ? "✓ Hide ruler" : "Show ruler"}
      </span>
    </button>

    <div className="menu-divider" />

    {/* FULL SCREEN */}
    <button
      type="button"
      onClick={toggleWorkspaceFullscreen}
    >
      <span>
        {isFullscreen ? "Exit full screen" : "Full screen"}
      </span>

      <small>Esc untuk keluar</small>
    </button>
  </>
)}

                      {menu === "Insert" && (
            <>
              <button
                type="button"
                onClick={() => {
                  setActiveMenu(null);
                  setImageSourceTab("upload");
                  setImagePreview("");
                  setImageUrl("");
                  setImageDialogOpen(true);
                }}
              >
                <span>Image</span>
                <small>Upload atau URL</small>
              </button>

              <div
  className="table-picker"
  onMouseLeave={() =>
    setTablePickerSize({ rows: 0, cols: 0 })
  }
>
  <div className="table-picker-container">
  <button
    type="button"
    className="insert-menu-button"
    onClick={() => setTablePickerOpen((prev) => !prev)}
  >
    <span>Table</span>
    <small>›</small>
  </button>

  {tablePickerOpen && (
    <div className="table-picker-flyout">
      <div className="table-picker-label">
        {tablePickerSize.rows > 0
          ? `${tablePickerSize.cols}×${tablePickerSize.rows} Table`
          : "Select table size"}
      </div>

      <div className="table-picker-grid">
        {Array.from({ length: 8 }, (_, row) => (
          <div className="table-picker-row" key={row}>
            {Array.from({ length: 8 }, (_, col) => (
              <button
                type="button"
                key={col}
                className={
                  row < tablePickerSize.rows &&
                  col < tablePickerSize.cols
                    ? "selected"
                    : ""
                }
                onMouseEnter={() =>
                  setTablePickerSize({
                    rows: row + 1,
                    cols: col + 1,
                  })
                }
                onClick={() => {
                  if (!editor) return;

                  editor.chain().focus().insertTable({
                    rows: row + 1,
                    cols: col + 1,
                    withHeaderRow: true,
                  }).run();

                  setActiveMenu(null);
                  setTablePickerOpen(false);
                  setTablePickerSize({ rows: 0, cols: 0 });
                  setSaveState("● Perubahan belum disimpan");
                  toast(`Tabel ${col + 1}×${row + 1} berhasil dimasukkan!`);
                }}
              />
            ))}
          </div>
        ))}
      </div>

      <div
        style={{
          marginTop: 14,
          paddingTop: 12,
          borderTop: "1px solid #e5ddd6",
          display: "grid",
          gap: 10,
          minWidth: 220,
        }}
      >
        <strong style={{ fontSize: 13 }}>
          Table border
        </strong>

        <label
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            fontSize: 12,
          }}
        >
          Border color

          <input
            type="color"
            value={tableBorderColor}
            onChange={(event) =>
              setTableBorderColor(event.target.value)
            }
          />
        </label>

        <label
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            fontSize: 12,
          }}
        >
          Thickness

          <select
            value={tableBorderWidth}
            onChange={(event) =>
              setTableBorderWidth(event.target.value)
            }
          >
            <option value="1">1 px</option>
            <option value="2">2 px</option>
            <option value="3">3 px</option>
          </select>
        </label>

        <label
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            fontSize: 12,
          }}
        >
          Line style

          <select
            value={tableBorderStyle}
            onChange={(event) =>
              setTableBorderStyle(event.target.value)
            }
          >
            <option value="solid">Solid</option>
            <option value="dashed">Dashed</option>
            <option value="dotted">Dotted</option>
            <option value="double">Double</option>
            <option value="none">None</option>
          </select>
        </label>

        <button
          type="button"
          onClick={applyTableBorders}
          style={{
            padding: "9px 12px",
            border: "none",
            borderRadius: 7,
            background: "#7B1E2B",
            color: "#fff",
            cursor: "pointer",
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          Apply to entire table
        </button>

        <small style={{ color: "#887a78", fontSize: 11 }}>
          Place cursor inside the table before applying.
        </small>
      </div>
    </div>
  )}
</div>
</div>
              <button
  type="button"
  onClick={openLinkDialog}
>
  <span>Link</span>
  <small>Insert atau edit tautan</small>
</button>

              <button
  type="button"
  onClick={() => {
    setActiveMenu(null);
    editor?.chain().focus().insertPageBreak().run();
    setSaveState("● Perubahan belum disimpan");
    toast("Page break berhasil dimasukkan!");
  }}
>
  <span>Page break</span>
  <small>Ctrl + Enter</small>
</button>

              <button
                type="button"
                onClick={() => {
                  setActiveMenu(null);
                  editor?.chain().focus().setHorizontalRule().run();
                }}
              >
                <span>Horizontal line</span>
              </button>
            </>
          )}
            {menu === "Format" && (
  <>
    {/* TEXT */}
    <div className="menu-sub">
      <button type="button" onClick={() => setFormatSub(formatSub === "text" ? null : "text")}>
        <span>Text</span><small>›</small>
      </button>
      {formatSub === "text" && (
        <div className="menu-flyout">
          <button onClick={() => runFormat(() => editor?.chain().focus().toggleBold().run())}>
            <span>{editor?.isActive("bold") ? "✓ " : ""}Bold</span><small>Ctrl + B</small>
          </button>
          <button onClick={() => runFormat(() => editor?.chain().focus().toggleItalic().run())}>
            <span>{editor?.isActive("italic") ? "✓ " : ""}Italic</span><small>Ctrl + I</small>
          </button>
          <button onClick={() => runFormat(() => editor?.chain().focus().toggleUnderline().run())}>
            <span>{editor?.isActive("underline") ? "✓ " : ""}Underline</span><small>Ctrl + U</small>
          </button>
          <button onClick={() => runFormat(() => editor?.chain().focus().toggleStrike().run())}>
            <span>{editor?.isActive("strike") ? "✓ " : ""}Strikethrough</span>
          </button>
          <button onClick={() => runFormat(() => editor?.chain().focus().toggleSuperscript().run())}>
            <span>{editor?.isActive("superscript") ? "✓ " : ""}Superscript</span>
          </button>
          <button onClick={() => runFormat(() => editor?.chain().focus().toggleSubscript().run())}>
            <span>{editor?.isActive("subscript") ? "✓ " : ""}Subscript</span>
          </button>
          <div className="menu-divider" />
          <button onClick={() => runFormat(() => editor?.chain().focus().unsetAllMarks().run())}>
            <span>Clear formatting</span>
          </button>
        </div>
      )}
    </div>

    {/* PARAGRAPH STYLES */}
    <div className="menu-sub">
      <button type="button" onClick={() => setFormatSub(formatSub === "styles" ? null : "styles")}>
        <span>Paragraph styles</span><small>›</small>
      </button>
      {formatSub === "styles" && (
        <div className="menu-flyout">
          <button onClick={() => runFormat(() => editor?.chain().focus().setParagraph().run())}>
            <span>{editor?.isActive("paragraph") ? "✓ " : ""}Normal text</span>
          </button>
          {([1, 2, 3, 4, 5, 6] as const).map((level) => (
            <button
              key={level}
              onClick={() => runFormat(() => editor?.chain().focus().setHeading({ level }).run())}
            >
              <span>{editor?.isActive("heading", { level }) ? "✓ " : ""}Heading {level}</span>
            </button>
          ))}
          <div className="menu-divider" />
          <button onClick={() => runFormat(() => editor?.chain().focus().toggleBlockquote().run())}>
            <span>{editor?.isActive("blockquote") ? "✓ " : ""}Blockquote</span>
          </button>
        </div>
      )}
    </div>

    {/* ALIGN & INDENT */}
    <div className="menu-sub">
      <button type="button" onClick={() => setFormatSub(formatSub === "align" ? null : "align")}>
        <span>Align & indent</span><small>›</small>
      </button>
      {formatSub === "align" && (
        <div className="menu-flyout">
          {([
            ["left", "Rata kiri", "Ctrl + Alt + L"],
            ["center", "Rata tengah", "Ctrl + Alt + E"],
            ["right", "Rata kanan", "Ctrl + Alt + R"],
            ["justify", "Rata kiri-kanan", "Ctrl + Alt + J"],
          ] as const).map(([value, label, shortcut]) => (
            <button
              key={value}
              onClick={() => runFormat(() => editor?.chain().focus().setTextAlign(value).run())}
            >
              <span>{editor?.isActive({ textAlign: value }) ? "✓ " : ""}{label}</span>
              <small>{shortcut}</small>
            </button>
          ))}
          <div className="menu-divider" />
          <button onClick={() => runFormat(() => changeIndent(1))}>
            <span>Tambah indent</span>
          </button>
          <button onClick={() => runFormat(() => changeIndent(-1))}>
            <span>Kurangi indent</span>
          </button>
        </div>
      )}
    </div>

    {/* LINE SPACING */}
    <div className="menu-sub">
      <button type="button" onClick={() => setFormatSub(formatSub === "spacing" ? null : "spacing")}>
        <span>Line spacing</span><small>›</small>
      </button>
      {formatSub === "spacing" && (
        <div className="menu-flyout">
          {["1", "1.15", "1.5", "2", "2.5"].map((value) => (
            <button key={value} onClick={() => runFormat(() => setLineSpacing(value))}>
              <span>
                {editor?.getAttributes("paragraph").lineHeight === value ||
                editor?.getAttributes("heading").lineHeight === value
                  ? "✓ "
                  : ""}
                {value === "1" ? "Single" : value}
              </span>
            </button>
          ))}
          <div className="menu-divider" />
          <button onClick={() => runFormat(() => setLineSpacing(null))}>
            <span>Default</span>
          </button>
        </div>
      )}
    </div>

    {/* COLUMNS */}
    <button onClick={() => { toast("Columns akan dibuat belakangan."); setActiveMenu(null); }}>
      <span>Columns</span>
    </button>
  </>
)}

            {menu === "Tools" && (
              <>
                <button onClick={() => { toast(`${wordCount} kata · ${charCount} karakter`); setActiveMenu(null); }}>
                  <span>Word count</span>
                </button>
                <button onClick={() => { toast("Pemeriksaan ejaan akan diintegrasikan dengan Nara."); setActiveMenu(null); }}>
                  <span>Spelling & grammar</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    ))}
  </div>

  {/* TOOLBAR */}
  <div className="toolbar">
    {/* 1. RIWAYAT */}
    <div className="toolbar-group">
      <button
        type="button"
        title="Undo (Ctrl + Z)"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => runCommand("undo")}
        disabled={!editor?.can().undo()}
      >
        ↶
      </button>
      <button
        type="button"
        title="Redo (Ctrl + Y)"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => runCommand("redo")}
        disabled={!editor?.can().redo()}
      >
        ↷
      </button>
    </div>

    <span className="toolbar-divider" />

    {/* 2. FORMAT KARAKTER */}
    <div className="toolbar-group">
      <button
        type="button"
        className={editor?.isActive("bold") ? "is-active" : ""}
        title="Bold (Ctrl + B)"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor?.chain().focus().toggleBold().run()}
      >
        <b>B</b>
      </button>
      <button
        type="button"
        className={editor?.isActive("italic") ? "is-active" : ""}
        title="Italic (Ctrl + I)"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor?.chain().focus().toggleItalic().run()}
      >
        <i>I</i>
      </button>
      <button
        type="button"
        className={editor?.isActive("underline") ? "is-active" : ""}
        title="Underline (Ctrl + U)"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor?.chain().focus().toggleUnderline().run()}
      >
        <u>U</u>
      </button>
      <button
        type="button"
        className={editor?.isActive("highlight") ? "is-active" : ""}
        title="Highlight"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor?.chain().focus().toggleHighlight({ color: "#fff2a8" }).run()}
      >
        <span style={{ background: "#fff2a8", padding: "1px 4px" }}>H</span>
      </button>
      <button
        type="button"
        className={editor?.isActive("superscript") ? "is-active" : ""}
        title="Superscript"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor?.chain().focus().toggleSuperscript().run()}
      >
        x<sup>2</sup>
      </button>
      <button
        type="button"
        className={editor?.isActive("subscript") ? "is-active" : ""}
        title="Subscript"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor?.chain().focus().toggleSubscript().run()}
      >
        x<sub>2</sub>
      </button>
    </div>

    <span className="toolbar-divider" />

    {/* 3. TIPOGRAFI */}
    <div className="toolbar-group">
      
<select
title="Jenis huruf"
  value={activeFontFamily}
  style={{
    fontFamily: activeFontFamily || "inherit",
  }}
  onChange={(event) => {
    const value = event.target.value;
    if (!value) return;

    editor?.chain().focus().setFontFamily(value).run();
    setActiveFontFamily(value);
  }}
>
  <option value="">Font</option>
  <option value="Agency FB" style={{ fontFamily: "Agency FB" }}>Agency FB</option>
  <option value="Algerian" style={{ fontFamily: "Algerian" }}>ALGERIAN</option>
  <option value="Amiri" style={{ fontFamily: "Amiri" }}>Amiri (العربية)</option>
  <option value="Arial" style={{ fontFamily: "Arial" }}>Arial</option>
  <option value="Arial Black" style={{ fontFamily: "Arial Black" }}>Arial Black</option>
  <option value="Arial Rounded MT Bold" style={{ fontFamily: "Arial Rounded MT Bold" }}>Arial Rounded MT Bold</option>
  <option value="Bahnschrift" style={{ fontFamily: "Bahnschrift" }}>Bahnschrift</option>
  <option value="Bahnschrift Condensed" style={{ fontFamily: "Bahnschrift Condensed" }}>Bahnschrift Condensed</option>
  <option value="Baskerville Old Face" style={{ fontFamily: "Baskerville Old Face" }}>Baskerville Old Face</option>
  <option value="Berlin Sans FB" style={{ fontFamily: "Berlin Sans FB" }}>Berlin Sans FB</option>
  <option value="Blackadder ITC" style={{ fontFamily: "Blackadder ITC" }}>Blackadder ITC</option>
  <option value="Bodoni MT" style={{ fontFamily: "Bodoni MT" }}>Bodoni MT</option>
  <option value="Bookman Old Style" style={{ fontFamily: "Bookman Old Style" }}>Bookman Old Style</option>
  <option value="Bradley Hand ITC" style={{ fontFamily: "Bradley Hand ITC" }}>Bradley Hand ITC</option>
  <option value="Brush Script MT" style={{ fontFamily: "Brush Script MT" }}>Brush Script MT</option>
  <option value="Broadway" style={{ fontFamily: "Broadway" }}>Broadway</option>
  <option value="Cairo" style={{ fontFamily: "Cairo" }}>Cairo (العربية)</option>
  <option value="Century" style={{ fontFamily: "Century" }}>Century</option>
  <option value="Chiller" style={{ fontFamily: "Chiller" }}>Chiller</option>
  <option value="Comic Sans MT" style={{ fontFamily: "Comic Sans MT" }}>Comic Sans MT</option>
  <option value="Comic Sans MS" style={{ fontFamily: "Comic Sans MS" }}>Comic Sans MS</option>
  <option value="Consolas" style={{ fontFamily: "Consolas" }}>Consolas</option>
  <option value="Courier New" style={{ fontFamily: "Courier New" }}>Courier New</option>
  <option value="Georgia" style={{ fontFamily: "Georgia" }}>Georgia</option>
  <option value="Plus Jakarta Sans" style={{ fontFamily: "Plus Jakarta Sans" }}>Plus Jakarta Sans</option>
  <option value="Sora" style={{ fontFamily: "Sora" }}>Sora</option>
  <option value="Tahoma" style={{ fontFamily: "Tahoma" }}>Tahoma</option>
  <option value="Tajawal" style={{ fontFamily: "Tajawal" }}>Tajawal (العربية)</option>
  <option value="Times New Roman" style={{ fontFamily: "Times New Roman" }}>Times New Roman</option>
  <option value="Verdana" style={{ fontFamily: "Verdana" }}>Verdana</option>
  </select>

  
<select
title="Ukuran huruf"
  value={activeFontSize}
  onChange={(event) => {
    const value = event.target.value;

    if (!value) return;

    editor?.chain().focus().setFontSize(value).run();
    setActiveFontSize(value);
  }}
>
  <option value="">Ukuran</option>
  <option value="12px">12</option>
  <option value="14px">14</option>
  <option value="16px">16</option>
  <option value="18px">18</option>
  <option value="20px">20</option>
  <option value="24px">24</option>
  <option value="28px">28</option>
  <option value="36px">36</option>
</select>


      <label className="text-color-control" title="Warna teks">
        <span>A</span>
        <input
          type="color"
          defaultValue="#351f23"
          onChange={(event) => {
            editor?.chain().focus().setColor(event.target.value).run();
          }}
        />
      </label>
    </div>

    <span className="toolbar-divider" />

    {/* 4. STRUKTUR TEKS */}
    <div className="toolbar-group">
      <select
        title="Format teks"
        defaultValue=""
        onChange={(event) => {
          const value = event.target.value;
          if (!value) return;

          if (value === "paragraph") {
            editor?.chain().focus().setParagraph().run();
          } else {
            const level = Number(value) as 1 | 2 | 3 | 4 | 5 | 6;
            editor?.chain().focus().toggleHeading({ level }).run();
          }

          event.target.value = "";
        }}
      >
        <option value="" disabled>Format</option>
        <option value="paragraph">Paragraph</option>
        <option value="1">Heading 1</option>
        <option value="2">Heading 2</option>
        <option value="3">Heading 3</option>
        <option value="4">Heading 4</option>
        <option value="5">Heading 5</option>
        <option value="6">Heading 6</option>
      </select>

      <button
        type="button"
        title="Blockquote"
        className={editor?.isActive("blockquote") ? "is-active" : ""}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor?.chain().focus().toggleBlockquote().run()}
      >
        ❝
      </button>

      <button
        type="button"
        title="Rata kiri (Ctrl + Alt + L)"
        aria-label="Rata kiri"
        className={editor?.isActive({ textAlign: "left" }) ? "is-active" : ""}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor?.chain().focus().setTextAlign("left").run()}
      >
        <svg viewBox="0 0 20 20" width="19" height="19" fill="none">
          <path d="M3 4H17 M3 8H12 M3 12H17 M3 16H10"
            stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>

      <button
        type="button"
        title="Rata tengah (Ctrl + Alt + E)"
        aria-label="Rata tengah"
        className={editor?.isActive({ textAlign: "center" }) ? "is-active" : ""}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor?.chain().focus().setTextAlign("center").run()}
      >
        <svg viewBox="0 0 20 20" width="19" height="19" fill="none">
          <path d="M3 4H17 M6 8H14 M3 12H17 M6 16H14"
            stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>

      <button
        type="button"
        title="Rata kanan (Ctrl + Alt + R)"
        aria-label="Rata kanan"
        className={editor?.isActive({ textAlign: "right" }) ? "is-active" : ""}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor?.chain().focus().setTextAlign("right").run()}
      >
        <svg viewBox="0 0 20 20" width="19" height="19" fill="none">
          <path d="M3 4H17 M8 8H17 M3 12H17 M10 16H17"
            stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>

      <button
        type="button"
        title="Rata kiri-kanan (Ctrl + Alt + J)"
        aria-label="Rata kiri-kanan"
        className={editor?.isActive({ textAlign: "justify" }) ? "is-active" : ""}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor?.chain().focus().setTextAlign("justify").run()}
      >
        <svg viewBox="0 0 20 20" width="19" height="19" fill="none">
          <path d="M3 4H17 M3 8H17 M3 12H17 M3 16H17"
            stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>
    </div>

    <span className="toolbar-divider" />

    {/* 5. DAFTAR */}
    <div className="toolbar-group">
      <button
        type="button"
        title="Bullet list"
        className={editor?.isActive("bulletList") ? "is-active" : ""}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor?.chain().focus().toggleBulletList().run()}
      >
        • List
      </button>
      <button
        type="button"
        title="Numbered list"
        className={editor?.isActive("orderedList") ? "is-active" : ""}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => editor?.chain().focus().toggleOrderedList().run()}
      >
        1. List
      </button>
      <button
        type="button"
        title="Hapus format"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => runCommand("removeFormat")}
      >
        Tx
      </button>
    </div>
  </div>
  {/* ↑ .toolbar ditutup di sini */}

  {/* RULER (sekarang di dalam sticky, di luar page-stage) */}
  {showRuler && (
  <NaskahRuler
  width={rulerPage.width}
  left={rulerPage.left}
  right={rulerPage.right}
  zoom={zoomLevel / 100}
/>
)}
</div>
{/* ↑ .editor-sticky-tools ditutup di sini */}

{editor && isImageSelected() && (
  <div
    ref={imageToolbarRef}
    className="image-format-bar"
    data-selection-version={imageToolbarTick}
    style={{
      position: "fixed",
      top: imageToolbarPosition.top,
      left: imageToolbarPosition.left,
    }}
  >
    <span className="image-format-label">Gambar</span>

    <div className="image-size-presets">
      {[
        { label: "Small", width: 160 },
        { label: "Medium", width: 320 },
        { label: "Large", width: 480 },
        { label: "Extra large", width: 600 },
      ].map((preset) => (
        <button
          key={preset.label}
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => changeImageWidth(preset.width)}
        >
          {preset.label}
        </button>
      ))}
    </div>

    <div className="image-custom-width">
      <label htmlFor="image-custom-width">Width</label>
      <input
        id="image-custom-width"
        type="number"
        min="40"
        max="600"
        value={editor.getAttributes("image").width || 400}
        onChange={(event) => {
          const value = Number(event.target.value);

          if (value >= 40 && value <= 600) {
            changeImageWidth(value);
          }
        }}
      />
      <span>px</span>
    </div>

    <div className="image-align-controls">
      <button
        type="button"
        title="Rata kiri"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => alignImage("left")}
      >
        L
      </button>

      <button
        type="button"
        title="Rata tengah"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => alignImage("center")}
      >
        C
      </button>

      <button
        type="button"
        title="Rata kanan"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => alignImage("right")}
      >
        R
      </button>
    </div>
  </div>
)}

<div
  className="page-stage"
  style={{ zoom: zoomLevel / 100 }}
>
  <EditorContent editor={editor} />
</div>

{/* MASKOT NARA: POSISI SIAGA DAN KUNJUNGAN TEMUAN */}
<button
  type="button"
  className={`nara-inline-mascot ${
    naraReviewPopupOpen ? "is-visiting" : "is-docked"
  }`}
  style={{
    position: "fixed",
    top: naraMascotPosition.top,
    left: naraMascotPosition.left,
    zIndex: 1002,
  }}
  title="Nara"
  aria-label="Buka bantuan pemeriksaan Nara"
  onMouseDown={(event) => event.preventDefault()}
  onClick={() => {
    if (naraReviewItems.length === 0) return;

    const firstFinding = [...naraReviewItems].sort(
      (a, b) => a.from - b.from
    )[0];

    setActiveNaraFindingId(firstFinding.id);
    setNaraReviewPopupOpen(true);
  }}
>
  <img
    src="/assets/nara-inline.png"
    alt="Nara"
  />
</button>

{/* POPUP DETAIL TEMUAN NARA */}
{naraReviewPopupOpen &&
  (() => {
    const activeFinding = naraReviewItems.find(
      (item) => item.id === activeNaraFindingId
    );

    if (!activeFinding) return null;

    return (
      <div
        className="nara-inline-popup"
        style={{
          position: "fixed",
          top: naraPopupPosition.top,
          left: naraPopupPosition.left,
          zIndex: 1003,
        }}
        onMouseDown={(event) => event.preventDefault()}
      >
        <div className="nara-inline-popup-header">
          <div>
            <span className="nara-inline-popup-label">
              {activeFinding.type === "objective"
                ? "KOREKSI NARA"
                : "SARAN NARA"}
            </span>

            <strong>{activeFinding.category}</strong>
          </div>

          <button
            type="button"
            className="nara-inline-popup-close"
            aria-label="Tutup"
            onClick={() => {
              setNaraReviewPopupOpen(false);
              setActiveNaraFindingId(null);
            }}
          >
            ×
          </button>
        </div>

        <div className="nara-inline-popup-body">
          <div className="nara-inline-quote">
            <span>Teks yang diperiksa</span>
            <p>{activeFinding.quote}</p>
          </div>

<div className="nara-inline-explanation">
  <strong>Catatan Nara</strong>
  <p>{activeFinding.suggestion}</p>
</div>

{activeFinding.replacement.trim() && (
  <div className="nara-inline-replacement">
    <span>Usulan perbaikan</span>
    <p>{activeFinding.replacement}</p>
  </div>
)}

          <div className="nara-inline-explanation">
            {activeFinding.explanation}
          </div>

          {activeFinding.alternatives.length > 0 && (
            <div className="nara-inline-alternatives">
              <span>Alternatif lainnya</span>

              {activeFinding.alternatives.map(
                (alternative, index) => (
                  <p key={index}>{alternative}</p>
                )
              )}
            </div>
          )}
        </div>

        <div className="nara-inline-popup-actions">
<button
  type="button"
  className="nara-inline-decline"
  onClick={handleDeclineNaraFinding}
>
  Abaikan
</button>

<button
  type="button"
  className="nara-inline-accept"
  onClick={handleAcceptNaraFinding}
>
  {activeFinding.replacement.trim()
    ? "Terapkan perbaikan"
    : "Mengerti"}
</button>
        </div>

        <div className="nara-inline-popup-navigation">
          {naraReviewItems.map((item, index) => (
            <button
              key={item.id}
              type="button"
              className={
                item.id === activeNaraFindingId
                  ? "active"
                  : ""
              }
              title={`Temuan ${index + 1}`}
              onClick={() => {
                setActiveNaraFindingId(item.id);
              }}
            >
              {index + 1}
            </button>
          ))}
        </div>
      </div>
    );
  })()}

<div className="editor-counts">
  <span>{pageCount} halaman</span>
  <span>{wordCount} kata</span>
  <span>{charCount} karakter</span>
</div>
            </section>

            <aside className="panel nara-assistant">
              <div className="assistant-tabs" role="tablist" aria-label="Panel pendamping workspace">
                <button
                  type="button"
                  role="tab"
                  aria-selected={assistantTab === "nara"}
                  className={assistantTab === "nara" ? "active" : ""}
                  onClick={() => setAssistantTab("nara")}
                >
                  ✦ Nara AI
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={assistantTab === "comments"}
                  className={assistantTab === "comments" ? "active" : ""}
                  onClick={() => setAssistantTab("comments")}
                >
                  Komentar
                  {teacherComments.filter((item) => item.status === "pending").length > 0 && (
                    <span className="assistant-tab-count">
                      {teacherComments.filter((item) => item.status === "pending").length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={assistantTab === "revisions"}
                  className={assistantTab === "revisions" ? "active" : ""}
                  onClick={() => setAssistantTab("revisions")}
                >
                  Revisi
                  {teacherSuggestions.filter((item) => item.status === "pending").length > 0 && (
                    <span className="assistant-tab-count">
                      {teacherSuggestions.filter((item) => item.status === "pending").length}
                    </span>
                  )}
                </button>
              </div>

              <div className="assistant-tab-content">
                {assistantTab === "revisions" && (
                  <div className="assistant-feedback-section">
{/* REVISI DARI GURU */}
  <section
    style={{
      margin: "0 0 22px",
      padding: "20px",
      borderRadius: "16px",
      background: "#fff",
      border: "1px solid #eadbd7",
      boxShadow: "0 4px 16px rgba(80, 20, 30, 0.04)",
    }}
  >
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "12px",
        marginBottom: "16px",
      }}
    >
      <div>
        <h3
          style={{
            margin: "5px 0 0",
            color: "#2b1a1d",
            fontSize: "18px",
            fontWeight: 800,
          }}
        >
          Revisi dari Guru
        </h3>
      </div>

      <span
        style={{
          padding: "6px 11px",
          borderRadius: "20px",
          background: "#f8eeee",
          color: "#7b1e2b",
          fontSize: "12px",
          fontWeight: 700,
        }}
      >
        {teacherSuggestions.filter((item) => item.status === "pending").length} menunggu
      </span>
    </div>

    {loadingSuggestions ? (
  <p style={{ color: "#76666a", fontSize: "13px" }}>
    Memuat revisi guru...
  </p>
) : teacherSuggestions.length === 0 ? (
  <p
    style={{
      margin: 0,
      padding: "18px",
      borderRadius: "10px",
      background: "#fdf8f5",
      color: "#89777a",
      fontSize: "13px",
      textAlign: "center",
    }}
  >
    Belum ada revisi dari guru untuk dokumen ini.
  </p>
) : (
  <div style={{ display: "grid", gap: "12px" }}>
    {teacherSuggestions.map((suggestion) => {
          const payload = suggestion.payload;

          const typeLabel =
            suggestion.suggestion_type === "format"
              ? "Pemformatan"
              : suggestion.suggestion_type === "insert"
                ? "Penambahan teks"
                : suggestion.suggestion_type === "delete"
                  ? "Penghapusan teks"
                  : "Penggantian teks";

          const statusLabel =
            suggestion.status === "accepted"
              ? "Disetujui"
              : suggestion.status === "declined"
                ? "Ditolak"
                : "Menunggu keputusan";

          return (
            <article
              key={suggestion.id}
              style={{
                padding: "15px",
                borderRadius: "12px",
                border: "1px solid #eee2df",
                background: "#fdfbf9",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "10px",
                  flexWrap: "wrap",
                }}
              >
                <strong
                  style={{
                    color: "#4b252b",
                    fontSize: "13px",
                  }}
                >
                  {typeLabel}
                </strong>

                <span
                  style={{
                    fontSize: "11px",
                    fontWeight: 700,
                    color:
                      suggestion.status === "accepted"
                        ? "#287348"
                        : suggestion.status === "declined"
                          ? "#777"
                          : "#9a6822",
                  }}
                >
                  {statusLabel}
                </span>
              </div>

              {(payload.deleted || payload.originalText) && (
                <div style={{ marginTop: "12px" }}>
                  <p
                    style={{
                      margin: "0 0 5px",
                      fontSize: "11px",
                      color: "#89777a",
                      fontWeight: 700,
                    }}
                  >
                    TEKS ASLI
                  </p>

                  <div
                    style={{
                      padding: "10px",
                      borderRadius: "8px",
                      background: "#f7e9e9",
                      color: "#8b3038",
                      fontSize: "13px",
                      whiteSpace: "pre-wrap",
                    }}
                  >
                    {payload.deleted || payload.originalText}
                  </div>
                </div>
              )}

              {payload.inserted && (
                <div style={{ marginTop: "10px" }}>
                  <p
                    style={{
                      margin: "0 0 5px",
                      fontSize: "11px",
                      color: "#89777a",
                      fontWeight: 700,
                    }}
                  >
                    TEKS USULAN GURU
                  </p>

                  <div
                    style={{
                      padding: "10px",
                      borderRadius: "8px",
                      background: "#eaf5ed",
                      color: "#28633b",
                      fontSize: "13px",
                      whiteSpace: "pre-wrap",
                    }}
                  >
                    {payload.inserted}
                  </div>
                </div>
              )}

              {payload.formats?.length > 0 && (
                <div style={{ marginTop: "10px" }}>
                  <p
                    style={{
                      margin: "0 0 5px",
                      fontSize: "11px",
                      color: "#89777a",
                      fontWeight: 700,
                    }}
                  >
                    PERUBAHAN FORMAT
                  </p>

                  {payload.formats.map((format, index) => (
                    <p
                      key={`${suggestion.id}-format-${index}`}
                      style={{
                        margin: "5px 0",
                        color: "#59464a",
                        fontSize: "13px",
                      }}
                    >
                      • {format.kind}: {format.on ? "Aktif" : "Dihapus"}
                      {format.value ? ` (${format.value})` : ""}
                      {format.text ? ` — "${format.text}"` : ""}
                    </p>
                  ))}
                </div>
              )}

              {suggestion.status === "pending" && (
                <div
                  style={{
                    display: "flex",
                    justifyContent: "flex-end",
                    gap: "9px",
                    marginTop: "15px",
                  }}
                >
                  <button
                    type="button"
                    disabled={resolvingSuggestionId !== null}
                    onClick={() =>
                      handleResolveTeacherSuggestion(
                        suggestion,
                        "declined"
                      )
                    }
                    style={{
                      padding: "9px 14px",
                      borderRadius: "8px",
                      border: "1px solid #dfc9c9",
                      background: "#fff",
                      color: "#8b3038",
                      fontWeight: 700,
                      cursor: "pointer",
                      opacity: resolvingSuggestionId ? 0.6 : 1,
                    }}
                  >
                    Tolak
                  </button>

                  <button
                    type="button"
                    disabled={resolvingSuggestionId !== null}
                    onClick={() =>
                      handleResolveTeacherSuggestion(
                        suggestion,
                        "accepted"
                      )
                    }
                    style={{
                      padding: "9px 16px",
                      borderRadius: "8px",
                      border: "none",
                      background: "#7b1e2b",
                      color: "#fff",
                      fontWeight: 700,
                      cursor: "pointer",
                      opacity: resolvingSuggestionId ? 0.6 : 1,
                    }}
                  >
                    {resolvingSuggestionId === suggestion.id
                      ? "Memproses..."
                      : "Setujui"}
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    )}
  </section>
                  </div>
                )}

                {assistantTab === "comments" && (
                  <div className="assistant-feedback-section">
                    <section
  style={{
    margin: "0 0 22px",
    padding: "20px",
    borderRadius: "16px",
    background: "#fff",
    border: "1px solid #eadbd7",
    boxShadow: "0 4px 16px rgba(80, 20, 30, 0.04)",
  }}
>
  <div
    style={{
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      gap: "12px",
      marginBottom: "16px",
    }}
  >
    <div>

      <h3
        style={{
          margin: "-5px 0 0",
          color: "#2b1a1d",
          fontSize: "18px",
          fontWeight: 800,
        }}
      >
        Komentar dari Guru
      </h3>
    </div>

    <span
      style={{
        padding: "6px 11px",
        borderRadius: "20px",
        background: "#f8eeee",
        color: "#7b1e2b",
        fontSize: "12px",
        fontWeight: 700,
      }}
    >
      {teacherComments.filter((item) => item.status === "pending").length} menunggu
    </span>
  </div>

  {loadingTeacherComments ? (
    <p style={{ color: "#76666a", fontSize: "13px" }}>
      Memuat komentar guru...
    </p>
  ) : teacherComments.length === 0 ? (
    <p
      style={{
        margin: 0,
        padding: "18px",
        borderRadius: "10px",
        background: "#fdf8f5",
        color: "#89777a",
        fontSize: "13px",
        textAlign: "center",
      }}
    >
      Belum ada komentar dari guru untuk dokumen ini.
    </p>
  ) : (
    <div style={{ display: "grid", gap: "12px" }}>
      {teacherComments.map((comment) => (
        <article
          key={comment.id}
          style={{
            padding: "15px",
            borderRadius: "12px",
            border: "1px solid #eee2df",
            background: "#fdfbf9",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "10px",
              flexWrap: "wrap",
            }}
          >
            <strong style={{ color: "#4b252b", fontSize: "13px" }}>
              Komentar Guru
            </strong>

            <span
              style={{
                fontSize: "11px",
                fontWeight: 700,
                color:
                  comment.status === "accepted"
                    ? "#287348"
                    : comment.status === "declined"
                      ? "#777"
                      : "#9a6822",
              }}
            >
              {comment.status === "accepted"
                ? "Diterima"
                : comment.status === "declined"
                  ? "Ditolak"
                  : "Menunggu keputusan"}
            </span>
          </div>

          {comment.quote_text && (
            <div style={{ marginTop: "12px" }}>
              <p
                style={{
                  margin: "0 0 5px",
                  fontSize: "11px",
                  color: "#89777a",
                  fontWeight: 700,
                }}
              >
                BAGIAN YANG DIKOMENTARI
              </p>

              <blockquote
                style={{
                  margin: 0,
                  padding: "10px",
                  borderLeft: "3px solid #a62639",
                  borderRadius: "5px",
                  background: "#f7e9e9",
                  color: "#8b3038",
                  fontSize: "13px",
                  whiteSpace: "pre-wrap",
                }}
              >
                “{comment.quote_text}”
              </blockquote>
            </div>
          )}

          <div style={{ marginTop: "12px" }}>
            <p
              style={{
                margin: "0 0 5px",
                fontSize: "11px",
                color: "#89777a",
                fontWeight: 700,
              }}
            >
              PESAN GURU
            </p>

            <p
              style={{
                margin: 0,
                padding: "11px",
                borderRadius: "8px",
                background: "#fff",
                color: "#49373b",
                fontSize: "13px",
                lineHeight: 1.7,
                whiteSpace: "pre-wrap",
              }}
            >
              {comment.content}
            </p>
          </div>

          <small
            style={{
              display: "block",
              marginTop: "10px",
              color: "#968589",
              fontSize: "11px",
            }}
          >
            {new Intl.DateTimeFormat("id-ID", {
              day: "numeric",
              month: "long",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            }).format(new Date(comment.created_at))}
          </small>

          {comment.status === "pending" && (
            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: "9px",
                marginTop: "15px",
              }}
            >
              <button
                type="button"
                disabled={resolvingCommentId !== null}
                onClick={() =>
                  handleResolveTeacherComment(comment, "declined")
                }
                style={{
                  padding: "9px 14px",
                  borderRadius: "8px",
                  border: "1px solid #dfc9c9",
                  background: "#fff",
                  color: "#8b3038",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Tolak
              </button>

              <button
                type="button"
                disabled={resolvingCommentId !== null}
                onClick={() =>
                  handleResolveTeacherComment(comment, "accepted")
                }
                style={{
                  padding: "9px 16px",
                  borderRadius: "8px",
                  border: "none",
                  background: "#7b1e2b",
                  color: "#fff",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {resolvingCommentId === comment.id
                  ? "Memproses..."
                  : "Terima"}
              </button>
            </div>
          )}
        </article>
      ))}
    </div>
  )}
</section>
                  </div>
                )}

                {assistantTab === "nara" && (
                  <div className="assistant-nara-content">
              <div className="assistant-heading">
                <img src="/assets/nara-mascot nobg.png" alt="Nara" />
                <div>
                  <strong>Nara</strong>
                  <small>● Teman menulismu</small>
                </div>
              </div>

              {introVisible && (
                <div className="assistant-message">
                  <span className="tip-label">✦ TEMAN MENULIS AI</span>
                  <h2>Halo, {firstName}!</h2>
                  <p>
                    Aku bisa bantu menyusun ide, memperjelas kalimat,
                    atau membuat kerangka tulisan.
                  </p>
                </div>
              )}

<div
  className="nara-messages"
  aria-live="polite"
  ref={naraMessagesRef}
>
{messages.map((message, index) => {
  const relatedPrompt = messages
    .slice(0, index)
    .reverse()
    .find((item) => item.who === "user")?.text;

  const isLatestNara =
    message.who === "nara" &&
    index === messages.length - 1 &&
    message.text.trim().length > 0;

  return (
    <div className={`nara-message-group ${message.who}`} key={index}>
      <div className={`bubble ${message.who}`}>
        {message.who === "nara" ? (
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            rehypePlugins={[rehypeSanitize]}
          >
            {message.text}
          </ReactMarkdown>
        ) : (
          message.text
        )}
      </div>

      {message.who === "nara" && message.text.trim() && (
        <>
          <div className="nara-message-actions">
            <button
              type="button"
              title="Salin jawaban"
              onClick={() => copyNaraMessage(message.text)}
            >
              <span>▢</span> Salin
            </button>

            <button
              type="button"
              title="Buat ulang jawaban"
              disabled={isSending || !relatedPrompt}
              onClick={() =>
                regenerateNaraMessage(relatedPrompt || "")
              }
            >
              <span>↻</span> Buat ulang
            </button>

            <button
              type="button"
              title="Membantu"
              className={
                messageFeedback[index] === "helpful" ? "selected" : ""
              }
              onClick={() => rateNaraMessage(index, "helpful")}
            >
              👍
            </button>

            <button
              type="button"
              title="Kurang membantu"
              className={
                messageFeedback[index] === "not-helpful"
                  ? "selected"
                  : ""
              }
              onClick={() => rateNaraMessage(index, "not-helpful")}
            >
              👎
            </button>
          </div>

          {isLatestNara && (
            <div className="nara-followups">
              <small>✦ LANJUTKAN DENGAN NARA</small>

              {getNaraFollowUps(message.text).map((prompt) => (
                <button
                  type="button"
                  key={prompt}
                  disabled={isSending}
                  onClick={() => sendMessage(prompt)}
                >
                  {prompt}
                  <span>→</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
})}

  {isSending &&
    (
      !messages.length ||
      messages[messages.length - 1].who !== "nara" ||
      !messages[messages.length - 1].text.trim()
    ) && (
      <div
        className="bubble nara typing-indicator"
        role="status"
        aria-label="Nara sedang menyusun jawaban"
      >
        <span />
        <span />
        <span />
      </div>
    )}
</div>

{messages.length === 0 && (
  <div className="assistant-actions">
    {[
      "Bantu aku membuat kerangka tulisan",
      "Bantu aku mencari ide tulisan",
      "Bantu aku memperbaiki tulisan",
    ].map((prompt) => (
      <button
        key={prompt}
        onClick={() => sendMessage(prompt)}
      >
        {prompt.includes("kerangka")
          ? "Buat kerangka"
          : prompt.includes("ide")
            ? "Cari ide"
            : "Perbaiki tulisan"}
      </button>
    ))}
  </div>
)}

              <form
                className="assistant-input"
                onSubmit={(event) => {
                  event.preventDefault();
                  sendMessage(chatInput);
                }}
              >
                <input
                  value={chatInput}
                  onChange={(event) => setChatInput(event.target.value)}
                  placeholder="Tanya Nara..."
                  aria-label="Pesan untuk Nara"
                  autoComplete="off"
                />
                <button
                  type="submit"
                  aria-label="Kirim pesan"
                  disabled={isSending || !chatInput.trim()}
                >
                  {isSending ? "…" : "↑"}
                </button>
              </form>

              <button
                className="clear-chat"
                onClick={() => {
                  setMessages([]);
                  setIntroVisible(true);
                  toast("Percakapan dibersihkan sementara.");
                }}
              >
                Bersihkan percakapan
              </button>

              <small className="assistant-note">
                Nara AI · Asisten penulisan NASKAH
              </small>
 
                  </div>
                )}
              </div>
            </aside>
          </div>
        </section>

        {/* TUGAS DARI GURU */}
<section
  id="view-assignments"
  className={`view ${activeView === "assignments" ? "active" : ""}`}
>
  <div className="heading">
    <div>
      <p className="eyebrow2">✦ RUANG BIMBINGAN</p>
      <h1>Tugas</h1>
      <p>Pantau tugas, instruksi, dan tenggat waktu dari Pembimbingmu.</p>
    </div>

<button
  type="button"
  className="primary"
  onClick={() => setJoinClassOpen(true)}
>
  + Gabung Kelas
</button>

  </div>

  {/* RINGKASAN TUGAS */}

<div className="stats assignment-stats">
  <article className="stat-card stat-total">
    <span className="stat-icon pink">▤</span>
    <div className="stat-info">
      <small>Total Tugas</small>
      <strong>{totalAssignments}</strong>
      <p>tugas diberikan guru</p>
    </div>
  </article>

  <article className="stat-card stat-progress">
    <span className="stat-icon yellow">✎</span>
    <div className="stat-info">
      <small>Belum Dikerjakan</small>
      <strong>{pendingAssignments}</strong>
      <p>menunggu dikerjakan</p>
    </div>
  </article>

  <article className="stat-card stat-progress">
    <span className="stat-icon blue">◷</span>
    <div className="stat-info">
      <small>Sedang Dikerjakan</small>
      <strong>{inProgressAssignments}</strong>
      <p>masih dalam proses</p>
    </div>
  </article>

  <article className="stat-card stat-done">
    <span className="stat-icon green">✓</span>
    <div className="stat-info">
      <small>Selesai</small>
      <strong>{completedAssignments}</strong>
      <p>tugas dituntaskan</p>
    </div>
  </article>
</div>

  {/* DAFTAR TUGAS */}
  <section className="assignment-panel">

    <div className="assignment-filters">
{[
  {
    id: "all",
    label: `Semua (${studentAssignments.length})`,
  },
  {
    id: "active",
    label: `Aktif (${
      studentAssignments.filter(
        (item) =>
          !isAssignmentOverdue(item) &&
          !["submitted", "reviewed"].includes(item.status)
      ).length
    })`,
  },
  {
    id: "late",
    label: `Lewat tenggat (${
      studentAssignments.filter(isAssignmentOverdue).length
    })`,
  },
  {
    id: "submitted",
    label: `Dikumpulkan (${
      studentAssignments.filter(
        (item) =>
          item.status === "submitted" ||
          item.status === "reviewed"
      ).length
    })`,
  },
].map((item) => (
  <button
    key={item.id}
    type="button"
    className={assignmentFilter === item.id ? "active" : ""}
    onClick={() => setAssignmentFilter(item.id)}
  >
    {item.label}
  </button>
))}
    </div>

    {isLoadingAssignments ? (
  <div className="assignment-empty">
    <div className="assignment-empty-icon">✦</div>
    <h3>Memuat tugas...</h3>
    <p>Sedang mengambil tugas dari kelasmu.</p>
  </div>
) : studentAssignments.length === 0 ? (
  <div className="assignment-empty">
    <div className="assignment-empty-icon">✦</div>
    <h3>Belum ada tugas</h3>
    <p>
      Tugas akan muncul di sini setelah kamu
      bergabung dengan kelas.
    </p>
  </div>
) : (
<div className="assignment-list">
  {studentAssignments
    .filter((item) => {
      const overdue = isAssignmentOverdue(item);
      const completed =
        item.status === "submitted" ||
        item.status === "reviewed";

      if (assignmentFilter === "active") {
        return !overdue && !completed;
      }

      if (assignmentFilter === "late") {
        return overdue;
      }

      if (assignmentFilter === "submitted") {
        return completed;
      }

      return true;
    })
    .map((item) => {
      const overdue = isAssignmentOverdue(item);
      const completed =
        item.status === "submitted" ||
        item.status === "reviewed";

      const statusLabel = overdue
        ? "Lewat Tenggat"
        : item.status === "submitted"
          ? "Menunggu Pemeriksaan"
          : item.status === "reviewed"
            ? "Selesai Dikumpulkan"
            : item.status === "in_progress"
              ? "Sedang Dikerjakan"
              : "Belum Dikerjakan";

      const dueLabel = item.dueDate
        ? new Date(
            `${item.dueDate.slice(0, 10)}T00:00:00`
          ).toLocaleDateString("id-ID", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })
        : "Belum ditentukan";

      return (
        <article
          className={`assignment-card ${
            overdue
              ? "is-overdue"
              : completed
                ? "is-completed"
                : "is-active"
          }`}
          key={item.id}
        >
          <div className="assignment-card-icon">
            ▣
          </div>

          <div className="assignment-card-content">
            <div className="assignment-card-badges">
              <span className="assignment-class">
                {item.className}
              </span>

              <span
                className={`assignment-status ${
                  overdue
                    ? "overdue"
                    : completed
                      ? "completed"
                      : "active"
                }`}
              >
                {statusLabel}
              </span>
            </div>

            <h3>{item.title}</h3>

            <p>
              {item.instructions ||
                "Tidak ada instruksi tambahan."}
            </p>

            <div className="assignment-card-footer">
              <small>
                <span>◷</span>
                Tenggat {dueLabel}
              </small>

              <button
                type="button"
                className="assignment-work-button"
                onClick={() => startAssignment(item)}
              >
                {item.status === "in_progress"
                  ? "Lanjutkan"
                  : completed
                    ? "Lihat Naskah"
                    : "Kerjakan Tugas"}

                <span>→</span>
              </button>
            </div>
          </div>
        </article>
      );
    })}
</div>
)}
  </section>
</section>

{joinClassOpen && (
  <div
    className="join-class-modal-overlay"
    onClick={() => setJoinClassOpen(false)}
  >
    <div
      className="join-class-modal"
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        className="modal-close"
        onClick={() => setJoinClassOpen(false)}
      >
        ×
      </button>

      <p className="eyebrow2">✦ RUANG PEMBIMBINGAN</p>
      <h2>Gabung Kelas</h2>
      <p>Masukkan kode kelas yang diberikan oleh gurumu.</p>

      <form onSubmit={handleJoinClass}>
        <input
          type="text"
          value={joinClassCode}
          onChange={(event) =>
            setJoinClassCode(event.target.value.toUpperCase())
          }
          placeholder="Contoh: NSK-A7K2"
          autoComplete="off"
          required
        />

        <button type="submit" className="primary" disabled={isJoiningClass}>
          {isJoiningClass ? "Menggabungkan..." : "Gabung Kelas"}
        </button>
      </form>
    </div>
  </div>
)}

{/* PENGATURAN */}
<section
  id="view-settings"
  className={`view ${activeView === "settings" ? "active" : ""}`}
>
  <div className="heading">
    <div>
      <p className="eyebrow2">✦ PERSONAL</p>
      <h1>Pengaturan Akun</h1>
      <p>Kelola informasi dan preferensi akun NASKAH-mu.</p>
    </div>
  </div>

  <div className="cute-settings">

    {/* HERO */}
    <section className="cute-hero">
      <span className="cute-spark s1">✦</span>
      <span className="cute-spark s2">✧</span>
      <span className="cute-spark s3">✦</span>

      <div className="cute-avatar-wrap">
  <div className="cute-avatar" style={avatarStyle(avatarColor)}>
    {initial}
  </div>
  <span className="cute-avatar-badge">♡</span>
</div>

      <div className="cute-hero-text">
        <span className="cute-sticker">✦ ANGGOTA NASKAH</span>
        <h2>Halo, {firstName}!</h2>
        <p className="cute-bio">
          {profileBio || "Menulis dan berkarya bersama NASKAH."}
        </p>
        <span className="cute-email">✉ {profileEmail}</span>
      </div>

      <img
        className="cute-mascot"
        src="/assets/nara_hi_murid.png"
        alt=""
      />
    </section>
    <div className="cute-grid">

      {/* PROFIL */}
      <section className="cute-card">
        <div className="cute-card-head">
          <span className="cute-card-icon">♙</span>
          <div>
            <h3>Profil kamu</h3>
            <p>Tuliskan sedikit tentang dirimu.</p>
          </div>
        </div>

        {!isEditingProfile ? (
          <div className="cute-profile-view">
            <div className="cute-detail">
              <span>Nama tampilan</span>
              <strong>{profileName}</strong>
            </div>

            <div className="cute-detail">
              <span>Kalimat personal</span>
              <strong>{profileBio}</strong>
            </div>

            <div className="cute-detail">
              <span>Alamat email</span>
              <strong>{profileEmail}</strong>
            </div>

            <button
              type="button"
              className="cute-btn soft"
              onClick={() => setIsEditingProfile(true)}
            >
              ✎ Edit profil
            </button>
          </div>
        ) : (
          <div className="cute-profile-edit">
            <div className="cute-field">
              <label htmlFor="nameInput">Nama tampilan</label>
              <input
                id="nameInput"
                type="text"
                value={settingsName}
                maxLength={40}
                placeholder="Masukkan nama tampilan"
                onChange={(event) => setSettingsName(event.target.value)}
              />
              <small>{settingsName.length}/40</small>
            </div>

            <div className="cute-field">
              <label htmlFor="bioInput">Kalimat personal</label>
              <input
                id="bioInput"
                type="text"
                value={settingsBio}
                maxLength={90}
                placeholder="Contoh: Suka menulis cerita sebelum tidur"
                onChange={(event) => setSettingsBio(event.target.value)}
              />
              <small>{settingsBio.length}/90</small>
            </div>

            <div className="cute-field">
              <label htmlFor="emailInput">Alamat email</label>
              <input id="emailInput" type="email" value={profileEmail} readOnly />
              <small>Email berasal dari akun yang sedang masuk.</small>
            </div>

            <div className="cute-actions">
              <button
                type="button"
                className="cute-btn ghost"
                disabled={isSavingSettings}
                onClick={() => {
                  setSettingsName(profileName);
                  setSettingsBio(profileBio);
                  setIsEditingProfile(false);
                }}
              >
                Batal
              </button>

              <button
                type="button"
                className="cute-btn solid"
                disabled={isSavingSettings}
                onClick={saveProfile}
              >
                {isSavingSettings ? "Menyimpan..." : "Simpan profil"}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* KOLOM KANAN */}
      <div className="cute-side">

        <section className="cute-card">
          <div className="cute-card-head">
            <span className="cute-card-icon">✿</span>
            <div>
              <h3>Warna profil</h3>
              <p>Pilih warna favoritmu.</p>
            </div>
          </div>

          <div className="cute-swatches">
  {avatarPalette.map((hex) => (
    <button
      key={hex}
      type="button"
      title={hex}
      aria-label={`Warna ${hex}`}
      className={`cute-swatch ${
        avatarColor.toLowerCase() === hex ? "selected" : ""
      }`}
      style={{ background: hex }}
      onClick={() => pickAvatarColor(hex)}
    />
  ))}

  <label className="cute-swatch custom" title="Pilih warna sendiri">
    <span>＋</span>
    <input
      type="color"
      value={avatarColor}
      onChange={(event) => pickAvatarColor(event.target.value)}
    />
  </label>
</div>
        </section>

        <section className="cute-card">
          <div className="cute-card-head">
            <span className="cute-card-icon">✦</span>
            <div>
              <h3>Tentang akun</h3>
              <p>Informasi akun NASKAH-mu.</p>
            </div>
          </div>

          <div className="cute-info-row">
            <span>Status akun</span>
            <b className="cute-online"><i /> Aktif</b>
          </div>

          <div className="cute-info-row">
            <span>Platform</span>
            <b>NASKAH</b>
          </div>

          <p className="cute-note">
            ⓘ Pengaturan keamanan dan preferensi lainnya akan hadir di tahap berikutnya.
          </p>
        </section>

      </div>
    </div>
  </div>
</section>
      </main>

{findReplaceOpen && (
  <div
    className="find-replace-overlay"
    onClick={() => setFindReplaceOpen(false)}
  >
    <div
      className="find-replace-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="find-replace-title"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="find-replace-header">
        <div>
          <span>✦ EDIT DOCUMENT</span>
          <h2 id="find-replace-title">Find and Replace</h2>
          <p>Temukan dan ubah teks dalam dokumenmu.</p>
        </div>

        <button
          type="button"
          onClick={() => setFindReplaceOpen(false)}
          aria-label="Tutup"
        >
          ×
        </button>
      </div>

      <div className="find-replace-body">
        <label htmlFor="find-text">Cari teks</label>

        <input
          id="find-text"
          type="text"
          placeholder="Ketik kata atau kalimat..."
          value={findText}
          onChange={(event) => {
            setFindText(event.target.value);
            setFindMatches([]);
            setCurrentMatch(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") searchInDocument();
          }}
        />

        <div className="find-result-navigation">
          <span>
            {findMatches.length > 0
              ? `${currentMatch + 1} dari ${findMatches.length} hasil`
              : "Belum ada hasil pencarian"}
          </span>

          <div>
            <button
              type="button"
              title="Hasil sebelumnya"
              disabled={findMatches.length === 0}
              onClick={() => navigateFindMatch(-1)}
            >
              ↑
            </button>

            <button
              type="button"
              title="Hasil berikutnya"
              disabled={findMatches.length === 0}
              onClick={() => navigateFindMatch(1)}
            >
              ↓
            </button>
          </div>
        </div>

        <button
          type="button"
          className="find-search-button"
          onClick={searchInDocument}
        >
          Cari dalam dokumen
        </button>

        <div className="find-replace-divider" />

        <label htmlFor="replace-text">Ganti dengan</label>

        <input
          id="replace-text"
          type="text"
          placeholder="Masukkan teks pengganti..."
          value={replaceText}
          onChange={(event) => setReplaceText(event.target.value)}
        />
      </div>

      <div className="find-replace-footer">
        <button
          type="button"
          className="find-cancel-button"
          onClick={() => setFindReplaceOpen(false)}
        >
          Tutup
        </button>

        <button
          type="button"
          className="find-one-button"
          disabled={findMatches.length === 0}
          onClick={replaceCurrentMatch}
        >
          Replace
        </button>

        <button
          type="button"
          className="find-all-button"
          disabled={findMatches.length === 0}
          onClick={replaceAllMatches}
        >
          Replace all
        </button>
      </div>
    </div>
  </div>
)}

{linkDialogOpen && (
  <div
    className="image-dialog-backdrop"
    onClick={() => setLinkDialogOpen(false)}
  >
    <div
      className="image-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="link-dialog-title"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="image-dialog-header">
        <div>
          <h2 id="link-dialog-title">
            {linkEditing ? "Edit link" : "Insert link"}
          </h2>
          <p>Tambahkan tautan ke dalam naskahmu.</p>
        </div>

        <button
          type="button"
          onClick={() => setLinkDialogOpen(false)}
          aria-label="Tutup dialog"
        >
          ×
        </button>
      </div>

      <div className="image-url-area">
        {!linkEditing && linkSelection.from === linkSelection.to && (
          <>
            <label htmlFor="link-text-input">
              Teks yang ditampilkan
            </label>

            <input
              id="link-text-input"
              type="text"
              placeholder="Contoh: Baca selengkapnya"
              value={linkText}
              onChange={(event) => setLinkText(event.target.value)}
            />
          </>
        )}

        {!linkEditing && linkSelection.from !== linkSelection.to && (
          <p>
            Teks yang dipilih akan dijadikan tautan.
          </p>
        )}

        <label htmlFor="link-url-input">URL tautan</label>

        <input
          id="link-url-input"
          type="url"
          placeholder="https://example.com"
          value={linkUrl}
          onChange={(event) => setLinkUrl(event.target.value)}
        />
      </div>

      <div className="image-dialog-footer">
        {linkEditing && (
          <button
            type="button"
            className="image-cancel"
            onClick={removeLink}
          >
            Hapus link
          </button>
        )}

        <button
          type="button"
          className="image-cancel"
          onClick={() => setLinkDialogOpen(false)}
        >
          Batal
        </button>

        <button
          type="button"
          className="image-insert"
          disabled={
            !linkUrl.trim() ||
            (!linkEditing &&
              linkSelection.from === linkSelection.to &&
              !linkText.trim())
          }
          onClick={applyLink}
        >
          {linkEditing ? "Simpan perubahan" : "Insert"}
        </button>
      </div>
    </div>
  </div>
)}

{pageSettingsOpen && (
  <div
    className="page-settings-overlay"
    onClick={() => setPageSettingsOpen(false)}
  >
    <div
      className="page-settings-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="page-settings-title"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="page-settings-header">
        <div>
          <span className="page-settings-eyebrow">✦ PAGE LAYOUT</span>
          <h2 id="page-settings-title">Pengaturan Halaman</h2>
          <p>Atur ukuran kertas dan ruang tulisan dokumenmu.</p>
        </div>

        <button
          type="button"
          className="page-settings-close"
          onClick={() => setPageSettingsOpen(false)}
          aria-label="Tutup pengaturan"
        >
          ×
        </button>
      </div>

      <div className="page-settings-body">
        <div className="page-setting-field">
          <label htmlFor="pageSize">Ukuran kertas</label>

          <select
            id="pageSize"
            value={pageSize}
            onChange={(event) => setPageSize(event.target.value)}
          >
            <option value="A4">A4</option>
            <option value="A3">A3</option>
            <option value="A5">A5</option>
            <option value="Letter">Letter</option>
            <option value="Legal">Legal</option>
            <option value="Tabloid">Tabloid</option>
          </select>
        </div>

        <div className="page-setting-field">
          <label>Orientasi halaman</label>

          <div className="page-orientation-options">
            <button
              type="button"
              className={pageOrientation === "portrait" ? "selected" : ""}
              onClick={() => setPageOrientation("portrait")}
            >
              <span className="orientation-icon portrait-icon" />
              <span>
                <b>Portrait</b>
                <small>Vertikal</small>
              </span>
            </button>

            <button
              type="button"
              className={pageOrientation === "landscape" ? "selected" : ""}
              onClick={() => setPageOrientation("landscape")}
            >
              <span className="orientation-icon landscape-icon" />
              <span>
                <b>Landscape</b>
                <small>Horizontal</small>
              </span>
            </button>
          </div>
        </div>

        <div className="page-setting-field">
          <label>Margin halaman</label>

          <div className="page-margin-grid">
            {(
              [
                ["top", "Atas"],
                ["right", "Kanan"],
                ["bottom", "Bawah"],
                ["left", "Kiri"],
              ] as const
            ).map(([key, label]) => (
              <div className="page-margin-input" key={key}>
                <label htmlFor={`margin-${key}`}>{label}</label>

                <div>
                  <input
                    id={`margin-${key}`}
                    type="number"
                    min="0"
                    max="5"
                    step="0.1"
                    value={pageMargins[key]}
                    onChange={(event) =>
                      setPageMargins((previous) => ({
                        ...previous,
                        [key]: event.target.value,
                      }))
                    }
                  />
                  <span>cm</span>
                </div>
              </div>
            ))}
          </div>
        </div>

  <div className="page-settings-note">
    <span>ⓘ</span>
    Perubahan akan diterapkan pada seluruh halaman dokumen.
  </div>
)
      </div>

      <div className="page-settings-footer">
        <button
          type="button"
          className="page-settings-cancel"
          onClick={() => setPageSettingsOpen(false)}
        >
          Batal
        </button>

        <button
          type="button"
          className="page-settings-apply"
          onClick={applyPageSettings}
        >
          Terapkan Pengaturan
        </button>
      </div>
    </div>
  </div>
)}

        {imageDialogOpen && (
          <div className="image-dialog-backdrop">
            <div
              className="image-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="image-dialog-title"
            >
              <div className="image-dialog-header">
                <div>
                  <h2 id="image-dialog-title">Insert image</h2>
                  <p>Tambahkan gambar ke dalam naskahmu.</p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setImageDialogOpen(false);
                    setImagePreview("");
                    setImageUrl("");
                  }}
                  aria-label="Tutup dialog"
                >
                  ×
                </button>
              </div>

              <div className="image-dialog-tabs">
                <button
                  type="button"
                  className={imageSourceTab === "upload" ? "active" : ""}
                  onClick={() => {
                    setImageSourceTab("upload");
                    setImagePreview("");
                  }}
                >
                  Upload
                </button>

                <button
                  type="button"
                  className={imageSourceTab === "url" ? "active" : ""}
                  onClick={() => {
                    setImageSourceTab("url");
                    setImagePreview("");
                  }}
                >
                  By URL
                </button>
              </div>

              {imageSourceTab === "upload" ? (
                <div className="image-upload-area">
                  <div className="image-upload-icon">＋</div>
                  <strong>Pilih gambar dari perangkat</strong>
                  <p>PNG, JPG, atau WEBP · Maksimal 5 MB</p>

                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                  >
                    Choose image
                  </button>
                </div>
              ) : (
                <div className="image-url-area">
                  <label htmlFor="image-url-input">Image URL</label>

                  <input
                    id="image-url-input"
                    type="url"
                    placeholder="https://example.com/image.jpg"
                    value={imageUrl}
                    onChange={(event) => {
                      setImageUrl(event.target.value);
                      setImagePreview("");
                    }}
                  />

                  <button
                    type="button"
                    onClick={insertImageFromUrl}
                  >
                    Preview image
                  </button>
                </div>
              )}

              {imagePreview && (
                <div className="image-preview-area">
                  <span>Preview</span>

                  <div>
                    <img
                      src={imagePreview}
                      alt="Preview gambar yang akan dimasukkan"
                      onError={() => {
                        setImagePreview("");
                        toast("Gambar tidak dapat dimuat. Periksa URL-nya.");
                      }}
                    />
                  </div>
                </div>
              )}

              <div className="image-dialog-footer">
                <button
                  type="button"
                  className="image-cancel"
                  onClick={() => {
                    setImageDialogOpen(false);
                    setImagePreview("");
                    setImageUrl("");
                  }}
                >
                  Cancel
                </button>

                <button
                  type="button"
                  className="image-insert"
                  disabled={!imagePreview}
                  onClick={insertImageToEditor}
                >
                  Insert
                </button>
              </div>
            </div>
          </div>
        )}

        {logoutDialogOpen && (
  <div
    className="image-dialog-backdrop"
    onClick={() => !isLoggingOut && setLogoutDialogOpen(false)}
  >
    <div
      className="image-dialog logout-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="logout-dialog-title"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="image-dialog-header">
        <div>
          <h2 id="logout-dialog-title">Keluar dari NASKAH?</h2>
          <p>Kamu akan kembali ke halaman login.</p>
        </div>

        <button
          type="button"
          aria-label="Tutup dialog"
          disabled={isLoggingOut}
          onClick={() => setLogoutDialogOpen(false)}
        >
          ×
        </button>
      </div>

      <div className="logout-account">
        <span className="logout-avatar" style={avatarStyle(avatarColor)}>
          {initial}
        </span>
        <div>
          <strong>{profileName}</strong>
          <small>{profileEmail}</small>
        </div>
      </div>

      <p className="logout-note">
        ⓘ  Naskah yang belum disimpan tidak akan ikut tersimpan.
        Simpan dulu sebelum keluar ya.
      </p>

      <div className="image-dialog-footer">
        <button
          type="button"
          className="image-cancel"
          disabled={isLoggingOut}
          onClick={() => setLogoutDialogOpen(false)}
        >
          Batal
        </button>

        <button
          type="button"
          className="image-insert"
          disabled={isLoggingOut}
          onClick={logout}
        >
          {isLoggingOut ? "Keluar..." : "Keluar"}
        </button>
      </div>
    </div>
  </div>
)}

      {toastMessage && (
        <div className="toast show" role="status">
          {toastMessage}
        </div>
      )}

      {sidebarOpen && (
        <button
          className="sidebar-backdrop"
          aria-label="Tutup navigasi"
          onClick={() => setSidebarOpen(false)}
        />
      )}
    </div>
  );
}