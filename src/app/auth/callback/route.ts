import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/site";

// Handles PKCE links (email verification, password recovery) that carry ?code=...
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }
  const url = new URL("/login", origin);
  const desc = searchParams.get("error_description");
  if (desc) {
    url.searchParams.set("error", desc);
  } else if (code && next === "/reset-password") {
    url.searchParams.set("error", "Open the reset link in the same browser you requested it from, or request a new link.");
  } else if (code) {
    // Supabase verifies the email before redirecting here. If the link was opened on a
    // different device/browser, the session can't be created here, but the email is verified.
    url.searchParams.set("notice", "Your email is verified. Please log in.");
  } else {
    url.searchParams.set("error", "That link is invalid or has expired. Please try again.");
  }
  return NextResponse.redirect(url);
}
