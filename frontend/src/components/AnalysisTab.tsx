import { useMemo, useState } from "react";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import type { GetAllResponse, Settings } from "../api";
import { calcRide, fmt, monthKey, todayStr } from "../lib/calc";
import { RideCard } from "./RideCard";

type WindowKey = "7d" | "14d" | "30d" | "month" | "all";

const WINDOWS: { k: WindowKey; l: string }[] = [
  { k: "7d", l: "7 Din" },
  { k: "14d", l: "14 Din" },
  { k: "30d", l: "30 Din" },
  { k: "month", l: "Is Mahina" },
  { k: "all", l: "Sab" },
];

function dateDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function AnalysisTab({ data, settings }: { data: GetAllResponse; settings: Settings }) {
  const [win, setWin] = useState<WindowKey>("14d");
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
    const daysCount = win === "7d" ? 7 : win === "30d" ? 30 : win === "month" ? Number(today.slice(8, 10)) : 14;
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
      ? "Pichhle 7 Din ka Net Munafa"
      : win === "30d"
        ? "Pichhle 30 Din ka Net Munafa"
        : win === "month"
          ? "Is Mahine ka Net Munafa"
          : "Pichhle 14 Din ka Net Munafa";

  return (
    <main className="mx-auto max-w-2xl px-4 pt-4">
      <h2 className="text-2xl font-extrabold">Tajziya — Analysis</h2>

      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Analysis muddat">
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

      <section className="mt-4 rounded-3xl bg-[var(--surface)] p-4 shadow-sm" aria-label={chartTitle}>
        <h3 className="font-extrabold">{chartTitle}</h3>
        <div className="mt-2 h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
              <XAxis dataKey="day" tick={{ fontSize: 10 }} interval={win === "30d" ? 3 : 1} />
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
        <>
          <section className="mt-4 grid grid-cols-2 gap-3" aria-label="Kul stats">
            {[
              { l: "Kul Rides", v: String(stats.total) },
              { l: "Ghaate wali Rides", v: `${stats.lossCount}` },
              { l: "Average / KM", v: fmt(stats.avgPerKm) },
              { l: "Average / Ghanta", v: stats.perHour != null ? fmt(stats.perHour) : "—" },
              { l: "Khaali Pickup KM", v: `${Math.round(stats.deadKm)} km` },
              { l: "Pickup pe Zaya Petrol", v: fmt(stats.deadCost) },
            ].map((x) => (
              <div key={x.l} className="rounded-2xl bg-[var(--surface)] p-4 shadow-sm">
                <p className="tnum text-2xl font-extrabold">{x.v}</p>
                <p className="text-xs font-bold text-[var(--dim)]">{x.l}</p>
              </div>
            ))}
          </section>
          <section className="mt-4 space-y-2">
            <h3 className="font-extrabold">Sab se Achhi Ride</h3>
            <RideCard ride={stats.best.r} settings={settings} />
            <h3 className="font-extrabold">Sab se Kamzor Ride</h3>
            <RideCard ride={stats.worst.r} settings={settings} />
          </section>
        </>
      ) : (
        <div className="mt-4 rounded-2xl bg-[var(--surface)] p-6 text-center shadow-sm">
          <p className="font-bold">Is muddat mein koi ride nahi</p>
          <p className="text-sm text-[var(--dim)]">Doosri muddat chuno ya Hisab tab se rides daalo.</p>
        </div>
      )}

      {expByCat.length > 0 && (
        <section className="mt-4 rounded-3xl bg-[var(--surface)] p-4 shadow-sm">
          <h3 className="font-extrabold">Kharcha — Qism ke Hisab se</h3>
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
