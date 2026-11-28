import { NextResponse } from "next/server";
import { getConfig, getSecret } from "@/lib/config";
import { elTextToSpeech } from "@/lib/elevenlabs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST { text, voiceId? } — generate REAL speech via ElevenLabs.
 * Keys never leave the server; the browser receives only audio bytes.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      text?: string;
      voiceId?: string;
    };
    const text = (body.text || "").trim();
    if (!text) {
      return NextResponse.json(
        { ok: false, error: "No text provided." },
        { status: 400 }
      );
    }
    const key = await getSecret("elevenlabs_api_key");
    if (!key.value) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "No ElevenLabs API key configured. Open Settings → Voice to add one.",
        },
        { status: 400 }
      );
    }
    const cfg = await getConfig();
    const voiceId = body.voiceId || cfg.elevenlabs_voice_id;
    if (!voiceId) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "No voice selected. Open Settings → Voice, fetch your voices, and pick one.",
        },
        { status: 400 }
      );
    }

    const audio = await elTextToSpeech({
      apiKey: key.value,
      voiceId,
      text,
      modelId: cfg.elevenlabs_model_id,
      stability: parseFloat(cfg.voice_stability) || 0.5,
      similarity: parseFloat(cfg.voice_similarity) || 0.75,
      speed: parseFloat(cfg.voice_speed) || 1.0,
    });

    const bytes = await audio.arrayBuffer();
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}
