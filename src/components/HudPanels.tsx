"use client";

import React, { useEffect, useState } from "react";
import {
  MessageSquare,
  ListChecks,
  Settings as SettingsIcon,
  Mic,
  MicOff,
  Ear,
  OctagonX,
  Radio,
} from "lucide-react";
import { useJarvis } from "@/lib/jarvis-context";
import { api } from "@/lib/client-api";

/* --------------------------------- top bar --------------------------------- */

export function TopBar({
  onOpenChat,
  onOpenTasks,
  onOpenSettings,
  chatOpen,
  tasksOpen,
}: {
  onOpenChat: () => void;
  onOpenTasks: () => void;
  onOpenSettings: () => void;
  chatOpen: boolean;
  tasksOpen: boolean;
}) {
  const { state, config, wakeEnabled, toggleWake, micPermission, emergencyStop, speaking } =
    useJarvis();

  return (
    <header className="fixed top-0 left-0 right-0 z-30 flex items-center justify-between gap-2 px-3 sm:px-5 py-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2">
          <Radio size={18} className="text-cyan-300" />
          <div className="font-hud text-sm sm:text-base font-bold tracking-[0.25em] glow-text text-cyan-300">
            JARVIS <span className="text-[10px] align-top opacity-70">2.0</span>
          </div>
        </div>
        <div className="hidden md:flex hud-panel px-3 py-1 items-center gap-2">
          <span className={`status-dot ${config?.groqKeySet ? "on" : "err"}`} />
          <span className="hud-label">Groq</span>
          <span className={`status-dot ml-2 ${config?.elevenlabsKeySet ? "on" : "err"}`} />
          <span className="hud-label">Voice</span>
          <span
            className={`status-dot ml-2 ${
              micPermission === "granted" ? "on" : micPermission === "denied" ? "err" : ""
            }`}
          />
          <span className="hud-label">Mic</span>
        </div>
      </div>

      <div className="hidden sm:block hud-panel px-4 py-1.5">
        <span
          className="font-hud text-[10px] tracking-[0.3em] uppercase"
          style={{
            color:
              state === "ERROR"
                ? "#f87171"
                : state === "SLEEPING"
                ? "#64748b"
                : "#67f7f0",
          }}
        >
          {speaking ? "SPEAKING" : state.replace(/_/g, " ")}
        </span>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2">
        <button
          className={`hud-btn ${wakeEnabled ? "active" : ""}`}
          onClick={toggleWake}
          title={wakeEnabled ? "Disable Hey JARVIS wake word" : "Enable Hey JARVIS wake word"}
        >
          <Ear size={14} />
          <span className="hidden lg:inline">Wake</span>
        </button>
        <button
          className={`hud-btn ${chatOpen ? "active" : ""}`}
          onClick={onOpenChat}
          title="Open chat"
        >
          <MessageSquare size={14} />
          <span className="hidden lg:inline">Chat</span>
        </button>
        <button
          className={`hud-btn ${tasksOpen ? "active" : ""}`}
          onClick={onOpenTasks}
          title="Task history"
        >
          <ListChecks size={14} />
          <span className="hidden lg:inline">Tasks</span>
        </button>
        <button className="hud-btn" onClick={onOpenSettings} title="Settings">
          <SettingsIcon size={14} />
          <span className="hidden lg:inline">Settings</span>
        </button>
        <button
          className="hud-btn danger"
          onClick={emergencyStop}
          title="Emergency stop — halt all operations"
        >
          <OctagonX size={14} />
          <span className="hidden lg:inline">Stop</span>
        </button>
      </div>
    </header>
  );
}

/* -------------------------------- left HUD --------------------------------- */

export function LeftHud() {
  const [now, setNow] = useState(new Date());
  const [battery, setBattery] = useState<{ level: number; charging: boolean } | null>(null);
  const [ping, setPing] = useState<number | null>(null);
  const [boot] = useState(Date.now());
  const { state, speaking } = useJarvis();

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    (navigator as any).getBattery?.().then((b: any) => {
      const update = () => setBattery({ level: b.level, charging: b.charging });
      update();
      b.addEventListener("levelchange", update);
      b.addEventListener("chargingchange", update);
    });
    const pingLoop = async () => {
      const h = await api.health();
      setPing(h.latencyMs);
    };
    pingLoop();
    const t = setInterval(pingLoop, 10000);
    return () => clearInterval(t);
  }, []);

  const day = now.getDate();
  const month = now.toLocaleString("en-US", { month: "long" });
  const weekday = now.toLocaleString("en-US", { weekday: "long" });
  const time = now.toLocaleTimeString("en-GB");
  const dayFrac = day / new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const uptime = Math.floor((Date.now() - boot) / 1000);
  const battPct = battery ? Math.round(battery.level * 100) : 100;

  return (
    <div className="hidden xl:flex fixed left-5 top-1/2 -translate-y-1/2 z-20 flex-col gap-5 w-[190px] pointer-events-none">
      {/* date ring */}
      <div className="relative w-[150px] h-[150px]">
        <svg viewBox="0 0 150 150" className="w-full h-full">
          <circle cx="75" cy="75" r="66" fill="none" stroke="rgba(34,211,238,0.15)" strokeWidth="3" />
          <circle
            cx="75" cy="75" r="66" fill="none" stroke="#22d3ee" strokeWidth="4"
            strokeDasharray={`${dayFrac * 414.7} 415`}
            transform="rotate(-90 75 75)" strokeLinecap="butt"
            style={{ filter: "drop-shadow(0 0 6px rgba(34,211,238,0.8))" }}
          />
          <circle cx="75" cy="75" r="52" fill="none" stroke="rgba(34,211,238,0.3)" strokeWidth="1" strokeDasharray="4 6" />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-hud text-[10px] tracking-[0.3em] text-cyan-400 uppercase">{month}</span>
          <span className="font-hud text-4xl font-bold text-cyan-200 glow-text">{day}</span>
        </div>
      </div>
      <div className="hud-panel px-3 py-2">
        <div className="font-hud text-lg text-cyan-200 glow-text">{time}</div>
        <div className="hud-label mt-0.5">{weekday}</div>
      </div>

      {/* power */}
      <div className="hud-panel px-3 py-2.5">
        <div className="flex items-center gap-3">
          <div className="relative w-[54px] h-[54px]">
            <svg viewBox="0 0 54 54" className="w-full h-full">
              <circle cx="27" cy="27" r="22" fill="none" stroke="rgba(34,211,238,0.15)" strokeWidth="4" />
              <circle
                cx="27" cy="27" r="22" fill="none" stroke="#22d3ee" strokeWidth="4"
                strokeDasharray={`${(battPct / 100) * 138.2} 138.2`}
                transform="rotate(-90 27 27)"
                style={{ filter: "drop-shadow(0 0 4px rgba(34,211,238,0.8))" }}
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center font-hud text-[10px] text-cyan-200">
              {battPct}%
            </span>
          </div>
          <div>
            <div className="hud-label">Power</div>
            <div className="text-cyan-300 text-sm font-semibold tracking-wider">
              {battery ? (battery.charging ? "Charging" : "Battery") : "AC Line"}
            </div>
          </div>
        </div>
      </div>

      {/* comm waveform */}
      <div className="hud-panel px-3 py-2.5">
        <div className="hud-label mb-2">Communication</div>
        <div className="flex items-end gap-[3px] h-[28px]">
          {Array.from({ length: 24 }).map((_, i) => (
            <div
              key={i}
              className="comm-bar"
              style={{
                height: "100%",
                animationDelay: `${i * 0.07}s`,
                animationDuration: speaking || state === "LISTENING" ? "0.5s" : "1.6s",
                opacity: speaking || state === "LISTENING" ? 1 : 0.45,
              }}
            />
          ))}
        </div>
        <div className="hud-label mt-2 !text-[8px]">
          {speaking ? "TX · VOICE OUT" : state === "LISTENING" ? "RX · MIC LIVE" : "STANDBY"}
        </div>
      </div>

      {/* system stats */}
      <div className="hud-panel px-3 py-2.5 space-y-1">
        <div className="hud-label mb-1">Telemetry</div>
        <div className="flex justify-between text-[11px] tracking-widest">
          <span className="text-cyan-600">UPLINK</span>
          <span className="text-cyan-200 font-hud">{ping !== null ? `${ping} ms` : "—"}</span>
        </div>
        <div className="flex justify-between text-[11px] tracking-widest">
          <span className="text-cyan-400/70">UPTIME</span>
          <span className="text-cyan-200 font-hud">
            {String(Math.floor(uptime / 3600)).padStart(2, "0")}:
            {String(Math.floor((uptime % 3600) / 60)).padStart(2, "0")}:
            {String(uptime % 60).padStart(2, "0")}
          </span>
        </div>
        <div className="flex justify-between text-[11px] tracking-widest">
          <span className="text-cyan-600">CORE</span>
          <span className="text-cyan-200 font-hud">v2.0.0</span>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------- right HUD -------------------------------- */

const QUICK_LINKS: [string, string][] = [
  ["Gmail", "https://mail.google.com"],
  ["Wikipedia", "https://wikipedia.org"],
  ["YouTube", "https://youtube.com"],
  ["Maps", "https://maps.google.com"],
  ["GitHub", "https://github.com"],
  ["News", "https://news.google.com"],
];

export function RightHud() {
  const { speaking, config } = useJarvis();
  const [wx, setWx] = useState<{ temp: number; condition: string; city: string; humidity: number; wind: number } | null>(null);

  useEffect(() => {
    const load = async () => {
      const r = await api.weather(config?.city || "Mumbai");
      if (r.ok && r.temp !== undefined) {
        setWx({ temp: r.temp, condition: r.condition, city: r.city, humidity: r.humidity, wind: r.wind });
      }
    };
    load();
    const t = setInterval(load, 600_000);
    return () => clearInterval(t);
  }, [config?.city]);

  return (
    <div className="hidden xl:flex fixed right-5 top-1/2 -translate-y-1/2 z-20 flex-col items-end gap-5 w-[190px] pointer-events-none">
      {/* arc reactor */}
      <div className="flex flex-col items-center gap-2">
        <div className={`reactor w-[110px] h-[110px] ${speaking ? "hot" : ""}`} />
        <span className="hud-label">Arc Reactor</span>
      </div>

      {/* quick links */}
      <div className="hud-panel px-4 py-3 w-full pointer-events-auto">
        <div className="hud-label mb-2">Quick Access</div>
        {QUICK_LINKS.map(([name, url]) => (
          <a
            key={name}
            href={url}
            target="_blank"
            rel="noreferrer"
            className="quick-link justify-end"
          >
            {name}
            <span className="dot" />
          </a>
        ))}
      </div>

      {/* weather */}
      <div className="relative w-[110px] h-[110px] pointer-events-auto">
        <svg viewBox="0 0 110 110" className="w-full h-full">
          <circle cx="55" cy="55" r="48" fill="none" stroke="rgba(34,211,238,0.15)" strokeWidth="3" />
          <circle
            cx="55" cy="55" r="48" fill="none" stroke="#22d3ee" strokeWidth="3"
            strokeDasharray={`${(((wx?.temp ?? 0) + 10) / 60) * 301.6} 301.6`}
            transform="rotate(-90 55 55)"
            style={{ filter: "drop-shadow(0 0 5px rgba(34,211,238,0.8))" }}
          />
          <circle cx="55" cy="55" r="38" fill="none" stroke="rgba(34,211,238,0.25)" strokeWidth="1" strokeDasharray="3 6" />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-hud text-2xl font-bold text-cyan-200 glow-text">
            {wx ? `${wx.temp}°` : "--"}
          </span>
        </div>
      </div>
      <div className="text-right">
        <div className="hud-label">{wx ? wx.condition : "Atmospheric"}</div>
        <div className="hud-label !text-[8px] mt-1">
          {wx ? `${wx.city} · ${wx.humidity}% RH · ${wx.wind} km/h` : "analysis"}
        </div>
      </div>
    </div>
  );
}

/* --------------------------------- toasts ---------------------------------- */

export function Toasts() {
  const { toasts } = useJarvis();
  return (
    <div className="fixed top-16 right-4 z-[60] flex flex-col gap-2 items-end">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}
