"use client";
import { useEffect, useState } from "react";
import { CalendarSync, Copy, RefreshCw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useApp } from "./app-context";
import { useToast } from "./toast";
import { Button, Card } from "./ui";

/** Private, auto-updating calendar link for Apple / Google (Android) / Outlook (Windows). */
export function CalendarSyncCard() {
  const { userId } = useApp();
  const toast = useToast();
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    createClient().from("calendar_feeds").select("token").maybeSingle().then(({ data }) => setToken(data?.token ?? null));
  }, []);

  async function create(reset = false) {
    setBusy(true);
    const supabase = createClient();
    if (reset) await supabase.from("calendar_feeds").delete().eq("user_id", userId);
    const { data, error } = await supabase.from("calendar_feeds").insert({ user_id: userId }).select("token").single();
    setBusy(false);
    if (error || !data) return toast("Couldn't create the calendar link. Try again.", "error");
    setToken(data.token);
    if (reset) toast("New link created. The old one stopped working; subscribe again with the new one.");
  }

  const host = typeof window !== "undefined" ? window.location.host : "";
  const https = token ? `https://${host}/api/calendar/feed/${token}.ics` : "";
  const webcal = token ? `webcal://${host}/api/calendar/feed/${token}.ics` : "";
  const links = token ? [
    { label: "iPhone / Mac", href: webcal },
    { label: "Google (Android)", href: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}` },
    { label: "Outlook (Windows)", href: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(https)}&name=${encodeURIComponent("My Expenses – due dates")}` },
  ] : [];

  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <CalendarSync className="mt-0.5 size-5 shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">Sync due dates to your calendar</h3>
          <p className="mt-1 text-xs text-muted">Adds every EMI, card and loan due day plus your recurring bills to your phone or PC calendar, with reminders 2 days and 1 day before. It updates by itself when you change something here.</p>
          {!token ? (
            <Button className="mt-3" size="sm" loading={busy} onClick={() => create()}>Create my calendar link</Button>
          ) : (
            <>
              <div className="mt-3 flex flex-wrap gap-2">
                {links.map((l) => (
                  <a key={l.label} href={l.href} target={l.href.startsWith("webcal") ? undefined : "_blank"} rel="noopener noreferrer" className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg">{l.label}</a>
                ))}
                <button onClick={() => navigator.clipboard.writeText(https).then(() => toast("Link copied")).catch(() => toast("Couldn't copy", "error"))} className="flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-surface-2"><Copy className="size-3.5" /> Copy link</button>
              </div>
              <ul className="mt-3 list-disc space-y-1 pl-4 text-[11px] text-muted">
                <li>Google Calendar ignores reminders in shared calendars: open Google Calendar settings → &quot;My Expenses – due dates&quot; → add notifications (e.g. 1 day and 2 days before).</li>
                <li>Calendars refresh every few hours, so a change here can take a while to show.</li>
                <li>Anyone with this link can see your due dates and amounts. Keep it private; <button onClick={() => create(true)} disabled={busy} className="inline-flex items-center gap-0.5 underline"><RefreshCw className="size-3" /> reset the link</button> if you shared it by mistake.</li>
              </ul>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}
