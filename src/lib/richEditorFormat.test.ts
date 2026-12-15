import { describe, it, expect } from "vitest";
import { storageToEditorHtml, editorHtmlToStorage } from "./richEditorFormat";

const rt = (s: string) => editorHtmlToStorage(storageToEditorHtml(s));

describe("richEditorFormat round trip", () => {
  const cases = [
    "plain text",
    "Find $\\frac{a}{b}$ now",
    "<b>x</b> and <i>y</i> and <u>z</u> and <s>w</s>",
    "a<br>b",
    "10<sup>-3</sup> and H<sub>2</sub>O",
    "a < b & c",
    "pic <img src=\"https://x.test/a.png\" alt=\"\"> end",
    "$$\\sqrt{x}$$",
    "<b>bold $x^2$ more</b>",
    "marker <span data-img=\"q1-stem-0\"></span> here",
    "$a<b$",
    "",
  ];
  for (const c of cases) {
    it(`round-trips ${JSON.stringify(c)}`, () => {
      expect(rt(c)).toBe(c);
    });
  }

  it("encodes math as spans", () => {
    expect(storageToEditorHtml("$x$")).toBe('<p><span data-math="x"></span></p>');
    expect(storageToEditorHtml("$$x$$")).toBe('<p><span data-math="x" data-display="true"></span></p>');
  });

  it("canonicalises strong/em and joins paragraphs with <br>", () => {
    expect(editorHtmlToStorage("<p><strong>a</strong></p><p><em>b</em></p>")).toBe("<b>a</b><br><i>b</i>");
  });

  it("drops empty formatting and trims edge breaks", () => {
    expect(editorHtmlToStorage("<p><strong></strong>hi<br></p>")).toBe("hi");
  });

  it("decodes entities from legacy storage", () => {
    expect(rt("Using I &amp; II")).toBe("Using I & II");
  });
});
