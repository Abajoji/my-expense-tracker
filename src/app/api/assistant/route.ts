import { NextResponse, type NextRequest } from "next/server";
import { parseISO, isValid } from "date-fns";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { answer } from "@/lib/assistant";
import { loadUserData } from "@/lib/server-data";

const body = z.object({
  question: z.string().trim().min(1).max(300),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function POST(request: NextRequest) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ask a question (up to 300 characters)." }, { status: 400 });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });

  // All queries run as the user, so RLS limits them to the user's own rows.
  let data;
  try {
    data = await loadUserData(supabase, user.id);
  } catch {
    return NextResponse.json({ error: "Could not load your data." }, { status: 500 });
  }

  let today = new Date();
  if (parsed.data.today) {
    const d = parseISO(parsed.data.today);
    if (isValid(d)) today = d;
  }

  const result = answer(parsed.data.question, data, today);
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
