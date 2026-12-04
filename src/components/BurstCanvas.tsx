"use client";

import React, { useEffect, useRef } from "react";

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  spin: number;
  spinSpeed: number;
  tilt: number;
  tiltSpeed: number;
  alpha: number;
  decay: number;
  color: string;
  kind: "foil" | "spark";
}

const PALETTE = ["#D49B27", "#F6CE73", "#9E1621", "#BA1E2C", "#163B2C", "#FFFFFF"];

export function BurstCanvas({ triggerKey }: { triggerKey: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (triggerKey <= 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = width / 2;
    const cy = height / 2;

    const particles: BurstParticle[] = Array.from({ length: 110 }, (_, idx) => {
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * 11 + 3.2;
      const isSpark = idx % 3 === 0;
      return {
        x: cx + (Math.random() - 0.5) * 32,
        y: cy + (Math.random() - 0.5) * 32,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 3.6,
        w: isSpark ? Math.random() * 4 + 2.2 : Math.random() * 8 + 5,
        h: isSpark ? Math.random() * 4 + 2.2 : Math.random() * 4.5 + 3,
        spin: Math.random() * Math.PI * 2,
        spinSpeed: (Math.random() - 0.5) * 0.22,
        tilt: Math.random() * Math.PI,
        tiltSpeed: (Math.random() - 0.5) * 0.26,
        alpha: 1,
        decay: isSpark ? 0.021 : 0.014,
        color: PALETTE[idx % PALETTE.length],
        kind: isSpark ? "spark" : "foil",
      };
    });

    let rafId = 0;
    const frame = () => {
      ctx.clearRect(0, 0, width, height);
      let alive = false;
      for (const p of particles) {
        p.vx *= 0.985;
        p.vy = p.vy * 0.985 + 0.19;
        p.x += p.vx;
        p.y += p.vy;
        p.spin += p.spinSpeed;
        p.tilt += p.tiltSpeed;
        p.alpha -= p.decay;

        if (p.alpha > 0.01) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.spin);

          if (p.kind === "spark") {
            ctx.beginPath();
            ctx.arc(0, 0, p.w * 0.65, 0, Math.PI * 2);
            ctx.fillStyle = p.color;
            ctx.fill();
          } else {
            const foldScale = Math.cos(p.tilt);
            ctx.scale(1, Math.abs(foldScale) * 0.9 + 0.1);
            ctx.fillStyle = p.color;
            ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          }

          ctx.restore();
        }
      }
      if (alive) {
        rafId = requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    frame();
    return () => cancelAnimationFrame(rafId);
  }, [triggerKey]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 w-full h-full pointer-events-none z-50"
      aria-hidden="true"
    />
  );
}
