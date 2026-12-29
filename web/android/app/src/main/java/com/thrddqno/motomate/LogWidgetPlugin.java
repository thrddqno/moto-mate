package com.thrddqno.motomate;

import android.content.Intent;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Connects the home screen widget with src/local/widget.ts. */
@CapacitorPlugin(name = "LogWidget")
public class LogWidgetPlugin extends Plugin {

    @PluginMethod
    public void setBikes(PluginCall call) {
        JSArray bikes = call.getArray("bikes");
        if (bikes == null) {
            call.reject("bikes is required");
            return;
        }
        LogWidget.sendBikes(getContext(), bikes);
        call.resolve();
    }

    /** Capacitor also calls this with the intent that started the app. */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (!LogWidget.LOG.equals(intent.getAction())) {
            return;
        }
        JSObject tap = new JSObject();
        tap.put("bike", intent.getStringExtra(LogWidget.BIKE));
        // Kept until the page has loaded and listens.
        notifyListeners("open", tap, true);
    }
}
