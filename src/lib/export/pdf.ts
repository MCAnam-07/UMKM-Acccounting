import { APP_IDENTITY, DEVELOPER_IDENTITY } from "@/lib/constants/developer";
import type { GeneratedReportPayload } from "@/lib/services/report-service";
import { formatDateId, formatRupiah } from "@/lib/utils/format";

function escapePdfText(input: string): string {
  // Sanitize to printable ASCII/WinAnsi and escape PDF string delimiters
  const ascii = input
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
  return ascii;
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(0, maxChars - 2))}..`;
}

/**
 * Generates a valid multi-page binary PDF 1.4 document with business header,
 * report period, formatted columns, right-aligned Rupiah figures, and developer footer.
 */
export function buildReportPdfBuffer(
  report: GeneratedReportPayload,
  businessName: string,
): Buffer {
  const pageWidth = 842; // A4 Landscape width in pt
  const pageHeight = 595; // A4 Landscape height in pt
  const marginX = 36;
  const usableWidth = pageWidth - marginX * 2;
  const rowsPerPage = 24;

  const colCount = Math.max(1, report.columns.length);
  const colWidth = Math.floor(usableWidth / colCount);
  const maxCharsPerCol = Math.max(10, Math.floor(colWidth / 5.4));

  const rowChunks: Array<typeof report.rows> = [];
  if (report.rows.length === 0) {
    rowChunks.push([]);
  } else {
    for (let i = 0; i < report.rows.length; i += rowsPerPage) {
      rowChunks.push(report.rows.slice(i, i + rowsPerPage));
    }
  }

  const pageStreams: string[] = [];

  rowChunks.forEach((chunk, pageIdx) => {
    const ops: string[] = [];

    // Header Banner
    ops.push("0.06 0.16 0.26 rg");
    ops.push(`${marginX} ${pageHeight - 76} ${usableWidth} 44 re f`);

    ops.push("1 1 1 rg");
    ops.push(`BT /F2 14 Tf ${marginX + 12} ${pageHeight - 52} Td (${escapePdfText(`${businessName} — ${report.title}`)}) Tj ET`);
    ops.push(`BT /F1 9 Tf ${marginX + 12} ${pageHeight - 67} Td (${escapePdfText(report.subtitle)}) Tj ET`);

    const genLabel = `Dicetak: ${formatDateId(report.generatedAt, "dd/MM/yyyy HH:mm")} | Hal ${pageIdx + 1}/${rowChunks.length}`;
    ops.push(`BT /F1 8 Tf ${pageWidth - marginX - 210} ${pageHeight - 52} Td (${escapePdfText(genLabel)}) Tj ET`);

    // Table Header Bar
    let cursorY = pageHeight - 102;
    ops.push("0.93 0.95 0.97 rg");
    ops.push(`${marginX} ${cursorY - 5} ${usableWidth} 18 re f`);
    ops.push("0.08 0.12 0.18 rg");

    report.columns.forEach((col, cIdx) => {
      const colX = marginX + cIdx * colWidth + 6;
      ops.push(
        `BT /F2 8.5 Tf ${colX} ${cursorY} Td (${escapePdfText(truncateText(col.label, maxCharsPerCol))}) Tj ET`,
      );
    });

    cursorY -= 20;

    if (chunk.length === 0) {
      ops.push("0.35 0.4 0.48 rg");
      ops.push(
        `BT /F1 9 Tf ${marginX + 8} ${cursorY} Td (Belum terdapat data transaksi pada rentang tanggal laporan ini.) Tj ET`,
      );
    } else {
      chunk.forEach((row, rIdx) => {
        if (rIdx % 2 === 1) {
          ops.push("0.98 0.985 0.995 rg");
          ops.push(`${marginX} ${cursorY - 4} ${usableWidth} 16 re f`);
        }
        ops.push("0.1 0.14 0.2 rg");

        report.columns.forEach((col, cIdx) => {
          const rawVal = row[col.key];
          let textVal = "";
          if (typeof rawVal === "number") {
            const isQtyCol = col.key.toLowerCase().includes("qty") || col.key.toLowerCase().includes("stok");
            textVal = isQtyCol ? String(rawVal) : formatRupiah(rawVal);
          } else {
            textVal = String(rawVal ?? "");
          }

          const clipped = truncateText(textVal, maxCharsPerCol);
          let colX = marginX + cIdx * colWidth + 6;
          if (col.align === "right") {
            const approxTextWidth = clipped.length * 4.5;
            colX = Math.max(colX, marginX + (cIdx + 1) * colWidth - approxTextWidth - 8);
          }

          const isSummaryRow =
            String(Object.values(row)[1] ?? "").startsWith("TOTAL") ||
            String(Object.values(row)[0] ?? "").startsWith("LABA") ||
            String(Object.values(row)[0] ?? "").startsWith("SALDO");
          const fontRef = isSummaryRow ? "/F2" : "/F1";

          ops.push(
            `BT ${fontRef} 8.2 Tf ${colX.toFixed(1)} ${cursorY} Td (${escapePdfText(clipped)}) Tj ET`,
          );
        });

        cursorY -= 16;
      });
    }

    // Footer Attribution
    ops.push("0.45 0.5 0.58 rg");
    const footerLine = `${APP_IDENTITY.name} | ${DEVELOPER_IDENTITY.attributionText} (GitHub: ${DEVELOPER_IDENTITY.githubUsername} | ${DEVELOPER_IDENTITY.email})`;
    ops.push(`BT /F1 7.5 Tf ${marginX} 22 Td (${escapePdfText(footerLine)}) Tj ET`);

    pageStreams.push(ops.join("\n"));
  });

  // Assemble PDF 1.4 object table
  // 1: Catalog, 2: Pages, 3: Font Helvetica (/F1), 4: Font Helvetica-Bold (/F2)
  const objects: string[] = [];
  const totalPages = pageStreams.length;
  const firstPageObjNum = 5;

  const kidsRefs = pageStreams
    .map((_, idx) => `${firstPageObjNum + idx * 2} 0 R`)
    .join(" ");

  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj");
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [ ${kidsRefs} ] /Count ${totalPages} >>\nendobj`,
  );
  objects.push(
    "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj",
  );
  objects.push(
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj",
  );

  pageStreams.forEach((streamContent, idx) => {
    const pageObjNum = firstPageObjNum + idx * 2;
    const contentObjNum = pageObjNum + 1;
    const byteLen = Buffer.byteLength(streamContent, "utf8");

    objects.push(
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj`,
    );
    objects.push(
      `${contentObjNum} 0 obj\n<< /Length ${byteLen} >>\nstream\n${streamContent}\nendstream\nendobj`,
    );
  });

  let pdfBody = "%PDF-1.4\n";
  const offsets: number[] = [0];

  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdfBody, "utf8"));
    pdfBody += `${obj}\n`;
  }

  const xrefOffset = Buffer.byteLength(pdfBody, "utf8");
  pdfBody += `xref\n0 ${objects.length + 1}\n`;
  pdfBody += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    pdfBody += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }

  pdfBody += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdfBody, "utf8");
}
