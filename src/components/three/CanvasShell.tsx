"use client";

import React, { Suspense, useRef } from "react";
import { Canvas, type CanvasProps } from "@react-three/fiber";
import { WebGLErrorBoundary } from "../WebGLErrorBoundary";
import { useDeviceCapability, useViewportStage } from "./useDeviceCapability";

interface CanvasShellProps {
  children: React.ReactNode;
  fallback: React.ReactNode;
  className?: string;
  eager?: boolean;
  mountMargin?: string;
  allowOnLowCapability?: boolean;
  camera?: CanvasProps["camera"];
  shadows?: CanvasProps["shadows"];
  gl?: CanvasProps["gl"];
  style?: React.CSSProperties;
  ariaLabel?: string;
  overlay?: React.ReactNode;
}

/**
 * Shared production-safe React Three Fiber Canvas container:
 * - Defers offscreen WebGL initialization until near viewport (when eager=false)
 * - Switches frameloop to "demand" when offscreen or under prefers-reduced-motion
 * - Caps DPR per device capability & wraps children in Suspense + WebGLErrorBoundary
 */
export function CanvasShell({
  children,
  fallback,
  className = "",
  eager = false,
  mountMargin = "480px",
  allowOnLowCapability = true,
  camera = { position: [0, 0.35, 6], fov: 30 },
  shadows = "percentage",
  gl,
  style,
  ariaLabel,
  overlay,
}: CanvasShellProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { capability, webglReady, reduced, dpr } = useDeviceCapability();
  const { inView, nearViewport } = useViewportStage(containerRef, {
    eager,
    mountMargin,
  });

  const canRenderWebGL =
    webglReady && (allowOnLowCapability || capability !== "low");

  return (
    <div
      ref={containerRef}
      className={`relative select-none ${className}`}
      style={{ touchAction: "pan-y", ...style }}
      aria-label={ariaLabel}
    >
      {!canRenderWebGL || !nearViewport ? (
        <div className="w-full h-full flex items-center justify-center">
          {fallback}
        </div>
      ) : (
        <WebGLErrorBoundary fallback={fallback}>
          <Suspense
            fallback={
              <div className="w-full h-full flex items-center justify-center opacity-80">
                {fallback}
              </div>
            }
          >
            <Canvas
              shadows={shadows}
              dpr={dpr}
              frameloop={inView && !reduced ? "always" : "demand"}
              camera={camera}
              gl={{
                alpha: true,
                antialias: true,
                powerPreference: "high-performance",
                ...gl,
              }}
            >
              {children}
            </Canvas>
          </Suspense>
        </WebGLErrorBoundary>
      )}
      {overlay}
    </div>
  );
}
