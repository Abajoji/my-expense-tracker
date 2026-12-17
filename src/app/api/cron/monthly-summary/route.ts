import { NextResponse, type NextRequest } from "next/server";
import { format, subMonths } from "date-fns";
import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "@/lib/supabase/env";
import { loadUserData } from "@/lib/server-data";
import { buildMonthlySummary } from "@/lib/summary";
import { appUrl, emailConfigured, sendEmail } from "@/lib/email";

export const maxDuration = 60;

function authorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  return Boolean(secret) && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

/**
 * Vercel Cron calls this on the 1st of each month. It emails last month's summary to users who
 * opted in. Uses the server-only secret key (never sent to browsers) and filters every query by
 * user id. Each user gets at most one email per month (tracked in last_summary_month).
 */
export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey || !emailConfigured()) return NextResponse.json({ error: "Not configured" }, { status: 503 });

  const admin = createClient(SUPABASE_URL, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const month = subMonths(new Date(), 1);
  const key = format(month, "yyyy-MM");
  const { data: rows, error } = await admin.from("user_settings").select("user_id, last_summary_month").eq("monthly_email", true).limit(1000);
  if (error) return NextResponse.json({ error: "Could not load subscribers" }, { status: 500 });

  let sent = 0, skipped = 0, failed = 0;
  for (const r of rows ?? []) {
    if (r.last_summary_month === key) { skipped++; continue; }
    try {
      const { data: profile } = await admin.from("profiles").select("email, display_name").eq("id", r.user_id).maybeSingle();
      if (!profile?.email) { skipped++; continue; }
      const data = await loadUserData(admin, r.user_id);
      const s = buildMonthlySummary({ ...data, name: profile.display_name }, month, appUrl());
      await sendEmail(profile.email, s.subject, s.html, s.text);
      await admin.from("user_settings").update({ last_summary_month: key }).eq("user_id", r.user_id);
      sent++;
    } catch {
      failed++; // Never log personal data; the counts are enough to spot a problem.
    }
  }
  return NextResponse.json({ month: key, sent, skipped, failed });
}
