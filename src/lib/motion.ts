import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Flip } from "gsap/Flip";

/**
 * Named cubic-bezier curves by dramatic job (adapted from cinematic-ui kit/ease.js).
 */
export const BEZIER = {
  inShot: [0.65, 0, 0.1, 1],
  intoCut: [0.8, 0, 0.1, 1],
  outOfCut: [0.05, 0.85, 0.3, 1],
  travel: [0.45, 0, 0.1, 1],
  arrive: [0.25, 0.8, 0.25, 1],
  settle: [0.22, 1, 0.36, 1],
  roll: [0.32, 0.72, 0, 1],
  fold: [0.4, 0, 0.2, 1],
  leave: [0.4, 0, 1, 1],
} as const;

export const EASE_CSS = Object.fromEntries(
  Object.entries(BEZIER).map(([k, p]) => [k, `cubic-bezier(${p.join(", ")})`])
) as Record<keyof typeof BEZIER, string>;

export function bezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const X = (s: number) => ((ax * s + bx) * s + cx) * s;
  const Y = (s: number) => ((ay * s + by) * s + cy) * s;
  const dX = (s: number) => (3 * ax * s + 2 * bx) * s + cx;

  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let s = t;
    for (let i = 0; i < 8; i++) {
      const err = X(s) - t;
      if (Math.abs(err) < 1e-6) return Y(s);
      const d = dX(s);
      if (Math.abs(d) < 1e-6) break;
      s -= err / d;
    }
    let lo = 0;
    let hi = 1;
    s = t;
    for (let i = 0; i < 40; i++) {
      const err = X(s) - t;
      if (Math.abs(err) < 1e-6) break;
      if (err > 0) hi = s;
      else lo = s;
      s = (lo + hi) / 2;
    }
    return Y(s);
  };
}

export function spring({
  zeta = 0.7,
  omega = 15,
  duration = 0.5,
}: { zeta?: number; omega?: number; duration?: number } = {}) {
  const raw = (s: number) => {
    if (zeta < 1) {
      const wd = omega * Math.sqrt(1 - zeta * zeta);
      return (
        1 -
        Math.exp(-zeta * omega * s) *
          (Math.cos(wd * s) + ((zeta * omega) / wd) * Math.sin(wd * s))
      );
    }
    if (zeta === 1) return 1 - Math.exp(-omega * s) * (1 + omega * s);
    const r = omega * Math.sqrt(zeta * zeta - 1);
    const a = -zeta * omega + r;
    const b = -zeta * omega - r;
    return 1 - (a * Math.exp(b * s) - b * Math.exp(a * s)) / (a - b);
  };
  const end = raw(duration);
  return (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : raw(t * duration) / end);
}

export const SPRING = {
  grow: { zeta: 0.7, omega: 15, duration: 0.5 },
  settle: { zeta: 0.98, omega: 19, duration: 0.38 },
} as const;

let registered = false;

export function ensureGsap() {
  if (typeof window === "undefined") return gsap;
  if (!registered) {
    gsap.registerPlugin(ScrollTrigger, Flip);
    for (const [name, p] of Object.entries(BEZIER)) {
      gsap.registerEase(name, bezier(p[0], p[1], p[2], p[3]));
    }
    gsap.registerEase("springGrow", spring(SPRING.grow));
    gsap.registerEase("springSettle", spring(SPRING.settle));
    registered = true;
  }
  return gsap;
}

export { ScrollTrigger, Flip };

/**
 * Pure client-side O(V * E) bipartite feasibility check for the Host Exclusion Matrix.
 * Supports 100+ participant circles smoothly without exponential backtracking.
 */
export function hasValidDerangement(
  participantIds: string[],
  exclusions: Array<{ userAId: string; userBId: string }>
): boolean {
  const uniqueIds = Array.from(new Set(participantIds));
  const n = uniqueIds.length;
  if (n < 2) return false;

  const idxById = new Map<string, number>();
  uniqueIds.forEach((id, i) => idxById.set(id, i));

  const forbidden: Set<number>[] = Array.from(
    { length: n },
    (_, i) => new Set<number>([i])
  );
  for (const rule of exclusions) {
    const a = idxById.get(rule.userAId);
    const b = idxById.get(rule.userBId);
    if (a !== undefined && b !== undefined) {
      forbidden[a].add(b);
      forbidden[b].add(a);
    }
  }

  const adj: number[][] = Array.from({ length: n }, () => []);
  const inDegree = new Int32Array(n);
  for (let s = 0; s < n; s++) {
    const blocked = forbidden[s];
    for (let r = 0; r < n; r++) {
      if (!blocked.has(r)) {
        adj[s].push(r);
        inDegree[r]++;
      }
    }
    if (adj[s].length === 0) return false;
  }
  for (let r = 0; r < n; r++) {
    if (inDegree[r] === 0) return false;
  }

  const ordered = Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => adj[a].length - adj[b].length
  );
  const matchOfSanta = new Int32Array(n).fill(-1);
  const matchOfRec = new Int32Array(n).fill(-1);

  for (const s of ordered) {
    for (const r of adj[s]) {
      if (matchOfRec[r] === -1) {
        matchOfSanta[s] = r;
        matchOfRec[r] = s;
        break;
      }
    }
  }

  const prevSanta = new Int32Array(n);
  const seenRec = new Int32Array(n);
  const queue = new Int32Array(n);
  let stamp = 0;

  for (const start of ordered) {
    if (matchOfSanta[start] !== -1) continue;
    stamp++;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    let foundR = -1;

    while (head < tail && foundR === -1) {
      const s = queue[head++];
      for (const r of adj[s]) {
        if (seenRec[r] === stamp) continue;
        seenRec[r] = stamp;
        prevSanta[r] = s;
        const nextS = matchOfRec[r];
        if (nextS === -1) {
          foundR = r;
          break;
        }
        queue[tail++] = nextS;
      }
    }

    if (foundR === -1) return false;

    let currR = foundR;
    while (currR !== -1) {
      const s = prevSanta[currR];
      const oldR = matchOfSanta[s];
      matchOfSanta[s] = currR;
      matchOfRec[currR] = s;
      if (s === start) break;
      currR = oldR;
    }
  }

  return true;
}

/**
 * Subtle crystalline 3-note chime on user interaction (opt-in sound toggle).
 */
export function playAtelierChime(variant: "bell" | "seal" | "shuffle" = "bell") {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes =
      variant === "seal"
        ? [523.25, 659.25, 783.99, 1046.5]
        : variant === "shuffle"
        ? [880, 1174.66]
        : [1046.5, 1318.5, 1567.98];

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = variant === "seal" ? "triangle" : "sine";
      const t0 = ctx.currentTime + i * 0.065;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.exponentialRampToValueAtTime(0.055, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.6);
    });
  } catch {
    // Web Audio unavailable
  }
}
