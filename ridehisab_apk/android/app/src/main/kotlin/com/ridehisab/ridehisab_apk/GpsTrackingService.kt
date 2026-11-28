package com.ridehisab.ridehisab_apk

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.IBinder
import androidx.core.content.ContextCompat
import java.util.Locale

class GpsTrackingService : Service(), LocationListener {

    companion object {
        const val ACTION_START = "com.ridehisab.GPS_START"
        const val ACTION_STOP = "com.ridehisab.GPS_STOP"
        private const val CHANNEL_ID = "ridehisab_gps_channel"
        private const val NOTIF_ID = 707

        @Volatile var isTracking = false
        @Volatile var totalMeters = 0.0
        @Volatile var startAtMs = 0L
        @Volatile var lastLocation: Location? = null

        fun start(context: Context) {
            val intent = Intent(context, GpsTrackingService::class.java).apply { action = ACTION_START }
            ContextCompat.startForegroundService(context, intent)
        }

        fun stop(context: Context) {
            val intent = Intent(context, GpsTrackingService::class.java).apply { action = ACTION_STOP }
            context.startService(intent)
        }
    }

    private var locationManager: LocationManager? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        locationManager = getSystemService(LOCATION_SERVICE) as LocationManager
        ensureChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> beginTracking()
            ACTION_STOP -> endTracking()
        }
        return START_STICKY
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val mgr = getSystemService(NotificationManager::class.java)
            val ch = NotificationChannel(CHANNEL_ID, "RideHisab GPS Tracker", NotificationManager.IMPORTANCE_LOW)
            mgr.createNotificationChannel(ch)
        }
    }

    private fun buildNotification(km: Double): Notification {
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        return builder
            .setContentTitle("RideHisab GPS Tracking")
            .setContentText(String.format(Locale.US, "Distance: %.2f km", km))
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setOngoing(true)
            .build()
    }

    private fun beginTracking() {
        isTracking = true
        totalMeters = 0.0
        startAtMs = System.currentTimeMillis()
        lastLocation = null
        startForeground(NOTIF_ID, buildNotification(0.0))

        val hasFine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val hasCoarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (!hasFine && !hasCoarse) return

        try {
            if (locationManager?.isProviderEnabled(LocationManager.GPS_PROVIDER) == true) {
                locationManager?.requestLocationUpdates(LocationManager.GPS_PROVIDER, 2000L, 4f, this)
            }
            if (locationManager?.isProviderEnabled(LocationManager.NETWORK_PROVIDER) == true) {
                locationManager?.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 4000L, 8f, this)
            }
        } catch (_: SecurityException) {
        }
    }

    private fun endTracking() {
        isTracking = false
        try {
            locationManager?.removeUpdates(this)
        } catch (_: Exception) {
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        stopSelf()
    }

    override fun onLocationChanged(location: Location) {
        if (!isTracking) return
        if (location.hasAccuracy() && location.accuracy > 45f) return
        val prev = lastLocation
        if (prev != null) {
            val delta = prev.distanceTo(location).toDouble()
            if (delta in 3.0..500.0) {
                totalMeters += delta
                val km = totalMeters / 1000.0
                val mgr = getSystemService(NotificationManager::class.java)
                mgr.notify(NOTIF_ID, buildNotification(km))
                MainActivity.notifyGpsProgress(km, startAtMs)
            }
        }
        lastLocation = location
    }

    override fun onDestroy() {
        try {
            locationManager?.removeUpdates(this)
        } catch (_: Exception) {
        }
        super.onDestroy()
    }
}
