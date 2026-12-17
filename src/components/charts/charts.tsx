"use client";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import type { CategorySlice } from "@/lib/calc";
import { useApp } from "../app-context";

const AXIS = { stroke: "var(--muted)", fontSize: 11, tickLine: false, axisLine: false } as const;

function TooltipBox({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  const { money } = useApp();
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-border bg-surface px-3 py-2 text-xs shadow-lg">
      {label && <div className="mb-1 font-medium">{label}</div>}
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          <span className="text-muted">{p.name}</span>
          <span className="ml-auto font-medium tabular">{money(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-4 text-xs text-muted">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: i.color }} /> {i.label}
        </span>
      ))}
    </div>
  );
}

export function IncomeExpenseBars({ data, height = 240 }: { data: { label: string; income: number; expense: number }[]; height?: number }) {
  const { money } = useApp();
  return (
    <div className="space-y-3">
      <Legend items={[{ label: "Income", color: "var(--income)" }, { label: "Expenses", color: "var(--expense)" }]} />
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} barGap={2} barCategoryGap="28%" margin={{ left: 0, right: 4, top: 4, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="label" {...AXIS} interval="preserveStartEnd" minTickGap={12} />
          <YAxis {...AXIS} width={56} tickFormatter={(v) => money(v, { compact: true })} />
          <Tooltip content={<TooltipBox />} cursor={{ fill: "var(--surface-2)" }} />
          <Bar dataKey="income" name="Income" fill="var(--income)" radius={[4, 4, 0, 0]} maxBarSize={28} />
          <Bar dataKey="expense" name="Expenses" fill="var(--expense)" radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TrendArea({ data, dataKey = "expense", name = "Spending", color = "var(--accent)", height = 220 }: { data: Record<string, string | number>[]; dataKey?: string; name?: string; color?: string; height?: number }) {
  const { money } = useApp();
  const gid = `grad-${dataKey}`;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ left: 0, right: 4, top: 8, bottom: 0 }}>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.25} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="label" {...AXIS} interval="preserveStartEnd" minTickGap={12} />
        <YAxis {...AXIS} width={56} tickFormatter={(v) => money(v, { compact: true })} />
        <Tooltip content={<TooltipBox />} cursor={{ stroke: "var(--muted)", strokeDasharray: "3 3" }} />
        <Area type="monotone" dataKey={dataKey} name={name} stroke={color} strokeWidth={2} fill={`url(#${gid})`} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)" }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function CategoryDonut({ data, height = 220 }: { data: CategorySlice[]; height?: number }) {
  const { money } = useApp();
  const total = data.reduce((s, d) => s + d.value, 0);
  // Keep the top 7 categories and fold the rest into "Other".
  const top = data.slice(0, 7);
  const rest = data.slice(7).reduce((s, d) => s + d.value, 0);
  const slices = rest > 0 ? [...top, { id: "__other", name: "All other", color: "#94a3b8", value: rest }] : top;
  return (
    <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,200px)_1fr]">
      <div className="relative">
        <ResponsiveContainer width="100%" height={height}>
          <PieChart>
            <Pie data={slices} dataKey="value" nameKey="name" innerRadius="64%" outerRadius="92%" paddingAngle={1.5} stroke="var(--surface)" strokeWidth={2}>
              {slices.map((s) => <Cell key={s.id ?? "none"} fill={s.color} />)}
            </Pie>
            <Tooltip content={<TooltipBox />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xs text-muted">Total</span>
          <span className="text-base font-semibold tabular">{money(total, { compact: total >= 100000 })}</span>
        </div>
      </div>
      <ul className="space-y-2">
        {slices.map((s) => (
          <li key={s.id ?? "none"} className="flex items-center gap-2 text-sm">
            <span className="size-2.5 shrink-0 rounded-sm" style={{ background: s.color }} />
            <span className="truncate">{s.name}</span>
            <span className="ml-auto tabular text-muted">{total ? Math.round((s.value / total) * 100) : 0}%</span>
            <span className="w-24 text-right font-medium tabular">{money(s.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SimpleBars({ data, dataKey, name, color = "var(--accent)", height = 220 }: { data: Record<string, string | number>[]; dataKey: string; name: string; color?: string; height?: number }) {
  const { money } = useApp();
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ left: 0, right: 4, top: 4, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="label" {...AXIS} />
        <YAxis {...AXIS} width={56} tickFormatter={(v) => money(v, { compact: true })} />
        <Tooltip content={<TooltipBox />} cursor={{ fill: "var(--surface-2)" }} />
        <Bar dataKey={dataKey} name={name} fill={color} radius={[4, 4, 0, 0]} maxBarSize={40} />
      </BarChart>
    </ResponsiveContainer>
  );
}
