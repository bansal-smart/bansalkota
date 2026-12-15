// Converts between the STORAGE FORMAT (see richContent.ts) and the HTML that
// the Tiptap editor (RichMathEditor) works with.

import { splitMath, decodeBasicEntities } from "@/lib/richContent";

const escText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => escText(s).replace(/"/g, "&quot;");

const CANON: Record<string, string> = {
  b: "b",
  strong: "b",
  i: "i",
  em: "i",
  u: "u",
  s: "s",
  strike: "s",
  del: "s",
  sub: "sub",
  sup: "sup",
};

// Tokens inside a text segment we keep as markup: formatting tags, <br>, <img>, image markers.
const TOKEN_RE =
  /<(\/?)(b|strong|i|em|u|s|strike|del|sub|sup)\s*>|<br\s*\/?>|<img\b[^>]*>|<span\b[^>]*\bdata-img\s*=\s*"[^"]*"[^>]*>\s*<\/span>/gi;

const textRunToEditor = (run: string): string => {
  let out = "";
  let last = 0;
  const re = new RegExp(TOKEN_RE.source, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(run)) !== null) {
    out += escText(decodeBasicEntities(run.slice(last, m.index)));
    last = m.index + m[0].length;
    const tok = m[0];
    if (m[2]) {
      out += `<${m[1]}${CANON[m[2].toLowerCase()]}>`;
    } else if (/^<br/i.test(tok)) {
      out += "<br>";
    } else if (/^<img/i.test(tok)) {
      out += tok;
    } else {
      const id = /data-img\s*=\s*"([^"]*)"/i.exec(tok)?.[1] ?? "";
      out += `<span data-img="${escAttr(id)}"></span>`;
    }
  }
  out += escText(decodeBasicEntities(run.slice(last)));
  return out;
};

export const storageToEditorHtml = (storage: string): string => {
  const body = splitMath(storage ?? "")
    .map((seg) => {
      if (seg.type === "text") return textRunToEditor(seg.value);
      const display = seg.type === "display" ? ' data-display="true"' : "";
      return `<span data-math="${escAttr(seg.value)}"${display}></span>`;
    })
    .join("");
  return `<p>${body}</p>`;
};

const serialize = (node: Node, out: string[]) => {
  if (node.nodeType === 3) {
    out.push((node.nodeValue ?? "").replace(/\u00a0/g, " "));
    return;
  }
  if (node.nodeType !== 1) return;
  const el = node as Element;
  const name = el.tagName.toLowerCase();
  if (name === "br") {
    out.push("<br>");
    return;
  }
  if (name === "img") {
    out.push(el.outerHTML);
    return;
  }
  if (name === "span" && el.hasAttribute("data-math")) {
    const latex = el.getAttribute("data-math") ?? "";
    const d = el.getAttribute("data-display") === "true" ? "$$" : "$";
    out.push(`${d}${latex}${d}`);
    return;
  }
  if (name === "span" && el.hasAttribute("data-img")) {
    out.push(`<span data-img="${escAttr(el.getAttribute("data-img") ?? "")}"></span>`);
    return;
  }
  const tag = CANON[name];
  if (tag) {
    const inner: string[] = [];
    el.childNodes.forEach((c) => serialize(c, inner));
    const s = inner.join("");
    if (s) out.push(`<${tag}>${s}</${tag}>`);
    return;
  }
  el.childNodes.forEach((c) => serialize(c, out));
};

export const editorHtmlToStorage = (html: string): string => {
  if (!html) return "";
  const doc = new DOMParser().parseFromString(`<div id="r">${html}</div>`, "text/html");
  const root = doc.getElementById("r");
  if (!root) return "";
  const paras: string[] = [];
  const blocks = Array.from(root.children).filter((c) => c.tagName.toLowerCase() === "p");
  if (blocks.length === 0) {
    const out: string[] = [];
    root.childNodes.forEach((c) => serialize(c, out));
    paras.push(out.join(""));
  } else {
    for (const p of blocks) {
      const out: string[] = [];
      p.childNodes.forEach((c) => serialize(c, out));
      paras.push(out.join(""));
    }
  }
  let s = paras.join("<br>");
  // merge adjacent identical formatting runs and drop empties
  let prev = "";
  while (prev !== s) {
    prev = s;
    s = s.replace(/<(b|i|u|s|sub|sup)><\/\1>/g, "").replace(/<\/(b|i|u|s)><\1>/g, "");
  }
  return s.replace(/(?:<br>)+$/g, "").replace(/^(?:<br>)+/g, "").trim();
};
