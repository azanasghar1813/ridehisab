import { useMemo, useState } from "react";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import type { GetAllResponse, Settings } from "../api";
import { calcRide, fmt, fmtSigned, monthKey, todayStr } from "../lib/calc";
import { RideCard } from "./RideCard";

type WindowKey = "month" | "7d" | "14d" | "30d" | "all";

const WINDOWS: { k: WindowKey; l: string }[] = [
  { k: "month", l: "This Month" },
  { k: "7d", l: "7 Days" },
  { k: "14d", l: "14 Days" },
  { k: "30d", l: "30 Days" },
  { k: "all", l: "All" },
];

function dateDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function AnalysisTab({ data, settings }: { data: GetAllResponse; settings: Settings }) {
  const [win, setWin] = useState<WindowKey>("month");
  const today = todayStr();
  const mk = monthKey(today);

  const filtered = useMemo(() => {
    const startDate =
      win === "7d"
        ? dateDaysAgo(6)
        : win === "14d"
          ? dateDaysAgo(13)
          : win === "30d"
            ? dateDaysAgo(29)
            : null;

    const rides = data.rides.filter((r) => {
      if (win === "month") return monthKey(r.ride_date) === mk;
      if (startDate) return r.ride_date >= startDate && r.ride_date <= today;
      return true;
    });
    const expenses = data.expenses.filter((e) => {
      if (win === "month") return monthKey(e.expense_date) === mk;
      if (startDate) return e.expense_date >= startDate && e.expense_date <= today;
      return true;
    });
    return { rides, expenses };
  }, [data, win, mk, today]);

  const chart = useMemo(() => {
    const daysCount = win === "7d" ? 7 : win === "30d" ? 30 : win === "month" ? Math.max(1, Number(today.slice(8, 10))) : 14;
    const out: { day: string; net: number }[] = [];
    for (let i = daysCount - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const net =
        data.rides.filter((r) => r.ride_date === ds).reduce((a, r) => a + calcRide(r, settings).net, 0) -
        data.expenses.filter((e) => e.expense_date === ds).reduce((a, e) => a + e.amount, 0);
      out.push({ day: `${d.getDate()}/${d.getMonth() + 1}`, net: Math.round(net) });
    }
    return out;
  }, [data, settings, win, today]);

  const periodReport = useMemo(() => {
    const calcPeriod = (start: string, isMonth?: boolean) => {
      const rides = data.rides.filter((r) => (isMonth ? monthKey(r.ride_date) === mk : r.ride_date >= start && r.ride_date <= today));
      const exps = data.expenses.filter((e) => (isMonth ? monthKey(e.expense_date) === mk : e.expense_date >= start && e.expense_date <= today));
      const fare = rides.reduce((a, r) => a + r.fare, 0);
      const net = rides.reduce((a, r) => a + calcRide(r, settings).net, 0) - exps.reduce((a, e) => a + e.amount, 0);
      const km = rides.reduce((a, r) => a + r.trip_km + r.pickup_km, 0);
      return { rides: rides.length, fare, net, km };
    };
    return [
      { label: "Per Day (Today)", ...calcPeriod(today) },
      { label: "Weekly (7 Days)", ...calcPeriod(dateDaysAgo(6)) },
      { label: "Monthly (This Month)", ...calcPeriod(today, true) },
    ];
  }, [data, settings, today, mk]);

  const stats = useMemo(() => {
    if (filtered.rides.length === 0) return null;
    const calcs = filtered.rides.map((r) => ({ r, c: calcRide(r, settings) }));
    const best = calcs.reduce((a, b) => (b.c.net > a.c.net ? b : a));
    const worst = calcs.reduce((a, b) => (b.c.net < a.c.net ? b : a));
    const totalNet = calcs.reduce((a, x) => a + x.c.net, 0);
    const totalKm = calcs.reduce((a, x) => a + x.r.trip_km, 0);
    const deadKm = calcs.reduce((a, x) => a + x.r.pickup_km, 0);
    const deadCost = calcs.reduce((a, x) => a + x.c.deadCost, 0);
    const lossCount = calcs.filter((x) => x.c.net <= 0).length;
    const hours = calcs.reduce((a, x) => a + x.r.duration_min, 0) / 60;
    return {
      best,
      worst,
      avgPerKm: totalKm > 0 ? totalNet / totalKm : 0,
      deadKm,
      deadCost,
      lossCount,
      perHour: hours > 0 ? totalNet / hours : null,
      total: filtered.rides.length,
    };
  }, [filtered.rides, settings]);

  const expByCat = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of filtered.expenses) map.set(e.category, (map.get(e.category) ?? 0) + e.amount);
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [filtered.expenses]);

  const chartTitle =
    win === "7d"
      ? "Last 7 Days Net Profit"
      : win === "30d"
        ? "Last 30 Days Net Profit"
        : win === "month"
          ? "This Month Net Profit"
          : "Last 14 Days Net Profit";

  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 lg:max-w-6xl lg:px-8 lg:py-8">
      <div className="lg:flex lg:items-center lg:justify-between">
        <h2 className="text-2xl font-extrabold">Analysis</h2>

        <div className="mt-3 flex flex-wrap gap-2 lg:mt-0" role="group" aria-label="Analysis time range">
          {WINDOWS.map((w) => (
            <button
              key={w.k}
              onClick={() => setWin(w.k)}
              aria-pressed={win === w.k}
              className={`rounded-full px-3.5 py-1.5 text-xs font-extrabold ${
                win === w.k ? "bg-[var(--accent)] text-white" : "bg-[var(--surface)] text-[var(--dim)] border border-[var(--border)]"
              }`}
            >
              {w.l}
            </button>
          ))}
        </div>
      </div>

      <div className="lg:mt-6 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
        <section className="mt-4 rounded-3xl bg-[var(--surface)] p-4 shadow-sm lg:col-span-7 lg:mt-0 lg:p-6" aria-label={chartTitle}>
          <h3 className="font-extrabold">{chartTitle}</h3>
          <div className="mt-2 h-52 lg:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
                <XAxis dataKey="day" tick={{ fontSize: 10 }} interval={win === "30d" || win === "month" ? 3 : 1} />
                <Tooltip formatter={(v) => [fmt(Number(v ?? 0)), "Net"]} />
                <Bar dataKey="net" radius={[4, 4, 0, 0]}>
                  {chart.map((d, i) => (
                    <Cell key={i} fill={d.net < 0 ? "#DC2626" : "#65A30D"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {stats ? (
          <section className="mt-4 grid grid-cols-2 gap-3 lg:col-span-5 lg:mt-0" aria-label="Overall stats">
            {[
              { l: "Total Rides", v: String(stats.total) },
              { l: "Loss Rides", v: `${stats.lossCount}` },
              { l: "Average / KM", v: fmt(stats.avgPerKm) },
              { l: "Average / Hour", v: stats.perHour != null ? fmt(stats.perHour) : "—" },
              { l: "Empty Pickup KM", v: `${Math.round(stats.deadKm)} km` },
              { l: "Fuel Wasted on Pickup", v: fmt(stats.deadCost) },
            ].map((x) => (
              <div key={x.l} className="rounded-2xl bg-[var(--surface)] p-4 shadow-sm">
                <p className="tnum text-2xl font-extrabold">{x.v}</p>
                <p className="text-xs font-bold text-[var(--dim)]">{x.l}</p>
              </div>
            ))}
          </section>
        ) : (
          <div className="mt-4 rounded-2xl bg-[var(--surface)] p-6 text-center shadow-sm lg:col-span-5 lg:mt-0">
            <p className="font-bold">No rides in this period</p>
            <p className="text-sm text-[var(--dim)]">Select another period or add rides from the Home tab.</p>
          </div>
        )}
      </div>

      {/* Per Day / Weekly / Monthly Report */}
      <section className="mt-4 rounded-3xl bg-[var(--surface)] p-4 shadow-sm lg:mt-6 lg:p-6" aria-label="Period report">
        <h3 className="font-extrabold">Per Day · Weekly · Monthly Report</h3>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {periodReport.map((p) => (
            <div key={p.label} className="rounded-2xl bg-[var(--surface2)] p-3.5">
              <p className="text-xs font-bold text-[var(--dim)]">{p.label}</p>
              <p className="tnum mt-1 text-2xl font-extrabold" style={{ color: p.net < 0 ? "var(--loss)" : "var(--profit)" }}>
                {fmtSigned(p.net)}
              </p>
              <p className="tnum mt-1 text-xs font-semibold text-[var(--dim)]">
                {p.rides} rides · {Math.round(p.km)} km · Fare {fmt(p.fare)}
              </p>
            </div>
          ))}
        </div>
      </section>

      {stats && (
        <section className="mt-4 grid gap-4 md:grid-cols-2 lg:mt-6">
          <div className="space-y-2">
            <h3 className="font-extrabold">Best Ride</h3>
            <RideCard ride={stats.best.r} settings={settings} />
          </div>
          <div className="space-y-2">
            <h3 className="font-extrabold">Worst Ride</h3>
            <RideCard ride={stats.worst.r} settings={settings} />
          </div>
        </section>
      )}

      {expByCat.length > 0 && (
        <section className="mt-4 rounded-3xl bg-[var(--surface)] p-4 shadow-sm lg:mt-6">
          <h3 className="font-extrabold">Expenses — By Category</h3>
          <div className="mt-2 space-y-1.5">
            {expByCat.map(([cat, amt]) => (
              <div key={cat} className="flex justify-between text-sm">
                <span className="font-semibold">{cat}</span>
                <span className="tnum font-extrabold text-[var(--loss)]">−{fmt(amt)}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
