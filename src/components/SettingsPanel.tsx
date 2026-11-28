"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  X, Eye, EyeOff, Save, Trash2, PlugZap, RefreshCw, Brain, Volume2,
  Ear, Database, AppWindow, ShieldCheck, Smartphone, Play, Square,
  Loader2, CircleCheck, CircleX, KeyRound, Pencil, Plus, Download,
  OctagonX, Check,
} from "lucide-react";
import { useJarvis } from "@/lib/jarvis-context";
import { api, type AppInfo, type MemoryRow, type VoiceInfo, type ModelInfo } from "@/lib/client-api";

type Tab = "ai" | "voice" | "wake" | "memory" | "app" | "security" | "android";

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "ai", label: "AI Config", icon: <Brain size={14} /> },
  { id: "voice", label: "Voice", icon: <Volume2 size={14} /> },
  { id: "wake", label: "Wake Word", icon: <Ear size={14} /> },
  { id: "memory", label: "Memory", icon: <Database size={14} /> },
  { id: "app", label: "Application", icon: <AppWindow size={14} /> },
  { id: "security", label: "Security", icon: <ShieldCheck size={14} /> },
  { id: "android", label: "Android", icon: <Smartphone size={14} /> },
];

function StatusLine({ result }: { result: { ok: boolean; text: string } | null }) {
  if (!result) return null;
  return (
    <div className={`flex items-start gap-2 text-xs mt-2 ${result.ok ? "text-emerald-300" : "text-red-300"}`}>
      {result.ok ? <CircleCheck size={13} className="mt-0.5 shrink-0" /> : <CircleX size={13} className="mt-0.5 shrink-0" />}
      <span>{result.text}</span>
    </div>
  );
}

function KeyManager({
  service,
  label,
  keySet,
  masked,
  source,
  onChanged,
}: {
  service: "groq" | "elevenlabs";
  label: string;
  keySet: boolean;
  masked: string | null;
  source: string | null;
  onChanged: () => void;
}) {
  const [value, setValue] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const { notify } = useJarvis();

  const save = async () => {
    setBusy("save");
    setResult(null);
    const res = await api.saveKey(service, value);
    setBusy(null);
    if (res.ok) {
      setValue("");
      setResult({ ok: true, text: res.message || "Saved." });
      notify(`${label} key saved.`, "ok");
      onChanged();
    } else {
      setResult({ ok: false, text: res.error || "Save failed." });
    }
  };

  const test = async () => {
    setBusy("test");
    setResult(null);
    const res = await api.testKey(service, value || undefined);
    setBusy(null);
    setResult({
      ok: !!res.ok,
      text: res.ok ? `${res.message} (${res.latencyMs} ms)` : res.error || "Connection failed.",
    });
  };

  const remove = async () => {
    if (!confirm(`Delete the stored ${label} API key from the server?`)) return;
    setBusy("delete");
    const res = await api.deleteKey(service);
    setBusy(null);
    setResult({
      ok: !!res.ok,
      text: res.ok
        ? res.stillConfiguredViaEnv
          ? "Deleted from vault. A key is still provided via server environment variable."
          : "Key deleted."
        : res.error || "Delete failed.",
    });
    onChanged();
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="hud-label flex items-center gap-2">
          <KeyRound size={11} /> {label} API Key
        </label>
        <span className="flex items-center gap-1.5 text-[10px] tracking-widest">
          <span className={`status-dot ${keySet ? "on" : "err"}`} />
          {keySet ? (masked ? `${masked}${source === "env" ? " · env" : ""}` : "configured") : "not set"}
        </span>
      </div>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <input
            className="hud-input pr-10"
            type={show ? "text" : "password"}
            placeholder={keySet ? "Enter new key to replace…" : `Paste your ${label} API key…`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <button
            className="absolute right-2 top-1/2 -translate-y-1/2 text-cyan-500 hover:text-cyan-200"
            onClick={() => setShow((v) => !v)}
            title={show ? "Hide key" : "Show key"}
          >
            {show ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="hud-btn" onClick={save} disabled={!value.trim() || busy !== null}>
          {busy === "save" ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
          {keySet ? "Replace key" : "Save key"}
        </button>
        <button className="hud-btn" onClick={test} disabled={busy !== null || (!value.trim() && !keySet)}>
          {busy === "test" ? <Loader2 size={12} className="animate-spin" /> : <PlugZap size={12} />}
          Test connection
        </button>
        {keySet && (
          <button className="hud-btn danger" onClick={remove} disabled={busy !== null}>
            {busy === "delete" ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
            Delete
          </button>
        )}
      </div>
      <StatusLine result={result} />
    </div>
  );
}

/* --------------------------------- AI tab ---------------------------------- */

function AiTab() {
  const { config, refreshConfig, notify } = useJarvis();
  const [models, setModels] = useState<ModelInfo[] | null>(null);
  const [modelsBusy, setModelsBusy] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState("");

  useEffect(() => {
    if (config) setSelectedModel(config.groq_model);
  }, [config]);

  const fetchModels = async () => {
    setModelsBusy(true);
    setModelsError(null);
    const res = await api.fetchModels();
    setModelsBusy(false);
    if (res.ok && res.models) {
      setModels(res.models);
      notify(`Fetched ${res.models.length} models from your Groq account.`, "ok");
    } else {
      setModels(null);
      setModelsError(res.error || "Failed to fetch models.");
    }
  };

  const saveModel = async (id: string) => {
    setSelectedModel(id);
    const res = await api.saveModel(id);
    notify(res.ok ? res.message! : res.error || "Failed to save model.", res.ok ? "ok" : "error");
    refreshConfig();
  };

  const setPref = async (key: string, value: string) => {
    await api.updateConfig({ [key]: value });
    refreshConfig();
  };

  return (
    <div className="space-y-6">
      <section>
        <h3 className="font-hud text-[11px] tracking-[0.25em] text-cyan-300 mb-3">GROQ INTELLIGENCE CORE</h3>
        <KeyManager
          service="groq"
          label="Groq"
          keySet={!!config?.groqKeySet}
          masked={config?.groqKeyMasked ?? null}
          source={config?.groqKeySource ?? null}
          onChanged={refreshConfig}
        />
      </section>

      <section className="border-t border-cyan-500/10 pt-4">
        <div className="flex items-center justify-between mb-2">
          <label className="hud-label">Model selection</label>
          <button className="hud-btn !py-1.5" onClick={fetchModels} disabled={modelsBusy || !config?.groqKeySet}>
            {modelsBusy ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
            Fetch models
          </button>
        </div>
        {modelsError && <StatusLine result={{ ok: false, text: modelsError }} />}
        {models && (
          <p className="text-[11px] text-cyan-600 mb-2">
            {models.length} models available on your account — live from the Groq API.
          </p>
        )}
        <div className="flex gap-2">
          <select
            className="hud-input flex-1"
            value={selectedModel}
            onChange={(e) => saveModel(e.target.value)}
          >
            {!models && <option value={selectedModel}>{selectedModel} (current)</option>}
            {models?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id}{m.contextWindow ? ` · ${(m.contextWindow / 1024).toFixed(0)}k ctx` : ""}
              </option>
            ))}
          </select>
        </div>
        <p className="text-[11px] text-cyan-600 mt-1.5">
          Active model: <span className="text-cyan-300 font-mono">{config?.groq_model}</span> — used for every subsequent conversation. If a model is retired, fetch the list and pick another.
        </p>
      </section>

      <section className="border-t border-cyan-500/10 pt-4 space-y-4">
        <div>
          <div className="flex justify-between mb-1">
            <label className="hud-label">Temperature</label>
            <span className="text-cyan-300 text-xs font-hud">{config?.temperature}</span>
          </div>
          <input
            type="range" min="0" max="1.5" step="0.05"
            className="hud-range"
            style={{ ["--fill" as any]: `${((parseFloat(config?.temperature || "0.7")) / 1.5) * 100}%` }}
            value={parseFloat(config?.temperature || "0.7")}
            onChange={(e) => setPref("temperature", e.target.value)}
          />
          <p className="text-[11px] text-cyan-600">Lower = precise &amp; factual. Higher = creative.</p>
        </div>
        <div>
          <label className="hud-label block mb-1.5">Response length</label>
          <select
            className="hud-input"
            value={config?.response_length || "1024"}
            onChange={(e) => setPref("response_length", e.target.value)}
          >
            <option value="256">Short — 256 tokens</option>
            <option value="512">Compact — 512 tokens</option>
            <option value="1024">Standard — 1024 tokens</option>
            <option value="2048">Detailed — 2048 tokens</option>
            <option value="4096">Extended — 4096 tokens</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="hud-label block mb-1.5">Your title</label>
            <input
              className="hud-input"
              value={config?.user_name || ""}
              onChange={(e) => setPref("user_name", e.target.value)}
              placeholder="Sir"
            />
          </div>
          <div>
            <label className="hud-label block mb-1.5">City (weather/news)</label>
            <input
              className="hud-input"
              value={config?.city || ""}
              onChange={(e) => setPref("city", e.target.value)}
              placeholder="Mumbai"
            />
          </div>
        </div>
      </section>
    </div>
  );
}

/* -------------------------------- Voice tab -------------------------------- */

function VoiceTab() {
  const { config, refreshConfig, notify, speak, stopSpeaking, speaking, micPermission, setVolume, volume } = useJarvis();
  const [voices, setVoices] = useState<VoiceInfo[] | null>(null);
  const [voicesBusy, setVoicesBusy] = useState(false);
  const [voicesError, setVoicesError] = useState<string | null>(null);
  const [testBusy, setTestBusy] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const previewRef = useRef<HTMLAudioElement | null>(null);

  const fetchVoices = async () => {
    setVoicesBusy(true);
    setVoicesError(null);
    const res = await api.fetchVoices();
    setVoicesBusy(false);
    if (res.ok && res.voices) {
      setVoices(res.voices);
      notify(`Fetched ${res.voices.length} voices from your ElevenLabs account.`, "ok");
    } else {
      setVoicesError(res.error || "Failed to fetch voices.");
    }
  };

  const selectVoice = async (v: VoiceInfo) => {
    const res = await api.saveVoice(v.voice_id, v.name);
    notify(res.ok ? res.message! : res.error || "Failed.", res.ok ? "ok" : "error");
    refreshConfig();
  };

  const testVoice = async () => {
    setTestBusy(true);
    await speak(
      "Good evening. All JARVIS systems are now fully operational. Voice synthesis is online.",
      { force: true }
    );
    setTestBusy(false);
  };

  const playPreview = (url: string) => {
    if (previewUrl === url) {
      previewRef.current?.pause();
      setPreviewUrl(null);
      return;
    }
    if (!previewRef.current) previewRef.current = new Audio();
    previewRef.current.src = url;
    previewRef.current.play().catch(() => {});
    previewRef.current.onended = () => setPreviewUrl(null);
    setPreviewUrl(url);
  };

  const setPref = async (key: string, value: string) => {
    await api.updateConfig({ [key]: value });
    refreshConfig();
  };

  const slider = (label: string, key: string, min: number, max: number, step: number) => {
    const val = parseFloat(config?.[key] || "1");
    return (
      <div>
        <div className="flex justify-between mb-1">
          <label className="hud-label">{label}</label>
          <span className="text-cyan-300 text-xs font-hud">{val.toFixed(2)}</span>
        </div>
        <input
          type="range" min={min} max={max} step={step}
          className="hud-range"
          style={{ ["--fill" as any]: `${((val - min) / (max - min)) * 100}%` }}
          value={val}
          onChange={(e) => setPref(key, e.target.value)}
        />
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <section>
        <h3 className="font-hud text-[11px] tracking-[0.25em] text-cyan-300 mb-3">ELEVENLABS VOICE SYNTHESIS</h3>
        <KeyManager
          service="elevenlabs"
          label="ElevenLabs"
          keySet={!!config?.elevenlabsKeySet}
          masked={config?.elevenlabsKeyMasked ?? null}
          source={config?.elevenlabsKeySource ?? null}
          onChanged={refreshConfig}
        />
      </section>

      <section className="border-t border-cyan-500/10 pt-4">
        <div className="flex items-center justify-between mb-2">
          <label className="hud-label">Voice selection</label>
          <button className="hud-btn !py-1.5" onClick={fetchVoices} disabled={voicesBusy || !config?.elevenlabsKeySet}>
            {voicesBusy ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
            Fetch voices
          </button>
        </div>
        {voicesError && <StatusLine result={{ ok: false, text: voicesError }} />}
        {config?.elevenlabs_voice_id && (
          <p className="text-[11px] text-cyan-600 mb-2">
            Active voice: <span className="text-cyan-300">{config.elevenlabs_voice_name}</span>
            <span className="font-mono text-cyan-600"> ({config.elevenlabs_voice_id})</span>
          </p>
        )}
        {voices && (
          <div className="max-h-56 overflow-y-auto hud-scroll border border-cyan-500/15">
            {voices.map((v) => (
              <div
                key={v.voice_id}
                className={`flex items-center gap-2 px-3 py-2 border-b border-cyan-500/10 ${
                  config?.elevenlabs_voice_id === v.voice_id ? "bg-cyan-500/10" : ""
                }`}
              >
                <div className="flex-1 min-w-0">
                  <div className="text-sm text-cyan-100 truncate">
                    {v.name}
                    {v.category && <span className="text-cyan-600 text-[10px] ml-2 uppercase tracking-widest">{v.category}</span>}
                  </div>
                  <div className="font-mono text-[10px] text-cyan-600 truncate">{v.voice_id}</div>
                </div>
                {v.preview_url && (
                  <button className="hud-btn !px-2 !py-1" onClick={() => playPreview(v.preview_url!)} title="Play preview">
                    {previewUrl === v.preview_url ? <Square size={11} /> : <Play size={11} />}
                  </button>
                )}
                <button
                  className={`hud-btn !px-2 !py-1 ${config?.elevenlabs_voice_id === v.voice_id ? "active" : ""}`}
                  onClick={() => selectVoice(v)}
                  title="Use this voice"
                >
                  {config?.elevenlabs_voice_id === v.voice_id ? <Check size={11} /> : "Use"}
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex gap-2 mt-3">
          <button
            className="hud-btn"
            onClick={testVoice}
            disabled={testBusy || !config?.elevenlabs_voice_id || speaking}
          >
            {testBusy || speaking ? <Loader2 size={12} className="animate-spin" /> : <Volume2 size={12} />}
            Test voice
          </button>
          {speaking && (
            <button className="hud-btn danger" onClick={stopSpeaking}>
              <Square size={12} /> Stop speech
            </button>
          )}
        </div>
        <p className="text-[11px] text-cyan-600 mt-1.5">
          Generates real speech with your selected voice and plays it. Voices persist across restarts.
        </p>
      </section>

      <section className="border-t border-cyan-500/10 pt-4 space-y-4">
        {slider("Speech speed", "voice_speed", 0.7, 1.2, 0.05)}
        {slider("Stability", "voice_stability", 0, 1, 0.05)}
        {slider("Similarity boost", "voice_similarity", 0, 1, 0.05)}
        <div>
          <div className="flex justify-between mb-1">
            <label className="hud-label">Playback volume</label>
            <span className="text-cyan-300 text-xs font-hud">{Math.round(volume * 100)}%</span>
          </div>
          <input
            type="range" min="0" max="1" step="0.05"
            className="hud-range"
            style={{ ["--fill" as any]: `${volume * 100}%` }}
            value={volume}
            onChange={(e) => setVolume(parseFloat(e.target.value))}
          />
        </div>
        <div className="flex items-center justify-between">
          <div>
            <div className="hud-label">Auto-speak replies</div>
            <p className="text-[11px] text-cyan-600">Speak every JARVIS response aloud</p>
          </div>
          <button
            className={`hud-toggle ${config?.auto_speak === "true" ? "on" : ""}`}
            onClick={() => setPref("auto_speak", config?.auto_speak === "true" ? "false" : "true")}
          />
        </div>
        <div className="flex items-center justify-between">
          <div>
            <div className="hud-label">Speech recognition</div>
            <p className="text-[11px] text-cyan-600">Web Speech API (browser-native STT)</p>
          </div>
          <span className={`status-dot ${micPermission === "granted" ? "on" : micPermission === "denied" ? "err" : ""}`} />
        </div>
      </section>
    </div>
  );
}

/* -------------------------------- Wake tab --------------------------------- */

function WakeTab() {
  const { config, refreshConfig, wakeEnabled, toggleWake, micPermission, state } = useJarvis();
  const setPref = async (key: string, value: string) => {
    await api.updateConfig({ [key]: value });
    refreshConfig();
  };
  const sensitivity = parseFloat(config?.wake_sensitivity || "0.6");
  const srSupported =
    typeof window !== "undefined" &&
    !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

  return (
    <div className="space-y-6">
      <section>
        <h3 className="font-hud text-[11px] tracking-[0.25em] text-cyan-300 mb-3">&quot;HEY JARVIS&quot; ACTIVATION</h3>
        <div className="flex items-center justify-between">
          <div>
            <div className="hud-label">Wake-word engine</div>
            <p className="text-[11px] text-cyan-600">
              {srSupported
                ? "Continuous on-page speech spotting via the browser SpeechRecognition engine."
                : "Not supported in this browser — use Chrome/Edge, or the Android app."}
            </p>
          </div>
          <button
            className={`hud-toggle ${wakeEnabled ? "on" : ""}`}
            onClick={toggleWake}
            disabled={!srSupported}
          />
        </div>
        <div className="mt-3 hud-panel px-3 py-2 flex items-center justify-between">
          <span className="hud-label">Listening status</span>
          <span className="flex items-center gap-2 text-xs">
            <span className={`status-dot ${wakeEnabled ? "on" : ""}`} />
            <span className="text-cyan-200 font-hud text-[10px] tracking-widest">
              {!srSupported ? "UNSUPPORTED" : wakeEnabled ? (state === "SLEEPING" ? "SLEEPING" : "MONITORING") : "OFF"}
            </span>
          </span>
        </div>
        <div className="mt-2 hud-panel px-3 py-2 flex items-center justify-between">
          <span className="hud-label">Microphone permission</span>
          <span className={`status-dot ${micPermission === "granted" ? "on" : micPermission === "denied" ? "err" : ""}`} />
        </div>
      </section>

      <section className="border-t border-cyan-500/10 pt-4">
        <div className="flex justify-between mb-1">
          <label className="hud-label">Sensitivity</label>
          <span className="text-cyan-300 text-xs font-hud">{sensitivity.toFixed(2)}</span>
        </div>
        <input
          type="range" min="0.2" max="0.9" step="0.05"
          className="hud-range"
          style={{ ["--fill" as any]: `${((sensitivity - 0.2) / 0.7) * 100}%` }}
          value={sensitivity}
          onChange={(e) => setPref("wake_sensitivity", e.target.value)}
        />
        <p className="text-[11px] text-cyan-600">
          Higher = requires the exact phrase &quot;Hey JARVIS&quot;. Lower = also reacts to &quot;JARVIS&quot; alone (more false triggers).
        </p>
      </section>

      <section className="border-t border-cyan-500/10 pt-4">
        <label className="hud-label block mb-2">Voice commands</label>
        <div className="grid grid-cols-2 gap-1.5 text-[12px]">
          {[
            ["Hey JARVIS", "activate + command"],
            ["Stop listening", "back to standby"],
            ["Go to sleep", "low-power mode"],
            ["Wake up", "exit sleep"],
            ["Cancel that", "abort operation"],
            ["Repeat that", "replay last reply"],
            ["Speak louder", "volume +20%"],
            ["Stop speaking", "mute playback"],
          ].map(([cmd, desc]) => (
            <div key={cmd} className="hud-panel px-2.5 py-1.5">
              <span className="text-cyan-200">&quot;{cmd}&quot;</span>
              <span className="text-cyan-600 block text-[10px]">{desc}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-cyan-500/10 pt-4 space-y-2">
        <label className="hud-label">Background listening</label>
        <p className="text-[12px] text-cyan-100/70 leading-relaxed">
          <strong className="text-cyan-300">Web:</strong> browsers intentionally restrict background microphone access.
          JARVIS keeps monitoring while this tab is open and re-arms automatically when you return (a screen Wake Lock is requested).
          If the OS suspends the tab, monitoring pauses — that is a platform restriction, not a bug.
        </p>
        <p className="text-[12px] text-cyan-100/70 leading-relaxed">
          <strong className="text-cyan-300">Android app:</strong> the native build runs a real foreground
          microphone service (Kotlin, persistent notification, Android 14 <code>foregroundServiceType=&quot;microphone&quot;</code>)
          that keeps spotting &quot;Hey JARVIS&quot; while you use other apps. See the Android tab.
        </p>
      </section>
    </div>
  );
}

/* ------------------------------- Memory tab -------------------------------- */

function MemoryTab() {
  const { notify, clearConversations } = useJarvis();
  const [items, setItems] = useState<MemoryRow[]>([]);
  const [q, setQ] = useState("");
  const [newMemory, setNewMemory] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editText, setEditText] = useState("");

  const load = useCallback(async (query?: string) => {
    const res = await api.listMemories(query);
    if (res.ok && res.memories) setItems(res.memories);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4">
      <h3 className="font-hud text-[11px] tracking-[0.25em] text-cyan-300">LONG-TERM MEMORY BANK</h3>
      <div className="flex gap-2">
        <input
          className="hud-input"
          placeholder="Search memory…"
          value={q}
          onChange={(e) => { setQ(e.target.value); load(e.target.value); }}
        />
      </div>
      <div className="flex gap-2">
        <input
          className="hud-input"
          placeholder="Teach JARVIS a fact… (no passwords/OTPs)"
          value={newMemory}
          onChange={(e) => setNewMemory(e.target.value)}
        />
        <button
          className="hud-btn shrink-0"
          disabled={!newMemory.trim()}
          onClick={async () => {
            const res = await api.addMemory(newMemory.trim());
            notify(res.ok ? "Memory saved." : res.error || "Failed.", res.ok ? "ok" : "error");
            if (res.ok) { setNewMemory(""); load(q); }
          }}
        >
          <Plus size={12} /> Add
        </button>
      </div>

      <div className="max-h-64 overflow-y-auto hud-scroll space-y-2">
        {items.length === 0 && (
          <p className="text-cyan-600 text-sm">No memories yet. JARVIS saves important facts automatically during conversations.</p>
        )}
        {items.map((m) => (
          <div key={m.id} className="hud-panel px-3 py-2">
            {editing === m.id ? (
              <div className="space-y-2">
                <textarea className="hud-input" rows={2} value={editText} onChange={(e) => setEditText(e.target.value)} />
                <div className="flex gap-2">
                  <button
                    className="hud-btn !py-1"
                    onClick={async () => {
                      const res = await api.editMemory(m.id, editText, m.category);
                      notify(res.ok ? "Memory updated." : res.error || "Failed.", res.ok ? "ok" : "error");
                      setEditing(null);
                      load(q);
                    }}
                  >
                    <Save size={11} /> Save
                  </button>
                  <button className="hud-btn !py-1" onClick={() => setEditing(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <span className="text-[9px] font-hud tracking-[0.2em] text-cyan-500 uppercase">{m.category}</span>
                  <p className="text-sm text-cyan-100/90">{m.content}</p>
                </div>
                <button
                  className="text-cyan-500 hover:text-cyan-200 shrink-0 mt-0.5"
                  onClick={() => { setEditing(m.id); setEditText(m.content); }}
                >
                  <Pencil size={13} />
                </button>
                <button
                  className="text-red-400/70 hover:text-red-300 shrink-0 mt-0.5"
                  onClick={async () => {
                    await api.deleteMemory(m.id);
                    load(q);
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="border-t border-cyan-500/10 pt-3 flex flex-wrap gap-2">
        <button
          className="hud-btn danger"
          onClick={async () => {
            if (!confirm("Delete ALL memories?")) return;
            const res = await api.clearMemories();
            notify(res.ok ? "All memories cleared." : res.error || "Failed.", res.ok ? "ok" : "error");
            load();
          }}
        >
          <Trash2 size={12} /> Clear all memory
        </button>
        <button
          className="hud-btn danger"
          onClick={() => {
            if (confirm("Clear ALL conversation history?")) clearConversations();
          }}
        >
          <Trash2 size={12} /> Clear conversations
        </button>
      </div>
    </div>
  );
}

/* ------------------------------ Application tab ---------------------------- */

function AppTab() {
  const { config, refreshConfig, notify } = useJarvis();
  const [health, setHealth] = useState<{ ok: boolean; latencyMs: number } | null>(null);
  const setPref = async (key: string, value: string) => {
    await api.updateConfig({ [key]: value });
    refreshConfig();
  };

  return (
    <div className="space-y-5">
      <h3 className="font-hud text-[11px] tracking-[0.25em] text-cyan-300">APPLICATION SYSTEMS</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="hud-label block mb-1.5">Interface theme</label>
          <select className="hud-input" value={config?.theme || "cyan"} onChange={(e) => setPref("theme", e.target.value)}>
            <option value="cyan">Cyan hologram (default)</option>
            <option value="azure">Azure protocol</option>
            <option value="emerald">Emerald stealth</option>
          </select>
        </div>
        <div>
          <label className="hud-label block mb-1.5">Language (speech + replies)</label>
          <select className="hud-input" value={config?.language || "en-US"} onChange={(e) => setPref("language", e.target.value)}>
            <option value="en-US">English (US)</option>
            <option value="en-GB">English (UK)</option>
            <option value="en-IN">English (India)</option>
            <option value="hi-IN">Hindi</option>
          </select>
        </div>
      </div>
      <div className="flex items-center justify-between">
        <div>
          <div className="hud-label">Interface animations</div>
          <p className="text-[11px] text-cyan-600">HUD rings, particles, reactor pulse</p>
        </div>
        <button
          className={`hud-toggle ${config?.animations === "true" ? "on" : ""}`}
          onClick={() => setPref("animations", config?.animations === "true" ? "false" : "true")}
        />
      </div>
      <div className="flex items-center justify-between">
        <div>
          <div className="hud-label">Notifications</div>
          <p className="text-[11px] text-cyan-600">System toast notifications</p>
        </div>
        <button
          className={`hud-toggle ${config?.notifications === "true" ? "on" : ""}`}
          onClick={() => setPref("notifications", config?.notifications === "true" ? "false" : "true")}
        />
      </div>
      <div className="border-t border-cyan-500/10 pt-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="hud-label">Backend connection</div>
            <p className="text-[11px] text-cyan-600">
              {health ? (health.ok ? `Online · ${health.latencyMs} ms` : "Unreachable") : "Not checked"}
            </p>
          </div>
          <button
            className="hud-btn"
            onClick={async () => {
              const h = await api.health();
              setHealth(h);
              notify(h.ok ? `Backend online (${h.latencyMs} ms).` : "Backend unreachable.", h.ok ? "ok" : "error");
            }}
          >
            <PlugZap size={12} /> Check
          </button>
        </div>
      </div>
      <div className="hud-panel px-3 py-2 flex items-center justify-between">
        <span className="hud-label">App version</span>
        <span className="font-hud text-cyan-200 text-xs">JARVIS 2.0.0</span>
      </div>
    </div>
  );
}

/* ------------------------------- Security tab ------------------------------ */

function SecurityTab() {
  const { config, refreshConfig, notify, emergencyStop, micPermission } = useJarvis();
  const [sessionId] = useState(() => Math.random().toString(36).slice(2, 10).toUpperCase());

  return (
    <div className="space-y-5">
      <h3 className="font-hud text-[11px] tracking-[0.25em] text-cyan-300">SECURITY MATRIX</h3>

      <div className="hud-panel px-3 py-3 space-y-2 text-[12px] text-cyan-100/80">
        <p><strong className="text-cyan-300">Credential vault:</strong> API keys are encrypted with AES-256-GCM and stored only in the server-side database. They are never included in the browser JavaScript bundle and never sent to any third party other than Groq / ElevenLabs.</p>
        <p><strong className="text-cyan-300">Session:</strong> {sessionId} · {typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 60) : ""}…</p>
        <p><strong className="text-cyan-300">Tool sandbox:</strong> the agent can only call the allowlisted tool registry (search, weather, memory, notes, documents…). No unrestricted shell access exists.</p>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between hud-panel px-3 py-2">
          <span className="hud-label">Groq key</span>
          <span className="text-xs text-cyan-200 font-mono">{config?.groqKeyMasked || "not set"}</span>
        </div>
        <div className="flex items-center justify-between hud-panel px-3 py-2">
          <span className="hud-label">ElevenLabs key</span>
          <span className="text-xs text-cyan-200 font-mono">{config?.elevenlabsKeyMasked || "not set"}</span>
        </div>
        <div className="flex items-center justify-between hud-panel px-3 py-2">
          <span className="hud-label">Microphone</span>
          <span className="text-xs text-cyan-200">{micPermission}</span>
        </div>
      </div>

      <button className="hud-btn danger w-full" onClick={emergencyStop}>
        <OctagonX size={13} /> Emergency stop — halt all operations
      </button>

      <div className="border-t border-red-500/20 pt-4 space-y-2">
        <div className="hud-label !text-red-400">Danger zone</div>
        <button
          className="hud-btn danger w-full"
          onClick={async () => {
            if (!confirm("Reset ALL preferences (keys are kept)?")) return;
            for (const k of ["temperature", "response_length", "voice_speed", "voice_stability", "voice_similarity", "auto_speak", "wake_sensitivity", "theme", "animations", "language", "notifications", "city", "user_name"]) {
              await api.updateConfig({ [k]: "" });
            }
            refreshConfig();
            notify("Preferences reset.", "ok");
          }}
        >
          Reset settings to defaults
        </button>
        <button
          className="hud-btn danger w-full"
          onClick={async () => {
            if (!confirm("DELETE API keys + all memories + all conversations? This cannot be undone.")) return;
            await api.deleteKey("groq");
            await api.deleteKey("elevenlabs");
            await api.clearMemories();
            await api.clearConversations();
            refreshConfig();
            notify("Full factory reset complete.", "ok");
          }}
        >
          <Trash2 size={12} /> Factory reset (keys + data)
        </button>
      </div>
    </div>
  );
}

/* ------------------------------- Android tab ------------------------------- */

function AndroidTab() {
  const [app, setApp] = useState<AppInfo | null>(null);
  const { notify } = useJarvis();

  const load = async () => {
    const res = await api.appVersion();
    if (res.ok && res.app) setApp(res.app);
  };
  useEffect(() => {
    load();
  }, []);

  const fmtSize = (bytes: number) =>
    bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;

  return (
    <div className="space-y-5">
      <h3 className="font-hud text-[11px] tracking-[0.25em] text-cyan-300">ANDROID APPLICATION</h3>

      <div className="hud-panel p-4 text-center">
        <div className="font-hud text-cyan-200 text-lg glow-text">JARVIS Android App</div>
        <div className="hud-label mt-1">Version {app?.version || "1.0.0"}</div>
        <div className="text-[11px] text-cyan-600 mt-1">
          {app?.available
            ? `Compiled APK ready · ${fmtSize(app.sizeBytes)} · built ${new Date(app.builtAt!).toLocaleDateString()}`
            : "APK not compiled yet in this deployment"}
        </div>
        {app?.available ? (
          <a href="/api/app/download" download className="hud-btn active w-full mt-3 !py-3">
            <Download size={14} /> Download APK
          </a>
        ) : (
          <button
            className="hud-btn w-full mt-3 !py-3"
            onClick={() =>
              notify(
                "APK not built yet. Push this repo to GitHub — the workflow .github/workflows/build-apk.yml compiles the real APK automatically (see android-app/).",
                "info"
              )
            }
          >
            <Download size={14} /> Download APK
          </button>
        )}
      </div>

      {!app?.available && (
        <div className="hud-panel px-3 py-3 text-[12px] text-cyan-100/80 space-y-2">
          <p><strong className="text-cyan-300">Why no APK here?</strong> This sandbox has no Android SDK/JDK, so the APK cannot be compiled in-place. The complete native project is included at <code>android-app/</code>.</p>
          <p><strong className="text-cyan-300">One-command build:</strong> push the repo to GitHub → the workflow <code>.github/workflows/build-apk.yml</code> builds the debug APK with Gradle and uploads it as an artifact. Drop the artifact into <code>public/apk/jarvis.apk</code> and this button becomes a live download.</p>
        </div>
      )}

      <section>
        <label className="hud-label block mb-2">Release notes</label>
        <ul className="text-[12px] text-cyan-100/80 space-y-1 list-disc list-inside">
          {(app?.releaseNotes || []).map((n, i) => <li key={i}>{n}</li>)}
        </ul>
      </section>

      <section>
        <label className="hud-label block mb-2">Installation guide</label>
        <ol className="text-[12px] text-cyan-100/80 space-y-1.5 list-decimal list-inside">
          <li>Download the APK on your Android phone.</li>
          <li>Tap it → allow &quot;Install unknown apps&quot; for your browser when Android asks (normal sideload confirmation).</li>
          <li>Open JARVIS — the same HUD loads in the app shell.</li>
          <li>Grant microphone permission when prompted (needed for &quot;Hey JARVIS&quot;).</li>
          <li>Enable the wake-word toggle — the foreground service starts with a persistent notification.</li>
          <li>Optional: Settings → Battery → unrestricted for JARVIS to keep listening longer.</li>
        </ol>
      </section>

      <section>
        <label className="hud-label block mb-2">Native capabilities</label>
        <ul className="text-[12px] text-cyan-100/80 space-y-1 list-disc list-inside">
          <li>Kotlin foreground microphone service (Android 14 <code>foregroundServiceType=&quot;microphone&quot;</code>)</li>
          <li>Persistent notification with live mic indicator</li>
          <li>On-device wake-word loop via SpeechRecognizer</li>
          <li>RECORD_AUDIO / FOREGROUND_SERVICE / POST_NOTIFICATIONS permissions declared</li>
          <li>Capacitor WebView shell — same HUD, chat, settings, backend</li>
        </ul>
        <button className="hud-btn mt-3" onClick={load}>
          <RefreshCw size={12} /> Check for updates
        </button>
      </section>
    </div>
  );
}

/* ------------------------------ settings shell ----------------------------- */

export default function SettingsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("ai");
  if (!open) return null;

  return (
    <div className="settings-overlay" onClick={onClose}>
      <div className="settings-shell hud-panel !bg-[#03101695]" onClick={(e) => e.stopPropagation()}>
        {/* sidebar */}
        <div className="w-[168px] sm:w-[200px] border-r border-cyan-500/15 flex flex-col shrink-0">
          <div className="px-4 py-4 border-b border-cyan-500/15">
            <div className="font-hud text-xs tracking-[0.25em] text-cyan-300 glow-text">SETTINGS</div>
            <div className="hud-label mt-1 !text-[8px]">Control deck</div>
          </div>
          <nav className="flex-1 overflow-y-auto hud-scroll py-2">
            {TABS.map((t) => (
              <button
                key={t.id}
                className={`settings-tab ${tab === t.id ? "active" : ""}`}
                onClick={() => setTab(t.id)}
              >
                {t.icon}
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            ))}
          </nav>
          <div className="p-3 border-t border-cyan-500/15">
            <button className="hud-btn w-full" onClick={onClose}>
              <X size={12} /> Close
            </button>
          </div>
        </div>

        {/* content */}
        <div className="flex-1 overflow-y-auto hud-scroll p-4 sm:p-6">
          {tab === "ai" && <AiTab />}
          {tab === "voice" && <VoiceTab />}
          {tab === "wake" && <WakeTab />}
          {tab === "memory" && <MemoryTab />}
          {tab === "app" && <AppTab />}
          {tab === "security" && <SecurityTab />}
          {tab === "android" && <AndroidTab />}
        </div>
      </div>
    </div>
  );
}
