package com.samidia.player

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED || action == "android.intent.action.QUICKBOOT_POWERON") {
            val prefs = context.getSharedPreferences("SAmidiaPrefs", Context.MODE_PRIVATE)
            val hasConfig = !prefs.getString("serverUrl", "").isNullOrEmpty() &&
                !prefs.getString("tvId", "").isNullOrEmpty()

            val targetClass = if (hasConfig) PlayerActivity::class.java else SetupActivity::class.java
            val launchIntent = Intent(context, targetClass).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            try {
                context.startActivity(launchIntent)
            } catch (_: Exception) {
                // Em Android 10+ com restrição de início em segundo plano, o sistema pode bloquear sem permissão SYSTEM_ALERT_WINDOW.
            }
        }
    }
}
