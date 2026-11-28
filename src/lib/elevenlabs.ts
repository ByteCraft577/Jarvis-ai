export type ElevenLabsVoice = {
  voice_id: string;
  name: string;
  category?: string;
  description?: string | null;
  preview_url?: string | null;
  labels?: Record<string, string>;
};

const EL_BASE = "https://api.elevenlabs.io/v1";

export async function elFetchVoices(apiKey: string): Promise<ElevenLabsVoice[]> {
  const res = await fetch(`${EL_BASE}/voices`, {
    headers: { "xi-api-key": apiKey },
    signal: AbortSignal.timeout(25_000),
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(elErrorMessage(res.status, body));
  }
  const json = (await res.json()) as { voices?: ElevenLabsVoice[] };
  return (json.voices || []).map((v) => ({
    voice_id: v.voice_id,
    name: v.name,
    category: v.category,
    description: v.description ?? null,
    preview_url: v.preview_url ?? null,
    labels: v.labels,
  }));
}

/** Validate an ElevenLabs key. Returns subscription tier info on success. */
export async function elTestKey(apiKey: string): Promise<{ tier: string; detail: string }> {
  const res = await fetch(`${EL_BASE}/user`, {
    headers: { "xi-api-key": apiKey },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(elErrorMessage(res.status, body));
  }
  const json = (await res.json()) as any;
  const tier = json?.subscription?.tier || "unknown";
  const used = json?.subscription?.character_count ?? 0;
  const limit = json?.subscription?.character_limit ?? 0;
  return {
    tier,
    detail: `Plan: ${tier} · Characters used: ${used.toLocaleString()} / ${limit.toLocaleString()}`,
  };
}

export function elErrorMessage(status: number, body: string): string {
  let detail = "";
  try {
    const parsed = JSON.parse(body);
    detail = parsed?.detail?.message || parsed?.detail || parsed?.message || "";
    if (typeof detail !== "string") detail = JSON.stringify(detail);
  } catch {
    detail = body.slice(0, 300);
  }
  if (status === 401) return "Invalid ElevenLabs API key (401 Unauthorized). Check the key and try again.";
  if (status === 429) return "ElevenLabs quota or rate limit reached (429).";
  if (status === 404) return `Voice or resource not found (404). ${detail}`;
  return `ElevenLabs API error ${status}: ${detail || "unknown error"}`;
}

export async function elTextToSpeech(opts: {
  apiKey: string;
  voiceId: string;
  text: string;
  modelId: string;
  stability: number;
  similarity: number;
  speed: number;
}): Promise<Response> {
  const clamp = (n: number, lo: number, hi: number) =>
    Math.min(hi, Math.max(lo, n));
  const res = await fetch(
    `${EL_BASE}/text-to-speech/${encodeURIComponent(opts.voiceId)}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: {
        "xi-api-key": opts.apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text: opts.text.slice(0, 4800),
        model_id: opts.modelId || "eleven_multilingual_v2",
        voice_settings: {
          stability: clamp(opts.stability, 0, 1),
          similarity_boost: clamp(opts.similarity, 0, 1),
          speed: clamp(opts.speed, 0.7, 1.2),
          use_speaker_boost: true,
        },
      }),
      signal: AbortSignal.timeout(60_000),
      cache: "no-store",
    }
  );
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(elErrorMessage(res.status, body));
  }
  return res;
}
