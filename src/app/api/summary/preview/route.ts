import { NextResponse } from "next/server";
import { subMonths } from "date-fns";
import { createClient } from "@/lib/supabase/server";
import { loadUserData } from "@/lib/server-data";
import { buildMonthlySummary } from "@/lib/summary";
import { appUrl, emailConfigured, sendEmail } from "@/lib/email";

/** Sends last month's summary to the signed-in user's own email address, right now. */
export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  if (!emailConfigured()) return NextResponse.json({ error: "Email sending isn't set up on the server yet." }, { status: 503 });
  try {
    const data = await loadUserData(supabase, user.id);
    const { data: profile } = await supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle();
    const s = buildMonthlySummary({ ...data, name: profile?.display_name }, subMonths(new Date(), 1), appUrl());
    await sendEmail(user.email, s.subject, s.html, s.text);
    return NextResponse.json({ ok: true, to: user.email }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't send the email." }, { status: 502 });
  }
}
