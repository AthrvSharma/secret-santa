"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Check, ExternalLink, Lock, Sparkles } from "lucide-react";
import { GiftStatus, GroupWorkspaceData, safeExternalHref } from "@/lib/types";
import { playAtelierChime } from "@/lib/motion";
import { BurstCanvas } from "./BurstCanvas";
import { CrimsonWaxSeal, StoreWishThumbnail } from "./DispatchVisuals";
import { usePrefersReducedMotion } from "./KineticText";
import { MagneticBox, TiltCard } from "./animations/MotionPrimitives";

const RevealEnvelope3D = dynamic(
  () => import("./RevealEnvelope3D").then((mod) => mod.RevealEnvelope3D),
  { ssr: false }
);

interface MatchRevealViewProps {
  workspace: GroupWorkspaceData;
  isHost: boolean;
  busy: boolean;
  onRevealMatch: () => Promise<void>;
  onToggleClaim: (itemId: string, nextClaimed: boolean) => Promise<void>;
  onUpdateGiftStatus: (status: GiftStatus) => Promise<void>;
  onSendElfMessage: (message: string) => Promise<void>;
  onGoToWishlist: () => void;
  onGoToCircle: () => void;
}

const GIFT_STAGES: Array<{ key: GiftStatus; label: string }> = [
  { key: "planning", label: "1. Planning" },
  { key: "purchased", label: "2. Purchased" },
  { key: "wrapped", label: "3. Wrapped" },
  { key: "shipped", label: "4. Shipped" },
];

export function MatchRevealView({
  workspace,
  isHost,
  busy,
  onRevealMatch,
  onToggleClaim,
  onUpdateGiftStatus,
  onSendElfMessage,
  onGoToWishlist,
  onGoToCircle,
}: MatchRevealViewProps) {
  const [burstKey, setBurstKey] = useState(0);
  const [previewSealed, setPreviewSealed] = useState(false);
  const [cracked, setCracked] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const [elfInput, setElfInput] = useState("");
  const [brokenImgIds, setBrokenImgIds] = useState<Record<string, boolean>>({});
  const holdRafRef = useRef<number>(0);
  const unwrapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();

  const match = workspace.outgoingMatch;

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [match?.elfMessages.length]);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(holdRafRef.current);
      if (unwrapTimerRef.current) clearTimeout(unwrapTimerRef.current);
    };
  }, []);

  if (!match) {
    return (
      <div className="flex-1 flex items-center justify-center py-10">
        <TiltCard
          glowTone="gold"
          intensity={3.5}
          className="w-full max-w-xl surface-elevated rounded-[26px] p-10 flex flex-col items-center text-center gap-5"
        >
          <span className="px-3.5 py-1 rounded-full bg-pine/10 font-mono text-[11.5px] uppercase tracking-wider text-pine">
            {workspace.group.name} · Open
          </span>
          <h1 className="font-display text-display-lg-mobile md:text-display-lg text-frost-ink text-display-3d">
            Names haven&apos;t been drawn yet.
          </h1>
          <p className="font-body text-body-md text-frost-secondary max-w-md">
            Add your wishlist items and gift hints first. Once everyone is
            ready, the host runs the random assigner.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onGoToWishlist}
              className="px-6 py-3 rounded-full bg-pine text-white font-label text-label-md hover:brightness-110 transition cursor-pointer"
            >
              Go to My Wishlist
            </button>
            {isHost ? (
              <MagneticBox>
                <button
                  type="button"
                  onClick={onGoToCircle}
                  className="btn-wax px-6 py-3 rounded-full font-label text-label-md cursor-pointer"
                >
                  Open Random Assigner
                </button>
              </MagneticBox>
            ) : null}
          </div>
        </TiltCard>
      </div>
    );
  }

  const isRevealed = Boolean(match.revealedAt) && !previewSealed;
  const recipientFirstName = match.recipient.name.split(" ")[0];
  const currentStageIdx = GIFT_STAGES.findIndex(
    (s) => s.key === match.giftStatus
  );

  async function triggerUnwrap() {
    if (busy || cracked) return;
    setCracked(true);
    setBurstKey((k) => k + 1);
    playAtelierChime("seal");

    if (reduced) {
      setPreviewSealed(false);
      setCracked(false);
      setHoldProgress(0);
      if (!match?.revealedAt) await onRevealMatch();
      return;
    }

    if (unwrapTimerRef.current) clearTimeout(unwrapTimerRef.current);
    unwrapTimerRef.current = setTimeout(async () => {
      setPreviewSealed(false);
      setCracked(false);
      setHoldProgress(0);
      if (!match?.revealedAt) {
        await onRevealMatch();
      }
    }, 1020);
  }

  function startHold() {
    if (busy || reduced) return;
    cancelAnimationFrame(holdRafRef.current);
    const start = performance.now();
    const dur = 480;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      setHoldProgress(p);
      if (p >= 1) {
        void triggerUnwrap();
      } else {
        holdRafRef.current = requestAnimationFrame(step);
      }
    };
    holdRafRef.current = requestAnimationFrame(step);
  }

  function cancelHold() {
    cancelAnimationFrame(holdRafRef.current);
    if (holdProgress < 1) setHoldProgress(0);
  }

  async function handleElfSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!elfInput.trim()) return;
    const text = elfInput.trim();
    setElfInput("");
    await onSendElfMessage(text);
  }

  return (
    <>
      <BurstCanvas triggerKey={burstKey} />

      <div className="flex flex-col gap-5">
        {match.revealedAt ? (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setPreviewSealed((v) => !v)}
              className="px-4 py-1.5 rounded-full bg-white/90 border border-light-outline-variant font-label text-label-sm text-frost-ink hover:bg-white cursor-pointer"
            >
              {previewSealed ? "Show Revealed Match" : "Preview Sealed State"}
            </button>
          </div>
        ) : null}

        {!isRevealed ? (
          /* CEREMONY STATE: Sealed Linen Envelope & Interactive Crimson Wax Seal */
          <div className="flex items-center justify-center py-4">
            <TiltCard
              glowTone="gold"
              intensity={3.2}
              className="w-full max-w-xl surface-elevated rounded-[28px] p-8 sm:p-12 flex flex-col items-center text-center gap-6"
            >
              <span className="px-3.5 py-1 rounded-full bg-pine/10 font-mono text-[11px] uppercase tracking-wider text-pine">
                {workspace.group.name} · Outgoing Match
              </span>
              <h1 className="font-display text-display-lg-mobile md:text-display-lg text-frost-ink text-balance text-display-3d">
                Your Secret Match Envelope
              </h1>
              <p className="font-body text-body-md text-frost-secondary max-w-md">
                Click or press and hold the crimson wax seal to unwrap who you
                are Secret Santa for. Only your session can view this match.
              </p>

              {/* Interactive 3D Cotton Envelope & Wax Seal with crisp 2D fallback */}
              <RevealEnvelope3D
                cracked={cracked}
                holdProgress={holdProgress}
                onActivate={() => {
                  if (!cracked) void triggerUnwrap();
                }}
                fallback={
                  <div className="relative w-full max-w-[400px] h-56 rounded-2xl bg-gradient-to-br from-[#FFFFFF] via-[#F9FBFE] to-[#EDF3F8] border border-light-outline-variant/85 shadow-inner flex items-center justify-center overflow-hidden">
                    <svg
                      viewBox="0 0 400 224"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                      aria-hidden="true"
                    >
                      <path
                        d="M0,0 L200,126 L400,0"
                        fill="rgba(255,255,255,0.6)"
                        stroke="rgba(16,30,25,0.16)"
                        strokeWidth="1.5"
                      />
                    </svg>

                    <button
                      type="button"
                      disabled={busy}
                      onPointerDown={startHold}
                      onPointerUp={cancelHold}
                      onPointerLeave={cancelHold}
                      onClick={() => {
                        if (!cracked) void triggerUnwrap();
                      }}
                      aria-label="Break Crimson Wax Seal to Reveal Match"
                      className="wax-seal-btn relative z-10 rounded-full cursor-pointer touch-none focus-visible:outline-2 focus-visible:outline-cranberry focus-visible:outline-offset-4"
                    >
                      <CrimsonWaxSeal
                        cracked={cracked}
                        holdProgress={holdProgress}
                        label="SS"
                        size="lg"
                      />
                    </button>
                  </div>
                }
              />

              <MagneticBox>
                <button
                  type="button"
                  disabled={busy}
                  onPointerDown={startHold}
                  onPointerUp={cancelHold}
                  onPointerLeave={cancelHold}
                  onClick={() => void triggerUnwrap()}
                  className="btn-wax px-8 py-3.5 rounded-full font-label text-label-lg cursor-pointer"
                >
                  {busy || cracked
                    ? "Breaking Wax Seal…"
                    : "Break Wax Seal & Reveal"}
                </button>
              </MagneticBox>
            </TiltCard>
          </div>
        ) : (
          /* ACTIVE SANTA WORKBENCH: Revealed Match + Secret Claim + Stepper + Ask the Elf */
          <section className="w-full max-w-[1140px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 reveal-unfold">
            {/* Left 7 Cols: Recipient & Secret Claim Checklist */}
            <div className="lg:col-span-7 surface-elevated rounded-2xl p-6 sm:p-7 flex flex-col gap-5">
              <header className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-light-outline-variant/65">
                <div className="flex items-center gap-4">
                  <div
                    className="w-14 h-14 rounded-full flex items-center justify-center font-display text-headline-md text-white border-2 border-gold-warm shadow-xs shrink-0"
                    style={{ backgroundColor: match.recipient.avatarColor }}
                  >
                    {match.recipient.name[0]}
                  </div>
                  <div>
                    <span className="font-mono text-[11px] uppercase tracking-wider text-cranberry">
                      {workspace.group.name} · {workspace.group.budgetCap} Cap
                    </span>
                    <h2 className="font-display text-headline-lg text-frost-ink text-display-3d">
                      You are Santa for {match.recipient.name}
                    </h2>
                  </div>
                </div>

                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-pine/10 font-label text-label-sm text-pine">
                  <Lock className="w-3 h-3" aria-hidden="true" />
                  One-Way Secret
                </span>
              </header>

              {/* Recipient Guardrails Strip */}
              <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/75 p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-body-sm">
                <div>
                  <span className="block font-mono text-[10.5px] uppercase text-frost-muted">
                    Shirt
                  </span>
                  <span className="font-medium text-frost-ink">
                    {match.recipient.preferences.shirtSize || "Not listed"}
                  </span>
                </div>
                <div>
                  <span className="block font-mono text-[10.5px] uppercase text-frost-muted">
                    Treats
                  </span>
                  <span className="font-medium text-frost-ink">
                    {match.recipient.preferences.favoriteTreats || "Not listed"}
                  </span>
                </div>
                <div>
                  <span className="block font-mono text-[10.5px] uppercase text-cranberry">
                    Allergies
                  </span>
                  <span className="font-medium text-frost-ink">
                    {match.recipient.preferences.allergies || "None"}
                  </span>
                </div>
                <div>
                  <span className="block font-mono text-[10.5px] uppercase text-frost-muted">
                    Drop-off
                  </span>
                  <span className="font-medium text-frost-ink">
                    {match.recipient.preferences.deliveryNote || "Standard"}
                  </span>
                </div>
              </div>

              {/* Wishlist Items with Secret "Mark as Buying" Toggle */}
              <div className="flex flex-col gap-3">
                <h3 className="font-title text-title-md text-frost-ink">
                  {recipientFirstName}&apos;s Wishlist (Claim status stays hidden
                  from {recipientFirstName})
                </h3>

                {match.wishlist.length === 0 ? (
                  <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-5 text-center text-body-sm text-frost-muted">
                    {recipientFirstName} hasn&apos;t added any wishlist items yet.
                    Ask them anonymously via Ask the Elf!
                  </div>
                ) : (
                  <div className="divide-y divide-light-outline-variant/60 border-t border-b border-light-outline-variant/60">
                    {match.wishlist.map((item) => {
                      const claimed = Boolean(item.claimedBySanta);
                      return (
                        <article
                          key={item.id}
                          className="py-3.5 px-2 -mx-2 rounded-xl flex flex-wrap items-center justify-between gap-3 transition-colors hover:bg-light-surface-container-low/75"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <StoreWishThumbnail
                              image={item.previewImage}
                              domain={item.previewDomain}
                              title={item.title}
                              broken={Boolean(brokenImgIds[item.id])}
                              onBroken={() =>
                                setBrokenImgIds((prev) => ({
                                  ...prev,
                                  [item.id]: true,
                                }))
                              }
                              size="md"
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="font-title text-title-md text-frost-ink truncate">
                                  {item.title}
                                </p>
                                {item.priceText ? (
                                  <span className="font-mono text-mono-md text-cranberry">
                                    {item.priceText}
                                  </span>
                                ) : null}
                                {item.priority === "must" ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gold-soft font-label text-[11px] text-light-tertiary">
                                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                                    Top Pick
                                  </span>
                                ) : null}
                              </div>
                              {safeExternalHref(item.productUrl) ? (
                                <a
                                  href={safeExternalHref(item.productUrl)!}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-label text-label-sm text-pine hover:underline"
                                >
                                  <span>Open Store Link</span>
                                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                </a>
                              ) : (
                                <span className="font-body text-body-sm text-frost-muted">
                                  {item.notes || "No external link"}
                                </span>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={busy}
                            aria-pressed={claimed}
                            onClick={() => onToggleClaim(item.id, !claimed)}
                            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full font-label text-label-sm transition cursor-pointer ${
                              claimed
                                ? "bg-pine text-white"
                                : "bg-light-surface-container border border-light-outline-variant text-frost-ink hover:bg-pine hover:text-white"
                            }`}
                          >
                            {claimed ? (
                              <>
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Buying This</span>
                              </>
                            ) : (
                              <span>Mark as Buying</span>
                            )}
                          </button>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 4-Stage Gift Progress Stepper */}
              <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/75 p-4 flex flex-col gap-2.5">
                <span className="font-label text-label-sm text-frost-muted">
                  Gift Progress ({recipientFirstName} sees this status
                  anonymously)
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {GIFT_STAGES.map((stage, idx) => {
                    const done = idx <= currentStageIdx;
                    return (
                      <button
                        key={stage.key}
                        type="button"
                        disabled={busy}
                        onClick={() => onUpdateGiftStatus(stage.key)}
                        className={`px-2.5 py-2 rounded-xl font-label text-label-sm transition cursor-pointer ${
                          done
                            ? "bg-pine text-white shadow-xs"
                            : "bg-white border border-light-outline-variant text-frost-muted hover:text-frost-ink"
                        }`}
                      >
                        {stage.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right 5 Cols: Ask the Elf Two-Way Masked Chat */}
            <aside className="lg:col-span-5 surface-elevated rounded-2xl p-6 sm:p-7 flex flex-col justify-between gap-4">
              <header className="pb-3 border-b border-light-outline-variant/65">
                <span className="font-mono text-[11px] uppercase tracking-wider text-cranberry">
                  Masked Messaging
                </span>
                <h3 className="font-display text-headline-md text-frost-ink mt-0.5">
                  Ask the Elf
                </h3>
                <p className="font-body text-body-sm text-frost-muted">
                  Your messages appear to {recipientFirstName} as &ldquo;Your
                  Secret Elf&rdquo;.
                </p>
              </header>

              <div
                ref={chatScrollRef}
                className="flex flex-col gap-2.5 max-h-72 min-h-44 overflow-y-auto pr-1"
              >
                {match.elfMessages.length === 0 ? (
                  <div className="my-auto rounded-xl bg-light-surface-container-low border border-light-outline-variant/70 p-4 text-center text-body-sm text-frost-muted">
                    Ask {recipientFirstName} a sizing, color, or snack question
                    anonymously below.
                  </div>
                ) : (
                  match.elfMessages.map((msg) => {
                    const isMine = msg.senderRole === "santa";
                    return (
                      <div
                        key={msg.id}
                        className={`app-panel-in max-w-[85%] rounded-xl px-4 py-2.5 text-body-sm ${
                          isMine
                            ? "self-end bg-cranberry text-white"
                            : "self-start bg-light-surface-container border border-light-outline-variant text-frost-ink"
                        }`}
                      >
                        <p
                          className={`font-label text-[11px] mb-0.5 ${
                            isMine ? "opacity-85" : "text-pine"
                          }`}
                        >
                          {isMine
                            ? "You (as Secret Elf)"
                            : match.recipient.name}
                        </p>
                        <p>{msg.body}</p>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="flex flex-col gap-2.5 pt-3 border-t border-light-outline-variant/65">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "What color do you prefer?",
                    "Any favorite winter snacks?",
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setElfInput(prompt)}
                      className="px-3 py-1 rounded-full bg-light-surface-container border border-light-outline-variant font-label text-[11.5px] text-frost-secondary hover:text-frost-ink cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleElfSubmit} className="flex gap-2">
                  <input
                    type="text"
                    value={elfInput}
                    onChange={(e) => setElfInput(e.target.value)}
                    placeholder={`Ask ${recipientFirstName} anonymously…`}
                    className="flex-1 rounded-full bg-light-surface-container-low border border-light-outline-variant px-4 py-2 text-body-sm text-frost-ink focus-visible:ring-2 focus-visible:ring-cranberry outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busy || !elfInput.trim()}
                    className="btn-wax px-5 py-2 rounded-full font-label text-label-md disabled:opacity-50 cursor-pointer"
                  >
                    Send
                  </button>
                </form>
              </div>
            </aside>
          </section>
        )}
      </div>
    </>
  );
}
