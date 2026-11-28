package com.ridehisab.ridehisab_apk

import android.Manifest
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.TextUtils
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodChannel
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.roundToInt

class MainActivity : FlutterActivity() {

    companion object {
        private const val METHOD_CHANNEL = "com.ridehisab.ridehisab_apk/native"
        private const val EVENT_CHANNEL = "com.ridehisab.ridehisab_apk/events"
        private val mainHandler = Handler(Looper.getMainLooper())
        @Volatile private var eventSink: EventChannel.EventSink? = null

        fun notifyOffersDetected(offers: List<ParsedOffer>) {
            val arr = JSONArray()
            offers.forEach { arr.put(it.toJson()) }
            val payload = JSONObject().apply {
                put("type", "offers")
                put("offers", arr)
            }.toString()
            mainHandler.post { eventSink?.success(payload) }
        }

        fun notifyOverlayRideSaved(offer: ParsedOffer) {
            val payload = JSONObject().apply {
                put("type", "overlay_saved")
                put("offer", offer.toJson())
            }.toString()
            mainHandler.post { eventSink?.success(payload) }
        }

        fun notifyGpsProgress(km: Double, startAtMs: Long) {
            val payload = JSONObject().apply {
                put("type", "gps")
                put("km", (km * 100.0).roundToInt() / 100.0)
                put("start_at", startAtMs)
            }.toString()
            mainHandler.post { eventSink?.success(payload) }
        }

        fun notifyQuickAction(action: String) {
            val payload = JSONObject().apply {
                put("type", "quick_action")
                put("action", action)
            }.toString()
            mainHandler.post { eventSink?.success(payload) }
        }

        fun notifyShiftUpdated() {
            val payload = JSONObject().apply {
                put("type", "shift_updated")
            }.toString()
            mainHandler.post { eventSink?.success(payload) }
        }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)

        EventChannel(flutterEngine.dartExecutor.binaryMessenger, EVENT_CHANNEL)
            .setStreamHandler(object : EventChannel.StreamHandler {
                override fun onListen(arguments: Any?, events: EventChannel.EventSink?) {
                    eventSink = events
                }

                override fun onCancel(arguments: Any?) {
                    eventSink = null
                }
            })

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, METHOD_CHANNEL)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "getPermissionsStatus" -> {
                        result.success(
                            mapOf(
                                "accessibility" to isAccessibilityEnabled(),
                                "overlay" to Settings.canDrawOverlays(this),
                                "location" to hasLocationPermission(),
                                "overlayEnabled" to RideHisabStore.isOverlayEnabled(this),
                            ),
                        )
                    }
                    "openAccessibilitySettings" -> {
                        startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
                        result.success(true)
                    }
                    "openOverlaySettings" -> {
                        val intent = Intent(
                            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                            Uri.parse("package:$packageName"),
                        )
                        startActivity(intent)
                        result.success(true)
                    }
                    "requestLocationPermission" -> {
                        val perms = mutableListOf(
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION,
                        )
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            perms.add(Manifest.permission.POST_NOTIFICATIONS)
                        }
                        ActivityCompat.requestPermissions(this, perms.toTypedArray(), 901)
                        result.success(true)
                    }
                    "syncSettingsToNative" -> {
                        val petrol = call.argument<Int>("petrolPrice") ?: 314
                        val avg = call.argument<Double>("bikeAvg") ?: 50.0
                        val comm = call.argument<Double>("commissionPct") ?: 12.0
                        RideHisabStore.setRates(this, petrol, avg, comm)
                        result.success(true)
                    }
                    "setOverlayEnabled" -> {
                        val enabled = call.argument<Boolean>("enabled") ?: true
                        RideHisabStore.setOverlayEnabled(this, enabled)
                        if (!enabled) OverlayBubbleService.hide(this)
                        result.success(true)
                    }
                    "showQuickPanel" -> {
                        if (!Settings.canDrawOverlays(this)) {
                            result.error("NO_OVERLAY_PERMISSION", "Overlay permission not granted", null)
                        } else {
                            OverlayBubbleService.showQuickPanel(this)
                            result.success(true)
                        }
                    }
                    "consumePendingShifts" -> {
                        result.success(RideHisabStore.consumePendingShifts(this))
                    }
                    "getNativeShiftStart" -> {
                        result.success(RideHisabStore.getActiveShiftStart(this))
                    }
                    "setNativeShiftStart" -> {
                        val ts = call.argument<Number>("startAt")?.toLong()
                        RideHisabStore.setActiveShiftStart(this, ts)
                        result.success(true)
                    }
                    "hideOverlay" -> {
                        OverlayBubbleService.hide(this)
                        result.success(true)
                    }
                    "consumePendingSavedRides" -> {
                        result.success(RideHisabStore.consumePendingSavedRides(this))
                    }
                    "startGpsTracking" -> {
                        GpsTrackingService.start(this)
                        result.success(true)
                    }
                    "stopGpsTracking" -> {
                        val km = (GpsTrackingService.totalMeters / 10.0).roundToInt() / 100.0
                        val startAt = GpsTrackingService.startAtMs
                        val endAt = System.currentTimeMillis()
                        val mins = if (startAt > 0) ((endAt - startAt) / 60000L).toInt().coerceAtLeast(1) else 0
                        GpsTrackingService.stop(this)
                        result.success(
                            mapOf(
                                "km" to km,
                                "durationMin" to mins,
                                "startAt" to startAt,
                                "endAt" to endAt,
                            ),
                        )
                    }
                    "getGpsStatus" -> {
                        result.success(
                            mapOf(
                                "isTracking" to GpsTrackingService.isTracking,
                                "km" to ((GpsTrackingService.totalMeters / 10.0).roundToInt() / 100.0),
                                "startAt" to GpsTrackingService.startAtMs,
                            ),
                        )
                    }
                    "getAppVersion" -> {
                        val pInfo = packageManager.getPackageInfo(packageName, 0)
                        val code = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                            pInfo.longVersionCode.toInt()
                        } else {
                            @Suppress("DEPRECATION")
                            pInfo.versionCode
                        }
                        result.success(
                            mapOf(
                                "versionCode" to code,
                                "versionName" to (pInfo.versionName ?: "1.0.0"),
                            ),
                        )
                    }
                    "openUrl" -> {
                        val url = call.argument<String>("url") ?: ""
                        if (url.isNotEmpty()) {
                            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                        }
                        result.success(true)
                    }
                    else -> result.notImplemented()
                }
            }
    }

    private fun hasLocationPermission(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    private fun isAccessibilityEnabled(): Boolean {
        val expected = ComponentName(this, InDriveAccessibilityService::class.java).flattenToString()
        val enabled = Settings.Secure.getString(contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
        val splitter = TextUtils.SimpleStringSplitter(':')
        splitter.setString(enabled)
        while (splitter.hasNext()) {
            if (splitter.next().equals(expected, ignoreCase = true)) return true
        }
        return false
    }
}
