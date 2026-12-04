"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Lenis from "lenis";
import { useGSAP } from "@gsap/react";
import {
  ArrowRight,
  Check,
  ExternalLink,
  Gift,
  Lock,
  MessageCircle,
  ShieldCheck,
  Shuffle,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  ensureGsap,
  hasValidDerangement,
  playAtelierChime,
  ScrollTrigger,
} from "@/lib/motion";
import { deriveReadableGiftTitle, isLikelyLogoOrIconUrl, safeExternalHref } from "@/lib/types";
import { SnowCanvas } from "./SnowCanvas";
import { BurstCanvas } from "./BurstCanvas";
import {
  ExchangeCountdownBadge,
  OdometerValue,
  ReadFillStatement,
  usePrefersReducedMotion,
} from "./KineticText";
import {
  AtelierBellsSvg,
  CrimsonWaxSeal,
  DerangementRing,
  StoreWishThumbnail,
} from "./DispatchVisuals";
import {
  MagneticBox,
  ScrollReveal,
  TiltCard,
} from "./animations/MotionPrimitives";

const HeroScene3D = dynamic(
  () => import("./HeroScene3D").then((mod) => mod.HeroScene3D),
  { ssr: false }
);
const DerangementStage3D = dynamic(
  () => import("./three/DerangementStage3D").then((mod) => mod.DerangementStage3D),
  { ssr: false }
);
const FinaleStage3D = dynamic(
  () => import("./three/FinaleStage3D").then((mod) => mod.FinaleStage3D),
  { ssr: false }
);

interface LandingScreenProps {
  isAuthenticated?: boolean;
}

interface SandboxMember {
  id: string;
  name: string;
  color: string;
  wishTitle: string;
  wishPrice: string;
  wishDomain: string;
  wishUrl: string;
}

const SANDBOX_MEMBERS: SandboxMember[] = [
  {
    id: "alice",
    name: "Alice Mercer",
    color: "#9E1621",
    wishTitle: "Fellow Carter Move Mug (Matte Black)",
    wishPrice: "$32",
    wishDomain: "fellowproducts.com",
    wishUrl: "https://fellowproducts.com/products/carter-move-mug",
  },
  {
    id: "marcus",
    name: "Marcus Vance",
    color: "#163B2C",
    wishTitle: "Hario V60 Ceramic Coffee Dripper",
    wishPrice: "$28",
    wishDomain: "hario-usa.com",
    wishUrl: "https://www.hario-usa.com/products/v60-ceramic-coffee-dripper",
  },
  {
    id: "elena",
    name: "Elena Rostova",
    color: "#825600",
    wishTitle: "Rishi Organic Masala Chai & Matcha Set",
    wishPrice: "$30",
    wishDomain: "rishi-tea.com",
    wishUrl: "https://rishi-tea.com/collections/tea",
  },
  {
    id: "liam",
    name: "Liam Chen",
    color: "#255943",
    wishTitle: "Orbitkey Leather Key Organizer",
    wishPrice: "$38",
    wishDomain: "orbitkey.com",
    wishUrl: "https://www.orbitkey.com/collections/key-organiser",
  },
];

function computeSandboxDerangement(
  ids: string[],
  blockPair: boolean
): Record<string, string> {
  const pool = [...ids];
  const isValid = (candidate: string[]) =>
    ids.every((id, idx) => {
      const target = candidate[idx];
      if (target === id) return false;
      if (blockPair) {
        if (id === "alice" && target === "elena") return false;
        if (id === "elena" && target === "alice") return false;
      }
      return true;
    });

  for (let attempt = 0; attempt < 60; attempt++) {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    if (isValid(pool)) {
      return Object.fromEntries(ids.map((id, idx) => [id, pool[idx]]));
    }
  }

  // Deterministic fallback shift (with Alice->Marcus->Elena->Liam->Alice, Alice<->Elena never touches)
  return {
    alice: "marcus",
    marcus: "elena",
    elena: "liam",
    liam: "alice",
  };
}

export function LandingScreen({ isAuthenticated = false }: LandingScreenProps) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const envelopeRef = useRef<HTMLDivElement>(null);
  const heroScrollRef = useRef<number>(0);
  const cycleProgressRef = useRef<number>(1);
  const magneticBtnRef = useRef<HTMLAnchorElement>(null);
  const zeroPeekCardRef = useRef<HTMLElement>(null);

  const reduced = usePrefersReducedMotion();

  const [soundEnabled, setSoundEnabled] = useState(false);
  const [bellsRinging, setBellsRinging] = useState(false);
  const [burstKey, setBurstKey] = useState(0);

  const [zeroPeekLens, setZeroPeekLens] = useState<"outgoing" | "incoming">(
    "outgoing"
  );

  // Interactive Sandbox state
  const [sandboxTab, setSandboxTab] = useState<"assigner" | "wishlist">(
    "assigner"
  );
  const [blockAliceElena, setBlockAliceElena] = useState(true);
  const [pairs, setPairs] = useState<Record<string, string>>({
    alice: "marcus",
    marcus: "elena",
    elena: "liam",
    liam: "alice",
  });
  const [shuffleCount, setShuffleCount] = useState(1);
  const [selectedViewerId, setSelectedViewerId] = useState<string>("alice");
  const [shuffling, setShuffling] = useState(false);
  const [sampleUrl, setSampleUrl] = useState(
    "https://fellowproducts.com/products/carter-move-mug"
  );

  // Lenis smooth scroll + ScrollTrigger sync
  useEffect(() => {
    if (reduced) {
      cycleProgressRef.current = 1;
      return;
    }
    const gsap = ensureGsap();
    const lenis = new Lenis({
      lerp: 0.1,
      smoothWheel: true,
    });
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, [reduced]);

  // Master Choreography (Opening Shot, Scroll Playhead, Cut & Pointer Physics)
  useGSAP(
    () => {
      if (reduced) return;
      const gsap = ensureGsap();

      // 1. Opening Title Shot (<= 1.1s, DOM readable from frame 0)
      const introTl = gsap.timeline({ defaults: { ease: "outOfCut" } });
      introTl
        .from(".hero-mask-line > span", {
          yPercent: 108,
          duration: 0.78,
          stagger: 0.09,
          clearProps: "transform",
        })
        .from(
          ".hero-stagger",
          {
            y: 16,
            opacity: 0,
            duration: 0.55,
            stagger: 0.07,
            clearProps: "transform,opacity",
          },
          0.18
        );

      if (envelopeRef.current) {
        introTl.from(
          envelopeRef.current,
          {
            y: 28,
            rotate: -3,
            scale: 0.96,
            opacity: 0,
            duration: 0.85,
            ease: "arrive",
            clearProps: "transform,opacity",
          },
          0.12
        );
      }

      // 2. Global Hairline Scroll Playhead + Hero 3D Scroll Scrub (no React re-render)
      if (progressBarRef.current) {
        gsap.to(progressBarRef.current, {
          scaleX: 1,
          ease: "none",
          scrollTrigger: {
            trigger: rootRef.current,
            start: "top top",
            end: "bottom bottom",
            scrub: true,
          },
        });
      }

      ScrollTrigger.create({
        trigger: "[data-scene='opening']",
        start: "top top",
        end: "bottom top",
        scrub: true,
        onUpdate: (self) => {
          heroScrollRef.current = self.progress;
        },
      });

      // 3. Cycle Ring Scrub (Scene 2 — updates ref directly at 60fps with zero React re-renders)
      cycleProgressRef.current = 0.28;
      ScrollTrigger.create({
        trigger: "[data-scene='cycle']",
        start: "top 78%",
        end: "center 42%",
        scrub: 0.35,
        onUpdate: (self) => {
          cycleProgressRef.current = 0.15 + self.progress * 0.85;
        },
      });

      // 4. Zero-Peek Dark Spruce Chamber Cut (Scene 3)
      if (zeroPeekCardRef.current) {
        gsap.fromTo(
          zeroPeekCardRef.current,
          { clipPath: "inset(5% 3% 5% 3% round 28px)" },
          {
            clipPath: "inset(0% 0% 0% 0% round 28px)",
            ease: "none",
            scrollTrigger: {
              trigger: zeroPeekCardRef.current,
              start: "top 88%",
              end: "top 35%",
              scrub: 0.4,
            },
          }
        );
      }

      // 5. Fine-pointer only envelope tilt & primary CTA subtle magnetic detent
      const finePointer = window.matchMedia("(pointer: fine)").matches;
      if (finePointer && envelopeRef.current) {
        const rxTo = gsap.quickTo(envelopeRef.current, "rotateX", {
          duration: 0.45,
          ease: "settle",
        });
        const ryTo = gsap.quickTo(envelopeRef.current, "rotateY", {
          duration: 0.45,
          ease: "settle",
        });
        const onStageMove = (e: PointerEvent) => {
          const rect = envelopeRef.current?.getBoundingClientRect();
          if (!rect) return;
          const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
          const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
          ryTo(Math.max(-5, Math.min(5, nx * 5)));
          rxTo(Math.max(-4, Math.min(4, -ny * 4)));
        };
        const onStageLeave = () => {
          rxTo(0);
          ryTo(0);
        };
        const el = envelopeRef.current;
        el.addEventListener("pointermove", onStageMove);
        el.addEventListener("pointerleave", onStageLeave);

        return () => {
          el.removeEventListener("pointermove", onStageMove);
          el.removeEventListener("pointerleave", onStageLeave);
        };
      }
    },
    { scope: rootRef, dependencies: [reduced] }
  );

  const startHref = isAuthenticated ? "/?tab=circle" : "/login";
  const wishlistHref = isAuthenticated ? "/?tab=wishlist" : "/login";
  const revealHref = isAuthenticated ? "/?tab=reveal" : "/login";

  function handleRingBells() {
    setBellsRinging(true);
    setBurstKey((k) => k + 1);
    if (soundEnabled) {
      playAtelierChime("bell");
    }
    setTimeout(() => setBellsRinging(false), 1500);
  }

  function handleShuffleDemo() {
    setShuffling(true);
    if (soundEnabled) {
      playAtelierChime("shuffle");
    }
    const ids = SANDBOX_MEMBERS.map((m) => m.id);
    setTimeout(() => {
      setPairs(computeSandboxDerangement(ids, blockAliceElena));
      setShuffleCount((c) => c + 1);
      setShuffling(false);
    }, 320);
  }

  function handleToggleExclusion(next: boolean) {
    setBlockAliceElena(next);
    const ids = SANDBOX_MEMBERS.map((m) => m.id);
    setPairs(computeSandboxDerangement(ids, next));
    setShuffleCount((c) => c + 1);
  }

  function handleCtaMove(e: React.PointerEvent<HTMLAnchorElement>) {
    if (reduced || !window.matchMedia("(pointer: fine)").matches) return;
    const el = magneticBtnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const dx = Math.max(-5, Math.min(5, (e.clientX - r.left - r.width / 2) * 0.16));
    const dy = Math.max(-4, Math.min(4, (e.clientY - r.top - r.height / 2) * 0.16));
    ensureGsap().to(el, { x: dx, y: dy, duration: 0.28, ease: "settle" });
  }

  function handleCtaLeave() {
    const el = magneticBtnRef.current;
    if (!el) return;
    ensureGsap().to(el, { x: 0, y: 0, duration: 0.42, ease: "springSettle" });
  }

  const viewer =
    SANDBOX_MEMBERS.find((m) => m.id === selectedViewerId) ??
    SANDBOX_MEMBERS[0];
  const giftee =
    SANDBOX_MEMBERS.find((m) => m.id === pairs[viewer.id]) ??
    SANDBOX_MEMBERS[1];

  const previewInfo = useMemo(() => {
    const trimmed = sampleUrl.trim();
    try {
      const normalized = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `https://${trimmed}`;
      const urlObj = new URL(normalized);
      const directImage =
        /\.(?:jpe?g|png|webp|avif|gif)$/i.test(urlObj.pathname) &&
        !isLikelyLogoOrIconUrl(normalized)
          ? safeExternalHref(normalized)
          : null;
      return {
        domain: urlObj.hostname.replace(/^www\./i, ""),
        title: deriveReadableGiftTitle(normalized) || "Store Gift Item",
        image: directImage,
      };
    } catch {
      return {
        domain: "store.example.com",
        title: "Ready for Your Secret Santa",
        image: null,
      };
    }
  }, [sampleUrl]);

  const cycleValid = useMemo(
    () =>
      hasValidDerangement(
        SANDBOX_MEMBERS.map((m) => m.id),
        blockAliceElena ? [{ userAId: "alice", userBId: "elena" }] : []
      ),
    [blockAliceElena]
  );

  return (
    <div ref={rootRef} className="relative z-20 min-h-screen flex flex-col">
      <SnowCanvas flakeCount={68} zIndexClass="z-10" />
      <BurstCanvas triggerKey={burstKey} />

      {/* Top Scroll Playhead Progress Hairline */}
      <div className="fixed top-0 left-0 right-0 h-[2.5px] z-50 pointer-events-none bg-transparent">
        <div
          ref={progressBarRef}
          className="h-full bg-cranberry origin-left scale-x-0"
        />
      </div>

      {/* FLOATING ARCHITECTURAL CHROME */}
      <header className="sticky top-4 z-40 px-4 sm:px-6">
        <div className="max-w-[1180px] mx-auto surface-liquid-chrome rounded-full px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3">
          <Link
            href="/landing"
            className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-cranberry focus-visible:outline-offset-4 rounded-full"
          >
            <span className="w-3 h-3 rounded-full bg-cranberry shadow-[0_0_0_3px_rgba(158,22,33,0.14)] shrink-0" />
            <span className="font-display text-[1.32rem] font-bold tracking-tight text-frost-ink whitespace-nowrap">
              Secret Santa
            </span>
          </Link>

          <nav
            className="hidden lg:flex items-center gap-5 xl:gap-6 whitespace-nowrap"
            aria-label="Page sections"
          >
            <a
              href="#circle-protocol"
              className="font-label text-label-md text-frost-secondary hover:text-frost-ink transition-colors"
            >
              How It Draws
            </a>
            <a
              href="#zero-peek"
              className="font-label text-label-md text-frost-secondary hover:text-frost-ink transition-colors"
            >
              Zero-Peek
            </a>
            <a
              href="#live-sandbox"
              className="font-label text-label-md text-frost-secondary hover:text-frost-ink transition-colors"
            >
              Live Sandbox
            </a>
            <Link
              href={wishlistHref}
              className="font-label text-label-md text-frost-secondary hover:text-frost-ink transition-colors"
            >
              Wishlist
            </Link>
            <Link
              href={revealHref}
              className="font-label text-label-md text-frost-secondary hover:text-frost-ink transition-colors"
            >
              Wax Seal
            </Link>
          </nav>

          <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                aria-pressed={soundEnabled}
                aria-label={soundEnabled ? "Mute chime sound" : "Enable chime sound"}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-light-outline-variant bg-white/75 text-frost-secondary hover:text-frost-ink font-label text-label-sm transition-colors cursor-pointer"
              >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-pine" aria-hidden="true" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {soundEnabled ? "Chime On" : "Sound Off"}
              </span>
            </button>

            <Link
              href={startHref}
              className="btn-wax px-4 sm:px-5 py-2 rounded-full font-label text-label-md inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>{isAuthenticated ? "Open Circle" : "Sign In"}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col gap-20 sm:gap-28 pb-20 pt-6 sm:pt-10">
        {/* BEAT 1: OPENING SHOT (Asymmetric Composition + Z-Depth Cotton Folio) */}
        <section
          data-scene="opening"
          className="px-4 sm:px-6 max-w-[1180px] w-full mx-auto min-h-[76svh] flex items-center"
        >
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-10 items-center">
            {/* Left 6 Cols: Monumental Editorial Anchor over soft radial alpine mist */}
            <div className="lg:col-span-6 relative flex flex-col items-start gap-6 py-4">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 -inset-y-4 sm:-inset-x-6 sm:-inset-y-6 -z-10 rounded-full"
                style={{
                  background:
                    "radial-gradient(ellipse at 42% 48%, rgba(247, 250, 253, 0.92) 0%, rgba(244, 248, 252, 0.65) 55%, rgba(244, 248, 252, 0) 82%)",
                }}
              />
              <ExchangeCountdownBadge />

              <h1
                className="font-display text-display-xl-mobile sm:text-display-xl text-frost-ink"
                aria-label="Give Without Giving Away"
              >
                <span className="mask-line hero-mask-line">
                  <span className="text-display-3d">Give Without</span>
                </span>
                <span className="mask-line hero-mask-line">
                  <span className="italic font-bold text-cranberry text-display-3d-cranberry">
                    Giving Away
                  </span>
                </span>
              </h1>

              <p className="hero-stagger font-body text-body-lg text-frost-ink/90 max-w-[44ch]">
                Private player sessions, exclusion-safe random draws, direct
                store wishlists, and two-way masked Elf chat—architected so not
                even the organizer sees who drew you.
              </p>

              <div className="hero-stagger flex flex-wrap items-center gap-3 pt-1">
                <Link
                  ref={magneticBtnRef}
                  href={startHref}
                  onPointerMove={handleCtaMove}
                  onPointerLeave={handleCtaLeave}
                  className="btn-wax inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full font-label text-label-lg"
                >
                  <span>
                    {isAuthenticated
                      ? "Enter Your Circle"
                      : "Start Secret Santa"}
                  </span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>

                <button
                  type="button"
                  onClick={() => {
                    document
                      .getElementById("live-sandbox")
                      ?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
                  }}
                  className="px-6 py-3.5 rounded-lg bg-white/95 border border-light-outline-variant text-frost-ink font-label text-label-md hover:bg-white transition-colors cursor-pointer"
                >
                  Try Live Sandbox
                </button>
              </div>
            </div>

            {/* Right 6 Cols: Interactive 3D Atelier Gift & Wax-Seal Stage (with instant sculpted fallback) */}
            <div className="lg:col-span-6 relative flex items-center justify-center">
              <div
                ref={envelopeRef}
                className="relative w-full max-w-[540px]"
              >
                {/* Interactive Golden Atelier Bells hanging at corner */}
                <button
                  type="button"
                  onClick={handleRingBells}
                  title="Click to chime the atelier bells"
                  aria-label="Ring atelier holiday bells"
                  className="bells-hover absolute -top-5 right-1 sm:right-4 z-30 bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-cranberry rounded-full"
                >
                  <AtelierBellsSvg ringing={bellsRinging} />
                </button>

                <HeroScene3D
                  onInteract={handleRingBells}
                  scrollProgressRef={heroScrollRef}
                  fallback={
                    <div className="relative w-full max-w-[490px] mx-auto rounded-[28px] surface-elevated p-6 sm:p-8">
                      <div className="relative pt-2 pb-1">
                        <svg
                          viewBox="0 0 420 135"
                          className="w-full h-auto pointer-events-none mb-2"
                          aria-hidden="true"
                        >
                          <path
                            d="M8,6 L210,114 L412,6"
                            fill="none"
                            stroke="rgba(16, 30, 25, 0.16)"
                            strokeWidth="1.2"
                          />
                          <line
                            x1="40"
                            y1="14"
                            x2="380"
                            y2="14"
                            stroke="rgba(196, 137, 28, 0.35)"
                            strokeWidth="0.8"
                            strokeDasharray="3 4"
                          />
                        </svg>

                        <div className="-mt-16 mb-5 flex justify-center relative z-10">
                          <button
                            type="button"
                            onClick={() => router.push(revealHref)}
                            aria-label="Open Wax-Seal Reveal"
                            className="wax-seal-btn rounded-full cursor-pointer focus-visible:outline-2 focus-visible:outline-cranberry focus-visible:outline-offset-4"
                          >
                            <CrimsonWaxSeal size="lg" label="SS" />
                          </button>
                        </div>

                        <div className="border-t border-light-outline-variant/80 pt-4 flex flex-col gap-3">
                          <div className="flex items-center justify-between gap-2 text-mono-md font-mono">
                            <span className="text-frost-muted">PRIVATE EXCHANGE</span>
                            <span className="text-pine font-semibold">
                              1-WAY SEALED
                            </span>
                          </div>

                          <div className="grid grid-cols-2 divide-x divide-light-outline-variant/75 pt-2 border-t border-light-outline-variant/50">
                            <div className="pr-4 py-1">
                              <span className="block font-label text-label-sm text-frost-muted">
                                Outgoing Match
                              </span>
                              <span className="mt-0.5 block font-display text-title-lg text-frost-ink">
                                Marcus Vance
                              </span>
                            </div>
                            <div className="pl-4 py-1">
                              <span className="block font-label text-label-sm text-frost-muted">
                                Incoming Santa
                              </span>
                              <span className="mt-0.5 inline-flex items-center gap-1.5 font-mono text-mono-md text-cranberry">
                                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                                Sealed Secret
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  }
                />
              </div>
            </div>
          </div>
        </section>

        {/* BEAT 2: SCROLL-SCRUBBED 3D DERANGEMENT ORBITAL STAGE & RULES */}
        <section
          id="circle-protocol"
          data-scene="cycle"
          className="scroll-mt-24 px-4 sm:px-6 max-w-[1180px] w-full mx-auto"
        >
          <ScrollReveal>
            <div className="surface-paper rounded-[24px] p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-5 flex items-center justify-center">
                <DerangementStage3D
                  members={SANDBOX_MEMBERS}
                  pairs={pairs}
                  activeId={selectedViewerId}
                  excludedPair={blockAliceElena ? ["alice", "elena"] : null}
                  progress={1}
                  progressRef={cycleProgressRef}
                  onSelectMember={(id) => setSelectedViewerId(id)}
                  fallback={
                    <DerangementRing
                      members={SANDBOX_MEMBERS}
                      pairs={pairs}
                      activeId={selectedViewerId}
                      excludedPair={blockAliceElena ? ["alice", "elena"] : null}
                      progress={1}
                      onSelectMember={(id) => setSelectedViewerId(id)}
                    />
                  }
                />
              </div>

              <div className="lg:col-span-7 flex flex-col gap-6">
                <h2 className="font-display text-display-lg-mobile sm:text-display-lg text-frost-ink text-display-3d">
                  Every circle solves a constraint-safe cycle.
                </h2>

                <ul className="divide-y divide-light-outline-variant/80 border-t border-b border-light-outline-variant/80">
                  <ScrollReveal delay={40}>
                    <li className="py-4 flex items-baseline gap-4 transition-transform duration-200 hover:translate-x-1">
                      <span className="font-mono text-mono-md text-cranberry shrink-0">
                        Exclusion Rules
                      </span>
                      <span className="font-body text-body-md text-frost-secondary">
                        Keep couples, teammates, or last year&apos;s pairs apart automatically with custom Do-Not-Match rules.
                      </span>
                    </li>
                  </ScrollReveal>

                  <ScrollReveal delay={110}>
                    <li className="py-4 flex items-baseline gap-4 transition-transform duration-200 hover:translate-x-1">
                      <span className="font-mono text-mono-md text-pine shrink-0">
                        Store Wishlists
                      </span>
                      <span className="font-body text-body-md text-frost-secondary">
                        Paste any store URL to preview the product photo, title, and budget cap before adding it to your list.
                      </span>
                    </li>
                  </ScrollReveal>

                  <ScrollReveal delay={180}>
                    <li className="py-4 flex items-baseline gap-4 transition-transform duration-200 hover:translate-x-1">
                      <span className="font-mono text-mono-md text-light-tertiary shrink-0">
                        Masked Elf Chat
                      </span>
                      <span className="font-body text-body-md text-frost-secondary">
                        Ask about sizing, colors, or snacks anonymously without ever revealing your identity.
                      </span>
                    </li>
                  </ScrollReveal>
                </ul>
              </div>
            </div>
          </ScrollReveal>
        </section>

        {/* BEAT 3: DESIGNED ACT-BREAK CUT — THE ZERO-PEEK SPRUCE CHAMBER */}
        <section
          id="zero-peek"
          data-scene="zeropeek"
          className="scroll-mt-24 px-4 sm:px-6 max-w-[1180px] w-full mx-auto"
        >
          <article
            ref={zeroPeekCardRef}
            className="surface-spruce-chamber rounded-[24px] px-6 py-8 sm:px-14 sm:py-20 flex flex-col gap-8 sm:gap-12"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/15 pb-6">
              <div className="inline-flex items-center gap-2.5 text-gold-soft">
                <ShieldCheck className="w-4 h-4 text-gold-warm" aria-hidden="true" />
                <span className="font-mono text-mono-md tracking-wide uppercase">
                  Strict One-Way Secrecy
                </span>
              </div>

              <div
                className="inline-flex rounded-lg bg-white/10 p-1 backdrop-blur-xs"
                role="tablist"
                aria-label="Inspect privacy perspectives"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={zeroPeekLens === "outgoing"}
                  onClick={() => setZeroPeekLens("outgoing")}
                  className={`px-4 py-1.5 rounded-md font-label text-label-sm transition cursor-pointer ${
                    zeroPeekLens === "outgoing"
                      ? "bg-white text-frost-ink shadow-xs"
                      : "text-white/75 hover:text-white"
                  }`}
                >
                  Who You Buy For
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={zeroPeekLens === "incoming"}
                  onClick={() => setZeroPeekLens("incoming")}
                  className={`px-4 py-1.5 rounded-md font-label text-label-sm transition cursor-pointer ${
                    zeroPeekLens === "incoming"
                      ? "bg-white text-frost-ink shadow-xs"
                      : "text-white/75 hover:text-white"
                  }`}
                >
                  Who Buys For You
                </button>
              </div>
            </div>

            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-7">
                <ReadFillStatement
                  text="Only you can see who you are buying for. Not even the circle organizer knows who drew your name—so every surprise stays pure until gift night."
                  scrubSelector="#zero-peek"
                  className="font-display text-[2rem] sm:text-[2.75rem] leading-[1.1] tracking-[-0.02em] text-white text-display-3d-gold"
                />
              </div>

              <TiltCard
                glowTone={zeroPeekLens === "outgoing" ? "gold" : "cranberry"}
                intensity={6}
                className="lg:col-span-5 rounded-2xl bg-black/40 backdrop-blur-md border border-white/14 p-6 flex flex-col gap-4 text-white"
              >
                <div key={zeroPeekLens} className="card-flip-swap flex flex-col gap-4">
                  {zeroPeekLens === "outgoing" ? (
                    <>
                      <div className="flex items-center justify-between gap-2 border-b border-white/12 pb-3">
                        <div>
                          <span className="block font-mono text-[11px] uppercase tracking-wider text-gold-soft">
                            Your Outgoing Match
                          </span>
                          <span className="font-display text-headline-md text-white">
                            Marcus Vance
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-pine/70 border border-white/15 font-label text-[11px] text-white">
                          <Check className="w-3 h-3" aria-hidden="true" />
                          Unlocked
                        </span>
                      </div>
                      <div className="flex flex-col gap-2 text-body-sm text-white/85">
                        <p>
                          <strong className="text-gold-soft">Top Wish:</strong>{" "}
                          Hario V60 Ceramic Coffee Dripper · $28
                        </p>
                        <p>
                          <strong className="text-gold-soft">Gift Hints:</strong>{" "}
                          Single-origin pour-over coffee, Desk 4B drop-off
                        </p>
                        <p className="inline-flex items-center gap-1.5 text-white/70 pt-1">
                          <Gift className="w-3.5 h-3.5 text-gold-warm" aria-hidden="true" />
                          Claimed items stay hidden from Marcus
                        </p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-2 border-b border-white/12 pb-3">
                        <div>
                          <span className="block font-mono text-[11px] uppercase tracking-wider text-gold-soft">
                            Your Secret Santa
                          </span>
                          <span className="font-display text-headline-md text-white">
                            Mystery Elf
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-cranberry/80 border border-white/15 font-label text-[11px] text-white">
                          <Lock className="w-3 h-3" aria-hidden="true" />
                          Identity Sealed
                        </span>
                      </div>
                      <div className="flex flex-col gap-2.5 text-body-sm text-white/85">
                        <p>
                          <strong className="text-gold-soft">Gift Progress:</strong>{" "}
                          Wrapped &amp; Ready for Exchange
                        </p>
                        <div className="rounded-xl bg-white/10 px-3.5 py-2.5 flex items-start gap-2.5">
                          <MessageCircle className="w-4 h-4 text-gold-warm shrink-0 mt-0.5" aria-hidden="true" />
                          <span>
                            &ldquo;Do you prefer espresso roast or matcha?&rdquo;
                            — <em>Your Secret Elf</em>
                          </span>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </TiltCard>
            </div>
          </article>
        </section>

        {/* BEAT 4: THE AUDIENCE'S PART — INTERACTIVE ATELIER SANDBOX */}
        <section
          id="live-sandbox"
          data-scene="sandbox"
          className="scroll-mt-24 px-4 sm:px-6 max-w-[1180px] w-full mx-auto"
        >
          <div className="surface-elevated rounded-[28px] p-7 sm:p-12 flex flex-col gap-8">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-light-outline-variant/80 pb-5">
              <h2 className="font-display text-headline-lg text-frost-ink">
                Atelier Sandbox
              </h2>

              <div
                className="flex flex-wrap items-center gap-1.5 rounded-lg bg-light-surface-container p-1"
                role="tablist"
                aria-label="Sandbox tools"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={sandboxTab === "assigner"}
                  onClick={() => setSandboxTab("assigner")}
                  className={`px-4 py-1.5 rounded-md font-label text-label-sm transition cursor-pointer ${
                    sandboxTab === "assigner"
                      ? "bg-cranberry text-white shadow-xs"
                      : "text-frost-secondary hover:text-frost-ink"
                  }`}
                >
                  Random Assigner
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sandboxTab === "wishlist"}
                  onClick={() => setSandboxTab("wishlist")}
                  className={`px-4 py-1.5 rounded-md font-label text-label-sm transition cursor-pointer ${
                    sandboxTab === "wishlist"
                      ? "bg-pine text-white shadow-xs"
                      : "text-frost-secondary hover:text-frost-ink"
                  }`}
                >
                  Store URL Preview
                </button>
              </div>
            </div>

            {sandboxTab === "assigner" ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start app-panel-in">
                <div className="lg:col-span-5 flex flex-col gap-4">
                  <p className="font-body text-body-md text-frost-secondary">
                    Step into any player&apos;s session and shuffle the cycle.
                    They see who they buy for—never who drew them.
                  </p>

                  <div className="grid grid-cols-2 gap-2">
                    {SANDBOX_MEMBERS.map((m) => {
                      const active = m.id === selectedViewerId;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSelectedViewerId(m.id)}
                          className={`rounded-xl px-3.5 py-2.5 border flex items-center gap-2.5 text-left transition cursor-pointer ${
                            active
                              ? "bg-white border-cranberry ring-2 ring-cranberry/15 shadow-xs"
                              : "bg-light-surface-container-low border-light-outline-variant/80 hover:bg-white"
                          }`}
                        >
                          <span
                            className="w-7 h-7 rounded-full text-xs font-bold text-white flex items-center justify-center shrink-0"
                            style={{ backgroundColor: m.color }}
                          >
                            {m.name[0]}
                          </span>
                          <span className="font-label text-label-sm text-frost-ink truncate">
                            {m.name.split(" ")[0]}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Live Constraint Toggle */}
                  <div className="flex items-center justify-between gap-3 py-2 border-t border-b border-light-outline-variant/70">
                    <span className="font-label text-label-sm text-frost-ink">
                      Exclude Alice ↔ Elena
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={blockAliceElena}
                      onClick={() => handleToggleExclusion(!blockAliceElena)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full p-0.5 transition-colors ${
                        blockAliceElena ? "bg-pine" : "bg-light-outline"
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                          blockAliceElena ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={shuffling || !cycleValid}
                      onClick={handleShuffleDemo}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-pine text-white font-label text-label-md hover:brightness-110 transition cursor-pointer"
                    >
                      <Shuffle
                        className={`w-4 h-4 ${shuffling ? "animate-spin" : ""}`}
                        aria-hidden="true"
                      />
                      <span>
                        {shuffling ? "Solving Cycle…" : "Shuffle Demo Draw"}
                      </span>
                    </button>
                    <span className="px-3 py-2 rounded-lg bg-light-surface-container font-mono text-mono-md text-frost-muted">
                      #<OdometerValue value={shuffleCount} />
                    </span>
                  </div>
                </div>

                {/* Clean hairline-split Outgoing vs Incoming 3D-tilted comparison panes */}
                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
                  <TiltCard
                    glowTone="cranberry"
                    intensity={4.5}
                    className={`rounded-2xl bg-white/65 border border-light-outline-variant/75 border-t-2 border-t-cranberry p-5 flex flex-col justify-between gap-4 ${
                      shuffling ? "shuffle-pulse" : ""
                    }`}
                  >
                    <div key={`${viewer.id}-${giftee.id}`} className="card-flip-swap">
                      <h3 className="font-display text-headline-md text-frost-ink">
                        Buying for {giftee.name}
                      </h3>
                      <p className="font-body text-body-sm text-frost-secondary mt-2">
                        {viewer.name.split(" ")[0]}&apos;s unlocked match wish:{" "}
                        {giftee.wishTitle} (
                        <strong className="font-mono text-cranberry">
                          {giftee.wishPrice}
                        </strong>
                        )
                      </p>
                    </div>
                    <a
                      href={giftee.wishUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-label text-label-sm text-pine hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      Open {giftee.wishDomain}
                    </a>
                  </TiltCard>

                  <TiltCard
                    glowTone="pine"
                    intensity={4.5}
                    className={`rounded-2xl bg-white/65 border border-light-outline-variant/75 border-t-2 border-t-pine p-5 flex flex-col justify-between gap-4 ${
                      shuffling ? "shuffle-pulse" : ""
                    }`}
                  >
                    <div>
                      <h3 className="font-display text-headline-md text-frost-ink inline-flex items-center gap-2">
                        <Lock className="w-4 h-4 text-pine" aria-hidden="true" />
                        Incoming Sealed
                      </h3>
                      <p className="font-body text-body-sm text-frost-secondary mt-2">
                        Kept completely secret until exchange night.{" "}
                        {viewer.name.split(" ")[0]} sees only anonymized gift
                        progress &amp; Elf messages.
                      </p>
                    </div>
                    <Link
                      href={startHref}
                      className="font-label text-label-sm text-cranberry hover:underline"
                    >
                      {isAuthenticated
                        ? "Open live circle →"
                        : "Sign in to start a circle →"}
                    </Link>
                  </TiltCard>
                </div>
              </div>
            ) : null}

            {sandboxTab === "wishlist" ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center app-panel-in">
                <div className="lg:col-span-6 flex flex-col gap-3">
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-frost-ink">
                      Paste Any Store URL
                    </span>
                    <input
                      type="text"
                      inputMode="url"
                      value={sampleUrl}
                      onChange={(e) => setSampleUrl(e.target.value)}
                      placeholder="https://store.example.com/products/travel-mug"
                      className="w-full rounded-xl bg-light-surface-container-low border border-light-outline-variant px-4 py-2.5 text-body-md text-frost-ink outline-none focus-visible:ring-2 focus-visible:ring-pine"
                    />
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      {
                        label: "Travel Mug",
                        url: "https://fellowproducts.com/products/carter-move-mug",
                      },
                      {
                        label: "Coffee Dripper",
                        url: "https://www.hario-usa.com/products/v60-ceramic-coffee-dripper",
                      },
                      {
                        label: "Dotted Notebook",
                        url: "https://www.leuchtturm1917.us/notebook-classic.html",
                      },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setSampleUrl(preset.url)}
                        className="px-2.5 py-1 rounded-full bg-light-surface-container border border-light-outline-variant/80 font-label text-[11px] text-frost-secondary hover:text-frost-ink cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <p className="font-body text-body-sm text-frost-muted">
                    Inside your workspace, pasting any store link fetches the
                    live product title and photo while checking your circle&apos;s
                    budget cap.
                  </p>
                </div>

                <TiltCard
                  glowTone="pine"
                  intensity={4}
                  className="lg:col-span-6 rounded-2xl bg-white/75 border border-light-outline-variant/80 border-t-2 border-t-pine p-5 flex items-center justify-between gap-4"
                >
                  <div
                    key={previewInfo.domain + previewInfo.title}
                    className="card-flip-swap flex items-center gap-3.5 min-w-0"
                  >
                    <StoreWishThumbnail
                      image={previewInfo.image}
                      domain={previewInfo.domain}
                      title={previewInfo.title}
                      size="md"
                    />
                    <div className="min-w-0">
                      <span className="font-mono text-mono-md text-pine">
                        {previewInfo.domain}
                      </span>
                      <p className="font-title text-title-md text-frost-ink truncate">
                        {previewInfo.title}
                      </p>
                      <p className="font-body text-body-sm text-frost-muted truncate">
                        {sampleUrl}
                      </p>
                    </div>
                  </div>
                  <Link
                    href={wishlistHref}
                    className="btn-wax px-4 py-2 rounded-full font-label text-label-sm whitespace-nowrap shrink-0"
                  >
                    Save Link
                  </Link>
                </TiltCard>
              </div>
            ) : null}
          </div>
        </section>

        {/* BEAT 5: FINAL FRAME — 3D NORTH-STAR FINALE & RHYMING CLOSURE */}
        <section
          data-scene="finale"
          className="px-4 sm:px-6 max-w-[1180px] w-full mx-auto text-center flex flex-col items-center gap-5 py-10"
        >
          <ScrollReveal direction="scale" className="w-full flex flex-col items-center gap-5">
            <FinaleStage3D
              fallback={
                <div className="py-2">
                  <CrimsonWaxSeal size="lg" label="SS" />
                </div>
              }
            />
            <h2 className="font-display text-display-lg-mobile sm:text-display-lg text-frost-ink text-display-3d">
              Ready for the exchange.
            </h2>
            <MagneticBox>
              <Link
                href={startHref}
                className="btn-wax inline-flex items-center gap-2.5 px-8 py-4 rounded-full font-label text-label-lg"
              >
                <span>
                  {isAuthenticated ? "Return to Circle" : "Open Your Circle"}
                </span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </MagneticBox>
          </ScrollReveal>
        </section>
      </main>

      <footer className="px-6 py-8 border-t border-light-outline-variant/60 bg-white/55">
        <div className="max-w-[1180px] mx-auto flex flex-wrap items-center justify-between gap-4 text-body-sm text-frost-muted">
          <span className="font-display text-title-md text-frost-ink">
            Secret Santa Atelier
          </span>
          <span>
            Private wishlists · One-way secrecy · Anonymous Elf chat
          </span>
        </div>
      </footer>
    </div>
  );
}
