"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "../KineticText";

export type GlowTone = "gold" | "cranberry" | "pine" | "frost";

const GLOW_GRADIENTS: Record<GlowTone, string> = {
  gold: "rgba(212, 155, 39, 0.16)",
  cranberry: "rgba(158, 22, 33, 0.13)",
  pine: "rgba(37, 89, 67, 0.14)",
  frost: "rgba(183, 217, 242, 0.24)",
};

interface TiltCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  intensity?: number;
  glowTone?: GlowTone;
  lift?: number;
  shine?: boolean;
}

/**
 * Interactive 3D perspective card with spring-damped pointer tilt and cursor-tracking specular sheen.
 * Automatically degrades to flat elevation on touch-only devices and prefers-reduced-motion.
 */
export function TiltCard({
  children,
  className = "",
  intensity = 5.5,
  glowTone = "gold",
  lift = 3,
  shine = true,
  style,
  onPointerMove,
  onPointerLeave,
  ...rest
}: TiltCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const sheenRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number>(0);
  const pendingRef = useRef<{ px: number; py: number } | null>(null);
  const reduced = usePrefersReducedMotion();
  const fineRef = useRef(false);

  useEffect(() => {
    fineRef.current = window.matchMedia("(pointer: fine)").matches;
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  function handleMove(e: React.PointerEvent<HTMLDivElement>) {
    onPointerMove?.(e);
    if (reduced || !fineRef.current || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pendingRef.current = {
      px: (e.clientX - rect.left) / rect.width,
      py: (e.clientY - rect.top) / rect.height,
    };
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      const coords = pendingRef.current;
      if (!coords || !cardRef.current) return;
      const { px, py } = coords;
      const rx = (0.5 - py) * intensity * 2;
      const ry = (px - 0.5) * intensity * 2;

      cardRef.current.style.transform = `perspective(1100px) rotateX(${rx.toFixed(
        2
      )}deg) rotateY(${ry.toFixed(2)}deg) translate3d(0, -${lift}px, 0)`;

      if (sheenRef.current && shine) {
        sheenRef.current.style.opacity = "1";
        sheenRef.current.style.background = `radial-gradient(360px circle at ${(
          px * 100
        ).toFixed(1)}% ${(py * 100).toFixed(1)}%, ${
          GLOW_GRADIENTS[glowTone]
        }, transparent 68%)`;
      }
    });
  }

  function handleLeave(e: React.PointerEvent<HTMLDivElement>) {
    onPointerLeave?.(e);
    cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    pendingRef.current = null;
    if (cardRef.current) {
      cardRef.current.style.transform =
        "perspective(1100px) rotateX(0deg) rotateY(0deg) translate3d(0, 0px, 0)";
    }
    if (sheenRef.current) {
      sheenRef.current.style.opacity = "0";
    }
  }

  return (
    <div
      ref={cardRef}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      className={`relative transition-transform duration-300 ease-[var(--ease-settle)] ${className}`}
      style={{ transformStyle: "preserve-3d", ...style }}
      {...rest}
    >
      {shine ? (
        <div
          ref={sheenRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-300 z-10"
        />
      ) : null}
      {children}
    </div>
  );
}

interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  direction?: "up" | "down" | "left" | "right" | "scale";
  delay?: number;
  duration?: number;
}

/**
 * GPU-accelerated intersection reveal with subtle 3D settle.
 * Uses once:true so content never stays hidden, and immediately renders under prefers-reduced-motion.
 */
export function ScrollReveal({
  children,
  className = "",
  direction = "up",
  delay = 0,
  duration = 560,
}: ScrollRevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (reduced) {
      setVisible(true);
      return;
    }
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }

    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -40px 0px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [reduced]);

  const hiddenTransform =
    direction === "up"
      ? "perspective(1000px) translate3d(0, 22px, 0) rotateX(-3deg)"
      : direction === "down"
      ? "perspective(1000px) translate3d(0, -22px, 0) rotateX(3deg)"
      : direction === "left"
      ? "translate3d(26px, 0, 0)"
      : direction === "right"
      ? "translate3d(-26px, 0, 0)"
      : "perspective(1000px) scale(0.96) translate3d(0, 12px, 0)";

  return (
    <div
      ref={ref}
      className={className}
      style={
        reduced
          ? undefined
          : {
              opacity: visible ? 1 : 0,
              transform: visible
                ? "perspective(1000px) translate3d(0, 0, 0) rotateX(0deg) scale(1)"
                : hiddenTransform,
              transitionProperty: "opacity, transform",
              transitionDuration: `${duration}ms`,
              transitionDelay: `${delay}ms`,
              transitionTimingFunction: "var(--ease-out-of-cut)",
            }
      }
    >
      {children}
    </div>
  );
}

interface MagneticBoxProps {
  children: React.ReactNode;
  className?: string;
  strength?: number;
}

/**
 * Wraps CTAs or interactive medallions with subtle pointer-magnetic drift on fine pointers.
 */
export function MagneticBox({
  children,
  className = "",
  strength = 0.18,
}: MagneticBoxProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const fineRef = useRef(false);

  useEffect(() => {
    fineRef.current = window.matchMedia("(pointer: fine)").matches;
  }, []);

  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    if (reduced || !fineRef.current || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const dx = Math.max(
      -7,
      Math.min(7, (e.clientX - rect.left - rect.width / 2) * strength)
    );
    const dy = Math.max(
      -6,
      Math.min(6, (e.clientY - rect.top - rect.height / 2) * strength)
    );
    ref.current.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(
      1
    )}px, 0)`;
  }

  function onLeave() {
    if (ref.current) {
      ref.current.style.transform = "translate3d(0px, 0px, 0)";
    }
  }

  return (
    <div
      ref={ref}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      className={`inline-block transition-transform duration-300 ease-[var(--ease-settle)] ${className}`}
    >
      {children}
    </div>
  );
}
