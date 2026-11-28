"use client";

import React, { useEffect, useState } from "react";
import {
  X, Loader2, CircleCheck, CircleX, CircleSlash, RefreshCw, OctagonX,
} from "lucide-react";
import { api, type TaskRow } from "@/lib/client-api";
import { useJarvis } from "@/lib/jarvis-context";

function StatusIcon({ status }: { status: string }) {
  if (status === "running") return <Loader2 size={14} className="animate-spin text-cyan-300" />;
  if (status === "done") return <CircleCheck size={14} className="text-emerald-400" />;
  if (status === "failed") return <CircleX size={14} className="text-red-400" />;
  return <CircleSlash size={14} className="text-slate-500" />;
}

export default function TasksPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [loading, setLoading] = useState(false);
  const { currentTask, notify } = useJarvis();

  const load = async () => {
    setLoading(true);
    const res = await api.listTasks();
    if (res.ok && res.tasks) setTasks(res.tasks);
    setLoading(false);
  };

  useEffect(() => {
    if (open) load();
    const t = setInterval(() => {
      if (open) load();
    }, 4000);
    return () => clearInterval(t);
  }, [open]);

  const cancelAll = async () => {
    const res = await api.cancelAllTasks();
    notify(res.ok ? "All running tasks cancelled." : res.error || "Cancel failed", res.ok ? "ok" : "error");
    load();
  };

  const all = currentTask && !tasks.find((t) => t.id === currentTask.id)
    ? [currentTask, ...tasks]
    : tasks.map((t) => (t.id === currentTask?.id ? { ...t, ...currentTask } : t));

  return (
    <div className={`drawer left ${open ? "open" : ""}`}>
      <div className="flex items-center justify-between px-4 py-3 border-b border-cyan-500/20">
        <div className="font-hud text-xs tracking-[0.25em] text-cyan-300 glow-text">TASK ENGINE</div>
        <div className="flex items-center gap-1.5">
          <button className="hud-btn !px-2" onClick={load} title="Refresh">
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          </button>
          <button className="hud-btn danger !px-2" onClick={cancelAll} title="Cancel all running tasks">
            <OctagonX size={14} />
          </button>
          <button className="hud-btn !px-2" onClick={onClose} title="Close">
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto hud-scroll p-4 space-y-3">
        {all.length === 0 && (
          <div className="text-center text-cyan-600 text-sm mt-10">
            No autonomous tasks yet. Ask JARVIS to research, compare, or build something — multi-step operations appear here with live progress.
          </div>
        )}
        {all.map((t) => (
          <div key={t.id} className="hud-panel p-3">
            <div className="flex items-start gap-2">
              <StatusIcon status={t.status} />
              <div className="flex-1 min-w-0">
                <div className="text-sm text-cyan-100 font-semibold truncate">{t.title}</div>
                <div className="text-[10px] text-cyan-600 tracking-widest uppercase">
                  {t.status} · {new Date(t.createdAt).toLocaleTimeString("en-GB")}
                </div>
              </div>
              <span className="hud-label !text-[8px]">{t.steps.filter((s) => s.status === "done").length}/{t.steps.length} steps</span>
            </div>
            {t.steps.length > 0 && (
              <div className="mt-2 space-y-1 border-t border-cyan-500/10 pt-2">
                {t.steps.map((s) => (
                  <div key={s.id} className="flex items-center gap-2 text-[11px]">
                    {s.status === "running" ? (
                      <Loader2 size={10} className="animate-spin text-cyan-300 shrink-0" />
                    ) : s.status === "done" ? (
                      <CircleCheck size={10} className="text-emerald-400 shrink-0" />
                    ) : s.status === "failed" ? (
                      <CircleX size={10} className="text-red-400 shrink-0" />
                    ) : (
                      <CircleSlash size={10} className="text-slate-600 shrink-0" />
                    )}
                    <span className="font-mono text-cyan-200/80 truncate">{s.label}</span>
                  </div>
                ))}
              </div>
            )}
            {t.result && (
              <div className="mt-2 text-[11px] text-cyan-100/50 border-t border-cyan-500/10 pt-2 line-clamp-3">
                {t.result}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
