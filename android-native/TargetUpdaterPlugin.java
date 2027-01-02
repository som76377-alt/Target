package com.target.study;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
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
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void installFromUrl(PluginCall call) {
        String url = call.getString("url");
        String expected = call.getString("sha256");
        if (url == null || !url.equals("https://github.com/som76377-alt/Target/releases/download/target-latest/Target-latest.zip") ||
                expected == null || !expected.matches("(?i)[0-9a-f]{64}")) {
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

    private void downloadAndLaunch(PluginCall call, String url, String expected) {
        File zip = new File(getContext().getCacheDir(), "target-update.zip");
        File apk = new File(getContext().getCacheDir(), "target-update.apk");
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setConnectTimeout(20000);
            connection.setReadTimeout(60000);
            connection.setInstanceFollowRedirects(true);
            connection.setRequestProperty("Accept", "application/vnd.github+json");
            connection.connect();
            if (connection.getResponseCode() != 200) throw new Exception("GitHub download failed (" + connection.getResponseCode() + ").");
            try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(zip)) {
                byte[] buffer = new byte[64 * 1024]; int count;
                while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
                out.getFD().sync();
            }
            if (!expected.equals(sha256(zip))) throw new Exception("Update verification failed. The APK was not opened.");
            boolean found = false;
            try (ZipInputStream input = new ZipInputStream(new FileInputStream(zip))) {
                ZipEntry entry;
                while ((entry = input.getNextEntry()) != null) {
                    if (!entry.isDirectory() && entry.getName().matches("(?i)(?:.*/)?app-debug\\.apk")) {
                        try (FileOutputStream out = new FileOutputStream(apk)) {
                            byte[] buffer = new byte[64 * 1024]; int count;
                            while ((count = input.read(buffer)) != -1) out.write(buffer, 0, count);
                            out.getFD().sync();
                        }
                        found = true; break;
                    }
                }
            }
            if (!found || apk.length() < 100000) throw new Exception("The downloaded GitHub artifact did not contain a valid APK.");
            validateUpdateApk(apk);
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".targetupdates", apk);
            Intent install = new Intent(Intent.ACTION_INSTALL_PACKAGE);
            install.setData(uri);
            install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().runOnUiThread(() -> {
                try {
                    getActivity().startActivity(install);
                    JSObject result = new JSObject(); result.put("status", "installer-opened"); call.resolve(result);
                } catch (Exception error) { call.reject("Android could not open the package installer.", error); }
            });
        } catch (Exception error) {
            call.reject(error.getMessage() == null ? "Update download failed." : error.getMessage(), error);
        } finally {
            if (connection != null) connection.disconnect();
            // Keep the verified APK cached until Android has consumed the content URI.
            zip.delete();
        }
    }


    private void validateUpdateApk(File apk) throws Exception {
        PackageManager manager = getContext().getPackageManager();
        final int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? PackageManager.GET_SIGNING_CERTIFICATES
                : PackageManager.GET_SIGNATURES;
        PackageInfo candidate = manager.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
        if (candidate == null || candidate.packageName == null) {
            throw new Exception("Android could not parse the downloaded APK. The update was not opened.");
        }
        if (!getContext().getPackageName().equals(candidate.packageName)) {
            throw new Exception("The downloaded APK is for a different app and cannot update Target.");
        }

        PackageInfo installed = manager.getPackageInfo(getContext().getPackageName(), flags);
        Set<String> candidateSigners = signerFingerprints(candidate);
        Set<String> installedSigners = signerFingerprints(installed);
        if (candidateSigners.isEmpty() || installedSigners.isEmpty()) {
            throw new Exception("Android could not verify the APK signing certificate. The update was not opened.");
        }
        if (!candidateSigners.equals(installedSigners)) {
            throw new Exception("This update is signed with a different certificate than the Target app installed on this device. This is the one-time signing-key migration: back up Target's data, uninstall the old copy, install the current signed Target APK, then restore your backup. Future updates can install normally.");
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
            byte[] buffer = new byte[64 * 1024]; int count;
            while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count);
        }
        StringBuilder value = new StringBuilder();
        for (byte b : digest.digest()) value.append(String.format(Locale.ROOT, "%02x", b));
        return value.toString();
    }
}
