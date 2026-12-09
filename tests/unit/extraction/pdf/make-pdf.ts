/**
 * 运行时生成极小 PDF，避免把二进制 fixture 提交进仓库。
 *
 * 只覆盖测试需要的子集：Type1 Helvetica、单/多页、每行一个 BT/ET 文本块。
 * xref 偏移按 ASCII 字节数计算，正文里不要放非 ASCII 字符。
 */

export interface PdfFixturePage {
  /** 每行一个文本块，12pt，行距 14。 */
  lines?: string[];
  /** 画一个灰色矩形模拟扫描页，不产生文本层。 */
  blank?: boolean;
}

export interface PdfFixtureInfo {
  title?: string;
  author?: string;
}

function escapePdfText(text: string): string {
  return text.replace(/\\/gu, "\\\\").replace(/\(/gu, "\\(").replace(/\)/gu, "\\)");
}

function contentForPage(page: PdfFixturePage): string {
  if (page.blank || !page.lines?.length) {
    return "q 0.9 0.9 0.9 rg 0 0 612 792 re f Q\n";
  }
  const blocks = page.lines.map((line, index) => {
    const y = 720 - index * 14;
    return `BT /F1 12 Tf 1 0 0 1 72 ${y} Tm (${escapePdfText(line)}) Tj ET`;
  });
  return `${blocks.join("\n")}\n`;
}

export function buildPdf(pages: PdfFixturePage[], info: PdfFixtureInfo = {}): Uint8Array {
  const pageSpecs = pages.length > 0 ? pages : [{ blank: true }];

  // 对象编号：1 Catalog、2 Pages、3 Font、之后每页 Page + Contents。
  const objects: string[] = [];
  objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  const kids = pageSpecs.map((_, index) => `${4 + index * 2} 0 R`).join(" ");
  objects[1] = `<< /Type /Pages /Kids [${kids}] /Count ${pageSpecs.length} >>`;
  objects[2] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";

  pageSpecs.forEach((page, index) => {
    const pageObject = 4 + index * 2;
    const contentObject = pageObject + 1;
    const content = contentForPage(page);
    objects[pageObject - 1] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ` +
      `/Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObject} 0 R >>`;
    objects[contentObject - 1] = `<< /Length ${content.length} >>\nstream\n${content}endstream`;
  });

  const infoFields: string[] = [];
  if (info.title !== undefined) infoFields.push(`/Title (${escapePdfText(info.title)})`);
  if (info.author !== undefined) infoFields.push(`/Author (${escapePdfText(info.author)})`);
  const infoObject = infoFields.length > 0 ? objects.length + 1 : undefined;
  if (infoObject !== undefined) objects.push(`<< ${infoFields.join(" ")} >>`);

  const header = "%PDF-1.4\n";
  const offsets: number[] = [];
  let body = "";
  let cursor = header.length;
  objects.forEach((object, index) => {
    offsets.push(cursor);
    const chunk = `${index + 1} 0 obj\n${object}\nendobj\n`;
    body += chunk;
    cursor += chunk.length;
  });

  const xrefOffset = cursor;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    xref += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  const infoRef = infoObject !== undefined ? ` /Info ${infoObject} 0 R` : "";
  const trailer =
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R${infoRef} >>\n` +
    `startxref\n${xrefOffset}\n%%EOF\n`;

  return new TextEncoder().encode(header + body + xref + trailer);
}
