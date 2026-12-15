import { useEffect, useMemo, useRef, useState } from "react";
import { useEditor, EditorContent, NodeViewWrapper, ReactNodeViewRenderer, type Editor } from "@tiptap/react";
import { Mark, Node, mergeAttributes } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { NodeSelection } from "@tiptap/pm/state";
import katex from "katex";
import "katex/contrib/mhchem";
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Subscript as SubIcon,
  Superscript as SupIcon,
  Sigma,
  Undo2,
  Redo2,
  ImageIcon,
} from "lucide-react";
import { Toggle } from "@/components/ui/toggle";
import MathField from "@/components/MathField";
import { cn } from "@/lib/utils";
import { editorHtmlToStorage, storageToEditorHtml } from "@/lib/richEditorFormat";

type Props = {
  value: string;
  onChange: (storage: string) => void;
  singleLine?: boolean;
  placeholder?: string;
  minHeightClass?: string;
  ariaLabel?: string;
};

// ---------------------------------------------------------------------------
// Extensions
// ---------------------------------------------------------------------------
const Subscript = Mark.create({
  name: "subscript",
  excludes: "superscript",
  parseHTML: () => [{ tag: "sub" }],
  renderHTML: ({ HTMLAttributes }) => ["sub", HTMLAttributes, 0],
  addCommands() {
    return {
      toggleSubscript:
        () =>
        ({ commands }: { commands: any }) =>
          commands.toggleMark(this.name),
    } as any;
  },
});

const Superscript = Mark.create({
  name: "superscript",
  excludes: "subscript",
  parseHTML: () => [{ tag: "sup" }],
  renderHTML: ({ HTMLAttributes }) => ["sup", HTMLAttributes, 0],
  addCommands() {
    return {
      toggleSuperscript:
        () =>
        ({ commands }: { commands: any }) =>
          commands.toggleMark(this.name),
    } as any;
  },
});

const renderTex = (latex: string, display: boolean): { html: string; error: boolean } => {
  try {
    katex.renderToString(latex, { displayMode: display, throwOnError: true, strict: false, trust: true });
  } catch {
    return {
      html: katex.renderToString(latex, { displayMode: false, throwOnError: false, strict: false, trust: true }),
      error: true,
    };
  }
  return {
    html: katex.renderToString(latex, { displayMode: false, throwOnError: false, strict: false, trust: true }),
    error: false,
  };
};

const InlineMathView = ({ node, selected }: { node: any; selected: boolean }) => {
  const latex: string = node.attrs.latex ?? "";
  const rendered = useMemo(() => (latex.trim() ? renderTex(latex, !!node.attrs.display) : null), [latex, node.attrs.display]);
  return (
    <NodeViewWrapper
      as="span"
      className={cn(
        "mx-0.5 inline-block cursor-pointer rounded px-1 align-middle",
        selected ? "ring-2 ring-primary" : "ring-1 ring-transparent hover:ring-border",
        !rendered && "border border-dashed border-muted-foreground/50 text-xs text-muted-foreground",
        rendered?.error && "bg-red-50 text-red-700",
      )}
      data-math-view=""
      contentEditable={false}
    >
      {rendered ? <span dangerouslySetInnerHTML={{ __html: rendered.html }} /> : "equation"}
    </NodeViewWrapper>
  );
};

const InlineMath = Node.create({
  name: "inlineMath",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      latex: {
        default: "",
        parseHTML: (el: HTMLElement) => el.getAttribute("data-math") ?? "",
        renderHTML: (attrs: Record<string, any>) => ({ "data-math": attrs.latex ?? "" }),
      },
      display: {
        default: false,
        parseHTML: (el: HTMLElement) => el.getAttribute("data-display") === "true",
        renderHTML: (attrs: Record<string, any>) => (attrs.display ? { "data-display": "true" } : {}),
      },
    };
  },
  parseHTML: () => [{ tag: "span[data-math]" }],
  renderHTML: ({ HTMLAttributes }) => ["span", mergeAttributes(HTMLAttributes)],
  addNodeView() {
    return ReactNodeViewRenderer(InlineMathView as any, { as: "span" } as any);
  },
});

const ImgMarkerView = () => (
  <NodeViewWrapper
    as="span"
    contentEditable={false}
    className="mx-0.5 inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 align-middle text-[10px] text-muted-foreground"
  >
    <ImageIcon className="h-3 w-3" /> image
  </NodeViewWrapper>
);

const ImgMarker = Node.create({
  name: "imgMarker",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes() {
    return {
      id: {
        default: "",
        parseHTML: (el: HTMLElement) => el.getAttribute("data-img") ?? "",
        renderHTML: (attrs: Record<string, any>) => ({ "data-img": attrs.id ?? "" }),
      },
    };
  },
  parseHTML: () => [{ tag: "span[data-img]" }],
  renderHTML: ({ HTMLAttributes }) => ["span", mergeAttributes(HTMLAttributes)],
  addNodeView() {
    return ReactNodeViewRenderer(ImgMarkerView as any, { as: "span" } as any);
  },
});

// ---------------------------------------------------------------------------
// Toolbar
// ---------------------------------------------------------------------------
const TB = ({
  active,
  onClick,
  label,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) => (
  <Toggle
    size="sm"
    type="button"
    pressed={!!active}
    onPressedChange={onClick}
    aria-label={label}
    title={label}
    className="h-7 w-7 p-0"
    onMouseDown={(e) => e.preventDefault()}
  >
    {children}
  </Toggle>
);

const selectedMath = (editor: Editor): { pos: number; latex: string } | null => {
  const sel = editor.state.selection;
  if (sel instanceof NodeSelection && sel.node.type.name === "inlineMath") {
    return { pos: sel.from, latex: (sel.node.attrs.latex as string) ?? "" };
  }
  return null;
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
const RichMathEditor = ({
  value,
  onChange,
  singleLine = false,
  placeholder,
  minHeightClass,
  ariaLabel,
}: Props) => {
  const [, setTick] = useState(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [eq, setEq] = useState<{ pos: number; latex: string } | null>(null);
  const [panelDismissed, setPanelDismissed] = useState<number | null>(null);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      Subscript,
      Superscript,
      Image.configure({ inline: true, allowBase64: false }),
      InlineMath,
      ImgMarker,
    ],
    content: storageToEditorHtml(value ?? ""),
    editorProps: {
      attributes: {
        class: cn(
          "prose prose-sm max-w-none px-3 py-2 text-sm focus:outline-none [&_p]:my-0 [&_img]:inline-block [&_img]:max-h-24",
          minHeightClass ?? (singleLine ? "min-h-[2.25rem]" : "min-h-[5rem]"),
        ),
        "aria-label": ariaLabel ?? "Rich text editor",
        role: "textbox",
        "aria-multiline": singleLine ? "false" : "true",
        ...(placeholder ? { "data-placeholder": placeholder } : {}),
      },
      handleKeyDown: (_view, event) => {
        if (singleLine && event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      onChangeRef.current(editorHtmlToStorage(ed.getHTML()));
    },
    onSelectionUpdate: ({ editor: ed }) => {
      const m = selectedMath(ed);
      setEq(m);
      if (!m) setPanelDismissed(null);
      setTick((t) => t + 1);
    },
    onTransaction: () => setTick((t) => t + 1),
  });

  // External value → editor (only when it actually differs).
  useEffect(() => {
    if (!editor) return;
    const current = editorHtmlToStorage(editor.getHTML());
    if ((value ?? "") !== current) {
      editor.commands.setContent(storageToEditorHtml(value ?? ""), { emitUpdate: false });
      setEq(null);
    }
  }, [value, editor]);

  if (!editor) return null;

  const showPanel = !!eq && panelDismissed !== eq.pos;

  const setLatex = (latex: string) => {
    if (!eq) return;
    const { state, view } = editor;
    const node = state.doc.nodeAt(eq.pos);
    if (!node || node.type.name !== "inlineMath") return;
    if (node.attrs.latex === latex) return;
    view.dispatch(state.tr.setNodeMarkup(eq.pos, undefined, { ...node.attrs, latex }));
    setEq({ pos: eq.pos, latex });
  };

  const insertEquation = () => {
    const from = editor.state.selection.from;
    editor
      .chain()
      .focus()
      .insertContent({ type: "inlineMath", attrs: { latex: "", display: false } })
      .run();
    // select the node we just inserted (it sits right before the cursor)
    const pos = Math.max(0, editor.state.selection.from - 1);
    const node = editor.state.doc.nodeAt(pos) ?? editor.state.doc.nodeAt(from);
    const at = node?.type.name === "inlineMath" ? pos : from;
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, at)));
    setPanelDismissed(null);
  };

  const closePanel = () => {
    if (!eq) return;
    const node = editor.state.doc.nodeAt(eq.pos);
    const after = eq.pos + (node?.nodeSize ?? 1);
    setPanelDismissed(null);
    setEq(null);
    editor.chain().focus().setTextSelection(after).run();
  };

  // NOTE: never build `editor.chain().focus()` during render — Tiptap schedules the focus
  // call when the chain is *built*, so every re-render would steal focus from whatever the
  // user is typing in (with several editors on screen they fight over it).
  const run = (name: "toggleSubscript" | "toggleSuperscript") =>
    (editor.chain().focus() as unknown as Record<string, () => { run: () => boolean }>)[name]().run();

  return (
    <div className="overflow-hidden rounded-md border border-input bg-background">
      <div
        role="toolbar"
        aria-label="Formatting"
        className="flex flex-wrap items-center gap-0.5 border-b border-border bg-muted/40 p-1"
      >
        <TB label="Bold" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}>
          <Bold className="h-3.5 w-3.5" />
        </TB>
        <TB label="Italic" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}>
          <Italic className="h-3.5 w-3.5" />
        </TB>
        <TB
          label="Underline"
          active={editor.isActive("underline")}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <UnderlineIcon className="h-3.5 w-3.5" />
        </TB>
        <TB label="Subscript" active={editor.isActive("subscript")} onClick={() => run("toggleSubscript")}>
          <SubIcon className="h-3.5 w-3.5" />
        </TB>
        <TB label="Superscript" active={editor.isActive("superscript")} onClick={() => run("toggleSuperscript")}>
          <SupIcon className="h-3.5 w-3.5" />
        </TB>
        <div className="mx-1 h-4 w-px bg-border" />
        <TB label="Insert equation" active={showPanel} onClick={insertEquation}>
          <Sigma className="h-3.5 w-3.5" />
        </TB>
        <div className="ml-auto flex items-center gap-0.5">
          <TB label="Undo" onClick={() => editor.chain().focus().undo().run()}>
            <Undo2 className="h-3.5 w-3.5" />
          </TB>
          <TB label="Redo" onClick={() => editor.chain().focus().redo().run()}>
            <Redo2 className="h-3.5 w-3.5" />
          </TB>
        </div>
      </div>
      <EditorContent editor={editor} />
      {showPanel && eq && (
        <div className="space-y-1.5 border-t border-border bg-muted/30 p-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-foreground">Equation</span>
            <button
              type="button"
              onClick={closePanel}
              className="rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-semibold hover:bg-muted"
            >
              Done
            </button>
          </div>
          <MathField value={eq.latex} onChange={setLatex} placeholder="Type or build the equation" className="bg-background" />
          <p className="text-[10px] text-muted-foreground">LaTeX: {eq.latex || "—"}</p>
        </div>
      )}
    </div>
  );
};

export default RichMathEditor;
