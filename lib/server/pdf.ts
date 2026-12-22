/** A tiny PDF writer: text pages only, which is all an evidence sheet needs. */
export interface Page { title: string; lines: string[] }

// The built-in PDF fonts use Windows-1252. Anything outside it is swapped or marked, never dropped silently.
const SWAP: Record<string, number> = { "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "…": 0x85 };
function encode(text: string) {
  return [...text.replaceAll("₹", "Rs. ").replaceAll("−", "-")].map((c) => {
    const code = SWAP[c] ?? c.codePointAt(0)!;
    if (code > 255 || code < 32) return "?";
    if (c === "(" || c === ")" || c === "\\") return `\\${c}`;
    return code < 127 ? c : `\\${code.toString(8).padStart(3, "0")}`;
  }).join("");
}
function wrap(text: string, width: number) {
  const out: string[] = [];
  let line = "";
  for (let word of text.split(/\s+/)) {
    while (word.length > width) { if (line) out.push(line); out.push(word.slice(0, width)); word = word.slice(width); line = ""; }
    if ((line + " " + word).trim().length > width) { out.push(line); line = word; } else line = (line + " " + word).trim();
  }
  if (line) out.push(line);
  return out.length ? out : [""];
}

export function makePdf(pages: Page[]): Uint8Array<ArrayBuffer> {
  const objects: string[] = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"];
  const kids: number[] = [];
  for (const { title, lines } of pages) {
    const rows = lines.flatMap((l) => wrap(l, 88)).slice(0, 44);
    const text = `BT /F1 16 Tf 56 780 Td (${encode(title)}) Tj ET BT /F2 11 Tf 16 TL 56 748 Td ${rows.map((r) => `(${encode(r)}) Tj T*`).join(" ")} ET`;
    objects.push(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${objects.length} 0 R >>`);
    kids.push(objects.length);
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.4\n";
  const at = objects.map((o, i) => { const pos = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return pos; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}
