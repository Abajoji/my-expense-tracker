import { NextResponse, type NextRequest } from "next/server";
import { parseISO, isValid } from "date-fns";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { answer } from "@/lib/assistant";
import { loadUserData } from "@/lib/server-data";
import { aiConfigured, askAI } from "@/lib/ai";
import { buildFinanceContext } from "@/lib/finance-context";
import type { AssistantAnswer } from "@/lib/assistant-shared";

export const maxDuration = 60;

const body = z.object({
  question: z.string().trim().min(1).max(500),
  history: z.array(z.object({ role: z.enum(["user", "bot"]), text: z.string().max(4000) })).max(20).optional(),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function POST(request: NextRequest) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ask a question (up to 500 characters)." }, { status: 400 });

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

  const rules = answer(parsed.data.question, data, today);
  // With an AI key, the AI agent answers (it can call calculation tools over this user's records);
  // without one, or if it fails or hits the free-tier limit, the built-in rule-based answer is used.
  let result: AssistantAnswer | null = null;
  // Clear spend/income logs are parsed instantly without AI; messy ones go to the AI below.
  if (rules.action?.type === "add_transactions") result = { ...rules, source: "rules" };
  if (!result && aiConfigured()) result = await askAI(parsed.data.question, parsed.data.history ?? [], buildFinanceContext(data, today), data, today);
  if (!result) result = { ...rules, source: "rules" };
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
