import { NextResponse } from "next/server";
import { getPublicConfig, setSetting, WRITABLE_PREFS, SECRET_KEYS } from "@/lib/config";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET: full non-secret configuration + key status. */
export async function GET() {
  try {
    const cfg = await getPublicConfig();
    return NextResponse.json({ ok: true, config: cfg });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}

/** POST: update one or more non-secret preferences. */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const updates = (body.updates || body) as Record<string, unknown>;
    const applied: string[] = [];
    for (const [key, value] of Object.entries(updates)) {
      if (SECRET_KEYS.has(key)) continue; // secrets go through /api/keys
      if (!WRITABLE_PREFS.has(key)) continue;
      await setSetting(key, String(value).slice(0, 500), false);
      applied.push(key);
    }
    const cfg = await getPublicConfig();
    return NextResponse.json({ ok: true, applied, config: cfg });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}
