import "server-only";
import { classify, fundStats, type FundPrice, type NavPoint } from "./practice";

/**
 * Daily prices (NAVs) of Indian mutual funds from mfapi.in: free, no key. Only a fund number or
 * search words are sent, never anything about the user.
 */
const BASE = process.env.FUND_API_URL || "https://api.mfapi.in";
const HOUR = 3600;

/** "24-12-2026" -> "2026-12-24" */
function isoDate(d: unknown) {
  const m = typeof d === "string" ? d.match(/^(\d{2})-(\d{2})-(\d{4})$/) : null;
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** Latest price and past ups and downs, or null when the source is down or has no usable price. */
export async function getFund(code: number): Promise<FundPrice | null> {
  try {
    const res = await fetch(`${BASE}/mf/${code}`, { next: { revalidate: 3 * HOUR }, signal: AbortSignal.timeout(12000) });
    if (!res.ok) return null;
    const json = (await res.json()) as { meta?: { scheme_name?: string; scheme_category?: string }; data?: { date?: string; nav?: string }[] };
    const points: NavPoint[] = [];
    for (const r of json.data ?? []) {
      const date = isoDate(r.date);
      const nav = Number(r.nav);
      if (date && Number.isFinite(nav) && nav > 0) points.push({ date, nav });
    }
    const name = json.meta?.scheme_name?.trim().slice(0, 200);
    if (!points.length || !name) return null;
    const last = points.reduce((a, b) => (b.date > a.date ? b : a));
    const category = json.meta?.scheme_category ?? "";
    return { code, name, category, cls: classify(category, name), nav: last.nav, navDate: last.date, stats: fundStats(points) };
  } catch {
    return null;
  }
}

export async function searchFunds(q: string): Promise<{ code: number; name: string }[] | null> {
  try {
    const res = await fetch(`${BASE}/mf/search?q=${encodeURIComponent(q)}`, { next: { revalidate: 24 * HOUR }, signal: AbortSignal.timeout(12000) });
    if (!res.ok) return null;
    const json = (await res.json()) as { schemeCode?: number; schemeName?: string }[];
    if (!Array.isArray(json)) return null;
    // Direct plans have lower fees, and growth options reinvest payouts, so their price tells the whole story.
    return json
      .filter((s) => Number.isInteger(s.schemeCode) && typeof s.schemeName === "string" && /direct/i.test(s.schemeName) && /growth/i.test(s.schemeName))
      .slice(0, 15)
      .map((s) => ({ code: s.schemeCode!, name: s.schemeName!.slice(0, 200) }));
  } catch {
    return null;
  }
}
