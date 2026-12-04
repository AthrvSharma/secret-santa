"use client";

import React, { useEffect, useRef } from "react";

interface SnowCanvasProps {
  flakeCount?: number;
  zIndexClass?: string;
}

interface Particle {
  x: number;
  y: number;
  z: number; // 0.35 (far) -> 1.35 (near foreground)
  r: number;
  speedY: number;
  speedX: number;
  phase: number;
  opacity: number;
  isGold: boolean;
  vx: number;
  vy: number;
}

function createGlowSprite(
  size: number,
  innerColor: string,
  midColor: string | null,
  outerColor: string
): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const gctx = c.getContext("2d");
  if (gctx) {
    const half = size / 2;
    const g = gctx.createRadialGradient(half, half, 0, half, half, half);
    g.addColorStop(0, innerColor);
    if (midColor) g.addColorStop(0.55, midColor);
    g.addColorStop(1, outerColor);
    gctx.fillStyle = g;
    gctx.fillRect(0, 0, size, size);
  }
  return c;
}

export function SnowCanvas({
  flakeCount = 72,
  zIndexClass = "z-20",
}: SnowCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = window.innerWidth;
    let height = window.innerHeight;

    const sizeCanvas = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    sizeCanvas();

    // Pre-bake radial sprites once so 60fps frames allocate zero CanvasGradient objects
    const goldSprite = createGlowSprite(
      32,
      "rgba(246, 206, 115, 1)",
      "rgba(212, 155, 39, 0.45)",
      "rgba(212, 155, 39, 0)"
    );
    const bokehSprite = createGlowSprite(
      32,
      "rgba(255, 255, 255, 1)",
      null,
      "rgba(255, 255, 255, 0)"
    );

    const mouse = { x: -9999, y: -9999, prevX: -9999, prevY: -9999, vx: 0, vy: 0 };
    let lastScrollY = window.scrollY;
    let scrollWind = 0;

    const onResize = () => sizeCanvas();
    const onMouseMove = (e: MouseEvent) => {
      if (mouse.prevX > -5000) {
        mouse.vx = Math.max(-18, Math.min(18, e.clientX - mouse.prevX));
        mouse.vy = Math.max(-18, Math.min(18, e.clientY - mouse.prevY));
      }
      mouse.prevX = e.clientX;
      mouse.prevY = e.clientY;
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    };
    const onMouseLeave = () => {
      mouse.x = -9999;
      mouse.y = -9999;
      mouse.prevX = -9999;
      mouse.prevY = -9999;
      mouse.vx = 0;
      mouse.vy = 0;
    };
    const onScroll = () => {
      const y = window.scrollY;
      const dy = y - lastScrollY;
      lastScrollY = y;
      scrollWind = Math.max(-14, Math.min(14, scrollWind + dy * 0.08));
    };

    window.addEventListener("resize", onResize);
    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("mouseleave", onMouseLeave);
    window.addEventListener("scroll", onScroll, { passive: true });

    const flakes: Particle[] = Array.from({ length: flakeCount }, (_, idx) => {
      const z = 0.35 + Math.random() * 1.0;
      const isGold = idx % 8 === 0;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        z,
        r: (Math.random() * 2.1 + 0.85) * z,
        speedY: (Math.random() * 0.56 + 0.28) * z,
        speedX: (Math.random() - 0.5) * 0.28 * z,
        phase: Math.random() * Math.PI * 2,
        opacity: isGold
          ? Math.min(0.68, 0.25 + z * 0.28)
          : Math.min(0.82, 0.22 + z * 0.42),
        isGold,
        vx: 0,
        vy: 0,
      };
    });

    let rafId = 0;
    let time = 0;

    const drawFlake = (f: Particle) => {
      if (f.isGold) {
        const size = f.r * 4.8;
        ctx.globalAlpha = f.opacity;
        ctx.drawImage(goldSprite, f.x - size / 2, f.y - size / 2, size, size);
        return;
      }

      if (f.z > 1.05) {
        const size = f.r * 3.8;
        ctx.globalAlpha = f.opacity;
        ctx.drawImage(bokehSprite, f.x - size / 2, f.y - size / 2, size, size);
      } else {
        ctx.globalAlpha = f.opacity;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = "#FFFFFF";
        ctx.fill();
      }
    };

    const renderStatic = () => {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        drawFlake(f);
      }
      ctx.globalAlpha = 1;
    };

    const animate = () => {
      if (document.hidden) {
        rafId = requestAnimationFrame(animate);
        return;
      }
      time += 0.016;
      scrollWind *= 0.9;
      mouse.vx *= 0.85;
      mouse.vy *= 0.85;

      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        const dx = f.x - mouse.x;
        const dy = f.y - mouse.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < 16900 && distSq > 0) {
          const dist = Math.sqrt(distSq);
          const force = (130 - dist) / 130;
          f.vx += ((dx / dist) * force * 0.95 + mouse.vx * 0.04 * force) * f.z;
          f.vy += ((dy / dist) * force * 0.95 + mouse.vy * 0.04 * force) * f.z;
        }
        f.vx *= 0.92;
        f.vy *= 0.92;

        const sway = Math.sin(time * 0.95 + f.phase) * 0.24 * f.z;
        f.x += f.speedX + sway + f.vx;
        f.y += f.speedY + f.vy - scrollWind * 0.16 * f.z;

        if (f.y > height + 12) {
          f.y = -12;
          f.x = Math.random() * width;
        } else if (f.y < -14) {
          f.y = height + 10;
          f.x = Math.random() * width;
        }
        if (f.x > width + 12) f.x = -12;
        if (f.x < -12) f.x = width + 12;

        drawFlake(f);
      }
      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(animate);
    };

    if (prefersReduced) {
      renderStatic();
    } else {
      animate();
    }

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseleave", onMouseLeave);
      window.removeEventListener("scroll", onScroll);
    };
  }, [flakeCount]);

  return (
    <canvas
      ref={canvasRef}
      className={`fixed inset-0 w-full h-full pointer-events-none ${zIndexClass}`}
      aria-hidden="true"
    />
  );
}
