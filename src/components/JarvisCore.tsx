"use client";

import React, { useEffect, useRef } from "react";
import type { JarvisState } from "@/lib/jarvis-context";

const STATE_COLORS: Record<JarvisState, { main: string; glow: string; speed: number }> = {
  IDLE: { main: "#22d3ee", glow: "rgba(34,211,238,", speed: 1 },
  SLEEPING: { main: "#1d4ed8", glow: "rgba(29,78,216,", speed: 0.15 },
  LISTENING: { main: "#2ff3e0", glow: "rgba(47,243,224,", speed: 1.6 },
  WAKE_WORD_DETECTED: { main: "#ffffff", glow: "rgba(255,255,255,", speed: 2.5 },
  THINKING: { main: "#7dd3fc", glow: "rgba(125,211,252,", speed: 3 },
  PLANNING: { main: "#5eead4", glow: "rgba(94,234,212,", speed: 2.2 },
  EXECUTING: { main: "#38bdf8", glow: "rgba(56,189,248,", speed: 2.2 },
  SPEAKING: { main: "#2dd4bf", glow: "rgba(45,212,191,", speed: 1.4 },
  ERROR: { main: "#f87171", glow: "rgba(248,113,113,", speed: 0.8 },
};

type Particle = { x: number; y: number; r: number; tw: number; ph: number };

export default function JarvisCore({
  state,
  levelRef,
}: {
  state: JarvisState;
  levelRef: React.MutableRefObject<number>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let size = 0;
    let dpr = Math.min(2, window.devicePixelRatio || 1);
    const particles: Particle[] = Array.from({ length: 90 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: Math.random() * 1.4 + 0.3,
      tw: Math.random() * 0.9 + 0.3,
      ph: Math.random() * Math.PI * 2,
    }));

    const resize = () => {
      const rect = canvas.parentElement!.getBoundingClientRect();
      size = Math.min(rect.width, rect.height);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = size * dpr;
      canvas.height = size * dpr;
      canvas.style.width = `${size}px`;
      canvas.style.height = `${size}px`;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas.parentElement!);

    const draw = (t: number) => {
      const st = STATE_COLORS[stateRef.current];
      const time = t / 1000;
      const level = levelRef.current;
      const s = size;
      const cx = (s / 2) * dpr;
      const cy = (s / 2) * dpr;
      const R = (s / 2) * 0.94 * dpr;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(cx, cy);

      /* background particles */
      ctx.save();
      ctx.translate(-cx, -cy);
      for (const p of particles) {
        const a = 0.25 + 0.35 * Math.sin(time * p.tw + p.ph);
        ctx.fillStyle = `${st.glow}${Math.max(0.05, a)})`;
        ctx.beginPath();
        ctx.arc(p.x * s * dpr, p.y * s * dpr, p.r * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      const rotSlow = time * 0.12 * st.speed;
      const rotMed = -time * 0.3 * st.speed;
      const rotFast = time * 0.55 * st.speed;

      /* outer tick ring */
      ctx.save();
      ctx.rotate(rotSlow);
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        const isMajor = i % 6 === 0;
        const r0 = R * 0.965;
        const r1 = R * (isMajor ? 1.0 : 0.985);
        ctx.strokeStyle = `${st.glow}${isMajor ? 0.5 : 0.22})`;
        ctx.lineWidth = (isMajor ? 1.6 : 1) * dpr;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
        ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
        ctx.stroke();
      }
      ctx.restore();

      /* dashed orbit ring */
      ctx.save();
      ctx.rotate(rotMed);
      ctx.setLineDash([R * 0.045, R * 0.028]);
      ctx.strokeStyle = `${st.glow}0.35)`;
      ctx.lineWidth = 1.4 * dpr;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      /* segmented arc blocks (like the reference dial) */
      ctx.save();
      ctx.rotate(rotFast);
      const segs = 28;
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2 + 0.03;
        const a1 = ((i + 0.62) / segs) * Math.PI * 2;
        const lit = Math.sin(time * 1.7 + i * 0.9) > 0.55;
        ctx.strokeStyle = `${st.glow}${lit ? 0.55 : 0.14})`;
        ctx.lineWidth = R * 0.035;
        ctx.beginPath();
        ctx.arc(0, 0, R * 0.82, a0, a1);
        ctx.stroke();
      }
      ctx.restore();

      /* counter ring with gaps */
      ctx.save();
      ctx.rotate(-rotFast * 0.7);
      ctx.strokeStyle = `${st.glow}0.5)`;
      ctx.lineWidth = 2 * dpr;
      for (const [start, span] of [[0, 1.1], [1.8, 0.8], [3.4, 1.4], [5.4, 0.5]] as const) {
        ctx.beginPath();
        ctx.arc(0, 0, R * 0.72, start + rotFast * 0.2, start + rotFast * 0.2 + span);
        ctx.stroke();
      }
      ctx.restore();

      /* waveform ring (audio-reactive) */
      const bars = 96;
      const baseR = R * 0.56;
      const active = stateRef.current !== "SLEEPING";
      for (let i = 0; i < bars; i++) {
        const a = (i / bars) * Math.PI * 2 - Math.PI / 2;
        const wave = active
          ? Math.sin(time * 2.2 + i * 0.5) * 0.5 + 0.5
          : 0.1;
        const amp = level * R * 0.16 * (0.35 + 0.65 * wave) + R * 0.012 * wave;
        ctx.strokeStyle = `${st.glow}${0.25 + 0.55 * Math.min(1, amp / (R * 0.12))})`;
        ctx.lineWidth = 1.8 * dpr;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * baseR, Math.sin(a) * baseR);
        ctx.lineTo(Math.cos(a) * (baseR + amp), Math.sin(a) * (baseR + amp));
        ctx.stroke();
      }

      /* inner dashed ring */
      ctx.save();
      ctx.rotate(rotMed * 1.4);
      ctx.setLineDash([R * 0.02, R * 0.05]);
      ctx.strokeStyle = `${st.glow}0.4)`;
      ctx.lineWidth = 1.2 * dpr;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.47, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      /* core glow */
      const pulse = 0.85 + 0.15 * Math.sin(time * (stateRef.current === "SPEAKING" ? 6 : 2));
      const coreR = R * 0.3 * pulse * (1 + level * 0.25);
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, coreR * 2.2);
      grad.addColorStop(0, `${st.glow}0.5)`);
      grad.addColorStop(0.35, `${st.glow}0.18)`);
      grad.addColorStop(1, `${st.glow}0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, coreR * 2.2, 0, Math.PI * 2);
      ctx.fill();

      /* core inner sphere */
      const core2 = ctx.createRadialGradient(0, 0, 0, 0, 0, coreR * 0.55);
      core2.addColorStop(0, "rgba(255,255,255,0.85)");
      core2.addColorStop(0.4, `${st.glow}0.55)`);
      core2.addColorStop(1, `${st.glow}0.05)`);
      ctx.fillStyle = core2;
      ctx.beginPath();
      ctx.arc(0, 0, coreR * 0.55, 0, Math.PI * 2);
      ctx.fill();

      /* core ring */
      ctx.strokeStyle = `${st.glow}0.7)`;
      ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.3, 0, Math.PI * 2);
      ctx.stroke();

      /* orbiting satellites */
      ctx.save();
      ctx.rotate(rotSlow * 2);
      for (const k of [0, Math.PI]) {
        const ox = Math.cos(k) * R * 0.9;
        const oy = Math.sin(k) * R * 0.9;
        ctx.fillStyle = `${st.glow}0.85)`;
        ctx.beginPath();
        ctx.arc(ox, oy, 2.6 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      ctx.restore();
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [levelRef]);

  const color = STATE_COLORS[state].main;

  return (
    <div className="relative flex items-center justify-center" style={{ width: "100%", height: "100%" }}>
      <canvas ref={canvasRef} className="absolute inset-0 m-auto" />
      <div className="relative z-10 flex flex-col items-center justify-center text-center pointer-events-none select-none">
        <div
          className="core-state-label text-[10px] sm:text-xs"
          style={{ color }}
        >
          {state.replace(/_/g, " ")}
        </div>
        <div
          className="font-hud text-[8px] mt-2 tracking-[0.3em] uppercase opacity-60"
          style={{ color }}
        >
          J.A.R.V.I.S
        </div>
      </div>
    </div>
  );
}
