package com.thrddqno.motomate;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.RelativeSizeSpan;
import android.view.View;
import android.widget.RemoteViews;
import java.util.LinkedHashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Shows what a bike needs next and opens the app to log fuel, a service or the odometer, for one bike or asking which.
 *
 * It and its settings run in their own process: closing the settings while the app is in the background crashes
 * WebView in the process they share. Preferences do not work across processes, so only this process may use them.
 */
public class LogWidget extends AppWidgetProvider {

    static final String LOG = "com.thrddqno.motomate.LOG";
    static final String BIKE = "bike";
    private static final String SET_BIKES = "com.thrddqno.motomate.SET_BIKES";
    private static final String BIKES = "bikes";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (SET_BIKES.equals(intent.getAction())) {
            saveBikes(context, intent.getStringExtra(BIKES));
        } else {
            super.onReceive(context, intent);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) {
            draw(context, manager, id);
        }
    }

    @Override
    public void onDeleted(Context context, int[] ids) {
        SharedPreferences.Editor edit = preferences(context).edit();
        for (int id : ids) {
            edit.remove(BIKE + id);
        }
        edit.apply();
    }

    /** The app sends its bikes here, because only the app may open the database (see SyncWorker). */
    static void sendBikes(Context context, JSONArray bikes) {
        context.sendBroadcast(new Intent(context, LogWidget.class).setAction(SET_BIKES).putExtra(BIKES, bikes.toString()));
    }

    private static void saveBikes(Context context, String bikes) {
        preferences(context).edit().putString(BIKES, bikes).apply();
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (int id : manager.getAppWidgetIds(new ComponentName(context, LogWidget.class))) {
            draw(context, manager, id);
        }
    }

    /** Bikes by ID, the most urgent first; see widgetBikes in src/local/widget.ts. */
    static Map<String, JSONObject> bikes(Context context) {
        Map<String, JSONObject> bikes = new LinkedHashMap<>();
        try {
            JSONArray saved = new JSONArray(preferences(context).getString(BIKES, "[]"));
            for (int i = 0; i < saved.length(); i++) {
                JSONObject bike = saved.getJSONObject(i);
                bikes.put(bike.getString("id"), bike);
            }
        } catch (JSONException e) {
            // Unreadable means no bikes to offer; the app writes the list again when next opened.
            bikes.clear();
        }
        return bikes;
    }

    /** The bike a widget is set to, or null to ask. */
    static String bikeOf(Context context, int widgetId) {
        return preferences(context).getString(BIKE + widgetId, null);
    }

    static void setBike(Context context, int widgetId, String bikeId) {
        preferences(context).edit().putString(BIKE + widgetId, bikeId).apply();
        draw(context, AppWidgetManager.getInstance(context), widgetId);
    }

    private static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("LogWidget", Context.MODE_PRIVATE);
    }

    private static void draw(Context context, AppWidgetManager manager, int widgetId) {
        String bikeId = bikeOf(context, widgetId);
        Map<String, JSONObject> bikes = bikes(context);
        JSONObject bike = bikeId != null ? bikes.get(bikeId) : bikes.isEmpty() ? null : bikes.values().iterator().next();
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.log_widget);
        String description = context.getString(R.string.widget_description);
        if (bike != null && bike.has("task")) {
            String task = bike.optString("task");
            String value = bike.optString("value");
            SpannableString due = new SpannableString(value + " " + bike.optString("unit"));
            due.setSpan(new RelativeSizeSpan(0.6f), value.length(), due.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            // A widget that asks covers every bike, so it names the one it is showing.
            views.setTextViewText(
                R.id.widget_task,
                bikeId == null && bikes.size() > 1 ? bike.optString("name") + " · " + task : task
            );
            views.setTextViewText(R.id.widget_due, due);
            views.setViewVisibility(R.id.widget_due, View.VISIBLE);
            description += ". " + bike.optString("name") + ", " + task + ", " + due;
        }
        views.setContentDescription(android.R.id.background, description);
        Intent open = new Intent(context, MainActivity.class)
            .setAction(LOG)
            .putExtra(BIKE, bikeId)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        views.setOnClickPendingIntent(
            android.R.id.background,
            PendingIntent.getActivity(
                context,
                widgetId,
                open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            )
        );
        manager.updateAppWidget(widgetId, views);
    }
}
