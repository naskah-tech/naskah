"use client";

import { useEffect, useRef } from "react";
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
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
import type { DocComment } from "../../lib/types";

export type TextSelection = { from: number; to: number; quote: string };

type Range = { id: string; from: number; to: number };

// Cari posisi komentar di dokumen:
// 1) pakai from/to kalau teksnya masih cocok dengan kutipan,
// 2) kalau tidak, cari kutipannya di seluruh teks.
export function locate(doc: PMNode, comment: DocComment): Range | null {
  const size = doc.content.size;

  if (
    comment.from >= 0 &&
    comment.to <= size &&
    comment.from < comment.to &&
    doc.textBetween(comment.from, comment.to, "\n") === comment.quote
  ) {
    return { id: comment.id, from: comment.from, to: comment.to };
  }

  let text = "";
  const map: number[] = [];

  doc.descendants((node, pos) => {
    if (node.isText && node.text) {
      for (let i = 0; i < node.text.length; i++) {
        text += node.text[i];
        map.push(pos + i);
      }
    } else if (node.isBlock && text && !text.endsWith("\n")) {
      text += "\n";
      map.push(-1);
    }
    return true;
  });

  const index = text.indexOf(comment.quote);
  if (index === -1 || !comment.quote) return null;

  const from = map[index];
  const to = map[index + comment.quote.length - 1] + 1;

  if (from < 0 || to <= from) return null;

  return { id: comment.id, from, to };
}

type HighlightOptions = {
  getState: () => { comments: DocComment[]; activeId: string | null };
  onPick: (id: string) => void;
};

export const CommentHighlight = Extension.create<HighlightOptions>({
  name: "commentHighlight",

  addOptions() {
    return {
      getState: () => ({ comments: [], activeId: null }),
      onPick: () => {},
    };
  },

  addProseMirrorPlugins() {
    const options = this.options;

    return [
      new Plugin({
        key: new PluginKey("commentHighlight"),
        props: {
          decorations(state) {
            const { comments, activeId } = options.getState();
            const decorations: Decoration[] = [];

            comments.forEach((comment) => {
            // Hanya komentar yang masih menunggu murid yang diberi highlight.
            if (comment.status !== "pending") return;

            const range = locate(state.doc, comment);
              if (!range) return;

              decorations.push(
                Decoration.inline(range.from, range.to, {
                  class: `g-cmt ${comment.status}${
                    comment.id === activeId ? " active" : ""
                  }`,
                })
              );
            });

            return DecorationSet.create(state.doc, decorations);
          },

          handleClick(view, pos) {
            const { comments } = options.getState();

            const hits = comments
              .filter((comment) => comment.status === "pending")
              .map((comment) => locate(view.state.doc, comment))
              .filter((range): range is Range => !!range)
              .filter((range) => pos >= range.from && pos <= range.to)
              .sort((a, b) => a.to - a.from - (b.to - b.from));

            if (hits[0]) options.onPick(hits[0].id);

            return false;
          },
        },
      }),
    ];
  },
});

type Props = {
  content: string;
  comments: DocComment[];
  activeId: string | null;
  onPick: (id: string) => void;
  onSelect: (selection: TextSelection | null) => void;
};

export default function GuruReviewReader({
  content,
  comments,
  activeId,
  onPick,
  onSelect,
}: Props) {
  // ref supaya editor selalu memakai data terbaru
  const stateRef = useRef({ comments, activeId });
  stateRef.current = { comments, activeId };

  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;

  const editor = useEditor({
    extensions: [
      StarterKit,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Highlight.configure({ multicolor: true }),
      Superscript,
      Subscript,
      TextStyleKit,
      Image.configure({ inline: true, allowBase64: true }),
      Table,
      TableRow,
      TableHeader,
      TableCell,
      CommentHighlight.configure({
        getState: () => stateRef.current,
        onPick: (id) => pickRef.current(id),
      }),
    ],
    content,
    editable: false,
    immediatelyRender: false,
    editorProps: {
      attributes: { class: "g-reader-content" },
    },
    onSelectionUpdate: ({ editor: instance }) => {
      const { from, to, empty } = instance.state.selection;

      if (empty) {
        selectRef.current(null);
        return;
      }

      const quote = instance.state.doc.textBetween(from, to, "\n");
      selectRef.current(quote.trim() ? { from, to, quote } : null);
    },
  });

  // segarkan highlight saat komentar / komentar aktif berubah
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.view.dispatch(
      editor.state.tr.setMeta("commentHighlight", Date.now())
    );
  }, [editor, comments, activeId]);

  // gulir ke teks yang dikomentari
  useEffect(() => {
    if (!editor || editor.isDestroyed || !activeId) return;

    const comment = stateRef.current.comments.find(
      (item) =>
        item.id === activeId &&
        item.status === "pending"
    );
    if (!comment) return;

    const range = locate(editor.state.doc, comment);
    if (!range) return;

    try {
      const { node } = editor.view.domAtPos(range.from);
      const element =
        node instanceof HTMLElement ? node : node.parentElement;
      element?.scrollIntoView({ block: "center", behavior: "smooth" });
    } catch {
      // abaikan jika posisi belum siap
    }
  }, [editor, activeId]);

  return <EditorContent editor={editor} />;
}