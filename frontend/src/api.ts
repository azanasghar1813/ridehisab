export interface Ride {
  id: string;
  ride_date: string;
  fare: number;
  trip_km: number;
  pickup_km: number;
  duration_min: number;
  note: string;
  created_at?: number;
}

export interface Expense {
  id: string;
  expense_date: string;
  category: string;
  amount: number;
  litres?: number;
  note: string;
}

export interface Shift {
  id: string;
  shift_date: string;
  start_at: number;
  end_at: number;
}

export interface Settings {
  petrol_price: number;
  bike_avg: number;
  commission_pct: number;
  monthly_target: number;
  oil_change_km: number;
  last_oil_change_km: number;
  wallet_balance: number;
  wallet_updated_at: number;
}

export interface GetAllResponse {
  rides: Ride[];
  expenses: Expense[];
  shifts: Shift[];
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
  addRide: (args: Omit<Ride, "id" | "created_at">) => callAction<Omit<Ride, "id" | "created_at">, { id: string }>("addRide", args),
  updateRide: (args: Omit<Ride, "created_at">) => callAction<Omit<Ride, "created_at">, { ok: true }>("updateRide", args),
  deleteRide: (args: { id: string }) => callAction<{ id: string }, { ok: true }>("deleteRide", args),
  addExpense: (args: Omit<Expense, "id">) => callAction<Omit<Expense, "id">, { id: string }>("addExpense", args),
  updateExpense: (args: Expense) => callAction<Expense, { ok: true }>("updateExpense", args),
  deleteExpense: (args: { id: string }) => callAction<{ id: string }, { ok: true }>("deleteExpense", args),
  addShift: (args: Omit<Shift, "id">) => callAction<Omit<Shift, "id">, { id: string }>("addShift", args),
  deleteShift: (args: { id: string }) => callAction<{ id: string }, { ok: true }>("deleteShift", args),
  clearHistory: (args: { date?: string }) => callAction<{ date?: string }, { ok: true }>("clearHistory", args),
  updateSettings: (args: Settings) => callAction<Settings, { ok: true }>("updateSettings", args),
};
