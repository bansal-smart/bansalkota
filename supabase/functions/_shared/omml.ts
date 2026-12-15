// OMML (Word equation XML) → LaTeX.
//
// Pure TypeScript, no DOM / no dependencies, so the exact same file runs in the
// browser (client parser) AND in the Deno edge function
// (supabase/functions/_shared/omml.ts is a byte-for-byte copy — a unit test
// fails if they drift apart; run `node scripts/sync-omml.mjs` to re-copy).
//
// Why this exists: the previous converter just concatenated every <m:t> text
// node. That only works when someone typed raw LaTeX into the equation. A real
// Word equation stores fractions, roots, powers and logs as structure
// (<m:f>, <m:rad>, <m:sSup>, <m:func> …) so x² became "x2", √ vanished, etc.

type XNode = { name: string; attrs: Record<string, string>; children: XNode[]; text: string };

// ---------------------------------------------------------------------------
// Tiny XML parser (fragment-safe)
// ---------------------------------------------------------------------------
const parseXml = (xml: string): XNode => {
  const root: XNode = { name: "#root", attrs: {}, children: [], text: "" };
  const stack: XNode[] = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[^<>]*?)?)(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    if (m[5] !== undefined) {
      const top = stack[stack.length - 1];
      top.children.push({ name: "#text", attrs: {}, children: [], text: m[5] });
      continue;
    }
    if (m[2] === undefined) continue; // comment / PI
    if (m[1] === "/") {
      // pop to the matching open tag (tolerates sloppy nesting)
      for (let k = stack.length - 1; k > 0; k--) {
        if (stack[k].name === m[2]) {
          stack.length = k;
          break;
        }
      }
      continue;
    }
    const attrs: Record<string, string> = {};
    const are = /([\w:.-]+)\s*=\s*"([^"]*)"/g;
    let a: RegExpExecArray | null;
    while ((a = are.exec(m[3] ?? "")) !== null) attrs[a[1]] = a[2];
    const node: XNode = { name: m[2], attrs, children: [], text: "" };
    stack[stack.length - 1].children.push(node);
    if (m[4] !== "/") stack.push(node);
  }
  return root;
};

const decodeXml = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&amp;/g, "&");

export const escapeXmlText = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// ---------------------------------------------------------------------------
// Symbol tables
// ---------------------------------------------------------------------------
const CHAR_MAP: Record<string, string> = {
  "×": "\\times ", "÷": "\\div ", "·": "\\cdot ", "⋅": "\\cdot ", "±": "\\pm ", "∓": "\\mp ",
  "≤": "\\le ", "≥": "\\ge ", "≠": "\\ne ", "≈": "\\approx ", "≡": "\\equiv ", "∼": "\\sim ", "≅": "\\cong ",
  "∝": "\\propto ", "∞": "\\infty ", "∂": "\\partial ", "∇": "\\nabla ", "∑": "\\sum ", "∏": "\\prod ",
  "∫": "\\int ", "√": "\\surd ", "→": "\\to ", "←": "\\leftarrow ", "↔": "\\leftrightarrow ",
  "⇒": "\\Rightarrow ", "⇐": "\\Leftarrow ", "⇔": "\\Leftrightarrow ", "↑": "\\uparrow ", "↓": "\\downarrow ",
  "°": "^{\\circ}", "′": "'", "″": "''", "…": "\\ldots ", "⋯": "\\cdots ", "∈": "\\in ", "∉": "\\notin ",
  "⊂": "\\subset ", "⊃": "\\supset ", "⊆": "\\subseteq ", "⊇": "\\supseteq ", "∪": "\\cup ", "∩": "\\cap ",
  "∅": "\\emptyset ", "∀": "\\forall ", "∃": "\\exists ", "∠": "\\angle ", "⊥": "\\perp ", "∥": "\\parallel ",
  "∴": "\\therefore ", "∵": "\\because ", "−": "-", "–": "-", "—": "-", "⁄": "/", "\u00a0": "\\ ",
  "α": "\\alpha ", "β": "\\beta ", "γ": "\\gamma ", "δ": "\\delta ", "ε": "\\epsilon ", "ϵ": "\\epsilon ",
  "ζ": "\\zeta ", "η": "\\eta ", "θ": "\\theta ", "ϑ": "\\vartheta ", "ι": "\\iota ", "κ": "\\kappa ",
  "λ": "\\lambda ", "μ": "\\mu ", "µ": "\\mu ", "ν": "\\nu ", "ξ": "\\xi ", "π": "\\pi ", "ρ": "\\rho ",
  "σ": "\\sigma ", "ς": "\\varsigma ", "τ": "\\tau ", "υ": "\\upsilon ", "φ": "\\phi ", "ϕ": "\\varphi ",
  "χ": "\\chi ", "ψ": "\\psi ", "ω": "\\omega ",
  "Γ": "\\Gamma ", "Δ": "\\Delta ", "Θ": "\\Theta ", "Λ": "\\Lambda ", "Ξ": "\\Xi ", "Π": "\\Pi ",
  "Σ": "\\Sigma ", "Φ": "\\Phi ", "Ψ": "\\Psi ", "Ω": "\\Omega ",
  "%": "\\%", "#": "\\#", "&": "\\&", "$": "\\$", "{": "\\{", "}": "\\}",
};

const FUNCTIONS = new Set([
  "sin", "cos", "tan", "cot", "sec", "csc", "sinh", "cosh", "tanh", "coth", "arcsin", "arccos", "arctan",
  "log", "ln", "lg", "exp", "lim", "min", "max", "sup", "inf", "det", "gcd", "deg", "dim", "ker", "arg", "mod",
]);

const NARY: Record<string, string> = {
  "∑": "\\sum", "∏": "\\prod", "∐": "\\coprod", "∫": "\\int", "∬": "\\iint", "∭": "\\iiint", "∮": "\\oint",
  "⋃": "\\bigcup", "⋂": "\\bigcap", "⋁": "\\bigvee", "⋀": "\\bigwedge",
};

const ACCENT: Record<string, string> = {
  "̂": "\\hat", "^": "\\hat", "̃": "\\tilde", "~": "\\tilde", "̄": "\\bar", "¯": "\\bar",
  "⃗": "\\vec", "→": "\\vec", "̇": "\\dot", "˙": "\\dot", "̈": "\\ddot", "¨": "\\ddot",
  "̌": "\\check", "̆": "\\breve", "́": "\\acute", "̀": "\\grave",
};

const DELIM: Record<string, string> = {
  "(": "(", ")": ")", "[": "[", "]": "]", "{": "\\{", "}": "\\}", "|": "|", "‖": "\\|", "⟨": "\\langle", "⟩": "\\rangle",
  "〈": "\\langle", "〉": "\\rangle", "⌊": "\\lfloor", "⌋": "\\rfloor", "⌈": "\\lceil", "⌉": "\\rceil", "": ".",
};

// ---------------------------------------------------------------------------
// Conversion
// ---------------------------------------------------------------------------
const el = (n: XNode, name: string): XNode | undefined => n.children.find((c) => c.name === name);
const prop = (n: XNode, pr: string, key: string): string | undefined =>
  el(n, pr)?.children.find((c) => c.name === key)?.attrs["m:val"];
const hasProp = (n: XNode, pr: string, key: string) => {
  const v = prop(n, pr, key);
  return v === "1" || v === "on" || v === "true";
};

const textOf = (n: XNode): string => (n.name === "#text" ? n.text : n.children.map(textOf).join(""));

const looksLikeLatexSource = (s: string) => /\\[A-Za-z]/.test(s) || /[_^]\s*[{A-Za-z0-9]/.test(s) || /\\[{}]/.test(s);

const convertText = (raw: string, plain: boolean): string => {
  const s = decodeXml(raw);
  // Legacy: some authoring tools put raw LaTeX inside <m:t>. Keep it untouched.
  if (looksLikeLatexSource(s)) return s;
  let out = "";
  for (const ch of s) out += CHAR_MAP[ch] ?? ch;
  if (plain && /^[A-Za-z][A-Za-z ]*$/.test(s.trim())) {
    const t = s.trim();
    return FUNCTIONS.has(t) ? `\\${t} ` : `\\mathrm{${t}}`;
  }
  return out;
};

const conv = (n: XNode, ctx: { fname?: boolean } = {}): string => {
  const kids = (x: XNode = n, c = ctx) => x.children.map((k) => conv(k, c)).join("");
  const sub = (name: string, x: XNode = n, c = ctx) => {
    const k = el(x, name);
    return k ? kids(k, c).trim() : "";
  };
  switch (n.name) {
    case "#text":
    case "m:rPr":
    case "m:ctrlPr":
    case "w:rPr":
    case "m:fPr":
    case "m:radPr":
    case "m:dPr":
    case "m:naryPr":
    case "m:accPr":
    case "m:barPr":
    case "m:funcPr":
    case "m:sSupPr":
    case "m:sSubPr":
    case "m:sSubSupPr":
    case "m:sPrePr":
    case "m:limLowPr":
    case "m:limUppPr":
    case "m:eqArrPr":
    case "m:mPr":
    case "m:boxPr":
    case "m:borderBoxPr":
    case "m:groupChrPr":
    case "m:phantPr":
      return "";
    case "m:t":
      return convertText(textOf(n), !!ctx.fname);
    case "m:r": {
      const styP = prop(n, "m:rPr", "m:sty") === "p";
      const raw = n.children.filter((c) => c.name === "m:t").map(textOf).join("");
      const out = convertText(raw, !!ctx.fname || styP);
      return out;
    }
    case "m:f": {
      const type = prop(n, "m:fPr", "m:type");
      const num = sub("m:num");
      const den = sub("m:den");
      if (type === "lin") return `{${num}}/{${den}}`;
      if (type === "noBar") return `\\binom{${num}}{${den}}`;
      return `\\frac{${num}}{${den}}`;
    }
    case "m:rad": {
      const deg = sub("m:deg");
      const e = sub("m:e");
      return deg && !hasProp(n, "m:radPr", "m:degHide") ? `\\sqrt[${deg}]{${e}}` : `\\sqrt{${e}}`;
    }
    case "m:sSup":
      return `{${sub("m:e")}}^{${sub("m:sup")}}`;
    case "m:sSub":
      return `{${sub("m:e", n, ctx)}}_{${sub("m:sub")}}`;
    case "m:sSubSup":
      return `{${sub("m:e")}}_{${sub("m:sub")}}^{${sub("m:sup")}}`;
    case "m:sPre":
      return `{}_{${sub("m:sub")}}^{${sub("m:sup")}}{${sub("m:e")}}`;
    case "m:d": {
      const beg = prop(n, "m:dPr", "m:begChr");
      const end = prop(n, "m:dPr", "m:endChr");
      const sepRaw = prop(n, "m:dPr", "m:sepChr");
      const b = DELIM[beg ?? "("] ?? beg ?? "(";
      const e = DELIM[end ?? ")"] ?? end ?? ")";
      const sep = sepRaw === undefined ? "," : sepRaw === "" ? "" : sepRaw === "|" ? "\\mid " : sepRaw;
      const parts = n.children.filter((c) => c.name === "m:e").map((c) => kids(c).trim());
      return `\\left${b} ${parts.join(sep)} \\right${e}`;
    }
    case "m:func": {
      const name = sub("m:fName", n, { ...ctx, fname: true });
      const arg = sub("m:e");
      return `${name} ${arg}`;
    }
    case "m:nary": {
      const chr = prop(n, "m:naryPr", "m:chr") ?? "∫";
      const op = NARY[chr] ?? "\\int";
      const lo = hasProp(n, "m:naryPr", "m:subHide") ? "" : sub("m:sub");
      const hi = hasProp(n, "m:naryPr", "m:supHide") ? "" : sub("m:sup");
      return `${op}${lo ? `_{${lo}}` : ""}${hi ? `^{${hi}}` : ""} ${sub("m:e")}`;
    }
    case "m:acc": {
      const chr = prop(n, "m:accPr", "m:chr") ?? "̂";
      return `${ACCENT[chr] ?? "\\hat"}{${sub("m:e")}}`;
    }
    case "m:bar": {
      const pos = prop(n, "m:barPr", "m:pos");
      return pos === "bot" ? `\\underline{${sub("m:e")}}` : `\\overline{${sub("m:e")}}`;
    }
    case "m:limLow": {
      const e = sub("m:e", n, { ...ctx, fname: true });
      return /^\\?lim\s*$/.test(e.trim()) || e.trim() === "\\lim" ? `\\lim_{${sub("m:lim")}}` : `\\underset{${sub("m:lim")}}{${e}}`;
    }
    case "m:limUpp":
      return `\\overset{${sub("m:lim")}}{${sub("m:e")}}`;
    case "m:borderBox":
      return `\\boxed{${sub("m:e")}}`;
    case "m:eqArr": {
      const rows = n.children.filter((c) => c.name === "m:e").map((c) => kids(c).trim());
      return `\\begin{aligned} ${rows.join(" \\\\ ")} \\end{aligned}`;
    }
    case "m:m": {
      const rows = n.children
        .filter((c) => c.name === "m:mr")
        .map((r) => r.children.filter((c) => c.name === "m:e").map((c) => kids(c).trim()).join(" & "));
      return `\\begin{matrix} ${rows.join(" \\\\ ")} \\end{matrix}`;
    }
    default:
      return kids();
  }
};

/** Convert the inner XML of one <m:oMath> / <m:oMathPara> element to a LaTeX string. */
export const ommlToLatex = (innerXml: string): string => {
  const tree = parseXml(innerXml);
  const out = tree.children.map((c) => conv(c)).join("");
  return out.replace(/\s+/g, " ").replace(/\{\s+/g, "{").replace(/\s+\}/g, "}").trim();
};

/** Marks equations that came from real Word equations (lets the preview show them as "Word equation"). */
export const OMML_OPEN = "⟪";
export const OMML_CLOSE = "⟫";

/**
 * Rewrite every Word equation in word/document.xml as a `$latex$` text run
 * (wrapped in invisible-ish sentinels), so mammoth — which drops OMML — keeps it.
 */
export const rewriteOmmlInXml = (xml: string, warnings: string[] = []): string => {
  let displayCount = 0;
  let inlineCount = 0;
  let failed = 0;
  const run = (latex: string, display: boolean) =>
    `<w:r><w:t xml:space="preserve"> ${OMML_OPEN}${display ? "$$" : "$"}${escapeXmlText(latex)}${display ? "$$" : "$"}${OMML_CLOSE} </w:t></w:r>`;
  xml = xml.replace(/<m:oMathPara\b[^>]*>([\s\S]*?)<\/m:oMathPara>/g, (_full, inner: string) => {
    const latex = ommlToLatex(inner);
    if (!latex) {
      failed += 1;
      return "";
    }
    displayCount += 1;
    return run(latex, true);
  });
  xml = xml.replace(/<m:oMath\b[^>]*>([\s\S]*?)<\/m:oMath>/g, (_full, inner: string) => {
    const latex = ommlToLatex(inner);
    if (!latex) {
      failed += 1;
      return "";
    }
    inlineCount += 1;
    return run(latex, false);
  });
  if (failed > 0) warnings.push(`equation_parse_warning: ${failed} Word equation(s) could not be converted to LaTeX.`);
  if (displayCount + inlineCount > 0)
    warnings.push(`Converted ${inlineCount} inline + ${displayCount} display Word equation(s) to LaTeX.`);
  return xml;
};
