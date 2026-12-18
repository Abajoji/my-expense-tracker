/**
 * Turns everyday phrases into draft transactions, e.g.
 *   "spent 450 on swiggy and 200 petrol"      -> 2 expenses
 *   "chai 20 aur auto 80 yesterday by upi"    -> 2 expenses, yesterday, UPI
 *   "got salary 50k"                          -> 1 income
 * Nothing is saved here: the app shows the drafts and the user taps Save.
 * Categories come from the user's own history first (so a correction sticks for that merchant),
 * then from keywords, else a suggested new category that is only created on Save.
 */
import { format, subDays, previousDay, type Day } from "date-fns";
import type { Category, Transaction } from "./types";
import { CATEGORY_SUGGESTIONS } from "./types";
import { cents } from "./format";

export interface DraftTx {
  type: "expense" | "income";
  amount: number;
  description: string;
  category_id: string | null;
  /** Set when the best category doesn't exist yet; created only if the user saves. */
  new_category: { name: string; kind: "expense" | "income" | "both"; color: string } | null;
  transaction_date: string;
  payment_method: string | null;
}

const KEYWORDS: { names: string[]; words: RegExp }[] = [
  { names: ["Food", "Eating out", "Dining", "Restaurant", "Food & dining"], words: /swiggy|zomato|restaurant|hotel food|chai|tea|coffee|lunch|dinner|breakfast|snack|pizza|burger|biryani|dosa|idli|meal|cafe|starbucks|domino|kfc|mcdonald|juice|sweets|mithai|canteen|dhaba|food/ },
  { names: ["Groceries", "Grocery"], words: /grocer|vegetable|sabzi|sabji|milk|doodh|blinkit|zepto|bigbasket|instamart|dmart|kirana|fruit|ration|eggs|atta|rice|\bdal\b/ },
  { names: ["Transportation", "Transport", "Travel", "Fuel"], words: /petrol|fuel|diesel|cng|uber|ola|auto|rapido|metro|bus|cab|taxi|train|parking|toll|fastag|rickshaw/ },
  { names: ["Shopping"], words: /amazon|flipkart|myntra|meesho|ajio|nykaa|clothes|shirt|shoes|dress|shopping|mall|gift/ },
  { names: ["Utilities", "Bills"], words: /electric|electricity|current bill|light bill|water bill|gas|cylinder|lpg|recharge|wifi|wi-fi|internet|broadband|airtel|jio|vodafone|vi bill|dth|mobile bill|phone bill/ },
  { names: ["Rent"], words: /\brent\b|kiraya/ },
  { names: ["Healthcare", "Health", "Medical"], words: /medicine|medical|doctor|pharma|chemist|hospital|clinic|apollo|1mg|pharmeasy|dentist|lab test|tablet/ },
  { names: ["Entertainment"], words: /movie|cinema|pvr|inox|netflix|hotstar|spotify|prime video|game|concert|bookmyshow/ },
  { names: ["Subscriptions"], words: /subscription|membership|youtube premium|icloud|google one/ },
  { names: ["EMIs", "EMI", "Loan"], words: /\bemi\b|loan/ },
  { names: ["Credit card bill", "Credit card"], words: /card bill|credit card/ },
  { names: ["Education"], words: /fees|tuition|course|books?\b|school|college|udemy/ },
  { names: ["Personal expenses", "Personal care", "Personal"], words: /haircut|salon|parlour|parlor|spa|grooming|cosmetic/ },
  { names: ["Travel"], words: /flight|irctc|makemytrip|goibibo|trip|holiday|hotel stay|oyo/ },
  { names: ["Insurance"], words: /insurance|premium|lic\b/ },
];
const INCOME_KEYWORDS: { names: string[]; words: RegExp }[] = [
  { names: ["Salary"], words: /salary|payroll|stipend|wages/ },
  { names: ["Freelance", "Side income"], words: /freelance|client|project payment|gig/ },
  { names: ["Refund", "Refunds"], words: /refund|cashback|reversal/ },
  { names: ["Interest"], words: /interest|dividend/ },
];

const INCOME_HINT = /\b(got|received|recieved|credited|earned|income|salary|refund|cashback|mila|aaya|aayi)\b/;
const QUESTION = /^(how|what|when|where|why|which|who|show|list|compare|am i|did i|do i|does|can|could|should|would|is|are|will|tell|give|explain|help|plan|i want|i need|my target|want to|need to|suggest)\b/;
const VERB = /\b(spent|spend|paid|pay|bought|buy|purchased|gave|kharcha|kharch|diya|diye|liya|liye|got|received|recieved|credited|earned|cost|for|on)\b/;
const STOP = new Set(["spent", "spend", "paid", "pay", "bought", "buy", "purchased", "gave", "on", "for", "at", "to", "the", "a", "an", "of", "in", "my", "i", "rs", "rs.", "inr", "rupees", "rupee", "bucks", "kharcha", "kharch", "diya", "diye", "liya", "liye", "ke", "ka", "ki", "ko", "mein", "me", "pe", "par", "today", "yesterday", "kal", "aaj", "got", "received", "recieved", "credited", "earned", "was", "is", "via", "by", "using", "with", "through", "upi", "gpay", "phonepe", "paytm", "cash", "card", "credit", "debit", "and", "also", "then", "spent:", "mila", "aaya", "aayi", "worth", "total", "around", "about", "approx", "dala", "dalwaya", "bhara", "bharwaya", "kiya", "kar", "karke", "hai", "tha", "thi", "wala", "wali"]);

const AMOUNT = /(?:₹|rs\.?|inr|\$)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(k|thousand|lakh|lakhs|lac)?\b(?!\s*(?:am|pm|th|st|nd|rd|%|months?|years?|days?|weeks?|hrs?|hours?|mins?|minutes?|kg|km|litres?|liters?|ltr|l\b))/gi;

function parseAmountToken(m: RegExpMatchArray): number | null {
  const n = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(n) || n <= 0) return null;
  const u = (m[2] ?? "").toLowerCase();
  const v = u === "k" || u === "thousand" ? n * 1e3 : u.startsWith("la") ? n * 1e5 : n;
  return v > 0 && v < 1e10 ? cents(v) : null;
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

/** Does this look like the user logging money rather than asking a question? */
export function isSpendLog(text: string) {
  const q = text.toLowerCase().trim();
  if (!q || q.includes("?") || QUESTION.test(q)) return false;
  const amounts = [...q.matchAll(AMOUNT)].filter((m) => parseAmountToken(m) !== null);
  if (!amounts.length) return false;
  // "spent 450 on x", "x 450", "450 x" (short phrases)
  if (VERB.test(q) || INCOME_HINT.test(q)) return true;
  return q.split(/\s+/).length <= 12 && /[a-z]/.test(q.replace(AMOUNT, ""));
}

function findDate(q: string, today: Date): string {
  if (/day before yesterday|parso/.test(q)) return format(subDays(today, 2), "yyyy-MM-dd");
  if (/yesterday|\bkal\b|last night/.test(q)) return format(subDays(today, 1), "yyyy-MM-dd");
  const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const wd = q.match(/\b(?:on |last )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
  if (wd) return format(previousDay(today, days.indexOf(wd[1]) as Day), "yyyy-MM-dd");
  const ago = q.match(/(\d{1,2}) days? ago/);
  if (ago) return format(subDays(today, Number(ago[1])), "yyyy-MM-dd");
  return format(today, "yyyy-MM-dd");
}

function findPayment(q: string): string | null {
  if (/\b(upi|gpay|google pay|phonepe|phone pe|paytm|bhim)\b/.test(q)) return "UPI";
  if (/credit card|\bcc\b/.test(q)) return "Credit card";
  if (/debit card/.test(q)) return "Debit card";
  if (/\bcard\b/.test(q)) return "Card";
  if (/\bcash\b|nakad/.test(q)) return "Cash";
  if (/net ?banking|neft|imps|bank transfer/.test(q)) return "Bank transfer";
  return null;
}

/** Most common category the user picked before for this description (their own corrections win). */
export function merchantMemory(history: Pick<Transaction, "description" | "category_id" | "type">[]) {
  const counts = new Map<string, Map<string, number>>();
  for (const t of history) {
    if (!t.category_id) continue;
    const k = `${t.type}:${norm(t.description)}`;
    const m = counts.get(k) ?? new Map<string, number>();
    m.set(t.category_id, (m.get(t.category_id) ?? 0) + 1);
    counts.set(k, m);
  }
  const best = new Map<string, string>();
  for (const [k, m] of counts) best.set(k, [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]);
  return best;
}

export function guessCategory(description: string, type: "expense" | "income", categories: Category[], memory: Map<string, string>): Pick<DraftTx, "category_id" | "new_category"> {
  const d = norm(description);
  const remembered = memory.get(`${type}:${d}`) ?? [...memory.entries()].find(([k]) => k.startsWith(`${type}:`) && d && (k.slice(type.length + 1).split(" ")[0] === d.split(" ")[0]))?.[1];
  if (remembered && categories.some((c) => c.id === remembered)) return { category_id: remembered, new_category: null };
  const usable = categories.filter((c) => c.kind === "both" || c.kind === type);
  const direct = usable.find((c) => d && (norm(c.name) === d || d.split(" ").includes(norm(c.name))));
  if (direct) return { category_id: direct.id, new_category: null };
  for (const g of type === "income" ? INCOME_KEYWORDS : KEYWORDS) {
    if (!g.words.test(d)) continue;
    const hit = usable.find((c) => g.names.some((n) => norm(c.name) === norm(n))) ?? usable.find((c) => g.names.some((n) => norm(c.name).includes(norm(n)) || norm(n).includes(norm(c.name))));
    if (hit) return { category_id: hit.id, new_category: null };
    const sug = CATEGORY_SUGGESTIONS.find((s) => g.names.some((n) => norm(s.name) === norm(n)));
    return { category_id: null, new_category: { name: g.names[0], kind: type === "income" ? "income" : (sug?.kind === "both" ? "both" : "expense"), color: sug?.color ?? "#78716c" } };
  }
  return { category_id: null, new_category: null };
}

const tidy = (s: string) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
};

/** Splits a phrase into draft transactions. Returns [] when nothing usable was found. */
export function parseSpends(text: string, categories: Category[], history: Pick<Transaction, "description" | "category_id" | "type">[], today = new Date()): DraftTx[] {
  const q = text.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim().slice(0, 500);
  const date = findDate(q, today);
  const payment = findPayment(q);
  const memory = merchantMemory(history);
  const globalIncome = INCOME_HINT.test(q) && !/\b(spent|paid|bought|kharcha)\b/.test(q);
  const parts = q.split(/\s*(?:,(?!\d)|;|\n|\+|&|\band\b|\baur\b|\bplus\b|\balso\b|\bthen\b)\s*/).filter(Boolean);
  const out: DraftTx[] = [];
  let pendingWords: string[] = [];
  for (const part of parts) {
    const amounts = [...part.matchAll(AMOUNT)].map((m) => ({ m, v: parseAmountToken(m) })).filter((x) => x.v !== null);
    const words = part.replace(AMOUNT, " ").replace(/\b(day before yesterday|last night|\d{1,2} days? ago|on (sunday|monday|tuesday|wednesday|thursday|friday|saturday)|google pay|phone pe|credit card|debit card|net ?banking|bank transfer)\b/g, " ")
      .split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}&'-]/gu, "")).filter((w) => w && !STOP.has(w) && !/^(sunday|monday|tuesday|wednesday|thursday|friday|saturday)$/.test(w));
    if (!amounts.length) { pendingWords = [...pendingWords, ...words]; continue; }
    // "200 petrol 300 food" or "petrol 200 food 300" inside one part: pair each amount with its words
    if (amounts.length > 1) {
      const tokens = part.split(/\s+/).map((tk) => {
        const m = [...tk.matchAll(AMOUNT)][0];
        const v = m && m[0].replace(/\s/g, "").length === tk.replace(/[^\p{L}\p{N}.,₹$]/gu, "").length ? parseAmountToken(m) : null;
        return v !== null ? { amount: v } : { word: tk.replace(/[^\p{L}\p{N}&'-]/gu, "").toLowerCase() };
      }).filter((t) => "amount" in t || (t.word && !STOP.has(t.word)));
      const amountFirst = tokens.length > 0 && "amount" in tokens[0];
      const pairs: { amount: number; words: string[] }[] = [];
      let words: string[] = [];
      for (const t of tokens) {
        if ("amount" in t) {
          if (amountFirst) pairs.push({ amount: t.amount!, words: [] });
          else { pairs.push({ amount: t.amount!, words }); words = []; }
        } else if (amountFirst && pairs.length) pairs[pairs.length - 1].words.push(t.word!);
        else words.push(t.word!);
      }
      if (!amountFirst && words.length && pairs.length && !pairs[pairs.length - 1].words.length) pairs[pairs.length - 1].words = words;
      for (const p of pairs) out.push(build(p.amount, p.words));
    } else {
      const desc = words.length ? words : pendingWords;
      out.push(build(amounts[0].v!, desc));
    }
    pendingWords = [];
  }
  return out.filter((d) => d.amount > 0);

  function build(amount: number, words: string[]): DraftTx {
    const description = tidy(words.join(" ")) || (globalIncome ? "Income" : "Expense");
    const type: "expense" | "income" = globalIncome || INCOME_KEYWORDS.some((g) => g.words.test(description.toLowerCase())) && !/\b(spent|paid|bought)\b/.test(q) ? "income" : "expense";
    return { type, amount, description: description.slice(0, 200), ...guessCategory(description, type, categories, memory), transaction_date: date, payment_method: payment };
  }
}
