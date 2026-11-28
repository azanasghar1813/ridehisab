import type { Settings } from "../api";

export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function monthKey(ds: string) {
  return ds.slice(0, 7);
}

export function fmt(n: number) {
  const r = Math.round(n);
  return `Rs ${r.toLocaleString("en-PK")}`;
}

export function fmtSigned(n: number) {
  return n < 0 ? `− Rs ${Math.abs(Math.round(n)).toLocaleString("en-PK")}` : fmt(n);
}

export function prettyDate(ds: string) {
  const d = new Date(`${ds}T00:00:00`);
  const today = todayStr();
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const yStr = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, "0")}-${String(y.getDate()).padStart(2, "0")}`;
  if (ds === today) return "Today";
  if (ds === yStr) return "Yesterday";
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

export interface Calc {
  commission: number;
  fuel: number;
  fuelPerKm: number;
  net: number;
  perKm: number;
  perHour: number | null;
  deadCost: number;
}

export function calcRide(
  r: { fare: number; trip_km: number; pickup_km: number; duration_min: number },
  s: Settings,
): Calc {
  const fuelPerKm = s.bike_avg > 0 ? s.petrol_price / s.bike_avg : 0;
  const commission = (r.fare * s.commission_pct) / 100;
  const fuel = (r.trip_km + r.pickup_km) * fuelPerKm;
  const net = r.fare - commission - fuel;
  return {
    commission,
    fuel,
    fuelPerKm,
    net,
    perKm: r.trip_km > 0 ? net / r.trip_km : 0,
    perHour: r.duration_min > 0 ? net / (r.duration_min / 60) : null,
    deadCost: r.pickup_km * fuelPerKm,
  };
}

export function verdict(c: Calc): { label: string; good: boolean } {
  if (c.net <= 0) return { label: "Loss", good: false };
  if (c.perKm >= 22) return { label: "Good Ride", good: true };
  if (c.perKm >= 10) return { label: "Okay Ride", good: true };
  return { label: "Weak Ride", good: false };
}
