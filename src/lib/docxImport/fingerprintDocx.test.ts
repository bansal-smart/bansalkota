import { describe, expect, it } from "vitest";
import { fingerprintQuestion } from "@/lib/questionFingerprint";
import { docxImageResolver, fingerprintParsedQuestion } from "./fingerprintDocx";
import { replaceMarkersWithUrls } from "./uploadImages";
import type { ParsedDocxQuestion } from "./parseDocx";

const cropped = (bytes: number[], url: string): ParsedDocxQuestion => ({
  number: 1,
  type: "mcq-single",
  stemHtml: '<span data-img="im1"></span>',
  stemText: "",
  options: [0, 1, 2, 3].map((id) => ({ id, text: "" })),
  images: [{ id: "im1", contentType: "image/png", bytes: new Uint8Array(bytes), slot: "stem", publicUrl: url }],
  correctAnswer: 0,
  correctRaw: "1",
});

const savedRowHash = (q: ParsedDocxQuestion) =>
  fingerprintQuestion(
    { question_text: replaceMarkersWithUrls(q.stemHtml, q.images), options: q.options },
    { resolveImage: docxImageResolver(q.images) },
  ).contentHash;

describe("fingerprintParsedQuestion (cropped-picture papers)", () => {
  const signed = (b: string) => `https://x.supabase.co/storage/v1/object/sign/question-images/${b}/q1_stem_im1.png?token=t`;

  it("the preview fingerprint equals the fingerprint of the row that gets saved", () => {
    const q = cropped([9, 8, 7, 6], signed("batch-a"));
    expect(fingerprintParsedQuestion(q).contentHash).toBe(savedRowHash(q));
  });

  it("the same picture uploaded again (new batch, new URL) matches; a different picture does not", () => {
    const first = cropped([9, 8, 7, 6], signed("batch-a"));
    const again = cropped([9, 8, 7, 6], signed("batch-b"));
    const other = cropped([9, 8, 7, 5], signed("batch-b"));
    expect(savedRowHash(again)).toBe(savedRowHash(first));
    expect(fingerprintParsedQuestion(again).contentHash).toBe(savedRowHash(first));
    expect(fingerprintParsedQuestion(other).contentHash).not.toBe(savedRowHash(first));
  });
});
