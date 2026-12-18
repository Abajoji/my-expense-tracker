"use client";
/** Phone / desktop alerts via Web Push. The public VAPID key is safe in the browser. */
import { createClient } from "./supabase/client";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

export type PushState = "unsupported" | "needs-install" | "denied" | "off" | "on";

const isIOS = () => typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);
const standalone = () => typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

function keyBytes(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration() {
  const existing = await navigator.serviceWorker.getRegistration("/");
  return existing ?? navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
}

export async function pushState(): Promise<PushState> {
  if (typeof window === "undefined" || !PUBLIC_KEY) return "unsupported";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return isIOS() && !standalone() ? "needs-install" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    return sub && Notification.permission === "granted" ? "on" : "off";
  } catch {
    return "off";
  }
}

/** Asks permission (must run from a tap), subscribes this device and saves it for the signed-in user. */
export async function enablePush(userId: string): Promise<string | null> {
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return "Notifications are blocked. Allow them for this site in your browser or phone settings.";
    const reg = await registration();
    await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY) }));
    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return "This browser didn't return a push subscription.";
    const time_zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const supabase = createClient();
    await supabase.from("push_subscriptions").delete().eq("endpoint", json.endpoint); // re-register cleanly (own rows only, via RLS)
    const { error } = await supabase.from("push_subscriptions").insert({ user_id: userId, endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth, time_zone });
    if (error) return error.code === "23505" ? "This device is already set up for another account. Log out there first." : "Couldn't save this device. Try again.";
    return null;
  } catch {
    return "Couldn't turn on alerts on this device.";
  }
}

export async function disablePush(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await createClient().from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
      await sub.unsubscribe();
    }
  } catch {
    /* nothing to undo */
  }
}

/** Shows a local notification so the user can check alerts work on this device. */
export async function testNotification(body: string) {
  const reg = await registration();
  await navigator.serviceWorker.ready;
  await reg.showNotification("My Expenses alerts are on", { body, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", tag: "test" });
}
