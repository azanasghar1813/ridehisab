package com.ridehisab.ridehisab_apk

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.roundToInt

data class ParsedOffer(
    val fare: Int,
    val tripKm: Double,
    val pickupKm: Double,
    val durationMin: Int,
    val note: String,
    val netProfit: Double,
    val perKm: Double,
    val verdict: String,
    val isGood: Boolean,
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("fare", fare)
        put("trip_km", tripKm)
        put("pickup_km", pickupKm)
        put("duration_min", durationMin)
        put("note", note)
        put("net", netProfit)
        put("per_km", perKm)
        put("verdict", verdict)
        put("is_good", isGood)
    }
}

object RideHisabStore {
    private const val PREFS = "ridehisab_native_prefs"
    private const val KEY_PETROL = "petrol_price"
    private const val KEY_AVG = "bike_avg"
    private const val KEY_COMM = "commission_pct"
    private const val KEY_OVERLAY_ENABLED = "overlay_enabled"
    private const val KEY_PENDING_RIDES = "pending_saved_rides"
    private const val KEY_ACTIVE_SHIFT = "active_shift_start"
    private const val KEY_PENDING_SHIFTS = "pending_saved_shifts"

    fun setRates(context: Context, petrolPrice: Int, bikeAvg: Double, commissionPct: Double) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putInt(KEY_PETROL, petrolPrice)
            .putFloat(KEY_AVG, bikeAvg.toFloat())
            .putFloat(KEY_COMM, commissionPct.toFloat())
            .apply()
    }

    fun getPetrolPrice(context: Context): Int =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getInt(KEY_PETROL, 314)

    fun getBikeAvg(context: Context): Double =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getFloat(KEY_AVG, 50f).toDouble()

    fun getCommissionPct(context: Context): Double =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getFloat(KEY_COMM, 12f).toDouble()

    fun isOverlayEnabled(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_OVERLAY_ENABLED, true)

    fun setOverlayEnabled(context: Context, enabled: Boolean) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putBoolean(KEY_OVERLAY_ENABLED, enabled)
            .apply()
    }

    fun evaluateOffer(
        context: Context,
        fare: Int,
        tripKm: Double,
        pickupKm: Double,
        durationMin: Int,
        note: String,
    ): ParsedOffer {
        val petrol = getPetrolPrice(context)
        val avg = getBikeAvg(context).coerceAtLeast(1.0)
        val commPct = getCommissionPct(context)

        val fuelPerKm = petrol / avg
        val commission = (fare * commPct) / 100.0
        val fuel = (tripKm + pickupKm) * fuelPerKm
        val net = fare - commission - fuel
        val perKm = if (tripKm > 0) net / tripKm else 0.0

        val (verdict, isGood) = when {
            net <= 0 -> "Loss" to false
            perKm >= 22 -> "Good Ride" to true
            perKm >= 10 -> "Okay Ride" to true
            else -> "Weak Ride" to false
        }

        return ParsedOffer(
            fare = fare,
            tripKm = (tripKm * 10.0).roundToInt() / 10.0,
            pickupKm = (pickupKm * 10.0).roundToInt() / 10.0,
            durationMin = durationMin,
            note = note,
            netProfit = net,
            perKm = perKm,
            verdict = verdict,
            isGood = isGood,
        )
    }

    fun enqueueSavedOffer(context: Context, offer: ParsedOffer) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val arr = try {
            JSONArray(prefs.getString(KEY_PENDING_RIDES, "[]"))
        } catch (_: Exception) {
            JSONArray()
        }
        arr.put(offer.toJson())
        prefs.edit().putString(KEY_PENDING_RIDES, arr.toString()).apply()
    }

    fun consumePendingSavedRides(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_PENDING_RIDES, "[]") ?: "[]"
        prefs.edit().remove(KEY_PENDING_RIDES).apply()
        return raw
    }

    fun getActiveShiftStart(context: Context): Long? {
        val v = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong(KEY_ACTIVE_SHIFT, 0L)
        return if (v > 0L) v else null
    }

    fun setActiveShiftStart(context: Context, startAt: Long?) {
        val ed = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
        if (startAt == null) ed.remove(KEY_ACTIVE_SHIFT) else ed.putLong(KEY_ACTIVE_SHIFT, startAt)
        ed.apply()
    }

    fun enqueueCompletedShift(context: Context, startAt: Long, endAt: Long) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val arr = try {
            JSONArray(prefs.getString(KEY_PENDING_SHIFTS, "[]"))
        } catch (_: Exception) {
            JSONArray()
        }
        arr.put(JSONObject().apply {
            put("start_at", startAt)
            put("end_at", endAt)
        })
        prefs.edit().putString(KEY_PENDING_SHIFTS, arr.toString()).apply()
    }

    fun consumePendingShifts(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_PENDING_SHIFTS, "[]") ?: "[]"
        prefs.edit().remove(KEY_PENDING_SHIFTS).apply()
        return raw
    }
}
