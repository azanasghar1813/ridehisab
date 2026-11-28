import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'models.dart';

class StorageSync {
  static const _cacheKey = 'ridehisab_apk_cache_v1';
  static const _outboxKey = 'ridehisab_apk_outbox_v1';
  static const _urlKey = 'ridehisab_apk_api_url_v1';
  static const _themeKey = 'ridehisab_apk_theme_v1';
  static const _quickFaresKey = 'ridehisab_apk_quick_fares_v1';
  static const _activeShiftKey = 'ridehisab_apk_active_shift_v1';

  static const defaultApiUrl = 'https://ridehisab.onrender.com';

  static bool isTempId(String id) => id.startsWith('temp_');

  static String _uid() => '${DateTime.now().millisecondsSinceEpoch}_${(DateTime.now().microsecond % 9999)}';

  static Future<String> getApiUrl() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_urlKey) ?? defaultApiUrl;
  }

  static Future<void> setApiUrl(String url) async {
    final prefs = await SharedPreferences.getInstance();
    final cleaned = url.trim().replaceAll(RegExp(r'/+$'), '');
    await prefs.setString(_urlKey, cleaned.isEmpty ? defaultApiUrl : cleaned);
  }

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

  static Future<List<Map<String, dynamic>>> readOutbox() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_outboxKey);
    if (raw == null) return [];
    try {
      return (jsonDecode(raw) as List<dynamic>).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    } catch (_) {
      return [];
    }
  }

  static Future<void> _writeOutbox(List<Map<String, dynamic>> ops) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_outboxKey, jsonEncode(ops));
  }

  static Future<Map<String, dynamic>> _postAction(String baseUrl, String action, Map<String, dynamic> body) async {
    final res = await http
        .post(
          Uri.parse('$baseUrl/api/actions/$action'),
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode(body),
        )
        .timeout(const Duration(seconds: 8));
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw Exception('HTTP ${res.statusCode}');
    }
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  static Future<AppData> _applyOpToCache(Map<String, dynamic> op) async {
    final cur = await readCache();
    final kind = op['kind'] as String;
    final args = Map<String, dynamic>.from(op['args'] as Map);
    AppData next = cur;

    switch (kind) {
      case 'addRide':
        final r = Ride.fromJson({'id': op['tempId'], 'created_at': DateTime.now().millisecondsSinceEpoch, ...args});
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
        final e = Expense.fromJson({'id': op['tempId'], ...args});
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
        final sh = ShiftRecord.fromJson({'id': op['tempId'], ...args});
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

  static Future<void> _enqueue(Map<String, dynamic> op) async {
    final q = await readOutbox();
    final kind = op['kind'] as String;
    final args = op['args'] as Map<String, dynamic>;

    if (kind == 'updateRide' && isTempId(args['id'] as String)) {
      final idx = q.indexWhere((x) => x['kind'] == 'addRide' && x['tempId'] == args['id']);
      if (idx != -1) {
        final rest = Map<String, dynamic>.from(args)..remove('id');
        q[idx] = {...q[idx], 'args': rest};
        await _writeOutbox(q);
        return;
      }
    }
    if (kind == 'deleteRide' && isTempId(args['id'] as String)) {
      await _writeOutbox(q.where((x) => !(x['kind'] == 'addRide' && x['tempId'] == args['id'])).toList());
      return;
    }
    if (kind == 'updateExpense' && isTempId(args['id'] as String)) {
      final idx = q.indexWhere((x) => x['kind'] == 'addExpense' && x['tempId'] == args['id']);
      if (idx != -1) {
        final rest = Map<String, dynamic>.from(args)..remove('id');
        q[idx] = {...q[idx], 'args': rest};
        await _writeOutbox(q);
        return;
      }
    }
    if (kind == 'deleteExpense' && isTempId(args['id'] as String)) {
      await _writeOutbox(q.where((x) => !(x['kind'] == 'addExpense' && x['tempId'] == args['id'])).toList());
      return;
    }
    if (kind == 'updateSettings') {
      final filtered = q.where((x) => x['kind'] != 'updateSettings').toList()..add(op);
      await _writeOutbox(filtered);
      return;
    }

    q.add(op);
    await _writeOutbox(q);
  }

  static Future<({AppData data, bool online})> fetchAll() async {
    final url = await getApiUrl();
    try {
      await syncOutbox();
      final json = await _postAction(url, 'getAll', {});
      final fresh = AppData.fromJson(json);
      await writeCache(fresh);
      final remaining = await readOutbox();
      var merged = fresh;
      for (final op in remaining) {
        merged = await _applyOpToCache(op);
      }
      return (data: merged, online: true);
    } catch (_) {
      return (data: await readCache(), online: false);
    }
  }

  static Future<bool> runAction(String kind, Map<String, dynamic> args) async {
    final op = {
      'opId': _uid(),
      'kind': kind,
      if (kind.startsWith('add')) 'tempId': 'temp_${_uid()}',
      'args': args,
    };
    await _applyOpToCache(op);

    final id = args['id']?.toString();
    if (id != null && isTempId(id)) {
      await _enqueue(op);
      return false;
    }

    final url = await getApiUrl();
    try {
      await _postAction(url, kind, args);
      return true;
    } catch (_) {
      await _enqueue(op);
      return false;
    }
  }

  static Future<({int synced, int remaining})> syncOutbox() async {
    final url = await getApiUrl();
    var synced = 0;
    while (true) {
      final q = await readOutbox();
      if (q.isEmpty) break;
      final op = q.first;
      try {
        await _postAction(url, op['kind'] as String, Map<String, dynamic>.from(op['args'] as Map));
        final latest = await readOutbox();
        await _writeOutbox(latest.where((x) => x['opId'] != op['opId']).toList());
        synced++;
      } catch (_) {
        break;
      }
    }
    return (synced: synced, remaining: (await readOutbox()).length);
  }

  static Future<({int versionCode, String versionName, String apkUrl, String notes})?> checkAppUpdate() async {
    final baseUrl = await getApiUrl();
    try {
      final res = await http.get(Uri.parse('$baseUrl/api/app-version')).timeout(const Duration(seconds: 6));
      if (res.statusCode < 200 || res.statusCode >= 300) return null;
      final j = jsonDecode(res.body) as Map<String, dynamic>;
      return (
        versionCode: (j['versionCode'] as num?)?.toInt() ?? 1,
        versionName: j['versionName']?.toString() ?? '1.0.0',
        apkUrl: j['apkUrl']?.toString() ?? '',
        notes: j['notes']?.toString() ?? '',
      );
    } catch (_) {
      return null;
    }
  }
}
