/**
 * Minimal, dependency-free PDF writer (plain text, Helvetica, A4).
 * Produces a fully valid PDF 1.4 document with automatic pagination.
 */
export function buildPdf(title: string, body: string): Buffer {
  const PAGE_W = 595;
  const PAGE_H = 842;
  const MARGIN = 56;
  const FONT_SIZE = 11;
  const LINE_H = 15;
  const MAX_CHARS = 88;

  const wrap = (text: string): string[] => {
    const out: string[] = [];
    for (const rawLine of text.split("\n")) {
      let line = rawLine;
      if (line.length === 0) {
        out.push("");
        continue;
      }
      while (line.length > MAX_CHARS) {
        let cut = line.lastIndexOf(" ", MAX_CHARS);
        if (cut < 20) cut = MAX_CHARS;
        out.push(line.slice(0, cut));
        line = line.slice(cut).trimStart();
      }
      out.push(line);
    }
    return out;
  };

  const escapePdf = (s: string) =>
    s
      .replace(/[^\x20-\x7E]/g, "?") // WinAnsi-safe
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");

  const lines = wrap(body);
  const linesPerPage = Math.floor((PAGE_H - MARGIN * 2 - 30) / LINE_H);
  const pages: string[][] = [];
  for (let i = 0; i < Math.max(1, lines.length); i += linesPerPage) {
    pages.push(lines.slice(i, i + linesPerPage));
  }

  const objects: string[] = [];
  const addObj = (s: string) => {
    objects.push(s);
    return objects.length; // 1-indexed object id
  };

  // Reserve ids: 1 catalog, 2 pages, 3 font; page/contents after.
  const catalogId = 1;
  const pagesId = 2;
  const fontId = 3;
  objects.push("", "", "");

  const pageIds: number[] = [];
  for (const pageLines of pages) {
    let stream = "BT\n";
    let y = PAGE_H - MARGIN;
    stream += `/F1 16 Tf ${MARGIN} ${y} Td (${escapePdf(title)}) Tj\n`;
    y -= 26;
    stream += `/F1 ${FONT_SIZE} Tf\n`;
    for (const ln of pageLines) {
      stream += `${MARGIN} ${y} Td (${escapePdf(ln)}) Tj\n`;
      y -= LINE_H;
    }
    stream += "ET";
    const contentId = addObj(
      `<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}\nendstream`
    );
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds
    .map((id) => `${id} 0 R`)
    .join(" ")}] /Count ${pageIds.length} >>`;
  objects[fontId - 1] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`;

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((bodyStr, i) => {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += `${i + 1} 0 obj\n${bodyStr}\nendobj\n`;
  });
  const xrefStart = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  return Buffer.from(pdf, "utf8");
}
