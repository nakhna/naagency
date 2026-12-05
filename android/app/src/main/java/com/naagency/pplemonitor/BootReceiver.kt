// PPLE Monitor Android — Version 1
package com.naagency.pplemonitor

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Phone restart ya app update ke baad alert service apne aap chalu */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            AlertService.start(context)
        }
    }
}
