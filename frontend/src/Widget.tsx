import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { widgetId, widgetSize } from "./spaceTarget";

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function Widget() {
  const q = useQuery({ queryKey: ["all"], queryFn: () => api.getAll({}) });
  const today = todayStr();
  const mk = today.slice(0, 7);
  let todayNet = 0;
  let monthNet = 0;
  let target = 45000;
  if (q.data) {
    const s = q.data.settings;
    target = s.monthly_target;
    const fuelPerKm = s.bike_avg > 0 ? s.petrol_price / s.bike_avg : 0;
    const net = (r: (typeof q.data.rides)[number]) => r.fare - (r.fare * s.commission_pct) / 100 - (r.trip_km + r.pickup_km) * fuelPerKm;
    todayNet =
      q.data.rides.filter((r) => r.ride_date === today).reduce((a, r) => a + net(r), 0) -
      q.data.expenses.filter((e) => e.expense_date === today).reduce((a, e) => a + e.amount, 0);
    monthNet =
      q.data.rides.filter((r) => r.ride_date.startsWith(mk)).reduce((a, r) => a + net(r), 0) -
      q.data.expenses.filter((e) => e.expense_date.startsWith(mk)).reduce((a, e) => a + e.amount, 0);
  }
  const pct = target > 0 ? Math.max(0, Math.min(100, (monthNet / target) * 100)) : 0;
  const small = widgetSize === "small" || widgetSize === "watch" || widgetSize === "watch_round";
  return (
    <div
      className="flex h-screen w-screen flex-col justify-center p-4"
      style={{ background: "var(--hero-bg, #101613)", color: "var(--hero-text, #F4F7F2)" }}
      data-widget={widgetId ?? "default"}
      data-widget-size={widgetSize ?? "small"}
    >
      <p className="text-[11px] font-bold uppercase tracking-widest opacity-70">Today's Profit · RideHisab</p>
      <p className="mt-1 text-3xl font-extrabold" style={{ fontVariantNumeric: "tabular-nums", color: todayNet < 0 ? "#F87171" : "#B6F09C" }}>
        {q.isPending ? "…" : `${todayNet < 0 ? "−" : ""}Rs ${Math.abs(Math.round(todayNet)).toLocaleString("en-PK")}`}
      </p>
      {!small && (
        <>
          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full" style={{ width: `${pct}%`, background: "#F5B544" }} />
          </div>
          <p className="mt-1.5 text-xs opacity-80">
            Month: Rs {Math.round(monthNet).toLocaleString("en-PK")} / Rs {target.toLocaleString("en-PK")} target ({pct.toFixed(0)}%)
          </p>
        </>
      )}
    </div>
  );
}
