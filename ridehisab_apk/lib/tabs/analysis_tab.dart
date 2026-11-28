import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets/ride_card.dart';

class AnalysisTab extends StatefulWidget {
  final AppData data;
  final AppColors c;

  const AnalysisTab({super.key, required this.data, required this.c});

  @override
  State<AnalysisTab> createState() => _AnalysisTabState();
}

class _AnalysisTabState extends State<AnalysisTab> {
  String win = 'month';

  @override
  Widget build(BuildContext context) {
    final c = widget.c;
    final s = widget.data.settings;
    final today = todayStr();
    final mk = monthKey(today);

    final startDate = win == '7d'
        ? dateDaysAgo(6)
        : win == '14d'
            ? dateDaysAgo(13)
            : win == '30d'
                ? dateDaysAgo(29)
                : null;

    final filteredRides = widget.data.rides.where((r) {
      if (win == 'month') return monthKey(r.rideDate) == mk;
      if (startDate != null) return r.rideDate.compareTo(startDate) >= 0 && r.rideDate.compareTo(today) <= 0;
      return true;
    }).toList();

    final filteredExps = widget.data.expenses.where((e) {
      if (win == 'month') return monthKey(e.expenseDate) == mk;
      if (startDate != null) return e.expenseDate.compareTo(startDate) >= 0 && e.expenseDate.compareTo(today) <= 0;
      return true;
    }).toList();

    final daysCount = win == '7d'
        ? 7
        : win == '30d'
            ? 30
            : win == 'month'
                ? math.max(1, int.tryParse(today.substring(8, 10)) ?? 14)
                : 14;

    final chartBars = <({String label, double net})>[];
    for (var i = daysCount - 1; i >= 0; i--) {
      final d = DateTime.now().subtract(Duration(days: i));
      final ds = '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
      final net = widget.data.rides
              .where((r) => r.rideDate == ds)
              .fold<double>(0, (a, r) => a + calcRide(r.fare, r.tripKm, r.pickupKm, r.durationMin, s).net) -
          widget.data.expenses.where((e) => e.expenseDate == ds).fold<int>(0, (a, e) => a + e.amount);
      chartBars.add((label: '${d.day}', net: net));
    }
    final maxAbs = chartBars.fold<double>(100, (m, b) => math.max(m, b.net.abs()));

    ({int rides, int fare, double net, double km}) calcRange(String start, {bool isMonth = false}) {
      final rs = widget.data.rides.where((r) => isMonth ? monthKey(r.rideDate) == mk : r.rideDate.compareTo(start) >= 0 && r.rideDate.compareTo(today) <= 0);
      final es = widget.data.expenses.where((e) => isMonth ? monthKey(e.expenseDate) == mk : e.expenseDate.compareTo(start) >= 0 && e.expenseDate.compareTo(today) <= 0);
      final fare = rs.fold<int>(0, (a, r) => a + r.fare);
      final net = rs.fold<double>(0, (a, r) => a + calcRide(r.fare, r.tripKm, r.pickupKm, r.durationMin, s).net) - es.fold<int>(0, (a, e) => a + e.amount);
      final km = rs.fold<double>(0, (a, r) => a + r.tripKm + r.pickupKm);
      return (rides: rs.length, fare: fare, net: net, km: km);
    }

    final dayRep = calcRange(today);
    final weekRep = calcRange(dateDaysAgo(6));
    final monthRep = calcRange(today, isMonth: true);

    Ride? bestRide;
    Ride? worstRide;
    double bestNet = -1e9;
    double worstNet = 1e9;
    double totalNet = 0;
    double totalKm = 0;
    double deadKm = 0;
    double deadCost = 0;
    int lossCount = 0;
    double hours = 0;

    for (final r in filteredRides) {
      final calc = calcRide(r.fare, r.tripKm, r.pickupKm, r.durationMin, s);
      if (calc.net > bestNet) {
        bestNet = calc.net;
        bestRide = r;
      }
      if (calc.net < worstNet) {
        worstNet = calc.net;
        worstRide = r;
      }
      totalNet += calc.net;
      totalKm += r.tripKm;
      deadKm += r.pickupKm;
      deadCost += calc.deadCost;
      if (calc.net <= 0) lossCount++;
      hours += r.durationMin / 60.0;
    }

    final windows = [
      ('month', 'This Month'),
      ('7d', '7 Days'),
      ('14d', '14 Days'),
      ('30d', '30 Days'),
      ('all', 'All'),
    ];

    final expByCat = <String, int>{};
    for (final e in filteredExps) {
      expByCat[e.category] = (expByCat[e.category] ?? 0) + e.amount;
    }

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 100),
      children: [
        Text('Analysis', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: c.text)),
        const SizedBox(height: 10),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: windows.map((w) {
              final active = win == w.$1;
              return Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(
                  label: Text(w.$2, style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12, color: active ? Colors.white : c.dim)),
                  selected: active,
                  selectedColor: c.accent,
                  backgroundColor: c.surface,
                  onSelected: (_) => setState(() => win = w.$1),
                ),
              );
            }).toList(),
          ),
        ),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(20)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Net Profit Graph', style: TextStyle(fontWeight: FontWeight.w800, color: c.text)),
              const SizedBox(height: 14),
              SizedBox(
                height: 130,
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: chartBars.map((b) {
                    final h = math.max(4.0, (b.net.abs() / maxAbs) * 100);
                    return Expanded(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 1.5),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.end,
                          children: [
                            Container(
                              height: h,
                              decoration: BoxDecoration(
                                color: b.net < 0 ? c.loss : c.accent,
                                borderRadius: BorderRadius.circular(4),
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(b.label, style: TextStyle(fontSize: 9, fontWeight: FontWeight.w700, color: c.dim)),
                          ],
                        ),
                      ),
                    );
                  }).toList(),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(20)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Per Day · Weekly · Monthly Report', style: TextStyle(fontWeight: FontWeight.w800, color: c.text)),
              const SizedBox(height: 10),
              ...[
                ('Per Day (Today)', dayRep),
                ('Weekly (7 Days)', weekRep),
                ('Monthly (This Month)', monthRep),
              ].map((item) => Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(color: c.surface2, borderRadius: BorderRadius.circular(14)),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(item.$1, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: c.dim)),
                            Text('${item.$2.rides} rides · ${item.$2.km.round()} km', style: TextStyle(fontSize: 11, color: c.dim)),
                          ],
                        ),
                        Text(
                          fmtSigned(item.$2.net),
                          style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: item.$2.net < 0 ? c.loss : c.profit),
                        ),
                      ],
                    ),
                  )),
            ],
          ),
        ),
        const SizedBox(height: 14),
        if (filteredRides.isNotEmpty) ...[
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 10,
            crossAxisSpacing: 10,
            childAspectRatio: 2.0,
            children: [
              _statBox('Total Rides', '${filteredRides.length}', c),
              _statBox('Loss Rides', '$lossCount', c),
              _statBox('Average / KM', fmt(totalKm > 0 ? totalNet / totalKm : 0), c),
              _statBox('Average / Hour', hours > 0 ? fmt(totalNet / hours) : '—', c),
              _statBox('Empty Pickup KM', '${deadKm.round()} km', c),
              _statBox('Fuel on Pickup', fmt(deadCost), c),
            ],
          ),
          if (bestRide != null) ...[
            const SizedBox(height: 16),
            Text('Best Ride', style: TextStyle(fontWeight: FontWeight.w800, color: c.text)),
            const SizedBox(height: 8),
            RideCard(ride: bestRide, settings: s, c: c),
          ],
          if (worstRide != null) ...[
            const SizedBox(height: 14),
            Text('Worst Ride', style: TextStyle(fontWeight: FontWeight.w800, color: c.text)),
            const SizedBox(height: 8),
            RideCard(ride: worstRide, settings: s, c: c),
          ],
        ],
        if (expByCat.isNotEmpty) ...[
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(20)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Expenses — By Category', style: TextStyle(fontWeight: FontWeight.w800, color: c.text)),
                const SizedBox(height: 8),
                ...expByCat.entries.map((e) => Padding(
                      padding: const EdgeInsets.symmetric(vertical: 4),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(e.key, style: TextStyle(fontWeight: FontWeight.w600, color: c.text)),
                          Text('−${fmt(e.value)}', style: TextStyle(fontWeight: FontWeight.w800, color: c.loss)),
                        ],
                      ),
                    )),
              ],
            ),
          ),
        ],
      ],
    );
  }

  Widget _statBox(String label, String val, AppColors c) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(16)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(val, style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: c.text)),
          Text(label, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: c.dim)),
        ],
      ),
    );
  }
}
