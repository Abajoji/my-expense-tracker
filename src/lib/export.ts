"use client";

export type Row = Record<string, string | number | null>;

function csvCell(v: string | number | null): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  // Neutralise spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(s) && typeof v === "string") s = "'" + s;
  if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function toCSV(rows: Row[], headers?: string[]): string {
  const cols = headers ?? (rows[0] ? Object.keys(rows[0]) : []);
  const lines = [cols.map(csvCell).join(",")];
  for (const r of rows) lines.push(cols.map((c) => csvCell(r[c] ?? null)).join(","));
  return "\uFEFF" + lines.join("\r\n");
}

export function download(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function downloadCSV(filename: string, rows: Row[], headers?: string[]) {
  download(filename, new Blob([toCSV(rows, headers)], { type: "text/csv;charset=utf-8" }));
}

export interface Sheet {
  name: string;
  rows: Row[];
  headers?: string[];
  moneyColumns?: string[];
}

export async function downloadXLSX(filename: string, sheets: Sheet[]) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "My Expense Tracker";
  wb.created = new Date();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31));
    const cols = s.headers ?? (s.rows[0] ? Object.keys(s.rows[0]) : []);
    ws.columns = cols.map((c) => ({ header: c, key: c, width: Math.max(12, Math.min(40, c.length + 4)) }));
    ws.getRow(1).font = { bold: true };
    for (const r of s.rows) {
      const safe: Record<string, string | number | null> = {};
      for (const c of cols) {
        const v = r[c] ?? null;
        safe[c] = typeof v === "string" && /^[=+\-@]/.test(v) ? "'" + v : v;
      }
      ws.addRow(safe);
    }
    for (const mc of s.moneyColumns ?? []) {
      const col = ws.getColumn(mc);
      col.numFmt = "#,##0.00";
    }
    ws.views = [{ state: "frozen", ySplit: 1 }];
  }
  const buf = await wb.xlsx.writeBuffer();
  download(filename, new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
}

/** Download a CSV from raw arrays (used for multi-section reports). */
export function downloadCSVArrays(filename: string, lines: (string | number | null)[][]) {
  const body = "\uFEFF" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n");
  download(filename, new Blob([body], { type: "text/csv;charset=utf-8" }));
}
