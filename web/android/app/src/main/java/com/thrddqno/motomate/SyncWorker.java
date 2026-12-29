package com.thrddqno.motomate;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

/**
 * Sends waiting changes while the app is closed. The app itself confirms them and fetches records when next opened;
 * resending is harmless because the server remembers what it applied.
 *
 * It reads the copy the app leaves in preferences and never opens the database: the app uses its own SQLite library,
 * and two of them on one file in one process can corrupt it.
 */
public class SyncWorker extends Worker {

    private static final String SENT = "sent";

    public SyncWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    static void schedule(Context context) {
        Constraints homeLikely = new Constraints.Builder().setRequiredNetworkType(NetworkType.UNMETERED).build();
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            "sync",
            ExistingPeriodicWorkPolicy.KEEP,
            new PeriodicWorkRequest.Builder(SyncWorker.class, 15, TimeUnit.MINUTES).setConstraints(homeLikely).build()
        );
    }

    @NonNull
    @Override
    public Result doWork() {
        // The file and key written by @capacitor/preferences in src/local/app.ts.
        String pending = getApplicationContext()
            .getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE)
            .getString("pendingSync", null);
        SharedPreferences own = getApplicationContext().getSharedPreferences("SyncWorker", Context.MODE_PRIVATE);
        if (pending == null || pending.equals(own.getString(SENT, null))) {
            return Result.success();
        }
        try {
            JSONObject request = new JSONObject(pending);
            int status = post(request.getString("url"), request.getString("token"), request.getString("body"));
            if (status == HttpURLConnection.HTTP_OK) {
                own.edit().putString(SENT, pending).apply();
            }
            Log.i("SyncWorker", "Server answered " + status);
        } catch (Exception e) {
            // Usually just away from home, or the server is off. The next period tries again.
            Log.i("SyncWorker", "Server not reachable: " + e.getClass().getSimpleName());
        }
        return Result.success();
    }

    private int post(String url, String token, String body) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(url + "/api/v1/sync").openConnection();
        try {
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(30000);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestMethod("POST");
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("Authorization", "Bearer " + token);
            connection.setDoOutput(true);
            try (OutputStream out = connection.getOutputStream()) {
                out.write(body.getBytes(StandardCharsets.UTF_8));
            }
            return connection.getResponseCode();
        } finally {
            connection.disconnect();
        }
    }
}
