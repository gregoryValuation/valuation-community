// Shared CSV/XLSX export helpers for the Financials tab and the Tear
// Sheet — both just need to turn a grid of already-formatted strings
// into a downloaded file, nothing more.

export type ExportSheet = { name: string; rows: (string | number | null)[][] };

function csvCell(v: string | number | null): string {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** One CSV per export — multiple sheets are concatenated with a blank
 * line between them, since CSV has no concept of separate sheets. */
export function downloadCsv(filename: string, sheets: ExportSheet[]) {
  const blocks = sheets.map((sheet) => sheet.rows.map((r) => r.map(csvCell).join(",")).join("\n"));
  const csv = blocks.join("\n\n");
  triggerDownload(new Blob([csv], { type: "text/csv;charset=utf-8;" }), filename);
}

export async function downloadXlsx(filename: string, sheets: ExportSheet[]) {
  const XLSX = await import("xlsx");
  const workbook = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const worksheet = XLSX.utils.aoa_to_sheet(sheet.rows);
    // Excel sheet names cap at 31 chars and can't repeat.
    const name = sheet.name.slice(0, 31) || "Sheet";
    XLSX.utils.book_append_sheet(workbook, worksheet, name);
  }
  XLSX.writeFile(workbook, filename);
}
