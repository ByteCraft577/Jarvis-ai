import { NextResponse } from "next/server";
import { getSecret, setSetting } from "@/lib/config";
import { elFetchVoices } from "@/lib/elevenlabs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET — fetch the REAL voices attached to the configured ElevenLabs account. */
export async function GET() {
  try {
    const key = await getSecret("elevenlabs_api_key");
    if (!key.value) {
      return NextResponse.json(
        { ok: false, error: "No ElevenLabs API key configured." },
        { status: 400 }
      );
    }
    const voices = await elFetchVoices(key.value);
    return NextResponse.json({ ok: true, voices });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message });
  }
}

/** POST { voiceId, voiceName } — persist the selected voice. */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { voiceId?: string; voiceName?: string };
    if (!body.voiceId) {
      return NextResponse.json(
        { ok: false, error: "No voice selected." },
        { status: 400 }
      );
    }
    await setSetting("elevenlabs_voice_id", body.voiceId);
    await setSetting("elevenlabs_voice_name", body.voiceName || body.voiceId);
    return NextResponse.json({
      ok: true,
      message: `Voice set to "${body.voiceName || body.voiceId}".`,
    });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}
