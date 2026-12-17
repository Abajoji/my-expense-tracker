import { format as fmt, parseISO } from "date-fns";

export function formatMoney(value: number, currency = "USD", opts: { compact?: boolean; sign?: boolean } = {}) {
  const n = Number.isFinite(value) ? value : 0;
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      notation: opts.compact ? "compact" : "standard",
      maximumFractionDigits: opts.compact ? 1 : 2,
      minimumFractionDigits: opts.compact ? 0 : 2,
      signDisplay: opts.sign ? "exceptZero" : "auto",
    }).format(n);
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}

export function formatDate(iso: string | null | undefined, pattern = "MM/dd/yyyy") {
  if (!iso) return "";
  try {
    return fmt(parseISO(iso), pattern);
  } catch {
    return iso;
  }
}

/** Round to cents safely. */
export function cents(n: number) {
  return Math.round(n * 100) / 100;
}

export function pct(part: number, whole: number) {
  if (!whole || whole <= 0) return 0;
  return (part / whole) * 100;
}
