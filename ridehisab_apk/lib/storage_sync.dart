import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';
import 'models.dart';

class StorageSync {
  static const _cacheKey = 'ridehisab_apk_cache_v1';
  static const _themeKey = 'ridehisab_apk_theme_v1';
  static const _quickFaresKey = 'ridehisab_apk_quick_fares_v1';
  static const _activeShiftKey = 'ridehisab_apk_active_shift_v1';

  static String _uid() => '${DateTime.now().millisecondsSinceEpoch}_${(DateTime.now().microsecond % 9999)}';

  static Future<String> getThemeMode() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_themeKey) ?? 'light';
  }

  static Future<void> setThemeMode(String mode) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_themeKey, mode);
  }

  static Future<List<int>> getQuickFares() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_quickFaresKey);
    if (raw == null) return [150, 200, 250, 300, 400];
    try {
      final list = (jsonDecode(raw) as List<dynamic>).map((e) => (e as num).toInt()).toList();
      return list.isEmpty ? [150, 200, 250, 300, 400] : list;
    } catch (_) {
      return [150, 200, 250, 300, 400];
    }
  }

  static Future<void> setQuickFares(List<int> fares) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_quickFaresKey, jsonEncode(fares));
  }

  static Future<int?> getActiveShiftStart() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getInt(_activeShiftKey);
  }

  static Future<void> setActiveShiftStart(int? ts) async {
    final prefs = await SharedPreferences.getInstance();
    if (ts == null) {
      await prefs.remove(_activeShiftKey);
    } else {
      await prefs.setInt(_activeShiftKey, ts);
    }
  }

  static Future<AppData> readCache() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_cacheKey);
    if (raw == null) return const AppData();
    try {
      return AppData.fromJson(jsonDecode(raw) as Map<String, dynamic>);
    } catch (_) {
      return const AppData();
    }
  }

  static Future<void> writeCache(AppData data) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_cacheKey, jsonEncode(data.toJson()));
  }

  static Future<AppData> runLocalAction(String kind, Map<String, dynamic> args) async {
    final cur = await readCache();
    AppData next = cur;

    switch (kind) {
      case 'addRide':
        final r = Ride.fromJson({'id': 'loc_${_uid()}', 'created_at': DateTime.now().millisecondsSinceEpoch, ...args});
        next = AppData(rides: [r, ...cur.rides], expenses: cur.expenses, shifts: cur.shifts, settings: cur.settings);
        break;
      case 'updateRide':
        final updated = Ride.fromJson(args);
        next = AppData(
          rides: cur.rides.map((r) => r.id == updated.id ? updated : r).toList(),
          expenses: cur.expenses,
          shifts: cur.shifts,
          settings: cur.settings,
        );
        break;
      case 'deleteRide':
        final id = args['id'] as String;
        next = AppData(
          rides: cur.rides.where((r) => r.id != id).toList(),
          expenses: cur.expenses,
          shifts: cur.shifts,
          settings: cur.settings,
        );
        break;
      case 'addExpense':
        final e = Expense.fromJson({'id': 'loc_${_uid()}', ...args});
        next = AppData(rides: cur.rides, expenses: [e, ...cur.expenses], shifts: cur.shifts, settings: cur.settings);
        break;
      case 'updateExpense':
        final updated = Expense.fromJson(args);
        next = AppData(
          rides: cur.rides,
          expenses: cur.expenses.map((e) => e.id == updated.id ? updated : e).toList(),
          shifts: cur.shifts,
          settings: cur.settings,
        );
        break;
      case 'deleteExpense':
        final id = args['id'] as String;
        next = AppData(
          rides: cur.rides,
          expenses: cur.expenses.where((e) => e.id != id).toList(),
          shifts: cur.shifts,
          settings: cur.settings,
        );
        break;
      case 'addShift':
        final sh = ShiftRecord.fromJson({'id': 'loc_${_uid()}', ...args});
        next = AppData(rides: cur.rides, expenses: cur.expenses, shifts: [sh, ...cur.shifts], settings: cur.settings);
        break;
      case 'clearHistory':
        final date = args['date']?.toString();
        if (date != null && date.isNotEmpty) {
          next = AppData(
            rides: cur.rides.where((r) => r.rideDate != date).toList(),
            expenses: cur.expenses.where((e) => e.expenseDate != date).toList(),
            shifts: cur.shifts,
            settings: cur.settings,
          );
        } else {
          next = AppData(rides: const [], expenses: const [], shifts: const [], settings: cur.settings);
        }
        break;
      case 'updateSettings':
        next = AppData(
          rides: cur.rides,
          expenses: cur.expenses,
          shifts: cur.shifts,
          settings: AppSettings.fromJson(args),
        );
        break;
    }

    await writeCache(next);
    return next;
  }

  static Future<String> exportBackupJson() async {
    final data = await readCache();
    return jsonEncode(data.toJson());
  }

  static Future<AppData> importBackupJson(String raw) async {
    final decoded = jsonDecode(raw.trim()) as Map<String, dynamic>;
    final parsed = AppData.fromJson(decoded);
    await writeCache(parsed);
    return parsed;
  }
}
