"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ensureGsap, ScrollTrigger } from "@/lib/motion";

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return reduced;
}

interface ReadFillStatementProps {
  text: string;
  /** Progress 0..1 when controlled externally, or omit to auto-scrub via ScrollTrigger with zero React re-renders */
  progress?: number;
  scrubSelector?: string;
  className?: string;
}

/**
 * Award-family `read-fill` kinetic typography performance:
 * Text remains readable from frame 0 (dimmed), and a 3-word soft reading front
 * illuminates along reading order via direct DOM opacity writes (zero React re-renders on scroll).
 */
export function ReadFillStatement({
  text,
  progress,
  scrubSelector,
  className = "",
}: ReadFillStatementProps) {
  const words = useMemo(() => text.split(" "), [text]);
  const spanRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const reduced = usePrefersReducedMotion();
  const softWindow = 2.6;

  useEffect(() => {
    const applyProgress = (val: number) => {
      const clamped = Math.max(0, Math.min(1, val));
      const front = clamped * (words.length + softWindow);
      for (let idx = 0; idx < words.length; idx++) {
        const el = spanRefs.current[idx];
        if (!el) continue;
        const level = Math.max(0, Math.min(1, (front - idx) / softWindow));
        el.style.opacity = String(0.24 + level * 0.76);
      }
    };

    if (reduced) {
      applyProgress(1);
      return;
    }

    if (typeof progress === "number") {
      applyProgress(progress);
      return;
    }

    if (scrubSelector) {
      ensureGsap();
      const targetEl = document.querySelector(scrubSelector);
      if (!targetEl) {
        applyProgress(1);
        return;
      }
      applyProgress(0.18);
      const trigger = ScrollTrigger.create({
        trigger: targetEl,
        start: "top 72%",
        end: "center 42%",
        scrub: 0.25,
        onUpdate: (self) => applyProgress(self.progress),
      });
      return () => trigger.kill();
    }
  }, [progress, reduced, scrubSelector, words.length]);

  const initialProg = reduced ? 1 : progress ?? 0.18;
  const front = Math.max(0, Math.min(1, initialProg)) * (words.length + softWindow);

  return (
    <p className={className} aria-label={text}>
      {words.map((word, idx) => {
        const delta = front - idx;
        const level = Math.max(0, Math.min(1, delta / softWindow));
        const opacity = 0.24 + level * 0.76;
        return (
          <React.Fragment key={`${word}-${idx}`}>
            <span
              ref={(el) => {
                spanRefs.current[idx] = el;
              }}
              aria-hidden="true"
              style={{
                opacity,
                transition: "opacity 90ms linear",
              }}
              className="inline-block"
            >
              {word}
            </span>
            {idx < words.length - 1 ? " " : ""}
          </React.Fragment>
        );
      })}
    </p>
  );
}

interface OdometerValueProps {
  value: string | number;
  className?: string;
}

/**
 * Tabular rolling digit group for live countdowns & telemetry counters.
 * Unchanged characters remain completely still.
 */
export function OdometerValue({ value, className = "" }: OdometerValueProps) {
  const str = String(value);
  return (
    <span className={`inline-flex items-baseline tabular-nums ${className}`}>
      {str.split("").map((char, idx) => (
        <span
          key={`${idx}-${char}`}
          className="inline-block overflow-hidden leading-none"
        >
          <span key={char} className="inline-block animate-odometer-tick">
            {char}
          </span>
        </span>
      ))}
    </span>
  );
}

/**
 * Isolated 1-second holiday exchange countdown badge so timer ticks never re-render parent scenes.
 */
export function ExchangeCountdownBadge() {
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const countdown = useMemo(() => {
    if (nowMs === null) {
      return { days: "--", hours: "--", mins: "--", secs: "--" };
    }
    const target = new Date("2026-12-24T18:00:00").getTime();
    const diff = Math.max(0, target - nowMs);
    const d = Math.floor(diff / (1000 * 60 * 60 * 24));
    const h = Math.floor((diff / (1000 * 60 * 60)) % 24);
    const m = Math.floor((diff / (1000 * 60)) % 60);
    const s = Math.floor((diff / 1000) % 60);
    return {
      days: String(d).padStart(2, "0"),
      hours: String(h).padStart(2, "0"),
      mins: String(m).padStart(2, "0"),
      secs: String(s).padStart(2, "0"),
    };
  }, [nowMs]);

  return (
    <div className="hero-stagger inline-flex items-center gap-3 px-3.5 py-1.5 rounded-lg bg-white/95 border border-light-outline-variant shadow-xs">
      <span className="font-mono text-mono-md text-pine tabular-nums">
        Dec 24 Exchange
      </span>
      <span className="text-frost-muted/40" aria-hidden="true">
        |
      </span>
      <span className="font-mono text-mono-md text-frost-ink tabular-nums">
        <OdometerValue value={countdown.days} />d{" "}
        <OdometerValue value={countdown.hours} />h{" "}
        <OdometerValue value={countdown.mins} />m{" "}
        <OdometerValue value={countdown.secs} />s
      </span>
    </div>
  );
}
