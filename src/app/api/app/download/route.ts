import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET — download the actual compiled Android APK.
 * Serves public/apk/jarvis.apk when it exists (produced by the GitHub Actions
 * workflow or a local Gradle build of android-app/). Never serves a fake file.
 */
export async function GET() {
  const apkPath = path.join(process.cwd(), "public", "apk", "jarvis.apk");
  try {
    const buf = await fs.readFile(apkPath);
    if (buf.length < 100_000) throw new Error("Artifact too small");
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.android.package-archive",
        "Content-Disposition": 'attachment; filename="JARVIS-1.0.0.apk"',
        "Content-Length": String(buf.length),
      },
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error:
          "APK has not been compiled yet. Run the GitHub Actions workflow (.github/workflows/build-apk.yml) or build android-app/ locally with Gradle, then place jarvis.apk into public/apk/.",
      },
      { status: 404 }
    );
  }
}
