package com.target.study;

import android.app.PendingIntent;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

@CapacitorPlugin(name = "TargetUpdater")
public class TargetUpdaterPlugin extends Plugin {
    private static final int MAX_DOWNLOAD_ATTEMPTS = 10;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void installFromUrl(PluginCall call) {
        String url = call.getString("url");
        String expected = call.getString("sha256");
        boolean trustedReleaseUrl = url != null && url.matches(
                "^https://github\\.com/som76377-alt/Target/releases/download/target-build-[0-9]+/Target-[0-9]+-[0-9a-fA-F]{7}\\.zip$");
        if (!trustedReleaseUrl || expected == null || !expected.matches("(?i)[0-9a-f]{64}")) {
            call.reject("The update download details are invalid.");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName()));
            getActivity().startActivity(settings);
            JSObject result = new JSObject();
            result.put("status", "permission-required");
            call.resolve(result);
            return;
        }
        worker.execute(() -> downloadAndLaunch(call, url, expected.toLowerCase(Locale.ROOT)));
    }

    @PluginMethod
    public void getInstalledVersionCode(PluginCall call) {
        try {
            android.content.pm.PackageInfo installed = getContext().getPackageManager()
                    .getPackageInfo(getContext().getPackageName(), 0);
            long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? installed.getLongVersionCode() : installed.versionCode;
            JSObject result = new JSObject();
            result.put("versionCode", versionCode);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not read the installed Target version.", error);
        }
    }

    @PluginMethod
    public void getLastInstallResult(PluginCall call) {
        SharedPreferences preferences = getContext().getSharedPreferences(
                TargetInstallStatusReceiver.PREFERENCES, android.content.Context.MODE_PRIVATE);
        boolean available = preferences.getBoolean("available", false);
        JSObject result = new JSObject();
        result.put("available", available);
        if (available) {
            result.put("status", preferences.getInt("status", PackageInstaller.STATUS_FAILURE));
            result.put("message", preferences.getString("message", "Android did not provide an installation message."));
            result.put("timestamp", preferences.getLong("timestamp", 0L));
            preferences.edit().remove("available").remove("status").remove("message").remove("timestamp").apply();
        }
        call.resolve(result);
    }

    private void downloadAndLaunch(PluginCall call, String url, String expected) {
        File cache = getContext().getCacheDir();
        File zip = new File(cache, "target-update.zip");
        File partial = new File(cache, "target-update.zip.part");
        File apk = new File(cache, "target-update.apk");
        HttpURLConnection connection = null;
        try {
            downloadVerifiedPackage(url, expected, partial, zip);
            extractApk(zip, apk);
            validateUpdateApk(apk);

            stageApkForInstall(apk);
            JSObject result = new JSObject();
            result.put("status", "installer-opened");
            call.resolve(result);
        } catch (Exception error) {
            call.reject(error.getMessage() == null ? "Update download failed." : error.getMessage(), error);
        } finally {
            if (connection != null) connection.disconnect();
            partial.delete();
            zip.delete();
            apk.delete();
        }
    }

    /**
     * A weak or temporarily absent connection is not treated as an immediate failure.
     * Each retry starts a fresh, clean transfer; only a complete archive with the
     * published SHA-256 is promoted to the installer input file.
     */
    private void downloadVerifiedPackage(String url, String expected, File partial, File zip) throws Exception {
        Exception lastError = null;
        long[] delaysMs = {3000L, 6000L, 12000L, 20000L, 30000L, 45000L, 60000L, 60000L, 60000L};
        for (int attempt = 0; attempt < MAX_DOWNLOAD_ATTEMPTS; attempt++) {
            HttpURLConnection connection = null;
            partial.delete();
            try {
                connection = (HttpURLConnection) new URL(url).openConnection();
                connection.setConnectTimeout(30000);
                connection.setReadTimeout(120000);
                connection.setInstanceFollowRedirects(true);
                connection.setUseCaches(false);
                connection.setRequestProperty("Accept", "application/octet-stream");
                connection.connect();
                int status = connection.getResponseCode();
                if (status == 408 || status == 429 || status >= 500) {
                    throw new IOException("GitHub download temporarily unavailable (HTTP " + status + ").");
                }
                if (status != HttpURLConnection.HTTP_OK) {
                    throw new Exception("GitHub rejected the update download (HTTP " + status + ").");
                }

                long expectedLength = connection.getContentLengthLong();
                long received = 0;
                try (InputStream in = connection.getInputStream();
                     FileOutputStream out = new FileOutputStream(partial, false)) {
                    byte[] buffer = new byte[64 * 1024];
                    int count;
                    while ((count = in.read(buffer)) != -1) {
                        out.write(buffer, 0, count);
                        received += count;
                    }
                    out.flush();
                    out.getFD().sync();
                }
                if (received < 1 || (expectedLength >= 0 && received != expectedLength)) {
                    throw new IOException("The update download was incomplete (" + received + " of " + expectedLength + " bytes).");
                }
                if (!expected.equals(sha256(partial))) {
                    throw new IOException("The downloaded update did not pass its SHA-256 check; retrying the transfer.");
                }
                if (zip.exists() && !zip.delete()) throw new IOException("Could not replace the cached update package.");
                if (!partial.renameTo(zip)) throw new IOException("Could not finalize the verified update package.");
                return;
            } catch (Exception error) {
                lastError = error;
                partial.delete();
                if (!(error instanceof IOException) || attempt == MAX_DOWNLOAD_ATTEMPTS - 1) break;
                try {
                    Thread.sleep(delaysMs[attempt]);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    throw new IOException("Update download was interrupted.", interrupted);
                }
            } finally {
                if (connection != null) connection.disconnect();
            }
        }
        throw new IOException("Could not download a complete verified update after " +
                MAX_DOWNLOAD_ATTEMPTS + " attempts. Check your internet connection and tap retry. " +
                (lastError == null ? "" : lastError.getMessage()), lastError);
    }

    /**
     * Stage the verified APK through the modern PackageInstaller session API.
     * Android receives a complete APK copy and reports a final status to our
     * explicit receiver after the user approves or rejects the install.
     */
    private void stageApkForInstall(File apk) throws Exception {
        PackageInstaller installer = getContext().getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
                PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(getContext().getPackageName());
        params.setSize(apk.length());

        int sessionId = installer.createSession(params);
        try (PackageInstaller.Session session = installer.openSession(sessionId)) {
            try (InputStream input = new FileInputStream(apk);
                 OutputStream output = session.openWrite("base.apk", 0, apk.length())) {
                byte[] buffer = new byte[64 * 1024];
                int count;
                while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
                session.fsync(output);
            }

            Intent statusIntent = new Intent(getContext(), TargetInstallStatusReceiver.class);
            statusIntent.setAction(TargetInstallStatusReceiver.ACTION_SESSION_STATUS);
            int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) pendingFlags |= PendingIntent.FLAG_MUTABLE;
            PendingIntent statusPendingIntent = PendingIntent.getBroadcast(
                    getContext(), sessionId, statusIntent, pendingFlags);
            session.commit(statusPendingIntent.getIntentSender());
        } catch (Exception error) {
            try { installer.abandonSession(sessionId); } catch (Exception ignored) { }
            throw error;
        }
    }

    private void extractApk(File zip, File apk) throws Exception {
        File nextApk = new File(apk.getParentFile(), "target-update.apk.part");
        nextApk.delete();
        boolean found = false;
        try (ZipInputStream input = new ZipInputStream(new FileInputStream(zip))) {
            ZipEntry entry;
            while ((entry = input.getNextEntry()) != null) {
                if (!entry.isDirectory() && entry.getName().matches("(?i)(?:.*/)?app-debug\\.apk")) {
                    try (FileOutputStream out = new FileOutputStream(nextApk, false)) {
                        byte[] buffer = new byte[64 * 1024];
                        int count;
                        while ((count = input.read(buffer)) != -1) out.write(buffer, 0, count);
                        out.flush();
                        out.getFD().sync();
                    }
                    found = true;
                    break;
                }
            }
        }
        if (!found || nextApk.length() < 100000) {
            nextApk.delete();
            throw new Exception("The downloaded GitHub artifact did not contain a complete APK.");
        }
        if (apk.exists() && !apk.delete()) {
            nextApk.delete();
            throw new Exception("Could not replace the cached APK.");
        }
        if (!nextApk.renameTo(apk)) {
            nextApk.delete();
            throw new Exception("Could not finalize the downloaded APK.");
        }
    }

    private void validateUpdateApk(File apk) throws Exception {
        PackageManager manager = getContext().getPackageManager();
        final int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo candidate = manager.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
        if (candidate == null || candidate.packageName == null) {
            throw new Exception("Android could not parse the downloaded APK. The update was not opened.");
        }
        if (!getContext().getPackageName().equals(candidate.packageName)) {
            throw new Exception("The downloaded APK is for a different app and cannot update Target.");
        }

        PackageInfo installed = manager.getPackageInfo(getContext().getPackageName(), flags);
        long candidateVersion = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? candidate.getLongVersionCode() : candidate.versionCode;
        long installedVersion = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? installed.getLongVersionCode() : installed.versionCode;
        if (candidateVersion <= installedVersion) {
            throw new Exception("This update is not newer than the installed app. Candidate Android version code: " +
                    candidateVersion + "; installed Android version code: " + installedVersion +
                    ". A valid update must have a higher version code.");
        }
        Set<String> candidateSigners = signerFingerprints(candidate);
        Set<String> installedSigners = signerFingerprints(installed);
        if (candidateSigners.isEmpty() || installedSigners.isEmpty()) {
            throw new Exception("Android could not verify the APK signing certificate. The update was not opened.");
        }
        if (!candidateSigners.equals(installedSigners)) {
            throw new Exception("Android cannot update this installation because its signing certificate differs. " +
                    "Installed signer SHA-256: " + installedSigners + "; update signer SHA-256: " +
                    candidateSigners + ". Android requires the same signing identity for an in-place update. " +
                    "Back up Target data before performing the one-time signing-key migration.");
        }
    }

    private Set<String> signerFingerprints(PackageInfo info) throws Exception {
        Signature[] signatures;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            if (info.signingInfo == null) return new TreeSet<>();
            signatures = info.signingInfo.getApkContentsSigners();
        } else {
            signatures = info.signatures;
        }
        Set<String> result = new TreeSet<>();
        if (signatures == null) return result;
        for (Signature signature : signatures) {
            if (signature != null) result.add(sha256(signature.toByteArray()));
        }
        return result;
    }

    private String sha256(byte[] value) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        byte[] hash = digest.digest(value);
        StringBuilder result = new StringBuilder();
        for (byte b : hash) result.append(String.format(Locale.ROOT, "%02x", b));
        return result.toString();
    }

    private String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream input = new FileInputStream(file)) {
            byte[] buffer = new byte[64 * 1024];
            int count;
            while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count);
        }
        StringBuilder value = new StringBuilder();
        for (byte b : digest.digest()) value.append(String.format(Locale.ROOT, "%02x", b));
        return value.toString();
    }
}
