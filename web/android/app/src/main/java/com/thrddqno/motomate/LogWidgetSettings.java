package com.thrddqno.motomate;

import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.json.JSONObject;

/** Picks a widget's bike, when it is added and whenever it is reconfigured from the home screen. */
public class LogWidgetSettings extends AppCompatActivity {

    private AlertDialog dialog;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        int widgetId = getIntent().getIntExtra(
            AppWidgetManager.EXTRA_APPWIDGET_ID,
            AppWidgetManager.INVALID_APPWIDGET_ID
        );
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }
        // Leaving without a choice cancels adding the widget.
        setResult(RESULT_CANCELED);

        Map<String, JSONObject> bikes = LogWidget.bikes(this);
        List<String> ids = new ArrayList<>(bikes.keySet());
        List<String> labels = new ArrayList<>();
        for (JSONObject bike : bikes.values()) {
            labels.add(bike.optString("name"));
        }
        ids.add(0, null);
        labels.add(0, getString(R.string.widget_ask));
        dialog = new AlertDialog.Builder(this)
            .setTitle(bikes.isEmpty() ? R.string.widget_no_bikes : R.string.widget_settings)
            .setSingleChoiceItems(
                labels.toArray(new String[0]),
                Math.max(0, ids.indexOf(LogWidget.bikeOf(this, widgetId))),
                (d, choice) -> {
                    LogWidget.setBike(this, widgetId, ids.get(choice));
                    setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId));
                    finish();
                }
            )
            .setNegativeButton(android.R.string.cancel, (d, which) -> finish())
            .setOnCancelListener((d) -> finish())
            .show();
    }

    @Override
    protected void onDestroy() {
        if (dialog != null) {
            dialog.dismiss();
        }
        super.onDestroy();
    }
}
