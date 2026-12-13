/**
 * SMART AI DESK (UyghurAI) — Capacitor Configuration for Android (.apk) & iOS
 * Uses the 100% Local-First Vite bundle in `dist/` with zero backend server dependency.
 */

export interface CapacitorConfigLike {
  appId: string;
  appName: string;
  webDir: string;
  server?: {
    androidScheme?: 'https' | 'http';
    cleartext?: boolean;
  };
  android?: {
    allowMixedContent?: boolean;
    captureInput?: boolean;
    webContentsDebuggingEnabled?: boolean;
  };
}

const config: CapacitorConfigLike = {
  appId: 'org.uyghurai.smartaidesk',
  appName: 'SMART AI DESK',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
