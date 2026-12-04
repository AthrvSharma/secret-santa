"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import { GiftStatus, GroupWorkspaceData, PublicUser } from "@/lib/types";
import { hasValidDerangement } from "@/lib/motion";
import { OdometerValue } from "./KineticText";
import { MagneticBox } from "./animations/MotionPrimitives";

interface CircleDashboardViewProps {
  user: PublicUser;
  workspace: GroupWorkspaceData;
  busy: boolean;
  onRunAssigner: () => Promise<void>;
  onRequestResetDraw: () => void;
  onAddExclusion: (userAId: string, userBId: string) => Promise<void>;
  onRemoveExclusion: (ruleId: string) => Promise<void>;
  onOpenRevealTab: () => void;
  onOpenWishlistTab: () => void;
}

const DELIVERY_STAGES: Array<{ key: GiftStatus; label: string }> = [
  { key: "planning", label: "Planning" },
  { key: "purchased", label: "Purchased" },
  { key: "wrapped", label: "Wrapped" },
  { key: "shipped", label: "Shipped" },
];

function formatShortDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function CircleDashboardView({
  user,
  workspace,
  busy,
  onRunAssigner,
  onRequestResetDraw,
  onAddExclusion,
  onRemoveExclusion,
  onOpenRevealTab,
  onOpenWishlistTab,
}: CircleDashboardViewProps) {
  const [filter, setFilter] = useState<"all" | "pending">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [nudged, setNudged] = useState(false);
  const [showRuleForm, setShowRuleForm] = useState(false);
  const [ruleA, setRuleA] = useState(workspace.members[0]?.id ?? "");
  const [ruleB, setRuleB] = useState(workspace.members[1]?.id ?? "");
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (workspace.members.length >= 2) {
      if (!ruleA) setRuleA(workspace.members[0].id);
      if (!ruleB) setRuleB(workspace.members[1].id);
    }
  }, [workspace.members, ruleA, ruleB]);

  const countdown = useMemo(() => {
    if (now === null) return { days: "--", hours: "--", mins: "--" };
    const target = new Date(`${workspace.group.exchangeDate}T18:00:00`).getTime();
    if (Number.isNaN(target)) return { days: "00", hours: "00", mins: "00" };
    const diff = Math.max(0, target - now);
    const d = Math.floor(diff / (1000 * 60 * 60 * 24));
    const h = Math.floor((diff / (1000 * 60 * 60)) % 24);
    const m = Math.floor((diff / (1000 * 60)) % 60);
    return {
      days: String(d).padStart(2, "0"),
      hours: String(h).padStart(2, "0"),
      mins: String(m).padStart(2, "0"),
    };
  }, [now, workspace.group.exchangeDate]);

  const isHost = Boolean(user.isAdmin || user.role === "admin");
  const hostMember = workspace.members.find((m) => m.isHost);
  const readyCount = workspace.members.filter((m) => m.wishlistCount > 0).length;
  const totalCount = workspace.members.length;
  const readinessPct =
    totalCount > 0 ? Math.round((readyCount / totalCount) * 100) : 0;

  const visibleMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workspace.members.filter((m) => {
      if (filter === "pending" && m.wishlistCount > 0) return false;
      if (q && !m.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [filter, searchQuery, workspace.members]);

  const incomingStageIdx = workspace.incomingGift
    ? DELIVERY_STAGES.findIndex(
        (s) => s.key === workspace.incomingGift?.giftStatus
      )
    : -1;

  // Live Constraint Matrix Feasibility Check (Custom Domain Instrument)
  const currentCycleFeasible = useMemo(
    () =>
      hasValidDerangement(
        workspace.members.map((m) => m.id),
        workspace.exclusions
      ),
    [workspace.exclusions, workspace.members]
  );

  const candidateRuleFeasible = useMemo(() => {
    if (!showRuleForm || ruleA === ruleB) return true;
    return hasValidDerangement(
      workspace.members.map((m) => m.id),
      [...workspace.exclusions, { userAId: ruleA, userBId: ruleB }]
    );
  }, [ruleA, ruleB, showRuleForm, workspace.exclusions, workspace.members]);

  const shortExchangeDate = formatShortDate(workspace.group.exchangeDate);
  const incomingProgressPct =
    incomingStageIdx >= 0
      ? ((incomingStageIdx + 1) / DELIVERY_STAGES.length) * 100
      : 0;

  return (
    <div className="flex flex-col gap-5">
      {/* Anonymized Incoming Gift Telemetry Banner */}
      <section className="surface-paper rounded-2xl p-5 sm:px-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex flex-col gap-1">
          <div className="inline-flex items-center gap-2 text-pine">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="font-mono text-[11px] uppercase tracking-wider">
              {workspace.incomingGift
                ? "Incoming Gift Status · Santa Sealed"
                : "Awaiting Random Draw · Santa Sealed"}
            </span>
          </div>
          <h1 className="font-display text-headline-lg text-frost-ink text-display-3d">
            {workspace.group.name}
          </h1>
        </div>

        {/* Hairline 4-Stage Delivery Stepper */}
        <div className="flex-1 max-w-xl flex flex-col gap-2">
          <div className="h-1.5 rounded-full bg-light-surface-container-high overflow-hidden">
            <div
              className={`h-full rounded-full bg-pine transition-all duration-500 ease-[var(--ease-settle)] ${
                incomingProgressPct > 0 ? "progress-beam" : ""
              }`}
              style={{ width: `${incomingProgressPct}%` }}
            />
          </div>
          <div className="grid grid-cols-4 gap-2">
            {DELIVERY_STAGES.map((stage, idx) => {
              const done = incomingStageIdx >= idx;
              const current = incomingStageIdx === idx;
              return (
                <div key={stage.key} className="flex items-center gap-1.5">
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center font-mono text-[11px] shrink-0 transition-all ${
                      done
                        ? "bg-pine text-white shadow-xs"
                        : "bg-light-surface-container-high text-frost-muted"
                    } ${current ? "ring-2 ring-pine/30 scale-105" : ""}`}
                  >
                    {idx + 1}
                  </span>
                  <span
                    className={`font-label text-label-sm truncate ${
                      done ? "text-pine" : "text-frost-muted"
                    }`}
                  >
                    {stage.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Asymmetrical 7 : 5 Workspace Split (Roster Ledger + Host Dispatch OR Participant Exchange Details) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left 7 Cols: Circle Roster & Readiness Ledger */}
        <section className="lg:col-span-7 surface-elevated rounded-2xl p-6 flex flex-col gap-5">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-light-outline-variant/65 pb-4">
            <div>
              <h2 className="font-display text-headline-md text-frost-ink">
                Circle Roster
              </h2>
              <p className="font-body text-body-sm text-frost-muted">
                {totalCount} players · {readyCount} wishlists ready (
                {readinessPct}%)
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-full bg-light-surface-container p-1 border border-light-outline-variant/75">
                <button
                  type="button"
                  onClick={() => setFilter("all")}
                  className={`px-3 py-1 rounded-full font-label text-label-sm transition cursor-pointer ${
                    filter === "all"
                      ? "bg-white text-frost-ink shadow-xs"
                      : "text-frost-muted hover:text-frost-ink"
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setFilter("pending")}
                  className={`px-3 py-1 rounded-full font-label text-label-sm transition cursor-pointer ${
                    filter === "pending"
                      ? "bg-white text-frost-ink shadow-xs"
                      : "text-frost-muted hover:text-frost-ink"
                  }`}
                >
                  Pending
                </button>
              </div>

              {isHost ? (
                <button
                  type="button"
                  disabled={readyCount === totalCount}
                  onClick={async () => {
                    const pendingNames = workspace.members
                      .filter((m) => m.wishlistCount === 0)
                      .map((m) => m.name.split(" ")[0]);
                    const link = `${window.location.origin}/join/${workspace.group.inviteCode}`;
                    const note = `Friendly Secret Santa reminder for ${pendingNames.join(", ")}: please add your wishlist items before the draw (${link}).`;
                    try {
                      await navigator.clipboard.writeText(note);
                    } catch {
                      // clipboard fallback ignored
                    }
                    setNudged(true);
                    setTimeout(() => setNudged(false), 2400);
                  }}
                  className="px-3.5 py-1.5 rounded-full bg-cranberry/10 text-cranberry font-label text-label-sm hover:bg-cranberry/15 disabled:opacity-50 disabled:cursor-default transition-colors cursor-pointer"
                >
                  {readyCount === totalCount
                    ? "All Ready"
                    : nudged
                    ? "✓ Reminder Copied"
                    : "Remind Pending"}
                </button>
              ) : null}
            </div>
          </header>

          {/* Animated Readiness Bar */}
          <div className="flex items-center gap-3">
            <div className="flex-1 h-1.5 rounded-full bg-light-surface-container overflow-hidden">
              <div
                className="h-full rounded-full bg-pine transition-all duration-300 ease-[var(--ease-settle)]"
                style={{ width: `${readinessPct}%` }}
              />
            </div>
            <span className="font-mono text-[11.5px] text-frost-muted tabular-nums">
              {readyCount}/{totalCount} Ready
            </span>
          </div>

          {totalCount > 8 ? (
            <div>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${totalCount} players by name...`}
                aria-label="Search circle players"
                className="w-full rounded-xl bg-light-surface-container-low border border-light-outline-variant/80 px-3.5 py-2 text-body-sm text-frost-ink placeholder:text-frost-muted focus:outline-none focus:border-cranberry"
              />
            </div>
          ) : null}

          {/* Hairline-Divided Tabular Roster (Scalable scroll container for 100+ members) */}
          <div
            className={`divide-y divide-light-outline-variant/60 border-t border-b border-light-outline-variant/60 ${
              visibleMembers.length > 8
                ? "max-h-[440px] overflow-y-auto pr-1"
                : ""
            }`}
          >
            {visibleMembers.length === 0 ? (
              <div className="py-8 text-center text-body-sm text-frost-muted">
                {searchQuery.trim()
                  ? "No players match that search."
                  : "Everyone in this circle has added wishlist items."}
              </div>
            ) : (
              visibleMembers.map((m) => {
                const ready = m.wishlistCount > 0;
                const initials = m.name
                  .split(" ")
                  .map((p) => p[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase();

                return (
                  <div
                    key={m.id}
                    className="py-3 px-2 -mx-2 rounded-xl flex items-center justify-between gap-3 transition-colors hover:bg-light-surface-container-low/75"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-9 h-9 rounded-full flex items-center justify-center font-title text-label-md text-white shrink-0"
                        style={{ backgroundColor: m.avatarColor }}
                      >
                        {initials}
                      </div>
                      <div className="min-w-0">
                        <p className="font-title text-title-md text-frost-ink truncate">
                          {m.name}
                          {m.isHost ? " · Host" : ""}
                          {m.id === user.id && !m.isHost ? " · You" : ""}
                        </p>
                        <p className="font-body text-body-sm text-frost-muted">
                          {ready
                            ? `${m.wishlistCount} ${
                                m.wishlistCount === 1 ? "wish" : "wishes"
                              } added`
                            : "Awaiting wishlist"}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-label text-label-sm whitespace-nowrap ${
                        ready
                          ? "bg-pine/10 text-pine"
                          : "bg-cranberry/10 text-cranberry"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          ready ? "bg-pine" : "bg-cranberry"
                        }`}
                      />
                      {ready ? "Ready" : "Pending"}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          <div className="mt-auto pt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="font-body text-body-sm text-frost-muted">
              {workspace.outgoingMatch
                ? workspace.outgoingMatch.revealedAt
                  ? `Your match is unwrapped (${workspace.outgoingMatch.recipient.name}).`
                  : "Your wax-sealed envelope is ready to unwrap."
                : "Sealed envelopes unlock once the host triggers the draw."}
            </p>
            <MagneticBox>
              <button
                type="button"
                onClick={onOpenRevealTab}
                className="btn-wax px-5 py-2.5 rounded-full font-label text-label-md cursor-pointer"
              >
                Open Wax-Seal Reveal
              </button>
            </MagneticBox>
          </div>
        </section>

        {/* Right 5 Cols: Host Dispatch (Host only) OR Exchange Details (Participants) */}
        <section className="lg:col-span-5 surface-elevated rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div className="flex flex-col gap-5">
            <header className="flex items-center justify-between gap-2 border-b border-light-outline-variant/65 pb-4">
              <div>
                <h2 className="font-display text-headline-md text-frost-ink">
                  {isHost ? "Host Dispatch" : "Exchange Details"}
                </h2>
                <p className="font-body text-body-sm text-frost-muted">
                  Exchange on {shortExchangeDate}
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-gold-soft font-mono text-mono-md text-light-tertiary">
                {workspace.group.budgetCap} Cap
              </span>
            </header>

            {/* Tabular Countdown & Status Strip */}
            <div className="grid grid-cols-4 gap-2 text-center border-b border-light-outline-variant/60 pb-4">
              <div>
                <span className="block font-display text-headline-md text-frost-ink">
                  <OdometerValue value={countdown.days} />
                </span>
                <span className="font-mono text-[10.5px] uppercase text-frost-muted">
                  Days
                </span>
              </div>
              <div>
                <span className="block font-display text-headline-md text-frost-ink">
                  <OdometerValue value={countdown.hours} />
                </span>
                <span className="font-mono text-[10.5px] uppercase text-frost-muted">
                  Hrs
                </span>
              </div>
              <div>
                <span className="block font-display text-headline-md text-frost-ink">
                  <OdometerValue value={countdown.mins} />
                </span>
                <span className="font-mono text-[10.5px] uppercase text-frost-muted">
                  Mins
                </span>
              </div>
              <div>
                <span className="block font-display text-headline-md text-pine">
                  {workspace.group.drawStatus === "drawn" ? "Drawn" : "Open"}
                </span>
                <span className="font-mono text-[10.5px] uppercase text-frost-muted">
                  Cycle
                </span>
              </div>
            </div>

            {isHost ? (
              <>
                {/* Custom Domain Instrument: Host-Only Constraint Matrix & Feasibility Checker */}
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-title text-title-md text-frost-ink">
                      Do-Not-Match Constraints
                    </h3>
                    {workspace.group.drawStatus === "open" ? (
                      <button
                        type="button"
                        onClick={() => setShowRuleForm((v) => !v)}
                        className="px-3 py-1 rounded-full bg-cranberry/10 text-cranberry font-label text-label-sm hover:bg-cranberry/15 cursor-pointer"
                      >
                        {showRuleForm ? "Close" : "+ Add Rule"}
                      </button>
                    ) : null}
                  </div>

                  {showRuleForm && workspace.members.length >= 2 ? (
                    <div className="rounded-xl bg-light-surface-container p-3.5 border border-light-outline-variant/80 flex flex-col gap-2.5">
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          aria-label="First excluded participant"
                          value={ruleA}
                          onChange={(e) => setRuleA(e.target.value)}
                          className="rounded-lg bg-white border border-light-outline-variant px-2.5 py-1.5 text-body-sm text-frost-ink"
                        >
                          {workspace.members.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Second excluded participant"
                          value={ruleB}
                          onChange={(e) => setRuleB(e.target.value)}
                          className="rounded-lg bg-white border border-light-outline-variant px-2.5 py-1.5 text-body-sm text-frost-ink"
                        >
                          {workspace.members.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {!candidateRuleFeasible ? (
                        <p className="text-body-sm text-cranberry font-medium flex items-center gap-1.5">
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          Adding this rule leaves no valid Secret Santa cycle.
                        </p>
                      ) : null}

                      <button
                        type="button"
                        disabled={busy || ruleA === ruleB || !candidateRuleFeasible}
                        onClick={async () => {
                          await onAddExclusion(ruleA, ruleB);
                          setShowRuleForm(false);
                        }}
                        className="w-full py-2 rounded-full bg-pine text-white font-label text-label-sm hover:brightness-110 disabled:opacity-50 cursor-pointer"
                      >
                        Save Exclusion Pair
                      </button>
                    </div>
                  ) : null}

                  <div
                    className={`divide-y divide-light-outline-variant/55 border-t border-b border-light-outline-variant/55 ${
                      workspace.exclusions.length > 5
                        ? "max-h-[240px] overflow-y-auto pr-1"
                        : ""
                    }`}
                  >
                    {workspace.exclusions.length === 0 ? (
                      <p className="py-3 text-body-sm text-frost-muted text-center">
                        No exclusion rules added yet.
                      </p>
                    ) : (
                      workspace.exclusions.map((rule) => (
                        <div
                          key={rule.id}
                          className="py-2.5 flex items-center justify-between gap-2 text-body-sm text-frost-ink"
                        >
                          <span className="truncate">
                            {rule.userAName} ↔ {rule.userBName}
                          </span>
                          {workspace.group.drawStatus === "open" ? (
                            <button
                              type="button"
                              onClick={() => onRemoveExclusion(rule.id)}
                              className="font-label text-label-sm text-cranberry hover:underline cursor-pointer shrink-0"
                            >
                              Remove
                            </button>
                          ) : (
                            <span className="font-mono text-[11px] text-frost-muted">
                              Blocked
                            </span>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Live Graph Solvability Status */}
                <div
                  className={`rounded-xl px-4 py-3 flex items-center justify-between gap-2 border ${
                    workspace.group.drawStatus === "drawn"
                      ? "bg-pine/8 border-pine/25 text-pine"
                      : currentCycleFeasible
                      ? "bg-gold-soft/75 border-gold-warm/35 text-light-tertiary"
                      : "bg-light-error-container border-cranberry/30 text-cranberry"
                  }`}
                >
                  <span className="inline-flex items-center gap-2 font-body text-body-sm font-medium">
                    {currentCycleFeasible ? (
                      <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                    )}
                    {workspace.group.drawStatus === "drawn"
                      ? `Verified Cycle · ${totalCount}/${totalCount} paired`
                      : currentCycleFeasible
                      ? "Cycle solvable · Ready to draw"
                      : "Remove an exclusion to unlock draw"}
                  </span>
                </div>
              </>
            ) : (
              /* Clean Participant View (no host controls or exclusion rules exposed) */
              <div className="flex flex-col gap-4">
                {workspace.group.description ? (
                  <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/75 p-4">
                    <span className="block font-mono text-[10.5px] uppercase tracking-wider text-frost-muted mb-1">
                      Circle Note
                    </span>
                    <p className="font-body text-body-sm text-frost-ink">
                      {workspace.group.description}
                    </p>
                  </div>
                ) : null}

                <div className="rounded-xl bg-pine/6 border border-pine/20 px-4 py-3.5 flex flex-col gap-1">
                  <span className="inline-flex items-center gap-2 font-label text-label-sm text-pine">
                    <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    One-Way Secrecy Protected
                  </span>
                  <p className="font-body text-body-sm text-frost-secondary">
                    Hosted by {hostMember?.name ?? "Circle Host"}. Only you can
                    view your outgoing match, and your Secret Santa remains hidden
                    until gift night.
                  </p>
                </div>
              </div>
            )}
          </div>

          {isHost ? (
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <MagneticBox className="w-full">
                <button
                  type="button"
                  disabled={
                    busy ||
                    workspace.group.drawStatus === "drawn" ||
                    totalCount < 2 ||
                    !currentCycleFeasible
                  }
                  onClick={onRunAssigner}
                  className="btn-wax w-full px-4 py-2.5 rounded-full font-label text-label-md disabled:opacity-50 cursor-pointer"
                >
                  {workspace.group.drawStatus === "drawn"
                    ? "Cycle Active"
                    : "Run Assigner"}
                </button>
              </MagneticBox>
              <button
                type="button"
                disabled={busy || workspace.group.drawStatus !== "drawn"}
                onClick={onRequestResetDraw}
                className="px-4 py-2.5 rounded-full bg-white border border-light-outline-variant text-frost-ink font-label text-label-md hover:bg-light-surface-container-low disabled:opacity-50 cursor-pointer"
              >
                Reset &amp; Re-Draw
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={onOpenWishlistTab}
                className="px-4 py-2.5 rounded-full bg-pine text-white font-label text-label-md hover:brightness-110 transition cursor-pointer"
              >
                My Wishlist
              </button>
              <MagneticBox className="w-full">
                <button
                  type="button"
                  onClick={onOpenRevealTab}
                  className="btn-wax w-full px-4 py-2.5 rounded-full font-label text-label-md cursor-pointer"
                >
                  {workspace.group.drawStatus === "drawn"
                    ? "Unwrap Match"
                    : "Reveal Status"}
                </button>
              </MagneticBox>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
