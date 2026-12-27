import "server-only";
import type { AssistantAnswer } from "./assistant-shared";
import { TOOL_DECLARATIONS, runTool, type ToolData, type ToolState } from "./agent-tools";

/**
 * Optional AI "brain" using Google's Gemini API (free tier). It runs only on the server; the key
 * never reaches the browser. The model can call calculation tools over this user's own records
 * (agent-tools.ts). Nothing is written: proposed goals/budgets become buttons the user must tap.
 * Returns null when not configured or on any failure, so the caller falls back to the rule-based answers.
 */
export function aiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY);
}

const SYSTEM = `You are "Jarvis", the personal finance assistant inside the user's private expense-tracker app.
You get a JSON summary of ONLY this user's own records (amounts in their app currency) and tools that calculate over their full records.

How to work:
- Use the tools for any number you need (spending_summary, search_transactions, plan_target, what_if, debt_payoff, budget_suggestions). Never invent transactions, income, balances or accounts. If data is missing, say what to add in the app.
- Money targets ("I want 50k", "my friend wants 100k USD", "1 crore by 2030"): work for ANY amount. If the user did not say, ASK briefly before a full plan: target date, how much is already saved towards it, and (only if investing comes up) how comfortable they are with risk. If they have no complete month of data, also ask their monthly income and spending. You may give a quick first estimate with plan_target while asking.
- Once you have enough, call plan_target and show realistic paths: at current pace, and 1-2 faster timelines with the monthly amount, the gap, and which specific categories (from their own spending) or extra income would close it. Use what_if to check a concrete cut. Mention debts if they have high-interest ones (paying those first is often the best "return").
- If the target is in another currency than the app currency, say so and ask for or state the exchange rate you assume before converting; never pretend it is the same currency.
- If the user is telling you what they spent or received (not asking a question), call propose_transactions with one item per purchase, choosing their existing category names where they fit. Never say it was saved; they tap Save.
- When a goal is agreed, call propose_goal once. When the user wants a budget, call propose_budget once. Both only show a button; never say something was created or saved.
- You are not a licensed financial adviser: no specific stocks, funds, crypto or trades. For investing explain general principles (emergency fund first, high-interest debt first, diversified low-cost options, risk vs time horizon) and suggest a qualified adviser for specifics. Any return rate must be the user's choice, labelled as an assumption.
- No investment is free of loss. If asked for "no loss", "guaranteed" or "sure" returns, say plainly that nobody can promise that.
- To try investing, point to the Practice investing page: pretend money at real daily Indian fund prices, with a suggested mix, its risks, and put-in / withdraw buttons. Its "When to invest or withdraw" tab lists reasons from the user's own situation; never predict prices or name a day to buy or sell. You cannot invest or withdraw for the user, and the app never handles real money.
- The app has pages the user can open: Money plan (safe-to-spend today, payday split, subscriptions, side income), Grow money (emergency fund, costly debt first, SIP / gold / FD mix with projections, prepay-vs-invest, tax-saver reminders), EMIs & cards (due-date alerts, payoff plan). Point to them when relevant.
- Style: friendly, plain language, concrete amounts and months, under 200 words, no markdown headings or tables; short "-" bullet lines are fine. Use the user's currency.
- Finish by calling suggest_followups with up to 3 short questions the user might tap next, then give your answer as plain text.`;

export interface ChatTurn { role: "user" | "bot"; text: string }

type Part = { text?: string; functionCall?: { name: string; args?: Record<string, unknown>; id?: string }; thought?: boolean; [k: string]: unknown };
type Content = { role: string; parts: Part[] };

async function callModel(model: string, key: string, contents: Content[], signal: AbortSignal) {
  return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents,
      tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 2048 },
    }),
    signal,
    cache: "no-store",
  });
}

export async function askAI(question: string, history: ChatTurn[], context: unknown, data: ToolData, today: Date): Promise<AssistantAnswer | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const models = [...new Set([process.env.GEMINI_MODEL, "gemini-flash-latest", "gemini-3.6-flash", "gemini-3.5-flash-lite"].filter(Boolean) as string[])];
  const base: Content[] = [
    { role: "user", parts: [{ text: `My financial summary (JSON):\n${JSON.stringify(context)}` }] },
    { role: "model", parts: [{ text: "Got it. Ask me anything about your money." }] },
    ...history.slice(-10).map((h) => ({ role: h.role === "user" ? "user" : "model", parts: [{ text: h.text.slice(0, 1500) }] })),
    { role: "user", parts: [{ text: question }] },
  ];
  const deadline = AbortSignal.timeout(50000);

  for (const model of models) {
    const contents = [...base];
    const state: ToolState = {};
    try {
      for (let round = 0; round < 6; round++) {
        const res = await callModel(model, key, contents, deadline);
        if (res.status === 404 || (res.status === 400 && round === 0)) break; // model not available: try the next one
        if (!res.ok) return null; // quota / auth / outage: fall back to rules
        const json = (await res.json()) as { candidates?: { content?: Content }[] };
        const content = json.candidates?.[0]?.content;
        if (!content?.parts?.length) return null;
        contents.push({ role: "model", parts: content.parts }); // echoed back unchanged (keeps thought signatures)
        const calls = content.parts.filter((p) => p.functionCall);
        if (!calls.length) {
          const text = content.parts.filter((p) => p.text && !p.thought).map((p) => p.text).join("").trim().slice(0, 4000);
          if (!text) return null;
          return { text, suggestions: state.suggestions ?? [], action: state.action, source: "ai" };
        }
        contents.push({
          role: "user",
          parts: calls.map((p) => {
            let response: unknown;
            try { response = runTool(p.functionCall!.name, p.functionCall!.args ?? {}, data, today, state); } catch { response = { error: "calculation failed" }; }
            return { functionResponse: { name: p.functionCall!.name, ...(p.functionCall!.id ? { id: p.functionCall!.id } : {}), response: { result: response } } };
          }),
        });
      }
      if (contents.length > base.length) return null; // ran out of rounds
    } catch {
      return null;
    }
  }
  return null;
}
