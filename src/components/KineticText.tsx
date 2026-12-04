"use client";

import React, { useEffect, useState } from "react";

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
  /** Progress 0..1 driven by scroll playhead or state */
  progress: number;
  className?: string;
}

/**
 * Award-family `read-fill` kinetic typography performance:
 * Text remains readable from frame 0 (dimmed), and a 3-word soft reading front
 * illuminates along reading order as progress advances.
 */
export function ReadFillStatement({
  text,
  progress,
  className = "",
}: ReadFillStatementProps) {
  const words = text.split(" ");
  const clamped = Math.max(0, Math.min(1, progress));
  const softWindow = 2.6;
  const front = clamped * (words.length + softWindow);

  return (
    <p className={className} aria-label={text}>
      {words.map((word, idx) => {
        const delta = front - idx;
        const level = Math.max(0, Math.min(1, delta / softWindow));
        const opacity = 0.24 + level * 0.76;
        return (
          <React.Fragment key={`${word}-${idx}`}>
            <span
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
          <span
            key={char}
            className="inline-block animate-odometer-tick"
          >
            {char}
          </span>
        </span>
      ))}
    </span>
  );
}
