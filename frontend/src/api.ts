export interface Ride {
  id: string;
  ride_date: string;
  fare: number;
  trip_km: number;
  pickup_km: number;
  duration_min: number;
  note: string;
}

export interface Expense {
  id: string;
  expense_date: string;
  category: string;
  amount: number;
  note: string;
}

export interface Settings {
  petrol_price: number;
  bike_avg: number;
  commission_pct: number;
  monthly_target: number;
  oil_change_km: number;
  last_oil_change_km: number;
}

export interface GetAllResponse {
  rides: Ride[];
  expenses: Expense[];
  settings: Settings;
}

async function callAction<TReq, TRes>(name: string, args: TReq): Promise<TRes> {
  const res = await fetch(`/api/actions/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const data = (await res.json().catch(() => ({}))) as TRes & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getAll: (args: Record<string, never> = {}) => callAction<Record<string, never>, GetAllResponse>("getAll", args),
  addRide: (args: Omit<Ride, "id">) => callAction<Omit<Ride, "id">, { id: string }>("addRide", args),
  updateRide: (args: Ride) => callAction<Ride, { ok: true }>("updateRide", args),
  deleteRide: (args: { id: string }) => callAction<{ id: string }, { ok: true }>("deleteRide", args),
  addExpense: (args: Omit<Expense, "id">) => callAction<Omit<Expense, "id">, { id: string }>("addExpense", args),
  updateExpense: (args: Expense) => callAction<Expense, { ok: true }>("updateExpense", args),
  deleteExpense: (args: { id: string }) => callAction<{ id: string }, { ok: true }>("deleteExpense", args),
  updateSettings: (args: Settings) => callAction<Settings, { ok: true }>("updateSettings", args),
};
