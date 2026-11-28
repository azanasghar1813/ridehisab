import 'dart:convert';
import 'package:flutter/services.dart';
import 'models.dart';

class NativePermissions {
  final bool accessibility;
  final bool overlay;
  final bool location;
  final bool overlayEnabled;

  const NativePermissions({
    this.accessibility = false,
    this.overlay = false,
    this.location = false,
    this.overlayEnabled = true,
  });

  factory NativePermissions.fromMap(Map<dynamic, dynamic> m) => NativePermissions(
        accessibility: m['accessibility'] == true,
        overlay: m['overlay'] == true,
        location: m['location'] == true,
        overlayEnabled: m['overlayEnabled'] != false,
      );
}

class NativeBridge {
  static const _method = MethodChannel('com.ridehisab.ridehisab_apk/native');
  static const _events = EventChannel('com.ridehisab.ridehisab_apk/events');

  static Stream<Map<String, dynamic>> get events => _events
      .receiveBroadcastStream()
      .map((raw) => jsonDecode(raw.toString()) as Map<String, dynamic>);

  static Future<NativePermissions> getPermissionsStatus() async {
    try {
      final res = await _method.invokeMapMethod<dynamic, dynamic>('getPermissionsStatus');
      return res != null ? NativePermissions.fromMap(res) : const NativePermissions();
    } catch (_) {
      return const NativePermissions();
    }
  }

  static Future<void> openAccessibilitySettings() async {
    await _method.invokeMethod('openAccessibilitySettings');
  }

  static Future<void> openOverlaySettings() async {
    await _method.invokeMethod('openOverlaySettings');
  }

  static Future<void> requestLocationPermission() async {
    await _method.invokeMethod('requestLocationPermission');
  }

  static Future<void> syncRates(AppSettings s) async {
    try {
      await _method.invokeMethod('syncSettingsToNative', {
        'petrolPrice': s.petrolPrice,
        'bikeAvg': s.bikeAvg,
        'commissionPct': s.commissionPct,
      });
    } catch (_) {}
  }

  static Future<void> setOverlayEnabled(bool enabled) async {
    await _method.invokeMethod('setOverlayEnabled', {'enabled': enabled});
  }

  static Future<void> showQuickPanel() async {
    await _method.invokeMethod('showQuickPanel');
  }

  static Future<List<({int startAt, int endAt})>> consumePendingShifts() async {
    try {
      final raw = await _method.invokeMethod<String>('consumePendingShifts') ?? '[]';
      final list = jsonDecode(raw) as List<dynamic>;
      return list.map((e) {
        final m = Map<String, dynamic>.from(e as Map);
        return (startAt: (m['start_at'] as num).toInt(), endAt: (m['end_at'] as num).toInt());
      }).toList();
    } catch (_) {
      return [];
    }
  }

  static Future<int?> getNativeShiftStart() async {
    try {
      final v = await _method.invokeMethod<int?>('getNativeShiftStart');
      return v;
    } catch (_) {
      return null;
    }
  }

  static Future<void> setNativeShiftStart(int? ts) async {
    try {
      await _method.invokeMethod('setNativeShiftStart', {'startAt': ts});
    } catch (_) {}
  }

  static Future<void> hideOverlay() async {
    await _method.invokeMethod('hideOverlay');
  }

  static Future<List<DetectedOffer>> consumePendingSavedRides() async {
    try {
      final raw = await _method.invokeMethod<String>('consumePendingSavedRides') ?? '[]';
      final list = jsonDecode(raw) as List<dynamic>;
      return list.map((e) => DetectedOffer.fromJson(Map<String, dynamic>.from(e as Map))).toList();
    } catch (_) {
      return [];
    }
  }

  static Future<void> startGpsTracking() async {
    await _method.invokeMethod('startGpsTracking');
  }

  static Future<({double km, int durationMin, int startAt, int endAt})> stopGpsTracking() async {
    final res = await _method.invokeMapMethod<dynamic, dynamic>('stopGpsTracking') ?? {};
    return (
      km: (res['km'] as num?)?.toDouble() ?? 0.0,
      durationMin: (res['durationMin'] as num?)?.toInt() ?? 0,
      startAt: (res['startAt'] as num?)?.toInt() ?? 0,
      endAt: (res['endAt'] as num?)?.toInt() ?? 0,
    );
  }

  static Future<({bool isTracking, double km, int startAt})> getGpsStatus() async {
    try {
      final res = await _method.invokeMapMethod<dynamic, dynamic>('getGpsStatus') ?? {};
      return (
        isTracking: res['isTracking'] == true,
        km: (res['km'] as num?)?.toDouble() ?? 0.0,
        startAt: (res['startAt'] as num?)?.toInt() ?? 0,
      );
    } catch (_) {
      return (isTracking: false, km: 0.0, startAt: 0);
    }
  }

  static Future<({int versionCode, String versionName})> getAppVersion() async {
    try {
      final res = await _method.invokeMapMethod<dynamic, dynamic>('getAppVersion') ?? {};
      return (
        versionCode: (res['versionCode'] as num?)?.toInt() ?? 1,
        versionName: res['versionName']?.toString() ?? '1.0.0',
      );
    } catch (_) {
      return (versionCode: 2, versionName: '1.1.0');
    }
  }

  static Future<void> openUrl(String url) async {
    try {
      await _method.invokeMethod('openUrl', {'url': url});
    } catch (_) {}
  }
}
