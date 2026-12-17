"use client";
import { PERIOD_LABELS, rangeFor, type DateRange, type PeriodKey } from "@/lib/periods";
import { Input, Select } from "./ui";

export function PeriodFilter({
  period, setPeriod, custom, setCustom,
}: { period: PeriodKey; setPeriod: (p: PeriodKey) => void; custom: DateRange; setCustom: (r: DateRange) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        aria-label="Period"
        value={period}
        onChange={(e) => {
          const p = e.target.value as PeriodKey;
          if (p === "custom") setCustom(rangeFor(period, custom));
          setPeriod(p);
        }}
        className="w-auto min-w-36"
      >
        {(Object.keys(PERIOD_LABELS) as PeriodKey[]).map((k) => (
          <option key={k} value={k}>{PERIOD_LABELS[k]}</option>
        ))}
      </Select>
      {period === "custom" && (
        <div className="flex items-center gap-2">
          <Input type="date" aria-label="From" value={custom.from} max={custom.to} onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} className="w-auto" />
          <span className="text-muted text-sm">to</span>
          <Input type="date" aria-label="To" value={custom.to} min={custom.from} onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} className="w-auto" />
        </div>
      )}
    </div>
  );
}
