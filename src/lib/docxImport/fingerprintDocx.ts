// Fingerprints for Word-imported questions, with images compared by CONTENT.
//
// Most of the bank is cropped-picture questions (the whole question is one
// image), so the picture IS the question. An image is uploaded to a new path on
// every import, but its bytes are what the .docx holds — so hashing the bytes
// lets a re-uploaded paper match what is already in the bank.
import { fingerprintQuestion, hashBytes, stableImageRef, type Fingerprint } from "@/lib/questionFingerprint";
import type { DocxImage, ParsedDocxQuestion } from "./parseDocx";

const byteHashes = new WeakMap<DocxImage, string>();

/** Content hash of one parsed image (cached: hashing runs once per image). */
export const docxImageHash = (img: DocxImage): string => {
  let h = byteHashes.get(img);
  if (!h) {
    h = hashBytes(img.bytes);
    byteHashes.set(img, h);
  }
  return h;
};

/**
 * Resolver for `fingerprintQuestion`: maps an image reference to its content
 * hash — `marker:<id>` before upload, the uploaded (signed) URL after it.
 */
export const docxImageResolver = (images: DocxImage[]) => {
  const byId = new Map(images.map((i) => [i.id, i]));
  const byPath = new Map<string, DocxImage>();
  for (const i of images) if (i.publicUrl) byPath.set(stableImageRef(i.publicUrl), i);
  return (ref: string): string | undefined => {
    const img = ref.startsWith("marker:") ? byId.get(ref.slice("marker:".length)) : byPath.get(stableImageRef(ref));
    return img ? docxImageHash(img) : undefined;
  };
};

/**
 * Fingerprint of a parsed question as it WILL be saved — mirrors the bank row
 * the import builds: inline image markers stay in the stem; otherwise the first
 * stem-slot picture becomes question_image_url; numeric types have no options.
 */
export const fingerprintParsedQuestion = (q: ParsedDocxQuestion): Fingerprint => {
  const hasInline = /<span\s+data-img=|<img\b/i.test(q.stemHtml ?? "");
  const stemImg = hasInline ? undefined : q.images.find((i) => i.slot === "stem");
  return fingerprintQuestion(
    {
      question_text: q.stemHtml || q.stemText,
      options: q.type === "numerical" || q.type === "integer" ? [] : q.options,
      match_left: q.matchLeft ?? null,
      question_image_url: stemImg ? `marker:${stemImg.id}` : null,
    },
    { resolveImage: docxImageResolver(q.images) },
  );
};
