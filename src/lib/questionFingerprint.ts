// Content fingerprint for question-bank duplicate detection.
//
// The same question reaches the bank in many spellings: `${1 \over 2}$` vs
// `$\frac{1}{2}$`, `\sqrt 3` vs `\sqrt{3}`, `10<sup>–3</sup>` vs `$10^{-3}$`,
// `\displaystyle`, extra braces, spacing, a "Q.1" prefix, a different image URL
// on every upload… This module reduces a stored question to one canonical
// string, then hashes it, so every spelling of a question gets the same hash.
//
// It is the SINGLE source of truth: the import dialogs, the CSV upload, the
// question editor and the backfill script all call it. When the rules change,
// bump FINGERPRINT_VERSION and re-run the backfill (scripts/backfill-question-
// fingerprints.ts), which rewrites any hash that does not carry the new prefix.
//
// It is pure (no DOM, no network), so it runs the same in the browser and Node.

export const FINGERPRINT_VERSION = "v1";

/** Canonical stems shorter than this (images and spaces excluded) match too
 *  easily to trust — e.g. "Refer to the figure". Shown as "please check". */
export const WEAK_STEM_LENGTH = 15;

export type FingerprintInput = {
  question_text: string | null | undefined;
  /** Stored option shape `{ id, text }[]`, or plain strings. */
  options?: unknown;
  /** Match-the-following left column, `{ text }[]`. */
  match_left?: unknown;
  /** Stem picture stored outside the text (question_image_url). */
  question_image_url?: string | null;
};

export type FingerprintOptions = {
  /**
   * Map an image reference (an <img> src, `marker:<id>` for an unsaved import
   * image, or question_image_url) to a content hash from `hashBytes`. Images
   * that resolve compare by content: the same picture uploaded twice matches
   * even though it lives at a new URL. Unresolved images fall back to their
   * storage path, which only ever matches the very same stored file.
   */
  resolveImage?: (ref: string) => string | undefined;
};

export type Fingerprint = {
  /** Stem + options: equal hashes mean "already in the bank". */
  contentHash: string;
  /** Stem only: equal stem but different content means "options differ". */
  stemHash: string;
  /** Too little text and no picture to identify it — don't trust an automatic skip. */
  weak: boolean;
  /** Canonical stem — handy for tests and debugging. */
  canonicalStem: string;
};

// ---------------------------------------------------------------------------
// Unicode → LaTeX (both spellings must meet in one place)
// ---------------------------------------------------------------------------
const UNICODE_TO_TEX: Record<string, string> = {
  "−": "-", "–": "-", "—": "-", "‐": "-", "‑": "-", "‒": "-",
  "×": "\\times ", "÷": "\\div ", "·": "\\cdot ", "⋅": "\\cdot ", "∙": "\\cdot ",
  "°": "^{\\circ}", "±": "\\pm ", "∓": "\\mp ",
  "≤": "\\leq ", "≥": "\\geq ", "≠": "\\neq ", "≈": "\\approx ", "∝": "\\propto ",
  "∞": "\\infty ", "→": "\\rightarrow ", "←": "\\leftarrow ", "⇒": "\\Rightarrow ",
  "⇔": "\\Leftrightarrow ", "↔": "\\leftrightarrow ", "∴": "\\therefore ",
  "∫": "\\int ", "∑": "\\sum ", "∏": "\\prod ", "∂": "\\partial ", "∇": "\\nabla ",
  "∈": "\\in ", "∉": "\\notin ", "⊂": "\\subset ", "∪": "\\cup ", "∩": "\\cap ",
  "′": "'", "″": "''", "‘": "'", "’": "'", "“": "\"", "”": "\"",
  "α": "\\alpha ", "β": "\\beta ", "γ": "\\gamma ", "δ": "\\delta ", "ε": "\\epsilon ",
  "ϵ": "\\epsilon ", "ζ": "\\zeta ", "η": "\\eta ", "θ": "\\theta ", "ϑ": "\\theta ",
  "ι": "\\iota ", "κ": "\\kappa ", "λ": "\\lambda ", "μ": "\\mu ", "µ": "\\mu ",
  "ν": "\\nu ", "ξ": "\\xi ", "π": "\\pi ", "ρ": "\\rho ", "σ": "\\sigma ",
  "τ": "\\tau ", "υ": "\\upsilon ", "φ": "\\phi ", "ϕ": "\\phi ", "χ": "\\chi ",
  "ψ": "\\psi ", "ω": "\\omega ", "Γ": "\\Gamma ", "Δ": "\\Delta ", "Θ": "\\Theta ",
  "Λ": "\\Lambda ", "Ξ": "\\Xi ", "Π": "\\Pi ", "Σ": "\\Sigma ", "Φ": "\\Phi ",
  "Ψ": "\\Psi ", "Ω": "\\Omega ",
};
const UNICODE_RE = new RegExp(`[${Object.keys(UNICODE_TO_TEX).join("")}]`, "g");

// ---------------------------------------------------------------------------
// LaTeX command rules
// ---------------------------------------------------------------------------
/** Presentation-only commands: no effect on what the question says. */
const DROP = new Set([
  "displaystyle", "textstyle", "scriptstyle", "scriptscriptstyle",
  "left", "right", "big", "Big", "bigg", "Bigg", "bigl", "bigr", "Bigl", "Bigr",
  "biggl", "biggr", "middle", "limits", "nolimits", "quad", "qquad",
  ",", ";", ":", "!", " ", "\\", "newline", "thinspace", "medspace", "thickspace", "enspace",
  "hspace", "vspace", "phantom", "strut", "nonumber",
  // font / text wrappers — the group they wrap is kept
  "rm", "mathrm", "text", "textrm", "textnormal", "mbox", "hbox", "mathit", "it",
  "textit", "bf", "mathbf", "textbf", "boldsymbol", "bm", "mathsf", "textsf",
  "mathtt", "texttt", "operatorname", "mathnormal", "emph", "underline",
]);

const ALIAS: Record<string, string> = {
  dfrac: "frac", tfrac: "frac", cfrac: "frac",
  le: "leq", leqslant: "leq", ge: "geq", geqslant: "geq", ne: "neq",
  to: "rightarrow", implies: "Rightarrow", gets: "leftarrow", iff: "Leftrightarrow",
  varepsilon: "epsilon", vartheta: "theta", varphi: "phi", varrho: "rho", varpi: "pi",
  lbrace: "{", rbrace: "}", lbrack: "[", rbrack: "]", vert: "|", lvert: "|", rvert: "|",
  mid: "|", ast: "*", lt: "<", gt: ">", degree: "circ", dots: "ldots",
  overrightarrow: "vec", widehat: "hat", widetilde: "tilde",
};

/** Written as plain letters — `\cos` and `{\rm cos}` must agree. */
const FUNCTION_NAMES = new Set([
  "sin", "cos", "tan", "cot", "sec", "csc", "sinh", "cosh", "tanh", "coth",
  "arcsin", "arccos", "arctan", "log", "ln", "lg", "exp", "lim", "max", "min",
  "sup", "inf", "det", "gcd", "deg", "dim", "arg",
]);

/** Commands that take braced arguments; a bare token argument gets braces. */
const ARITY: Record<string, number> = {
  frac: 2, binom: 2, sqrt: 1, vec: 1, hat: 1, bar: 1, overline: 1, dot: 1, ddot: 1,
  tilde: 1, check: 1, breve: 1, acute: 1, grave: 1, boxed: 1, overbrace: 1,
  underbrace: 1, ce: 1, pu: 1,
};

// ---------------------------------------------------------------------------
// Tiny LaTeX tree
// ---------------------------------------------------------------------------
type Node =
  | { k: "c"; v: string } // character
  | { k: "m"; v: string } // \command
  | { k: "g"; c: Node[] } // { group } — unwrapped when serialised
  | { k: "a"; c: Node[] } // command / script argument — always braced
  | { k: "o"; c: Node[] }; // \sqrt[optional] argument

const tokenize = (s: string): Node[] => {
  const root: Node[] = [];
  const stack: Node[][] = [root];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    const top = stack[stack.length - 1];
    if (ch === "\\") {
      const m = /^[a-zA-Z]+/.exec(s.slice(i + 1));
      if (m) {
        top.push({ k: "m", v: m[0] });
        i += 1 + m[0].length;
      } else if (i + 1 < s.length) {
        top.push({ k: "m", v: s[i + 1] });
        i += 2;
      } else i++;
      continue;
    }
    if (ch === "{") {
      const g: Node[] = [];
      top.push({ k: "g", c: g });
      stack.push(g);
    } else if (ch === "}") {
      if (stack.length > 1) stack.pop(); // a stray "}" is ignored
    } else if (!/\s/.test(ch)) {
      top.push({ k: "c", v: ch.toLowerCase() });
    }
    i++;
  }
  return root;
};

/** Drop presentation commands, apply aliases, spell out function names. */
const simplify = (nodes: Node[]): Node[] => {
  const out: Node[] = [];
  for (const n of nodes) {
    if (n.k === "g") {
      out.push({ k: "g", c: simplify(n.c) });
      continue;
    }
    if (n.k !== "m") {
      out.push(n);
      continue;
    }
    if (DROP.has(n.v)) continue;
    const name = ALIAS[n.v] ?? n.v;
    if (FUNCTION_NAMES.has(name)) {
      for (const ch of name) out.push({ k: "c", v: ch });
      continue;
    }
    // Escaped punctuation (\{ \% \$ \_ …) is just that character.
    if (name.length === 1 && !/[a-zA-Z]/.test(name)) {
      out.push({ k: "c", v: name });
      continue;
    }
    out.push({ k: "m", v: name });
  }
  return out;
};

/** `a \over b` (TeX primitive) → `\frac{a}{b}`; same for `\choose` → binom. */
const rewriteInfix = (nodes: Node[]): Node[] => {
  const idx = nodes.findIndex((n) => n.k === "m" && (n.v === "over" || n.v === "choose" || n.v === "atop"));
  if (idx === -1) return nodes;
  const op = (nodes[idx] as { v: string }).v;
  const name = op === "choose" ? "binom" : "frac";
  return [{ k: "m", v: name }, { k: "g", c: nodes.slice(0, idx) }, { k: "g", c: nodes.slice(idx + 1) }];
};

const asArg = (n: Node): Node => (n.k === "g" ? { k: "a", c: n.c } : { k: "a", c: [n] });

/** Brace every argument so `\sqrt 3` ≡ `\sqrt{3}` and `x^2` ≡ `x^{2}`. */
const structure = (input: Node[]): Node[] => {
  const nodes = rewriteInfix(input).map((n) => (n.k === "g" ? { k: "g" as const, c: structure(n.c) } : n));
  const out: Node[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const arity = n.k === "m" ? ARITY[n.v] : n.k === "c" && (n.v === "^" || n.v === "_") ? 1 : 0;
    out.push(n);
    if (!arity) continue;
    if (n.k === "m" && n.v === "sqrt" && nodes[i + 1]?.k === "c" && (nodes[i + 1] as { v: string }).v === "[") {
      const close = nodes.findIndex((x, j) => j > i + 1 && x.k === "c" && x.v === "]");
      if (close !== -1) {
        out.push({ k: "o", c: nodes.slice(i + 2, close) });
        i = close;
      }
    }
    for (let a = 0; a < arity && i + 1 < nodes.length; a++) out.push(asArg(nodes[++i]));
  }
  return out;
};

const serialise = (nodes: Node[]): string =>
  nodes
    .map((n) => {
      switch (n.k) {
        case "c":
          return n.v;
        case "m":
          return `\\${n.v} `;
        case "g":
          return serialise(n.c);
        case "a":
          return `{${serialise(n.c)}}`;
        case "o":
          return `[${serialise(n.c)}]`;
      }
    })
    .join("");

const canonicalLatex = (s: string): string => serialise(structure(simplify(tokenize(s))));

// ---------------------------------------------------------------------------
// Storage string → canonical text
// ---------------------------------------------------------------------------
/** <img …src="…"> or an unsaved import image marker <span data-img="id"></span>. */
const IMAGE_RE = /<img\b[^>]*>|<span\s+data-img="([^"]*)"\s*>\s*<\/span>/gi;
const SRC_RE = /\bsrc\s*=\s*("([^"]*)"|'([^']*)')/i;
const ENTITY_RE = /&(amp|lt|gt|quot|apos|nbsp|#39|#x27|#160);/gi;
const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'", "#x27": "'", "#160": " ",
};

/** Text pieces between `$…$` / `$$…$$` math; `\$` stays literal. */
const splitOnDollars = (s: string): string[] => {
  const parts: string[] = [];
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "$" && s[i - 1] !== "\\") {
      parts.push(cur);
      cur = "";
      if (s[i + 1] === "$") i++;
    } else cur += s[i];
  }
  parts.push(cur);
  return parts;
};

const STEM_NUMBER_RE =
  /^\s*(?:(?:q(?:ues(?:tion)?)?\s*\.?\s*(?:no\.?\s*)?\d{1,3}\s*[.):-]?)|(?:\d{1,3}\s*[.)]\s)|(?:\(\d{1,3}\)\s))\s*/i;
const OPTION_LABEL_RE = /^\s*(?:\(\s*(?:[a-d]|[1-4])\s*\)|(?:[a-d]|[1-4])\s*\)|[a-d]\s*\.\s)\s*/i;

/** Image references in a stored rich-content string, in order. */
export const extractImageRefs = (raw: string | null | undefined): string[] => {
  if (!raw) return [];
  const refs: string[] = [];
  for (const m of String(raw).matchAll(IMAGE_RE)) {
    if (m[1] !== undefined) refs.push(`marker:${m[1]}`);
    else {
      const src = SRC_RE.exec(m[0]);
      refs.push((src?.[2] ?? src?.[3] ?? "").replace(/&amp;/g, "&"));
    }
  }
  return refs;
};

/** A storage URL minus host and (expiring) token — the same stored file always
 *  gives the same string, whatever signed URL points at it. */
export const stableImageRef = (ref: string): string => {
  const noQuery = ref.split(/[?#]/)[0];
  const m = /\/storage\/v1\/object\/(?:sign|public|authenticated)\/(.+)$/.exec(noQuery);
  if (!m) return noQuery;
  try {
    return `path:${decodeURIComponent(m[1])}`;
  } catch {
    return `path:${m[1]}`;
  }
};

/**
 * Reduce one stored rich-content string (stem, option, …) to canonical form.
 * Exported for tests; callers normally want `fingerprintQuestion`.
 */
export const canonicalizeRich = (raw: string | null | undefined, kind: "stem" | "option" = "stem"): string => {
  if (!raw) return "";
  let s = String(raw)
    .replace(/[\u27EA\u27EB\u200B-\u200D\uFEFF\u00AD]/g, "") // OMML sentinels, zero-width chars
    .replace(IMAGE_RE, " ");
  // <sup>/<sub> are the same thing as ^{} / _{} — innermost first.
  for (let guard = 0; guard < 5 && /<su[pb]\b/i.test(s); guard++) {
    s = s.replace(/<sup\b[^>]*>((?:(?!<\/?sup\b)[\s\S])*)<\/sup>/gi, "^{$1}");
    s = s.replace(/<sub\b[^>]*>((?:(?!<\/?sub\b)[\s\S])*)<\/sub>/gi, "_{$1}");
  }
  s = s
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/?(?:b|strong|i|em|u|s|strike|del|sup|sub|p|span|div|font|table|tbody|tr|td|th|ol|ul|li)\b[^>]*>/gi, " ")
    .replace(ENTITY_RE, (m, n: string) => ENTITIES[n.toLowerCase()] ?? m)
    .normalize("NFKC")
    .replace(UNICODE_RE, (c) => UNICODE_TO_TEX[c] ?? c);
  s = s.replace(kind === "stem" ? STEM_NUMBER_RE : OPTION_LABEL_RE, "");

  // Math and text both go through the LaTeX canonicaliser (each math segment
  // separately, so a `\over` cannot swallow the surrounding sentence); the
  // dollar signs themselves carry no meaning once that is done.
  return splitOnDollars(s)
    .map(canonicalLatex)
    .join("")
    .replace(/["`]/g, "")
    .replace(/[.?!:;,]+$/g, "") // trailing sentence punctuation
    .trim();
};

// ---------------------------------------------------------------------------
// Hash (sync, dependency-free, identical in browser and Node)
// ---------------------------------------------------------------------------
/** cyrb53 — 53-bit string hash. Two seeds give ~106 bits: collisions are
 *  negligible for any realistic bank size. */
const cyrb53 = (str: string, seed: number): string => {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
};

const hash = (s: string): string => `${FINGERPRINT_VERSION}:${cyrb53(s, 1)}${cyrb53(s, 7)}`;

/** cyrb53 over raw bytes (same mixing as the string version). */
const cyrb53Bytes = (bytes: Uint8Array, seed: number): string => {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < bytes.length; i++) {
    const ch = bytes[i];
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
};

/** Content hash of an image file — identical bytes, identical hash. */
export const hashBytes = (bytes: Uint8Array): string =>
  `img:${cyrb53Bytes(bytes, 3)}${cyrb53Bytes(bytes, 11)}:${bytes.length}`;

const textsOf = (list: unknown): string[] => {
  if (!Array.isArray(list)) return [];
  return list.map((o) => {
    if (typeof o === "string") return o;
    if (o && typeof o === "object" && "text" in o) return String((o as { text: unknown }).text ?? "");
    return "";
  });
};

export const fingerprintQuestion = (q: FingerprintInput, opts: FingerprintOptions = {}): Fingerprint => {
  const imageId = (ref: string) => opts.resolveImage?.(ref) ?? stableImageRef(ref);
  const part = (raw: string | null | undefined, kind: "stem" | "option", extraRefs: string[] = []) => {
    const text = canonicalizeRich(raw, kind);
    const ids = [...extractImageRefs(raw), ...extraRefs].map(imageId);
    return { text, ids, key: ids.length ? `${text}#img[${ids.join(",")}]` : text };
  };

  const stem = part(q.question_text, "stem", q.question_image_url ? [q.question_image_url] : []);
  const optionKeys = textsOf(q.options)
    .map((t) => part(t, "option").key)
    .sort();
  const leftKeys = textsOf(q.match_left)
    .map((t) => part(t, "option").key)
    .sort();
  const contentKey = `${stem.key}\u0001${optionKeys.join("\u0002")}\u0001${leftKeys.join("\u0002")}`;
  return {
    contentHash: hash(contentKey),
    stemHash: hash(stem.key),
    weak: stem.text.length < WEAK_STEM_LENGTH && stem.ids.length === 0,
    canonicalStem: stem.text,
  };
};
