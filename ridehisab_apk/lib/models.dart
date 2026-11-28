class Ride {
  final String id;
  final String rideDate;
  final int fare;
  final double tripKm;
  final double pickupKm;
  final int durationMin;
  final String note;
  final int createdAt;

  Ride({
    required this.id,
    required this.rideDate,
    required this.fare,
    required this.tripKm,
    this.pickupKm = 0,
    this.durationMin = 0,
    this.note = '',
    this.createdAt = 0,
  });

  factory Ride.fromJson(Map<String, dynamic> j) => Ride(
        id: j['id']?.toString() ?? '',
        rideDate: j['ride_date']?.toString() ?? todayStr(),
        fare: (j['fare'] as num?)?.toInt() ?? 0,
        tripKm: (j['trip_km'] as num?)?.toDouble() ?? 0,
        pickupKm: (j['pickup_km'] as num?)?.toDouble() ?? 0,
        durationMin: (j['duration_min'] as num?)?.toInt() ?? 0,
        note: j['note']?.toString() ?? '',
        createdAt: (j['created_at'] as num?)?.toInt() ?? 0,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'ride_date': rideDate,
        'fare': fare,
        'trip_km': tripKm,
        'pickup_km': pickupKm,
        'duration_min': durationMin,
        'note': note,
        'created_at': createdAt,
      };
}

class Expense {
  final String id;
  final String expenseDate;
  final String category;
  final int amount;
  final double litres;
  final String note;

  Expense({
    required this.id,
    required this.expenseDate,
    required this.category,
    required this.amount,
    this.litres = 0,
    this.note = '',
  });

  factory Expense.fromJson(Map<String, dynamic> j) => Expense(
        id: j['id']?.toString() ?? '',
        expenseDate: j['expense_date']?.toString() ?? todayStr(),
        category: j['category']?.toString() ?? 'Other',
        amount: (j['amount'] as num?)?.toInt() ?? 0,
        litres: (j['litres'] as num?)?.toDouble() ?? 0,
        note: j['note']?.toString() ?? '',
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'expense_date': expenseDate,
        'category': category,
        'amount': amount,
        'litres': litres,
        'note': note,
      };
}

class ShiftRecord {
  final String id;
  final String shiftDate;
  final int startAt;
  final int endAt;

  ShiftRecord({
    required this.id,
    required this.shiftDate,
    required this.startAt,
    required this.endAt,
  });

  factory ShiftRecord.fromJson(Map<String, dynamic> j) => ShiftRecord(
        id: j['id']?.toString() ?? '',
        shiftDate: j['shift_date']?.toString() ?? todayStr(),
        startAt: (j['start_at'] as num?)?.toInt() ?? 0,
        endAt: (j['end_at'] as num?)?.toInt() ?? 0,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'shift_date': shiftDate,
        'start_at': startAt,
        'end_at': endAt,
      };
}

class AppSettings {
  final int petrolPrice;
  final double bikeAvg;
  final double commissionPct;
  final int monthlyTarget;
  final int oilChangeKm;
  final double lastOilChangeKm;
  final double walletBalance;
  final int walletUpdatedAt;

  const AppSettings({
    this.petrolPrice = 314,
    this.bikeAvg = 50,
    this.commissionPct = 12,
    this.monthlyTarget = 45000,
    this.oilChangeKm = 1000,
    this.lastOilChangeKm = 0,
    this.walletBalance = 0,
    this.walletUpdatedAt = 0,
  });

  factory AppSettings.fromJson(Map<String, dynamic> j) => AppSettings(
        petrolPrice: (j['petrol_price'] as num?)?.toInt() ?? 314,
        bikeAvg: (j['bike_avg'] as num?)?.toDouble() ?? 50,
        commissionPct: (j['commission_pct'] as num?)?.toDouble() ?? 12,
        monthlyTarget: (j['monthly_target'] as num?)?.toInt() ?? 45000,
        oilChangeKm: (j['oil_change_km'] as num?)?.toInt() ?? 1000,
        lastOilChangeKm: (j['last_oil_change_km'] as num?)?.toDouble() ?? 0,
        walletBalance: (j['wallet_balance'] as num?)?.toDouble() ?? 0,
        walletUpdatedAt: (j['wallet_updated_at'] as num?)?.toInt() ?? 0,
      );

  Map<String, dynamic> toJson() => {
        'petrol_price': petrolPrice,
        'bike_avg': bikeAvg,
        'commission_pct': commissionPct,
        'monthly_target': monthlyTarget,
        'oil_change_km': oilChangeKm,
        'last_oil_change_km': lastOilChangeKm,
        'wallet_balance': walletBalance,
        'wallet_updated_at': walletUpdatedAt,
      };

  AppSettings copyWith({
    int? petrolPrice,
    double? bikeAvg,
    double? commissionPct,
    int? monthlyTarget,
    int? oilChangeKm,
    double? lastOilChangeKm,
    double? walletBalance,
    int? walletUpdatedAt,
  }) =>
      AppSettings(
        petrolPrice: petrolPrice ?? this.petrolPrice,
        bikeAvg: bikeAvg ?? this.bikeAvg,
        commissionPct: commissionPct ?? this.commissionPct,
        monthlyTarget: monthlyTarget ?? this.monthlyTarget,
        oilChangeKm: oilChangeKm ?? this.oilChangeKm,
        lastOilChangeKm: lastOilChangeKm ?? this.lastOilChangeKm,
        walletBalance: walletBalance ?? this.walletBalance,
        walletUpdatedAt: walletUpdatedAt ?? this.walletUpdatedAt,
      );
}

class AppData {
  final List<Ride> rides;
  final List<Expense> expenses;
  final List<ShiftRecord> shifts;
  final AppSettings settings;

  const AppData({
    this.rides = const [],
    this.expenses = const [],
    this.shifts = const [],
    this.settings = const AppSettings(),
  });

  factory AppData.fromJson(Map<String, dynamic> j) => AppData(
        rides: (j['rides'] as List<dynamic>? ?? []).map((e) => Ride.fromJson(Map<String, dynamic>.from(e as Map))).toList(),
        expenses: (j['expenses'] as List<dynamic>? ?? []).map((e) => Expense.fromJson(Map<String, dynamic>.from(e as Map))).toList(),
        shifts: (j['shifts'] as List<dynamic>? ?? []).map((e) => ShiftRecord.fromJson(Map<String, dynamic>.from(e as Map))).toList(),
        settings: j['settings'] is Map ? AppSettings.fromJson(Map<String, dynamic>.from(j['settings'] as Map)) : const AppSettings(),
      );

  Map<String, dynamic> toJson() => {
        'rides': rides.map((e) => e.toJson()).toList(),
        'expenses': expenses.map((e) => e.toJson()).toList(),
        'shifts': shifts.map((e) => e.toJson()).toList(),
        'settings': settings.toJson(),
      };
}

class RideCalc {
  final double commission;
  final double fuel;
  final double fuelPerKm;
  final double net;
  final double perKm;
  final double? perHour;
  final double deadCost;
  final String verdict;
  final bool isGood;

  RideCalc({
    required this.commission,
    required this.fuel,
    required this.fuelPerKm,
    required this.net,
    required this.perKm,
    required this.perHour,
    required this.deadCost,
    required this.verdict,
    required this.isGood,
  });
}

RideCalc calcRide(int fare, double tripKm, double pickupKm, int durationMin, AppSettings s) {
  final fuelPerKm = s.bikeAvg > 0 ? s.petrolPrice / s.bikeAvg : 0.0;
  final commission = (fare * s.commissionPct) / 100.0;
  final fuel = (tripKm + pickupKm) * fuelPerKm;
  final net = fare - commission - fuel;
  final perKm = tripKm > 0 ? net / tripKm : 0.0;
  final perHour = durationMin > 0 ? net / (durationMin / 60.0) : null;
  final deadCost = pickupKm * fuelPerKm;

  final String verdict;
  final bool isGood;
  if (net <= 0) {
    verdict = 'Loss';
    isGood = false;
  } else if (perKm >= 22) {
    verdict = 'Good Ride';
    isGood = true;
  } else if (perKm >= 10) {
    verdict = 'Okay Ride';
    isGood = true;
  } else {
    verdict = 'Weak Ride';
    isGood = false;
  }

  return RideCalc(
    commission: commission,
    fuel: fuel,
    fuelPerKm: fuelPerKm,
    net: net,
    perKm: perKm,
    perHour: perHour,
    deadCost: deadCost,
    verdict: verdict,
    isGood: isGood,
  );
}

class DetectedOffer {
  final int fare;
  final double tripKm;
  final double pickupKm;
  final int durationMin;
  final String note;
  final double net;
  final double perKm;
  final String verdict;
  final bool isGood;

  DetectedOffer({
    required this.fare,
    required this.tripKm,
    required this.pickupKm,
    required this.durationMin,
    required this.note,
    required this.net,
    required this.perKm,
    required this.verdict,
    required this.isGood,
  });

  factory DetectedOffer.fromJson(Map<String, dynamic> j) => DetectedOffer(
        fare: (j['fare'] as num?)?.toInt() ?? 0,
        tripKm: (j['trip_km'] as num?)?.toDouble() ?? 0,
        pickupKm: (j['pickup_km'] as num?)?.toDouble() ?? 0,
        durationMin: (j['duration_min'] as num?)?.toInt() ?? 0,
        note: j['note']?.toString() ?? '',
        net: (j['net'] as num?)?.toDouble() ?? 0,
        perKm: (j['per_km'] as num?)?.toDouble() ?? 0,
        verdict: j['verdict']?.toString() ?? '',
        isGood: j['is_good'] == true,
      );
}

({double avg, double litres, int km})? calcActualFuelAvg(List<Ride> rides, List<Expense> expenses, AppSettings s) {
  final fuelExpenses = expenses.where((e) => e.category.toLowerCase().contains('petrol') || e.category.toLowerCase().contains('fuel'));
  double totalLitres = 0;
  for (final e in fuelExpenses) {
    if (e.litres > 0) {
      totalLitres += e.litres;
    } else if (s.petrolPrice > 0) {
      totalLitres += e.amount / s.petrolPrice;
    }
  }
  final totalKm = rides.fold<double>(0, (sum, r) => sum + r.tripKm + r.pickupKm);
  if (totalLitres < 0.5 || totalKm < 1) return null;
  final avg = double.parse((totalKm / totalLitres).toStringAsFixed(1));
  if (avg < 5 || avg > 150) return null;
  return (avg: avg, litres: double.parse(totalLitres.toStringAsFixed(2)), km: totalKm.round());
}

String todayStr() {
  final d = DateTime.now();
  return '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
}

String dateDaysAgo(int days) {
  final d = DateTime.now().subtract(Duration(days: days));
  return '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
}

String monthKey(String ds) => ds.length >= 7 ? ds.substring(0, 7) : ds;

String prettyDate(String ds) {
  final today = todayStr();
  final y = DateTime.now().subtract(const Duration(days: 1));
  final yStr = '${y.year}-${y.month.toString().padLeft(2, '0')}-${y.day.toString().padLeft(2, '0')}';
  if (ds == today) return 'Today';
  if (ds == yStr) return 'Yesterday';
  return ds;
}

String fmt(num n) {
  final r = n.round();
  final s = r.abs().toString().replaceAllMapped(RegExp(r'(\d{1,3})(?=(\d{3})+(?!\d))'), (m) => '${m[1]},');
  return 'Rs $s';
}

String fmtSigned(num n) {
  if (n < 0) {
    final r = n.abs().round();
    final s = r.toString().replaceAllMapped(RegExp(r'(\d{1,3})(?=(\d{3})+(?!\d))'), (m) => '${m[1]},');
    return '− Rs $s';
  }
  return fmt(n);
}
