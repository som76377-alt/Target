# Android updater validation

Use this checklist to verify the public-release update path on a physical Android device.

1. Install the signed APK from the previous `target-latest` release.
2. Keep the app installed with its existing local data.
3. Publish a newer signed build through the CI workflow.
4. Open Target or resume it while online and confirm the update prompt reports a newer build SHA.
5. Tap Download & Install, grant Android's install permission if prompted, and complete the package update.
6. Reopen Target and verify the app reports the newer build SHA and that existing local data remains available.

Record any permission, download, checksum, installer, or launch error before retrying. CI success alone does not establish that the Android installation flow works on-device.
