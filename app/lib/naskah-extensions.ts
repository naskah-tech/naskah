import { Extension, Node, mergeAttributes } from "@tiptap/core";
import Image from "@tiptap/extension-image";


export const NaskahImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),

      width: {
        default: null,
        parseHTML: (element) => {
          const value =
            element.getAttribute("width") ||
            element.style.width.replace("px", "");

          const parsed = Number(value);
          return Number.isFinite(parsed) && parsed > 0
            ? parsed
            : null;
        },
        renderHTML: (attributes) => {
          if (!attributes.width) return {};
          return { width: String(attributes.width) };
        },
      },

      height: {
        default: null,
        parseHTML: (element) => {
          const value =
            element.getAttribute("height") ||
            element.style.height.replace("px", "");

          const parsed = Number(value);
          return Number.isFinite(parsed) && parsed > 0
            ? parsed
            : null;
        },
        renderHTML: (attributes) => {
          if (!attributes.height) return {};
          return { height: String(attributes.height) };
        },
      },

      align: {
        default: "center",
        parseHTML: (element) => {
          const explicit = element.getAttribute("data-align");
          if (["left", "center", "right"].includes(explicit || "")) {
            return explicit;
          }

          const style = element.getAttribute("style") || "";

          if (
            style.includes("margin-left: auto") &&
            style.includes("margin-right: auto")
          ) {
            return "center";
          }

          if (style.includes("margin-left: auto")) return "right";

          return "left";
        },
        renderHTML: (attributes) => {
          const align = attributes.align || "center";

          const alignmentStyle =
            align === "center"
              ? "display: block; margin-left: auto; margin-right: auto;"
              : align === "right"
                ? "display: block; margin-left: auto; margin-right: 0;"
                : "display: block; margin-left: 0; margin-right: auto;";

          const dimensions = [
            attributes.width
              ? `width: ${attributes.width}px`
              : "max-width: 100%",
            attributes.height
              ? `height: ${attributes.height}px`
              : "height: auto",
          ].join("; ");

          return {
            "data-align": align,
            style: `${alignmentStyle} ${dimensions}; max-width: 100%;`,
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

export const NaskahPageBreak = Node.create<{ shortcut: boolean }>({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,

  addOptions() {
    return { shortcut: true };
  },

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
  const shortcuts: Record<string, () => boolean> = {};

  if (this.options.shortcut) {
    shortcuts["Mod-Enter"] = () => this.editor.commands.insertPageBreak();
  }

  return shortcuts;
},


addNodeView() {
  return ({ editor, view }) => {
    const dom = document.createElement("div");
    dom.setAttribute("data-type", "page-break");
    dom.contentEditable = "false";

    let frame = 0;

    const fit = () => {
      cancelAnimationFrame(frame);

      frame = requestAnimationFrame(() => {
        const root = view.dom as HTMLElement;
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
    observer.observe(view.dom);

    const stage = view.dom.closest(".g-stage");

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

export const NaskahBlockStyle = Extension.create({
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


export const NaskahTableBorders = Extension.create({
  name: "naskahTableBorders",

  addGlobalAttributes() {
    return [
      {
        types: ["table"],
        attributes: {
          tableWidth: {
            default: null,
            parseHTML: (element: HTMLElement) =>
              element.style.width || null,
            renderHTML: (attributes: Record<string, any>) =>
              attributes.tableWidth
                ? { style: `width: ${attributes.tableWidth}` }
                : {},
          },
          tableAlign: {
            default: "left",
            parseHTML: (element: HTMLElement) =>
              element.getAttribute("data-table-align") || "left",
            renderHTML: (attributes: Record<string, any>) =>
              attributes.tableAlign
                ? { "data-table-align": attributes.tableAlign }
                : {},
          },
        },
      },
      {
        types: ["tableCell", "tableHeader"],
        attributes: {
          borderColor: {
            default: null,
            parseHTML: (element: HTMLElement) =>
              element.style.borderColor || null,
            renderHTML: (attributes: Record<string, any>) =>
              attributes.borderColor
                ? { style: `border-color: ${attributes.borderColor}` }
                : {},
          },
          borderWidth: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = parseFloat(element.style.borderWidth || "");
              return Number.isFinite(value) ? value : null;
            },
            renderHTML: (attributes: Record<string, any>) =>
              attributes.borderWidth != null
                ? { style: `border-width: ${attributes.borderWidth}px` }
                : {},
          },
          borderStyle: {
            default: null,
            parseHTML: (element: HTMLElement) =>
              element.style.borderStyle || null,
            renderHTML: (attributes: Record<string, any>) =>
              attributes.borderStyle
                ? { style: `border-style: ${attributes.borderStyle}` }
                : {},
          },
          backgroundColor: {
            default: null,
            parseHTML: (element: HTMLElement) =>
              element.style.backgroundColor || null,
            renderHTML: (attributes: Record<string, any>) =>
              attributes.backgroundColor
                ? { style: `background-color: ${attributes.backgroundColor}` }
                : {},
          },
          cellWidth: {
            default: null,
            parseHTML: (element: HTMLElement) =>
              element.style.width || null,
            renderHTML: (attributes: Record<string, any>) =>
              attributes.cellWidth
                ? { style: `width: ${attributes.cellWidth}` }
                : {},
          },
          cellPadding: {
            default: null,
            parseHTML: (element: HTMLElement) =>
              element.style.padding || null,
            renderHTML: (attributes: Record<string, any>) =>
              attributes.cellPadding
                ? { style: `padding: ${attributes.cellPadding}` }
                : {},
          },
        },
      },
    ];
  },
});
