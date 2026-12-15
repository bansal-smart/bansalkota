// Shared helpers for question "rich content" strings.
//
// STORAGE FORMAT (what lives in question_bank / test_questions text columns):
//   plain text  +  $inline math$  +  $$display math$$
//   +  a tiny whitelist of inline tags:  <b> <i> <u> <s> <sub> <sup> <br>
//   +  <img src="https://…"> for pictures.
// Nothing else is allowed; MathRenderer escapes everything outside this set,
// so stored content can never inject markup or scripts.

export type MathSegment =
  | { type: "text"; value: string }
  | { type: "inline"; value: string }
  | { type: "display"; value: string };

/**
 * Split a string into text / $inline$ / $$display$$ segments. Single source of
 * truth for the `$` rules — MathRenderer, the validator, the normaliser and the
 * editor all use it so they can never disagree about what counts as math.
 * An unterminated `$` is plain text; `\$` is an escaped dollar.
 */
export const splitMath = (raw: string): MathSegment[] => {
  const out: MathSegment[] = [];
  const n = raw.length;
  let text = "";
  const flush = () => {
    if (text) out.push({ type: "text", value: text });
    text = "";
  };
  let i = 0;
  while (i < n) {
    if (raw[i] === "$" && raw[i + 1] === "$" && raw[i - 1] !== "\\") {
      const end = raw.indexOf("$$", i + 2);
      if (end !== -1 && end > i + 2) {
        flush();
        out.push({ type: "display", value: raw.slice(i + 2, end) });
        i = end + 2;
        continue;
      }
    }
    if (raw[i] === "$" && raw[i - 1] !== "\\") {
      let j = i + 1;
      while (j < n) {
        if (raw[j] === "$" && raw[j - 1] !== "\\") break;
        j++;
      }
      if (j < n && j > i + 1) {
        flush();
        out.push({ type: "inline", value: raw.slice(i + 1, j) });
        i = j + 1;
        continue;
      }
    }
    text += raw[i];
    i++;
  }
  flush();
  return out;
};

/** True when the string has an unpaired `$` (a lone dollar that is not math). */
export const hasUnbalancedDollar = (raw: string): boolean => {
  const stripped = splitMath(raw)
    .filter((s) => s.type === "text")
    .map((s) => s.value)
    .join("");
  return /(^|[^\\])\$/.test(stripped);
};

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------
const ENTITY_RE = /&(amp|lt|gt|quot|apos|nbsp|#39|#x27);/gi;
const ENTITY_MAP: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  "#39": "'",
  "#x27": "'",
};
/** Decode the handful of entities mammoth / older imports left in stored text. */
export const decodeBasicEntities = (s: string): string =>
  s.replace(ENTITY_RE, (_m, name: string) => ENTITY_MAP[name.toLowerCase()] ?? _m);

// ---------------------------------------------------------------------------
// Inline formatting whitelist
// ---------------------------------------------------------------------------
const CANONICAL_TAG: Record<string, string> = {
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

/** Matches an attribute-less formatting tag, either flavour (<b>, <strong>, </em> …). */
export const FORMAT_TAG_RE = /<(\/?)(b|strong|i|em|u|s|strike|del|sub|sup)\s*>/gi;

export type FormatState = { stack: string[] };

/**
 * Escape a plain-text run for innerHTML, letting only whitelisted formatting
 * tags through. `state` carries the open-tag stack across runs so formatting
 * that wraps a math segment stays balanced; call `closeFormatting` at the end.
 */
export const formatPlainText = (run: string, state: FormatState): string => {
  const esc = (t: string) =>
    decodeBasicEntities(t)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\n/g, "<br/>");
  let out = "";
  let last = 0;
  const re = new RegExp(FORMAT_TAG_RE.source, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(run)) !== null) {
    out += esc(run.slice(last, m.index));
    last = m.index + m[0].length;
    const tag = CANONICAL_TAG[m[2].toLowerCase()];
    if (!tag) continue;
    if (m[1] === "") {
      state.stack.push(tag);
      out += `<${tag}>`;
    } else {
      const at = state.stack.lastIndexOf(tag);
      if (at === -1) continue; // stray closer — drop it
      // close anything opened after it so nesting stays valid
      for (let k = state.stack.length - 1; k > at; k--) out += `</${state.stack[k]}>`;
      out += `</${tag}>`;
      const reopen = state.stack.slice(at + 1);
      state.stack.length = at;
      for (const t of reopen) {
        state.stack.push(t);
        out += `<${t}>`;
      }
    }
  }
  out += esc(run.slice(last));
  return out;
};

export const closeFormatting = (state: FormatState): string => {
  let out = "";
  for (let k = state.stack.length - 1; k >= 0; k--) out += `</${state.stack[k]}>`;
  state.stack.length = 0;
  return out;
};

// ---------------------------------------------------------------------------
// HTML (mammoth output / editor output)  →  storage string
// ---------------------------------------------------------------------------
const BLOCK_TAGS = new Set(["p", "div", "li", "h1", "h2", "h3", "h4", "h5", "h6", "tr", "blockquote", "ul", "ol"]);

const serializeNode = (node: Node, out: string[]) => {
  if (node.nodeType === 3) {
    out.push((node.nodeValue ?? "").replace(/\u00a0/g, " ").replace(/[\u27ea\u27eb]/g, ""));
    return;
  }
  if (node.nodeType !== 1) return;
  const el = node as Element;
  const name = el.tagName.toLowerCase();
  if (name === "img") {
    out.push(el.outerHTML);
    return;
  }
  if (name === "span" && el.hasAttribute("data-img")) {
    out.push(el.outerHTML);
    return;
  }
  if (name === "br") {
    out.push("<br>");
    return;
  }
  if (name === "td" || name === "th") {
    el.childNodes.forEach((c) => serializeNode(c, out));
    out.push(" ");
    return;
  }
  const tag = CANONICAL_TAG[name];
  if (tag) {
    out.push(`<${tag}>`);
    el.childNodes.forEach((c) => serializeNode(c, out));
    out.push(`</${tag}>`);
    return;
  }
  const isBlock = BLOCK_TAGS.has(name);
  el.childNodes.forEach((c) => serializeNode(c, out));
  if (isBlock) out.push("<br>");
};

/** Strip formatting that would corrupt TeX, and turn <sub>/<sup> inside math into _{} / ^{}. */
export const cleanMathMarkup = (storage: string): string =>
  splitMath(storage)
    .map((seg) => {
      if (seg.type === "text") return seg.value;
      const body = seg.value
        .replace(/<sub>([\s\S]*?)<\/sub>/gi, "_{$1}")
        .replace(/<sup>([\s\S]*?)<\/sup>/gi, "^{$1}")
        .replace(/<br\s*\/?>/gi, " ")
        .replace(/<\/?(?:b|i|u|s|sub|sup|strong|em|span)[^>]*>/gi, "");
      const d = seg.type === "display" ? "$$" : "$";
      return `${d}${body}${d}`;
    })
    .join("");

/** Collapse runs of formatting-only noise Word leaves behind (`<b></b>`, trailing <br>). */
const tidy = (s: string): string => {
  let prev = "";
  let cur = s;
  while (prev !== cur) {
    prev = cur;
    cur = cur
      .replace(/<(b|i|u|s|sub|sup)>\s*<\/\1>/g, "")
      .replace(/<\/(b|i|u|s)><\1>/g, ""); // merge adjacent identical runs
  }
  return cur.replace(/(?:<br>\s*)+$/g, "").replace(/^(?:\s*<br>)+/g, "").trim();
};

/**
 * Convert mammoth-style HTML into the storage format. Decodes entities
 * (`&amp;`, `&lt;`), keeps bold/italic/underline/sub/sup/strike, keeps images,
 * turns paragraph boundaries into <br>, and scrubs markup out of math.
 */
export const htmlToStorage = (html: string): string => {
  if (!html) return "";
  const doc = new DOMParser().parseFromString(`<div id="r">${html}</div>`, "text/html");
  const root = doc.getElementById("r");
  if (!root) return "";
  const out: string[] = [];
  root.childNodes.forEach((c) => serializeNode(c, out));
  return tidy(cleanMathMarkup(out.join("")));
};

/** Plain text rendition (tags dropped, math kept as its LaTeX) — for search / stemText. */
export const storageToPlain = (storage: string): string =>
  decodeBasicEntities(
    (storage ?? "")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<img\b[^>]*>/gi, " ")
      .replace(/<span\b[^>]*data-img[^>]*>\s*<\/span>/gi, " ")
      .replace(/<\/?(?:b|i|u|s|sub|sup|strong|em|span|p|div)[^>]*>/gi, ""),
  )
    .replace(/\s+/g, " ")
    .trim();
