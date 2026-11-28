import { useMemo, useState } from "react";
import { Check, Copy, Share2, X } from "lucide-react";
import type { GetAllResponse } from "../api";
import { calcRide, fmt, fmtSigned, monthKey, prettyDate, todayStr } from "../lib/calc";

type Period = "daily" | "weekly" | "monthly";

function dateDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function SummaryModal({
  data,
  onClose,
  onCopied,
}: {
  data: GetAllResponse;
  onClose: () => void;
  onCopied: (msg: string) => void;
}) {
  const [period, setPeriod] = useState<Period>("daily");
  const [copied, setCopied] = useState(false);
  const today = todayStr();
  const mk = monthKey(today);
  const s = data.settings;

  const summary = useMemo(() => {
    const start = period === "daily" ? today : period === "weekly" ? dateDaysAgo(6) : `${mk}-01`;
    const rides = data.rides.filter((r) => (period === "monthly" ? monthKey(r.ride_date) === mk : r.ride_date >= start && r.ride_date <= today));
    const expenses = data.expenses.filter((e) => (period === "monthly" ? monthKey(e.expense_date) === mk : e.expense_date >= start && e.expense_date <= today));

    const totals = rides.reduce(
      (acc, r) => {
        const c = calcRide(r, s);
        return {
          fare: acc.fare + r.fare,
          comm: acc.comm + c.commission,
          fuel: acc.fuel + c.fuel,
          rideNet: acc.rideNet + c.net,
          km: acc.km + r.trip_km + r.pickup_km,
        };
      },
      { fare: 0, comm: 0, fuel: 0, rideNet: 0, km: 0 },
    );

    const expTotal = expenses.reduce((a, e) => a + e.amount, 0);
    const netProfit = totals.rideNet - expTotal;
    const cashInHand = totals.fare - expTotal;
    const title = period === "daily" ? `Today (${prettyDate(today)})` : period === "weekly" ? "Last 7 Days" : `This Month (${mk})`;

    return { title, ridesCount: rides.length, expTotal, netProfit, cashInHand, ...totals };
  }, [data, period, today, mk, s]);

  const shareText = [
    `RideHisab Summary — ${summary.title}`,
    `Rides: ${summary.ridesCount} (${Math.round(summary.km)} km)`,
    `Total Fare: ${fmt(summary.fare)}`,
    `Commission: -${fmt(summary.comm)}`,
    `Petrol: -${fmt(summary.fuel)}`,
    `Expenses: -${fmt(summary.expTotal)}`,
    `Cash in Hand: ${fmtSigned(summary.cashInHand)}`,
    `Net Profit: ${fmtSigned(summary.netProfit)}`,
  ].join("\n");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      onCopied("Summary copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onCopied("Could not copy");
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: `RideHisab — ${summary.title}`, text: shareText });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopy();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="RideHisab Summary">
      <div className="w-full max-w-md rounded-t-3xl bg-[var(--surface)] p-5 shadow-xl sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--dim)]">Clean Summary</p>
            <h3 className="text-xl font-extrabold">{summary.title}</h3>
          </div>
          <button onClick={onClose} className="rounded-xl bg-[var(--surface2)] p-2" aria-label="Close summary">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 rounded-2xl bg-[var(--surface2)] p-1">
          {(
            [
              { k: "daily", l: "Daily" },
              { k: "weekly", l: "Weekly" },
              { k: "monthly", l: "Monthly" },
            ] as const
          ).map((t) => (
            <button
              key={t.k}
              onClick={() => setPeriod(t.k)}
              className={`rounded-xl py-2 text-xs font-extrabold transition-colors ${
                period === t.k ? "bg-[var(--accent)] text-white shadow-sm" : "text-[var(--dim)]"
              }`}
            >
              {t.l}
            </button>
          ))}
        </div>

        <div className="mt-4 rounded-2xl p-4" style={{ background: "var(--hero-bg)", color: "var(--hero-text)" }}>
          <p className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--hero-dim)" }}>
            Net Profit
          </p>
          <p className="tnum mt-1 text-4xl font-extrabold" style={{ color: summary.netProfit < 0 ? "var(--loss)" : "var(--hero-lime)" }}>
            {fmtSigned(summary.netProfit)}
          </p>
          <p className="mt-1 text-xs font-semibold" style={{ color: "var(--hero-dim)" }}>
            {summary.ridesCount} rides · {Math.round(summary.km)} km · Cash in Hand {fmtSigned(summary.cashInHand)}
          </p>
        </div>

        <div className="mt-3 space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-sm">
          <div className="flex justify-between">
            <span className="text-[var(--dim)]">Total Fare</span>
            <span className="tnum font-extrabold">{fmt(summary.fare)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--dim)]">inDrive Commission</span>
            <span className="tnum font-bold text-[var(--loss)]">−{fmt(summary.comm)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--dim)]">Petrol Cost</span>
            <span className="tnum font-bold text-[var(--loss)]">−{fmt(summary.fuel)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--dim)]">Extra Expenses</span>
            <span className="tnum font-bold text-[var(--loss)]">−{fmt(summary.expTotal)}</span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            onClick={() => void handleCopy()}
            className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface2)] py-3 text-sm font-extrabold"
          >
            {copied ? <Check className="h-4 w-4 text-[var(--profit)]" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied" : "Copy Text"}
          </button>
          <button
            onClick={() => void handleShare()}
            className="flex items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] py-3 text-sm font-extrabold text-white"
          >
            <Share2 className="h-4 w-4" />
            Share
          </button>
        </div>
      </div>
    </div>
  );
}
