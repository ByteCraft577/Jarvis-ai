import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const APP_VERSION = "1.0.0";
export const RELEASE_NOTES = [
  "Initial release — JARVIS HUD, chat, Groq + ElevenLabs integration",
  "Native foreground microphone service with wake-word loop (\"Hey JARVIS\")",
  "Persistent settings, long-term memory, autonomous task engine",
  "Android 14+ foregroundServiceType=microphone compliance",
];

function apkDir() {
  return path.join(process.cwd(), "public", "apk");
}

/** GET — version info + whether a real compiled APK artifact is present. */
export async function GET() {
  let available = false;
  let sizeBytes = 0;
  let builtAt: string | null = null;
  try {
    const stat = await fs.stat(path.join(apkDir(), "jarvis.apk"));
    available = stat.size > 100_000; // guard against placeholder files
    sizeBytes = stat.size;
    builtAt = stat.mtime.toISOString();
  } catch {
    available = false;
  }
  return NextResponse.json({
    ok: true,
    app: {
      name: "JARVIS",
      package: "ai.jarvis.app",
      version: APP_VERSION,
      available,
      sizeBytes,
      builtAt,
      releaseNotes: RELEASE_NOTES,
      buildWorkflow: ".github/workflows/build-apk.yml",
      sourceDir: "android-app/",
    },
  });
}
