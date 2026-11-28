# Data Plan

## Context provenance
- `meiny bike py chalana basically` (prior user statement; app is bike-first, not car — defaults and per-km math are for a bike in Multan)
- `humny iski calcuation k lye software type bnana mtlb PWA bna lyn gy online website jo mobile mn b chal jy gi` (prior user statement; mobile-first, phone is the primary device)
- `OK bnao indrive wlaa pora app / calcuation wala / profit los etc sb kuch / premium qism ka / level or amazing` (verbatim build request; full inDrive calculator with profit/loss, premium quality)
- Friend's voice-note spec as relayed by the assistant and accepted by Azan: per-ride fields (fare, distance, time, petrol) with automatic calculation, per-ride profit-or-loss verdict, monthly target + monthly profit/loss, daily-basis history and analysis, with the Rs 200 fare example where a ride that looks good can be a loss once time and distance are counted (assistant summary in parent conversation; shapes the ride form, verdict logic, and daily/monthly views)
- `Commission 7% hai... total katauti taqreeban 12% banti hai` + `Petrol aaj kal Rs. 314/litre hai (26 Nov 2026)` + `bike 45–55 km/l` + `bike sirf ~Rs. 6.60/km` (assistant research already presented to and discussed with Azan in the parent conversation; used ONLY as editable starting defaults in Settings — commission 12%, petrol Rs 314/L, bike average 50 km/L — every one changeable by Azan in the app, never presented as live data)
- Dead mileage point from the parent conversation (`pickup tak jaane ke 2–3 km... in ka paisa koi nahi deta`) — the ride form has a separate pickup/dead-km field so true profit counts unpaid kilometres

## Tested sources
No external or live source is used. All core data is user-entered (rides, expenses, settings) and persisted in the artifact database. The grounded defaults above come from the parent conversation itself, not from a new fetch, and are stored as editable settings rows, not hard-coded claims.

Imagery not needed: this is a personal calculation/ledger tool for one rider — its content is numbers, forms, and charts the rider generates himself; there are no places, products, or subjects to photograph, and decorative imagery would compete with the profit figures that are the product.

## Long-term data behavior
- **Refresh policy**: No external refresh. Data changes only when Azan adds/edits/deletes a ride, expense, or setting. No cron, no scheduled job.
- **Growth**: One row per ride and per expense; lists are grouped by day and month so months of daily riding stay scannable. Starts empty — no seeded rides or expenses; only the single settings row carries the editable defaults from the parent conversation.
- **Ordering**: Rides and expenses newest-first; history grouped by date descending; analysis windows are last 7 days, last 30 days, and current month.
- **Time semantics**: Ride/expense dates are plain local calendar dates (YYYY-MM-DD, Asia/Karachi riding day) stored as text — a ride belongs to the day the rider says it happened, with no timezone conversion. Duration is stored in minutes as entered. Created-at timestamps are audit-only and not displayed as ride times.
