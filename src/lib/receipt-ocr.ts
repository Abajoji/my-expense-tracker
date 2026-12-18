/**
 * Reads merchant, total and date from OCR text of a shop receipt. Pure function so it can be tested;
 * the OCR itself runs in the browser (tesseract.js) and the photo never leaves the device for this.
 */
import { format, isValid, parse } from "date-fns";

const TOTAL = /(grand\s*total|net\s*(?:amount|payable|total)|total\s*(?:amount|payable|due)?|amount\s*(?:paid|payable|due)|to\s*pay|balance\s*due|bill\s*amount|total\s*rs)/i;
const MONEY = /(?:₹|rs\.?|inr|\$|€|£)?\s*(\d{1,3}(?:[,\s]\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/gi;
const SKIP_MERCHANT = /(tax\s*invoice|invoice|receipt|bill\s*no|gstin|gst|phone|tel|date|time|cash\s*memo|welcome|thank)/i;

const toNum = (s: string) => Number(s.replace(/[,\s]/g, ""));

export function parseReceiptText(text: string, today = new Date()) {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  // Total: the largest amount on a "total" line (ignoring subtotal/tax lines), else the largest amount overall.
  let total: number | null = null;
  for (const l of lines) {
    if (!TOTAL.test(l) || /sub\s*-?\s*total|tax|gst|discount|saving|qty|items?/i.test(l)) continue;
    for (const m of l.matchAll(MONEY)) {
      const v = toNum(m[1]);
      if (Number.isFinite(v) && v > 0 && v < 1e8 && (total === null || v > total)) total = v;
    }
  }
  if (total === null) {
    const all = lines.flatMap((l) => [...l.matchAll(MONEY)].filter((m) => /[.,]\d{2}\b/.test(m[0]) || /₹|rs|inr|\$/i.test(m[0])).map((m) => toNum(m[1]))).filter((v) => v > 0 && v < 1e8);
    total = all.length ? Math.max(...all) : null;
  }
  // Date: dd/mm/yyyy, dd-mm-yy, dd.mm.yyyy, yyyy-mm-dd, 12 Dec 2026
  let date: string | null = null;
  const patterns: [RegExp, string[]][] = [
    [/\b(\d{4}-\d{2}-\d{2})\b/, ["yyyy-MM-dd"]],
    [/\b(\d{1,2}[/.-]\d{1,2}[/.-]\d{4})\b/, ["d/M/yyyy", "d-M-yyyy", "d.M.yyyy"]],
    [/\b(\d{1,2}[/.-]\d{1,2}[/.-]\d{2})\b/, ["d/M/yy", "d-M-yy", "d.M.yy"]],
    [/\b(\d{1,2}\s*[A-Za-z]{3,9}\s*,?\s*\d{4})\b/, ["d MMM yyyy", "d MMMM yyyy", "dMMMyyyy"]],
  ];
  outer: for (const l of lines) for (const [re, fmts] of patterns) {
    const m = l.match(re);
    if (!m) continue;
    for (const f of fmts) {
      const d = parse(m[1].replace(/,/g, ""), f, today);
      if (isValid(d) && d <= today && d.getFullYear() > today.getFullYear() - 2) { date = format(d, "yyyy-MM-dd"); break outer; }
    }
  }
  const merchant = lines.slice(0, 6).find((l) => /[a-z]{3}/i.test(l) && !SKIP_MERCHANT.test(l) && !/^\d/.test(l) && l.replace(/[^a-z]/gi, "").length >= 3) ?? null;
  return { merchant: merchant ? merchant.replace(/[^\p{L}\p{N}&'. -]/gu, "").trim().slice(0, 60) : null, total: total !== null ? Math.round(total * 100) / 100 : null, date };
}
