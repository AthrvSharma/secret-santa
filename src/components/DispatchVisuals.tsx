"use client";

import React from "react";
import { isLikelyLogoOrIconUrl, safeExternalHref } from "@/lib/types";

export interface RingMember {
  id: string;
  name: string;
  color: string;
}

interface DerangementRingProps {
  members: RingMember[];
  pairs: Record<string, string>;
  activeId?: string;
  excludedPair?: [string, string] | null;
  progress?: number; // 0..1 scroll progress for animated stroke drawing
  onSelectMember?: (id: string) => void;
  size?: "md" | "sm";
}

/**
 * Architectural SVG Derangement Graph Instrument:
 * Visualizes one-way directed pairings without revealing incoming Santas
 * unless inspected in the public sandbox, plus optional blocked exclusion edge.
 */
export function DerangementRing({
  members,
  pairs,
  activeId,
  excludedPair = null,
  progress = 1,
  onSelectMember,
  size = "md",
}: DerangementRingProps) {
  const count = members.length;
  const cx = 180;
  const cy = 180;
  const radius = 114;

  const coords = members.map((m, i) => {
    const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
    return {
      ...m,
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    };
  });

  const byId = new Map(coords.map((c) => [c.id, c]));
  const clamped = Math.max(0, Math.min(1, progress));
  const arcLen = 220;

  return (
    <div className="relative flex items-center justify-center select-none">
      <svg
        viewBox="0 0 360 360"
        className={size === "sm" ? "w-56 h-56" : "w-full max-w-[360px] h-auto"}
        role="img"
        aria-label="Directed Secret Santa derangement graph"
      >
        <defs>
          <marker
            id="arrow-crimson"
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto-start-reverse"
          >
            <path d="M 1 1 L 8 5 L 1 9 z" fill="#9E1621" />
          </marker>
          <marker
            id="arrow-pine"
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 1 1 L 8 5 L 1 9 z" fill="#163B2C" opacity="0.45" />
          </marker>
        </defs>

        {/* Subtle geometric drafting compass rings */}
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke="rgba(16, 30, 25, 0.08)"
          strokeWidth="1"
          strokeDasharray="3 5"
        />
        <circle
          cx={cx}
          cy={cy}
          r={40}
          fill="rgba(255, 255, 255, 0.72)"
          stroke="rgba(16, 30, 25, 0.08)"
          strokeWidth="1"
        />
        <text
          x={cx}
          y={cy - 4}
          textAnchor="middle"
          className="fill-frost-muted text-[9px] font-mono uppercase tracking-[0.14em]"
        >
          1-WAY
        </text>
        <text
          x={cx}
          y={cy + 11}
          textAnchor="middle"
          className="fill-frost-ink text-[10.5px] font-semibold"
        >
          {count}/{count} Paired
        </text>

        {/* Optional Blocked Exclusion Edge (curved cleanly outside center hub) */}
        {excludedPair ? (() => {
          const a = byId.get(excludedPair[0]);
          const b = byId.get(excludedPair[1]);
          if (!a || !b) return null;
          const midX = (a.x + b.x) / 2;
          const midY = (a.y + b.y) / 2;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len;
          const ny = dx / len;
          const bow = 118;
          const ctrlX = midX + nx * bow;
          const ctrlY = midY + ny * bow;
          const badgeX = 0.25 * a.x + 0.5 * ctrlX + 0.25 * b.x;
          const badgeY = 0.25 * a.y + 0.5 * ctrlY + 0.25 * b.y;
          return (
            <g>
              <path
                d={`M ${a.x} ${a.y} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${b.x} ${b.y}`}
                fill="none"
                stroke="#C4891C"
                strokeWidth="1.6"
                strokeDasharray="4 4"
                opacity="0.78"
              />
              <circle
                cx={badgeX}
                cy={badgeY}
                r="10"
                fill="#FBF1D4"
                stroke="#C4891C"
                strokeWidth="1.2"
              />
              <path
                d={`M ${badgeX - 3.5} ${badgeY - 3.5} L ${badgeX + 3.5} ${badgeY + 3.5} M ${badgeX + 3.5} ${badgeY - 3.5} L ${badgeX - 3.5} ${badgeY + 3.5}`}
                stroke="#825600"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </g>
          );
        })() : null}

        {/* Directed Assignment Arcs */}
        {coords.map((from, idx) => {
          const targetId = pairs[from.id];
          const to = byId.get(targetId);
          if (!to) return null;

          const isHighlighted = !activeId || from.id === activeId;
          const dx = to.x - from.x;
          const dy = to.y - from.y;
          const dist = Math.hypot(dx, dy) || 1;
          const ux = dx / dist;
          const uy = dy / dist;

          const pad = 28;
          const x1 = from.x + ux * pad;
          const y1 = from.y + uy * pad;
          const x2 = to.x - ux * (pad + 4);
          const y2 = to.y - uy * (pad + 4);

          // Gentle inward curve toward center
          const mx = (x1 + x2) / 2 + (cx - (x1 + x2) / 2) * 0.28;
          const my = (y1 + y2) / 2 + (cy - (y1 + y2) / 2) * 0.28;

          const edgeProgress = Math.max(
            0,
            Math.min(1, (clamped - idx * 0.14) / 0.45)
          );

          return (
            <path
              key={`${from.id}-${to.id}`}
              d={`M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`}
              fill="none"
              stroke={isHighlighted ? "#9E1621" : "rgba(22, 59, 44, 0.28)"}
              strokeWidth={isHighlighted ? 2.4 : 1.4}
              strokeDasharray={arcLen}
              strokeDashoffset={arcLen * (1 - edgeProgress)}
              markerEnd={
                isHighlighted ? "url(#arrow-crimson)" : "url(#arrow-pine)"
              }
              style={{ transition: "stroke 220ms ease, stroke-width 220ms ease" }}
            />
          );
        })}

        {/* Member Nodes */}
        {coords.map((node) => {
          const isActive = activeId === node.id;
          const isRecipient = activeId && pairs[activeId] === node.id;
          return (
            <g
              key={node.id}
              onClick={() => onSelectMember?.(node.id)}
              className={onSelectMember ? "cursor-pointer" : undefined}
              role={onSelectMember ? "button" : undefined}
              tabIndex={onSelectMember ? 0 : undefined}
              aria-label={onSelectMember ? `Inspect ${node.name}` : undefined}
              onKeyDown={(e) => {
                if (onSelectMember && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  onSelectMember(node.id);
                }
              }}
            >
              <circle
                cx={node.x}
                cy={node.y}
                r={isActive || isRecipient ? 25 : 22}
                fill={isActive ? "#9E1621" : isRecipient ? "#163B2C" : "#FFFFFF"}
                stroke={
                  isActive
                    ? "#C4891C"
                    : isRecipient
                    ? "#255943"
                    : "rgba(16, 30, 25, 0.18)"
                }
                strokeWidth={isActive || isRecipient ? 2.2 : 1.2}
                style={{ transition: "all 200ms var(--ease-settle)" }}
              />
              <text
                x={node.x}
                y={node.y + 4}
                textAnchor="middle"
                className={`text-[13px] font-semibold ${
                  isActive || isRecipient ? "fill-white" : "fill-frost-ink"
                }`}
              >
                {node.name.split(" ")[0]}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/**
 * Embossed Crimson Wax Seal Crest with fracture animation state and radial hold ring.
 */
export function CrimsonWaxSeal({
  cracked = false,
  holdProgress = 0,
  label = "SS",
  size = "lg",
}: {
  cracked?: boolean;
  holdProgress?: number;
  label?: string;
  size?: "md" | "lg";
}) {
  const dim = size === "md" ? "w-16 h-16" : "w-28 h-28";
  const ringR = 52;
  const ringCirc = 2 * Math.PI * ringR;
  const dashOffset = ringCirc * (1 - Math.max(0, Math.min(1, holdProgress)));

  return (
    <div className={`relative ${dim} flex items-center justify-center select-none`}>
      {/* Hold-to-break radial golden gauge */}
      <svg
        viewBox="0 0 120 120"
        className="absolute -inset-2 w-[calc(100%+16px)] h-[calc(100%+16px)] -rotate-90 pointer-events-none"
        aria-hidden="true"
      >
        <circle
          cx="60"
          cy="60"
          r={ringR}
          fill="none"
          stroke="rgba(196, 137, 28, 0.22)"
          strokeWidth="2.5"
        />
        <circle
          cx="60"
          cy="60"
          r={ringR}
          fill="none"
          stroke="#C4891C"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeDasharray={ringCirc}
          strokeDashoffset={dashOffset}
          style={{ transition: holdProgress === 0 ? "stroke-dashoffset 220ms ease-out" : "none" }}
        />
      </svg>

      {/* Organic Scalloped Wax Seal SVG */}
      <svg viewBox="0 0 120 120" className="w-full h-full drop-shadow-[0_12px_24px_rgba(116,14,23,0.42)]">
        <defs>
          <radialGradient id="waxCrimsonBody" cx="34%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#D6333E" />
            <stop offset="48%" stopColor="#9E1621" />
            <stop offset="100%" stopColor="#650A12" />
          </radialGradient>
          <linearGradient id="waxRimGold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FBE5A2" />
            <stop offset="50%" stopColor="#C4891C" />
            <stop offset="100%" stopColor="#7C5105" />
          </linearGradient>
        </defs>

        {/* Irregular hand-poured wax perimeter */}
        <path
          d="M60,6 C71,6 79,10 88,14 C97,18 106,24 109,35 C113,45 115,54 113,65 C111,76 107,87 98,96 C89,104 79,111 67,113 C55,115 44,113 33,108 C22,102 14,93 10,81 C6,70 6,58 9,46 C12,35 16,24 26,17 C36,10 49,6 60,6 Z"
          fill="url(#waxCrimsonBody)"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1.2"
        />

        {/* Stamped inner recessed rim */}
        <circle
          cx="60"
          cy="60"
          r="39"
          fill="none"
          stroke="url(#waxRimGold)"
          strokeWidth="1.8"
          strokeOpacity="0.82"
        />
        <circle
          cx="60"
          cy="60"
          r="35"
          fill="rgba(90, 8, 15, 0.25)"
          stroke="rgba(255, 236, 196, 0.24)"
          strokeWidth="1"
        />

        {/* Fracture line on break */}
        {cracked ? (
          <path
            d="M34,28 L55,54 L49,68 L74,94"
            fill="none"
            stroke="#FBF1D4"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}

        <text
          x="60"
          y="67"
          textAnchor="middle"
          className="font-display fill-[#FFF3D6] text-[27px] font-semibold tracking-wider"
        >
          {label}
        </text>
      </svg>
    </div>
  );
}

/**
 * Atelier Golden Holiday Bells SVG (interactive chime & swing).
 */
export function AtelierBellsSvg({ ringing }: { ringing: boolean }) {
  return (
    <svg
      viewBox="0 0 140 130"
      className={`w-24 h-22 sm:w-28 sm:h-24 drop-shadow-[0_12px_20px_rgba(16,30,25,0.22)] ${
        ringing ? "bells-ringing" : "bells-rig"
      }`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="bellBrassGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFF5CE" />
          <stop offset="42%" stopColor="#C4891C" />
          <stop offset="100%" stopColor="#7A4F04" />
        </linearGradient>
        <linearGradient id="ribbonCrimsonGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#BA1E2C" />
          <stop offset="100%" stopColor="#6D0D15" />
        </linearGradient>
      </defs>
      <g transform="rotate(20 52 55)">
        <path
          d="M35,34 C35,20 69,20 69,34 L77,72 C79,79 25,79 27,72 Z"
          fill="url(#bellBrassGrad)"
        />
        <ellipse cx="52" cy="73" rx="25" ry="6" fill="#7A4F04" />
        <circle cx="52" cy="78" r="5.5" fill="#D9A134" />
      </g>
      <g transform="rotate(-14 90 55)">
        <path
          d="M72,34 C72,20 106,20 106,34 L114,72 C116,79 62,79 64,72 Z"
          fill="url(#bellBrassGrad)"
        />
        <ellipse cx="89" cy="73" rx="25" ry="6" fill="#7A4F04" />
        <circle cx="89" cy="78" r="5.5" fill="#D9A134" />
      </g>
      <path
        d="M70,30 C52,12 36,22 44,36 C50,45 64,38 70,34 Z"
        fill="url(#ribbonCrimsonGrad)"
      />
      <path
        d="M70,30 C88,12 104,22 96,36 C90,45 76,38 70,34 Z"
        fill="url(#ribbonCrimsonGrad)"
      />
      <path d="M66,34 L54,58 L64,56 L70,36 Z" fill="url(#ribbonCrimsonGrad)" />
      <path d="M74,34 L86,58 L76,56 L70,36 Z" fill="url(#ribbonCrimsonGrad)" />
      <circle cx="70" cy="31" r="6.5" fill="#BA1E2C" />
    </svg>
  );
}

/**
 * Shared Wishlist / Store Preview Thumbnail:
 * Displays extracted product photos or store badges cleanly, falling back to an
 * embossed storefront crest monogram when a retailer hides product imagery.
 */
export function StoreWishThumbnail({
  image,
  domain,
  title,
  broken = false,
  onBroken,
  size = "md",
}: {
  image?: string | null;
  domain?: string | null;
  title: string;
  broken?: boolean;
  onBroken?: () => void;
  size?: "sm" | "md" | "lg";
}) {
  const sizeClass =
    size === "lg"
      ? "w-18 h-18 rounded-xl"
      : size === "md"
      ? "w-12 h-12 rounded-xl"
      : "w-11 h-11 rounded-lg";

  const safeImage = safeExternalHref(image);
  const isBadgeIcon = isLikelyLogoOrIconUrl(safeImage);
  // Never display generic store favicons/logos in place of a product photo
  const showImg = Boolean(safeImage && !broken && !isBadgeIcon);

  const cleanDomain = (domain ?? "").replace(/^www\./i, "");
  const root = cleanDomain.split(".")[0] ?? "";
  const monogram = root
    ? root.slice(0, 2).toUpperCase()
    : "G";

  if (showImg && safeImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={safeImage}
        alt={title}
        referrerPolicy="no-referrer"
        onError={onBroken}
        className={`${sizeClass} object-cover border border-light-outline-variant shrink-0 bg-white shadow-xs`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} relative border border-light-outline-variant/90 bg-gradient-to-br from-[#FFFFFF] via-[#F4F8FC] to-[#E6EFF7] shadow-xs flex flex-col items-center justify-center shrink-0 overflow-hidden`}
      aria-hidden="true"
    >
      <span className="font-display font-bold text-pine tracking-tight text-sm leading-none">
        {monogram}
      </span>
      {cleanDomain ? (
        <span className="mt-0.5 font-mono text-[8px] uppercase tracking-wider text-frost-muted max-w-[90%] truncate">
          {cleanDomain.split(".")[0]}
        </span>
      ) : null}
      <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-cranberry" />
    </div>
  );
}
