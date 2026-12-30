import { Extension, Mark } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import type { Mark as PMMark, Node as PMNode, Schema } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

/* ---------------- tipe & util ---------------- */

export type FormatKind =
  | "bold"
  | "italic"
  | "underline"
  | "strike"
  | "highlight"
  | "superscript"
  | "subscript"
  | "fontFamily"
  | "fontSize"
  | "color";

const TOGGLE_KINDS: FormatKind[] = [
  "bold", "italic", "underline", "strike", "highlight", "superscript", "subscript",
];
const STYLE_KINDS: FormatKind[] = ["fontFamily", "fontSize", "color"];

export const formatLabels: Record<FormatKind, string> = {
  bold: "Tebal",
  italic: "Miring",
  underline: "Garis bawah",
  strike: "Coret",
  highlight: "Stabilo",
  superscript: "Superskrip",
  subscript: "Subskrip",
  fontFamily: "Jenis huruf",
  fontSize: "Ukuran huruf",
  color: "Warna teks",
};

export type SuggestionItem = {
  id: string;
  author: string;
  createdAt: string;
  type: "insert" | "delete" | "replace" | "format";
  inserted: string;
  deleted: string;
  formats: {
    kind: FormatKind;
    value: string;
    on: boolean;
    text: string;
  }[];
  from: number;
  to: number;
  originalText: string;
  beforeText: string;
  afterText: string;
};

type SuggestionTarget = {
  from: number;
  to: number;
};

/**
 * Mencari target revisi pada dokumen murid.
 * Hanya mengembalikan posisi jika hasil pencarian benar-benar unik.
 */
export function findSuggestionTarget(
  doc: PMNode,
  suggestion: SuggestionItem
): SuggestionTarget | null {
  type TextRun = {
    text: string;
    positions: number[];
  };

  const runs: TextRun[] = [];

  // Kumpulkan teks beserta posisi ProseMirror aslinya.
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;

    const lastRun = runs[runs.length - 1];
    const firstPosition = pos;

    if (
      lastRun &&
      lastRun.positions[lastRun.positions.length - 1] + 1 === firstPosition
    ) {
      lastRun.text += node.text;

      for (let i = 0; i < node.text.length; i++) {
        lastRun.positions.push(firstPosition + i);
      }
    } else {
      const positions = Array.from(
        { length: node.text.length },
        (_, i) => firstPosition + i
      );

      runs.push({
        text: node.text,
        positions,
      });
    }
  });

  const before = (suggestion.beforeText || "").slice(-40);
  const after = (suggestion.afterText || "").slice(0, 40);

  // Revisi berupa penyisipan: cari celah di antara konteks sebelum dan sesudah.
  if (suggestion.type === "insert") {
    if (!before || !after) return null;

    const anchor = before + after;
    const candidates: SuggestionTarget[] = [];

    for (const run of runs) {
      let index = run.text.indexOf(anchor);

      while (index !== -1) {
        const boundary = index + before.length;
        const position = run.positions[boundary];

        if (position !== undefined) {
          candidates.push({
            from: position,
            to: position,
          });
        }

        index = run.text.indexOf(anchor, index + 1);
      }
    }

    return candidates.length === 1 ? candidates[0] : null;
  }

  // Revisi berupa penghapusan, penggantian, atau pemformatan.
  const target =
    suggestion.type === "format"
      ? suggestion.originalText ||
        suggestion.formats.map((item) => item.text).join("")
      : suggestion.deleted || suggestion.originalText;

  if (!target) return null;

  const candidates: SuggestionTarget[] = [];

  for (const run of runs) {
    let index = run.text.indexOf(target);

    while (index !== -1) {
      const endIndex = index + target.length;

      const beforeMatches =
        !before || run.text.slice(0, index).endsWith(before);

      const afterMatches =
        !after || run.text.slice(endIndex).startsWith(after);

      if (beforeMatches && afterMatches) {
        const from = run.positions[index];
        const lastPosition = run.positions[endIndex - 1];

        if (from !== undefined && lastPosition !== undefined) {
          candidates.push({
            from,
            to: lastPosition + 1,
          });
        }
      }

      index = run.text.indexOf(target, index + 1);
    }
  }

  return candidates.length === 1 ? candidates[0] : null;
}

export function applyStudentSuggestion(
  editor: Editor,
  suggestion: SuggestionItem
): boolean {
  const doc = editor.state.doc;
  let transaction = editor.state.tr;

  // INSERT, DELETE, dan REPLACE
  if (
    suggestion.type === "insert" ||
    suggestion.type === "delete" ||
    suggestion.type === "replace"
  ) {
    const target = findSuggestionTarget(doc, suggestion);

    if (!target) {
      console.warn("Target revisi tidak ditemukan atau ambigu:", suggestion.id);
      return false;
    }

    if (suggestion.type === "insert") {
      if (!suggestion.inserted) return false;

      transaction.insertText(suggestion.inserted, target.from);
    }

    if (suggestion.type === "delete") {
      transaction.delete(target.from, target.to);
    }

    if (suggestion.type === "replace") {
      if (!suggestion.inserted) return false;

      transaction.insertText(
        suggestion.inserted,
        target.from,
        target.to
      );
    }

    editor.view.dispatch(transaction);
    return true;
  }

  // FORMAT
  if (suggestion.type === "format") {
    if (!suggestion.formats.length) return false;

    const markNames: Record<FormatKind, string> = {
      bold: "bold",
      italic: "italic",
      underline: "underline",
      strike: "strike",
      highlight: "highlight",
      superscript: "superscript",
      subscript: "subscript",
      fontFamily: "textStyle",
      fontSize: "textStyle",
      color: "textStyle",
    };

    const targets: {
      from: number;
      to: number;
      markName: string;
      attrs: Record<string, string>;
      on: boolean;
    }[] = [];

    // Validasi seluruh target terlebih dahulu.
    for (const format of suggestion.formats) {
      if (!format.text) return false;

      const target = findSuggestionTarget(doc, {
        ...suggestion,
        originalText: format.text,
        beforeText: "",
        afterText: "",
      });

      if (!target) {
        console.warn(
          "Target format tidak ditemukan atau ambigu:",
          suggestion.id,
          format
        );

        return false;
      }

      const markName = markNames[format.kind];

      let attrs: Record<string, string> = {};

      if (format.kind === "highlight") {
        attrs = { color: format.value || "#FFF176" };
      }

      if (format.kind === "fontFamily") {
        attrs = { fontFamily: format.value };
      }

      if (format.kind === "fontSize") {
        attrs = { fontSize: format.value };
      }

      if (format.kind === "color") {
        attrs = { color: format.value };
      }

      targets.push({
        from: target.from,
        to: target.to,
        markName,
        attrs,
        on: format.on,
      });
    }

    // Terapkan semua format dalam satu transaksi.
    for (const target of targets) {
      const markType = doc.type.schema.marks[target.markName];

      if (!markType) {
        console.warn("Mark tidak tersedia:", target.markName);
        return false;
      }

      const mark = markType.create(target.attrs);

      if (target.on) {
        transaction.addMark(target.from, target.to, mark);
      } else {
        transaction.removeMark(target.from, target.to, mark);
      }
    }

    editor.view.dispatch(transaction);
    return true;
  }

  return false;
}

function newId() {
  return `sg${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function isSuggestMark(mark: PMMark) {
  return mark.type.name.startsWith("suggest");
}

/* ---------------- mark (dipakai guru & murid) ---------------- */

function createSuggestMark(name: string, type: "insert" | "delete" | "format") {
  return Mark.create({
    name,
    inclusive: type === "insert",
    ...(type === "format" ? { excludes: "" } : {}),

    addAttributes() {
      const attr = (key: string, fallback: unknown) => ({
        default: fallback,
        rendered: false,
        parseHTML: (el: HTMLElement) => el.getAttribute(`data-sg-${key}`) ?? fallback,
      });

      return {
        id: attr("id", null),
        author: attr("author", ""),
        createdAt: attr("created", ""),
        kind: attr("kind", ""),
        value: attr("value", ""),
        on: {
          default: true,
          rendered: false,
          parseHTML: (el: HTMLElement) => el.getAttribute("data-sg-on") !== "false",
        },
      };
    },

    parseHTML() {
      return [{ tag: `span[data-sg="${type}"]` }];
    },

    renderHTML({ mark }) {
      const a = mark.attrs;
      const attrs: Record<string, string> = {
        class: `sg sg-${type}`,
        "data-sg": type,
        "data-sg-id": String(a.id ?? ""),
        "data-sg-author": String(a.author ?? ""),
        "data-sg-created": String(a.createdAt ?? ""),
        "data-sg-kind": String(a.kind ?? ""),
        "data-sg-value": String(a.value ?? ""),
        "data-sg-on": String(a.on),
      };

      if (type === "format" && a.on) {
        const v = String(a.value ?? "");
        if (a.kind === "fontFamily") attrs.style = `font-family:${v}`;
        if (a.kind === "fontSize") attrs.style = `font-size:${v}`;
        if (a.kind === "color") attrs.style = `color:${v}`;
      }

      return ["span", attrs, 0];
    },
  });
}

export const suggestionMarks = [
  createSuggestMark("suggestInsert", "insert"),
  createSuggestMark("suggestDelete", "delete"),
  createSuggestMark("suggestFormat", "format"),
];

/* ---------------- daftar revisi ---------------- */

export function listSuggestions(doc: PMNode): SuggestionItem[] {
  const map = new Map<string, SuggestionItem>();

  doc.descendants((node, pos) => {
    const text = node.text;
    if (!node.isText || !text) return;

    node.marks.forEach((m) => {
      if (!isSuggestMark(m)) return;

      const id = String(m.attrs.id);
      let item = map.get(id);

      if (!item) {
  item = {
    id,
    author: String(m.attrs.author || ""),
    createdAt: String(m.attrs.createdAt || ""),
    type: "format",
    inserted: "",
    deleted: "",
    formats: [],
    from: pos,
    to: pos + node.nodeSize,
    originalText: "",
    beforeText: doc.textBetween(
      Math.max(0, pos - 40),
      pos,
      " "
    ),
    afterText: doc.textBetween(
      pos + node.nodeSize,
      Math.min(doc.content.size, pos + node.nodeSize + 40),
      " "
    ),
  };

  map.set(id, item);
} else {
  item.to = Math.max(item.to, pos + node.nodeSize);
}

      const name = m.type.name;

      if (name === "suggestInsert") {
        item.inserted += text;
      } else if (name === "suggestDelete") {
        item.deleted += text;
      } else {
        const found = item.formats.find((f) => f.kind === m.attrs.kind);
        if (found) found.text += text;
        else
          item.formats.push({
            kind: m.attrs.kind as FormatKind,
            value: String(m.attrs.value || ""),
            on: m.attrs.on !== false,
            text,
          });
      }
    });
  });

map.forEach((item) => {
  if (item.deleted) {
    item.originalText = item.deleted;
  } else if (item.formats.length > 0) {
    item.originalText = item.formats
      .map((format) => format.text)
      .join("");
  } else {
    item.originalText = "";
  }
});

  const list = [...map.values()];

  list.forEach((item) => {
    item.type =
      item.inserted && item.deleted
        ? "replace"
        : item.inserted
          ? "insert"
          : item.deleted
            ? "delete"
            : "format";
  });

  return list.sort((a, b) => a.from - b.from);
}

/* ---------------- terima / tolak (dipakai murid) ---------------- */

export function resolveSuggestion(
  editor: Editor,
  id: string,
  decision: "accept" | "reject"
) {
  const { state } = editor;
  const { schema } = state;
  const tr = state.tr;
  const removals: [number, number][] = [];

  state.doc.descendants((node, pos) => {
    if (!node.isText) return;

    node.marks.forEach((m) => {
      if (!isSuggestMark(m) || m.attrs.id !== id) return;

      const from = pos;
      const to = pos + node.nodeSize;
      const name = m.type.name;

      if (name === "suggestInsert") {
        if (decision === "accept") tr.removeMark(from, to, m);
        else removals.push([from, to]);
      } else if (name === "suggestDelete") {
        if (decision === "accept") removals.push([from, to]);
        else tr.removeMark(from, to, m);
      } else {
        tr.removeMark(from, to, m);
        if (decision === "accept") {
          applyFormat(tr, schema, node, from, to, m.attrs);
        }
      }
    });
  });

  removals
    .sort((a, b) => b[0] - a[0])
    .forEach(([from, to]) => tr.delete(from, to));

  editor.view.dispatch(tr);
}

function applyFormat(
  tr: Transaction,
  schema: Schema,
  node: PMNode,
  from: number,
  to: number,
  attrs: Record<string, any>
) {
  const kind = attrs.kind as FormatKind;
  const on = attrs.on !== false;

  if (STYLE_KINDS.includes(kind)) {
    const textStyle = schema.marks.textStyle;
    if (!textStyle) return;

    const existing = node.marks.find((m) => m.type === textStyle);
    tr.addMark(
      from,
      to,
      textStyle.create({
        ...(existing?.attrs ?? {}),
        [kind]: on ? attrs.value : null,
      })
    );
    return;
  }

  const type = schema.marks[kind];
  if (!type) return;

  if (on) {
    tr.addMark(
      from,
      to,
      kind === "highlight" ? type.create({ color: "#fff2a8" }) : type.create()
    );
  } else {
    tr.removeMark(from, to, type);
  }
}

/* ---------------- membuat revisi format (guru) ---------------- */

export function applyFormatSuggestion(
  editor: Editor,
  kind: FormatKind,
  value: string | null,
  author: string
): "added" | "cancelled" | "empty" {
  const { state } = editor;
  const { from, to, empty } = state.selection;
  if (empty) return "empty";

  const markType = state.schema.marks.suggestFormat;
  const toggle = TOGGLE_KINDS.includes(kind);

  const mine: { s: number; e: number; m: PMMark }[] = [];
  let coversAll = true;

  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText) return;

    const found = node.marks.find(
      (m) =>
        m.type === markType && m.attrs.kind === kind && m.attrs.author === author
    );

    if (found) {
      mine.push({
        s: Math.max(pos, from),
        e: Math.min(pos + node.nodeSize, to),
        m: found,
      });
    } else {
      coversAll = false;
    }
  });

  const tr = state.tr;
  mine.forEach((x) => tr.removeMark(x.s, x.e, x.m));

  // klik dua kali pada format yang sama = batalkan usulan
  if (toggle && mine.length > 0 && coversAll) {
    editor.view.dispatch(tr);
    return "cancelled";
  }

  const on = toggle ? !editor.isActive(kind) : true;

  tr.addMark(
    from,
    to,
    markType.create({
      id: newId(),
      author,
      createdAt: new Date().toISOString(),
      kind,
      value: toggle ? "" : value || "",
      on,
    })
  );

  editor.view.dispatch(tr);
  return "added";
}

/* ---------------- pelacakan ketikan (khusus guru) ---------------- */

function findAdjacentId(
  state: EditorState,
  pos: number,
  markName: string,
  author: string
): string | null {
  const $pos = state.doc.resolve(pos);

  for (const node of [$pos.nodeBefore, $pos.nodeAfter]) {
    const found = node?.marks.find(
      (m) => m.type.name === markName && m.attrs.author === author
    );
    if (found) return String(found.attrs.id);
  }

  return null;
}

// Tandai teks sebagai "dihapus". Teks tambahan milik sendiri dihapus sungguhan.
function markRangeDeleted(
  tr: Transaction,
  schema: Schema,
  from: number,
  to: number,
  id: string,
  author: string,
  createdAt: string
): number {
  const del = schema.marks.suggestDelete;
  const ins = schema.marks.suggestInsert;

  const own: [number, number][] = [];
  const marked: [number, number][] = [];

  tr.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText) return;

    const start = Math.max(pos, from);
    const end = Math.min(pos + node.nodeSize, to);

    if (node.marks.some((m) => m.type === del)) return;

    const isOwnInsert = node.marks.some(
      (m) => m.type === ins && m.attrs.author === author
    );

    (isOwnInsert ? own : marked).push([start, end]);
  });

  marked.forEach(([s, e]) =>
    tr.addMark(s, e, del.create({ id, author, createdAt }))
  );

  let removed = 0;
  own
    .sort((a, b) => b[0] - a[0])
    .forEach(([s, e]) => {
      tr.delete(s, e);
      removed += e - s;
    });

  return removed;
}

function trackedInsert(
  view: EditorView,
  from: number,
  to: number,
  text: string,
  author: string
) {
  const { state } = view;
  const { schema } = state;
  const createdAt = new Date().toISOString();
  const tr = state.tr;

  const id = findAdjacentId(state, from, "suggestInsert", author) ?? newId();

  let insertPos = to;
  if (from !== to) {
    insertPos = to - markRangeDeleted(tr, schema, from, to, id, author, createdAt);
  }

  const base = (state.storedMarks ?? state.selection.$from.marks()).filter(
    (m) => !isSuggestMark(m)
  );

  tr.insert(
    insertPos,
    schema.text(text, [
      ...base,
      schema.marks.suggestInsert.create({ id, author, createdAt }),
    ])
  );
  tr.setSelection(TextSelection.create(tr.doc, insertPos + text.length));

  view.dispatch(tr.scrollIntoView());
}

type TrackingOptions = {
  getAuthor: () => string;
  enabled: () => boolean;
};

export const SuggestionTracking = Extension.create<TrackingOptions>({
  name: "suggestionTracking",
  priority: 1000,

  addOptions() {
    return {
      getAuthor: () => "Pembimbing",
      enabled: () => true,
    };
  },

  addProseMirrorPlugins() {
    const options = this.options;
    const editor = this.editor;

    return [
      new Plugin({
        key: new PluginKey("suggestionTracking"),
        props: {
          handleTextInput(view, from, to, text) {
            if (!options.enabled()) return false;
            trackedInsert(view, from, to, text, options.getAuthor());
            return true;
          },

          handlePaste(view, event) {
            if (!options.enabled()) return false;

            const text = (event.clipboardData?.getData("text/plain") || "")
              .replace(/\s*\n+\s*/g, " ")
              .trim();

            if (text) {
              const { from, to } = view.state.selection;
              trackedInsert(view, from, to, text, options.getAuthor());
            }
            return true;
          },

          handleDrop() {
            return options.enabled();
          },

          handleDOMEvents: {
            cut: (_view, event) => {
              if (!options.enabled()) return false;
              event.preventDefault();
              return true;
            },
          },

          handleKeyDown(view, event) {
            if (!options.enabled()) return false;

            const mod = event.ctrlKey || event.metaKey;
            const key = event.key;
            const lower = key.toLowerCase();

            // Bold / Italic / Underline lewat keyboard jadi usulan format
            if (mod && !event.altKey && !event.shiftKey && ["b", "i", "u"].includes(lower)) {
              const kind: FormatKind =
                lower === "b" ? "bold" : lower === "i" ? "italic" : "underline";
              applyFormatSuggestion(editor, kind, null, options.getAuthor());
              return true;
            }

            // blokir pintasan yang mengubah struktur tanpa dilacak
            if (mod && event.altKey) return true;
            if (mod && event.shiftKey && lower !== "z") return true;
            if (key === "Enter") return true;

            if (key !== "Backspace" && key !== "Delete") return false;
            if (mod) return true;

            const { state } = view;
            const { selection, doc, schema } = state;
            const del = schema.marks.suggestDelete;
            const author = options.getAuthor();

            let a = selection.from;
            let b = selection.to;

            if (selection.empty) {
              const $from = selection.$from;
              const blockStart = $from.start();
              const blockEnd = $from.end();

              if (key === "Backspace") {
                let p = a;
                while (p > blockStart && doc.rangeHasMark(p - 1, p, del)) p--;
                if (p <= blockStart) return true;
                a = p - 1;
                b = p;
              } else {
                let p = b;
                while (p < blockEnd && doc.rangeHasMark(p, p + 1, del)) p++;
                if (p >= blockEnd) return true;
                a = p;
                b = p + 1;
              }
            }

            const createdAt = new Date().toISOString();
            const id =
              findAdjacentId(state, a, "suggestDelete", author) ??
              findAdjacentId(state, b, "suggestDelete", author) ??
              newId();

            const tr = state.tr;
            const removed = markRangeDeleted(tr, schema, a, b, id, author, createdAt);

            const cursor = key === "Backspace" && selection.empty ? a : b - removed;
            tr.setSelection(TextSelection.create(tr.doc, Math.max(0, cursor)));

            view.dispatch(tr.scrollIntoView());
            return true;
          },
        },
      }),
    ];
  },
});