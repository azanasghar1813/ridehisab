import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../models.dart';
import '../native_bridge.dart';
import '../theme.dart';
import '../widgets/ride_card.dart';

class HomeTab extends StatelessWidget {
  final AppData data;
  final AppColors c;
  final NativePermissions perms;
  final bool gpsTracking;
  final double gpsKm;
  final List<DetectedOffer> liveOffers;
  final int? activeShiftStart;
  final int nowMs;
  final VoidCallback onRefreshPerms;
  final VoidCallback onTestOverlay;
  final ValueChanged<bool> onToggleOverlay;
  final VoidCallback onToggleGps;
  final VoidCallback onToggleShift;
  final VoidCallback onOpenSummary;
  final VoidCallback onAddRide;
  final VoidCallback onAddExpense;
  final VoidCallback onOpenChecker;
  final VoidCallback onEditWallet;
  final void Function(Ride) onEditRide;
  final void Function(String) onDeleteRide;
  final void Function(String) onDeleteExpense;

  const HomeTab({
    super.key,
    required this.data,
    required this.c,
    required this.perms,
    required this.gpsTracking,
    required this.gpsKm,
    required this.liveOffers,
    required this.activeShiftStart,
    required this.nowMs,
    required this.onRefreshPerms,
    required this.onTestOverlay,
    required this.onToggleOverlay,
    required this.onToggleGps,
    required this.onToggleShift,
    required this.onOpenSummary,
    required this.onAddRide,
    required this.onAddExpense,
    required this.onOpenChecker,
    required this.onEditWallet,
    required this.onEditRide,
    required this.onDeleteRide,
    required this.onDeleteExpense,
  });

  String _fmtDur(int ms) {
    final sec = math.max(0, ms ~/ 1000);
    final h = sec ~/ 3600;
    final m = (sec % 3600) ~/ 60;
    final s = sec % 60;
    return h > 0 ? '${h}h ${m}m' : '${m}m ${s.toString().padLeft(2, '0')}s';
  }

  @override
  Widget build(BuildContext context) {
    final s = data.settings;
    final today = todayStr();
    final mk = monthKey(today);

    final todayRides = data.rides.where((r) => r.rideDate == today).toList();
    final monthRides = data.rides.where((r) => monthKey(r.rideDate) == mk).toList();
    final todayExp = data.expenses.where((e) => e.expenseDate == today).toList();
    final monthExp = data.expenses.where((e) => monthKey(e.expenseDate) == mk).toList();

    int tFare = 0;
    double tNet = 0, tComm = 0, tFuel = 0;
    for (final r in todayRides) {
      final calc = calcRide(r.fare, r.tripKm, r.pickupKm, r.durationMin, s);
      tFare += r.fare;
      tNet += calc.net;
      tComm += calc.commission;
      tFuel += calc.fuel;
    }

    double mNet = 0, mKm = 0;
    for (final r in monthRides) {
      final calc = calcRide(r.fare, r.tripKm, r.pickupKm, r.durationMin, s);
      mNet += calc.net;
      mKm += r.tripKm + r.pickupKm;
    }

    final allKm = data.rides.fold<double>(0, (a, r) => a + r.tripKm + r.pickupKm);
    final todayExpTotal = todayExp.fold<int>(0, (a, e) => a + e.amount);
    final monthExpTotal = monthExp.fold<int>(0, (a, e) => a + e.amount);

    final todayFinal = tNet - todayExpTotal;
    final todayCash = tFare - todayExpTotal;
    final monthFinal = mNet - monthExpTotal;
    final targetPct = s.monthlyTarget > 0 ? (monthFinal / s.monthlyTarget * 100).clamp(0.0, 100.0) : 0.0;
    final remaining = math.max(0.0, s.monthlyTarget - monthFinal);

    final kmSinceOil = math.max(0.0, allKm - s.lastOilChangeKm);
    final oilInterval = s.oilChangeKm > 0 ? s.oilChangeKm : 1000;
    final oilPct = (kmSinceOil / oilInterval).clamp(0.0, 1.0);
    final oilDue = kmSinceOil >= oilInterval;

    final commSinceWallet = data.rides.where((r) => r.createdAt > s.walletUpdatedAt).fold<double>(0, (a, r) => a + (r.fare * s.commissionPct) / 100.0);
    final estimatedWallet = s.walletBalance - commSinceWallet;
    final walletLow = estimatedWallet < 200;

    final todayShiftMs = data.shifts.where((sh) => sh.shiftDate == today).fold<int>(0, (a, sh) => a + math.max(0, sh.endAt - sh.startAt)) +
        (activeShiftStart != null ? math.max(0, nowMs - activeShiftStart!) : 0);
    final shiftHours = todayShiftMs / 3600000.0;
    final trueHourly = shiftHours >= 0.05 ? todayFinal / shiftHours : null;

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 100),
      children: [
        // HERO CARD
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(color: c.heroBg, borderRadius: BorderRadius.circular(24)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text("TODAY'S NET PROFIT · ${prettyDate(today).toUpperCase()}", style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: c.heroDim, letterSpacing: 1)),
                        const SizedBox(height: 4),
                        Text(
                          fmtSigned(todayFinal),
                          style: TextStyle(fontSize: 38, fontWeight: FontWeight.w900, color: todayFinal < 0 ? c.loss : c.heroProfit),
                        ),
                      ],
                    ),
                  ),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                        decoration: BoxDecoration(color: c.heroText.withValues(alpha: 0.08), borderRadius: BorderRadius.circular(14)),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text('CASH IN HAND', style: TextStyle(fontSize: 9, fontWeight: FontWeight.w800, color: c.heroDim)),
                            Text(fmtSigned(todayCash), style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: c.heroText)),
                          ],
                        ),
                      ),
                      const SizedBox(height: 6),
                      InkWell(
                        onTap: onOpenSummary,
                        borderRadius: BorderRadius.circular(10),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                          decoration: BoxDecoration(color: c.heroText.withValues(alpha: 0.08), borderRadius: BorderRadius.circular(10)),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(Icons.summarize_outlined, size: 13, color: c.heroText),
                              const SizedBox(width: 4),
                              Text('Summary', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: c.heroText)),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  _heroMini('Total Fare', fmt(tFare), c),
                  const SizedBox(width: 6),
                  _heroMini('Commission', '−${fmt(tComm)}', c),
                  const SizedBox(width: 6),
                  _heroMini('Petrol', '−${fmt(tFuel)}', c),
                  const SizedBox(width: 6),
                  _heroMini('Expenses', '−${fmt(todayExpTotal)}', c),
                ],
              ),
              const SizedBox(height: 14),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('Monthly Target · ${fmt(s.monthlyTarget)}', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: c.heroText)),
                  Text('${targetPct.toStringAsFixed(0)}%', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: c.heroText)),
                ],
              ),
              const SizedBox(height: 6),
              ClipRRect(
                borderRadius: BorderRadius.circular(999),
                child: LinearProgressIndicator(
                  value: targetPct / 100.0,
                  minHeight: 8,
                  backgroundColor: c.heroText.withValues(alpha: 0.14),
                  valueColor: AlwaysStoppedAnimation(c.accent),
                ),
              ),
              const SizedBox(height: 6),
              Text(
                remaining > 0 ? 'Month: ${fmtSigned(monthFinal)} · Remaining ${fmt(remaining)}' : 'Month: ${fmtSigned(monthFinal)} · Target achieved!',
                style: TextStyle(fontSize: 12, color: c.heroDim),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),

        // LIVE INDRIVE OVERLAY & GPS RADAR CARD
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: c.surface,
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: perms.accessibility && perms.overlay ? c.accent.withValues(alpha: 0.5) : c.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    children: [
                      Icon(Icons.bolt_rounded, size: 18, color: c.accent),
                      const SizedBox(width: 6),
                      Text('inDrive Live Radar', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: c.text)),
                    ],
                  ),
                  Switch(
                    value: perms.overlayEnabled,
                    activeThumbColor: c.accent,
                    onChanged: onToggleOverlay,
                  ),
                ],
              ),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  _permChip(
                    'inDrive Reader',
                    perms.accessibility,
                    c,
                    () async {
                      await NativeBridge.openAccessibilitySettings();
                      onRefreshPerms();
                    },
                  ),
                  _permChip(
                    'Floating Overlay',
                    perms.overlay,
                    c,
                    () async {
                      await NativeBridge.openOverlaySettings();
                      onRefreshPerms();
                    },
                  ),
                  _permChip(
                    'GPS',
                    perms.location,
                    c,
                    () async {
                      await NativeBridge.requestLocationPermission();
                      onRefreshPerms();
                    },
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      icon: Icon(Icons.layers_outlined, size: 16, color: c.text),
                      label: Text('Test Overlay', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: c.text)),
                      style: OutlinedButton.styleFrom(side: BorderSide(color: c.border), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                      onPressed: onTestOverlay,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: ElevatedButton.icon(
                      icon: Icon(gpsTracking ? Icons.stop_rounded : Icons.navigation_rounded, size: 16),
                      label: Text(
                        gpsTracking ? 'Stop (${gpsKm.toStringAsFixed(2)} km)' : 'Start GPS Trip',
                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800),
                      ),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: gpsTracking ? c.loss : c.accent,
                        foregroundColor: Colors.white,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      onPressed: onToggleGps,
                    ),
                  ),
                ],
              ),
              if (liveOffers.isNotEmpty) ...[
                const SizedBox(height: 10),
                Text('Last Detected Offer:', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: c.dim)),
                const SizedBox(height: 4),
                ...liveOffers.take(2).map((o) => Padding(
                      padding: const EdgeInsets.only(top: 3),
                      child: Text(
                        '${o.verdict}: ${fmtSigned(o.net)} (Fare ${fmt(o.fare)} · ${o.tripKm} km · ${fmt(o.perKm)}/km)',
                        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: o.isGood ? c.profit : c.loss),
                      ),
                    )),
              ],
            ],
          ),
        ),
        const SizedBox(height: 12),

        // Quick Stats
        Row(
          children: [
            _quickStat('Month Rides', '${monthRides.length}', c),
            const SizedBox(width: 8),
            _quickStat('Total KM', '${mKm.round()} km', c),
            const SizedBox(width: 8),
            _quickStat("Today's Rides", '${todayRides.length}', c),
          ],
        ),
        const SizedBox(height: 10),

        // Stacked Shift & Wallet Cards
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(18)),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(color: c.surface2, borderRadius: BorderRadius.circular(12)),
                child: Icon(Icons.access_time_rounded, size: 20, color: c.dim),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Shift (Optional)', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: c.dim)),
                    Text(
                      activeShiftStart != null
                          ? _fmtDur(nowMs - activeShiftStart!)
                          : todayShiftMs > 0
                              ? _fmtDur(todayShiftMs.toInt())
                              : '0m 00s',
                      style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: c.text),
                    ),
                    Text(trueHourly != null ? '${fmt(trueHourly)}/hr today' : 'Tap Start when riding', style: TextStyle(fontSize: 11, color: c.dim)),
                  ],
                ),
              ),
              InkWell(
                onTap: onToggleShift,
                borderRadius: BorderRadius.circular(999),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 9),
                  decoration: BoxDecoration(color: activeShiftStart != null ? c.loss : c.accent, borderRadius: BorderRadius.circular(999)),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(activeShiftStart != null ? Icons.stop_rounded : Icons.play_arrow_rounded, size: 16, color: Colors.white),
                      const SizedBox(width: 4),
                      Text(activeShiftStart != null ? 'End' : 'Start', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Colors.white)),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(18)),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(color: c.surface2, borderRadius: BorderRadius.circular(12)),
                child: Icon(Icons.account_balance_wallet_outlined, size: 20, color: c.dim),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Wallet', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: c.dim)),
                    Text(fmtSigned(estimatedWallet), style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: walletLow ? c.loss : c.text)),
                    Text(walletLow ? 'Low balance — top up soon' : 'Estimated inDrive balance', style: TextStyle(fontSize: 11, color: c.dim)),
                  ],
                ),
              ),
              InkWell(
                onTap: onEditWallet,
                borderRadius: BorderRadius.circular(999),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
                  decoration: BoxDecoration(color: c.surface2, borderRadius: BorderRadius.circular(999)),
                  child: Text('Set / Top Up', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: c.text)),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),

        // Oil Change Bar
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(16)),
          child: Column(
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('Oil Change (${kmSinceOil.round()} / $oilInterval km)', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: c.text)),
                  Text(
                    oilDue ? 'Oil change due!' : '${math.max(0, oilInterval - kmSinceOil.round())} km left',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: oilDue ? c.loss : c.dim),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              ClipRRect(
                borderRadius: BorderRadius.circular(999),
                child: LinearProgressIndicator(
                  value: oilPct,
                  minHeight: 7,
                  backgroundColor: c.surface2,
                  valueColor: AlwaysStoppedAnimation(oilDue ? c.loss : oilPct >= 0.8 ? c.amber : c.accent),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),

        // Action Buttons
        Row(
          children: [
            Expanded(
              child: ElevatedButton.icon(
                icon: const Icon(Icons.add_rounded, size: 18),
                label: const Text('Ride', style: TextStyle(fontWeight: FontWeight.w800)),
                style: ElevatedButton.styleFrom(
                  backgroundColor: c.accent,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                ),
                onPressed: onAddRide,
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: OutlinedButton.icon(
                icon: Icon(Icons.add_rounded, size: 18, color: c.text),
                label: Text('Expense', style: TextStyle(fontWeight: FontWeight.w800, color: c.text)),
                style: OutlinedButton.styleFrom(
                  backgroundColor: c.surface,
                  side: BorderSide(color: c.border),
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                ),
                onPressed: onAddExpense,
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: OutlinedButton.icon(
                icon: Icon(Icons.search_rounded, size: 18, color: c.text),
                label: Text('Check', style: TextStyle(fontWeight: FontWeight.w800, color: c.text)),
                style: OutlinedButton.styleFrom(
                  backgroundColor: c.surface,
                  side: BorderSide(color: c.border),
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                ),
                onPressed: onOpenChecker,
              ),
            ),
          ],
        ),
        const SizedBox(height: 18),

        Text("Today's Rides", style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: c.text)),
        const SizedBox(height: 8),
        if (todayRides.isEmpty)
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(18)),
            child: Column(
              children: [
                Icon(Icons.two_wheeler_rounded, size: 36, color: c.dim),
                const SizedBox(height: 6),
                Text('No rides added today', style: TextStyle(fontWeight: FontWeight.w700, color: c.text)),
                const SizedBox(height: 2),
                Text('Tap + Ride or use live inDrive overlay.', style: TextStyle(fontSize: 12, color: c.dim)),
              ],
            ),
          ),
        ...todayRides.map((r) => Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: RideCard(
                ride: r,
                settings: s,
                c: c,
                onEdit: () => onEditRide(r),
                onDelete: () => onDeleteRide(r.id),
              ),
            )),

        if (todayExp.isNotEmpty) ...[
          const SizedBox(height: 12),
          Text("Today's Expenses", style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: c.text)),
          const SizedBox(height: 8),
          ...todayExp.map((e) => Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(16)),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(e.category, style: TextStyle(fontWeight: FontWeight.w700, color: c.text)),
                        if (e.note.isNotEmpty) Text(e.note, style: TextStyle(fontSize: 12, color: c.dim)),
                      ],
                    ),
                    Row(
                      children: [
                        Text('−${fmt(e.amount)}', style: TextStyle(fontWeight: FontWeight.w800, color: c.loss)),
                        IconButton(icon: Icon(Icons.delete_outline, size: 18, color: c.loss), onPressed: () => onDeleteExpense(e.id)),
                      ],
                    ),
                  ],
                ),
              )),
        ],

        const SizedBox(height: 14),
        _ProfitChartCard(data: data, c: c),
      ],
    );
  }

  Widget _heroMini(String label, String val, AppColors c) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 8),
        decoration: BoxDecoration(color: c.heroText.withValues(alpha: 0.08), borderRadius: BorderRadius.circular(12)),
        child: Column(
          children: [
            Text(val, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: c.heroText), overflow: TextOverflow.ellipsis),
            Text(label, style: TextStyle(fontSize: 10, color: c.heroDim), overflow: TextOverflow.ellipsis),
          ],
        ),
      ),
    );
  }

  Widget _quickStat(String label, String val, AppColors c) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
        decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(16)),
        child: Column(
          children: [
            Text(val, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: c.text)),
            Text(label, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: c.dim), textAlign: TextAlign.center),
          ],
        ),
      ),
    );
  }

  Widget _permChip(String label, bool granted, AppColors c, VoidCallback onTap) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(999),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(
          color: granted ? c.profit.withValues(alpha: 0.14) : c.amber.withValues(alpha: 0.16),
          borderRadius: BorderRadius.circular(999),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(granted ? Icons.check_circle_rounded : Icons.error_outline_rounded, size: 13, color: granted ? c.profit : c.amber),
            const SizedBox(width: 4),
            Text(label, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: granted ? c.profit : c.amber)),
          ],
        ),
      ),
    );
  }
}

class _ProfitChartCard extends StatefulWidget {
  final AppData data;
  final AppColors c;

  const _ProfitChartCard({required this.data, required this.c});

  @override
  State<_ProfitChartCard> createState() => _ProfitChartCardState();
}

class _ProfitChartCardState extends State<_ProfitChartCard> {
  String range = '7d';
  DateTimeRange? customRange;

  @override
  Widget build(BuildContext context) {
    final c = widget.c;
    final s = widget.data.settings;
    final bars = <({String label, double net})>[];

    if (range == 'all') {
      final map = <String, double>{};
      for (final r in widget.data.rides) {
        final mk = monthKey(r.rideDate);
        map[mk] = (map[mk] ?? 0) + calcRide(r.fare, r.tripKm, r.pickupKm, r.durationMin, s).net;
      }
      for (final e in widget.data.expenses) {
        final mk = monthKey(e.expenseDate);
        map[mk] = (map[mk] ?? 0) - e.amount;
      }
      final keys = map.keys.toList()..sort();
      if (keys.isEmpty) {
        bars.add((label: monthKey(todayStr()).substring(2), net: 0));
      } else {
        for (final k in keys.length > 12 ? keys.sublist(keys.length - 12) : keys) {
          bars.add((label: k.substring(2), net: map[k] ?? 0));
        }
      }
    } else if (range == 'custom' && customRange != null) {
      final days = math.min(31, customRange!.end.difference(customRange!.start).inDays + 1);
      for (var i = 0; i < days; i++) {
        final d = customRange!.start.add(Duration(days: i));
        final ds = '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
        final net = widget.data.rides
                .where((r) => r.rideDate == ds)
                .fold<double>(0, (a, r) => a + calcRide(r.fare, r.tripKm, r.pickupKm, r.durationMin, s).net) -
            widget.data.expenses.where((e) => e.expenseDate == ds).fold<int>(0, (a, e) => a + e.amount);
        bars.add((label: '${d.day}/${d.month}', net: net));
      }
    } else {
      final count = range == '30d' ? 30 : 7;
      const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      for (var i = count - 1; i >= 0; i--) {
        final d = DateTime.now().subtract(Duration(days: i));
        final ds = '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
        final net = widget.data.rides
                .where((r) => r.rideDate == ds)
                .fold<double>(0, (a, r) => a + calcRide(r.fare, r.tripKm, r.pickupKm, r.durationMin, s).net) -
            widget.data.expenses.where((e) => e.expenseDate == ds).fold<int>(0, (a, e) => a + e.amount);
        bars.add((label: range == '7d' ? wd[d.weekday - 1] : '${d.day}', net: net));
      }
    }

    final maxVal = bars.fold<double>(100, (m, b) => math.max(m, b.net.abs()));
    final title = range == '7d'
        ? 'Last 7 Days'
        : range == '30d'
            ? 'Last 30 Days'
            : range == 'all'
                ? 'All Time'
                : 'Custom Range';

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(18)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Row(
                children: [
                  Icon(Icons.bar_chart_rounded, size: 18, color: c.dim),
                  const SizedBox(width: 6),
                  Text(title, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: c.text)),
                ],
              ),
              Container(
                padding: const EdgeInsets.all(3),
                decoration: BoxDecoration(color: c.surface2, borderRadius: BorderRadius.circular(999)),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [('7d', '7D'), ('30d', '30D'), ('all', 'All'), ('custom', 'Custom')].map((opt) {
                    final active = range == opt.$1;
                    return InkWell(
                      onTap: () async {
                        if (opt.$1 == 'custom') {
                          final picked = await showDateRangePicker(
                            context: context,
                            firstDate: DateTime(2024),
                            lastDate: DateTime.now().add(const Duration(days: 1)),
                            initialDateRange: customRange ?? DateTimeRange(start: DateTime.now().subtract(const Duration(days: 6)), end: DateTime.now()),
                          );
                          if (picked != null) {
                            setState(() {
                              customRange = picked;
                              range = 'custom';
                            });
                          }
                        } else {
                          setState(() => range = opt.$1);
                        }
                      },
                      borderRadius: BorderRadius.circular(999),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
                        decoration: BoxDecoration(color: active ? c.accent : Colors.transparent, borderRadius: BorderRadius.circular(999)),
                        child: Text(opt.$2, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: active ? Colors.white : c.dim)),
                      ),
                    );
                  }).toList(),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: bars.asMap().entries.map((entry) {
              final idx = entry.key;
              final d = entry.value;
              final h = math.max(4.0, (d.net.abs() / maxVal) * 76);
              final showLabel = bars.length <= 12 || idx % 5 == 0 || idx == bars.length - 1;
              return Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 2),
                  child: Column(
                    children: [
                      if (bars.length <= 12)
                        Text(d.net != 0 ? '${d.net.round()}' : '', style: TextStyle(fontSize: 9, fontWeight: FontWeight.w700, color: c.text)),
                      const SizedBox(height: 3),
                      Container(
                        height: 80,
                        alignment: Alignment.bottomCenter,
                        decoration: BoxDecoration(color: c.surface2, borderRadius: BorderRadius.circular(5)),
                        child: Container(
                          height: h,
                          decoration: BoxDecoration(color: d.net < 0 ? c.loss : c.accent, borderRadius: BorderRadius.circular(5)),
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(showLabel ? d.label : '', style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: c.dim)),
                    ],
                  ),
                ),
              );
            }).toList(),
          ),
        ],
      ),
    );
  }
}
