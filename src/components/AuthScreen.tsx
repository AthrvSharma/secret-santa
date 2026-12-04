"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import { SnowCanvas } from "./SnowCanvas";

interface AuthScreenProps {
  initialInviteCode?: string;
}

const DEMO_ACCOUNTS = [
  { name: "Alice Mercer", role: "Host", email: "alice@atelier.test", color: "#9E1621" },
  { name: "Marcus Vance", role: "Member", email: "marcus@atelier.test", color: "#163B2C" },
  { name: "Elena Rostova", role: "Member", email: "elena@atelier.test", color: "#825600" },
  { name: "Liam Chen", role: "Member", email: "liam@atelier.test", color: "#255943" },
];

type AuthTab = "signin" | "register" | "join";

export function AuthScreen({ initialInviteCode = "" }: AuthScreenProps) {
  const router = useRouter();
  const [tab, setTab] = useState<AuthTab>(initialInviteCode ? "join" : "signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [inviteCode, setInviteCode] = useState(
    initialInviteCode ? initialInviteCode.toUpperCase() : "WINTER26"
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const endpoint =
        tab === "signin" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        tab === "signin"
          ? { email, password }
          : {
              name,
              email,
              password,
              inviteCode: tab === "join" ? inviteCode : undefined,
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

      if (data.joinedGroupId) {
        router.push(`/?group=${encodeURIComponent(data.joinedGroupId)}`);
      } else {
        router.push("/");
      }
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
      setLoading(false);
    }
  }

  async function handleDemoLogin(demoEmail: string) {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: demoEmail, password: "winter2026" }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setError(data.error || "Demo login failed.");
        setLoading(false);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
      setLoading(false);
    }
  }

  const submitLabel =
    tab === "signin"
      ? "Sign In to Your Circle"
      : tab === "register"
      ? "Create Private Account"
      : "Join Circle via Invite";

  const activeIdx = tab === "signin" ? 0 : tab === "register" ? 1 : 2;

  return (
    <div className="relative z-20 min-h-screen flex flex-col justify-between px-4 sm:px-6 py-6 sm:py-8">
      <SnowCanvas flakeCount={55} zIndexClass="z-10" />

      {/* Compact Chrome Header */}
      <header className="relative z-20 max-w-[1100px] w-full mx-auto surface-liquid-chrome rounded-full px-5 py-2.5 flex items-center justify-between gap-4">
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
        {/* Left 5 Cols: Deep Spruce Secrecy Briefing */}
        <section className="lg:col-span-5 surface-spruce-chamber rounded-[26px] p-7 sm:p-9 flex flex-col justify-between gap-8">
          <div className="flex flex-col gap-4">
            <div className="inline-flex items-center gap-2 text-gold-soft">
              <ShieldCheck className="w-4 h-4 text-gold-warm" aria-hidden="true" />
              <span className="font-mono text-[11px] uppercase tracking-wider">
                Private &amp; Secret Circles
              </span>
            </div>
            <h1 className="font-display text-display-lg-mobile sm:text-display-lg text-white">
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
              <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white/10 text-gold-soft mt-0.5">
                /join
              </span>
              <div>
                <p className="font-label text-label-md text-white">
                  Instant Circle Invite Links
                </p>
                <p className="font-body text-body-sm text-white/65 mt-0.5">
                  Enter <strong className="font-mono text-white">WINTER26</strong> or
                  your host&apos;s code to join your group in seconds.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Right 7 Cols: Elevated Porcelain Form Sheet */}
        <section className="lg:col-span-7 surface-elevated rounded-[26px] p-7 sm:p-9 flex flex-col gap-6">
          {/* Sliding-Pill Segmented Control */}
          <div
            className="relative grid grid-cols-3 p-1 rounded-full bg-light-surface-container border border-light-outline-variant/80"
            role="tablist"
            aria-label="Authentication mode"
          >
            <div
              aria-hidden="true"
              className="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-full bg-white shadow-xs transition-transform duration-200 ease-[var(--ease-settle)]"
              style={{ transform: `translateX(${activeIdx * 100}%)` }}
            />
            {(
              [
                { id: "signin", label: "Sign In" },
                { id: "register", label: "Create Account" },
                { id: "join", label: "Join /CODE" },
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

          <form onSubmit={handleSubmit} className="flex flex-col gap-4 app-panel-in" key={tab}>
            {tab !== "signin" ? (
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

            {tab === "join" ? (
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-frost-ink">
                  Circle Invite Code
                </span>
                <div className="flex items-center gap-2">
                  <span className="px-3.5 py-2.5 rounded-xl bg-light-surface-container border border-light-outline-variant font-mono text-mono-md text-frost-muted">
                    /join/
                  </span>
                  <input
                    type="text"
                    required
                    value={inviteCode}
                    onChange={(e) =>
                      setInviteCode(e.target.value.toUpperCase())
                    }
                    placeholder="WINTER26"
                    className="flex-1 rounded-xl bg-light-surface-container-low border border-light-outline-variant px-4 py-2.5 font-mono text-mono-md text-frost-ink uppercase focus-visible:ring-2 focus-visible:ring-cranberry outline-none"
                  />
                </div>
              </label>
            ) : null}

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-frost-ink">
                Email Address
              </span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl bg-light-surface-container-low border border-light-outline-variant px-4 py-2.5 text-body-md text-frost-ink focus-visible:ring-2 focus-visible:ring-cranberry outline-none"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-frost-ink">
                Password
              </span>
              <div className="relative flex items-center">
                <input
                  type={showPw ? "text" : "password"}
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
            </label>

            {error ? (
              <div
                role="alert"
                aria-live="polite"
                className="rounded-xl bg-light-error-container border border-cranberry/30 px-4 py-2.5 text-body-sm text-light-on-error-container font-medium"
              >
                {error}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className="btn-wax mt-1 w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full font-label text-label-lg disabled:opacity-55 cursor-pointer"
            >
              <span>{loading ? "Entering Circle…" : submitLabel}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>

          {/* Instant Demo Circle Switcher */}
          <div className="pt-5 border-t border-light-outline-variant/70 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 text-body-sm text-frost-muted">
              <span>
                Instant Demo Circle:{" "}
                <strong className="font-mono text-frost-ink">WINTER26</strong>
              </span>
              <span className="font-mono text-[11px]">pw: winter2026</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={loading}
                  onClick={() => handleDemoLogin(acc.email)}
                  className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/85 px-3 py-2 flex items-center gap-2 hover:bg-white hover:border-frost-ink/25 transition-colors text-left cursor-pointer"
                >
                  <span
                    className="w-6 h-6 rounded-full text-[11px] font-bold text-white flex items-center justify-center shrink-0"
                    style={{ backgroundColor: acc.color }}
                  >
                    {acc.name[0]}
                  </span>
                  <div className="min-w-0">
                    <span className="block font-label text-label-sm text-frost-ink truncate">
                      {acc.name.split(" ")[0]}
                    </span>
                    <span className="block text-[10px] text-frost-muted leading-none">
                      {acc.role}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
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
