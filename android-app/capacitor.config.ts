import type { CapacitorConfig } from "@capacitor/cli";

/**
 * The Android app loads the deployed JARVIS web app in a secure WebView shell
 * and adds a native Kotlin foreground microphone service on top.
 *
 * Set JARVIS_SERVER_URL to your deployed site before building, e.g.:
 *   JARVIS_SERVER_URL=https://jarvis.yourdomain.com
 */
const config: CapacitorConfig = {
  appId: "ai.jarvis.app",
  appName: "JARVIS",
  webDir: "www",
  server: {
    url: process.env.JARVIS_SERVER_URL || "http://10.0.2.2:3000",
    cleartext: process.env.JARVIS_SERVER_URL?.startsWith("http://") ?? true,
  },
  android: {
    allowMixedContent: true,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: "#020608",
      showSpinner: false,
    },
  },
};

export default config;
