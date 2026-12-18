"use client";
import { PAY_FREQUENCY_LABELS, PAYS_PER_MONTH, WEEKDAYS, type PayFrequency } from "@/lib/money-plan";
import type { UserSettings } from "@/lib/types";
import { Field, Input, Select } from "./ui";

export interface PayForm { frequency: PayFrequency; day: string; day2: string; weekday: string; anchor: string; pay: string }
export type PayPatch = Pick<UserSettings, "pay_frequency" | "payday_day" | "payday_day2" | "pay_weekday" | "pay_anchor" | "monthly_income">;

const round2 = (n: number) => Math.round(n * 100) / 100;
const dayOk = (s: string) => /^\d{1,2}$/.test(s.trim()) && Number(s) >= 1 && Number(s) <= 31;

export const EMPTY_PAY: PayForm = { frequency: "monthly", day: "", day2: "", weekday: "", anchor: "", pay: "" };

export function payFormFromSettings(s: UserSettings): PayForm {
  const frequency = (s.pay_frequency || "monthly") as PayFrequency;
  const monthly = s.monthly_income != null ? Number(s.monthly_income) : null;
  return {
    frequency,
    day: s.payday_day ? String(s.payday_day) : "",
    day2: s.payday_day2 ? String(s.payday_day2) : "",
    weekday: s.pay_weekday != null ? String(s.pay_weekday) : "",
    anchor: s.pay_anchor ?? "",
    pay: monthly != null ? String(round2(monthly / PAYS_PER_MONTH[frequency])) : "",
  };
}

/** Checks the form and turns it into settings columns. Empty fields are allowed (saved as not set). */
export function payFormToPatch(f: PayForm): { patch: PayPatch } | { error: string } {
  const payText = f.pay.replace(/,/g, "").trim();
  if (payText && !/^\d{1,12}(\.\d{1,2})?$/.test(payText)) return { error: "Pay must be a number." };
  if (f.day.trim() && !dayOk(f.day)) return { error: "Payday must be a day of the month, 1 to 31." };
  if (f.frequency === "twice_monthly" && f.day2.trim() && !dayOk(f.day2)) return { error: "The second payday must be 1 to 31." };
  if (f.frequency === "biweekly" && f.anchor && !/^\d{4}-\d{2}-\d{2}$/.test(f.anchor)) return { error: "Pick a recent payday." };
  const usesDay = f.frequency === "monthly" || f.frequency === "twice_monthly";
  return {
    patch: {
      pay_frequency: f.frequency,
      payday_day: usesDay && f.day.trim() ? Number(f.day) : null,
      payday_day2: f.frequency === "twice_monthly" && f.day2.trim() ? Number(f.day2) : null,
      pay_weekday: f.frequency === "weekly" && f.weekday !== "" ? Number(f.weekday) : null,
      pay_anchor: f.frequency === "biweekly" && f.anchor ? f.anchor : null,
      monthly_income: payText ? round2(Number(payText) * PAYS_PER_MONTH[f.frequency]) : null,
    },
  };
}

export const samePatch = (a: PayPatch, s: UserSettings) =>
  (a.pay_frequency ?? "monthly") === (s.pay_frequency ?? "monthly") && a.payday_day === (s.payday_day ?? null) && a.payday_day2 === (s.payday_day2 ?? null) &&
  a.pay_weekday === (s.pay_weekday ?? null) && a.pay_anchor === (s.pay_anchor ?? null) &&
  a.monthly_income === (s.monthly_income != null ? Number(s.monthly_income) : null);

/** How often and when someone is paid, plus their usual pay each payday. */
export function PayScheduleFields({ value, onChange, onCommit }: { value: PayForm; onChange: (f: PayForm) => void; onCommit?: (f: PayForm) => void }) {
  const set = (k: keyof PayForm, commit = false) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const next = { ...value, [k]: e.target.value } as PayForm;
    onChange(next);
    if (commit) onCommit?.(next);
  };
  const blur = () => onCommit?.(value);
  const f = value.frequency;
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="How often are you paid?" className="col-span-2 sm:col-span-1">
        <Select value={f} onChange={set("frequency", true)}>
          {(Object.keys(PAY_FREQUENCY_LABELS) as PayFrequency[]).map((k) => <option key={k} value={k}>{PAY_FREQUENCY_LABELS[k]}</option>)}
        </Select>
      </Field>
      <Field label="Usual pay each payday" className="col-span-2 sm:col-span-1">
        <Input inputMode="decimal" value={value.pay} onChange={set("pay")} onBlur={blur} placeholder="e.g. 50000" />
      </Field>
      {f === "monthly" && (
        <Field label="Day of the month" className="col-span-2 sm:col-span-1"><Input inputMode="numeric" value={value.day} onChange={set("day")} onBlur={blur} placeholder="e.g. 1" /></Field>
      )}
      {f === "twice_monthly" && (
        <>
          <Field label="First payday"><Input inputMode="numeric" value={value.day} onChange={set("day")} onBlur={blur} placeholder="e.g. 15" /></Field>
          <Field label="Second payday" hint="31 means the last day of the month."><Input inputMode="numeric" value={value.day2} onChange={set("day2")} onBlur={blur} placeholder="e.g. 31" /></Field>
        </>
      )}
      {f === "weekly" && (
        <Field label="Payday" className="col-span-2 sm:col-span-1">
          <Select value={value.weekday} onChange={set("weekday", true)}>
            <option value="">Pick a day</option>
            {WEEKDAYS.map((w, i) => <option key={w} value={i}>{w}</option>)}
          </Select>
        </Field>
      )}
      {f === "biweekly" && (
        <Field label="Your last payday" hint="We count every 2 weeks from it." className="col-span-2 sm:col-span-1">
          <Input type="date" value={value.anchor} onChange={set("anchor", true)} />
        </Field>
      )}
    </div>
  );
}
