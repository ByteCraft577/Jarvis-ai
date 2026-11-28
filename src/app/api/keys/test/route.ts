import { NextResponse } from "next/server";
import { getSecret } from "@/lib/config";
import { elTestKey } from "@/lib/elevenlabs";
import { groqFetchModels } from "@/lib/groq";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST { service, apiKey? } — perform a REAL API call to verify credentials.
 * Uses the provided key, or falls back to the stored/env key.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      service?: string;
      apiKey?: string;
    };
    const service = body.service;
    if (service !== "groq" && service !== "elevenlabs") {
      return NextResponse.json(
        { ok: false, error: "Unknown service." },
        { status: 400 }
      );
    }

    let key = (body.apiKey || "").trim();
    if (!key) {
      const stored = await getSecret(
        service === "groq" ? "groq_api_key" : "elevenlabs_api_key"
      );
      key = stored.value || "";
    }
    if (!key) {
      return NextResponse.json({
        ok: false,
        error: "No API key available. Enter one first.",
      });
    }

    const started = Date.now();
    if (service === "groq") {
      const models = await groqFetchModels(key);
      return NextResponse.json({
        ok: true,
        latencyMs: Date.now() - started,
        message: `Connected to Groq. ${models.length} models available on this account.`,
        modelCount: models.length,
      });
    }
    const info = await elTestKey(key);
    return NextResponse.json({
      ok: true,
      latencyMs: Date.now() - started,
      message: `Connected to ElevenLabs. ${info.detail}`,
      tier: info.tier,
    });
  } catch (e) {
    return NextResponse.json({
      ok: false,
      error: (e as Error).message,
    });
  }
}
