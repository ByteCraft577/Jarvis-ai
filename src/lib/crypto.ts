import crypto from "crypto";

/**
 * AES-256-GCM encryption for secrets at rest (API keys).
 * Key derivation priority:
 *  1. process.env.JARVIS_ENCRYPTION_KEY (recommended, 32+ chars)
 *  2. sha256(DATABASE_URL + static salt) — server-side only fallback so the
 *     secret never ships to the client bundle.
 */
function deriveKey(): Buffer {
  const explicit = process.env.JARVIS_ENCRYPTION_KEY;
  if (explicit && explicit.length >= 16) {
    return crypto.createHash("sha256").update(explicit).digest();
  }
  const dbUrl = process.env.DATABASE_URL || "jarvis-local-fallback";
  return crypto
    .createHash("sha256")
    .update(dbUrl + "|jarvis-vault-v1")
    .digest();
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", deriveKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    iv.toString("base64"),
    tag.toString("base64"),
    enc.toString("base64"),
  ].join(".");
}

export function decryptSecret(payload: string): string {
  const [ivB64, tagB64, dataB64] = payload.split(".");
  if (!ivB64 || !tagB64 || !dataB64) throw new Error("Corrupt secret payload");
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    deriveKey(),
    Buffer.from(ivB64, "base64")
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

export function maskSecret(plain: string): string {
  if (plain.length <= 4) return "••••";
  return "•".repeat(Math.max(8, plain.length - 4)) + plain.slice(-4);
}

export function newId(): string {
  return crypto.randomUUID();
}
