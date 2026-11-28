import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type Expense, type GetAllResponse, type Ride, type Settings } from "./api";
import { RideCard } from "./components/RideCard";
import { calcRide, fmt, fmtSigned, monthKey, prettyDate, todayStr, verdict } from "./lib/calc";
import { getStoredTheme, setThemeMode, type ThemeMode } from "./lib/theme";
import {
  DEFAULT_DATA,
  fetchAllWithOfflineFallback,
  isTempId,
  offlineApi,
  readCachedData,
  readOutbox,
  syncOutbox,
} from "./lib/offlineSync";

const AnalysisTab = lazy(() => import("./components/AnalysisTab").then((m) => ({ default: m.AnalysisTab })));

type Data = GetAllResponse;

const CATEGORIES = ["Petrol (Extra)", "Oil Change", "Maintenance", "Mobile Load", "Food / Tea", "Other"];

const inputCls =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-base font-semibold text-[var(--text)] outline-none focus:border-[var(--accent)] tnum";
const labelCls = "block text-xs font-bold uppercase tracking-wide text-[var(--dim)] mb-1.5";

export function App() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"hisab" | "tareekh" | "tajziya" | "settings">("hisab");
  const [showRideForm, setShowRideForm] = useState(false);
  const [showExpForm, setShowExpForm] = useState(false);
  const [showChecker, setShowChecker] = useState(false);
  const [editingRide, setEditingRide] = useState<Ride | null>(null);
  const [editingExp, setEditingExp] = useState<Expense | null>(null);
  const [online, setOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));
  const [pendingCount, setPendingCount] = useState(() => readOutbox().length);
  const [isSyncing, setIsSyncing] = useState(false);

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

    // Initial sync attempt + periodic retry every 20s when pending items exist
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
  const delRide = useMutation({ mutationFn: async (id: string) => await offlineApi.deleteRide(id), onSuccess: invalidate });
  const delExp = useMutation({ mutationFn: async (id: string) => await offlineApi.deleteExpense(id), onSuccess: invalidate });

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

  const navItems = [
    { k: "hisab", l: "Home", i: "🏠" },
    { k: "tareekh", l: "History", i: "📋" },
    { k: "tajziya", l: "Analysis", i: "📊" },
    { k: "settings", l: "Settings", i: "⚙️" },
  ] as const;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] pb-28 pt-safe lg:flex lg:pb-0">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-[var(--border)] lg:bg-[var(--surface)] lg:p-5 lg:sticky lg:top-0 lg:h-screen">
        <div>
          <div className="flex items-center gap-3 px-2 pb-6 border-b border-[var(--border)]">
            <img src="/icon.webp" alt="RideHisab" className="h-10 w-10 rounded-xl object-cover shadow-sm" />
            <div>
              <h1 className="text-lg font-extrabold leading-tight">RideHisab</h1>
              <p className="text-xs font-semibold text-[var(--dim)]">Bike Profit Tracker</p>
            </div>
          </div>

          <nav className="mt-5 space-y-1.5" aria-label="Desktop navigation">
            {navItems.map((t) => (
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
                <span className="text-lg" aria-hidden>{t.i}</span>
                {t.l}
              </button>
            ))}
          </nav>
        </div>

        <div className="rounded-2xl bg-[var(--surface2)] p-3 text-xs font-bold">
          {!online ? (
            <p className="text-amber-700 dark:text-amber-300">📡 Offline Mode{pendingCount > 0 ? ` · ${pendingCount} pending` : ""}</p>
          ) : isSyncing ? (
            <p className="text-[var(--profit)]">🔄 Syncing {pendingCount}…</p>
          ) : pendingCount > 0 ? (
            <div className="flex items-center justify-between gap-2">
              <span>⏳ {pendingCount} pending</span>
              <button onClick={() => void runSync()} className="rounded-lg bg-[var(--accent)] px-2 py-1 text-[11px] font-extrabold text-white">
                Sync
              </button>
            </div>
          ) : (
            <p className="text-[var(--dim)]">🟢 Online · Synced</p>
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
              <span>
                {!online
                  ? `📡 Offline Mode — Saved on phone${pendingCount > 0 ? ` (${pendingCount} pending)` : ""}`
                  : isSyncing
                    ? `🔄 Syncing ${pendingCount} change${pendingCount === 1 ? "" : "s"}…`
                    : `⏳ ${pendingCount} change${pendingCount === 1 ? "" : "s"} waiting to sync`}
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
              <section className="rounded-3xl p-5 lg:col-span-7 lg:flex lg:flex-col lg:justify-between lg:p-6" style={{ background: "var(--hero-bg)", color: "var(--hero-text)" }} aria-label="Today's summary">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-widest" style={{ color: "var(--hero-dim)" }}>
                        Today's Net Profit · {prettyDate(today)}
                      </p>
                      <p className="tnum mt-1 text-5xl font-extrabold" style={{ color: todayFinal < 0 ? "#F87171" : "var(--hero-lime)" }}>
                        {fmtSigned(todayFinal)}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-white/10 px-3 py-2 text-right">
                      <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--hero-dim)" }}>
                        Cash in Hand
                      </p>
                      <p className="tnum text-base font-extrabold" style={{ color: "var(--hero-text)" }}>
                        {fmtSigned(todayCashInHand)}
                      </p>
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
                      <div key={x.l} className="rounded-xl bg-white/5 px-1 py-2">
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
                    <p className="tnum text-sm font-extrabold" style={{ color: "#F5B544" }}>
                      {targetPct.toFixed(0)}%
                    </p>
                  </div>
                  <div
                    className="mt-2 h-3 overflow-hidden rounded-full bg-white/10"
                    role="progressbar"
                    aria-valuenow={Math.round(targetPct)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Monthly target progress"
                  >
                    <div className="h-full rounded-full" style={{ width: `${targetPct}%`, background: "#F5B544" }} />
                  </div>
                  <p className="mt-2 text-[13px]" style={{ color: "var(--hero-dim)" }}>
                    This month so far <b style={{ color: "var(--hero-text)" }}>{fmtSigned(monthFinal)}</b>
                    {remaining > 0 ? (
                      <>
                        {" "}
                        · Remaining <b style={{ color: "var(--hero-text)" }}>{fmt(remaining)}</b> · ~{fmt(perDayNeeded)}/day needed
                      </>
                    ) : (
                      <> · Target achieved! 🎉</>
                    )}
                  </p>
                </div>
              </section>

              {/* Right Column on Laptop: Quick Stats + Oil Change + Actions */}
              <div className="lg:col-span-5 lg:flex lg:flex-col lg:justify-between">
                {/* Quick stats */}
                <section className="mt-4 grid grid-cols-3 gap-3 lg:mt-0" aria-label="Monthly stats">
                  {[
                    { l: "Month Rides", v: String(monthRides.length) },
                    { l: "Total KM (Month)", v: `${Math.round(mSum.km)} km` },
                    { l: "Today's Rides", v: String(todayRides.length) },
                  ].map((x) => (
                    <div key={x.l} className="rounded-2xl bg-[var(--surface)] p-3 text-center shadow-sm lg:p-4">
                      <p className="tnum text-xl font-extrabold lg:text-2xl">{x.v}</p>
                      <p className="text-[11px] font-bold text-[var(--dim)]">{x.l}</p>
                    </div>
                  ))}
                </section>

                {/* Oil change reminder bar */}
                <section className="mt-3 rounded-2xl bg-[var(--surface)] px-4 py-3 shadow-sm lg:mt-0 lg:py-4" aria-label="Oil change tracker">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>🛢️ Oil Change ({Math.round(kmSinceOil)} / {oilInterval} km)</span>
                    <span className={oilDue ? "text-[var(--loss)]" : "text-[var(--dim)]"}>
                      {oilDue ? "Oil change due!" : `${Math.max(0, Math.round(oilInterval - kmSinceOil))} km left`}
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-[var(--surface2)]">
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
                    className="rounded-2xl bg-[var(--accent)] py-3.5 text-base font-extrabold text-white shadow lg:py-4"
                    aria-label="Add new ride"
                  >
                    + Ride
                  </button>
                  <button
                    onClick={() => {
                      setEditingExp(null);
                      setShowExpForm(true);
                      setShowRideForm(false);
                      setShowChecker(false);
                    }}
                    className="rounded-2xl bg-[var(--surface)] py-3.5 text-base font-extrabold shadow-sm border border-[var(--border)] lg:py-4"
                    aria-label="Add expense"
                  >
                    + Expense
                  </button>
                  <button
                    onClick={() => {
                      setShowChecker((v) => !v);
                      setShowRideForm(false);
                      setShowExpForm(false);
                    }}
                    className={`rounded-2xl py-3.5 text-base font-extrabold shadow-sm border lg:py-4 ${
                      showChecker ? "border-[var(--accent)] bg-lime-50 text-[var(--accent-strong)] dark:bg-lime-950" : "border-[var(--border)] bg-[var(--surface)]"
                    }`}
                    aria-label="Quick ride check"
                  >
                    🔍 Check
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
                  setShowRideForm(false);
                  setEditingRide(null);
                  invalidate();
                }}
              />
            )}
            {showExpForm && (
              <ExpenseForm
                editing={editingExp}
                onClose={() => {
                  setShowExpForm(false);
                  setEditingExp(null);
                }}
                onSaved={() => {
                  setShowExpForm(false);
                  setEditingExp(null);
                  invalidate();
                }}
              />
            )}

            <div className="lg:mt-8 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
              <div className="lg:col-span-7">
                {/* Today rides */}
                <h2 className="mt-6 text-lg font-extrabold lg:mt-0">Today's Rides</h2>
                {todayRides.length === 0 && !showRideForm && (
                  <div className="mt-2 rounded-2xl bg-[var(--surface)] p-5 text-center shadow-sm">
                    <p className="text-4xl" aria-hidden>
                      🏍️
                    </p>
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
                {/* Last 7 days strip */}
                <h2 className="mt-6 text-lg font-extrabold lg:mt-0">Last 7 Days</h2>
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

        {tab === "settings" && <SettingsTab settings={s} totalKm={allKm} onSaved={invalidate} />}
      </div>

      {/* Mobile Bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-[var(--surface)] pb-safe lg:hidden" aria-label="Main">
        <div className="mx-auto grid max-w-2xl grid-cols-4">
          {navItems.map((t) => (
            <button
              key={t.k}
              onClick={() => setTab(t.k)}
              aria-label={t.l}
              aria-current={tab === t.k ? "page" : undefined}
              className={`flex flex-col items-center py-2.5 text-xs font-bold ${
                tab === t.k ? "text-[var(--accent-strong)]" : "text-[var(--dim)]"
              }`}
            >
              <span className="text-xl" aria-hidden>
                {t.i}
              </span>
              {t.l}
            </button>
          ))}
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
        <h3 className="text-lg font-extrabold">🔍 Ride Check — Should I accept?</h3>
        <button type="button" onClick={onClose} className="rounded-lg bg-[var(--surface2)] px-3 py-1.5 font-bold" aria-label="Close checker">
          ✕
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
          {isTempId(e.id) && (
            <span className="ml-1.5 rounded-full bg-amber-100 px-2 py-0.5 align-middle text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-200">
              ⏳ Pending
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
            <button onClick={onEdit} className="rounded-lg bg-[var(--surface2)] px-2.5 py-1.5 text-xs font-bold" aria-label={`Edit expense ${e.id}`}>
              Edit
            </button>
            <button
              onClick={() => setConfirming(true)}
              className="rounded-lg bg-[var(--surface2)] px-2.5 py-1.5 text-sm font-bold text-[var(--loss)]"
              aria-label={`Delete expense ${e.id}`}
            >
              ✕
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
  const days = useMemo(() => {
    const out: { label: string; net: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const rides = data.rides.filter((r) => r.ride_date === ds);
      const exp = data.expenses.filter((e) => e.expense_date === ds).reduce((a, e) => a + e.amount, 0);
      const net = rides.reduce((a, r) => a + calcRide(r, settings).net, 0) - exp;
      out.push({ label: d.toLocaleDateString("en-GB", { weekday: "narrow" }), net });
    }
    return out;
  }, [data, settings]);
  const max = Math.max(100, ...days.map((d) => Math.abs(d.net)));
  return (
    <div className="mt-2 flex items-end gap-2 rounded-2xl bg-[var(--surface)] p-4 shadow-sm" aria-label="Last 7 days profit chart">
      {days.map((d, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-1">
          <p className="tnum text-[10px] font-bold">{d.net !== 0 ? Math.round(d.net) : ""}</p>
          <div className="flex h-20 w-full items-end rounded-md bg-[var(--surface2)]">
            <div
              className="w-full rounded-md"
              style={{ height: `${Math.max(4, (Math.abs(d.net) / max) * 100)}%`, background: d.net < 0 ? "var(--loss)" : "var(--accent)" }}
            />
          </div>
          <p className="text-[11px] font-bold text-[var(--dim)]">{d.label}</p>
        </div>
      ))}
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
        <button type="button" onClick={onClose} className="rounded-lg bg-[var(--surface2)] px-3 py-1.5 font-bold" aria-label="Close form">
          ✕
        </button>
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

function ExpenseForm({ editing, onClose, onSaved }: { editing: Expense | null; onClose: () => void; onSaved: () => void }) {
  const [date, setDate] = useState(editing?.expense_date ?? todayStr());
  const [cat, setCat] = useState(editing?.category ?? CATEGORIES[0]!);
  const [amount, setAmount] = useState(editing ? String(editing.amount) : "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [err, setErr] = useState("");
  const mut = useMutation({
    mutationFn: async () => {
      const payload = { expense_date: date, category: cat, amount: Number(amount), note: note.trim() };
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
        <button type="button" onClick={onClose} className="rounded-lg bg-[var(--surface2)] px-3 py-1.5 font-bold" aria-label="Close expense form">
          ✕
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
}: {
  data: Data;
  settings: Settings;
  onEditRide: (r: Ride) => void;
  onEditExp: (e: Expense) => void;
  onDeleteRide: (id: string) => void;
  onDeleteExp: (id: string) => void;
}) {
  const [monthFilter, setMonthFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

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
      if (monthFilter !== "all" && monthKey(r.ride_date) !== monthFilter) continue;
      if (q && !r.note.toLowerCase().includes(q) && !r.ride_date.includes(q)) continue;
      const g = map.get(r.ride_date) ?? { rides: [], exps: [] };
      g.rides.push(r);
      map.set(r.ride_date, g);
    }
    for (const e of data.expenses) {
      if (monthFilter !== "all" && monthKey(e.expense_date) !== monthFilter) continue;
      if (q && !e.category.toLowerCase().includes(q) && !e.note.toLowerCase().includes(q) && !e.expense_date.includes(q)) continue;
      const g = map.get(e.expense_date) ?? { rides: [], exps: [] };
      g.exps.push(e);
      map.set(e.expense_date, g);
    }
    return [...map.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [data, monthFilter, search]);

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
    a.download = `ridehisab-${monthFilter === "all" ? "all" : monthFilter}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 lg:max-w-6xl lg:px-8 lg:py-8">
      <div className="lg:flex lg:items-center lg:justify-between lg:gap-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-2xl font-extrabold">History — Daily Record</h2>
          {groups.length > 0 && (
            <button
              onClick={exportCsv}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-extrabold shadow-sm lg:hidden"
            >
              ⬇ CSV
            </button>
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5 lg:mt-0 lg:flex lg:items-center">
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className={`${inputCls} lg:w-44`}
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
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search route or expense…"
            className={`${inputCls} lg:w-64`}
            aria-label="Search history"
          />
          {groups.length > 0 && (
            <button
              onClick={exportCsv}
              className="hidden lg:inline-flex items-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs font-extrabold shadow-sm shrink-0"
            >
              ⬇ Export CSV
            </button>
          )}
        </div>
      </div>

      {groups.length === 0 && (
        <div className="mt-4 rounded-2xl bg-[var(--surface)] p-6 text-center shadow-sm">
          <p className="text-4xl" aria-hidden>
            📋
          </p>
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

function SettingsTab({ settings, totalKm, onSaved }: { settings: Settings; totalKm: number; onSaved: () => void }) {
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());
  const [petrol, setPetrol] = useState(String(settings.petrol_price));
  const [avg, setAvg] = useState(String(settings.bike_avg));
  const [comm, setComm] = useState(String(settings.commission_pct));
  const [target, setTarget] = useState(String(settings.monthly_target));
  const [oilKm, setOilKm] = useState(String(settings.oil_change_km ?? 1000));
  const [lastOilKm, setLastOilKm] = useState(String(settings.last_oil_change_km ?? 0));
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    setPetrol(String(settings.petrol_price));
    setAvg(String(settings.bike_avg));
    setComm(String(settings.commission_pct));
    setTarget(String(settings.monthly_target));
    setOilKm(String(settings.oil_change_km ?? 1000));
    setLastOilKm(String(settings.last_oil_change_km ?? 0));
  }, [settings]);

  const fuelPerKm = Number(avg) > 0 ? Number(petrol) / Number(avg) : 0;
  const mut = useMutation({
    mutationFn: async (overrideLastOil?: number) =>
      await offlineApi.updateSettings({
        petrol_price: Number(petrol),
        bike_avg: Number(avg),
        commission_pct: Number(comm),
        monthly_target: Number(target),
        oil_change_km: Number(oilKm) || 1000,
        last_oil_change_km: overrideLastOil ?? (Number(lastOilKm) || 0),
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
                  { k: "light", l: "☀️ Light" },
                  { k: "dark", l: "🌙 Dark" },
                  { k: "auto", l: "📱 Auto" },
                ] as const
              ).map((t) => (
                <button
                  key={t.k}
                  type="button"
                  onClick={() => {
                    setTheme(t.k);
                    setThemeMode(t.k);
                  }}
                  aria-pressed={theme === t.k}
                  className={`rounded-2xl py-2.5 text-sm font-extrabold transition-colors ${
                    theme === t.k
                      ? "bg-[var(--accent)] text-white shadow-sm"
                      : "border border-[var(--border)] bg-[var(--surface2)] text-[var(--text)]"
                  }`}
                >
                  {t.l}
                </button>
              ))}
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
        </div>
        <div>
          <label className={labelCls} htmlFor="st-comm">inDrive Deduction — Commission + GST (%)</label>
          <input min={0} max={50} step="any" required id="st-comm" type="number" inputMode="decimal" className={inputCls} value={comm} onChange={(e) => setComm(e.target.value)} aria-label="Commission percent" />
        </div>
        <div>
          <label className={labelCls} htmlFor="st-target">Monthly Target (Rs)</label>
          <input min={0} max={10000000} step={1} required id="st-target" type="number" inputMode="numeric" className={inputCls} value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Monthly target in rupees" />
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
            mut.mutate(rounded);
          }}
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface2)] py-2.5 text-sm font-bold"
        >
          🛢️ Just Changed Oil (Reset at {Math.round(totalKm)} km)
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
