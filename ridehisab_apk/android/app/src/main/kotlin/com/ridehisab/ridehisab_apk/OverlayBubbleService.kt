package com.ridehisab.ridehisab_apk

import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.IBinder
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONArray
import kotlin.math.abs
import kotlin.math.roundToInt

class OverlayBubbleService : Service() {

    companion object {
        const val ACTION_SHOW_OFFERS = "com.ridehisab.SHOW_OFFERS"
        const val ACTION_SHOW_PANEL = "com.ridehisab.SHOW_PANEL"
        const val ACTION_TOGGLE_PANEL = "com.ridehisab.TOGGLE_PANEL"
        const val ACTION_HIDE = "com.ridehisab.HIDE_OVERLAY"
        const val EXTRA_OFFERS_JSON = "offers_json"

        fun showOffers(context: Context, offers: List<ParsedOffer>) {
            if (!Settings.canDrawOverlays(context)) return
            val arr = JSONArray()
            offers.forEach { arr.put(it.toJson()) }
            val intent = Intent(context, OverlayBubbleService::class.java).apply {
                action = ACTION_SHOW_OFFERS
                putExtra(EXTRA_OFFERS_JSON, arr.toString())
            }
            context.startService(intent)
        }

        fun showQuickPanel(context: Context) {
            if (!Settings.canDrawOverlays(context)) return
            val intent = Intent(context, OverlayBubbleService::class.java).apply {
                action = ACTION_SHOW_PANEL
            }
            context.startService(intent)
        }

        fun togglePanel(context: Context) {
            if (!Settings.canDrawOverlays(context)) return
            val intent = Intent(context, OverlayBubbleService::class.java).apply {
                action = ACTION_TOGGLE_PANEL
            }
            context.startService(intent)
        }

        fun hide(context: Context) {
            val intent = Intent(context, OverlayBubbleService::class.java).apply {
                action = ACTION_HIDE
            }
            context.startService(intent)
        }
    }

    private var windowManager: WindowManager? = null
    private var rootView: LinearLayout? = null
    private var layoutParams: WindowManager.LayoutParams? = null
    private var minimized = false
    private var currentOffers: List<ParsedOffer> = emptyList()

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_HIDE -> {
                removeOverlay()
                stopSelf()
            }
            ACTION_SHOW_PANEL -> {
                minimized = false
                if (Settings.canDrawOverlays(this)) renderOverlay()
            }
            ACTION_TOGGLE_PANEL -> {
                if (rootView == null) {
                    minimized = false
                    if (Settings.canDrawOverlays(this)) renderOverlay()
                } else {
                    minimized = !minimized
                    renderOverlay()
                }
            }
            ACTION_SHOW_OFFERS -> {
                val jsonStr = intent.getStringExtra(EXTRA_OFFERS_JSON) ?: "[]"
                currentOffers = parseOffersJson(jsonStr)
                if (Settings.canDrawOverlays(this)) renderOverlay()
            }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        removeOverlay()
        super.onDestroy()
    }

    private fun parseOffersJson(raw: String): List<ParsedOffer> {
        val list = mutableListOf<ParsedOffer>()
        try {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                list.add(
                    ParsedOffer(
                        fare = o.getInt("fare"),
                        tripKm = o.getDouble("trip_km"),
                        pickupKm = o.optDouble("pickup_km", 0.0),
                        durationMin = o.optInt("duration_min", 0),
                        note = o.optString("note", ""),
                        netProfit = o.getDouble("net"),
                        perKm = o.getDouble("per_km"),
                        verdict = o.getString("verdict"),
                        isGood = o.getBoolean("is_good"),
                    ),
                )
            }
        } catch (_: Exception) {
        }
        return list
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).roundToInt()

    private fun roundedBg(colorHex: String, radiusDp: Int, strokeHex: String? = null): GradientDrawable =
        GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = dp(radiusDp).toFloat()
            setColor(Color.parseColor(colorHex))
            if (strokeHex != null) {
                setStroke(dp(1), Color.parseColor(strokeHex))
            }
        }

    private fun attachDrag(view: View, onClick: (() -> Unit)? = null) {
        var initialX = 0
        var initialY = 0
        var touchX = 0f
        var touchY = 0f
        var moved = false
        val slop = dp(10)

        view.setOnTouchListener { _, event ->
            val lp = layoutParams ?: return@setOnTouchListener false
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = lp.x
                    initialY = lp.y
                    touchX = event.rawX
                    touchY = event.rawY
                    moved = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - touchX).roundToInt()
                    val dy = (event.rawY - touchY).roundToInt()
                    if (abs(dx) > slop || abs(dy) > slop) moved = true
                    lp.x = initialX - dx
                    lp.y = initialY + dy
                    windowManager?.updateViewLayout(rootView, lp)
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (!moved) onClick?.invoke()
                    true
                }
                else -> false
            }
        }
    }

    private fun removeOverlay() {
        rootView?.let {
            try {
                windowManager?.removeView(it)
            } catch (_: Exception) {
            }
        }
        rootView = null
    }

    private fun launchApp(actionExtra: String? = null) {
        val launch = packageManager.getLaunchIntentForPackage(packageName)?.apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            if (actionExtra != null) putExtra("quick_action", actionExtra)
        }
        if (launch != null) startActivity(launch)
        if (actionExtra != null) MainActivity.notifyQuickAction(actionExtra)
    }

    private fun renderOverlay() {
        if (rootView == null) {
            val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            } else {
                @Suppress("DEPRECATION")
                WindowManager.LayoutParams.TYPE_PHONE
            }
            layoutParams = WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT,
            ).apply {
                gravity = Gravity.TOP or Gravity.END
                x = dp(12)
                y = dp(90)
            }

            rootView = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
            }
            windowManager?.addView(rootView, layoutParams)
        }

        val container = rootView ?: return
        container.removeAllViews()

        val sorted = currentOffers.sortedByDescending { it.netProfit }
        val best = sorted.firstOrNull()

        if (minimized) {
            val pill = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(dp(12), dp(8), dp(12), dp(8))
                background = roundedBg(if (best == null || best.isGood) "#101613" else "#7F1D1D", 24, "#D9B88F")
            }
            val gpsTag = if (GpsTrackingService.isTracking) " · GPS" else ""
            val txt = TextView(this).apply {
                text = if (best != null) {
                    "RH ${if (best.netProfit >= 0) "+" else "-"}Rs ${abs(best.netProfit.roundToInt())}$gpsTag"
                } else {
                    "RideHisab$gpsTag"
                }
                setTextColor(Color.parseColor(if (best == null || best.isGood) "#B6F09C" else "#FCA5A5"))
                textSize = 13f
                setTypeface(null, Typeface.BOLD)
            }
            pill.addView(txt)
            attachDrag(pill) {
                minimized = false
                renderOverlay()
            }
            container.addView(pill)
            return
        }

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(12), dp(10), dp(12), dp(10))
            background = roundedBg("#101613", 18, "#D9B88F")
            elevation = dp(8).toFloat()
        }

        // Header bar (draggable)
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val title = TextView(this).apply {
            text = "RideHisab Quick Panel"
            setTextColor(Color.parseColor("#F5E8D5"))
            textSize = 12f
            setTypeface(null, Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        val minBtn = TextView(this).apply {
            text = " — "
            setTextColor(Color.parseColor("#D9B88F"))
            textSize = 14f
            setPadding(dp(6), dp(2), dp(6), dp(2))
            setOnClickListener {
                minimized = true
                renderOverlay()
            }
        }
        val closeBtn = TextView(this).apply {
            text = " ✕ "
            setTextColor(Color.parseColor("#FCA5A5"))
            textSize = 13f
            setPadding(dp(6), dp(2), dp(2), dp(2))
            setOnClickListener {
                removeOverlay()
                stopSelf()
            }
        }
        header.addView(title)
        header.addView(minBtn)
        header.addView(closeBtn)
        attachDrag(header)
        card.addView(header)

        // Row 1 Quick Actions: GPS + Shift
        val quickRow1 = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(dp(248), LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(8)
            }
        }

        val gpsActive = GpsTrackingService.isTracking
        val gpsBtn = TextView(this).apply {
            val kmStr = String.format("%.1f", GpsTrackingService.totalMeters / 1000.0)
            text = if (gpsActive) "■ GPS (${kmStr}km)" else "▶ Start GPS"
            setTextColor(Color.WHITE)
            textSize = 11f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
            setPadding(dp(8), dp(7), dp(8), dp(7))
            background = roundedBg(if (gpsActive) "#DC2626" else "#3F6212", 10)
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                rightMargin = dp(5)
            }
            setOnClickListener {
                if (GpsTrackingService.isTracking) {
                    GpsTrackingService.stop(this@OverlayBubbleService)
                } else {
                    GpsTrackingService.start(this@OverlayBubbleService)
                }
                renderOverlay()
            }
        }

        val shiftStart = RideHisabStore.getActiveShiftStart(this)
        val shiftBtn = TextView(this).apply {
            text = if (shiftStart != null) "■ End Shift" else "▶ Start Shift"
            setTextColor(Color.WHITE)
            textSize = 11f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
            setPadding(dp(8), dp(7), dp(8), dp(7))
            background = roundedBg(if (shiftStart != null) "#B45309" else "#1F2922", 10, "#4B5563")
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            setOnClickListener {
                val cur = RideHisabStore.getActiveShiftStart(this@OverlayBubbleService)
                if (cur != null) {
                    RideHisabStore.enqueueCompletedShift(this@OverlayBubbleService, cur, System.currentTimeMillis())
                    RideHisabStore.setActiveShiftStart(this@OverlayBubbleService, null)
                } else {
                    RideHisabStore.setActiveShiftStart(this@OverlayBubbleService, System.currentTimeMillis())
                }
                MainActivity.notifyShiftUpdated()
                renderOverlay()
            }
        }

        quickRow1.addView(gpsBtn)
        quickRow1.addView(shiftBtn)
        card.addView(quickRow1)

        // Row 2 Quick Actions: + Ride, Check, Open App
        val quickRow2 = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(dp(248), LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                topMargin = dp(6)
            }
        }

        fun quickChip(label: String, bgHex: String, textHex: String, action: String?, marginRight: Int = 0): TextView =
            TextView(this).apply {
                text = label
                setTextColor(Color.parseColor(textHex))
                textSize = 11f
                setTypeface(null, Typeface.BOLD)
                gravity = Gravity.CENTER
                setPadding(dp(6), dp(7), dp(6), dp(7))
                background = roundedBg(bgHex, 10)
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                    if (marginRight > 0) rightMargin = dp(marginRight)
                }
                setOnClickListener { launchApp(action) }
            }

        quickRow2.addView(quickChip("+ Ride", "#65A30D", "#FFFFFF", "add_ride", 5))
        quickRow2.addView(quickChip("Check", "#F5E8D5", "#1F1812", "check_ride", 5))
        quickRow2.addView(quickChip("Open App", "#232D27", "#F5E8D5", null, 0))
        card.addView(quickRow2)

        if (sorted.isEmpty()) {
            val hint = TextView(this).apply {
                text = "Open inDrive — live offer profit will appear here automatically."
                setTextColor(Color.parseColor("#9DB09F"))
                textSize = 11f
                layoutParams = LinearLayout.LayoutParams(dp(248), LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                    topMargin = dp(8)
                }
            }
            card.addView(hint)
        } else {
            // Show up to 3 real detected offers with profit & 1-tap Save
            sorted.take(3).forEachIndexed { idx, offer ->
                val row = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    setPadding(dp(10), dp(8), dp(10), dp(8))
                    background = roundedBg(if (idx == 0) "#1F2922" else "#171E1A", 12, if (idx == 0 && offer.isGood) "#65A30D" else null)
                    layoutParams = LinearLayout.LayoutParams(dp(248), LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                        topMargin = dp(6)
                    }
                }

                val topRow = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                }

                val profitTxt = TextView(this).apply {
                    val sign = if (offer.netProfit < 0) "−" else "+"
                    text = "${sign}Rs ${abs(offer.netProfit.roundToInt())}  (${offer.verdict})"
                    setTextColor(Color.parseColor(if (offer.isGood) "#B6F09C" else "#F87171"))
                    textSize = 14f
                    setTypeface(null, Typeface.BOLD)
                    layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                }

                val saveBtn = TextView(this).apply {
                    text = "Save"
                    setTextColor(Color.WHITE)
                    textSize = 11f
                    setTypeface(null, Typeface.BOLD)
                    setPadding(dp(9), dp(4), dp(9), dp(4))
                    background = roundedBg("#65A30D", 8)
                    setOnClickListener { v ->
                        RideHisabStore.enqueueSavedOffer(this@OverlayBubbleService, offer)
                        (v as TextView).text = "Saved ✓"
                        v.background = roundedBg("#3F6212", 8)
                        MainActivity.notifyOverlayRideSaved(offer)
                    }
                }

                topRow.addView(profitTxt)
                topRow.addView(saveBtn)
                row.addView(topRow)

                val subTxt = TextView(this).apply {
                    val pickupPart = if (offer.pickupKm > 0) " + ${offer.pickupKm} pickup" else ""
                    text = "Fare Rs ${offer.fare} · ${offer.tripKm} km$pickupPart · Rs ${offer.perKm.roundToInt()}/km"
                    setTextColor(Color.parseColor("#CBD5CC"))
                    textSize = 11f
                    setPadding(0, dp(3), 0, 0)
                }
                row.addView(subTxt)
                card.addView(row)
            }
        }

        container.addView(card)
    }
}
