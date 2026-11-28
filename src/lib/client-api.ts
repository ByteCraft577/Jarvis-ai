"use client";

/* Typed client for the JARVIS backend. Secrets are never handled here. */

export type PublicConfig = Record<string, string> & {
  groqKeySet: boolean;
  groqKeyMasked: string | null;
  groqKeySource: "db" | "env" | null;
  elevenlabsKeySet: boolean;
  elevenlabsKeyMasked: string | null;
  elevenlabsKeySource: "db" | "env" | null;
};

export type VoiceInfo = {
  voice_id: string;
  name: string;
  category?: string;
  description?: string | null;
  preview_url?: string | null;
  labels?: Record<string, string>;
};

export type ModelInfo = { id: string; ownedBy?: string; contextWindow?: number };

export type MemoryRow = {
  id: string;
  category: string;
  content: string;
  createdAt: string;
  updatedAt: string;
};

export type ConversationRow = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
};

export type MessageRow = {
  id: string;
  conversationId: string;
  role: string;
  content: string;
  toolCalls: {
    name: string;
    args: Record<string, unknown>;
    ok: boolean;
    preview: string;
    durationMs: number;
  }[] | null;
  createdAt: string;
};

export type TaskStepDto = {
  id: string;
  label: string;
  status: "pending" | "running" | "done" | "failed";
  detail?: string;
  startedAt?: string;
  finishedAt?: string;
};

export type TaskRow = {
  id: string;
  title: string;
  prompt: string;
  status: string;
  steps: TaskStepDto[];
  result: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AppInfo = {
  name: string;
  package: string;
  version: string;
  available: boolean;
  sizeBytes: number;
  builtAt: string | null;
  releaseNotes: string[];
  buildWorkflow: string;
  sourceDir: string;
};

async function j<T>(res: Response): Promise<T & { ok: boolean; error?: string }> {
  const data = await res.json().catch(() => ({ ok: false, error: "Bad JSON" }));
  return data;
}

export const api = {
  getConfig: async () => j<{ config: PublicConfig }>(await fetch("/api/config")),
  updateConfig: async (updates: Record<string, string>) =>
    j<{ config: PublicConfig; applied: string[] }>(
      await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      })
    ),
  saveKey: async (service: "groq" | "elevenlabs", apiKey: string) =>
    j<{ masked: string; message: string }>(
      await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ service, apiKey }),
      })
    ),
  deleteKey: async (service: "groq" | "elevenlabs") =>
    j<{ message: string; stillConfiguredViaEnv: boolean }>(
      await fetch("/api/keys", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ service }),
      })
    ),
  testKey: async (service: "groq" | "elevenlabs", apiKey?: string) =>
    j<{ message: string; latencyMs: number; modelCount?: number; tier?: string }>(
      await fetch("/api/keys/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ service, apiKey }),
      })
    ),
  fetchModels: async () => j<{ models: ModelInfo[] }>(await fetch("/api/groq/models")),
  saveModel: async (model: string) =>
    j<{ message: string }>(
      await fetch("/api/groq/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model }),
      })
    ),
  fetchVoices: async () =>
    j<{ voices: VoiceInfo[] }>(await fetch("/api/elevenlabs/voices")),
  saveVoice: async (voiceId: string, voiceName: string) =>
    j<{ message: string }>(
      await fetch("/api/elevenlabs/voices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voiceId, voiceName }),
      })
    ),
  ttsBlob: async (text: string, voiceId?: string) => {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, voiceId }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      throw new Error(err.error || `TTS failed (${res.status})`);
    }
    return res.blob();
  },
  listConversations: async () =>
    j<{ conversations: ConversationRow[] }>(await fetch("/api/conversations")),
  getConversation: async (id: string) =>
    j<{ conversation: ConversationRow; messages: MessageRow[] }>(
      await fetch(`/api/conversations/${id}`)
    ),
  deleteConversation: async (id: string) =>
    j<{}>(await fetch(`/api/conversations/${id}`, { method: "DELETE" })),
  clearConversations: async () =>
    j<{ message: string }>(
      await fetch("/api/conversations", { method: "DELETE" })
    ),
  listMemories: async (q?: string) =>
    j<{ memories: MemoryRow[] }>(
      await fetch(`/api/memories${q ? `?q=${encodeURIComponent(q)}` : ""}`)
    ),
  addMemory: async (content: string, category = "general") =>
    j<{ id: string }>(
      await fetch("/api/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, category }),
      })
    ),
  editMemory: async (id: string, content: string, category: string) =>
    j<{}>(
      await fetch(`/api/memories/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, category }),
      })
    ),
  deleteMemory: async (id: string) =>
    j<{}>(await fetch(`/api/memories/${id}`, { method: "DELETE" })),
  clearMemories: async () =>
    j<{ message: string }>(await fetch("/api/memories", { method: "DELETE" })),
  listTasks: async () => j<{ tasks: TaskRow[] }>(await fetch("/api/tasks")),
  cancelAllTasks: async () =>
    j<{ message: string }>(
      await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel-all" }),
      })
    ),
  weather: async (city: string) =>
    j<{
      city: string;
      country: string;
      temp: number;
      condition: string;
      humidity: number;
      wind: number;
    }>(await fetch(`/api/weather?city=${encodeURIComponent(city)}`)),
  appVersion: async () => j<{ app: AppInfo }>(await fetch("/api/app/version")),
  health: async () => {
    const started = Date.now();
    const res = await fetch("/api/health", { cache: "no-store" });
    return { ok: res.ok, latencyMs: Date.now() - started };
  },
};
