import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'models.dart';
import 'native_bridge.dart';
import 'storage_sync.dart';
import 'tabs/analysis_tab.dart';
import 'tabs/history_tab.dart';
import 'tabs/home_tab.dart';
import 'tabs/settings_tab.dart';
import 'theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const RideHisabApp());
}

class RideHisabApp extends StatefulWidget {
  const RideHisabApp({super.key});

  @override
  State<RideHisabApp> createState() => _RideHisabAppState();
}

class _RideHisabAppState extends State<RideHisabApp> with WidgetsBindingObserver {
  int tabIndex = 0;
  AppData data = const AppData();
  bool online = true;
  int pendingCount = 0;
  String themeMode = 'light';
  NativePermissions perms = const NativePermissions();
  bool gpsTracking = false;
  double gpsKm = 0;
  List<DetectedOffer> liveOffers = [];
  int? activeShiftStart;
  int nowMs = DateTime.now().millisecondsSinceEpoch;
  String appVersionName = '1.1.0';
  int appVersionCode = 2;
  ({int versionCode, String versionName, String apkUrl, String notes})? availableUpdate;
  Timer? _tickTimer;
  Timer? _syncTimer;
  StreamSubscription<Map<String, dynamic>>? _nativeSub;
  final _messengerKey = GlobalKey<ScaffoldMessengerState>();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _boot();
    _tickTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (activeShiftStart != null && mounted) {
        setState(() => nowMs = DateTime.now().millisecondsSinceEpoch);
      }
    });
    _syncTimer = Timer.periodic(const Duration(seconds: 25), (_) => _syncPending());
    _nativeSub = NativeBridge.events.listen(_onNativeEvent);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _tickTimer?.cancel();
    _syncTimer?.cancel();
    _nativeSub?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _refreshPermsAndPendingOverlaySaves();
      _syncPending();
    }
  }

  Future<void> _boot() async {
    final cached = await StorageSync.readCache();
    final tm = await StorageSync.getThemeMode();
    final nativeShift = await NativeBridge.getNativeShiftStart();
    final shift = nativeShift ?? await StorageSync.getActiveShiftStart();
    final outbox = await StorageSync.readOutbox();
    final p = await NativeBridge.getPermissionsStatus();
    final gps = await NativeBridge.getGpsStatus();
    final ver = await NativeBridge.getAppVersion();

    if (mounted) {
      setState(() {
        data = cached;
        themeMode = tm;
        activeShiftStart = shift;
        pendingCount = outbox.length;
        perms = p;
        gpsTracking = gps.isTracking;
        gpsKm = gps.km;
        appVersionCode = ver.versionCode;
        appVersionName = ver.versionName;
      });
    }
    await NativeBridge.syncRates(cached.settings);
    await _refreshPermsAndPendingOverlaySaves();
    await _refreshFromServer();
    _checkUpdates(silent: true);
  }

  Future<void> _checkUpdates({bool silent = false}) async {
    final latest = await StorageSync.checkAppUpdate();
    if (latest == null) {
      if (!silent) _toast('Could not check updates right now');
      return;
    }
    if (latest.versionCode > appVersionCode) {
      if (mounted) setState(() => availableUpdate = latest);
      if (!silent) _toast('Update v${latest.versionName} available!');
    } else if (!silent) {
      _toast('You are on the latest version (v$appVersionName)');
    }
  }

  Future<void> _refreshFromServer() async {
    final res = await StorageSync.fetchAll();
    final outbox = await StorageSync.readOutbox();
    if (mounted) {
      setState(() {
        data = res.data;
        online = res.online;
        pendingCount = outbox.length;
      });
    }
    await NativeBridge.syncRates(res.data.settings);
  }

  Future<void> _syncPending() async {
    final q = await StorageSync.readOutbox();
    if (q.isEmpty) return;
    final res = await StorageSync.syncOutbox();
    if (res.synced > 0) {
      await _refreshFromServer();
      _toast('Synced ${res.synced} pending item${res.synced == 1 ? '' : 's'}');
    } else if (mounted) {
      setState(() => pendingCount = res.remaining);
    }
  }

  Future<void> _refreshPermsAndPendingOverlaySaves() async {
    final p = await NativeBridge.getPermissionsStatus();
    final savedFromOverlay = await NativeBridge.consumePendingSavedRides();
    final completedShifts = await NativeBridge.consumePendingShifts();
    final nativeShift = await NativeBridge.getNativeShiftStart();
    if (completedShifts.isNotEmpty) {
      for (final sh in completedShifts) {
        await StorageSync.runAction('addShift', {'shift_date': todayStr(), 'start_at': sh.startAt, 'end_at': sh.endAt});
      }
    }
    if (savedFromOverlay.isNotEmpty) {
      for (final o in savedFromOverlay) {
        await StorageSync.runAction('addRide', {
          'ride_date': todayStr(),
          'fare': o.fare,
          'trip_km': o.tripKm,
          'pickup_km': o.pickupKm,
          'duration_min': o.durationMin,
          'note': o.note,
        });
      }
      _toast('Saved ${savedFromOverlay.length} ride from overlay');
    }
    if (savedFromOverlay.isNotEmpty || completedShifts.isNotEmpty) {
      final updated = await StorageSync.readCache();
      final outbox = await StorageSync.readOutbox();
      if (mounted) {
        setState(() {
          data = updated;
          pendingCount = outbox.length;
        });
      }
    }
    if (mounted) {
      setState(() {
        perms = p;
        activeShiftStart = nativeShift;
      });
    }
  }

  void _onNativeEvent(Map<String, dynamic> ev) {
    final type = ev['type']?.toString();
    if (type == 'offers') {
      final list = (ev['offers'] as List<dynamic>? ?? [])
          .map((e) => DetectedOffer.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();
      if (mounted) setState(() => liveOffers = list);
    } else if (type == 'overlay_saved') {
      _refreshPermsAndPendingOverlaySaves();
    } else if (type == 'gps') {
      if (mounted) {
        setState(() {
          gpsTracking = true;
          gpsKm = (ev['km'] as num?)?.toDouble() ?? gpsKm;
        });
      }
    } else if (type == 'shift_updated') {
      _refreshPermsAndPendingOverlaySaves();
    } else if (type == 'quick_action') {
      final action = ev['action']?.toString();
      if (action == 'add_ride' && mounted) {
        setState(() => tabIndex = 0);
        _openRideSheet();
      } else if (action == 'check_ride' && mounted) {
        setState(() => tabIndex = 0);
        _openCheckerSheet(_colors(context));
      }
    }
  }

  void _toast(String msg, {bool error = false}) {
    _messengerKey.currentState?.hideCurrentSnackBar();
    _messengerKey.currentState?.showSnackBar(
      SnackBar(
        content: Text(msg, style: const TextStyle(fontWeight: FontWeight.w700)),
        backgroundColor: error ? Colors.red.shade700 : const Color(0xFF101613),
        behavior: SnackBarBehavior.floating,
        duration: const Duration(seconds: 2),
      ),
    );
  }

  AppColors _colors(BuildContext ctx) {
    if (themeMode == 'dark') return AppColors.dark;
    if (themeMode == 'light') return AppColors.light;
    return MediaQuery.platformBrightnessOf(ctx) == Brightness.dark ? AppColors.dark : AppColors.light;
  }

  Future<void> _runMutation(String kind, Map<String, dynamic> args, String toastMsg) async {
    final ok = await StorageSync.runAction(kind, args);
    final updated = await StorageSync.readCache();
    final outbox = await StorageSync.readOutbox();
    if (mounted) {
      setState(() {
        data = updated;
        online = ok;
        pendingCount = outbox.length;
      });
    }
    await NativeBridge.syncRates(updated.settings);
    _toast(ok ? toastMsg : '$toastMsg (offline queued)');
  }

  Future<void> _toggleGps() async {
    if (!perms.location) {
      await NativeBridge.requestLocationPermission();
      await _refreshPermsAndPendingOverlaySaves();
      return;
    }
    if (!gpsTracking) {
      await NativeBridge.startGpsTracking();
      setState(() {
        gpsTracking = true;
        gpsKm = 0;
      });
      _toast('GPS trip started');
    } else {
      final res = await NativeBridge.stopGpsTracking();
      setState(() => gpsTracking = false);
      if (mounted) {
        _openRideSheet(
          prefillKm: res.km > 0.05 ? res.km : null,
          prefillMins: res.durationMin > 0 ? res.durationMin : null,
        );
      }
    }
  }

  Future<void> _toggleShift() async {
    if (activeShiftStart != null) {
      final end = DateTime.now().millisecondsSinceEpoch;
      final start = activeShiftStart!;
      await StorageSync.setActiveShiftStart(null);
      await NativeBridge.setNativeShiftStart(null);
      setState(() => activeShiftStart = null);
      await _runMutation('addShift', {'shift_date': todayStr(), 'start_at': start, 'end_at': end}, 'Shift saved');
    } else {
      final start = DateTime.now().millisecondsSinceEpoch;
      await StorageSync.setActiveShiftStart(start);
      await NativeBridge.setNativeShiftStart(start);
      setState(() {
        activeShiftStart = start;
        nowMs = start;
      });
      _toast('Shift started');
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = _colors(context);
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      scaffoldMessengerKey: _messengerKey,
      title: 'RideHisab',
      theme: ThemeData(useMaterial3: true, scaffoldBackgroundColor: c.bg),
      home: Scaffold(
        backgroundColor: c.bg,
        body: SafeArea(
          child: Column(
            children: [
              if (availableUpdate != null)
                Container(
                  width: double.infinity,
                  margin: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  decoration: BoxDecoration(
                    color: c.accent.withValues(alpha: 0.16),
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: c.accent),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.system_update_rounded, size: 18, color: c.accent),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'New Update v${availableUpdate!.versionName} available!',
                          style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: c.text),
                        ),
                      ),
                      InkWell(
                        onTap: () => NativeBridge.openUrl(availableUpdate!.apkUrl),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                          decoration: BoxDecoration(color: c.accent, borderRadius: BorderRadius.circular(10)),
                          child: const Text('Update', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: Colors.white)),
                        ),
                      ),
                    ],
                  ),
                ),
              if (!online || pendingCount > 0)
                Container(
                  width: double.infinity,
                  margin: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(
                    color: !online ? c.amber.withValues(alpha: 0.16) : c.accent.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        !online
                            ? 'Offline Mode — Saved on phone ($pendingCount pending)'
                            : '$pendingCount change${pendingCount == 1 ? '' : 's'} waiting to sync',
                        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: c.text),
                      ),
                      if (online && pendingCount > 0)
                        InkWell(
                          onTap: _syncPending,
                          child: Text('Sync', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: c.accent)),
                        ),
                    ],
                  ),
                ),
              Expanded(
                child: IndexedStack(
                  index: tabIndex,
                  children: [
                    HomeTab(
                      data: data,
                      c: c,
                      perms: perms,
                      gpsTracking: gpsTracking,
                      gpsKm: gpsKm,
                      liveOffers: liveOffers,
                      activeShiftStart: activeShiftStart,
                      nowMs: nowMs,
                      onRefreshPerms: _refreshPermsAndPendingOverlaySaves,
                      onTestOverlay: () async {
                        try {
                          await NativeBridge.showQuickPanel();
                          _toast('Quick panel shown');
                        } catch (_) {
                          _toast('Enable Floating Overlay permission first', error: true);
                          await NativeBridge.openOverlaySettings();
                        }
                      },
                      onToggleOverlay: (val) async {
                        await NativeBridge.setOverlayEnabled(val);
                        await _refreshPermsAndPendingOverlaySaves();
                      },
                      onToggleGps: _toggleGps,
                      onToggleShift: _toggleShift,
                      onOpenSummary: () => _openSummarySheet(c),
                      onAddRide: () => _openRideSheet(),
                      onAddExpense: () => _openExpenseSheet(c),
                      onOpenChecker: () => _openCheckerSheet(c),
                      onEditWallet: () => _openWalletDialog(c),
                      onEditRide: (r) => _openRideSheet(editing: r),
                      onDeleteRide: (id) => _runMutation('deleteRide', {'id': id}, 'Ride deleted'),
                      onDeleteExpense: (id) => _runMutation('deleteExpense', {'id': id}, 'Expense deleted'),
                    ),
                    HistoryTab(
                      data: data,
                      c: c,
                      onEditRide: (r) => _openRideSheet(editing: r),
                      onDeleteRide: (id) => _runMutation('deleteRide', {'id': id}, 'Ride deleted'),
                      onDeleteExpense: (id) => _runMutation('deleteExpense', {'id': id}, 'Expense deleted'),
                      onClearHistory: (date) => _runMutation(
                        'clearHistory',
                        date != null ? {'date': date} : {},
                        date != null ? 'Deleted $date history' : 'All history cleared',
                      ),
                    ),
                    AnalysisTab(data: data, c: c),
                    SettingsTab(
                      settings: data.settings,
                      totalKm: data.rides.fold<double>(0, (a, r) => a + r.tripKm + r.pickupKm),
                      actualAvgInfo: calcActualFuelAvg(data.rides, data.expenses, data.settings),
                      c: c,
                      themeMode: themeMode,
                      onThemeChanged: (m) async {
                        await StorageSync.setThemeMode(m);
                        setState(() => themeMode = m);
                      },
                      onSaveSettings: (updated) => _runMutation('updateSettings', updated.toJson(), 'Settings saved'),
                      onUrlSaved: _refreshFromServer,
                      onCheckUpdates: () => _checkUpdates(silent: false),
                      appVersionName: appVersionName,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        bottomNavigationBar: NavigationBar(
          backgroundColor: c.surface,
          indicatorColor: c.accent.withValues(alpha: 0.16),
          selectedIndex: tabIndex,
          onDestinationSelected: (i) => setState(() => tabIndex = i),
          destinations: const [
            NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home_rounded), label: 'Home'),
            NavigationDestination(icon: Icon(Icons.receipt_long_outlined), selectedIcon: Icon(Icons.receipt_long_rounded), label: 'History'),
            NavigationDestination(icon: Icon(Icons.bar_chart_outlined), selectedIcon: Icon(Icons.bar_chart_rounded), label: 'Analysis'),
            NavigationDestination(icon: Icon(Icons.settings_outlined), selectedIcon: Icon(Icons.settings_rounded), label: 'Settings'),
          ],
        ),
      ),
    );
  }

  void _openRideSheet({Ride? editing, double? prefillKm, int? prefillMins}) async {
    final c = _colors(context);
    var quickFares = await StorageSync.getQuickFares();
    if (!mounted) return;
    final fareCtrl = TextEditingController(text: editing != null ? '${editing.fare}' : '');
    final kmCtrl = TextEditingController(text: editing != null ? '${editing.tripKm}' : (prefillKm != null ? '$prefillKm' : ''));
    final pickupCtrl = TextEditingController(text: editing != null ? '${editing.pickupKm}' : '');
    final minsCtrl = TextEditingController(text: editing != null ? '${editing.durationMin}' : (prefillMins != null ? '$prefillMins' : ''));
    final noteCtrl = TextEditingController(text: editing?.note ?? '');

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: c.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) {
          final f = int.tryParse(fareCtrl.text) ?? 0;
          final k = double.tryParse(kmCtrl.text) ?? 0;
          final p = double.tryParse(pickupCtrl.text) ?? 0;
          final m = int.tryParse(minsCtrl.text) ?? 0;
          final preview = (f >= 10 && k > 0) ? calcRide(f, k, p, m, data.settings) : null;

          return Padding(
            padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(ctx).viewInsets.bottom + 20),
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(editing != null ? 'Edit Ride' : 'New Ride', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: c.text)),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      ...quickFares.map((qf) => ChoiceChip(
                            label: Text('Rs $qf', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12, color: f == qf ? Colors.white : c.text)),
                            selected: f == qf,
                            selectedColor: c.accent,
                            backgroundColor: c.surface2,
                            onSelected: (_) => setS(() => fareCtrl.text = '$qf'),
                          )),
                      ActionChip(
                        avatar: Icon(Icons.add, size: 15, color: c.dim),
                        label: Text('Custom', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: c.dim)),
                        onPressed: () async {
                          final customCtrl = TextEditingController();
                          final added = await showDialog<int>(
                            context: ctx,
                            builder: (dCtx) => AlertDialog(
                              title: const Text('Add Quick Fare'),
                              content: TextField(controller: customCtrl, keyboardType: TextInputType.number, autofocus: true, decoration: const InputDecoration(hintText: 'e.g. 350')),
                              actions: [
                                TextButton(onPressed: () => Navigator.pop(dCtx), child: const Text('Cancel')),
                                ElevatedButton(onPressed: () => Navigator.pop(dCtx, int.tryParse(customCtrl.text)), child: const Text('Add')),
                              ],
                            ),
                          );
                          if (added != null && added >= 10 && !quickFares.contains(added)) {
                            quickFares = [...quickFares, added]..sort();
                            await StorageSync.setQuickFares(quickFares);
                            setS(() => fareCtrl.text = '$added');
                          }
                        },
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(child: _sheetField('Fare (Rs) *', fareCtrl, c, onChanged: (_) => setS(() {}))),
                      const SizedBox(width: 10),
                      Expanded(child: _sheetField('Ride KM *', kmCtrl, c, onChanged: (_) => setS(() {}))),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(child: _sheetField('Pickup KM', pickupCtrl, c, onChanged: (_) => setS(() {}))),
                      const SizedBox(width: 10),
                      Expanded(child: _sheetField('Time (min)', minsCtrl, c, onChanged: (_) => setS(() {}))),
                    ],
                  ),
                  const SizedBox(height: 10),
                  _sheetField('Route / Note', noteCtrl, c, isNumber: false),
                  if (preview != null) ...[
                    const SizedBox(height: 12),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: preview.isGood ? c.profit.withValues(alpha: 0.12) : c.loss.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Text(
                        'Net Profit: ${fmtSigned(preview.net)} · ${preview.verdict} (${fmt(preview.perKm)}/km)',
                        style: TextStyle(fontWeight: FontWeight.w800, color: preview.isGood ? c.profit : c.loss),
                      ),
                    ),
                  ],
                  const SizedBox(height: 14),
                  SizedBox(
                    width: double.infinity,
                    height: 48,
                    child: ElevatedButton(
                      style: ElevatedButton.styleFrom(backgroundColor: c.accent, foregroundColor: Colors.white, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
                      onPressed: () {
                        if (f < 10 || k <= 0) {
                          _toast('Enter valid Fare and Ride KM', error: true);
                          return;
                        }
                        Navigator.pop(ctx);
                        final payload = {
                          if (editing != null) 'id': editing.id,
                          'ride_date': editing?.rideDate ?? todayStr(),
                          'fare': f,
                          'trip_km': k,
                          'pickup_km': p,
                          'duration_min': m,
                          'note': noteCtrl.text.trim(),
                        };
                        _runMutation(editing != null ? 'updateRide' : 'addRide', payload, editing != null ? 'Ride updated' : 'Ride saved');
                      },
                      child: Text(editing != null ? 'Update Ride' : 'Save Ride', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  void _openExpenseSheet(AppColors c) {
    final cats = ['Petrol (Extra)', 'Oil Change', 'Maintenance', 'Mobile Load', 'Food / Tea', 'Other'];
    var cat = cats.first;
    final amtCtrl = TextEditingController();
    final litresCtrl = TextEditingController();
    final noteCtrl = TextEditingController();

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: c.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => Padding(
          padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(ctx).viewInsets.bottom + 20),
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text('Add Expense', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: c.text)),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: cats.map((item) {
                    final active = cat == item;
                    return ChoiceChip(
                      label: Text(item, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: active ? Colors.white : c.text)),
                      selected: active,
                      selectedColor: c.amber,
                      backgroundColor: c.surface2,
                      onSelected: (_) => setS(() => cat = item),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 12),
                _sheetField('Amount (Rs) *', amtCtrl, c),
                if (cat.toLowerCase().contains('petrol')) ...[
                  const SizedBox(height: 10),
                  _sheetField('Litres (optional — auto-calc if empty)', litresCtrl, c),
                ],
                const SizedBox(height: 10),
                _sheetField('Note', noteCtrl, c, isNumber: false),
                const SizedBox(height: 14),
                SizedBox(
                  width: double.infinity,
                  height: 48,
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(backgroundColor: c.amber, foregroundColor: Colors.white, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
                    onPressed: () {
                      final amt = int.tryParse(amtCtrl.text) ?? 0;
                      if (amt < 1) {
                        _toast('Enter valid amount', error: true);
                        return;
                      }
                      final l = cat.toLowerCase().contains('petrol')
                          ? (double.tryParse(litresCtrl.text) ?? (data.settings.petrolPrice > 0 ? amt / data.settings.petrolPrice : 0.0))
                          : 0.0;
                      Navigator.pop(ctx);
                      _runMutation('addExpense', {
                        'expense_date': todayStr(),
                        'category': cat,
                        'amount': amt,
                        'litres': double.parse(l.toStringAsFixed(2)),
                        'note': noteCtrl.text.trim(),
                      }, 'Expense saved');
                    },
                    child: const Text('Save Expense', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _openCheckerSheet(AppColors c) {
    final fareCtrl = TextEditingController();
    final kmCtrl = TextEditingController();
    final pickupCtrl = TextEditingController();

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: c.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) {
          final f = int.tryParse(fareCtrl.text) ?? 0;
          final k = double.tryParse(kmCtrl.text) ?? 0;
          final p = double.tryParse(pickupCtrl.text) ?? 0;
          final preview = (f > 0 && k > 0) ? calcRide(f, k, p, 0, data.settings) : null;

          return Padding(
            padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(ctx).viewInsets.bottom + 20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Ride Check — Should I accept?', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: c.text)),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(child: _sheetField('Fare (Rs)', fareCtrl, c, onChanged: (_) => setS(() {}))),
                    const SizedBox(width: 8),
                    Expanded(child: _sheetField('Ride KM', kmCtrl, c, onChanged: (_) => setS(() {}))),
                    const SizedBox(width: 8),
                    Expanded(child: _sheetField('Pickup KM', pickupCtrl, c, onChanged: (_) => setS(() {}))),
                  ],
                ),
                if (preview != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: preview.isGood ? c.profit.withValues(alpha: 0.14) : c.loss.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('${preview.verdict} · ${fmtSigned(preview.net)}', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: preview.isGood ? c.profit : c.loss)),
                        Text('${fmt(preview.perKm)}/km · Comm −${fmt(preview.commission)} · Petrol −${fmt(preview.fuel)}', style: TextStyle(fontSize: 12, color: c.dim)),
                        const SizedBox(height: 10),
                        SizedBox(
                          width: double.infinity,
                          child: ElevatedButton(
                            style: ElevatedButton.styleFrom(backgroundColor: c.accent, foregroundColor: Colors.white),
                            onPressed: () {
                              Navigator.pop(ctx);
                              _runMutation('addRide', {'ride_date': todayStr(), 'fare': f, 'trip_km': k, 'pickup_km': p, 'duration_min': 0, 'note': ''}, 'Ride saved');
                            },
                            child: const Text('Accept & Save Today', style: TextStyle(fontWeight: FontWeight.w800)),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          );
        },
      ),
    );
  }

  void _openWalletDialog(AppColors c) {
    final ctrl = TextEditingController(text: '${data.settings.walletBalance.round()}');
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Set inDrive Wallet Balance'),
        content: TextField(controller: ctrl, keyboardType: TextInputType.number, autofocus: true, decoration: const InputDecoration(hintText: 'e.g. 500')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () {
              final val = double.tryParse(ctrl.text) ?? 0;
              Navigator.pop(ctx);
              final updated = data.settings.copyWith(walletBalance: val, walletUpdatedAt: DateTime.now().millisecondsSinceEpoch);
              _runMutation('updateSettings', updated.toJson(), 'Wallet updated');
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
  }

  void _openSummarySheet(AppColors c) {
    var period = 'daily';
    final today = todayStr();
    final mk = monthKey(today);

    showModalBottomSheet(
      context: context,
      backgroundColor: c.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) {
          final start = period == 'daily' ? today : period == 'weekly' ? dateDaysAgo(6) : '$mk-01';
          final rs = data.rides.where((r) => period == 'monthly' ? monthKey(r.rideDate) == mk : r.rideDate.compareTo(start) >= 0 && r.rideDate.compareTo(today) <= 0).toList();
          final es = data.expenses.where((e) => period == 'monthly' ? monthKey(e.expenseDate) == mk : e.expenseDate.compareTo(start) >= 0 && e.expenseDate.compareTo(today) <= 0).toList();
          final fare = rs.fold<int>(0, (a, r) => a + r.fare);
          final km = rs.fold<double>(0, (a, r) => a + r.tripKm + r.pickupKm);
          final rideNet = rs.fold<double>(0, (a, r) => a + calcRide(r.fare, r.tripKm, r.pickupKm, r.durationMin, data.settings).net);
          final exp = es.fold<int>(0, (a, e) => a + e.amount);
          final net = rideNet - exp;
          final text = 'RideHisab Summary ($period)\nRides: ${rs.length} (${km.round()} km)\nFare: ${fmt(fare)}\nExpenses: −${fmt(exp)}\nNet Profit: ${fmtSigned(net)}';

          return Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Clean Summary', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: c.text)),
                const SizedBox(height: 10),
                Row(
                  children: [('daily', 'Daily'), ('weekly', 'Weekly'), ('monthly', 'Monthly')].map((p) {
                    final active = period == p.$1;
                    return Expanded(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 4),
                        child: ChoiceChip(
                          label: Text(p.$2, style: TextStyle(fontWeight: FontWeight.w800, color: active ? Colors.white : c.text)),
                          selected: active,
                          selectedColor: c.accent,
                          backgroundColor: c.surface2,
                          onSelected: (_) => setS(() => period = p.$1),
                        ),
                      ),
                    );
                  }).toList(),
                ),
                const SizedBox(height: 12),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(color: c.heroBg, borderRadius: BorderRadius.circular(18)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('NET PROFIT', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: c.heroDim)),
                      Text(fmtSigned(net), style: TextStyle(fontSize: 32, fontWeight: FontWeight.w900, color: net < 0 ? c.loss : c.heroProfit)),
                      Text('${rs.length} rides · ${km.round()} km · Fare ${fmt(fare)}', style: TextStyle(fontSize: 12, color: c.heroDim)),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  height: 46,
                  child: ElevatedButton.icon(
                    icon: const Icon(Icons.copy_rounded, size: 18),
                    label: const Text('Copy Summary to Share', style: TextStyle(fontWeight: FontWeight.w800)),
                    style: ElevatedButton.styleFrom(backgroundColor: c.accent, foregroundColor: Colors.white, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
                    onPressed: () {
                      Clipboard.setData(ClipboardData(text: text));
                      Navigator.pop(ctx);
                      _toast('Summary copied to clipboard');
                    },
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _sheetField(String label, TextEditingController ctrl, AppColors c, {bool isNumber = true, ValueChanged<String>? onChanged}) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label.toUpperCase(), style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: c.dim)),
        const SizedBox(height: 4),
        TextField(
          controller: ctrl,
          onChanged: onChanged,
          keyboardType: isNumber ? const TextInputType.numberWithOptions(decimal: true) : TextInputType.text,
          style: TextStyle(color: c.text, fontWeight: FontWeight.w700, fontSize: 15),
          decoration: InputDecoration(
            filled: true,
            fillColor: c.bg,
            contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: c.border)),
            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: c.border)),
          ),
        ),
      ],
    );
  }
}
