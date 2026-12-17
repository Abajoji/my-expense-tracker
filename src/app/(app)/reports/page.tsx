"use client";
import { useMemo, useState } from "react";
import { format, parseISO, subMonths, subYears } from "date-fns";
import { Download, BarChart3 } from "lucide-react";
import { useApp } from "@/components/app-context";
import { Alert, Button, Card, CardHeader, EmptyState, PageHeader, Segmented, Select, Spinner } from "@/components/ui";
import { CategoryDonut, IncomeExpenseBars } from "@/components/charts/charts";
import { useData } from "@/lib/use-data";
import { byCategory, byMonth, totals } from "@/lib/calc";
import { monthRange, quarterRange, yearRange, iso, type DateRange } from "@/lib/periods";
import { cents, pct } from "@/lib/format";
import { downloadCSVArrays, downloadXLSX, type Row } from "@/lib/export";
import { transactionRows, TX_HEADERS } from "@/lib/rows";

type Kind = "monthly" | "quarterly" | "annual";

export default function ReportsPage() {
  const { money, categories, settings } = useApp();
  const { transactions, loading, error } = useData(["transactions"]);
  const now = new Date();
  const [kind, setKind] = useState<Kind>("monthly");
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [quarter, setQuarter] = useState(Math.floor(now.getMonth() / 3) + 1);

  const years = useMemo(() => {
    const ys = new Set<number>([now.getFullYear()]);
    for (const t of transactions) ys.add(Number(t.transaction_date.slice(0, 4)));
    return [...ys].sort((a, b) => b - a);
  }, [transactions]); // eslint-disable-line react-hooks/exhaustive-deps

  const range: DateRange = kind === "monthly" ? monthRange(year, month) : kind === "quarterly" ? quarterRange(year, quarter) : yearRange(year);
  const label = kind === "monthly" ? format(new Date(year, month, 1), "MMMM yyyy") : kind === "quarterly" ? `Q${quarter} ${year}` : String(year);

  const report = useMemo(() => {
    const within = (r: DateRange) => transactions.filter((t) => t.transaction_date >= r.from && t.transaction_date <= r.to);
    const tx = within(range);
    const t = totals(tx);
    const cats = byCategory(tx, categories, "expense");
    const incomeCats = byCategory(tx, categories, "income");
    const months = byMonth(tx, range);
    // Average over months that have elapsed in the period (not future months).
    const todayKey = format(now, "yyyy-MM");
    const elapsed = months.filter((m) => m.key <= todayKey).length || 1;
    const avgMonthly = cents(t.expense / elapsed);
    // Comparison periods
    const start = parseISO(range.from);
    const prevRange: DateRange =
      kind === "monthly" ? monthRange(subMonths(start, 1).getFullYear(), subMonths(start, 1).getMonth())
      : kind === "quarterly" ? (() => { const d = subMonths(start, 3); return quarterRange(d.getFullYear(), Math.floor(d.getMonth() / 3) + 1); })()
      : yearRange(year - 1);
    const lastYearRange: DateRange = { from: iso(subYears(parseISO(range.from), 1)), to: iso(subYears(parseISO(range.to), 1)) };
    const prev = totals(within(prevRange));
    const lastYear = totals(within(lastYearRange));
    return { tx, t, cats, incomeCats, months, avgMonthly, prev, lastYear, elapsed };
  }, [transactions, categories, range.from, range.to, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  function change(cur: number, prev: number) {
    if (!prev) return cur ? "new" : "—";
    const p = ((cur - prev) / prev) * 100;
    return `${p > 0 ? "+" : ""}${p.toFixed(1)}%`;
  }

  function sheets() {
    const cur = settings.currency;
    const summary: Row[] = [
      { Metric: "Report", Value: `${kind[0].toUpperCase() + kind.slice(1)} report: ${label}` },
      { Metric: "Period", Value: `${range.from} to ${range.to}` },
      { Metric: "Currency", Value: cur },
      { Metric: "Total income", Value: report.t.income },
      { Metric: "Total expenses", Value: report.t.expense },
      { Metric: "Net savings", Value: report.t.net },
      { Metric: "Savings rate (%)", Value: report.t.income ? Number(pct(report.t.net, report.t.income).toFixed(1)) : null },
      { Metric: "Average monthly spending", Value: report.avgMonthly },
      { Metric: "Transactions", Value: report.tx.length },
    ];
    const catRows: Row[] = report.cats.map((c) => ({ Category: c.name, Spent: c.value, "Share (%)": Number(pct(c.value, report.t.expense).toFixed(1)) }));
    const monthRows: Row[] = report.months.map((m) => ({ Month: m.key, Income: m.income, Expenses: m.expense, Net: m.net }));
    return { summary, catRows, monthRows, txRows: transactionRows(report.tx, categories, cur) };
  }

  const fileBase = `report-${kind}-${label.replace(/\s+/g, "-").toLowerCase()}`;

  function exportCSV() {
    const s = sheets();
    // One CSV containing each section, separated by a blank line.
    const parts = [
      ["Metric", "Value"], ...s.summary.map((r) => [r.Metric, r.Value]),
      [], ["Category", "Spent", "Share (%)"], ...s.catRows.map((r) => [r.Category, r.Spent, r["Share (%)"]]),
      [], ["Month", "Income", "Expenses", "Net"], ...s.monthRows.map((r) => [r.Month, r.Income, r.Expenses, r.Net]),
      [], TX_HEADERS, ...s.txRows.map((r) => TX_HEADERS.map((h) => r[h])),
    ];
    downloadCSVArrays(`${fileBase}.csv`, parts as (string | number | null)[][]);
  }

  async function exportXLSX() {
    const s = sheets();
    await downloadXLSX(`${fileBase}.xlsx`, [
      { name: "Summary", rows: s.summary, headers: ["Metric", "Value"] },
      { name: "Categories", rows: s.catRows, headers: ["Category", "Spent", "Share (%)"], moneyColumns: ["Spent"] },
      { name: "Monthly", rows: s.monthRows, headers: ["Month", "Income", "Expenses", "Net"], moneyColumns: ["Income", "Expenses", "Net"] },
      { name: "Transactions", rows: s.txRows, headers: TX_HEADERS, moneyColumns: ["Amount"] },
    ]);
  }

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle={`${label} · ${range.from} to ${range.to}`}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={exportCSV} disabled={!report.tx.length}><Download className="size-4" /> CSV</Button>
            <Button variant="secondary" size="sm" onClick={exportXLSX} disabled={!report.tx.length}><Download className="size-4" /> Excel</Button>
          </>
        }
      />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Segmented value={kind} onChange={setKind} options={[{ value: "monthly", label: "Monthly" }, { value: "quarterly", label: "Quarterly" }, { value: "annual", label: "Annual" }]} />
        {kind === "monthly" && (
          <Select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="w-auto" aria-label="Month">
            {Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{format(new Date(2000, i, 1), "MMMM")}</option>)}
          </Select>
        )}
        {kind === "quarterly" && (
          <Select value={quarter} onChange={(e) => setQuarter(Number(e.target.value))} className="w-auto" aria-label="Quarter">
            {[1, 2, 3, 4].map((q) => <option key={q} value={q}>Q{q}</option>)}
          </Select>
        )}
        <Select value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-auto" aria-label="Year">
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </Select>
      </div>
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}

      {loading ? (
        <div className="flex justify-center py-24"><Spinner /></div>
      ) : report.tx.length === 0 ? (
        <Card><EmptyState icon={<BarChart3 className="size-6" />} title={`No transactions in ${label}`} body="Reports are built only from transactions you've entered." /></Card>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { l: "Total income", v: money(report.t.income), s: `${change(report.t.income, report.prev.income)} vs previous` },
              { l: "Total expenses", v: money(report.t.expense), s: `${change(report.t.expense, report.prev.expense)} vs previous` },
              { l: "Net savings", v: money(report.t.net, { sign: true }), s: report.t.income ? `${pct(report.t.net, report.t.income).toFixed(1)}% savings rate` : "No income recorded" },
              { l: "Avg. monthly spending", v: money(report.avgMonthly), s: `Over ${report.elapsed} ${report.elapsed === 1 ? "month" : "months"}` },
            ].map((x) => (
              <Card key={x.l} className="p-4 sm:p-5">
                <div className="text-xs font-medium text-muted">{x.l}</div>
                <div className="mt-2 text-xl font-semibold tabular truncate">{x.v}</div>
                <div className="mt-1 text-xs text-muted">{x.s}</div>
              </Card>
            ))}
          </div>

          <div className="grid gap-3 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader title={kind === "monthly" ? "Comparison" : "Monthly comparison"} subtitle={kind === "monthly" ? "This month vs previous month and same month last year" : "Income and expenses by month"} />
              <div className="p-5 pt-3">
                {kind === "monthly" ? (
                  <IncomeExpenseBars
                    data={[
                      { label: "Last year", income: report.lastYear.income, expense: report.lastYear.expense },
                      { label: "Prev. month", income: report.prev.income, expense: report.prev.expense },
                      { label: "This month", income: report.t.income, expense: report.t.expense },
                    ]}
                  />
                ) : (
                  <IncomeExpenseBars data={report.months} />
                )}
              </div>
            </Card>
            <Card className="lg:col-span-2">
              <CardHeader title="Spending by category" />
              <div className="p-5 pt-3">{report.cats.length ? <CategoryDonut data={report.cats} /> : <p className="py-12 text-center text-sm text-muted">No expenses.</p>}</div>
            </Card>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <Card>
              <CardHeader title="Highest spending categories" />
              <ol className="space-y-3 p-5 pt-4">
                {report.cats.slice(0, 5).map((c, i) => (
                  <li key={c.id ?? "none"} className="space-y-1">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="w-4 text-xs text-muted tabular">{i + 1}</span>
                      <span className="size-2.5 rounded-sm" style={{ background: c.color }} />
                      <span className="flex-1 truncate">{c.name}</span>
                      <span className="font-medium tabular">{money(c.value)}</span>
                    </div>
                    <div className="ml-6 h-1.5 rounded-full bg-surface-2"><div className="h-full rounded-full" style={{ width: `${pct(c.value, report.cats[0].value)}%`, background: c.color }} /></div>
                  </li>
                ))}
                {!report.cats.length && <li className="text-sm text-muted">No expenses.</li>}
              </ol>
            </Card>
            <Card>
              <CardHeader title={kind === "monthly" ? "Category breakdown" : "Month by month"} />
              <div className="overflow-x-auto p-5 pt-3">
                {kind === "monthly" ? (
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs text-muted"><th className="py-2 font-medium">Category</th><th className="py-2 text-right font-medium">Spent</th><th className="py-2 text-right font-medium">Share</th></tr></thead>
                    <tbody className="divide-y divide-border">
                      {report.cats.map((c) => (
                        <tr key={c.id ?? "none"}><td className="py-2">{c.name}</td><td className="py-2 text-right tabular">{money(c.value)}</td><td className="py-2 text-right tabular text-muted">{pct(c.value, report.t.expense).toFixed(1)}%</td></tr>
                      ))}
                      {report.incomeCats.length > 0 && <tr><td colSpan={3} className="pt-4 text-xs font-medium text-muted">Income sources</td></tr>}
                      {report.incomeCats.map((c) => (
                        <tr key={"i" + (c.id ?? "none")}><td className="py-2">{c.name}</td><td className="py-2 text-right tabular text-income">{money(c.value)}</td><td className="py-2 text-right tabular text-muted">{pct(c.value, report.t.income).toFixed(1)}%</td></tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs text-muted"><th className="py-2 font-medium">Month</th><th className="py-2 text-right font-medium">Income</th><th className="py-2 text-right font-medium">Expenses</th><th className="py-2 text-right font-medium">Net</th></tr></thead>
                    <tbody className="divide-y divide-border">
                      {report.months.map((m) => (
                        <tr key={m.key}><td className="py-2">{format(parseISO(m.key + "-01"), "MMM yyyy")}</td><td className="py-2 text-right tabular">{money(m.income)}</td><td className="py-2 text-right tabular">{money(m.expense)}</td><td className={`py-2 text-right tabular ${m.net < 0 ? "text-expense" : ""}`}>{money(m.net)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
