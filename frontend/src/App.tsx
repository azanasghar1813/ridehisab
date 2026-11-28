import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Bike,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  FileText,
  Fuel,
  Home,
  Moon,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings as SettingsIcon,
  Smartphone,
  Square,
  Sun,
  Trash2,
  Wallet,
  WifiOff,
  Wrench,
  X,
} from "lucide-react";
import { type Expense, type GetAllResponse, type Ride, type Settings } from "./api";
import { RideCard } from "./components/RideCard";
import { SummaryModal } from "./components/SummaryModal";
import { ToastBanner, type ToastState } from "./components/Toast";
import { calcActualFuelAvg, calcRide, fmt, fmtSigned, monthKey, prettyDate, todayStr, verdict } from "./lib/calc";
import {
  DEFAULT_DATA,
  fetchAllWithOfflineFallback,
  isTempId,
  offlineApi,
  readCachedData,
  readOutbox,
  syncOutbox,
} from "./lib/offlineSync";
import { getStoredTheme, setThemeMode, type ThemeMode } from "./lib/theme";

const AnalysisTab = lazy(() => import("./components/AnalysisTab").then((m) => ({ default: m.AnalysisTab })));

type Data = GetAllResponse;

const CATEGORIES = ["Petrol (Extra)", "Oil Change", "Maintenance", "Mobile Load", "Food / Tea", "Other"];
const ACTIVE_SHIFT_KEY = "ridehisab_active_shift_v1";
const CUSTOM_FARES_KEY = "ridehisab_quick_fares_v1";
const DEFAULT_FARES = [150, 200, 250, 300, 400];

const inputCls =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-base font-semibold text-[var(--text)] outline-none focus:border-[var(--accent)] tnum";
const labelCls = "block text-xs font-bold uppercase tracking-wide text-[var(--dim)] mb-1.5";

function loadQuickFares(): number[] {
  try {
    const raw = localStorage.getItem(CUSTOM_FARES_KEY);
    if (!raw) return DEFAULT_FARES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed.map(Number).filter((n) => n >= 10) : DEFAULT_FARES;
  } catch {
    return DEFAULT_FARES;
  }
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m ${String(s).padStart(2, "0")}s`;
}

export function App() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"hisab" | "tareekh" | "tajziya" | "settings">("hisab");
  const [showRideForm, setShowRideForm] = useState(false);
  const [showExpForm, setShowExpForm] = useState(false);
  const [showChecker, setShowChecker] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [showWalletEdit, setShowWalletEdit] = useState(false);
  const [walletInput, setWalletInput] = useState("");
  const [editingRide, setEditingRide] = useState<Ride | null>(null);
  const [editingExp, setEditingExp] = useState<Expense | null>(null);
  const [online, setOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));
  const [pendingCount, setPendingCount] = useState(() => readOutbox().length);
  const [isSyncing, setIsSyncing] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [activeShiftStart, setActiveShiftStart] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem(ACTIVE_SHIFT_KEY);
      return raw ? Number(raw) : null;
    } catch {
      return null;
    }
  });
  const [nowMs, setNowMs] = useState(() => Date.now());

  const showToast = (message: string, tone: "success" | "error" = "success") => {
    const id = Date.now();
    setToast({ id, message, tone });
    window.setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 2600);
  };

  useEffect(() => {
    if (!activeShiftStart) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [activeShiftStart]);

  const q = useQuery({
    queryKey: ["all"],
    queryFn: fetchAllWithOfflineFallback,
    initialData: readCachedData,
    initialDataUpdatedAt: 0,
  });

  const refreshLocalAndServer = () => {
    qc.setQueryData(["all"], readCachedData());
    setPendingCount(readOutbox().length);
    if (navigator.onLine) {
      qc.invalidateQueries({ queryKey: ["all"] });
    }
  };

  const runSync = async () => {
    if (!navigator.onLine || readOutbox().length === 0) {
      setPendingCount(readOutbox().length);
      return;
    }
    setIsSyncing(true);
    try {
      const res = await syncOutbox();
      setPendingCount(res.remaining);
      if (res.synced > 0) {
        await qc.invalidateQueries({ queryKey: ["all"] });
        showToast(`Synced ${res.synced} pending item${res.synced === 1 ? "" : "s"}`);
      }
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      void runSync();
    };
    const onOffline = () => {
      setOnline(false);
      setPendingCount(readOutbox().length);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        void runSync();
      }
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisible);

    void runSync();
    const timer = window.setInterval(() => {
      if (navigator.onLine && readOutbox().length > 0) {
        void runSync();
      }
    }, 20_000);

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, []);

  const invalidate = refreshLocalAndServer;
  const delRide = useMutation({
    mutationFn: async (id: string) => await offlineApi.deleteRide(id),
    onSuccess: () => {
      invalidate();
      showToast("Ride deleted");
    },
  });
  const delExp = useMutation({
    mutationFn: async (id: string) => await offlineApi.deleteExpense(id),
    onSuccess: () => {
      invalidate();
      showToast("Expense deleted");
    },
  });
  const saveShift = useMutation({
    mutationFn: async (args: { shift_date: string; start_at: number; end_at: number }) => await offlineApi.addShift(args),
    onSuccess: () => {
      invalidate();
      showToast("Shift saved");
    },
  });
  const saveWallet = useMutation({
    mutationFn: async (bal: number) =>
      await offlineApi.updateSettings({
        ...s,
        wallet_balance: bal,
        wallet_updated_at: Date.now(),
      }),
    onSuccess: () => {
      setShowWalletEdit(false);
      invalidate();
      showToast("inDrive wallet updated");
    },
  });

  const data = q.data ?? DEFAULT_DATA;
  const s = data.settings;
  const today = todayStr();
  const mk = monthKey(today);

  const todayRides = data.rides.filter((r) => r.ride_date === today);
  const monthRides = data.rides.filter((r) => monthKey(r.ride_date) === mk);
  const todayExp = data.expenses.filter((e) => e.expense_date === today);
  const monthExp = data.expenses.filter((e) => monthKey(e.expense_date) === mk);

  const sumCalc = (rides: Ride[]) =>
    rides.reduce(
      (acc, r) => {
        const c = calcRide(r, s);
        return {
          fare: acc.fare + r.fare,
          net: acc.net + c.net,
          comm: acc.comm + c.commission,
          fuel: acc.fuel + c.fuel,
          km: acc.km + r.trip_km + r.pickup_km,
        };
      },
      { fare: 0, net: 0, comm: 0, fuel: 0, km: 0 },
    );

  const tSum = sumCalc(todayRides);
  const mSum = sumCalc(monthRides);
  const allKm = data.rides.reduce((acc, r) => acc + r.trip_km + r.pickup_km, 0);
  const todayExpTotal = todayExp.reduce((a, e) => a + e.amount, 0);
  const monthExpTotal = monthExp.reduce((a, e) => a + e.amount, 0);
  const todayFinal = tSum.net - todayExpTotal;
  const todayCashInHand = tSum.fare - todayExpTotal;
  const monthFinal = mSum.net - monthExpTotal;
  const targetPct = s.monthly_target > 0 ? Math.max(0, Math.min(100, (monthFinal / s.monthly_target) * 100)) : 0;
  const daysInMonth = new Date(Number(mk.slice(0, 4)), Number(mk.slice(5, 7)), 0).getDate();
  const dayOfMonth = Number(today.slice(8, 10));
  const remaining = Math.max(0, s.monthly_target - monthFinal);
  const perDayNeeded = dayOfMonth < daysInMonth ? remaining / (daysInMonth - dayOfMonth + 1) : remaining;

  const kmSinceOil = Math.max(0, allKm - (s.last_oil_change_km ?? 0));
  const oilInterval = s.oil_change_km > 0 ? s.oil_change_km : 1000;
  const oilPct = Math.min(100, (kmSinceOil / oilInterval) * 100);
  const oilDue = kmSinceOil >= oilInterval;

  // Live inDrive wallet estimate: wallet_balance minus commission of rides added after wallet_updated_at
  const commSinceWallet = data.rides
    .filter((r) => (r.created_at ?? 0) > (s.wallet_updated_at ?? 0))
    .reduce((acc, r) => acc + (r.fare * s.commission_pct) / 100, 0);
  const estimatedWallet = (s.wallet_balance ?? 0) - commSinceWallet;
  const walletLow = estimatedWallet < 200;

  // Today shift hours (saved shifts today + active shift)
  const todayShiftMs =
    (data.shifts ?? [])
      .filter((sh) => sh.shift_date === today)
      .reduce((acc, sh) => acc + Math.max(0, sh.end_at - sh.start_at), 0) +
    (activeShiftStart ? Math.max(0, nowMs - activeShiftStart) : 0);
  const todayShiftHours = todayShiftMs / 3_600_000;
  const trueHourly = todayShiftHours >= 0.05 ? todayFinal / todayShiftHours : null;

  const actualAvgInfo = useMemo(() => calcActualFuelAvg(data.rides, data.expenses, s), [data.rides, data.expenses, s]);

  const toggleShift = () => {
    if (activeShiftStart) {
      const endAt = Date.now();
      try {
        localStorage.removeItem(ACTIVE_SHIFT_KEY);
      } catch {
        // ignore
      }
      setActiveShiftStart(null);
      saveShift.mutate({ shift_date: today, start_at: activeShiftStart, end_at: endAt });
    } else {
      const startAt = Date.now();
      try {
        localStorage.setItem(ACTIVE_SHIFT_KEY, String(startAt));
      } catch {
        // ignore
      }
      setActiveShiftStart(startAt);
      setNowMs(startAt);
      showToast("Shift started");
    }
  };

  const navItems = [
    { k: "hisab", l: "Home", Icon: Home },
    { k: "tareekh", l: "History", Icon: ClipboardList },
    { k: "tajziya", l: "Analysis", Icon: BarChart3 },
    { k: "settings", l: "Settings", Icon: SettingsIcon },
  ] as const;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] pb-28 pt-safe lg:flex lg:pb-0">
      <ToastBanner toast={toast} />
      {showSummary && <SummaryModal data={data} onClose={() => setShowSummary(false)} onCopied={(m) => showToast(m)} />}

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-[var(--border)] lg:bg-[var(--surface)] lg:p-5 lg:sticky lg:top-0 lg:h-screen">
        <div>
          <div className="flex items-center gap-3 px-2 pb-6 border-b border-[var(--border)]">
            <img src="/icon.webp" alt="RideHisab" className="h-10 w-10 rounded-xl object-contain" />
            <div>
              <h1 className="text-lg font-extrabold leading-tight">RideHisab</h1>
              <p className="text-xs font-semibold text-[var(--dim)]">Bike Profit Tracker</p>
            </div>
          </div>

          <nav className="mt-5 space-y-1.5" aria-label="Desktop navigation">
            {navItems.map((t) => {
              const Icon = t.Icon;
              return (
                <button
                  key={t.k}
                  onClick={() => setTab(t.k)}
                  aria-current={tab === t.k ? "page" : undefined}
                  className={`flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-sm font-extrabold transition-colors ${
                    tab === t.k
                      ? "bg-[var(--accent)] text-white shadow-sm"
                      : "text-[var(--dim)] hover:bg-[var(--surface2)] hover:text-[var(--text)]"
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  {t.l}
                </button>
              );
            })}
          </nav>

          {/* Quick Actions in Desktop Sidepanel */}
          <div className="mt-6 border-t border-[var(--border)] pt-4">
            <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-[var(--dim)]">Quick Actions</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  setTab("hisab");
                  setEditingRide(null);
                  setShowRideForm(true);
                  setShowExpForm(false);
                  setShowChecker(false);
                }}
                className="inline-flex min-h-0 items-center justify-center gap-1 rounded-xl bg-[var(--accent)] px-2.5 py-2 text-xs font-extrabold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Ride
              </button>
              <button
                onClick={() => {
                  setTab("hisab");
                  setEditingExp(null);
                  setShowExpForm(true);
                  setShowRideForm(false);
                  setShowChecker(false);
                }}
                className="inline-flex min-h-0 items-center justify-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-2.5 py-2 text-xs font-extrabold"
              >
                <Plus className="h-3.5 w-3.5" /> Expense
              </button>
              <button
                onClick={() => {
                  setTab("hisab");
                  setShowChecker(true);
                  setShowRideForm(false);
                  setShowExpForm(false);
                }}
                className="inline-flex min-h-0 items-center justify-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-2.5 py-2 text-xs font-extrabold"
              >
                <Search className="h-3.5 w-3.5" /> Check
              </button>
              <button
                onClick={() => setShowSummary(true)}
                className="inline-flex min-h-0 items-center justify-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-2.5 py-2 text-xs font-extrabold"
              >
                <FileText className="h-3.5 w-3.5" /> Summary
              </button>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-[var(--surface2)] p-3 text-xs font-bold">
          {!online ? (
            <p className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
              <WifiOff className="h-3.5 w-3.5" /> Offline{pendingCount > 0 ? ` · ${pendingCount} pending` : ""}
            </p>
          ) : isSyncing ? (
            <p className="flex items-center gap-1.5 text-[var(--profit)]">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Syncing {pendingCount}…
            </p>
          ) : pendingCount > 0 ? (
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" /> {pendingCount} pending
              </span>
              <button onClick={() => void runSync()} className="rounded-lg bg-[var(--accent)] px-2 py-1 text-[11px] font-extrabold text-white">
                Sync
              </button>
            </div>
          ) : (
            <p className="flex items-center gap-1.5 text-[var(--dim)]">
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--profit)]" /> Online · Synced
            </p>
          )}
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {(!online || pendingCount > 0 || isSyncing) && (
          <div className="mx-auto max-w-2xl px-4 pt-3 lg:hidden">
            <div
              className={`flex items-center justify-between rounded-2xl px-3.5 py-2 text-xs font-bold ${
                !online
                  ? "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                  : "bg-lime-100 text-lime-900 dark:bg-lime-950 dark:text-lime-200"
              }`}
              role="status"
            >
              <span className="flex items-center gap-1.5">
                {!online ? <WifiOff className="h-3.5 w-3.5" /> : <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />}
                {!online
                  ? `Offline Mode — Saved on phone${pendingCount > 0 ? ` (${pendingCount} pending)` : ""}`
                  : isSyncing
                    ? `Syncing ${pendingCount} change${pendingCount === 1 ? "" : "s"}…`
                    : `${pendingCount} change${pendingCount === 1 ? "" : "s"} waiting to sync`}
              </span>
              {online && pendingCount > 0 && !isSyncing && (
                <button
                  onClick={() => void runSync()}
                  className="rounded-lg bg-[var(--accent)] px-2.5 py-1 text-[11px] font-extrabold text-white"
                >
                  Sync Now
                </button>
              )}
            </div>
          </div>
        )}

        {tab === "hisab" && (
          <main className="mx-auto max-w-2xl px-4 pt-4 lg:max-w-6xl lg:px-8 lg:py-8">
            <div className="lg:grid lg:grid-cols-12 lg:gap-6 lg:items-stretch">
              {/* HERO */}
              <section
                className="rounded-3xl p-5 shadow-sm lg:col-span-7 lg:flex lg:flex-col lg:justify-between lg:p-6"
                style={{ background: "var(--hero-bg)", color: "var(--hero-text)" }}
                aria-label="Today's summary"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-widest" style={{ color: "var(--hero-dim)" }}>
                        Today's Net Profit · {prettyDate(today)}
                      </p>
                      <p className="tnum mt-1 text-5xl font-extrabold" style={{ color: todayFinal < 0 ? "var(--loss)" : "var(--hero-lime)" }}>
                        {fmtSigned(todayFinal)}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <div className="rounded-2xl px-3 py-2 text-right" style={{ background: "var(--hero-box)" }}>
                        <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--hero-dim)" }}>
                          Cash in Hand
                        </p>
                        <p className="tnum text-base font-extrabold" style={{ color: "var(--hero-text)" }}>
                          {fmtSigned(todayCashInHand)}
                        </p>
                      </div>
                      <button
                        onClick={() => setShowSummary(true)}
                        className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-extrabold"
                        style={{ background: "var(--hero-box)", color: "var(--hero-text)" }}
                      >
                        <FileText className="h-3 w-3" /> Summary
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 text-sm" style={{ color: "var(--hero-dim)" }}>
                    Fare − commission − petrol (incl. pickup km) − expenses
                  </p>
                  <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                    {[
                      { l: "Total Fare", v: fmt(tSum.fare) },
                      { l: "Commission", v: `−${fmt(tSum.comm)}` },
                      { l: "Petrol", v: `−${fmt(tSum.fuel)}` },
                      { l: "Expenses", v: `−${fmt(todayExpTotal)}` },
                    ].map((x) => (
                      <div key={x.l} className="rounded-xl px-1 py-2" style={{ background: "var(--hero-box)" }}>
                        <p className="tnum text-[13px] font-bold">{x.v}</p>
                        <p className="text-[11px]" style={{ color: "var(--hero-dim)" }}>
                          {x.l}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="mt-4">
                  <div className="flex items-baseline justify-between">
                    <p className="text-sm font-bold">Monthly Target · {fmt(s.monthly_target)}</p>
                    <p className="tnum text-sm font-extrabold" style={{ color: "var(--hero-text)" }}>
                      {targetPct.toFixed(0)}%
                    </p>
                  </div>
                  <div
                    className="mt-2 h-3 overflow-hidden rounded-full"
                    style={{ background: "var(--hero-track)" }}
                    role="progressbar"
                    aria-valuenow={Math.round(targetPct)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Monthly target progress"
                  >
                    <div className="h-full rounded-full" style={{ width: `${targetPct}%`, background: "var(--accent)" }} />
                  </div>
                  <p className="mt-2 text-[13px]" style={{ color: "var(--hero-dim)" }}>
                    This month so far <b style={{ color: "var(--hero-text)" }}>{fmtSigned(monthFinal)}</b>
                    {remaining > 0 ? (
                      <>
                        {" "}
                        · Remaining <b style={{ color: "var(--hero-text)" }}>{fmt(remaining)}</b> · ~{fmt(perDayNeeded)}/day needed
                      </>
                    ) : (
                      <> · Target achieved!</>
                    )}
                  </p>
                </div>
              </section>

              {/* Right Column on Laptop: Quick Stats + Shift + Wallet + Oil + Actions */}
              <div className="lg:col-span-5 lg:flex lg:flex-col lg:justify-between lg:gap-3">
                {/* Quick stats */}
                <section className="mt-4 grid grid-cols-3 gap-3 lg:mt-0" aria-label="Monthly stats">
                  {[
                    { l: "Month Rides", v: String(monthRides.length) },
                    { l: "Total KM (Month)", v: `${Math.round(mSum.km)} km` },
                    { l: "Today's Rides", v: String(todayRides.length) },
                  ].map((x) => (
                    <div key={x.l} className="rounded-2xl bg-[var(--surface)] p-3 text-center shadow-sm">
                      <p className="tnum text-xl font-extrabold">{x.v}</p>
                      <p className="text-[11px] font-bold text-[var(--dim)]">{x.l}</p>
                    </div>
                  ))}
                </section>

                {/* Optional Shift & inDrive Wallet Stacked Cards */}
                <div className="mt-3 space-y-2.5 lg:mt-0">
                  <div className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--surface)] px-4 py-3 shadow-sm">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface2)] text-[var(--dim)]">
                        <Clock className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-[var(--dim)]">
                          Shift <span className="font-semibold opacity-75">(Optional)</span>
                        </p>
                        <p className="tnum text-lg font-extrabold leading-tight">
                          {activeShiftStart
                            ? formatDuration(nowMs - activeShiftStart)
                            : todayShiftMs > 0
                              ? formatDuration(todayShiftMs)
                              : "0m 00s"}
                        </p>
                        <p className="tnum text-[11px] font-semibold text-[var(--dim)]">
                          {trueHourly != null ? `${fmt(trueHourly)}/hr today` : "Tap Start when riding"}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={toggleShift}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold text-white shadow-sm ${
                        activeShiftStart ? "bg-[var(--loss)]" : "bg-[var(--accent)]"
                      }`}
                    >
                      {activeShiftStart ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      {activeShiftStart ? "End" : "Start"}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--surface)] px-4 py-3 shadow-sm">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface2)] text-[var(--dim)]">
                        <Wallet className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-[var(--dim)]">Wallet</p>
                        <p className="tnum text-lg font-extrabold leading-tight" style={{ color: walletLow ? "var(--loss)" : "var(--text)" }}>
                          {fmtSigned(estimatedWallet)}
                        </p>
                        <p className="text-[11px] font-semibold text-[var(--dim)]">
                          {walletLow ? "Low balance — top up soon" : "Estimated inDrive balance"}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setWalletInput(String(Math.round(estimatedWallet)));
                        setShowWalletEdit((v) => !v);
                      }}
                      className="shrink-0 rounded-full bg-[var(--surface2)] px-4 py-2 text-xs font-extrabold"
                    >
                      Set / Top Up
                    </button>
                  </div>
                </div>

                {showWalletEdit && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveWallet.mutate(Number(walletInput) || 0);
                    }}
                    className="mt-2 flex items-center gap-2 rounded-2xl border border-[var(--accent)] bg-[var(--surface)] p-2.5 shadow-sm lg:mt-0"
                  >
                    <input
                      type="number"
                      inputMode="numeric"
                      value={walletInput}
                      onChange={(e) => setWalletInput(e.target.value)}
                      placeholder="Current wallet Rs"
                      className={inputCls}
                      required
                    />
                    <button type="submit" disabled={saveWallet.isPending} className="shrink-0 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-extrabold text-white">
                      Save
                    </button>
                  </form>
                )}

                {/* Oil change reminder bar */}
                <section className="mt-3 rounded-2xl bg-[var(--surface)] px-4 py-3 shadow-sm lg:mt-0" aria-label="Oil change tracker">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="flex items-center gap-1.5">
                      <Wrench className="h-3.5 w-3.5 text-[var(--dim)]" /> Oil Change ({Math.round(kmSinceOil)} / {oilInterval} km)
                    </span>
                    <span className={oilDue ? "text-[var(--loss)]" : "text-[var(--dim)]"}>
                      {oilDue ? "Oil change due!" : `${Math.max(0, Math.round(oilInterval - kmSinceOil))} km left`}
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface2)]">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${oilPct}%`, background: oilDue ? "var(--loss)" : oilPct >= 80 ? "var(--amber)" : "var(--accent)" }}
                    />
                  </div>
                </section>

                {/* Actions */}
                <div className="mt-4 grid grid-cols-3 gap-2.5 lg:mt-0">
                  <button
                    onClick={() => {
                      setEditingRide(null);
                      setShowRideForm(true);
                      setShowExpForm(false);
                      setShowChecker(false);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[var(--accent)] py-3.5 text-base font-extrabold text-white shadow lg:py-4"
                    aria-label="Add new ride"
                  >
                    <Plus className="h-4 w-4" /> Ride
                  </button>
                  <button
                    onClick={() => {
                      setEditingExp(null);
                      setShowExpForm(true);
                      setShowRideForm(false);
                      setShowChecker(false);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[var(--surface)] py-3.5 text-base font-extrabold shadow-sm border border-[var(--border)] lg:py-4"
                    aria-label="Add expense"
                  >
                    <Plus className="h-4 w-4" /> Expense
                  </button>
                  <button
                    onClick={() => {
                      setShowChecker((v) => !v);
                      setShowRideForm(false);
                      setShowExpForm(false);
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-2xl py-3.5 text-base font-extrabold shadow-sm border lg:py-4 ${
                      showChecker ? "border-[var(--accent)] bg-lime-50 text-[var(--accent-strong)] dark:bg-lime-950" : "border-[var(--border)] bg-[var(--surface)]"
                    }`}
                    aria-label="Quick ride check"
                  >
                    <Search className="h-4 w-4" /> Check
                  </button>
                </div>
              </div>
            </div>

            {showChecker && (
              <QuickChecker
                settings={s}
                onClose={() => setShowChecker(false)}
                onSaved={() => {
                  setShowChecker(false);
                  invalidate();
                  showToast("Ride saved");
                }}
              />
            )}

            {showRideForm && (
              <RideForm
                settings={s}
                editing={editingRide}
                onClose={() => {
                  setShowRideForm(false);
                  setEditingRide(null);
                }}
                onSaved={() => {
                  const wasEdit = Boolean(editingRide);
                  setShowRideForm(false);
                  setEditingRide(null);
                  invalidate();
                  showToast(wasEdit ? "Ride updated" : "Ride saved");
                }}
              />
            )}
            {showExpForm && (
              <ExpenseForm
                settings={s}
                editing={editingExp}
                onClose={() => {
                  setShowExpForm(false);
                  setEditingExp(null);
                }}
                onSaved={() => {
                  const wasEdit = Boolean(editingExp);
                  setShowExpForm(false);
                  setEditingExp(null);
                  invalidate();
                  showToast(wasEdit ? "Expense updated" : "Expense saved");
                }}
              />
            )}

            <div className="lg:mt-8 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
              <div className="lg:col-span-7">
                {/* Today rides */}
                <h2 className="mt-6 text-lg font-extrabold lg:mt-0">Today's Rides</h2>
                {todayRides.length === 0 && !showRideForm && (
                  <div className="mt-2 rounded-2xl bg-[var(--surface)] p-5 text-center shadow-sm">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface2)] text-[var(--dim)]">
                      <Bike className="h-6 w-6" />
                    </div>
                    <p className="mt-2 font-bold">No rides added today</p>
                    <p className="text-sm text-[var(--dim)]">
                      Tap <b>+ Ride</b> after your first trip — enter fare, km, and time to see your real profit.
                    </p>
                  </div>
                )}
                <div className="mt-2 space-y-2">
                  {todayRides.map((r) => (
                    <RideCard
                      key={r.id}
                      ride={r}
                      settings={s}
                      onEdit={() => {
                        setEditingRide(r);
                        setShowRideForm(true);
                        setShowExpForm(false);
                      }}
                      onDelete={() => delRide.mutate(r.id)}
                    />
                  ))}
                </div>

                {todayExp.length > 0 && (
                  <>
                    <h2 className="mt-6 text-lg font-extrabold">Today's Expenses</h2>
                    <div className="mt-2 space-y-2">
                      {todayExp.map((e) => (
                        <ExpenseRow
                          key={e.id}
                          e={e}
                          onEdit={() => {
                            setEditingExp(e);
                            setShowExpForm(true);
                            setShowRideForm(false);
                          }}
                          onDelete={() => delExp.mutate(e.id)}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>

              <div className="lg:col-span-5">
                {/* Profit Chart Card (7D / 30D / All / Custom) */}
                <WeekStrip data={data} settings={s} />
              </div>
            </div>
          </main>
        )}

        {tab === "tareekh" && (
          <HistoryTab
            data={data}
            settings={s}
            onEditRide={(r) => {
              setEditingRide(r);
              setShowRideForm(true);
              setShowExpForm(false);
              setTab("hisab");
            }}
            onEditExp={(e) => {
              setEditingExp(e);
              setShowExpForm(true);
              setShowRideForm(false);
              setTab("hisab");
            }}
            onDeleteRide={(id) => delRide.mutate(id)}
            onDeleteExp={(id) => delExp.mutate(id)}
            onClearHistory={async (date) => {
              await offlineApi.clearHistory(date);
              invalidate();
              showToast(date ? `Deleted history for ${date}` : "All history cleared");
            }}
          />
        )}

        {tab === "tajziya" && (
          <Suspense
            fallback={
              <div className="mx-auto max-w-2xl px-4 pt-10 text-center font-bold text-[var(--dim)] lg:max-w-6xl">
                Loading analysis…
              </div>
            }
          >
            <AnalysisTab data={data} settings={s} />
          </Suspense>
        )}

        {tab === "settings" && (
          <SettingsTab
            settings={s}
            totalKm={allKm}
            actualAvgInfo={actualAvgInfo}
            onSaved={() => {
              invalidate();
              showToast("Settings saved");
            }}
          />
        )}
      </div>

      {/* Mobile Bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-[var(--surface)] pb-safe lg:hidden" aria-label="Main">
        <div className="mx-auto grid max-w-2xl grid-cols-4">
          {navItems.map((t) => {
            const Icon = t.Icon;
            return (
              <button
                key={t.k}
                onClick={() => setTab(t.k)}
                aria-label={t.l}
                aria-current={tab === t.k ? "page" : undefined}
                className={`flex flex-col items-center py-2.5 text-xs font-bold ${
                  tab === t.k ? "text-[var(--accent-strong)]" : "text-[var(--dim)]"
                }`}
              >
                <Icon className="mb-0.5 h-5 w-5" />
                {t.l}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

function QuickChecker({
  settings,
  onClose,
  onSaved,
}: {
  settings: Settings;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [fare, setFare] = useState("");
  const [tripKm, setTripKm] = useState("");
  const [pickupKm, setPickupKm] = useState("");
  const [err, setErr] = useState("");

  const preview = useMemo(() => {
    const f = Number(fare);
    const t = Number(tripKm);
    if (!f || !t) return null;
    return calcRide({ fare: f, trip_km: t, pickup_km: Number(pickupKm) || 0, duration_min: 0 }, settings);
  }, [fare, tripKm, pickupKm, settings]);

  const mut = useMutation({
    mutationFn: async () =>
      await offlineApi.addRide({
        ride_date: todayStr(),
        fare: Number(fare),
        trip_km: Number(tripKm),
        pickup_km: Number(pickupKm) || 0,
        duration_min: 0,
        note: "",
      }),
    onSuccess: onSaved,
    onError: (e: Error) => setErr(e.message),
  });

  return (
    <section className="mt-4 rounded-3xl border-2 border-[var(--accent)] bg-[var(--surface)] p-4 shadow" aria-label="Quick ride checker">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-lg font-extrabold">
          <Search className="h-5 w-5 text-[var(--accent)]" /> Ride Check — Should I accept?
        </h3>
        <button type="button" onClick={onClose} className="rounded-lg bg-[var(--surface2)] p-2 font-bold" aria-label="Close checker">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2.5">
        <div>
          <label className={labelCls} htmlFor="qc-fare">Fare (Rs)</label>
          <input id="qc-fare" type="number" inputMode="numeric" className={inputCls} value={fare} onChange={(e) => setFare(e.target.value)} placeholder="200" />
        </div>
        <div>
          <label className={labelCls} htmlFor="qc-trip">Ride KM</label>
          <input id="qc-trip" type="number" inputMode="decimal" className={inputCls} value={tripKm} onChange={(e) => setTripKm(e.target.value)} placeholder="6.5" />
        </div>
        <div>
          <label className={labelCls} htmlFor="qc-pickup">Pickup KM</label>
          <input id="qc-pickup" type="number" inputMode="decimal" className={inputCls} value={pickupKm} onChange={(e) => setPickupKm(e.target.value)} placeholder="2" />
        </div>
      </div>
      {preview && (
        <div className={`mt-3 rounded-2xl p-3 ${verdict(preview).good ? "bg-lime-50 dark:bg-lime-950" : "bg-red-50 dark:bg-red-950"}`} aria-live="polite">
          <p className="tnum text-xl font-extrabold" style={{ color: verdict(preview).good ? "var(--profit)" : "var(--loss)" }}>
            {verdict(preview).label} · {fmtSigned(preview.net)}
          </p>
          <p className="tnum text-xs text-[var(--dim)]">
            {fmt(preview.perKm)}/km · Commission −{fmt(preview.commission)} · Petrol −{fmt(preview.fuel)}
          </p>
          <button
            type="button"
            disabled={mut.isPending}
            onClick={() => mut.mutate()}
            className="mt-2.5 w-full rounded-xl bg-[var(--accent)] py-2.5 text-sm font-extrabold text-white disabled:opacity-50"
          >
            {mut.isPending ? "Saving…" : "Accept & Save Today"}
          </button>
        </div>
      )}
      {err && <p className="mt-2 text-sm font-bold text-[var(--loss)]">{err}</p>}
    </section>
  );
}

function ExpenseRow({ e, onEdit, onDelete }: { e: Expense; onEdit: () => void; onDelete: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--surface)] p-3.5 shadow-sm">
      <div className="min-w-0 flex-1">
        <p className="font-bold">
          {e.category}
          {e.litres && e.litres > 0 ? <span className="ml-1.5 text-xs font-semibold text-[var(--dim)]">({e.litres} L)</span> : null}
          {isTempId(e.id) && (
            <span className="ml-1.5 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 align-middle text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-200">
              <Clock className="h-3 w-3" /> Pending
            </span>
          )}
        </p>
        <p className="truncate text-[13px] text-[var(--dim)]">
          {prettyDate(e.expense_date)}
          {e.note ? ` · ${e.note}` : ""}
        </p>
      </div>
      <div className="flex items-center gap-1.5">
        <p className="tnum font-extrabold text-[var(--loss)]">−{fmt(e.amount)}</p>
        {!confirming ? (
          <>
            <button onClick={onEdit} className="rounded-lg bg-[var(--surface2)] p-2 text-xs font-bold" aria-label={`Edit expense ${e.id}`}>
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setConfirming(true)}
              className="rounded-lg bg-[var(--surface2)] p-2 text-sm font-bold text-[var(--loss)]"
              aria-label={`Delete expense ${e.id}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        ) : (
          <div className="flex items-center gap-1">
            <button
              onClick={() => {
                setConfirming(false);
                onDelete();
              }}
              className="rounded-lg bg-[var(--loss)] px-2.5 py-1.5 text-xs font-extrabold text-white"
            >
              Yes
            </button>
            <button onClick={() => setConfirming(false)} className="rounded-lg bg-[var(--surface2)] px-2.5 py-1.5 text-xs font-bold">
              No
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function WeekStrip({ data, settings }: { data: Data; settings: Settings }) {
  const [range, setRange] = useState<"7d" | "30d" | "all" | "custom">("7d");
  const today = todayStr();
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [toDate, setToDate] = useState(today);

  const days = useMemo(() => {
    const out: { label: string; net: number }[] = [];
    if (range === "all") {
      // Group by month for All Time
      const map = new Map<string, number>();
      for (const r of data.rides) {
        const mk = monthKey(r.ride_date);
        map.set(mk, (map.get(mk) ?? 0) + calcRide(r, settings).net);
      }
      for (const e of data.expenses) {
        const mk = monthKey(e.expense_date);
        map.set(mk, (map.get(mk) ?? 0) - e.amount);
      }
      const keys = [...map.keys()].sort();
      if (keys.length === 0) {
        return [{ label: monthKey(today).slice(2), net: 0 }];
      }
      return keys.slice(-12).map((k) => ({ label: k.slice(2), net: map.get(k) ?? 0 }));
    }

    if (range === "custom") {
      const start = new Date(`${fromDate}T00:00:00`);
      const end = new Date(`${toDate}T00:00:00`);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
        return out;
      }
      const diffDays = Math.min(31, Math.round((end.getTime() - start.getTime()) / 86400000) + 1);
      for (let i = 0; i < diffDays; i++) {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const rides = data.rides.filter((r) => r.ride_date === ds);
        const exp = data.expenses.filter((e) => e.expense_date === ds).reduce((a, e) => a + e.amount, 0);
        const net = rides.reduce((a, r) => a + calcRide(r, settings).net, 0) - exp;
        out.push({ label: `${d.getDate()}/${d.getMonth() + 1}`, net });
      }
      return out;
    }

    const count = range === "30d" ? 30 : 7;
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const rides = data.rides.filter((r) => r.ride_date === ds);
      const exp = data.expenses.filter((e) => e.expense_date === ds).reduce((a, e) => a + e.amount, 0);
      const net = rides.reduce((a, r) => a + calcRide(r, settings).net, 0) - exp;
      const label = range === "7d" ? d.toLocaleDateString("en-GB", { weekday: "short" }) : `${d.getDate()}`;
      out.push({ label, net });
    }
    return out;
  }, [data, settings, range, fromDate, toDate, today]);

  const max = Math.max(100, ...days.map((d) => Math.abs(d.net)));
  const title =
    range === "7d" ? "Last 7 Days" : range === "30d" ? "Last 30 Days" : range === "all" ? "All Time" : "Custom Range";

  return (
    <div className="mt-6 rounded-2xl bg-[var(--surface)] p-4 shadow-sm lg:mt-0" aria-label="Profit chart">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-base font-extrabold">
          <BarChart3 className="h-4 w-4 text-[var(--dim)]" /> {title}
        </h2>
        <div className="flex rounded-full bg-[var(--surface2)] p-0.5 text-[11px] font-extrabold">
          {(
            [
              { k: "7d", l: "7D" },
              { k: "30d", l: "30D" },
              { k: "all", l: "All" },
              { k: "custom", l: "Custom" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.k}
              type="button"
              onClick={() => setRange(opt.k)}
              className={`min-h-0 rounded-full px-2.5 py-1 transition-colors ${
                range === opt.k ? "bg-[var(--accent)] text-white" : "text-[var(--dim)]"
              }`}
            >
              {opt.l}
            </button>
          ))}
        </div>
      </div>

      {range === "custom" && (
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className={inputCls} aria-label="From date" />
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className={inputCls} aria-label="To date" />
        </div>
      )}

      <div className="mt-3 flex items-end gap-1.5">
        {days.map((d, i) => (
          <div key={i} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            {days.length <= 12 && (
              <p className="tnum text-[10px] font-bold">{d.net !== 0 ? Math.round(d.net) : ""}</p>
            )}
            <div className="flex h-24 w-full items-end rounded-md bg-[var(--surface2)]">
              <div
                className="w-full rounded-md"
                style={{ height: `${Math.max(4, (Math.abs(d.net) / max) * 100)}%`, background: d.net < 0 ? "var(--loss)" : "var(--accent)" }}
              />
            </div>
            {(days.length <= 12 || i % 5 === 0 || i === days.length - 1) && (
              <p className="truncate text-[10px] font-bold text-[var(--dim)]">{d.label}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function RideForm({
  settings,
  editing,
  onClose,
  onSaved,
}: {
  settings: Settings;
  editing: Ride | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(editing?.ride_date ?? todayStr());
  const [fare, setFare] = useState(editing ? String(editing.fare) : "");
  const [tripKm, setTripKm] = useState(editing ? String(editing.trip_km) : "");
  const [pickupKm, setPickupKm] = useState(editing ? String(editing.pickup_km) : "");
  const [mins, setMins] = useState(editing ? String(editing.duration_min) : "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [err, setErr] = useState("");
  const [quickFares, setQuickFares] = useState<number[]>(loadQuickFares);
  const [addingChip, setAddingChip] = useState(false);
  const [newChipVal, setNewChipVal] = useState("");

  const addCustomChip = () => {
    const num = Math.round(Number(newChipVal));
    if (num >= 10 && num <= 100000 && !quickFares.includes(num)) {
      const updated = [...quickFares, num].sort((a, b) => a - b);
      setQuickFares(updated);
      try {
        localStorage.setItem(CUSTOM_FARES_KEY, JSON.stringify(updated));
      } catch {
        // ignore
      }
      setFare(String(num));
    }
    setNewChipVal("");
    setAddingChip(false);
  };

  const preview = useMemo(() => {
    const f = Number(fare);
    const t = Number(tripKm);
    if (!f || !t) return null;
    return calcRide({ fare: f, trip_km: t, pickup_km: Number(pickupKm) || 0, duration_min: Number(mins) || 0 }, settings);
  }, [fare, tripKm, pickupKm, mins, settings]);

  const mut = useMutation({
    mutationFn: async () => {
      const payload = {
        ride_date: date,
        fare: Number(fare),
        trip_km: Number(tripKm),
        pickup_km: Number(pickupKm) || 0,
        duration_min: Number(mins) || 0,
        note: note.trim(),
      };
      return editing ? await offlineApi.updateRide({ id: editing.id, ...payload }) : await offlineApi.addRide(payload);
    },
    onSuccess: onSaved,
    onError: (e: Error) => setErr(e.message),
  });

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (!fare || Number(fare) < 10) {
      setErr("Enter a valid fare — at least Rs 10.");
      return;
    }
    if (!tripKm || Number(tripKm) <= 0) {
      setErr("Enter the ride distance in km.");
      return;
    }
    setErr("");
    mut.mutate();
  };

  return (
    <form onSubmit={submit} className="mt-4 rounded-3xl border-2 border-[var(--accent)] bg-[var(--surface)] p-4 shadow" aria-label={editing ? "Edit ride form" : "New ride form"}>
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-extrabold">{editing ? "Edit Ride" : "New Ride"}</h3>
        <button type="button" onClick={onClose} className="rounded-lg bg-[var(--surface2)] p-2 font-bold" aria-label="Close form">
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Quick Fare Chips + Custom Add */}
      <div className="mt-3">
        <p className={labelCls}>Quick Fare</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {quickFares.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFare(String(f))}
              className={`tnum rounded-full px-3 py-1.5 text-xs font-extrabold transition-colors ${
                Number(fare) === f ? "bg-[var(--accent)] text-white" : "bg-[var(--surface2)] text-[var(--text)]"
              }`}
            >
              Rs {f}
            </button>
          ))}
          {!addingChip ? (
            <button
              type="button"
              onClick={() => setAddingChip(true)}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-[var(--border)] px-3 py-1.5 text-xs font-bold text-[var(--dim)]"
            >
              <Plus className="h-3 w-3" /> Custom
            </button>
          ) : (
            <div className="flex items-center gap-1">
              <input
                type="number"
                inputMode="numeric"
                value={newChipVal}
                onChange={(e) => setNewChipVal(e.target.value)}
                placeholder="e.g. 350"
                className="w-24 rounded-full border border-[var(--accent)] bg-[var(--surface)] px-2.5 py-1 text-xs font-bold outline-none tnum"
              />
              <button type="button" onClick={addCustomChip} className="rounded-full bg-[var(--accent)] px-2.5 py-1 text-xs font-extrabold text-white">
                Add
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls} htmlFor="rf-date">Date</label>
          <input id="rf-date" type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>
        <div>
          <label className={labelCls} htmlFor="rf-fare">Fare (Rs) *</label>
          <input min={10} max={100000} step={1} required id="rf-fare" type="number" inputMode="numeric" className={inputCls} value={fare} onChange={(e) => setFare(e.target.value)} placeholder="200" aria-label="Fare in rupees" />
        </div>
        <div>
          <label className={labelCls} htmlFor="rf-trip">Ride KM *</label>
          <input min={0.1} max={500} step="any" required id="rf-trip" type="number" inputMode="decimal" className={inputCls} value={tripKm} onChange={(e) => setTripKm(e.target.value)} placeholder="6.5" aria-label="Ride kilometres" />
        </div>
        <div>
          <label className={labelCls} htmlFor="rf-pickup">Pickup KM (Empty)</label>
          <input min={0} max={200} step="any" id="rf-pickup" type="number" inputMode="decimal" className={inputCls} value={pickupKm} onChange={(e) => setPickupKm(e.target.value)} placeholder="2" aria-label="Empty pickup kilometres" />
        </div>
        <div>
          <label className={labelCls} htmlFor="rf-mins">Time (min)</label>
          <input min={0} max={1440} step={1} id="rf-mins" type="number" inputMode="numeric" className={inputCls} value={mins} onChange={(e) => setMins(e.target.value)} placeholder="25" aria-label="Ride duration in minutes" />
        </div>
        <div>
          <label className={labelCls} htmlFor="rf-note">Route / Note</label>
          <input id="rf-note" type="text" className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Bosan Road → Gulgasht" maxLength={120} aria-label="Route or note" />
        </div>
      </div>
      {preview && (
        <div className={`mt-3 rounded-2xl p-3 ${preview.net >= 0 ? "bg-lime-50 dark:bg-lime-950" : "bg-red-50 dark:bg-red-950"}`} aria-live="polite">
          <p className="tnum text-lg font-extrabold" style={{ color: preview.net >= 0 ? "var(--profit)" : "var(--loss)" }}>
            Net Profit: {fmtSigned(preview.net)} · {verdict(preview).label}
          </p>
          <p className="tnum text-[13px] text-[var(--dim)]">
            Commission −{fmt(preview.commission)} · Petrol −{fmt(preview.fuel)} ({fmt(preview.fuelPerKm)}/km) · {fmt(preview.perKm)}/km
            {preview.perHour != null ? ` · ${fmt(preview.perHour)}/hr` : ""}
          </p>
        </div>
      )}
      {err && (
        <p className="mt-2 text-sm font-bold text-[var(--loss)]" role="alert">
          {err}
        </p>
      )}
      <button type="submit" disabled={mut.isPending} className="mt-3 w-full rounded-2xl bg-[var(--accent)] py-3.5 text-lg font-extrabold text-white disabled:opacity-50">
        {mut.isPending ? "Saving…" : editing ? "Update Ride" : "Save Ride"}
      </button>
    </form>
  );
}

function ExpenseForm({
  settings,
  editing,
  onClose,
  onSaved,
}: {
  settings: Settings;
  editing: Expense | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(editing?.expense_date ?? todayStr());
  const [cat, setCat] = useState(editing?.category ?? CATEGORIES[0]!);
  const [amount, setAmount] = useState(editing ? String(editing.amount) : "");
  const [litres, setLitres] = useState(editing?.litres ? String(editing.litres) : "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [err, setErr] = useState("");
  const isFuel = cat.toLowerCase().includes("petrol");

  const mut = useMutation({
    mutationFn: async () => {
      const parsedLitres = isFuel
        ? Number(litres) > 0
          ? Number(litres)
          : settings.petrol_price > 0
            ? Number((Number(amount) / settings.petrol_price).toFixed(2))
            : 0
        : 0;
      const payload = { expense_date: date, category: cat, amount: Number(amount), litres: parsedLitres, note: note.trim() };
      return editing ? await offlineApi.updateExpense({ id: editing.id, ...payload }) : await offlineApi.addExpense(payload);
    },
    onSuccess: onSaved,
    onError: (e: Error) => setErr(e.message),
  });
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (!amount || Number(amount) < 1) {
      setErr("Enter expense amount.");
      return;
    }
    setErr("");
    mut.mutate();
  };
  return (
    <form onSubmit={submit} className="mt-4 rounded-3xl border-2 border-[var(--amber)] bg-[var(--surface)] p-4 shadow" aria-label="Expense form">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-extrabold">{editing ? "Edit Expense" : "Add Expense"}</h3>
        <button type="button" onClick={onClose} className="rounded-lg bg-[var(--surface2)] p-2 font-bold" aria-label="Close expense form">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Expense category">
        {CATEGORIES.map((c) => (
          <button
            type="button"
            key={c}
            onClick={() => setCat(c)}
            aria-pressed={cat === c}
            className={`rounded-full px-3.5 py-2 text-sm font-bold ${cat === c ? "bg-[var(--amber)] text-white" : "bg-[var(--surface2)]"}`}
          >
            {c}
          </button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls} htmlFor="ef-date">Date</label>
          <input id="ef-date" type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>
        <div>
          <label className={labelCls} htmlFor="ef-amt">Amount (Rs) *</label>
          <input min={1} max={500000} step={1} required id="ef-amt" type="number" inputMode="numeric" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="500" aria-label="Expense amount" />
        </div>
      </div>
      {isFuel && (
        <div className="mt-3">
          <label className={labelCls} htmlFor="ef-litres">Litres (optional — auto-calc if empty)</label>
          <input
            id="ef-litres"
            type="number"
            step="any"
            min={0}
            max={500}
            inputMode="decimal"
            className={inputCls}
            value={litres}
            onChange={(e) => setLitres(e.target.value)}
            placeholder={amount && settings.petrol_price > 0 ? `~${(Number(amount) / settings.petrol_price).toFixed(2)} L` : "e.g. 1.5"}
          />
        </div>
      )}
      <div className="mt-3">
        <label className={labelCls} htmlFor="ef-note">Note</label>
        <input id="ef-note" type="text" className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} aria-label="Expense note" />
      </div>
      {err && (
        <p className="mt-2 text-sm font-bold text-[var(--loss)]" role="alert">
          {err}
        </p>
      )}
      <button type="submit" disabled={mut.isPending} className="mt-3 w-full rounded-2xl bg-[var(--amber)] py-3.5 text-lg font-extrabold text-white disabled:opacity-50">
        {mut.isPending ? "Saving…" : editing ? "Update Expense" : "Save Expense"}
      </button>
    </form>
  );
}

function HistoryTab({
  data,
  settings,
  onEditRide,
  onEditExp,
  onDeleteRide,
  onDeleteExp,
  onClearHistory,
}: {
  data: Data;
  settings: Settings;
  onEditRide: (r: Ride) => void;
  onEditExp: (e: Expense) => void;
  onDeleteRide: (id: string) => void;
  onDeleteExp: (id: string) => void;
  onClearHistory: (date?: string) => void;
}) {
  const [monthFilter, setMonthFilter] = useState<string>("all");
  const [customDay, setCustomDay] = useState<string>("");
  const [search, setSearch] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  const months = useMemo(() => {
    const set = new Set<string>();
    for (const r of data.rides) set.add(monthKey(r.ride_date));
    for (const e of data.expenses) set.add(monthKey(e.expense_date));
    return [...set].sort((a, b) => (a < b ? 1 : -1));
  }, [data]);

  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, { rides: Ride[]; exps: Expense[] }>();
    for (const r of data.rides) {
      if (customDay && r.ride_date !== customDay) continue;
      if (!customDay && monthFilter !== "all" && monthKey(r.ride_date) !== monthFilter) continue;
      if (q && !r.note.toLowerCase().includes(q) && !r.ride_date.includes(q)) continue;
      const g = map.get(r.ride_date) ?? { rides: [], exps: [] };
      g.rides.push(r);
      map.set(r.ride_date, g);
    }
    for (const e of data.expenses) {
      if (customDay && e.expense_date !== customDay) continue;
      if (!customDay && monthFilter !== "all" && monthKey(e.expense_date) !== monthFilter) continue;
      if (q && !e.category.toLowerCase().includes(q) && !e.note.toLowerCase().includes(q) && !e.expense_date.includes(q)) continue;
      const g = map.get(e.expense_date) ?? { rides: [], exps: [] };
      g.exps.push(e);
      map.set(e.expense_date, g);
    }
    return [...map.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [data, monthFilter, customDay, search]);

  const exportCsv = () => {
    const rows = ["Type,Date,CategoryOrFare,TripKm,PickupKm,DurationMin,NetOrAmount,Note"];
    for (const [, g] of groups) {
      for (const r of g.rides) {
        const c = calcRide(r, settings);
        rows.push(`Ride,${r.ride_date},${r.fare},${r.trip_km},${r.pickup_km},${r.duration_min},${Math.round(c.net)},"${r.note.replace(/"/g, '""')}"`);
      }
      for (const e of g.exps) {
        rows.push(`Expense,${e.expense_date},"${e.category.replace(/"/g, '""')}",0,0,0,-${e.amount},"${e.note.replace(/"/g, '""')}"`);
      }
    }
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ridehisab-${customDay || (monthFilter === "all" ? "all" : monthFilter)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 lg:max-w-6xl lg:px-8 lg:py-8">
      <div className="lg:flex lg:items-center lg:justify-between lg:gap-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-2xl font-extrabold">History — Daily Record</h2>
          <div className="flex items-center gap-1.5 lg:hidden">
            {groups.length > 0 && (
              <button
                onClick={exportCsv}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-extrabold shadow-sm"
              >
                <Download className="h-3.5 w-3.5" /> CSV
              </button>
            )}
            {(data.rides.length > 0 || data.expenses.length > 0) && !confirmClear && (
              <button
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-extrabold text-[var(--loss)] shadow-sm"
              >
                <Trash2 className="h-3.5 w-3.5" /> Clear
              </button>
            )}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 lg:mt-0 lg:flex lg:items-center">
          <select
            value={customDay ? "all" : monthFilter}
            onChange={(e) => {
              setCustomDay("");
              setMonthFilter(e.target.value);
            }}
            className={`${inputCls} lg:w-36`}
            aria-label="Filter by month"
          >
            <option value="all">All Months</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={customDay}
            onChange={(e) => setCustomDay(e.target.value)}
            className={`${inputCls} lg:w-40`}
            aria-label="Pick specific day"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search route or expense…"
            className={`${inputCls} col-span-2 lg:w-52`}
            aria-label="Search history"
          />
          {groups.length > 0 && (
            <button
              onClick={exportCsv}
              className="hidden lg:inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs font-extrabold shadow-sm shrink-0"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
          )}
          {(data.rides.length > 0 || data.expenses.length > 0) && !confirmClear && (
            <button
              onClick={() => setConfirmClear(true)}
              className="hidden lg:inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs font-extrabold text-[var(--loss)] shadow-sm shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" /> {customDay ? "Delete Day" : "Clear History"}
            </button>
          )}
        </div>
      </div>

      {confirmClear && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--loss)] bg-red-50 p-3 dark:bg-red-950">
          <p className="text-xs font-extrabold text-[var(--loss)]">
            {customDay ? `Delete all rides & expenses on ${customDay}?` : "Permanently clear ALL rides & expenses?"}
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setConfirmClear(false);
                onClearHistory(customDay || undefined);
              }}
              className="rounded-xl bg-[var(--loss)] px-3.5 py-1.5 text-xs font-extrabold text-white"
            >
              Yes, Delete
            </button>
            <button
              onClick={() => setConfirmClear(false)}
              className="rounded-xl bg-[var(--surface)] px-3.5 py-1.5 text-xs font-bold"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {groups.length === 0 && (
        <div className="mt-4 rounded-2xl bg-[var(--surface)] p-6 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface2)] text-[var(--dim)]">
            <ClipboardList className="h-6 w-6" />
          </div>
          <p className="mt-2 font-bold">No records yet</p>
          <p className="text-sm text-[var(--dim)]">Add your first ride on the Home tab and your daily history will appear here.</p>
        </div>
      )}
      {groups.map(([ds, g]) => {
        const net = g.rides.reduce((a, r) => a + calcRide(r, settings).net, 0) - g.exps.reduce((a, e) => a + e.amount, 0);
        const fare = g.rides.reduce((a, r) => a + r.fare, 0);
        return (
          <section key={ds} className="mt-5">
            <div className="flex items-baseline justify-between">
              <h3 className="font-extrabold">
                {prettyDate(ds)} <span className="text-sm font-semibold text-[var(--dim)]">{ds}</span>
              </h3>
              <p className="tnum text-sm font-bold">
                Fare {fmt(fare)} · <span style={{ color: net < 0 ? "var(--loss)" : "var(--profit)" }}>Net {fmtSigned(net)}</span>
              </p>
            </div>
            <div className="mt-2 grid gap-2 md:grid-cols-2">
              {g.rides.map((r) => (
                <RideCard key={r.id} ride={r} settings={settings} onEdit={() => onEditRide(r)} onDelete={() => onDeleteRide(r.id)} />
              ))}
              {g.exps.map((e) => (
                <ExpenseRow key={e.id} e={e} onEdit={() => onEditExp(e)} onDelete={() => onDeleteExp(e.id)} />
              ))}
            </div>
          </section>
        );
      })}
    </main>
  );
}

function SettingsTab({
  settings,
  totalKm,
  actualAvgInfo,
  onSaved,
}: {
  settings: Settings;
  totalKm: number;
  actualAvgInfo: { avg: number; litres: number; km: number } | null;
  onSaved: () => void;
}) {
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());
  const [petrol, setPetrol] = useState(String(settings.petrol_price));
  const [avg, setAvg] = useState(String(settings.bike_avg));
  const [comm, setComm] = useState(String(settings.commission_pct));
  const [target, setTarget] = useState(String(settings.monthly_target));
  const [oilKm, setOilKm] = useState(String(settings.oil_change_km ?? 1000));
  const [lastOilKm, setLastOilKm] = useState(String(settings.last_oil_change_km ?? 0));
  const [walletBal, setWalletBal] = useState(String(settings.wallet_balance ?? 0));
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    setPetrol(String(settings.petrol_price));
    setAvg(String(settings.bike_avg));
    setComm(String(settings.commission_pct));
    setTarget(String(settings.monthly_target));
    setOilKm(String(settings.oil_change_km ?? 1000));
    setLastOilKm(String(settings.last_oil_change_km ?? 0));
    setWalletBal(String(settings.wallet_balance ?? 0));
  }, [settings]);

  const fuelPerKm = Number(avg) > 0 ? Number(petrol) / Number(avg) : 0;
  const mut = useMutation({
    mutationFn: async (opts?: { overrideLastOil?: number; overrideAvg?: number }) =>
      await offlineApi.updateSettings({
        petrol_price: Number(petrol),
        bike_avg: opts?.overrideAvg ?? Number(avg),
        commission_pct: Number(comm),
        monthly_target: Number(target),
        oil_change_km: Number(oilKm) || 1000,
        last_oil_change_km: opts?.overrideLastOil ?? (Number(lastOilKm) || 0),
        wallet_balance: Number(walletBal) || 0,
        wallet_updated_at:
          Number(walletBal) !== (settings.wallet_balance ?? 0) ? Date.now() : settings.wallet_updated_at ?? 0,
      }),
    onSuccess: () => {
      setMsg("Settings saved — all calculations updated with new rates.");
      onSaved();
    },
    onError: (e: Error) => setErr(e.message),
  });
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (!(Number(petrol) > 0) || !(Number(avg) > 0)) {
      setErr("Enter valid petrol price and bike average.");
      return;
    }
    setErr("");
    setMsg("");
    mut.mutate(undefined);
  };

  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 lg:max-w-6xl lg:px-8 lg:py-8">
      <h2 className="text-2xl font-extrabold">Settings — Rates</h2>
      <p className="mt-1 text-sm text-[var(--dim)]">
        These rates are used for every ride. Changing a rate recalculates past rides too.
      </p>

      <div className="mt-4 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
        <div className="space-y-4 lg:col-span-5 lg:order-2">
          <section className="rounded-3xl bg-[var(--surface)] p-4 shadow-sm lg:p-5" aria-label="Appearance">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold">Appearance</h3>
                <p className="text-xs text-[var(--dim)]">Choose Light, Dark, or match your phone</p>
              </div>
              <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-[11px] font-bold uppercase text-[var(--dim)]">
                {theme}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label="Theme mode">
              {(
                [
                  { k: "light", l: "Light", Icon: Sun },
                  { k: "dark", l: "Dark", Icon: Moon },
                  { k: "auto", l: "Auto", Icon: Smartphone },
                ] as const
              ).map((t) => {
                const Icon = t.Icon;
                return (
                  <button
                    key={t.k}
                    type="button"
                    onClick={() => {
                      setTheme(t.k);
                      setThemeMode(t.k);
                    }}
                    aria-pressed={theme === t.k}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-2xl py-2.5 text-sm font-extrabold transition-colors ${
                      theme === t.k
                        ? "bg-[var(--accent)] text-white shadow-sm"
                        : "border border-[var(--border)] bg-[var(--surface2)] text-[var(--text)]"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {t.l}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="hidden rounded-3xl bg-[var(--surface)] p-5 shadow-sm lg:block">
            <h3 className="font-extrabold">How is profit calculated?</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-[var(--dim)]">
              <li>
                <b className="text-[var(--text)]">Net Profit</b> = Fare − Commission − Petrol − Expenses
              </li>
              <li>
                <b className="text-[var(--text)]">Petrol</b> = (Ride KM + Pickup KM) × (Petrol Price ÷ Bike Average) — empty pickup km are included because nobody pays for them.
              </li>
              <li>
                <b className="text-[var(--text)]">Good Ride</b> = at least Rs 22/km net. Rides under Rs 10/km usually lose money once time and fuel are counted.
              </li>
            </ul>
          </section>
        </div>

        <form onSubmit={submit} className="mt-4 space-y-3 rounded-3xl bg-[var(--surface)] p-4 shadow-sm lg:col-span-7 lg:order-1 lg:mt-0 lg:p-6" aria-label="Settings form">
          <div>
            <label className={labelCls} htmlFor="st-petrol">Petrol Price (Rs / litre)</label>
            <input min={50} max={2000} step={1} required id="st-petrol" type="number" inputMode="numeric" className={inputCls} value={petrol} onChange={(e) => setPetrol(e.target.value)} aria-label="Petrol price per litre" />
          </div>
          <div>
            <label className={labelCls} htmlFor="st-avg">Bike Average (km / litre)</label>
            <input min={5} max={150} step="any" required id="st-avg" type="number" inputMode="decimal" className={inputCls} value={avg} onChange={(e) => setAvg(e.target.value)} aria-label="Bike average km per litre" />
            {actualAvgInfo && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-[var(--surface2)] px-3 py-2 text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-[var(--dim)]">
                  <Fuel className="h-3.5 w-3.5" />
                  Calculated: <b className="text-[var(--text)]">{actualAvgInfo.avg} km/L</b> ({actualAvgInfo.km} km / {actualAvgInfo.litres} L)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAvg(String(actualAvgInfo.avg));
                    mut.mutate({ overrideAvg: actualAvgInfo.avg });
                  }}
                  className="rounded-lg bg-[var(--accent)] px-2.5 py-1 text-[11px] font-extrabold text-white"
                >
                  Use {actualAvgInfo.avg}
                </button>
              </div>
            )}
          </div>
          <div>
            <label className={labelCls} htmlFor="st-comm">inDrive Deduction — Commission + GST (%)</label>
            <input min={0} max={50} step="any" required id="st-comm" type="number" inputMode="decimal" className={inputCls} value={comm} onChange={(e) => setComm(e.target.value)} aria-label="Commission percent" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="st-target">Monthly Target (Rs)</label>
              <input min={0} max={10000000} step={1} required id="st-target" type="number" inputMode="numeric" className={inputCls} value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Monthly target in rupees" />
            </div>
            <div>
              <label className={labelCls} htmlFor="st-wallet">inDrive Wallet (Rs)</label>
              <input min={-100000} max={10000000} step={1} id="st-wallet" type="number" inputMode="numeric" className={inputCls} value={walletBal} onChange={(e) => setWalletBal(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="st-oil">Oil Change Interval (km)</label>
              <input min={200} max={20000} step={50} required id="st-oil" type="number" inputMode="numeric" className={inputCls} value={oilKm} onChange={(e) => setOilKm(e.target.value)} />
            </div>
            <div>
              <label className={labelCls} htmlFor="st-lastoil">Last Oil Change (km)</label>
              <input min={0} max={1000000} step="any" id="st-lastoil" type="number" inputMode="decimal" className={inputCls} value={lastOilKm} onChange={(e) => setLastOilKm(e.target.value)} />
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const rounded = Math.round(totalKm);
              setLastOilKm(String(rounded));
              mut.mutate({ overrideLastOil: rounded });
            }}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface2)] py-2.5 text-sm font-bold"
          >
            <Wrench className="h-4 w-4" /> Just Changed Oil (Reset at {Math.round(totalKm)} km)
          </button>
          <p className="tnum rounded-xl bg-[var(--surface2)] p-3 text-sm font-bold">Your fuel cost: {fmt(fuelPerKm)} per km</p>
          {msg && (
            <p className="text-sm font-bold text-[var(--profit)]" role="status">
              {msg}
            </p>
          )}
          {err && (
            <p className="text-sm font-bold text-[var(--loss)]" role="alert">
              {err}
            </p>
          )}
          <button type="submit" disabled={mut.isPending} className="w-full rounded-2xl bg-[var(--accent)] py-3.5 text-lg font-extrabold text-white disabled:opacity-50">
            {mut.isPending ? "Saving…" : "Save Settings"}
          </button>
        </form>
      </div>
      <section className="mt-4 rounded-3xl bg-[var(--surface)] p-4 shadow-sm lg:hidden">
        <h3 className="font-extrabold">How is profit calculated?</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[var(--dim)]">
          <li>
            <b className="text-[var(--text)]">Net Profit</b> = Fare − Commission − Petrol − Expenses
          </li>
          <li>
            <b className="text-[var(--text)]">Petrol</b> = (Ride KM + Pickup KM) × (Petrol Price ÷ Bike Average) — empty pickup km are included because nobody pays for them.
          </li>
          <li>
            <b className="text-[var(--text)]">Good Ride</b> = at least Rs 22/km net. Rides under Rs 10/km usually lose money once time and fuel are counted.
          </li>
        </ul>
      </section>
    </main>
  );
}
