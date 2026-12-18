import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { sendNotification, setVapidDetails } from "web-push";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";

export const maxDuration = 60;

function authorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  return Boolean(secret) && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

/**
 * Vercel Cron calls this once a day. The database function due_push_jobs() (guarded by a token
 * whose hash lives in a locked table) returns one ready-made notification per device that has
 * something due today or within its reminder window, and marks it sent so retries don't repeat.
 * No Supabase secret key is needed; only the publishable key plus the token.
 */
export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const token = process.env.DUE_ALERTS_TOKEN;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!token || !priv || !pub) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  setVapidDetails(process.env.NEXT_PUBLIC_SITE_URL || "https://my-expenses-hub.vercel.app", pub, priv);

  const db = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.rpc("due_push_jobs", { p_token: token });
  if (error) return NextResponse.json({ error: "Could not load alerts" }, { status: 500 });

  let sent = 0, removed = 0, failed = 0;
  for (const job of (data ?? []) as { endpoint: string; p256dh: string; auth: string; title: string; body: string }[]) {
    try {
      await sendNotification(
        { endpoint: job.endpoint, keys: { p256dh: job.p256dh, auth: job.auth } },
        JSON.stringify({ title: job.title, body: job.body, url: "/payoff" }),
        { TTL: 12 * 3600, urgency: "high" },
      );
      sent++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await db.rpc("drop_push_subscription", { p_token: token, p_endpoint: job.endpoint });
        removed++;
      } else failed++; // never log endpoints or message text
    }
  }
  return NextResponse.json({ sent, removed, failed });
}
