"use client";

import { RefObject, useEffect, useState } from "react";
import { canUseWebGL } from "../WebGLErrorBoundary";
import { usePrefersReducedMotion } from "../KineticText";

export type DeviceCapability = "high" | "medium" | "low";

export interface Device3DProfile {
  capability: DeviceCapability;
  isMobile: boolean;
  webglReady: boolean;
  reduced: boolean;
  dpr: [number, number];
}

/**
 * Probes hardware concurrency, viewport width, WebGL support, and motion preferences
 * so 3D scenes adapt geometry density, particle counts, and post-processing smoothly.
 */
export function useDeviceCapability(): Device3DProfile {
  const reduced = usePrefersReducedMotion();
  const [state, setState] = useState<{
    capability: DeviceCapability;
    isMobile: boolean;
    webglReady: boolean;
  }>({
    capability: "medium",
    isMobile: false,
    webglReady: false,
  });

  useEffect(() => {
    const webglReady = canUseWebGL();
    const isMobile =
      window.matchMedia("(max-width: 767px)").matches ||
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const cores = navigator.hardwareConcurrency || 4;

    let capability: DeviceCapability = "high";
    if (!webglReady) {
      capability = "low";
    } else if (isMobile || cores <= 2) {
      capability = "low";
    } else if (cores <= 4) {
      capability = "medium";
    }

    setState({ capability, isMobile, webglReady });
  }, []);

  return {
    ...state,
    reduced,
    dpr: state.capability === "low" ? [1, 1.5] : [1, 2],
  };
}

/**
 * Tracks whether a DOM container is currently intersecting the viewport (for pausing R3F loops)
 * and whether it has entered a generous preload band (for lazy-mounting below-the-fold canvases).
 */
export function useViewportStage(
  ref: RefObject<HTMLElement | null>,
  {
    eager = false,
    mountMargin = "480px",
  }: { eager?: boolean; mountMargin?: string } = {}
) {
  const [inView, setInView] = useState(eager);
  const [nearViewport, setNearViewport] = useState(eager);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setInView(true);
      setNearViewport(true);
      return;
    }

    const activeObs = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.02 }
    );
    activeObs.observe(el);

    let mountObs: IntersectionObserver | null = null;
    if (!eager && !nearViewport) {
      mountObs = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) {
            setNearViewport(true);
            mountObs?.disconnect();
          }
        },
        { rootMargin: mountMargin, threshold: 0.01 }
      );
      mountObs.observe(el);
    }

    return () => {
      activeObs.disconnect();
      mountObs?.disconnect();
    };
  }, [eager, mountMargin, nearViewport, ref]);

  return { inView, nearViewport };
}
