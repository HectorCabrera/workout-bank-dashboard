# Deploying TET // KINETIC on an Android Device

This workout builder dashboard is built as a zero-dependency **offline-first Progressive Web App (PWA)** and is also structured for native Android packaging via **Capacitor** or **Android WebView / TWA**.

## Option 1 — Instant Install on Android (PWA via Chrome, Recommended)
No app store or Android Studio required; runs full-screen offline with its own launcher icon and localStorage persistence.

1. **Host the folder over HTTPS** (e.g., GitHub Pages, Netlify Drop, Cloudflare Pages, or Tailscale HTTPS) — or test locally on your LAN/USB using `adb reverse tcp:8080 tcp:8080` while running:
   ```bash
   python3 -m http.server 8080
   ```
2. Open the URL in **Chrome on Android** (if using `adb reverse`, open `http://localhost:8080`).
3. Tap Chrome's menu (**⋮**) → **Add to Home screen** → **Install** (or tap the **INSTALL APP** HUD button in the top bar when Chrome fires the install prompt).
4. Launch **TET KINETIC** from your Android home screen. The service worker (`sw.js`) caches all files and the initial CSV for 100% offline use.

## Option 2 — Build a Native Android APK with Capacitor
On any machine with Node.js and Android Studio installed:

```bash
npm init -y
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
npx cap copy android
npx cap open android
```

Then build & install the APK directly to your Android phone from Android Studio (or via `./gradlew assembleDebug` in `android/`).

## Data Backup & Portability
- All edits to the exercise bank, unlocked tiers, and 3-day weekly plan are stored automatically in `localStorage`.
- Use **Export CSV** anytime to save a standard 7-column backup file to your Android Downloads folder, and **Import CSV** to restore or sync across devices.

