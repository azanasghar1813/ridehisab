import 'package:flutter/material.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets/ride_card.dart';

class HistoryTab extends StatefulWidget {
  final AppData data;
  final AppColors c;
  final void Function(Ride) onEditRide;
  final void Function(String) onDeleteRide;
  final void Function(String) onDeleteExpense;
  final void Function(String? date) onClearHistory;

  const HistoryTab({
    super.key,
    required this.data,
    required this.c,
    required this.onEditRide,
    required this.onDeleteRide,
    required this.onDeleteExpense,
    required this.onClearHistory,
  });

  @override
  State<HistoryTab> createState() => _HistoryTabState();
}

class _HistoryTabState extends State<HistoryTab> {
  String monthFilter = 'all';
  String? customDay;
  String search = '';

  Future<void> _pickDay() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: DateTime.now(),
      firstDate: DateTime(2024),
      lastDate: DateTime.now().add(const Duration(days: 1)),
    );
    if (picked != null) {
      final ds = '${picked.year}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}';
      setState(() => customDay = ds);
    }
  }

  Future<void> _confirmClear() async {
    final isDay = customDay != null;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(isDay ? 'Delete Day ($customDay)?' : 'Clear All History?'),
        content: Text(
          isDay
              ? 'This will permanently delete all rides and expenses for $customDay.'
              : 'This will permanently delete ALL rides, expenses, and shift history. Settings will stay safe.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: widget.c.loss, foregroundColor: Colors.white),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (ok == true) {
      widget.onClearHistory(customDay);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.c;
    final months = <String>{
      ...widget.data.rides.map((r) => monthKey(r.rideDate)),
      ...widget.data.expenses.map((e) => monthKey(e.expenseDate)),
    }.toList()
      ..sort((a, b) => b.compareTo(a));

    final q = search.trim().toLowerCase();
    final map = <String, ({List<Ride> rides, List<Expense> exps})>{};

    for (final r in widget.data.rides) {
      if (customDay != null && r.rideDate != customDay) continue;
      if (customDay == null && monthFilter != 'all' && monthKey(r.rideDate) != monthFilter) continue;
      if (q.isNotEmpty && !r.note.toLowerCase().contains(q) && !r.rideDate.contains(q)) continue;
      final g = map.putIfAbsent(r.rideDate, () => (rides: [], exps: []));
      g.rides.add(r);
    }
    for (final e in widget.data.expenses) {
      if (customDay != null && e.expenseDate != customDay) continue;
      if (customDay == null && monthFilter != 'all' && monthKey(e.expenseDate) != monthFilter) continue;
      if (q.isNotEmpty && !e.category.toLowerCase().contains(q) && !e.note.toLowerCase().contains(q) && !e.expenseDate.contains(q)) continue;
      final g = map.putIfAbsent(e.expenseDate, () => (rides: [], exps: []));
      g.exps.add(e);
    }

    final dates = map.keys.toList()..sort((a, b) => b.compareTo(a));

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 100),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text('History — Daily Record', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: c.text)),
            if (widget.data.rides.isNotEmpty || widget.data.expenses.isNotEmpty)
              IconButton(
                tooltip: customDay != null ? 'Delete day history' : 'Clear all history',
                icon: Icon(Icons.delete_sweep_outlined, color: c.loss),
                onPressed: _confirmClear,
              ),
          ],
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                decoration: BoxDecoration(
                  color: c.surface,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: c.border),
                ),
                child: DropdownButtonHideUnderline(
                  child: DropdownButton<String>(
                    value: months.contains(monthFilter) ? monthFilter : 'all',
                    isExpanded: true,
                    dropdownColor: c.surface,
                    style: TextStyle(color: c.text, fontWeight: FontWeight.w700, fontSize: 13),
                    items: [
                      const DropdownMenuItem(value: 'all', child: Text('All Months')),
                      ...months.map((m) => DropdownMenuItem(value: m, child: Text(m))),
                    ],
                    onChanged: (v) => setState(() {
                      customDay = null;
                      monthFilter = v ?? 'all';
                    }),
                  ),
                ),
              ),
            ),
            const SizedBox(width: 8),
            InkWell(
              onTap: _pickDay,
              borderRadius: BorderRadius.circular(12),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 13),
                decoration: BoxDecoration(
                  color: customDay != null ? c.accent : c.surface,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: customDay != null ? c.accent : c.border),
                ),
                child: Row(
                  children: [
                    Icon(Icons.calendar_today_rounded, size: 15, color: customDay != null ? Colors.white : c.text),
                    const SizedBox(width: 5),
                    Text(
                      customDay ?? 'Pick Day',
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: customDay != null ? Colors.white : c.text),
                    ),
                  ],
                ),
              ),
            ),
            if (customDay != null) ...[
              const SizedBox(width: 6),
              IconButton(
                icon: Icon(Icons.close_rounded, size: 18, color: c.dim),
                onPressed: () => setState(() => customDay = null),
              ),
            ],
          ],
        ),
        const SizedBox(height: 8),
        TextField(
          onChanged: (v) => setState(() => search = v),
          style: TextStyle(color: c.text, fontWeight: FontWeight.w600, fontSize: 14),
          decoration: InputDecoration(
            prefixIcon: Icon(Icons.search_rounded, size: 18, color: c.dim),
            hintText: 'Search route, date, or expense...',
            hintStyle: TextStyle(color: c.dim),
            filled: true,
            fillColor: c.surface,
            contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: c.border)),
            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: c.border)),
          ),
        ),
        const SizedBox(height: 16),
        if (dates.isEmpty)
          Container(
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(18)),
            child: Column(
              children: [
                Icon(Icons.receipt_long_outlined, size: 38, color: c.dim),
                const SizedBox(height: 8),
                Text('No records found', style: TextStyle(fontWeight: FontWeight.w700, color: c.text)),
                const SizedBox(height: 4),
                Text(customDay != null ? 'No rides or expenses on $customDay.' : 'Add your first ride on Home tab.', style: TextStyle(fontSize: 13, color: c.dim)),
              ],
            ),
          ),
        ...dates.map((ds) {
          final g = map[ds]!;
          final fare = g.rides.fold<int>(0, (a, r) => a + r.fare);
          final net = g.rides.fold<double>(0, (a, r) => a + calcRide(r.fare, r.tripKm, r.pickupKm, r.durationMin, widget.data.settings).net) -
              g.exps.fold<int>(0, (a, e) => a + e.amount);

          return Padding(
            padding: const EdgeInsets.only(bottom: 18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('${prettyDate(ds)} · $ds', style: TextStyle(fontWeight: FontWeight.w800, color: c.text)),
                    Text(
                      'Fare ${fmt(fare)} · Net ${fmtSigned(net)}',
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: net < 0 ? c.loss : c.profit),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                ...g.rides.map((r) => Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: RideCard(
                        ride: r,
                        settings: widget.data.settings,
                        c: c,
                        onEdit: () => widget.onEditRide(r),
                        onDelete: () => widget.onDeleteRide(r.id),
                      ),
                    )),
                ...g.exps.map((e) => Container(
                      margin: const EdgeInsets.only(bottom: 8),
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(color: c.surface, borderRadius: BorderRadius.circular(16)),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(e.category, style: TextStyle(fontWeight: FontWeight.w700, color: c.text)),
                                if (e.note.isNotEmpty) Text(e.note, style: TextStyle(fontSize: 12, color: c.dim)),
                              ],
                            ),
                          ),
                          Row(
                            children: [
                              Text('−${fmt(e.amount)}', style: TextStyle(fontWeight: FontWeight.w800, color: c.loss)),
                              const SizedBox(width: 8),
                              IconButton(
                                icon: Icon(Icons.delete_outline, size: 18, color: c.loss),
                                onPressed: () => widget.onDeleteExpense(e.id),
                              ),
                            ],
                          ),
                        ],
                      ),
                    )),
              ],
            ),
          );
        }),
      ],
    );
  }
}
