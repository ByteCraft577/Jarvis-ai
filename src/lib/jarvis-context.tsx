"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  api,
  type ConversationRow,
  type MessageRow,
  type PublicConfig,
  type TaskRow,
} from "@/lib/client-api";

export type JarvisState =
  | "IDLE"
  | "SLEEPING"
  | "LISTENING"
  | "WAKE_WORD_DETECTED"
  | "THINKING"
  | "PLANNING"
  | "EXECUTING"
  | "SPEAKING"
  | "ERROR";

export type ChatMsg = {
  id: string;
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
  error?: boolean;
  toolCalls?: {
    name: string;
    args?: Record<string, unknown>;
    ok?: boolean;
    preview?: string;
    running?: boolean;
  }[];
};

export type Toast = { id: number; text: string; kind: "info" | "error" | "ok" };

type Ctx = {
  state: JarvisState;
  setState: (s: JarvisState) => void;
  config: PublicConfig | null;
  refreshConfig: () => Promise<void>;
  messages: ChatMsg[];
  conversationId: string | null;
  conversations: ConversationRow[];
  selectConversation: (id: string) => Promise<void>;
  newConversation: () => void;
  deleteConversation: (id: string) => Promise<void>;
  clearConversations: () => Promise<void>;
  busy: boolean;
  send: (text: string) => Promise<void>;
  regenerate: () => Promise<void>;
  stopGeneration: () => void;
  currentTask: TaskRow | null;
  speak: (text: string, opts?: { force?: boolean }) => Promise<void>;
  stopSpeaking: () => void;
  speaking: boolean;
  wakeEnabled: boolean;
  toggleWake: () => Promise<void>;
  micPermission: "unknown" | "granted" | "denied";
  startDictation: (onText: (t: string, isFinal: boolean) => void) => void;
  stopDictation: () => void;
  dictating: boolean;
  levelRef: React.MutableRefObject<number>;
  volume: number;
  setVolume: (v: number) => void;
  emergencyStop: () => Promise<void>;
  toasts: Toast[];
  notify: (text: string, kind?: Toast["kind"]) => void;
  lastAssistantText: string;
};

const JarvisCtx = createContext<Ctx | null>(null);

export function useJarvis(): Ctx {
  const ctx = useContext(JarvisCtx);
  if (!ctx) throw new Error("useJarvis must be used inside JarvisProvider");
  return ctx;
}

/* ------------------------------ wake matching ------------------------------ */

function matchesWake(text: string, sensitivity: number): boolean {
  const t = text.toLowerCase();
  const strong = /(hey|hai|hay|he|ok|okay|yo)[\s,.'-]*jarvis/.test(t);
  const loose = /\b(jarvis|jarvus|jarvas|jervis|service)\b/.test(t);
  if (sensitivity >= 0.75) return strong;
  if (sensitivity >= 0.45) return strong || /\bjarvis\b/.test(t);
  return strong || loose;
}

function stripForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " (code block omitted) ")
    .replace(/https?:\/\/\S+/g, " link ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_#>`|-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 900);
}

/* -------------------------------- provider --------------------------------- */

export function JarvisProvider({ children }: { children: React.ReactNode }) {
  const [state, setStateRaw] = useState<JarvisState>("IDLE");
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ConversationRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [currentTask, setCurrentTask] = useState<TaskRow | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [wakeEnabled, setWakeEnabled] = useState(false);
  const [dictating, setDictating] = useState(false);
  const [micPermission, setMicPermission] = useState<"unknown" | "granted" | "denied">("unknown");
  const [volume, setVolumeRaw] = useState(1);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const stateRef = useRef<JarvisState>("IDLE");
  const configRef = useRef<PublicConfig | null>(null);
  const busyRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const conversationIdRef = useRef<string | null>(null);
  const lastAssistantRef = useRef("");
  const levelRef = useRef(0);

  // audio
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const speakAnalyserRef = useRef<AnalyserNode | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  // wake word
  const recRef = useRef<any>(null);
  const wakeActiveRef = useRef(false);
  const commandModeRef = useRef(false);
  const sleepRef = useRef(false);
  const commandTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dictationCbRef = useRef<((t: string, isFinal: boolean) => void) | null>(null);
  const wakeLockRef = useRef<any>(null);

  const setState = useCallback((s: JarvisState) => {
    stateRef.current = s;
    setStateRaw(s);
  }, []);

  const notify = useCallback((text: string, kind: Toast["kind"] = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200);
  }, []);

  /* ------------------------------ audio plumbing ----------------------------- */

  const ensureAudioCtx = useCallback(() => {
    if (!audioCtxRef.current) {
      const AC =
        window.AudioContext || (window as any).webkitAudioContext;
      if (AC) audioCtxRef.current = new AC();
    }
    if (audioCtxRef.current?.state === "suspended") {
      audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }, []);

  const beep = useCallback(
    (freqA = 880, freqB = 1320, dur = 0.16) => {
      const ac = ensureAudioCtx();
      if (!ac) return;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freqA, ac.currentTime);
      osc.frequency.exponentialRampToValueAtTime(freqB, ac.currentTime + dur);
      gain.gain.setValueAtTime(0.0001, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.18, ac.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
      osc.connect(gain).connect(ac.destination);
      osc.start();
      osc.stop(ac.currentTime + dur + 0.02);
    },
    [ensureAudioCtx]
  );

  const ensureMicAnalyser = useCallback(async () => {
    if (micStreamRef.current) return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      micStreamRef.current = stream;
      const ac = ensureAudioCtx();
      if (ac) {
        const src = ac.createMediaStreamSource(stream);
        const analyser = ac.createAnalyser();
        analyser.fftSize = 512;
        src.connect(analyser);
        micAnalyserRef.current = analyser;
      }
      setMicPermission("granted");
      return true;
    } catch {
      setMicPermission("denied");
      return false;
    }
  }, [ensureAudioCtx]);

  const releaseMic = useCallback(() => {
    if (!wakeActiveRef.current && !dictationCbRef.current) {
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
      micAnalyserRef.current = null;
    }
  }, []);

  /* ------------------------------ text to speech ----------------------------- */

  const stopSpeaking = useCallback(() => {
    const el = audioElRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setSpeaking(false);
    if (stateRef.current === "SPEAKING") setState("IDLE");
  }, [setState]);

  const speak = useCallback(
    async (text: string, opts?: { force?: boolean }) => {
      const cfg = configRef.current;
      if (!opts?.force && cfg?.auto_speak !== "true") return;
      if (!cfg?.elevenlabsKeySet) return;
      const clean = stripForSpeech(text);
      if (!clean) return;
      stopSpeaking();
      const prevState = stateRef.current;
      setState("SPEAKING");
      setSpeaking(true);
      try {
        const blob = await api.ttsBlob(clean);
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        if (!audioElRef.current) audioElRef.current = new Audio();
        const el = audioElRef.current;
        el.src = url;
        el.volume = Math.min(1, Math.max(0, volume));
        const ac = ensureAudioCtx();
        if (ac && !speakAnalyserRef.current) {
          try {
            const src = ac.createMediaElementSource(el);
            const analyser = ac.createAnalyser();
            analyser.fftSize = 512;
            src.connect(analyser).connect(ac.destination);
            speakAnalyserRef.current = analyser;
          } catch {
            /* element already wired */
          }
        }
        el.onended = () => {
          setSpeaking(false);
          if (stateRef.current === "SPEAKING") {
            setState(wakeActiveRef.current ? "LISTENING" : "IDLE");
          }
        };
        el.onerror = () => {
          setSpeaking(false);
          if (stateRef.current === "SPEAKING") setState("IDLE");
        };
        await el.play();
      } catch (e) {
        setSpeaking(false);
        setState("IDLE");
        notify(`Voice synthesis failed: ${(e as Error).message}`, "error");
        if (prevState === "SPEAKING") setState("IDLE");
      }
    },
    [ensureAudioCtx, notify, setState, stopSpeaking, volume]
  );

  /* ------------------------------- chat pipeline ----------------------------- */

  const pushMessage = useCallback((msg: ChatMsg) => {
    setMessages((m) => [...m, msg]);
  }, []);

  const patchStreaming = useCallback(
    (fn: (m: ChatMsg) => ChatMsg) => {
      setMessages((list) =>
        list.map((m) => (m.streaming ? fn(m) : m))
      );
    },
    []
  );

  const runChat = useCallback(
    async (payload: { message?: string; regenerate?: boolean }) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      const abort = new AbortController();
      abortRef.current = abort;
      const assistantId = `a_${Date.now()}`;
      pushMessage({
        id: assistantId,
        role: "assistant",
        content: "",
        streaming: true,
        toolCalls: [],
      });
      setState("THINKING");
      let finalText = "";
      let gotError: string | null = null;

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversationId: conversationIdRef.current,
            ...payload,
          }),
          signal: abort.signal,
        });
        if (!res.ok || !res.body) {
          const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
          throw new Error(err.error || `Backend error ${res.status}`);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        const handle = (ev: any) => {
          if (ev.type === "state") {
            if (!busyRef.current) return;
            setState(ev.state);
          } else if (ev.type === "delta") {
            finalText += ev.text;
            patchStreaming((m) => ({ ...m, content: m.content + ev.text }));
          } else if (ev.type === "tool") {
            patchStreaming((m) => {
              const tools = [...(m.toolCalls || [])];
              if (ev.status === "start") {
                let args: Record<string, unknown> = {};
                try {
                  args = JSON.parse(ev.args || "{}");
                } catch {}
                tools.push({ name: ev.name, args, running: true });
              } else {
                const idx = tools.map((t) => t.name).lastIndexOf(ev.name);
                const runningIdx = tools.findIndex(
                  (t) => t.name === ev.name && t.running
                );
                const target = runningIdx >= 0 ? runningIdx : idx;
                if (target >= 0) {
                  tools[target] = {
                    ...tools[target],
                    running: false,
                    ok: ev.ok,
                    preview: ev.preview,
                  };
                }
              }
              return { ...m, toolCalls: tools };
            });
          } else if (ev.type === "task") {
            setCurrentTask(ev.task as TaskRow);
          } else if (ev.type === "done") {
            finalText = ev.content || finalText;
            if (ev.conversationId) {
              conversationIdRef.current = ev.conversationId;
              setConversationId(ev.conversationId);
            }
            patchStreaming((m) => ({
              ...m,
              content: ev.content || m.content,
              streaming: false,
            }));
          } else if (ev.type === "error") {
            gotError = ev.message;
            patchStreaming((m) => ({
              ...m,
              content: m.content || "",
              error: true,
              streaming: false,
            }));
          }
        };

        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let sep: number;
          while ((sep = buffer.indexOf("\n\n")) >= 0) {
            const frame = buffer.slice(0, sep);
            buffer = buffer.slice(sep + 2);
            const line = frame.split("\n").find((l) => l.startsWith("data:"));
            if (!line) continue;
            try {
              handle(JSON.parse(line.slice(5).trim()));
            } catch {}
          }
        }
      } catch (e) {
        if ((e as Error).name !== "AbortError") {
          gotError = (e as Error).message;
          patchStreaming((m) => ({ ...m, error: true, streaming: false }));
        } else {
          patchStreaming((m) => ({ ...m, streaming: false }));
        }
      }

      busyRef.current = false;
      setBusy(false);
      abortRef.current = null;

      if (gotError) {
        setState("ERROR");
        notify(gotError, "error");
        setTimeout(() => {
          if (stateRef.current === "ERROR") setState("IDLE");
        }, 2600);
      } else if (finalText) {
        lastAssistantRef.current = finalText;
        speak(finalText);
        if (!abort.signal.aborted) {
          setState((audioElRef.current && configRef.current?.auto_speak === "true" && configRef.current?.elevenlabsKeySet) ? "SPEAKING" : "IDLE");
        }
      } else {
        setState("IDLE");
      }
      api.listConversations().then((r) => {
        if (r.ok && r.conversations) setConversations(r.conversations);
      });
    },
    [notify, patchStreaming, pushMessage, setState, speak]
  );

  const send = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean || busyRef.current) return;
      pushMessage({ id: `u_${Date.now()}`, role: "user", content: clean });
      await runChat({ message: clean });
    },
    [pushMessage, runChat]
  );

  const regenerate = useCallback(async () => {
    if (busyRef.current) return;
    setMessages((list) => {
      const copy = [...list];
      while (copy.length && copy[copy.length - 1].role === "assistant") copy.pop();
      return copy;
    });
    await runChat({ regenerate: true });
  }, [runChat]);

  const stopGeneration = useCallback(() => {
    abortRef.current?.abort();
    busyRef.current = false;
    setBusy(false);
    patchStreaming((m) => ({
      ...m,
      streaming: false,
      content: m.content || "(generation stopped)",
    }));
    setState("IDLE");
  }, [patchStreaming, setState]);

  /* ------------------------------ voice commands ----------------------------- */

  const setVolume = useCallback((v: number) => {
    const clamped = Math.min(1, Math.max(0, v));
    setVolumeRaw(clamped);
    if (audioElRef.current) audioElRef.current.volume = clamped;
    api.updateConfig({ voice_volume: String(clamped) });
  }, []);

  const handleVoiceCommand = useCallback(
    (raw: string): boolean => {
      const t = raw.toLowerCase().trim();
      if (/stop speaking|be quiet|silence|quiet\b/.test(t)) {
        stopSpeaking();
        beep(660, 440);
        return true;
      }
      if (/stop listening/.test(t)) {
        commandModeRef.current = false;
        setState("IDLE");
        beep(660, 440);
        return true;
      }
      if (/go to sleep|sleep now/.test(t)) {
        sleepRef.current = true;
        setState("SLEEPING");
        beep(440, 220, 0.3);
        return true;
      }
      if (/wake up/.test(t)) {
        sleepRef.current = false;
        setState("IDLE");
        beep(440, 880);
        return true;
      }
      if (/cancel that|abort|forget it/.test(t)) {
        stopGeneration();
        stopSpeaking();
        beep(520, 320);
        return true;
      }
      if (/repeat that|say that again|again please/.test(t)) {
        if (lastAssistantRef.current) speak(lastAssistantRef.current, { force: true });
        return true;
      }
      if (/speak louder|volume up|louder/.test(t)) {
        const v = Math.min(1, volume + 0.2);
        setVolume(v);
        speak(`Volume increased to ${Math.round(v * 100)} percent.`, { force: true });
        return true;
      }
      if (/speak (quieter|softer)|volume down/.test(t)) {
        const v = Math.max(0.1, volume - 0.2);
        setVolume(v);
        speak(`Volume decreased to ${Math.round(v * 100)} percent.`, { force: true });
        return true;
      }
      return false;
    },
    [beep, setState, setVolume, speak, stopGeneration, stopSpeaking, volume]
  );

  /* ------------------------------- wake engine ------------------------------- */

  const stopWakeEngine = useCallback(() => {
    wakeActiveRef.current = false;
    commandModeRef.current = false;
    if (commandTimeoutRef.current) clearTimeout(commandTimeoutRef.current);
    if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
    try {
      recRef.current?.stop();
    } catch {}
    recRef.current = null;
    if (wakeLockRef.current) {
      wakeLockRef.current.release?.().catch(() => {});
      wakeLockRef.current = null;
    }
    releaseMic();
  }, [releaseMic]);

  const startWakeEngine = useCallback(async () => {
    const SR =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    if (!SR) {
      notify(
        "This browser does not support the Web Speech API. Use Chrome or Edge for wake-word mode, or build the Android app for the native foreground service.",
        "error"
      );
      setWakeEnabled(false);
      return;
    }
    const micOk = await ensureMicAnalyser();
    if (!micOk) {
      notify("Microphone permission denied. Allow microphone access to use the wake word.", "error");
      setWakeEnabled(false);
      return;
    }
    stopWakeEngine();
    wakeActiveRef.current = true;
    sleepRef.current = false;

    // Keep the screen awake while monitoring (best effort).
    try {
      wakeLockRef.current = await (navigator as any).wakeLock?.request("screen");
    } catch {}

    const spawn = () => {
      if (!wakeActiveRef.current) return;
      const rec = new SR();
      recRef.current = rec;
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = configRef.current?.language || "en-US";
      rec.maxAlternatives = 1;

      rec.onresult = (event: any) => {
        // Dictation mode (chat mic button) takes priority.
        if (dictationCbRef.current) {
          let interim = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const r = event.results[i];
            if (r.isFinal) dictationCbRef.current(r[0].transcript, true);
            else interim += r[0].transcript;
          }
          if (interim) dictationCbRef.current(interim, false);
          return;
        }

        let transcript = "";
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript + " ";
        }
        const sensitivity = parseFloat(configRef.current?.wake_sensitivity || "0.6");

        if (sleepRef.current) {
          if (/wake up/.test(transcript.toLowerCase()) || matchesWake(transcript, sensitivity)) {
            sleepRef.current = false;
            setState("WAKE_WORD_DETECTED");
            beep(440, 990);
            setTimeout(() => setState("IDLE"), 900);
          }
          return;
        }

        if (!commandModeRef.current && matchesWake(transcript, sensitivity)) {
          commandModeRef.current = true;
          setState("WAKE_WORD_DETECTED");
          beep(880, 1560);
          setTimeout(() => {
            if (commandModeRef.current && !busyRef.current) setState("LISTENING");
          }, 700);
          if (commandTimeoutRef.current) clearTimeout(commandTimeoutRef.current);
          commandTimeoutRef.current = setTimeout(() => {
            commandModeRef.current = false;
            if (stateRef.current === "LISTENING") {
              beep(520, 260);
              setState("IDLE");
            }
          }, 10000);
          return;
        }

        if (commandModeRef.current) {
          // Use the final result after the wake phrase as the command.
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const r = event.results[i];
            if (!r.isFinal) continue;
            let cmd = r[0].transcript.trim();
            // Strip a repeated wake phrase from the command itself.
            cmd = cmd.replace(/(hey|hai|hay|ok|okay)[\s,.'-]*(jarvis|jarvus|jarvas)/i, "").trim();
            if (!cmd) return;
            commandModeRef.current = false;
            if (commandTimeoutRef.current) clearTimeout(commandTimeoutRef.current);
            if (handleVoiceCommand(cmd)) return;
            pushMessage({ id: `u_${Date.now()}`, role: "user", content: cmd });
            runChat({ message: cmd });
            return;
          }
        }
      };

      rec.onerror = (e: any) => {
        if (e?.error === "not-allowed" || e?.error === "service-not-allowed") {
          setMicPermission("denied");
          setWakeEnabled(false);
          wakeActiveRef.current = false;
          setState("ERROR");
          notify("Microphone access was blocked by the browser/OS.", "error");
          setTimeout(() => {
            if (stateRef.current === "ERROR") setState("IDLE");
          }, 2600);
        }
        // 'no-speech' / 'aborted' / 'network' are handled by onend restart.
      };

      rec.onend = () => {
        if (wakeActiveRef.current && !dictationCbRef.current) {
          restartTimerRef.current = setTimeout(spawn, 350);
        }
      };

      try {
        rec.start();
      } catch {
        restartTimerRef.current = setTimeout(spawn, 800);
      }
    };

    spawn();
    notify('Wake-word engine armed. Say "Hey JARVIS".', "ok");
  }, [beep, ensureMicAnalyser, handleVoiceCommand, notify, pushMessage, runChat, setState, stopWakeEngine]);

  const nativeWakeListenerRef = useRef(false);

  /* -------------------------------- dictation -------------------------------- */

  const startDictation = useCallback(
    (onText: (t: string, isFinal: boolean) => void) => {
      const SR =
        (window as any).SpeechRecognition ||
        (window as any).webkitSpeechRecognition;
      if (!SR) {
        notify("Speech recognition is not supported in this browser.", "error");
        return;
      }
      ensureMicAnalyser().then((ok) => {
        if (!ok) {
          notify("Microphone permission denied.", "error");
          return;
        }
        if (wakeActiveRef.current && recRef.current) {
          // Reuse the running recognition: switch it into dictation mode.
          dictationCbRef.current = onText;
          setDictating(true);
          setState("LISTENING");
          return;
        }
        const rec = new SR();
        recRef.current = rec;
        rec.continuous = false;
        rec.interimResults = true;
        rec.lang = configRef.current?.language || "en-US";
        dictationCbRef.current = onText;
        setDictating(true);
        setState("LISTENING");
        rec.onresult = (event: any) => {
          let interim = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const r = event.results[i];
            if (r.isFinal) dictationCbRef.current?.(r[0].transcript, true);
            else interim += r[0].transcript;
          }
          if (interim) dictationCbRef.current?.(interim, false);
        };
        rec.onend = () => {
          dictationCbRef.current = null;
          setDictating(false);
          if (stateRef.current === "LISTENING") setState("IDLE");
          releaseMic();
          recRef.current = null;
        };
        rec.onerror = () => {
          dictationCbRef.current = null;
          setDictating(false);
          if (stateRef.current === "LISTENING") setState("IDLE");
          releaseMic();
        };
        try {
          rec.start();
        } catch {}
      });
    },
    [ensureMicAnalyser, notify, releaseMic, setState]
  );

  const stopDictation = useCallback(() => {
    const cb = dictationCbRef.current;
    dictationCbRef.current = null;
    setDictating(false);
    if (!wakeActiveRef.current) {
      try {
        recRef.current?.stop();
      } catch {}
      recRef.current = null;
    }
    if (stateRef.current === "LISTENING") setState("IDLE");
    releaseMic();
    void cb;
  }, [releaseMic, setState]);

  const toggleWake = useCallback(async () => {
    // Native path: inside the Capacitor Android shell, drive the real Kotlin
    // foreground microphone service instead of the browser engine.
    const cap = (window as any).Capacitor;
    const nativeWake = cap?.isNativePlatform?.() ? cap?.Plugins?.JarvisWake : null;

    if (wakeEnabled) {
      if (nativeWake) {
        try {
          await nativeWake.stop();
        } catch {}
      } else {
        stopWakeEngine();
      }
      setWakeEnabled(false);
      sleepRef.current = false;
      setState("IDLE");
      await api.updateConfig({ wake_word_enabled: "false" });
      notify("Wake-word monitoring stopped.");
      return;
    }

    setWakeEnabled(true);
    await api.updateConfig({ wake_word_enabled: "true" });

    if (nativeWake) {
      try {
        await nativeWake.start();
        if (!nativeWakeListenerRef.current) {
          nativeWakeListenerRef.current = true;
          nativeWake.addListener("wake", () => {
            beep(880, 1560);
            setState("WAKE_WORD_DETECTED");
            setTimeout(() => {
              setState("LISTENING");
              // Capture the follow-up command via WebView speech recognition.
              const onText = (text: string, isFinal: boolean) => {
                if (!isFinal) return;
                stopDictation();
                const cmd = text.trim();
                if (!cmd) {
                  setState("IDLE");
                  return;
                }
                if (handleVoiceCommand(cmd)) return;
                pushMessage({ id: `u_${Date.now()}`, role: "user", content: cmd });
                runChat({ message: cmd });
              };
              startDictation(onText);
            }, 700);
          });
        }
        notify('Native foreground service armed. Say "Hey JARVIS" — works while you use other apps (subject to Android battery policy).', "ok");
        return;
      } catch (e) {
        notify(`Native service failed: ${(e as Error).message}. Falling back to web engine.`, "error");
      }
    }
    await startWakeEngine();
  }, [beep, handleVoiceCommand, notify, pushMessage, runChat, setState, startDictation, startWakeEngine, stopDictation, stopWakeEngine, wakeEnabled]);

  /* ------------------------------ conversations ------------------------------ */

  const selectConversation = useCallback(async (id: string) => {
    const res = await api.getConversation(id);
    if (res.ok && res.messages) {
      conversationIdRef.current = id;
      setConversationId(id);
      setMessages(
        res.messages.map((m: MessageRow) => ({
          id: m.id,
          role: m.role as "user" | "assistant",
          content: m.content,
          toolCalls: (m.toolCalls || []).map((t) => ({
            name: t.name,
            args: t.args,
            ok: t.ok,
            preview: t.preview,
          })),
        }))
      );
    }
  }, []);

  const newConversation = useCallback(() => {
    conversationIdRef.current = null;
    setConversationId(null);
    setMessages([]);
    setCurrentTask(null);
  }, []);

  const deleteConversation = useCallback(
    async (id: string) => {
      await api.deleteConversation(id);
      setConversations((c) => c.filter((x) => x.id !== id));
      if (conversationIdRef.current === id) newConversation();
    },
    [newConversation]
  );

  const clearConversations = useCallback(async () => {
    const res = await api.clearConversations();
    if (res.ok) {
      setConversations([]);
      newConversation();
      notify("Conversation history cleared.", "ok");
    } else {
      notify(res.error || "Failed to clear history.", "error");
    }
  }, [newConversation, notify]);

  /* ------------------------------ emergency stop ----------------------------- */

  const emergencyStop = useCallback(async () => {
    abortRef.current?.abort();
    busyRef.current = false;
    setBusy(false);
    stopSpeaking();
    commandModeRef.current = false;
    patchStreaming((m) => ({ ...m, streaming: false }));
    await api.cancelAllTasks().catch(() => {});
    setCurrentTask(null);
    setState("IDLE");
    beep(880, 110, 0.4);
    notify("EMERGENCY STOP — all operations halted.", "error");
  }, [beep, notify, patchStreaming, setState, stopSpeaking]);

  /* --------------------------------- effects --------------------------------- */

  const refreshConfig = useCallback(async () => {
    const res = await api.getConfig();
    if (res.ok && res.config) {
      setConfig(res.config);
      configRef.current = res.config;
      setVolumeRaw(parseFloat(res.config.voice_volume) || 1);
      const shouldWake = res.config.wake_word_enabled === "true";
      setWakeEnabled(shouldWake);
      if (shouldWake && !wakeActiveRef.current) startWakeEngine();
      if (!shouldWake && wakeActiveRef.current) stopWakeEngine();
    }
  }, [startWakeEngine, stopWakeEngine]);

  useEffect(() => {
    refreshConfig();
    api.listConversations().then((r) => {
      if (r.ok && r.conversations) setConversations(r.conversations);
    });
    api.listTasks().then((r) => {
      if (r.ok && r.tasks) {
        const running = r.tasks.find((t) => t.status === "running");
        if (running) setCurrentTask(running);
      }
    });
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "microphone" as PermissionName })
        .then((p) => {
          setMicPermission(p.state === "granted" ? "granted" : p.state === "denied" ? "denied" : "unknown");
          p.onchange = () =>
            setMicPermission(p.state === "granted" ? "granted" : p.state === "denied" ? "denied" : "unknown");
        })
        .catch(() => {});
    }
    // Recover wake monitoring when the tab becomes visible again.
    const onVis = () => {
      if (document.visibilityState === "visible" && wakeActiveRef.current && !recRef.current) {
        startWakeEngine();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Audio level sampler (drives the HUD waveform).
  useEffect(() => {
    let raf = 0;
    const data = new Uint8Array(256);
    const loop = () => {
      let level = 0;
      const analyser = speaking
        ? speakAnalyserRef.current
        : micAnalyserRef.current;
      if (analyser) {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        level = Math.min(1, Math.sqrt(sum / (data.length / 4)) * 2.4);
      }
      // smooth
      levelRef.current += (level - levelRef.current) * 0.25;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [speaking]);

  const value: Ctx = {
    state,
    setState,
    config,
    refreshConfig,
    messages,
    conversationId,
    conversations,
    selectConversation,
    newConversation,
    deleteConversation,
    clearConversations,
    busy,
    send,
    regenerate,
    stopGeneration,
    currentTask,
    speak,
    stopSpeaking,
    speaking,
    wakeEnabled,
    toggleWake,
    micPermission,
    startDictation,
    stopDictation,
    dictating,
    levelRef,
    volume,
    setVolume,
    emergencyStop,
    toasts,
    notify,
    lastAssistantText: lastAssistantRef.current,
  };

  return <JarvisCtx.Provider value={value}>{children}</JarvisCtx.Provider>;
}
