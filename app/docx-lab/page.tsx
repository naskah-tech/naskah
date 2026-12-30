
"use client";

import { useEffect, useState } from "react";
import { Extension, Node } from "@tiptap/core";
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

import { NaskahTableBorders } from "../lib/naskah-extensions";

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

const NaskahPageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,

  parseHTML() {
    return [{ tag: 'div[data-type="page-break"]' }];
  },

  renderHTML() {
    return ["div", { "data-type": "page-break" }];
  },
});

const NaskahBlockStyle = Extension.create({
  name: "naskahBlockStyle",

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
              const margin = parseInt(
                element.style.marginLeft || "0",
                10
              );
              return margin ? Math.round(margin / 36) : 0;
            },
            renderHTML: (attributes: Record<string, any>) =>
              attributes.indent
                ? {
                    style: `margin-left: ${attributes.indent * 36}px`,
                  }
                : {},
          },
          firstLineIndent: {
            default: 0,
            parseHTML: (element: HTMLElement) => {
              const value = parseFloat(
                element.style.textIndent || "0"
              );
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

function resolveAssets(node: any): any {
  if (Array.isArray(node)) {
    return node.map(resolveAssets);
  }

  if (!node || typeof node !== "object") {
    return node;
  }

  const result = { ...node };

  if (
    result.type === "image" &&
    typeof result.attrs?.src === "string" &&
    result.attrs.src.startsWith("asset:")
  ) {
    const filename = result.attrs.src.slice("asset:".length);

    result.attrs = {
      ...result.attrs,
      src: `/docx-import-lab-assets/${filename}`,
    };
  }

  if (Array.isArray(result.content)) {
    result.content = result.content.map(resolveAssets);
  }

  return result;
}

export default function DocxLabPage() {
  const [status, setStatus] = useState("Memuat dokumen...");
  const [loaded, setLoaded] = useState(false);

  const editor = useEditor({
    immediatelyRender: false,

    extensions: [
      StarterKit,

      PaginationPlus.configure({
        pageHeight: 1123,
        pageWidth: 794,
        pageGap: 32,
        pageGapBorderSize: 1,
        pageGapBorderColor: "#e2d8d0",
        pageBreakBackground: "#f1eae3",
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
      Highlight.configure({ multicolor: true }),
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

      Placeholder.configure({
        placeholder: "Dokumen DOCX sedang diuji...",
      }),
    ],

    editorProps: {
      attributes: {
        class: "naskah-docx-content",
      },
    },
  });

  useEffect(() => {
    if (!editor) return;

    let cancelled = false;

    async function loadDocument() {
      try {
        setStatus("Mengambil dokumen hasil normalisasi...");

        const response = await fetch("/docx-import-lab.json");

        if (!response.ok) {
          throw new Error(
            `Gagal mengambil JSON: HTTP ${response.status}`
          );
        }

        const rawDocument = await response.json();
        const document = resolveAssets(rawDocument);

        if (cancelled) return;

if (!editor || editor.isDestroyed || cancelled) return;

editor.commands.setContent(document, {
  emitUpdate: false,
});

        setLoaded(true);
        setStatus("Dokumen berhasil dimuat ke editor TipTap.");
      } catch (error) {
        console.error("DOCX LAB ERROR:", error);

        setStatus(
          error instanceof Error
            ? error.message
            : "Terjadi kesalahan saat memuat dokumen."
        );
      }
    }

    loadDocument();

    return () => {
      cancelled = true;
    };
  }, [editor]);

  return (
    <main className="docx-lab">
      <header className="docx-lab-header">
        <div>
          <h1>NASKAH — DOCX Import Lab</h1>
          <p>
            Pengujian impor DOCX menggunakan JSON hasil
            docx-to-prosemirror.
          </p>
        </div>

        <span className={loaded ? "status success" : "status"}>
          {loaded ? "LOADED" : "TESTING"}
        </span>
      </header>

      <div className="docx-lab-status">{status}</div>

      <section className="docx-lab-workspace">
        {editor ? (
          <EditorContent editor={editor} />
        ) : (
          <p>Menyiapkan editor...</p>
        )}
      </section>

      <style jsx global>{`
        body {
          margin: 0;
          background: #f1eae3;
        }

        .docx-lab {
          min-height: 100vh;
          padding: 24px;
          color: #2b1a1d;
          font-family: Arial, sans-serif;
        }

        .docx-lab-header {
          max-width: 1100px;
          margin: 0 auto 18px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 20px;
        }

        .docx-lab-header h1 {
          margin: 0 0 6px;
          font-size: 22px;
        }

        .docx-lab-header p {
          margin: 0;
          color: #76676a;
          font-size: 13px;
        }

        .docx-lab-status {
          max-width: 1100px;
          margin: 0 auto 18px;
          padding: 12px 16px;
          background: white;
          border: 1px solid #e5dcd5;
          border-radius: 8px;
          font-size: 13px;
        }

        .status {
          padding: 7px 12px;
          border-radius: 20px;
          background: #f5e9d4;
          color: #79551e;
          font-size: 11px;
          font-weight: bold;
        }

        .status.success {
          background: #e3f3e8;
          color: #23643b;
        }

        .docx-lab-workspace {
          max-width: 1100px;
          margin: 0 auto;
        }

        .docx-lab-workspace .tiptap {
          color: #222;
          font-family: Arial, sans-serif;
          font-size: 12pt;
          line-height: 1.5;
          outline: none;
        }

        .docx-lab-workspace .tiptap p {
          margin: 0 0 8px;
        }

        .docx-lab-workspace .tiptap h1 {
          font-size: 24pt;
        }

        .docx-lab-workspace .tiptap h2 {
          font-size: 18pt;
        }

        .docx-lab-workspace .tiptap table {
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
        }

        .docx-lab-workspace .tiptap td,
        .docx-lab-workspace .tiptap th {
          vertical-align: middle;
          overflow-wrap: anywhere;
        }

        .docx-lab-workspace .tiptap img {
          max-width: 100%;
          height: auto;
        }

        .docx-lab-workspace .tiptap [data-type="page-break"] {
          display: block;
          min-height: 1px;
          break-after: page;
        }
      `}</style>
    </main>
  );
}
