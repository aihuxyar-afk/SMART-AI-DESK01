# Offline Uyghur Font Setup — Alp Esliye v4.20 (Regular + Bold)

SMART-AI-DESK ships with a **100% offline, zero-CDN** Uyghur TrueType font pair so Arabic-script Uyghur text renders crisply with authentic Regular (`400`) and Bold (`600` / `700`) weights across Web, Windows (`.exe`), and Android (`.apk`) devices—even on Android builds that lack system Uyghur fonts.

## 1. Bundled Offline Font Files

Both font weights are pre-installed in `public/fonts/`:

```text
public/fonts/AlpEsliye-Regular.ttf   (font-weight: 400 — Regular, v4.20)
public/fonts/AlpEsliye-Bold.ttf      (font-weight: 600 & 700 — Bold, v4.20)
```

### How Vite (`base: './'`) Bundles Them Automatically
- **Web (Vite):** `npm run build` copies `public/fonts/AlpEsliye-Regular.ttf` and `public/fonts/AlpEsliye-Bold.ttf` into `dist/fonts/` and resolves CSS relative paths cleanly.
- **Windows Desktop (`.exe` — Tauri / Electron):** Packaging `dist/` embeds both `.ttf` files locally with zero network dependency.
- **Android (`.apk` — Capacitor):** `npx cap sync android` copies `dist/fonts/` into `android/app/src/main/assets/public/fonts/`.

### Unified CSS Font Stack (`src/index.css`)
`src/index.css` registers `@font-face` family `'Alp Esliye Local'` with `font-display: swap`, `font-synthesis: none` (preventing blurry faux-bolding), and OpenType Arabic shaping (`font-feature-settings: "calt" 1, "rlig" 1`), followed by offline system fallbacks:

```css
'Alp Esliye Local', 'UKIJ Tuz', 'Alkatip Tor', 'ALKATIP Basma', 'Microsoft Uighur', sans-serif
```

## 2. Optional Runtime Custom Font Override

Users can also upload any local `.woff2` or `.ttf` Uyghur font file in **تەڭشەكلەر (Settings) → يەرلىك ئۇيغۇرچە خەت نۇسخىسى**. It is persisted locally in IndexedDB and registered via the browser `FontFace` API, and can be reset back to the bundled **Alp Esliye** pair at any time.
