// Helpers for the import preview: blob URLs for images that are not uploaded
// yet, and a sanitiser for the "as written in Word" pane.

import katex from "katex";
import "katex/contrib/mhchem";
import { splitMath } from "@/lib/richContent";
import type { DocxImage } from "@/lib/docxImport/parseDocx";

// ---------------------------------------------------------------------------
// Blob URLs — created once per image (the old code made a new one on every render)
// ---------------------------------------------------------------------------
const blobUrls = new Map<string, string>();

export const imageBlobUrl = (img: DocxImage): string => {
  const hit = blobUrls.get(img.id);
  if (hit) return hit;
  const ab = img.bytes.buffer.slice(img.bytes.byteOffset, img.bytes.byteOffset + img.bytes.byteLength) as ArrayBuffer;
  const url = URL.createObjectURL(new Blob([ab], { type: img.contentType }));
  blobUrls.set(img.id, url);
  return url;
};

export const revokeImageUrls = (): void => {
  blobUrls.forEach((u) => URL.revokeObjectURL(u));
  blobUrls.clear();
};

/** Swap `<span data-img="id">` markers for real <img> tags (display only). */
export const withImageUrls = (html: string, images: DocxImage[]): string =>
  html.replace(/<span\s+data-img="([^"]+)"\s*><\/span>/g, (_m, id: string) => {
    const img = images.find((i) => i.id === id);
    return img ? `<img src="${imageBlobUrl(img)}" alt="" />` : "";
  });

// ---------------------------------------------------------------------------
// "As written in Word" pane
// ---------------------------------------------------------------------------
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => esc(s).replace(/"/g, "&quot;");

const KEEP = new Set([
  "p", "br", "b", "strong", "i", "em", "u", "s", "strike", "sub", "sup",
  "table", "thead", "tbody", "tr", "td", "th", "ul", "ol", "li", "div",
  "h1", "h2", "h3", "h4", "h5", "h6",
]);

const OMML_RE = /⟪([\s\S]*?)⟫/g;

const katexChip = (tex: string, display: boolean): string => {
  try {
    const html = katex.renderToString(tex, { displayMode: false, throwOnError: false, strict: false, trust: true });
    return `<span class="inline-block rounded bg-sky-50 px-0.5 ring-1 ring-sky-200 ${display ? "mx-1" : ""}" title="Word equation">${html}</span>`;
  } catch {
    return `<code>${esc(tex)}</code>`;
  }
};

/** Text node → HTML. Word equations (marked by the converter) show rendered, typed `$…$` stays literal. */
const textToHtml = (text: string): string => {
  let out = "";
  let last = 0;
  OMML_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = OMML_RE.exec(text)) !== null) {
    out += esc(text.slice(last, m.index));
    for (const seg of splitMath(m[1])) {
      out += seg.type === "text" ? esc(seg.value) : katexChip(seg.value, seg.type === "display");
    }
    last = m.index + m[0].length;
  }
  return out + esc(text.slice(last));
};

const walk = (node: Node, images: DocxImage[], out: string[]) => {
  if (node.nodeType === 3) {
    out.push(textToHtml((node.nodeValue ?? "").replace(/\u00a0/g, " ")));
    return;
  }
  if (node.nodeType !== 1) return;
  const el = node as Element;
  const name = el.tagName.toLowerCase();
  if (name === "img") {
    const src = el.getAttribute("src") ?? "";
    if (/^(https?:|data:image\/|blob:)/i.test(src)) out.push(`<img src="${escAttr(src)}" alt="" />`);
    return;
  }
  if (name === "span" && el.hasAttribute("data-img")) {
    const img = images.find((i) => i.id === el.getAttribute("data-img"));
    if (img) out.push(`<img src="${imageBlobUrl(img)}" alt="" />`);
    return;
  }
  if (KEEP.has(name)) {
    out.push(`<${name}>`);
    el.childNodes.forEach((c) => walk(c, images, out));
    if (name !== "br") out.push(`</${name}>`);
    return;
  }
  el.childNodes.forEach((c) => walk(c, images, out));
};

/** Sanitised HTML of a question's original Word paragraphs. Safe for dangerouslySetInnerHTML. */
export const sourceToSafeHtml = (html: string, images: DocxImage[]): string => {
  if (!html) return "";
  const doc = new DOMParser().parseFromString(`<div id="r">${html}</div>`, "text/html");
  const root = doc.getElementById("r");
  if (!root) return "";
  const out: string[] = [];
  root.childNodes.forEach((c) => walk(c, images, out));
  return out.join("");
};
