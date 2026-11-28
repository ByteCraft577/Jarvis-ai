import { db } from "@/db";
import { ensureDb } from "@/db/ensure";
import { settings } from "@/db/schema";
import { decryptSecret, encryptSecret, maskSecret } from "@/lib/crypto";
import { eq } from "drizzle-orm";

export const SECRET_KEYS = new Set(["groq_api_key", "elevenlabs_api_key"]);

export const CONFIG_DEFAULTS: Record<string, string> = {
  groq_model: "llama-3.3-70b-versatile",
  elevenlabs_voice_id: "",
  elevenlabs_voice_name: "",
  elevenlabs_model_id: "eleven_multilingual_v2",
  temperature: "0.7",
  response_length: "1024",
  voice_speed: "1.0",
  voice_stability: "0.5",
  voice_similarity: "0.75",
  voice_volume: "1.0",
  auto_speak: "true",
  wake_word_enabled: "false",
  wake_sensitivity: "0.6",
  stt_provider: "webspeech",
  theme: "cyan",
  animations: "true",
  language: "en-US",
  notifications: "true",
  city: "Mumbai",
  user_name: "Sir",
};

/** Keys a client is allowed to write via /api/config (never secrets). */
export const WRITABLE_PREFS = new Set(Object.keys(CONFIG_DEFAULTS));

export async function getSetting(key: string): Promise<string | null> {
  await ensureDb();
  const rows = await db
    .select()
    .from(settings)
    .where(eq(settings.key, key))
    .limit(1);
  if (!rows.length) return null;
  const row = rows[0];
  if (row.encrypted) {
    try {
      return decryptSecret(row.value);
    } catch {
      return null;
    }
  }
  return row.value;
}

export async function setSetting(
  key: string,
  value: string,
  encrypt = false
): Promise<void> {
  await ensureDb();
  const stored = encrypt ? encryptSecret(value) : value;
  await db
    .insert(settings)
    .values({ key, value: stored, encrypted: encrypt, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: stored, encrypted: encrypt, updatedAt: new Date() },
    });
}

export async function deleteSetting(key: string): Promise<void> {
  await ensureDb();
  await db.delete(settings).where(eq(settings.key, key));
}

export async function getConfig(): Promise<Record<string, string>> {
  await ensureDb();
  const rows = await db.select().from(settings);
  const out: Record<string, string> = { ...CONFIG_DEFAULTS };
  for (const row of rows) {
    if (SECRET_KEYS.has(row.key)) continue;
    out[row.key] = row.value;
  }
  return out;
}

/** Resolve a secret: DB first (encrypted), then environment fallback. */
export async function getSecret(
  key: "groq_api_key" | "elevenlabs_api_key"
): Promise<{ value: string | null; source: "db" | "env" | null }> {
  const fromDb = await getSetting(key);
  if (fromDb) return { value: fromDb, source: "db" };
  const envName = key === "groq_api_key" ? "GROQ_API_KEY" : "ELEVENLABS_API_KEY";
  const fromEnv = process.env[envName];
  if (fromEnv) return { value: fromEnv, source: "env" };
  return { value: null, source: null };
}

/** Non-secret public view of config, safe to ship to the browser. */
export async function getPublicConfig() {
  const cfg = await getConfig();
  const groq = await getSecret("groq_api_key");
  const el = await getSecret("elevenlabs_api_key");
  return {
    ...cfg,
    groqKeySet: !!groq.value,
    groqKeyMasked: groq.value ? maskSecret(groq.value) : null,
    groqKeySource: groq.source,
    elevenlabsKeySet: !!el.value,
    elevenlabsKeyMasked: el.value ? maskSecret(el.value) : null,
    elevenlabsKeySource: el.source,
  };
}
