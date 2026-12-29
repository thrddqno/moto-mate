package com.thrddqno.motomate;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(LogWidgetPlugin.class);
        // Returning to the app must not repeat the widget tap that first started it.
        if (savedInstanceState != null || (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) {
            setIntent(new Intent(Intent.ACTION_MAIN));
        }
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        SyncWorker.schedule(this);
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    goBack();
                }
            }
        );
    }

    /** Closes a sheet or goes up a page, as src/local/back.ts decides; otherwise leaves the app. */
    private void goBack() {
        getBridge()
            .getWebView()
            .evaluateJavascript("!!window.phoneBack && window.phoneBack()", (handled) -> {
                if (!"true".equals(handled)) {
                    moveTaskToBack(true);
                }
            });
    }
}
