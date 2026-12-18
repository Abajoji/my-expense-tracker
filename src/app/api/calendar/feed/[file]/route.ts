import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import { calendarFeed, type FeedBill, type FeedDebt } from "@/lib/due-dates";
import { formatMoney } from "@/lib/format";

/**
 * Private calendar subscription: /api/calendar/feed/<64-char token>.ics
 * Calendar apps fetch it without a login, so the random token is the credential. The database
 * function returns only due dates, names and amounts for that token's owner.
 */
export async function GET(request: NextRequest, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params;
  const token = file.replace(/\.ics$/i, "");
  if (!/^[0-9a-f]{64}$/.test(token)) return new NextResponse("Not found", { status: 404 });
  const db = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.rpc("calendar_feed_data", { p_token: token });
  if (error) return new NextResponse("Try again later", { status: 503 });
  if (!data) return new NextResponse("Not found", { status: 404 });
  const d = data as { currency: string; debts: FeedDebt[]; bills: FeedBill[] };
  const body = calendarFeed({ debts: d.debts ?? [], bills: d.bills ?? [], money: (n) => formatMoney(n, d.currency), appUrl: request.nextUrl.origin });
  return new NextResponse(body, {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="my-expenses-due-dates.ics"', "Cache-Control": "private, max-age=900", "X-Robots-Tag": "noindex" },
  });
}
