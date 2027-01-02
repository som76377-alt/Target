package com.target.study;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.os.Build;

/** Handles installer results and clears stale success state after package replacement. */
public final class TargetInstallStatusReceiver extends BroadcastReceiver {
    public static final String ACTION_SESSION_STATUS = "com.target.study.UPDATE_SESSION_STATUS";
    public static final String ACTION_INSTALL_RESULT = "com.target.study.UPDATE_INSTALL_RESULT";
    public static final String PREFERENCES = "target_update_install_result";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) {
            context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE).edit().clear().apply();
            return;
        }

        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirmation;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                confirmation = intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class);
            } else {
                confirmation = (Intent) intent.getParcelableExtra(Intent.EXTRA_INTENT);
            }
            if (confirmation != null) {
                confirmation.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try {
                    context.startActivity(confirmation);
                } catch (Exception error) {
                    saveResult(context, PackageInstaller.STATUS_FAILURE,
                            "Android could not open its installation confirmation screen: " + error.getMessage());
                }
            } else {
                saveResult(context, PackageInstaller.STATUS_FAILURE,
                        "Android requested confirmation but did not provide an installation screen.");
            }
            return;
        }

        String message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
        if (message == null || message.trim().isEmpty()) {
            message = status == PackageInstaller.STATUS_SUCCESS
                    ? "Android installed the update successfully."
                    : "Android PackageInstaller returned status " + status + ".";
        }
        saveResult(context, status, message);
    }

    private void saveResult(Context context, int status, String message) {
        SharedPreferences preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE);
        preferences.edit()
                .putBoolean("available", true)
                .putInt("status", status)
                .putString("message", message)
                .putLong("timestamp", System.currentTimeMillis())
                .apply();

        Intent result = new Intent(ACTION_INSTALL_RESULT);
        result.setPackage(context.getPackageName());
        result.putExtra("status", status);
        result.putExtra("message", message);
        context.sendBroadcast(result);
    }
}
