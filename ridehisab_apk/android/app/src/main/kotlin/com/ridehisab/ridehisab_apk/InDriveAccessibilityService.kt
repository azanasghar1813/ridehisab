package com.ridehisab.ridehisab_apk

import android.accessibilityservice.AccessibilityButtonController
import android.accessibilityservice.AccessibilityService
import android.os.Build
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

class InDriveAccessibilityService : AccessibilityService() {

    private var lastSignature: String = ""
    private var lastParsedAt: Long = 0

    override fun onServiceConnected() {
        super.onServiceConnected()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            accessibilityButtonController.registerAccessibilityButtonCallback(
                object : AccessibilityButtonController.AccessibilityButtonCallback() {
                    override fun onClicked(controller: AccessibilityButtonController?) {
                        OverlayBubbleService.togglePanel(this@InDriveAccessibilityService)
                    }
                },
            )
        }
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val pkg = event?.packageName?.toString()?.lowercase() ?: return
        if (pkg == packageName.lowercase()) return
        if (!pkg.contains("indriv") && !pkg.contains("sinet")) return
        if (!RideHisabStore.isOverlayEnabled(this)) return

        val now = System.currentTimeMillis()
        if (now - lastParsedAt < 450) return

        val root = rootInActiveWindow ?: return
        val offers = extractOffersFromTree(root)
        if (offers.isEmpty()) return

        val sig = offers.joinToString("|") { "${it.fare}_${it.tripKm}_${it.pickupKm}" }
        if (sig == lastSignature && now - lastParsedAt < 4000) return

        lastSignature = sig
        lastParsedAt = now
        OverlayBubbleService.showOffers(this, offers)
        MainActivity.notifyOffersDetected(offers)
    }

    override fun onInterrupt() {
        // No-op
    }

    private fun extractOffersFromTree(root: AccessibilityNodeInfo): List<ParsedOffer> {
        val blocks = mutableListOf<String>()
        collectCardTexts(root, blocks, 0)

        val fareRegex = Regex("""(?:PKR|Rs\.?|₨)\s*([0-9][0-9,]{1,5})|([0-9][0-9,]{1,5})\s*(?:PKR|Rs\.?|₨)""", RegexOption.IGNORE_CASE)
        val distRegex = Regex("""(\d+(?:[.,]\d+)?)\s*(km|m)\b""", RegexOption.IGNORE_CASE)
        val minRegex = Regex("""(\d+)\s*(?:min|mins|mints)\b""", RegexOption.IGNORE_CASE)

        val found = mutableListOf<ParsedOffer>()
        val seenKeys = mutableSetOf<String>()

        for (block in blocks) {
            val fareMatch = fareRegex.find(block) ?: continue
            val rawFare = (fareMatch.groupValues[1].ifEmpty { fareMatch.groupValues[2] }).replace(",", "")
            val fare = rawFare.toIntOrNull() ?: continue
            if (fare < 30 || fare > 50000) continue

            val distances = distRegex.findAll(block).mapNotNull { m ->
                val num = m.groupValues[1].replace(",", ".").toDoubleOrNull() ?: return@mapNotNull null
                val unit = m.groupValues[2].lowercase()
                if (unit == "m") num / 1000.0 else num
            }.filter { it in 0.05..200.0 }.toList()

            if (distances.isEmpty()) continue

            val pickupKm: Double
            val tripKm: Double
            if (distances.size >= 2) {
                pickupKm = distances[0]
                tripKm = distances[1]
            } else {
                pickupKm = 0.0
                tripKm = distances[0]
            }

            val mins = minRegex.find(block)?.groupValues?.get(1)?.toIntOrNull() ?: 0
            val key = "${fare}_${tripKm}_${pickupKm}"
            if (!seenKeys.add(key)) continue

            found.add(
                RideHisabStore.evaluateOffer(
                    context = this,
                    fare = fare,
                    tripKm = tripKm,
                    pickupKm = pickupKm,
                    durationMin = mins,
                    note = "inDrive auto-read",
                ),
            )
        }
        return found
    }

    private fun collectCardTexts(node: AccessibilityNodeInfo?, out: MutableList<String>, depth: Int) {
        if (node == null || depth > 14) return
        val sb = StringBuilder()
        gatherText(node, sb, 0)
        val text = sb.toString().trim()
        if (text.length in 10..260 && (text.contains("km", ignoreCase = true) || text.contains(" m", ignoreCase = true))) {
            out.add(text)
        }
        for (i in 0 until node.childCount) {
            collectCardTexts(node.getChild(i), out, depth + 1)
        }
    }

    private fun gatherText(node: AccessibilityNodeInfo?, sb: StringBuilder, depth: Int) {
        if (node == null || depth > 5) return
        val t = node.text?.toString()?.trim()
        if (!t.isNullOrEmpty()) {
            sb.append(t).append(' ')
        }
        for (i in 0 until node.childCount) {
            gatherText(node.getChild(i), sb, depth + 1)
        }
    }
}
