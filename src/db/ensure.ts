import { pool } from "@/db";

/**
 * Idempotent schema bootstrap. Runs CREATE TABLE IF NOT EXISTS so the app is
 * self-healing regardless of whether `drizzle-kit push` has been executed.
 * Cached for the lifetime of the server process.
 */
let ensured: Promise<void> | null = null;

const DDL = `
CREATE TABLE IF NOT EXISTS jarvis_settings (
  key text PRIMARY KEY,
  value text NOT NULL,
  encrypted boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS jarvis_memories (
  id text PRIMARY KEY,
  category text NOT NULL DEFAULT 'general',
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS jarvis_conversations (
  id text PRIMARY KEY,
  title text NOT NULL DEFAULT 'New conversation',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS jarvis_messages (
  id text PRIMARY KEY,
  conversation_id text NOT NULL,
  role text NOT NULL,
  content text NOT NULL,
  tool_calls jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS jarvis_messages_conv_idx ON jarvis_messages (conversation_id);
CREATE TABLE IF NOT EXISTS jarvis_tasks (
  id text PRIMARY KEY,
  title text NOT NULL,
  prompt text NOT NULL,
  status text NOT NULL DEFAULT 'running',
  steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  result text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS jarvis_notes (
  id text PRIMARY KEY,
  title text NOT NULL,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS jarvis_reminders (
  id text PRIMARY KEY,
  text text NOT NULL,
  remind_at text,
  done boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS jarvis_documents (
  id text PRIMARY KEY,
  title text NOT NULL,
  mime text NOT NULL,
  encoding text NOT NULL DEFAULT 'utf8',
  content text NOT NULL,
  size integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
`;

export function ensureDb(): Promise<void> {
  if (!ensured) {
    ensured = (async () => {
      const client = await pool.connect();
      try {
        await client.query(DDL);
      } finally {
        client.release();
      }
    })().catch((err) => {
      ensured = null; // allow retry on next request
      throw err;
    });
  }
  return ensured;
}
