# JARVIS Android App

Capacitor WebView shell + native Kotlin foreground microphone service.

## What the app does

- Loads the deployed JARVIS web app (same HUD, chat, settings, backend)
- Custom app name (`JARVIS`), icon, splash screen
- **Foreground wake-word service** (`JarvisWakeWordService.kt`):
  - `foregroundServiceType="microphone"` (Android 14+ compliant)
  - Persistent notification while the mic is live (+ system mic indicator on Android 12+)
  - Continuous on-device keyword loop for "Hey JARVIS" via `SpeechRecognizer` (`EXTRA_PREFER_OFFLINE` where supported)
  - Activation tone + brings the HUD to front on detection
- Runtime permission requests: `RECORD_AUDIO`, `POST_NOTIFICATIONS`
- The web "Wake" toggle automatically drives the native service inside the app (`WakeWordPlugin` bridge)

## Build the APK (recommended: GitHub Actions)

Termux cannot practically host a full Android SDK + Gradle toolchain, so the
reproducible build runs in CI:

1. Push this repository to GitHub.
2. Actions → **Build JARVIS Android APK** → Run workflow → enter your deployed JARVIS URL (e.g. `https://jarvis.example.com`).
3. Download the `jarvis-debug-apk` artifact from the run.
4. **Enable the in-app download button**: place the APK at `public/apk/jarvis.apk` in the deployed site. Settings → Android will then show the real size and serve the file at `/api/app/download`.

### Signed release APK

Set repo variable `JARVIS_SIGNING_ENABLED=true` and secrets
`JARVIS_KEYSTORE_B64`, `JARVIS_KEYSTORE_PASSWORD`, `JARVIS_KEY_ALIAS`,
`JARVIS_KEY_PASSWORD` (generate with `keytool -genkey -v -keystore keystore.jks -alias jarvis -keyalg RSA -keysize 2048 -validity 10000`, then `base64 -w0 keystore.jks`). Never commit the keystore or passwords.

## Build locally (desktop with Android Studio / SDK)

```bash
cd android-app
npm install
mkdir -p www && echo '<!doctype html><title>JARVIS</title>' > www/index.html
JARVIS_SERVER_URL=https://your-jarvis-domain.example npx cap add android
cp native-overlays/AndroidManifest.xml android/app/src/main/AndroidManifest.xml
mkdir -p android/app/src/main/java/ai/jarvis/app
cp native-overlays/java/ai/jarvis/app/*.kt android/app/src/main/java/ai/jarvis/app/
npx cap sync android
cd android && ./gradlew assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

## Termux (running the *backend* on your phone)

The web backend can run on-device via Termux if you prefer fully local hosting:

```bash
pkg update && pkg install nodejs postgresql git
# start postgres, create a db, export DATABASE_URL
npm install
npm run build && npm run start
```

Then set `JARVIS_SERVER_URL=http://localhost:3000` when building the APK
(on a real phone, plain `localhost` works because the app runs on the same
device; use `http://10.0.2.2:3000` only in the emulator).

## Installation guide (sideload)

1. Download the APK on the phone.
2. Tap it → Android shows the normal **"Install unknown apps"** confirmation → allow for your browser/files app.
3. Open **JARVIS** → grant **microphone** and **notification** permissions.
4. Toggle **Wake** — the persistent "JARVIS is listening" notification appears.
5. Battery: Settings → Apps → JARVIS → Battery → **Unrestricted** to maximize background listening time. If Android kills the service (OEM battery policy), the notification disappears — that is the OS enforcing its rules, and detection resumes when the app is reopened.

## Troubleshooting

| Problem | Fix |
|---|---|
| App shows blank page | `JARVIS_SERVER_URL` wrong or site unreachable — rebuild with the correct URL; test the URL in Chrome first |
| Wake word not detected in background | Check the persistent notification exists; disable battery optimization; some OEMs (Xiaomi/Oppo) need "Autostart" enabled |
| Mic permission prompt loops | Grant in system Settings → Apps → JARVIS → Permissions |
| "App not installed" | Uninstall any older/conflicting JARVIS build first; ensure the APK fully downloaded |
| Release build fails signing | Verify all four secrets and `JARVIS_SIGNING_ENABLED=true` |
