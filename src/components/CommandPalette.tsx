"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { GlassModal } from "./GlassModal";

export interface CommandItem {
  id: string;
  label: string;
  group: string;
  shortcut?: string;
  onRun: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  commands: CommandItem[];
}

export function CommandPalette({
  open,
  onClose,
  commands,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) || c.group.toLowerCase().includes(q)
    );
  }, [commands, query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  useEffect(() => {
    if (activeIdx >= filtered.length) {
      setActiveIdx(0);
    }
  }, [filtered.length, activeIdx]);

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (filtered.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % filtered.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => (i - 1 + filtered.length) % filtered.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filtered[activeIdx];
      if (target) {
        onClose();
        target.onRun();
      }
    }
  }

  return (
    <GlassModal
      open={open}
      onClose={onClose}
      title="Atelier Command Palette"
      subtitle="Jump between workspace tabs, switch circles, or trigger host controls."
      wide
    >
      <div onKeyDown={handleKeyDown} className="flex flex-col gap-3">
        <label className="relative flex items-center">
          <Search
            className="w-4 h-4 text-frost-muted absolute left-3.5 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command, tab, or circle name…"
            className="w-full rounded-xl bg-light-surface-container-low border border-light-outline-variant pl-10 pr-4 py-2.5 text-body-md text-frost-ink outline-none focus-visible:ring-2 focus-visible:ring-cranberry"
          />
        </label>

        <div
          role="listbox"
          aria-label="Available commands"
          className="max-h-72 overflow-y-auto divide-y divide-light-outline-variant/50 rounded-xl border border-light-outline-variant/75 bg-white"
        >
          {filtered.length === 0 ? (
            <p className="p-4 text-center text-body-sm text-frost-muted">
              No matching commands found.
            </p>
          ) : (
            filtered.map((cmd, idx) => {
              const selected = idx === activeIdx;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    onClose();
                    cmd.onRun();
                  }}
                  className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                    selected
                      ? "bg-light-surface-container text-frost-ink"
                      : "bg-white text-frost-secondary hover:bg-light-surface-container-low"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-frost-muted w-16 shrink-0">
                      {cmd.group}
                    </span>
                    <span className="font-label text-label-md text-frost-ink truncate">
                      {cmd.label}
                    </span>
                  </div>
                  {cmd.shortcut ? (
                    <kbd className="px-2 py-0.5 rounded bg-light-surface-container border border-light-outline-variant font-mono text-[11px] text-frost-muted shrink-0">
                      {cmd.shortcut}
                    </kbd>
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      </div>
    </GlassModal>
  );
}
