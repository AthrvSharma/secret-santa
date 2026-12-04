"use client";

import React, { useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useGSAP } from "@gsap/react";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Lock, ShieldCheck, Users } from "lucide-react";
import { ensureGsap } from "@/lib/motion";
import { SnowCanvas } from "./SnowCanvas";
import { CrimsonWaxSeal } from "./DispatchVisuals";
import { usePrefersReducedMotion } from "./KineticText";
import { MagneticBox, TiltCard } from "./animations/MotionPrimitives";

const AuthCrest3D = dynamic(
  () => import("./three/AuthCrest3D").then((mod) => mod.AuthCrest3D),
  { ssr: false }
);

interface AuthScreenProps {
  initialInviteCode?: string;
}

type AuthTab = "signin" | "register";

export function AuthScreen({ initialInviteCode = "" }: AuthScreenProps) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const [tab, setTab] = useState<AuthTab>(initialInviteCode ? "register" : "signin");
  const [name, setName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useGSAP(
    () => {
      if (reduced) return;
      const gsap = ensureGsap();
      gsap.from(".auth-reveal", {
        y: 20,
        opacity: 0,
        duration: 0.62,
        stagger: 0.08,
        ease: "outOfCut",
        clearProps: "transform,opacity",
      });
    },
    { scope: rootRef, dependencies: [reduced] }
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const endpoint =
        tab === "signin" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        tab === "signin"
          ? { identifier, password }
          : {
              name,
              email: identifier,
              password,
              inviteCode: initialInviteCode || undefined,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        error?: string;
        joinedGroupId?: string | null;
      };

      if (!res.ok) {
        setError(data.error || "Authentication failed.");
        setLoading(false);
        return;
      }

      const target = data.joinedGroupId
        ? `/?group=${encodeURIComponent(data.joinedGroupId)}`
        : "/";
      window.location.assign(target);
    } catch {
      setError("Network error. Please try again.");
      setLoading(false);
    }
  }

  const submitLabel =
    tab === "signin" ? "Sign In to Your Circle" : "Create Private Account";
  const activeIdx = tab === "signin" ? 0 : 1;

  return (
    <div
      ref={rootRef}
      className="relative z-20 min-h-screen flex flex-col justify-between px-4 sm:px-6 py-6 sm:py-8"
    >
      <SnowCanvas flakeCount={55} zIndexClass="z-10" />

      {/* Compact Chrome Header */}
      <header className="auth-reveal relative z-20 max-w-[1100px] w-full mx-auto surface-liquid-chrome rounded-full px-5 py-2.5 flex items-center justify-between gap-4">
        <Link href="/landing" className="inline-flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 rounded-full bg-cranberry" />
          <span className="font-display text-headline-md text-frost-ink">
            Secret Santa
          </span>
        </Link>
        <Link
          href="/landing"
          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/85 border border-light-outline-variant font-label text-label-sm text-frost-ink hover:bg-white transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Overview</span>
        </Link>
      </header>

      {/* Architectural 5:7 Auth Folio */}
      <main className="relative z-20 max-w-[980px] w-full mx-auto my-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 5 Cols: Deep Spruce Secrecy Briefing + 3D Wax Seal Crest */}
        <TiltCard
          glowTone="gold"
          intensity={4}
          className="auth-reveal lg:col-span-5 surface-spruce-chamber rounded-[26px] p-7 sm:p-9 flex flex-col justify-between gap-6"
        >
          <div className="flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="inline-flex items-center gap-2 text-gold-soft">
                <ShieldCheck className="w-4 h-4 text-gold-warm" aria-hidden="true" />
                <span className="font-mono text-[11px] uppercase tracking-wider">
                  Private &amp; Secret Circles
                </span>
              </div>
              <AuthCrest3D
                fallback={<CrimsonWaxSeal size="md" label="SS" />}
              />
            </div>
            <h1 className="font-display text-display-lg-mobile sm:text-display-lg text-white text-display-3d-gold">
              Your private exchange desk.
            </h1>
            <p className="font-body text-body-md text-white/75">
              Every participant keeps their own private account so not even the
              organizer can open your match or peek at who drew your name.
            </p>
          </div>

          <div className="divide-y divide-white/15 border-t border-white/15 pt-2">
            <div className="py-3.5 flex items-start gap-3">
              <Lock className="w-4 h-4 text-gold-warm shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-label text-label-md text-white">
                  Private Player Accounts
                </p>
                <p className="font-body text-body-sm text-white/65 mt-0.5">
                  Your wishlist, gift hints, and Secret Santa match stay strictly
                  for your eyes only.
                </p>
              </div>
            </div>
            <div className="pt-3.5 flex items-start gap-3">
              <Users className="w-4 h-4 text-gold-warm shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-label text-label-md text-white">
                  Direct Circle Invites
                </p>
                <p className="font-body text-body-sm text-white/65 mt-0.5">
                  Create your own exchange in seconds or open the private invite
                  link shared by your organizer.
                </p>
              </div>
            </div>
          </div>
        </TiltCard>

        {/* Right 7 Cols: Elevated Porcelain Form Sheet */}
        <section className="auth-reveal lg:col-span-7 surface-elevated rounded-[26px] p-7 sm:p-9 flex flex-col justify-center gap-6">
          {/* Sliding-Pill Segmented Control */}
          <div
            className="relative grid grid-cols-2 p-1 rounded-full bg-light-surface-container border border-light-outline-variant/80"
            role="tablist"
            aria-label="Authentication mode"
          >
            <div
              aria-hidden="true"
              className="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/2)] rounded-full bg-white shadow-xs transition-transform duration-200 ease-[var(--ease-settle)]"
              style={{ transform: `translateX(${activeIdx * 100}%)` }}
            />
            {(
              [
                { id: "signin", label: "Sign In" },
                { id: "register", label: "Create Account" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => {
                  setTab(item.id);
                  setError(null);
                }}
                className={`relative z-10 py-2 rounded-full font-label text-label-md transition-colors cursor-pointer ${
                  tab === item.id
                    ? "text-frost-ink"
                    : "text-frost-muted hover:text-frost-ink"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {initialInviteCode ? (
            <div className="rounded-xl bg-pine/10 border border-pine/20 px-4 py-2.5 text-body-sm text-pine font-medium">
              Sign in or create an account below to accept your circle invitation.
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4 app-panel-in" key={tab}>
            {tab === "register" ? (
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-frost-ink">
                  Full Name
                </span>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Maya Lin"
                  className="w-full rounded-xl bg-light-surface-container-low border border-light-outline-variant px-4 py-2.5 text-body-md text-frost-ink placeholder:text-frost-muted/70 focus-visible:ring-2 focus-visible:ring-cranberry outline-none"
                />
              </label>
            ) : null}

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-frost-ink">
                {tab === "signin" ? "Email, Full Name, or Admin ID" : "Email Address"}
              </span>
              <input
                type={tab === "signin" ? "text" : "email"}
                autoComplete={tab === "signin" ? "username" : "email"}
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={
                  tab === "signin" ? "you@example.com or admin" : "you@example.com"
                }
                className="w-full rounded-xl bg-light-surface-container-low border border-light-outline-variant px-4 py-2.5 text-body-md text-frost-ink focus-visible:ring-2 focus-visible:ring-cranberry outline-none"
              />
              {tab === "signin" ? (
                <span className="font-body text-[12px] text-frost-muted">
                  Members sign in with Email or Full Name; Admin signs in with{" "}
                  <span className="font-mono text-frost-ink">admin</span>.
                </span>
              ) : null}
            </label>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="auth-password"
                className="font-label text-label-md text-frost-ink"
              >
                Password
              </label>
              <div className="relative flex items-center">
                <input
                  id="auth-password"
                  type={showPw ? "text" : "password"}
                  autoComplete={
                    tab === "signin" ? "current-password" : "new-password"
                  }
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full rounded-xl bg-light-surface-container-low border border-light-outline-variant pl-4 pr-12 py-2.5 text-body-md text-frost-ink focus-visible:ring-2 focus-visible:ring-cranberry outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? "Hide password" : "Show password"}
                  className="absolute right-2.5 p-1.5 rounded-lg text-frost-muted hover:text-frost-ink cursor-pointer"
                >
                  {showPw ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {error ? (
              <div
                role="alert"
                aria-live="polite"
                className="rounded-xl bg-light-error-container border border-cranberry/30 px-4 py-2.5 text-body-sm text-light-on-error-container font-medium"
              >
                {error}
              </div>
            ) : null}

            <MagneticBox className="w-full">
              <button
                type="submit"
                disabled={loading}
                className="btn-wax mt-1 w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full font-label text-label-lg disabled:opacity-55 cursor-pointer"
              >
                <span>{loading ? "Entering Circle…" : submitLabel}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </MagneticBox>
          </form>
        </section>
      </main>

      <footer className="relative z-20 text-center">
        <p className="font-mono text-[11.5px] text-frost-muted">
          Made for joyful gift exchanges · Private accounts · Zero-peek secrecy
        </p>
      </footer>
    </div>
  );
}
