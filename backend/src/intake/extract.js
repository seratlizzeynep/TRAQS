// Text of an uploaded document (SW-36): text-based PDF or plain UTF-8 text, Turkish or English.
import { extractText as pdfText, getDocumentProxy } from "unpdf";

const SCANNED = "No text could be extracted. A scanned or image-only PDF is not supported.";

// Returns { text } or, for a document nothing can be read from, { reason, note } (C11, C21).
export async function extractDocument(bytes) {
  if (bytes.subarray(0, 5).toString("latin1") === "%PDF-") {
    let pages;
    try {
      pages = (await pdfText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: false })).text;
    } catch {
      return { reason: "damaged", note: "The PDF could not be read. It may be damaged or password protected." };
    }
    const text = pages.join("\n\n").trim();
    return text ? { text } : { reason: "scanned", note: SCANNED };
  }
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { reason: "unsupported", note: "Only PDF and UTF-8 text files are supported." };
  }
  if (text.includes("\0")) return { reason: "unsupported", note: "Only PDF and UTF-8 text files are supported." };
  return text.trim() ? { text: text.trim() } : { reason: "empty", note: "The document is empty." };
}

// Pieces of at most `size` characters, cut between paragraphs where possible, then lines, then words.
export function chunk(text, size = 3000) {
  const out = [];
  let rest = text.replace(/\r\n/g, "\n").trim();
  while (rest.length > size) {
    const head = rest.slice(0, size + 1);
    const cut = [head.lastIndexOf("\n\n"), head.lastIndexOf("\n"), head.lastIndexOf(" ")].find((i) => i > size / 2) ?? size;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}
