import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import MathRenderer from "./MathRenderer";

const html = (content: string) => render(<MathRenderer content={content} />).container.innerHTML;

describe("MathRenderer formatting", () => {
  it("renders superscripts, subscripts, bold and italic instead of printing the tags", () => {
    const out = html("2.1 × 10<sup>–3</sup> and H<sub>2</sub>O <b>bold</b> <i>it</i>");
    expect(out).toContain("<sup>–3</sup>");
    expect(out).toContain("<sub>2</sub>");
    expect(out).toContain("<b>bold</b>");
    expect(out).toContain("<i>it</i>");
    expect(out).not.toContain("&lt;sup&gt;");
  });

  it("accepts the <strong>/<em> spellings", () => {
    const out = html("<strong>a</strong><em>b</em>");
    expect(out).toContain("<b>a</b>");
    expect(out).toContain("<i>b</i>");
  });

  it("never lets other markup through", () => {
    const { container } = render(
      <MathRenderer content={'<script>alert(1)</script><img src=x onerror="alert(1)"><a href="javascript:1">x</a><b onclick="1">y</b>'} />,
    );
    // The hostile text is shown as inert characters — no element or handler is created from it.
    expect(container.querySelector("script, a, img")).toBeNull();
    expect(container.querySelector("[onclick], [onerror]")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
    expect(container.textContent).toContain("alert(1)");
  });

  it("closes a tag that was never closed so it cannot leak into the page", () => {
    const out = html("<b>never closed");
    expect(out).toContain("<b>never closed</b>");
  });

  it("drops a stray closing tag", () => {
    expect(html("a</b>b")).not.toContain("</b>");
  });

  it("keeps formatting balanced around math", () => {
    const out = html("<i>speed $v$ here</i>");
    expect(out).toMatch(/<i>speed .*katex.* here<\/i>/s);
  });

  it("decodes legacy &amp; / &lt; left by older imports, in text and in math", () => {
    expect(html("Using I &amp; II")).toContain("Using I &amp; II");
    expect(html("Using I &amp; II")).not.toContain("&amp;amp;");
    const m = html("$a &lt; b$");
    expect(m).not.toContain("&amp;lt;");
  });

  it("still renders plain LaTeX", () => {
    expect(html("$\\frac{1}{2}$")).toContain("katex");
    expect(html("$$x^2$$")).toContain("katex-display");
  });

  it("treats a lone dollar sign as text", () => {
    expect(html("costs $5")).toContain("costs $5");
  });
});
