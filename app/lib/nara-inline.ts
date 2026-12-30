import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import {
  Decoration,
  DecorationSet,
  type EditorView,
} from "@tiptap/pm/view";

export type NaraInlineFinding = {
  id: string;
  from: number;
  to: number;
  type: "objective" | "suggestion";
  severity: "low" | "medium" | "high";
};

type NaraInlineState = {
  decorations: DecorationSet;
  findings: NaraInlineFinding[];
};

export const naraInlinePluginKey =
  new PluginKey<NaraInlineState>("naraInline");

function createDecorations(
  doc: Parameters<typeof DecorationSet.create>[0],
  findings: NaraInlineFinding[]
) {
  return DecorationSet.create(
    doc,
    findings
      .filter(
        (finding) =>
          finding.from >= 0 &&
          finding.to > finding.from &&
          finding.to <= doc.content.size
      )
      .map((finding) =>
        Decoration.inline(
          finding.from,
          finding.to,
          {
            class:
              finding.type === "objective"
                ? `nara-inline-error nara-severity-${finding.severity}`
                : "nara-inline-suggestion",
            "data-nara-id": finding.id,
            "data-nara-type": finding.type,
          },
          {
            inclusiveStart: false,
            inclusiveEnd: false,
          }
        )
      )
  );
}

export const NaraInline = Extension.create({
  name: "naraInline",

  addProseMirrorPlugins() {
    return [
      new Plugin<NaraInlineState>({
        key: naraInlinePluginKey,

        state: {
          init: (_, state) => ({
            decorations: DecorationSet.empty,
            findings: [],
          }),

          apply: (tr: Transaction, previous, _oldState, newState) => {
            const action = tr.getMeta(naraInlinePluginKey);

            if (action?.type === "set") {
              const findings = action.findings as NaraInlineFinding[];

              return {
                findings,
                decorations: createDecorations(
                  newState.doc,
                  findings
                ),
              };
            }

            if (action?.type === "clear") {
              return {
                findings: [],
                decorations: DecorationSet.empty,
              };
            }

if (tr.docChanged) {
  return {
    findings: [],
    decorations: DecorationSet.empty,
  };
}

const mapped = previous.decorations.map(
  tr.mapping,
  tr.doc
);

return {
  findings: previous.findings,
  decorations: mapped,
};
          },
        },

        props: {
          decorations(state) {
            return (
              naraInlinePluginKey.getState(state)?.decorations ??
              DecorationSet.empty
            );
          },

          handleClick(view: EditorView, _pos, event) {
            const target = event.target as HTMLElement | null;
            const markedElement = target?.closest(
              "[data-nara-id]"
            );

            if (!markedElement) return false;

            const id = markedElement.getAttribute("data-nara-id");

            if (!id) return false;

            window.dispatchEvent(
              new CustomEvent("nara-inline-click", {
                detail: { id },
              })
            );

            return true;
          },
        },
      }),
    ];
  },
});