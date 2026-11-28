import { api, type Expense, type GetAllResponse, type Ride, type Settings, type Shift } from "../api";

const CACHE_KEY = "ridehisab_cache_v1";
const OUTBOX_KEY = "ridehisab_outbox_v1";

export const DEFAULT_DATA: GetAllResponse = {
  rides: [],
  expenses: [],
  shifts: [],
  settings: {
    petrol_price: 314,
    bike_avg: 50,
    commission_pct: 12,
    monthly_target: 45000,
    oil_change_km: 1000,
    last_oil_change_km: 0,
    wallet_balance: 0,
    wallet_updated_at: 0,
  },
};

export type OutboxOp =
  | { opId: string; kind: "addRide"; tempId: string; args: Omit<Ride, "id" | "created_at"> }
  | { opId: string; kind: "updateRide"; args: Omit<Ride, "created_at"> }
  | { opId: string; kind: "deleteRide"; args: { id: string } }
  | { opId: string; kind: "addExpense"; tempId: string; args: Omit<Expense, "id"> }
  | { opId: string; kind: "updateExpense"; args: Expense }
  | { opId: string; kind: "deleteExpense"; args: { id: string } }
  | { opId: string; kind: "addShift"; tempId: string; args: Omit<Shift, "id"> }
  | { opId: string; kind: "deleteShift"; args: { id: string } }
  | { opId: string; kind: "clearHistory"; args: { date?: string } }
  | { opId: string; kind: "updateSettings"; args: Settings };

function uid(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function isTempId(id: string): boolean {
  return id.startsWith("temp_");
}

export function readCachedData(): GetAllResponse {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return DEFAULT_DATA;
    const parsed = JSON.parse(raw) as Partial<GetAllResponse>;
    if (!parsed || !Array.isArray(parsed.rides) || !Array.isArray(parsed.expenses) || !parsed.settings) {
      return DEFAULT_DATA;
    }
    return {
      rides: parsed.rides,
      expenses: parsed.expenses,
      shifts: Array.isArray(parsed.shifts) ? parsed.shifts : [],
      settings: { ...DEFAULT_DATA.settings, ...parsed.settings },
    };
  } catch {
    return DEFAULT_DATA;
  }
}

export function writeCachedData(data: GetAllResponse): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function readOutbox(): OutboxOp[] {
  try {
    const raw = localStorage.getItem(OUTBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OutboxOp[]) : [];
  } catch {
    return [];
  }
}

function writeOutbox(ops: OutboxOp[]): void {
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(ops));
  } catch {
    // Ignore storage quota errors
  }
}

function isNetworkFailure(err: unknown): boolean {
  if (!navigator.onLine) return true;
  if (err instanceof TypeError) return true;
  if (err instanceof Error && /failed to fetch|networkerror|load failed|502|503|504/i.test(err.message)) {
    return true;
  }
  return false;
}

function enqueueOp(op: OutboxOp): void {
  const queue = readOutbox();

  if (op.kind === "updateRide" && isTempId(op.args.id)) {
    const idx = queue.findIndex((q) => q.kind === "addRide" && q.tempId === op.args.id);
    if (idx !== -1) {
      const { id: _ignore, ...rest } = op.args;
      queue[idx] = { ...queue[idx]!, args: rest } as OutboxOp;
      writeOutbox(queue);
      return;
    }
  }

  if (op.kind === "deleteRide" && isTempId(op.args.id)) {
    writeOutbox(queue.filter((q) => !(q.kind === "addRide" && q.tempId === op.args.id)));
    return;
  }

  if (op.kind === "updateExpense" && isTempId(op.args.id)) {
    const idx = queue.findIndex((q) => q.kind === "addExpense" && q.tempId === op.args.id);
    if (idx !== -1) {
      const { id: _ignore, ...rest } = op.args;
      queue[idx] = { ...queue[idx]!, args: rest } as OutboxOp;
      writeOutbox(queue);
      return;
    }
  }

  if (op.kind === "deleteExpense" && isTempId(op.args.id)) {
    writeOutbox(queue.filter((q) => !(q.kind === "addExpense" && q.tempId === op.args.id)));
    return;
  }

  if (op.kind === "deleteShift" && isTempId(op.args.id)) {
    writeOutbox(queue.filter((q) => !(q.kind === "addShift" && q.tempId === op.args.id)));
    return;
  }

  if (op.kind === "updateSettings") {
    const filtered: OutboxOp[] = queue.filter((q) => q.kind !== "updateSettings");
    filtered.push(op);
    writeOutbox(filtered);
    return;
  }

  queue.push(op);
  writeOutbox(queue);
}

function applyOpToCache(op: OutboxOp): GetAllResponse {
  const cur = readCachedData();
  let next: GetAllResponse = cur;

  switch (op.kind) {
    case "addRide": {
      const ride: Ride = { id: op.tempId, created_at: Date.now(), ...op.args };
      next = {
        ...cur,
        rides: [ride, ...cur.rides].sort((a, b) => (a.ride_date < b.ride_date ? 1 : a.ride_date > b.ride_date ? -1 : 0)),
      };
      break;
    }
    case "updateRide": {
      next = {
        ...cur,
        rides: cur.rides.map((r) => (r.id === op.args.id ? { ...r, ...op.args } : r)),
      };
      break;
    }
    case "deleteRide": {
      next = {
        ...cur,
        rides: cur.rides.filter((r) => r.id !== op.args.id),
      };
      break;
    }
    case "addExpense": {
      const exp: Expense = { id: op.tempId, ...op.args };
      next = {
        ...cur,
        expenses: [exp, ...cur.expenses].sort((a, b) =>
          a.expense_date < b.expense_date ? 1 : a.expense_date > b.expense_date ? -1 : 0,
        ),
      };
      break;
    }
    case "updateExpense": {
      next = {
        ...cur,
        expenses: cur.expenses.map((e) => (e.id === op.args.id ? op.args : e)),
      };
      break;
    }
    case "deleteExpense": {
      next = {
        ...cur,
        expenses: cur.expenses.filter((e) => e.id !== op.args.id),
      };
      break;
    }
    case "addShift": {
      const sh: Shift = { id: op.tempId, ...op.args };
      next = {
        ...cur,
        shifts: [sh, ...cur.shifts],
      };
      break;
    }
    case "deleteShift": {
      next = {
        ...cur,
        shifts: cur.shifts.filter((s) => s.id !== op.args.id),
      };
      break;
    }
    case "clearHistory": {
      const d = op.args.date;
      if (d) {
        next = {
          ...cur,
          rides: cur.rides.filter((r) => r.ride_date !== d),
          expenses: cur.expenses.filter((e) => e.expense_date !== d),
        };
      } else {
        next = { ...cur, rides: [], expenses: [], shifts: [] };
      }
      break;
    }
    case "updateSettings": {
      next = { ...cur, settings: op.args };
      break;
    }
  }

  writeCachedData(next);
  return next;
}

export async function fetchAllWithOfflineFallback(): Promise<GetAllResponse> {
  if (!navigator.onLine) {
    return readCachedData();
  }
  try {
    if (readOutbox().length > 0) {
      await syncOutbox();
    }
    const fresh = await api.getAll({});
    const remaining = readOutbox();
    if (remaining.length === 0) {
      writeCachedData(fresh);
      return fresh;
    }
    writeCachedData(fresh);
    let merged = fresh;
    for (const op of remaining) {
      merged = applyOpToCache(op);
    }
    return merged;
  } catch (err) {
    if (isNetworkFailure(err)) {
      return readCachedData();
    }
    throw err;
  }
}

async function runWithOfflineFallback<T>(
  op: OutboxOp,
  onlineCall: () => Promise<T>,
): Promise<{ offline: boolean }> {
  applyOpToCache(op);

  if (!navigator.onLine || ("args" in op && "id" in op.args && isTempId(op.args.id))) {
    enqueueOp(op);
    return { offline: true };
  }

  try {
    await onlineCall();
    return { offline: false };
  } catch (err) {
    if (isNetworkFailure(err)) {
      enqueueOp(op);
      return { offline: true };
    }
    throw err;
  }
}

export const offlineApi = {
  addRide: (args: Omit<Ride, "id" | "created_at">) => {
    const tempId = `temp_${uid()}`;
    return runWithOfflineFallback(
      { opId: uid(), kind: "addRide", tempId, args },
      () => api.addRide(args),
    );
  },
  updateRide: (args: Omit<Ride, "created_at">) =>
    runWithOfflineFallback(
      { opId: uid(), kind: "updateRide", args },
      () => api.updateRide(args),
    ),
  deleteRide: (id: string) =>
    runWithOfflineFallback(
      { opId: uid(), kind: "deleteRide", args: { id } },
      () => api.deleteRide({ id }),
    ),
  addExpense: (args: Omit<Expense, "id">) => {
    const tempId = `temp_${uid()}`;
    return runWithOfflineFallback(
      { opId: uid(), kind: "addExpense", tempId, args },
      () => api.addExpense(args),
    );
  },
  updateExpense: (args: Expense) =>
    runWithOfflineFallback(
      { opId: uid(), kind: "updateExpense", args },
      () => api.updateExpense(args),
    ),
  deleteExpense: (id: string) =>
    runWithOfflineFallback(
      { opId: uid(), kind: "deleteExpense", args: { id } },
      () => api.deleteExpense({ id }),
    ),
  addShift: (args: Omit<Shift, "id">) => {
    const tempId = `temp_${uid()}`;
    return runWithOfflineFallback(
      { opId: uid(), kind: "addShift", tempId, args },
      () => api.addShift(args),
    );
  },
  deleteShift: (id: string) =>
    runWithOfflineFallback(
      { opId: uid(), kind: "deleteShift", args: { id } },
      () => api.deleteShift({ id }),
    ),
  clearHistory: (date?: string) =>
    runWithOfflineFallback(
      { opId: uid(), kind: "clearHistory", args: date ? { date } : {} },
      () => api.clearHistory(date ? { date } : {}),
    ),
  updateSettings: (args: Settings) =>
    runWithOfflineFallback(
      { opId: uid(), kind: "updateSettings", args },
      () => api.updateSettings(args),
    ),
};

let syncing = false;

export async function syncOutbox(): Promise<{ synced: number; remaining: number }> {
  if (syncing || !navigator.onLine) {
    return { synced: 0, remaining: readOutbox().length };
  }
  syncing = true;
  let synced = 0;

  try {
    while (navigator.onLine) {
      const queue = readOutbox();
      const op = queue[0];
      if (!op) break;

      try {
        switch (op.kind) {
          case "addRide":
            await api.addRide(op.args);
            break;
          case "updateRide":
            await api.updateRide(op.args);
            break;
          case "deleteRide":
            await api.deleteRide(op.args);
            break;
          case "addExpense":
            await api.addExpense(op.args);
            break;
          case "updateExpense":
            await api.updateExpense(op.args);
            break;
          case "deleteExpense":
            await api.deleteExpense(op.args);
            break;
          case "addShift":
            await api.addShift(op.args);
            break;
          case "deleteShift":
            await api.deleteShift(op.args);
            break;
          case "clearHistory":
            await api.clearHistory(op.args);
            break;
          case "updateSettings":
            await api.updateSettings(op.args);
            break;
        }
        const latest = readOutbox();
        writeOutbox(latest.filter((item) => item.opId !== op.opId));
        synced++;
      } catch (err) {
        if (isNetworkFailure(err)) {
          break;
        }
        const latest = readOutbox();
        writeOutbox(latest.filter((item) => item.opId !== op.opId));
      }
    }
  } finally {
    syncing = false;
  }

  return { synced, remaining: readOutbox().length };
}
