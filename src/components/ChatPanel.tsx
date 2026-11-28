"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  X, Send, Mic, MicOff, Square, RotateCcw, Copy, Check, Volume2,
  Plus, Trash2, ChevronDown, Wrench, Loader2, CircleCheck, CircleX,
  Eraser,
} from "lucide-react";
import { useJarvis, type ChatMsg } from "@/lib/jarvis-context";

/* ----------------------------- markdown-lite ------------------------------- */

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) {
      out.push(<strong key={`${keyPrefix}-${k++}`} className="text-cyan-200">{tok.slice(2, -2)}</strong>);
    } else if (tok.startsWith("`")) {
      out.push(<code key={`${keyPrefix}-${k++}`}>{tok.slice(1, -1)}</code>);
    } else if (tok.startsWith("[")) {
      const mm = tok.match(/\[([^\]]+)\]\(([^)]+)\)/);
      if (mm) {
        const href = mm[2].startsWith("/") || mm[2].startsWith("http") ? mm[2] : "#";
        out.push(
          <a key={`${keyPrefix}-${k++}`} href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" download={href.startsWith("/api/documents") ? true : undefined}>
            {mm[1]}
          </a>
        );
      }
    }
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function MessageBody({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  const blocks = text.split(/```/);
  blocks.forEach((block, bi) => {
    if (bi % 2 === 1) {
      const code = block.replace(/^[a-zA-Z]+\n/, "");
      parts.push(
        <pre key={bi}><code>{code}</code></pre>
      );
      return;
    }
    const lines = block.split("\n");
    let list: string[] = [];
    const flushList = (li: number) => {
      if (list.length) {
        parts.push(
          <ul key={`ul-${bi}-${li}`}>
            {list.map((item, i) => (
              <li key={i}>{renderInline(item, `li-${bi}-${li}-${i}`)}</li>
            ))}
          </ul>
        );
        list = [];
      }
    };
    lines.forEach((line, li) => {
      const bullet = line.match(/^\s*[-•*]\s+(.*)/);
      const numbered = line.match(/^\s*\d+[.)]\s+(.*)/);
      if (bullet || numbered) {
        list.push((bullet || numbered)![1]);
        return;
      }
      flushList(li);
      if (line.trim() === "") {
        parts.push(<div key={`sp-${bi}-${li}`} className="h-1.5" />);
      } else if (/^#{1,4}\s/.test(line)) {
        parts.push(
          <p key={`h-${bi}-${li}`} className="font-hud text-cyan-300 text-xs tracking-[0.15em] mt-2 mb-1">
            {line.replace(/^#{1,4}\s*/, "")}
          </p>
        );
      } else {
        parts.push(<p key={`p-${bi}-${li}`}>{renderInline(line, `p-${bi}-${li}`)}</p>);
      }
    });
    flushList(9999);
  });
  return <div className="msg-body text-[15px] leading-relaxed">{parts}</div>;
}

/* -------------------------------- tool chips ------------------------------- */

function ToolChips({ msg }: { msg: ChatMsg }) {
  if (!msg.toolCalls?.length) return null;
  return (
    <div className="mt-2 mb-1">
      {msg.toolCalls.map((t, i) => (
        <div key={i} className="tool-chip">
          {t.running ? (
            <Loader2 size={13} className="animate-spin text-cyan-300 mt-0.5 shrink-0" />
          ) : t.ok === false ? (
            <CircleX size={13} className="text-red-400 mt-0.5 shrink-0" />
          ) : (
            <CircleCheck size={13} className="text-emerald-400 mt-0.5 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="font-mono text-cyan-300">
              <Wrench size={10} className="inline mr-1 -mt-0.5" />
              {t.name}
              {t.args ? (
                <span className="text-cyan-600">
                  ({Object.values(t.args).map(String).join(", ").slice(0, 60)})
                </span>
              ) : null}
            </div>
            {t.preview ? (
              <div className="text-cyan-100/50 truncate">{t.preview}</div>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}

/* -------------------------------- chat panel ------------------------------- */

export default function ChatPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    messages, send, busy, stopGeneration, regenerate, speak, stopSpeaking,
    speaking, conversations, conversationId, selectConversation, newConversation,
    deleteConversation, clearConversations, startDictation, stopDictation,
    dictating, notify,
  } = useJarvis();

  const [input, setInput] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [convListOpen, setConvListOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const interimRef = useRef("");

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, open]);

  const submit = () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    interimRef.current = "";
    send(text);
  };

  const onMic = () => {
    if (dictating) {
      stopDictation();
      return;
    }
    startDictation((text, isFinal) => {
      if (isFinal) {
        interimRef.current = "";
        setInput((prev) => {
          const base = prev.replace(/⏳.*$/, "").trimEnd();
          const next = base ? `${base} ${text}` : text;
          return next;
        });
      } else {
        setInput((prev) => {
          const base = prev.replace(/\s*⏳.*$/, "");
          return `${base} ⏳${text}`;
        });
      }
    });
  };

  const copyMsg = async (m: ChatMsg) => {
    await navigator.clipboard.writeText(m.content).catch(() => {});
    setCopiedId(m.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant" && !m.streaming && !m.error);
  const activeConv = conversations.find((c) => c.id === conversationId);

  return (
    <div className={`drawer right ${open ? "open" : ""}`}>
      {/* header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-cyan-500/20">
        <div>
          <div className="font-hud text-xs tracking-[0.25em] text-cyan-300 glow-text">COMMUNICATION UPLINK</div>
          <div className="text-[11px] text-cyan-600 tracking-wider truncate max-w-[220px]">
            {activeConv ? activeConv.title : "New conversation"}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="relative">
            <button className="hud-btn !px-2" onClick={() => setConvListOpen((v) => !v)} title="Conversations">
              <ChevronDown size={14} />
            </button>
            {convListOpen && (
              <div className="absolute right-0 top-9 w-64 hud-panel !bg-[#04141a] max-h-72 overflow-y-auto hud-scroll z-50">
                {conversations.length === 0 && (
                  <div className="px-3 py-2 text-xs text-cyan-600">No saved conversations</div>
                )}
                {conversations.map((c) => (
                  <div key={c.id} className="flex items-center group">
                    <button
                      className="flex-1 text-left px-3 py-2 text-xs text-cyan-200 hover:bg-cyan-500/10 truncate"
                      onClick={() => { selectConversation(c.id); setConvListOpen(false); }}
                    >
                      {c.title}
                    </button>
                    <button
                      className="px-2 text-red-400/60 hover:text-red-400 opacity-0 group-hover:opacity-100"
                      onClick={() => deleteConversation(c.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <button className="hud-btn !px-2" onClick={newConversation} title="New conversation">
            <Plus size={14} />
          </button>
          <button
            className="hud-btn danger !px-2"
            title="Clear all conversation history"
            onClick={() => {
              if (confirm("Clear ALL conversation history?")) clearConversations();
            }}
          >
            <Eraser size={14} />
          </button>
          <button className="hud-btn !px-2" onClick={onClose} title="Close">
            <X size={14} />
          </button>
        </div>
      </div>

      {/* messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto hud-scroll px-4 py-4 space-y-4">
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center opacity-70">
            <div className="font-hud text-cyan-400 text-sm tracking-[0.3em] glow-text mb-3">J.A.R.V.I.S</div>
            <p className="text-cyan-600 text-sm max-w-[280px]">
              Systems online. Ask anything, or say <span className="text-cyan-300">&quot;Hey JARVIS&quot;</span> with the wake word enabled.
            </p>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[88%] px-3.5 py-2.5 border ${
                m.role === "user"
                  ? "bg-cyan-500/10 border-cyan-400/30 text-cyan-50"
                  : m.error
                  ? "bg-red-500/5 border-red-400/40 text-red-200"
                  : "bg-[#05161c]/80 border-cyan-500/20 text-cyan-50"
              }`}
              style={{
                clipPath: m.role === "user"
                  ? "polygon(10px 0, 100% 0, 100% 100%, 0 100%, 0 10px)"
                  : "polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%)",
              }}
            >
              {m.role === "assistant" && <ToolChips msg={m} />}
              {m.content ? (
                <MessageBody text={m.content} />
              ) : m.streaming ? (
                <span className="text-cyan-600 text-sm font-hud text-[10px] tracking-[0.25em]">PROCESSING</span>
              ) : null}
              {m.streaming && <span className="stream-caret" />}
              {m.error && (
                <div className="text-xs text-red-300/80 mt-1">
                  Request failed — check Settings (API keys) and try again.
                </div>
              )}
              {m.role === "assistant" && !m.streaming && !m.error && (
                <div className="flex items-center gap-2 mt-2 pt-1.5 border-t border-cyan-500/10">
                  <button className="text-cyan-500 hover:text-cyan-200" title="Copy" onClick={() => copyMsg(m)}>
                    {copiedId === m.id ? <Check size={13} /> : <Copy size={13} />}
                  </button>
                  <button
                    className="text-cyan-500 hover:text-cyan-200"
                    title={speaking ? "Stop speaking" : "Speak response"}
                    onClick={() => (speaking ? stopSpeaking() : speak(m.content, { force: true }))}
                  >
                    <Volume2 size={13} />
                  </button>
                  {lastAssistant?.id === m.id && (
                    <button
                      className="text-cyan-500 hover:text-cyan-200"
                      title="Regenerate"
                      onClick={regenerate}
                      disabled={busy}
                    >
                      <RotateCcw size={13} />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* input */}
      <div className="border-t border-cyan-500/20 p-3">
        {busy && (
          <button
            className="hud-btn danger w-full mb-2"
            onClick={stopGeneration}
          >
            <Square size={12} /> Stop generation
          </button>
        )}
        <div className="flex items-end gap-2">
          <button
            className={`hud-btn !px-2.5 !py-2.5 ${dictating ? "active" : ""}`}
            onClick={onMic}
            title={dictating ? "Stop dictation" : "Dictate message"}
          >
            {dictating ? <MicOff size={15} /> : <Mic size={15} />}
          </button>
          <textarea
            className="hud-input resize-none !py-2.5"
            rows={1}
            placeholder={dictating ? "Listening…" : "Type a command, Sir…"}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
          />
          <button
            className="hud-btn !px-3 !py-2.5"
            onClick={submit}
            disabled={busy || !input.trim()}
            title="Send"
          >
            <Send size={15} />
          </button>
        </div>
        <div className="hud-label mt-2 !text-[8px] text-center">
          Voice replies via ElevenLabs · Brain via Groq · Keys stay server-side
        </div>
      </div>
    </div>
  );
}
