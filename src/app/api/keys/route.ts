import { NextResponse } from "next/server";
import { deleteSetting, getSecret, setSetting } from "@/lib/config";
import { maskSecret } from "@/lib/crypto";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Service = "groq" | "elevenlabs";
const KEY_FOR: Record<Service, "groq_api_key" | "elevenlabs_api_key"> = {
  groq: "groq_api_key",
  elevenlabs: "elevenlabs_api_key",
};

function validService(s: unknown): s is Service {
  return s === "groq" || s === "elevenlabs";
}

/** POST { service, apiKey } — encrypt and store an API key server-side. */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { service?: string; apiKey?: string };
    if (!validService(body.service)) {
      return NextResponse.json(
        { ok: false, error: "Unknown service." },
        { status: 400 }
      );
    }
    const apiKey = (body.apiKey || "").trim();
    if (apiKey.length < 8) {
      return NextResponse.json(
        { ok: false, error: "API key looks too short." },
        { status: 400 }
      );
    }
    if (/\s/.test(apiKey)) {
      return NextResponse.json(
        { ok: false, error: "API key must not contain spaces." },
        { status: 400 }
      );
    }
    await setSetting(KEY_FOR[body.service], apiKey, true);
    return NextResponse.json({
      ok: true,
      masked: maskSecret(apiKey),
      message: `${
        body.service === "groq" ? "Groq" : "ElevenLabs"
      } API key saved securely (AES-256-GCM, server-side).`,
    });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}

/** DELETE { service } — remove a stored API key (DB copy only). */
export async function DELETE(req: Request) {
  try {
    const body = (await req.json()) as { service?: string };
    if (!validService(body.service)) {
      return NextResponse.json(
        { ok: false, error: "Unknown service." },
        { status: 400 }
      );
    }
    await deleteSetting(KEY_FOR[body.service]);
    if (body.service === "elevenlabs") {
      await deleteSetting("elevenlabs_voice_id");
      await deleteSetting("elevenlabs_voice_name");
    }
    const after = await getSecret(KEY_FOR[body.service]);
    return NextResponse.json({
      ok: true,
      message: "Key deleted from the server vault.",
      stillConfiguredViaEnv: after.source === "env",
    });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}
