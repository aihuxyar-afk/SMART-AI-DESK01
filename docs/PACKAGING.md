# SMART AI DESK (UyghurAI) — Cross-Platform Packaging Guide

SMART AI DESK is a **100% Local-First TypeScript + React + Vite** application. All document parsing (`pdfjs-dist` with locally bundled worker, `mammoth` DOCX, TXT), chunking, local full-text search (`MiniSearch`), prompt-injection/citation guards, and encrypted IndexedDB (`Dexie.js`) storage execute directly inside the client runtime with **zero backend servers and zero external CDNs**.

Because `vite.config.ts` sets `base: './'` and builds cleanly into `dist/`, the exact same codebase compiles for Web, Windows Desktop (`.exe`), and Android Mobile (`.apk`).

---

## 1. Prerequisites & Verification

Before packaging any target, verify types, unit tests, and the production bundle:

```bash
npm install
npm run lint
npm test
npm run build
```

All compiled static assets (including the offline `pdf.worker.min.mjs` bundle) are emitted to `dist/`.

---

## 2. Web Deployment (Static Hosting / Offline Bundle)

Serve the `dist/` directory on any static host or local web server:

```bash
npm run build
npm run preview
```

---

## 3. Windows Desktop (`.exe`) via Tauri v2 (Recommended)

Tauri wraps `dist/` in a lightweight native Windows WebView2 binary (~10 MB) with full IndexedDB and Web Crypto support:

```bash
# 1. Install Tauri CLI
npm install -D @tauri-apps/cli

# 2. Initialize Tauri (one-time)
npx tauri init \
  --app-name "SMART AI DESK" \
  --window-title "SMART AI DESK — UyghurAI" \
  --frontend-dist "../dist" \
  --dev-url "http://localhost:3000" \
  --before-dev-command "npm run dev" \
  --before-build-command "npm run build"

# 3. Build Windows .exe / .msi installer
npx tauri build
```

> **Alternative (Electron):** Point Electron's `BrowserWindow.loadFile(path.join(__dirname, 'dist/index.html'))` directly at `dist/index.html`. Relative paths (`base: './'`) work natively under `file://`.

---

## 4. Android Mobile (`.apk`) via Capacitor

`capacitor.config.ts` is already configured at the repository root (`appId: "org.uyghurai.smartaidesk"`, `webDir: "dist"`, `androidScheme: "https"` so Web Crypto AES-256-GCM works in Android WebView).

```bash
# 1. Install Capacitor core & Android platform
npm install @capacitor/core @capacitor/android
npm install -D @capacitor/cli

# 2. Build the offline Vite bundle
npm run build

# 3. Generate & sync the Android project
npx cap add android
npx cap sync android

# 4. Build Debug or Release APK via Gradle or Android Studio
npx cap open android
# Or via CLI:
# cd android && ./gradlew assembleRelease
```

---

## 5. Offline & Security Checklist

- [x] Zero backend server required (`server.ts` and legacy Python `smart_ai_desk/` removed).
- [x] Zero external CDNs or telemetry scripts.
- [x] `pdfjs-dist` worker bundled locally via Vite `?url` asset import.
- [x] Gemini API key entered by the user in Settings and encrypted locally at rest with Web Crypto PBKDF2 + AES-256-GCM.
- [x] JSON backup snapshots strictly exclude sensitive API keys.
