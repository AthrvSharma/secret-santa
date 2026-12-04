"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  Command,
  Copy,
  LogOut,
  Plus,
  UserPlus,
} from "lucide-react";
import {
  BioPreferences,
  GiftStatus,
  GroupSummary,
  GroupWorkspaceData,
  PriorityLevel,
  PublicUser,
} from "@/lib/types";
import { SnowCanvas } from "./SnowCanvas";
import { GlassModal } from "./GlassModal";
import { CommandItem, CommandPalette } from "./CommandPalette";
import { CircleDashboardView } from "./CircleDashboardView";
import { WishlistBuilderView } from "./WishlistBuilderView";
import { MatchRevealView } from "./MatchRevealView";

interface WorkspaceClientProps {
  user: PublicUser;
  initialGroups: GroupSummary[];
  initialActiveGroupId: string | null;
  initialWorkspace: GroupWorkspaceData | null;
  initialTab?: "circle" | "wishlist" | "reveal";
}

type NavTab = "circle" | "wishlist" | "reveal";

export function WorkspaceClient({
  user,
  initialGroups,
  initialActiveGroupId,
  initialWorkspace,
  initialTab,
}: WorkspaceClientProps) {
  const router = useRouter();
  const [groups, setGroups] = useState<GroupSummary[]>(initialGroups);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(
    initialActiveGroupId
  );
  const [workspace, setWorkspace] = useState<GroupWorkspaceData | null>(
    initialWorkspace
  );
  const [activeTab, setActiveTab] = useState<NavTab>(
    initialTab ??
      (initialWorkspace?.group.drawStatus === "drawn" ? "reveal" : "circle")
  );
  const [busy, setBusy] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [toast, setToast] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Modals & Palette
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [showJoinGroup, setShowJoinGroup] = useState(false);
  const [showResetDraw, setShowResetDraw] = useState(false);
  const [showPalette, setShowPalette] = useState(false);

  // Create Group fields
  const [newGroupName, setNewGroupName] = useState("");
  const [newBudget, setNewBudget] = useState("$35");
  const [newDate, setNewDate] = useState("2026-12-24");
  const [newDesc, setNewDesc] = useState("");

  // Join Group field
  const [joinCode, setJoinCode] = useState("");

  const notify = useCallback((type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  }, []);

  const refreshWorkspace = useCallback(
    async (targetGroupId?: string) => {
      const gid = targetGroupId ?? activeGroupId;
      const gRes = await fetch("/api/groups");
      if (gRes.ok) {
        const gData = (await gRes.json()) as { groups: GroupSummary[] };
        setGroups(gData.groups);
      }

      if (!gid) {
        setWorkspace(null);
        return;
      }

      const res = await fetch(`/api/groups/${gid}`);
      if (res.ok) {
        const data = (await res.json()) as GroupWorkspaceData;
        setWorkspace(data);
      }
    },
    [activeGroupId]
  );

  const handleSelectTab = useCallback(
    (nextTab: NavTab) => {
      setActiveTab(nextTab);
      if (activeGroupId) {
        router.replace(
          `/?group=${encodeURIComponent(activeGroupId)}&tab=${nextTab}`,
          { scroll: false }
        );
      }
    },
    [activeGroupId, router]
  );

  const handleSwitchGroup = useCallback(
    async (nextId: string) => {
      setActiveGroupId(nextId);
      router.replace(
        `/?group=${encodeURIComponent(nextId)}&tab=${activeTab}`,
        { scroll: false }
      );
      await refreshWorkspace(nextId);
    },
    [activeTab, refreshWorkspace, router]
  );

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const handleCopyInvite = useCallback(async () => {
    if (!workspace) return;
    const url = `${window.location.origin}/join/${workspace.group.inviteCode}`;
    await navigator.clipboard.writeText(url);
    setCopiedInvite(true);
    notify("ok", `Copied /join/${workspace.group.inviteCode}`);
    setTimeout(() => setCopiedInvite(false), 1800);
  }, [notify, workspace]);

  async function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newGroupName,
          budgetCap: newBudget,
          exchangeDate: newDate,
          description: newDesc,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        groupId?: string;
        inviteCode?: string;
      };
      if (!res.ok) {
        notify("err", data.error || "Could not create circle.");
      } else if (data.groupId) {
        setShowCreateGroup(false);
        setNewGroupName("");
        setNewDesc("");
        setActiveGroupId(data.groupId);
        setActiveTab("circle");
        router.replace(`/?group=${encodeURIComponent(data.groupId)}&tab=circle`);
        await refreshWorkspace(data.groupId);
        notify("ok", `Created circle! Invite: /join/${data.inviteCode}`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinGroup(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/groups/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteCode: joinCode }),
      });
      const data = (await res.json()) as { error?: string; groupId?: string };
      if (!res.ok) {
        notify("err", data.error || "Could not join circle.");
      } else if (data.groupId) {
        setShowJoinGroup(false);
        setJoinCode("");
        setActiveGroupId(data.groupId);
        setActiveTab("wishlist");
        router.replace(`/?group=${encodeURIComponent(data.groupId)}&tab=wishlist`);
        await refreshWorkspace(data.groupId);
        notify("ok", "Joined Secret Santa circle!");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRunAssigner() {
    if (!workspace) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/groups/${workspace.group.id}/draw`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        error?: string;
        assignedCount?: number;
      };
      if (!res.ok) {
        notify("err", data.error || "Random assigner failed.");
      } else {
        await refreshWorkspace();
        notify(
          "ok",
          `New cycle drawn! ${data.assignedCount}/${data.assignedCount} paired.`
        );
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmResetDraw() {
    if (!workspace) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/groups/${workspace.group.id}/draw`, {
        method: "DELETE",
      });
      if (res.ok) {
        setShowResetDraw(false);
        await refreshWorkspace();
        notify("ok", "Draw reset. Ready for latecomers or rule edits.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleAddExclusion(userAId: string, userBId: string) {
    if (!workspace) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/groups/${workspace.group.id}/exclusions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userAId, userBId }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        notify("err", data.error || "Could not add exclusion rule.");
      } else {
        await refreshWorkspace();
        notify("ok", "Do-Not-Match rule added.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveExclusion(ruleId: string) {
    if (!workspace) return;
    setBusy(true);
    try {
      const res = await fetch(
        `/api/groups/${workspace.group.id}/exclusions?ruleId=${encodeURIComponent(
          ruleId
        )}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        await refreshWorkspace();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleAddWish(payload: {
    title?: string;
    productUrl: string;
    priceText?: string;
    priority?: PriorityLevel;
  }) {
    if (!workspace) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/groups/${workspace.group.id}/wishlist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        notify("err", data.error || "Could not add wish.");
      } else {
        await refreshWorkspace();
        notify("ok", "Product wish added!");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteWish(itemId: string) {
    if (!workspace) return;
    setBusy(true);
    try {
      const res = await fetch(
        `/api/groups/${workspace.group.id}/wishlist?itemId=${encodeURIComponent(
          itemId
        )}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        await refreshWorkspace();
        notify("ok", "Wish removed.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleTopPick(
    itemId: string,
    nextPriority: PriorityLevel
  ) {
    if (!workspace) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/groups/${workspace.group.id}/wishlist`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId, priority: nextPriority }),
      });
      if (res.ok) {
        await refreshWorkspace();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveHints(prefs: BioPreferences) {
    const res = await fetch("/api/auth/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(prefs),
    });
    if (res.ok) {
      await refreshWorkspace();
      notify("ok", "Gift hints saved for your Secret Santa.");
    } else {
      notify("err", "Could not save gift hints.");
    }
  }

  async function handleRevealMatch() {
    if (!workspace) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/groups/${workspace.group.id}/match`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revealed: true }),
      });
      if (res.ok) {
        await refreshWorkspace();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleClaim(itemId: string, nextClaimed: boolean) {
    if (!workspace) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/groups/${workspace.group.id}/wishlist`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId, claimedBySanta: nextClaimed }),
      });
      if (res.ok) {
        await refreshWorkspace();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateGiftStatus(status: GiftStatus) {
    if (!workspace) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/groups/${workspace.group.id}/match`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ giftStatus: status }),
      });
      if (res.ok) {
        await refreshWorkspace();
        notify("ok", `Gift stage updated to "${status}".`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSendElfMessage(
    perspective: "santa" | "giftee",
    message: string
  ) {
    if (!workspace) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/groups/${workspace.group.id}/elf-chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ perspective, message }),
      });
      if (res.ok) {
        await refreshWorkspace();
      } else {
        const data = (await res.json()) as { error?: string };
        notify("err", data.error || "Could not send message.");
      }
    } finally {
      setBusy(false);
    }
  }

  // Global keyboard shortcuts (Cmd+K / Ctrl+K, 1/2/3 view jumps when not typing)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowPalette((v) => !v);
        return;
      }
      const tag = (e.target as HTMLElement)?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (e.target as HTMLElement)?.isContentEditable
      ) {
        return;
      }
      if (e.key === "1") handleSelectTab("circle");
      else if (e.key === "2") handleSelectTab("wishlist");
      else if (e.key === "3") handleSelectTab("reveal");
      else if (e.key === "?") {
        e.preventDefault();
        setShowPalette(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSelectTab]);

  const paletteCommands: CommandItem[] = useMemo(() => {
    const list: CommandItem[] = [
      {
        id: "tab-circle",
        group: "View",
        label: "Open Circle & Host Dashboard",
        shortcut: "1",
        onRun: () => handleSelectTab("circle"),
      },
      {
        id: "tab-wishlist",
        group: "View",
        label: "Open My Wishlist & Guardrails",
        shortcut: "2",
        onRun: () => handleSelectTab("wishlist"),
      },
      {
        id: "tab-reveal",
        group: "View",
        label: "Open Wax-Seal Match Reveal",
        shortcut: "3",
        onRun: () => handleSelectTab("reveal"),
      },
      {
        id: "action-create",
        group: "Circle",
        label: "Create New Secret Santa Circle",
        onRun: () => setShowCreateGroup(true),
      },
      {
        id: "action-join",
        group: "Circle",
        label: "Join Circle with Invite Code",
        onRun: () => setShowJoinGroup(true),
      },
    ];
    if (workspace) {
      list.push({
        id: "action-copy",
        group: "Invite",
        label: `Copy /join/${workspace.group.inviteCode}`,
        onRun: () => void handleCopyInvite(),
      });
    }
    for (const g of groups) {
      if (g.id !== activeGroupId) {
        list.push({
          id: `switch-${g.id}`,
          group: "Switch",
          label: `Switch to ${g.name}`,
          onRun: () => void handleSwitchGroup(g.id),
        });
      }
    }
    return list;
  }, [
    activeGroupId,
    groups,
    handleCopyInvite,
    handleSelectTab,
    handleSwitchGroup,
    workspace,
  ]);

  const isHost = workspace?.group.hostUserId === user.id;
  const tabIndex =
    activeTab === "circle" ? 0 : activeTab === "wishlist" ? 1 : 2;

  return (
    <div className="relative z-20 min-h-screen flex flex-col">
      <SnowCanvas flakeCount={48} zIndexClass="z-10" />

      <div className="relative z-20 flex-1 max-w-[1240px] w-full mx-auto px-4 sm:px-6 py-5 sm:py-7 flex flex-col gap-6">
        {/* Compact Floating Liquid Glass Instrument Header */}
        <header className="surface-liquid-chrome rounded-2xl sm:rounded-full px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/landing"
              className="inline-flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-cranberry rounded-full"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-cranberry" />
              <span className="font-display text-[1.25rem] font-semibold text-frost-ink tracking-tight">
                Secret Santa
              </span>
            </Link>

            {groups.length > 0 ? (
              <select
                aria-label="Switch Secret Santa circle"
                value={activeGroupId ?? ""}
                onChange={(e) => handleSwitchGroup(e.target.value)}
                className="rounded-full bg-light-surface-container-low border border-light-outline-variant px-3 py-1.5 font-label text-label-sm text-frost-ink focus-visible:ring-2 focus-visible:ring-cranberry outline-none cursor-pointer"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            ) : null}
          </div>

          {/* Animated Sliding-Pill Segmented Navigation */}
          <nav
            className="relative grid grid-cols-3 p-1 rounded-full bg-light-surface-container border border-light-outline-variant/80 order-3 lg:order-2 w-full lg:w-auto"
            aria-label="Workspace navigation"
          >
            <div
              aria-hidden="true"
              className="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-full bg-cranberry shadow-xs transition-transform duration-200 ease-[var(--ease-settle)]"
              style={{ transform: `translateX(${tabIndex * 100}%)` }}
            />
            {(
              [
                { id: "circle", label: "Circle & Host" },
                { id: "wishlist", label: "My Wishlist" },
                { id: "reveal", label: "Wax-Seal Reveal" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                aria-current={activeTab === t.id ? "page" : undefined}
                onClick={() => handleSelectTab(t.id)}
                className={`relative z-10 px-3.5 sm:px-4 py-1.5 rounded-full font-label text-label-sm sm:text-label-md transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === t.id
                    ? "text-white"
                    : "text-frost-secondary hover:text-frost-ink"
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 order-2 lg:order-3">
            {workspace ? (
              <button
                type="button"
                onClick={handleCopyInvite}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/90 border border-light-outline-variant text-frost-ink hover:bg-white transition-colors cursor-pointer"
              >
                {copiedInvite ? (
                  <Check className="w-3.5 h-3.5 text-pine" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-frost-muted" aria-hidden="true" />
                )}
                <span className="font-mono text-mono-md">
                  {copiedInvite
                    ? "Copied"
                    : `/join/${workspace.group.inviteCode}`}
                </span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setShowPalette(true)}
              title="Command palette (⌘K)"
              aria-label="Open command palette"
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/85 border border-light-outline-variant text-frost-secondary hover:text-frost-ink font-mono text-[11px] cursor-pointer"
            >
              <Command className="w-3 h-3" aria-hidden="true" />K
            </button>

            <button
              type="button"
              onClick={() => setShowCreateGroup(true)}
              title="Create new circle"
              aria-label="Create new circle"
              className="w-8 h-8 rounded-full bg-white/90 border border-light-outline-variant flex items-center justify-center text-frost-ink hover:bg-white cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setShowJoinGroup(true)}
              title="Join circle with code"
              aria-label="Join circle with code"
              className="w-8 h-8 rounded-full bg-white/90 border border-light-outline-variant flex items-center justify-center text-frost-ink hover:bg-white cursor-pointer"
            >
              <UserPlus className="w-4 h-4" aria-hidden="true" />
            </button>

            <div
              title={user.name}
              className="w-8 h-8 rounded-full flex items-center justify-center font-title text-label-md text-white border border-white shadow-xs shrink-0"
              style={{ backgroundColor: user.avatarColor }}
            >
              {user.name[0]}
            </div>

            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="w-8 h-8 rounded-full bg-white/90 border border-light-outline-variant flex items-center justify-center text-frost-muted hover:text-cranberry cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Live Status Toast */}
        {toast ? (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-40 max-w-sm"
          >
            <div
              className={`surface-elevated rounded-xl px-4 py-3 flex items-center gap-2.5 text-body-sm font-semibold ${
                toast.type === "ok"
                  ? "border-pine/30 text-pine"
                  : "border-cranberry/30 text-cranberry"
              }`}
            >
              {toast.type === "ok" ? (
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{toast.text}</span>
            </div>
          </div>
        ) : null}

        {!workspace ? (
          <section className="mx-auto mt-10 w-full max-w-xl surface-elevated rounded-[26px] p-10 text-center flex flex-col items-center gap-5">
            <h1 className="font-display text-display-lg text-frost-ink">
              Welcome, {user.name.split(" ")[0]}.
            </h1>
            <p className="font-body text-body-md text-frost-secondary">
              Create your own Secret Santa circle or join an existing one with
              an invite code like{" "}
              <strong className="font-mono text-frost-ink">WINTER26</strong>.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => setShowCreateGroup(true)}
                className="btn-wax px-6 py-3 rounded-full font-label text-label-md cursor-pointer"
              >
                Create a Group
              </button>
              <button
                type="button"
                onClick={() => setShowJoinGroup(true)}
                className="px-6 py-3 rounded-full bg-white border border-light-outline-variant text-frost-ink font-label text-label-md hover:bg-light-surface-container-low cursor-pointer"
              >
                Join /join/CODE
              </button>
            </div>
          </section>
        ) : (
          <main className="flex-1">
            {activeTab === "circle" ? (
              <div key="circle" className="app-panel-in">
                <CircleDashboardView
                  user={user}
                  workspace={workspace}
                  busy={busy}
                  onRunAssigner={handleRunAssigner}
                  onRequestResetDraw={() => setShowResetDraw(true)}
                  onAddExclusion={handleAddExclusion}
                  onRemoveExclusion={handleRemoveExclusion}
                  onOpenRevealTab={() => handleSelectTab("reveal")}
                />
              </div>
            ) : null}

            {activeTab === "wishlist" ? (
              <div key="wishlist" className="app-panel-in">
                <WishlistBuilderView
                  user={user}
                  workspace={workspace}
                  busy={busy}
                  onAddWish={handleAddWish}
                  onDeleteWish={handleDeleteWish}
                  onToggleTopPick={handleToggleTopPick}
                  onSaveHints={handleSaveHints}
                  onSendIncomingElfReply={(msg) =>
                    handleSendElfMessage("giftee", msg)
                  }
                />
              </div>
            ) : null}

            {activeTab === "reveal" ? (
              <div key="reveal" className="app-panel-in">
                <MatchRevealView
                  workspace={workspace}
                  isHost={isHost}
                  busy={busy}
                  onRevealMatch={handleRevealMatch}
                  onToggleClaim={handleToggleClaim}
                  onUpdateGiftStatus={handleUpdateGiftStatus}
                  onSendElfMessage={(msg) => handleSendElfMessage("santa", msg)}
                  onGoToWishlist={() => handleSelectTab("wishlist")}
                  onGoToCircle={() => handleSelectTab("circle")}
                />
              </div>
            ) : null}
          </main>
        )}

        <footer className="text-center pt-2 pb-4">
          <p className="font-mono text-[11.5px] text-frost-muted">
            One-Way Secrecy · Private Wishlists · Shortcuts: 1 Circle · 2
            Wishlist · 3 Reveal · ⌘K Palette
          </p>
        </footer>
      </div>

      {/* Command Palette */}
      <CommandPalette
        open={showPalette}
        onClose={() => setShowPalette(false)}
        commands={paletteCommands}
      />

      {/* MODAL: Create New Circle */}
      <GlassModal
        open={showCreateGroup}
        onClose={() => setShowCreateGroup(false)}
        title="Create Secret Santa Circle"
        subtitle="Generates a shareable /join/CODE link and unlocks host controls."
      >
        <form onSubmit={handleCreateGroup} className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block font-label text-label-md text-frost-ink">
              Circle Name *
            </span>
            <input
              type="text"
              required
              minLength={2}
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="Office Secret Santa 2026"
              className="w-full rounded-xl bg-light-surface-container-low border border-light-outline-variant px-4 py-2.5 text-body-md text-frost-ink outline-none focus-visible:ring-2 focus-visible:ring-cranberry"
              autoFocus
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1.5 block font-label text-label-md text-frost-ink">
                Budget Cap
              </span>
              <input
                type="text"
                value={newBudget}
                onChange={(e) => setNewBudget(e.target.value)}
                placeholder="$35"
                className="w-full rounded-xl bg-light-surface-container-low border border-light-outline-variant px-4 py-2.5 text-body-md text-frost-ink outline-none focus-visible:ring-2 focus-visible:ring-cranberry"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block font-label text-label-md text-frost-ink">
                Exchange Date
              </span>
              <input
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="w-full rounded-xl bg-light-surface-container-low border border-light-outline-variant px-4 py-2.5 text-body-md text-frost-ink outline-none focus-visible:ring-2 focus-visible:ring-cranberry"
              />
            </label>
          </div>
          <label className="block">
            <span className="mb-1.5 block font-label text-label-md text-frost-ink">
              Circle Note
            </span>
            <textarea
              rows={2}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Drop-off desk or holiday theme…"
              className="w-full rounded-xl bg-light-surface-container-low border border-light-outline-variant px-4 py-2.5 text-body-md text-frost-ink outline-none focus-visible:ring-2 focus-visible:ring-cranberry resize-none"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowCreateGroup(false)}
              className="px-4 py-2 rounded-full bg-light-surface-container text-frost-ink font-label text-label-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-wax px-5 py-2 rounded-full font-label text-label-md cursor-pointer"
            >
              Create Circle
            </button>
          </div>
        </form>
      </GlassModal>

      {/* MODAL: Join Circle */}
      <GlassModal
        open={showJoinGroup}
        onClose={() => setShowJoinGroup(false)}
        title="Join a Secret Santa Circle"
        subtitle="Enter the invite code shared by your organizer (e.g. WINTER26)."
      >
        <form onSubmit={handleJoinGroup} className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block font-label text-label-md text-frost-ink">
              Invite Code
            </span>
            <input
              type="text"
              required
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="WINTER26"
              className="w-full rounded-xl bg-light-surface-container-low border border-light-outline-variant px-4 py-2.5 font-mono text-mono-md text-frost-ink uppercase outline-none focus-visible:ring-2 focus-visible:ring-cranberry"
              autoFocus
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowJoinGroup(false)}
              className="px-4 py-2 rounded-full bg-light-surface-container text-frost-ink font-label text-label-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 rounded-full bg-pine text-white font-label text-label-md hover:brightness-110 cursor-pointer"
            >
              Join Circle
            </button>
          </div>
        </form>
      </GlassModal>

      {/* MODAL: Confirm Reset Draw */}
      <GlassModal
        open={showResetDraw}
        onClose={() => setShowResetDraw(false)}
        title="Reset Secret Santa Draw?"
        subtitle="Clears current matches and Elf messages so latecomers can join or rules can be updated before re-drawing."
      >
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setShowResetDraw(false)}
            className="px-4 py-2 rounded-full bg-light-surface-container text-frost-ink font-label text-label-md cursor-pointer"
            autoFocus
          >
            Keep Current Matches
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleConfirmResetDraw}
            className="btn-wax px-5 py-2 rounded-full font-label text-label-md cursor-pointer"
          >
            Yes, Reset Draw
          </button>
        </div>
      </GlassModal>
    </div>
  );
}
