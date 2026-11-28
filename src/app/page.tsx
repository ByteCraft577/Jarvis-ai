"use client";

import React, { useState } from "react";
import { Mic, OctagonX } from "lucide-react";
import { JarvisProvider, useJarvis } from "@/lib/jarvis-context";
import JarvisCore from "@/components/JarvisCore";
import { TopBar, LeftHud, RightHud, Toasts } from "@/components/HudPanels";
import ChatPanel from "@/components/ChatPanel";
import TasksPanel from "@/components/TasksPanel";
import SettingsPanel from "@/components/SettingsPanel";

function Hud() {
  const { state, levelRef, wakeEnabled, toggleWake, send, busy, currentTask } =
    useJarvis();
  const [chatOpen, setChatOpen] = useState(false);
  const [tasksOpen, setTasksOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [quickCmd, setQuickCmd] = useState("");

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div className="hud-backdrop">
        <div className="hud-grid" />
      </div>
      <div className="hud-scanlines" />
      <div className="hud-vignette" />

      <TopBar
        onOpenChat={() => setChatOpen((v) => !v)}
        onOpenTasks={() => setTasksOpen((v) => !v)}
        onOpenSettings={() => setSettingsOpen(true)}
        chatOpen={chatOpen}
        tasksOpen={tasksOpen}
      />

      <LeftHud />
      <RightHud />

      {/* central core */}
      <main className="absolute inset-0 flex flex-col items-center justify-center px-4">
        <div className="relative w-[min(72vmin,560px)] h-[min(72vmin,560px)]">
          <JarvisCore state={state} levelRef={levelRef} />
        </div>

        {/* quick command + mic */}
        <div className="relative z-20 -mt-2 flex flex-col items-center gap-3 w-full max-w-md">
          <button
            onClick={toggleWake}
            className={`hud-btn ${wakeEnabled ? "active" : ""} !px-6 !py-3 !text-[11px]`}
            title={wakeEnabled ? "Wake word active — click to disable" : "Activate Hey JARVIS"}
          >
            <Mic size={15} />
            {wakeEnabled ? "Listening for \"Hey JARVIS\"" : "Enable \"Hey JARVIS\""}
          </button>

          <form
            className="flex w-full gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (quickCmd.trim() && !busy) {
                send(quickCmd.trim());
                setQuickCmd("");
                setChatOpen(true);
              }
            }}
          >
            <input
              className="hud-input !bg-[#03121a99]"
              placeholder="Command JARVIS… (e.g. “research the best laptop under ₹80,000”)"
              value={quickCmd}
              onChange={(e) => setQuickCmd(e.target.value)}
            />
          </form>

          {busy && (
            <div className="hud-label !text-cyan-300 animate-pulse">
              {state.replace(/_/g, " ")}…
            </div>
          )}
          {currentTask && currentTask.status === "running" && (
            <button
              className="hud-label !text-cyan-400 hover:!text-cyan-200 transition-colors"
              onClick={() => setTasksOpen(true)}
            >
              TASK RUNNING · {currentTask.steps.filter((s) => s.status === "done").length}/
              {currentTask.steps.length} STEPS — VIEW
            </button>
          )}
        </div>
      </main>

      {/* bottom hint bar */}
      <footer className="fixed bottom-0 left-0 right-0 z-20 flex items-center justify-center gap-4 pb-3 pointer-events-none">
        <span className="hud-label !text-[8px] opacity-70">
          JARVIS 2.0 · AUTONOMOUS PERSONAL AI · GROQ CORE · ELEVENLABS VOICE
        </span>
      </footer>

      <ChatPanel open={chatOpen} onClose={() => setChatOpen(false)} />
      <TasksPanel open={tasksOpen} onClose={() => setTasksOpen(false)} />
      <SettingsPanel open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <Toasts />
    </div>
  );
}

export default function Page() {
  return (
    <JarvisProvider>
      <Hud />
    </JarvisProvider>
  );
}
