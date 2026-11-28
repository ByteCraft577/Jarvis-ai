# JARVIS 2.0 — Autonomous Personal AI Assistant

A complete, working JARVIS: futuristic HUD, real Groq intelligence with an autonomous tool-using agent, real ElevenLabs voice, "Hey JARVIS" wake-word activation, long-term memory, task engine with live progress, and an Android app shell with a native foreground microphone service.

> **Architecture note:** this delivery implements the full system on **Next.js (App Router) + PostgreSQL (Drizzle)** — the mandated platform stack. Everything the spec assigns to a Python/FastAPI backend (secure key vault, agent engine, TTS proxy, memory store) runs in server-side Next.js route handlers instead. No API key ever reaches the browser bundle.

---

## Feature map (everything is real, nothing is a placeholder)

| Spec | Implementation |
|---|---|
| Groq settings | Settings → AI Config: key save/edit/delete (AES-256-GCM server vault), **Test Connection** (real `GET /openai/v1/models`), **Fetch Models** (real account model list), model dropdown + persist |
| ElevenLabs settings | Settings → Voice: key management, **Test Connection** (real `GET /v1/user`), **Fetch Voices** (real `/v1/voices` with names, IDs, previews), voice select + persist, **Test Voice** (real generated speech), speed/stability/similarity/volume sliders |
| Chat | Streaming SSE from Groq, stop generation, regenerate, copy, speak reply, conversation history in Postgres, long-context window, tool-call chips, error surfacing |
| Autonomous brain | Agentic loop (`src/lib/agent.ts`): planning → tool calls → verification → report. Allowlisted tools: web_search (DuckDuckGo), read_webpage, calculate, weather (Open-Meteo), news (Google News RSS), remember/search_memory, notes, reminders, create_document (txt/md/html/csv/py/js/json/**real PDF**), get_datetime |
| Task engine | Every tool-using request becomes a tracked task: live step list, statuses, cancel-all, history drawer |
| Wake word | Web: continuous browser SpeechRecognition keyword loop (Chrome/Edge), sensitivity control, voice commands ("stop listening", "go to sleep", "wake up", "cancel that", "repeat that", "speak louder", "stop speaking"). Android: native Kotlin foreground service |
| Memory | Long-term memory in Postgres, injected into the system prompt; full search/edit/delete UI; refuses to store passwords/OTPs/keys |
| HUD | Canvas arc-reactor core: rotating rings, particles, audio-reactive waveform; states IDLE / SLEEPING / LISTENING / WAKE_WORD_DETECTED / THINKING / PLANNING / EXECUTING / SPEAKING / ERROR; left telemetry cluster (date ring, battery, comm bars, ping), right cluster (reactor, quick links, live weather) |
| Security | Keys encrypted at rest, masked in API responses, server-only proxying, allowlisted tool registry (no shell), emergency stop, factory reset |
| Android | `android-app/` — Capacitor shell + Kotlin foreground mic service + GitHub Actions APK build |

## Quick start

```bash
npm install
npm run dev          # http://localhost:3000
```

1. Open **Settings → AI Config**, paste your Groq key (or set `GROQ_API_KEY` env), click **Test Connection**, then **Fetch Models** and pick one.
2. Open **Settings → Voice**, paste your ElevenLabs key (or `ELEVENLABS_API_KEY` env), **Fetch Voices**, pick one, **Test Voice**.
3. Chat from the HUD, or click **Enable "Hey JARVIS"** (Chrome/Edge) and talk.

### Environment variables

| Var | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection (already configured) |
| `GROQ_API_KEY` | Optional — can also be saved via the UI |
| `ELEVENLABS_API_KEY` | Optional — can also be saved via the UI |
| `JARVIS_ENCRYPTION_KEY` | Recommended (16+ chars) — AES key for the credential vault |

The database schema self-bootstraps (`CREATE TABLE IF NOT EXISTS`) on first request; `npx drizzle-kit push` also works.

## Example commands to try

- "Research the best laptop under ₹80,000 and give me a recommendation" *(multi-step: searches, reads pages, compares, recommends)*
- "What's the weather in Pune and the latest tech news?"
- "Create a PDF report about renewable energy trends"
- "Remember that I prefer concise answers" → later: "what do you remember about me?"
- "Build me a landing page HTML file for my bakery" *(returns a real download link)*

## Honest platform limits

- **Browser background mic**: browsers suspend hidden tabs' audio. The web wake engine re-arms on tab return and requests a screen Wake Lock; true always-on background listening is delivered by the Android foreground service.
- **Desktop browser automation**: a hosted web server cannot drive your local desktop GUI. JARVIS instead performs real HTTP-level research (search + page reading + extraction). Playwright-style control is possible when self-hosting; the tool registry is the single place to add it.
- **APK**: cannot be compiled inside this sandbox (no JDK/Android SDK). The complete native project + CI workflow that produces the real APK is included — see `android-app/README.md`.
