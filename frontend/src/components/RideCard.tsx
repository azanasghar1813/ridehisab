import { useState } from "react";
import type { Ride, Settings } from "../api";
import { calcRide, fmt, fmtSigned, verdict } from "../lib/calc";

export function RideCard({
  ride,
  settings,
  onEdit,
  onDelete,
}: {
  ride: Ride;
  settings: Settings;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const c = calcRide(ride, settings);
  const v = verdict(c);

  return (
    <article className="rounded-2xl bg-[var(--surface)] p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="tnum text-xl font-extrabold">
            {fmtSigned(c.net)}{" "}
            <span
              className={`ml-1 rounded-full px-2 py-0.5 align-middle text-[11px] font-extrabold ${
                v.good
                  ? "bg-lime-100 text-lime-800 dark:bg-lime-900 dark:text-lime-200"
                  : "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
              }`}
            >
              {v.label}
            </span>
          </p>
          <p className="tnum mt-0.5 text-sm text-[var(--dim)]">
            Fare {fmt(ride.fare)} · {ride.trip_km} km ride
            {ride.pickup_km > 0 ? ` + ${ride.pickup_km} km pickup` : ""}
            {ride.duration_min > 0 ? ` · ${ride.duration_min} min` : ""}
          </p>
        </div>
        <p className="tnum text-right text-sm font-bold text-[var(--dim)]">
          {fmt(c.perKm)}/km
          {c.perHour != null ? (
            <>
              <br />
              {fmt(c.perHour)}/ghanta
            </>
          ) : null}
        </p>
      </div>
      <p className="tnum mt-2 text-[13px] text-[var(--dim)]">
        Commission −{fmt(c.commission)} · Petrol −{fmt(c.fuel)}
        {ride.pickup_km > 0 ? ` (pickup pe ${fmt(c.deadCost)} zaya)` : ""}
      </p>
      {ride.note && <p className="mt-1 text-[13px]">📍 {ride.note}</p>}
      {(onEdit || onDelete) && (
        <div className="mt-2 flex items-center gap-2">
          {onEdit && (
            <button
              onClick={onEdit}
              className="rounded-lg bg-[var(--surface2)] px-4 py-1.5 text-sm font-bold"
              aria-label={`Ride edit karo ${ride.id}`}
            >
              Edit
            </button>
          )}
          {onDelete && !confirming && (
            <button
              onClick={() => setConfirming(true)}
              className="rounded-lg bg-[var(--surface2)] px-4 py-1.5 text-sm font-bold text-[var(--loss)]"
              aria-label={`Ride delete karo ${ride.id}`}
            >
              Delete
            </button>
          )}
          {onDelete && confirming && (
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-[var(--loss)]">Pakka?</span>
              <button
                onClick={() => {
                  setConfirming(false);
                  onDelete();
                }}
                className="rounded-lg bg-[var(--loss)] px-3 py-1.5 text-xs font-extrabold text-white"
              >
                Haan
              </button>
              <button
                onClick={() => setConfirming(false)}
                className="rounded-lg bg-[var(--surface2)] px-3 py-1.5 text-xs font-bold"
              >
                Nahi
              </button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
