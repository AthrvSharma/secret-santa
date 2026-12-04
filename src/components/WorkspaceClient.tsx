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
} from "lucide-react";
import {
  AdminOverviewData,
  BioPreferences,
  GiftStatus,
  GroupSummary,
  GroupWorkspaceData,
  PriorityLevel,
  PublicUser,
} from "@/lib/types";
import { SnowCanvas } from "./SnowCanvas";
import { BurstCanvas } from "./BurstCanvas";
import { GlassModal } from "./GlassModal";
import { CommandItem, CommandPalette } from "./CommandPalette";
import { CircleDashboardView } from "./CircleDashboardView";
import { AdminConsoleView } from "./AdminConsoleView";
import { WishlistBuilderView } from "./WishlistBuilderView";
import { MatchRevealView } from "./MatchRevealView";
import { CrimsonWaxSeal } from "./DispatchVisuals";
import { MagneticBox, TiltCard } from "./animations/MotionPrimitives";

interface WorkspaceClientProps {
  user: PublicUser;
  initialGroups: GroupSummary[];
  initialAvailableAdminCircles: GroupSummary[];
  initialAdminOverview: AdminOverviewData | null;
  initialActiveGroupId: string | null;
  initialWorkspace: GroupWorkspaceData | null;
  initialTab?: "circle" | "admin" | "wishlist" | "reveal";
}

type NavTab = "circle" | "admin" | "wishlist" | "reveal";

export function WorkspaceClient({
  user,
  initialGroups,
  initialAvailableAdminCircles,
  initialAdminOverview,
  initialActiveGroupId,
  initialWorkspace,
  initialTab,
}: WorkspaceClientProps) {
  const router = useRouter();
  const isAdmin = Boolean(user.isAdmin || user.role === "admin");
  const [groups, setGroups] = useState<GroupSummary[]>(initialGroups);
  const [availableAdminCircles, setAvailableAdminCircles] = useState<
    GroupSummary[]
  >(initialAvailableAdminCircles);
  const [adminOverview, setAdminOverview] = useState<AdminOverviewData | null>(
    initialAdminOverview
  );
  const [activeGroupId, setActiveGroupId] = useState<string | null>(
    initialActiveGroupId
  );
  const [workspace, setWorkspace] = useState<GroupWorkspaceData | null>(
    initialWorkspace
  );
  const [activeTab, setActiveTab] = useState<NavTab>(
    initialTab ??
      (isAdmin && !initialWorkspace
        ? "admin"
        : initialWorkspace?.group.drawStatus === "drawn"
        ? "reveal"
        : "circle")
  );
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const [toast, setToast] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Modals & Palette
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [showResetDraw, setShowResetDraw] = useState(false);
  const [showPalette, setShowPalette] = useState(false);

  // Create Group fields
  const [newGroupName, setNewGroupName] = useState("");
  const [newBudget, setNewBudget] = useState("$35");
  const [newDate, setNewDate] = useState("2026-12-24");
  const [newDesc, setNewDesc] = useState("");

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
        const gData = (await gRes.json()) as {
          groups: GroupSummary[];
          availableAdminCircles?: GroupSummary[];
        };
        setGroups(gData.groups);
        setAvailableAdminCircles(gData.availableAdminCircles ?? []);
      }

      if (isAdmin) {
        const aRes = await fetch("/api/admin/overview");
        if (aRes.ok) {
          const aData = (await aRes.json()) as AdminOverviewData;
          setAdminOverview(aData);
        }
      }

      if (!gid) {
        setWorkspace(null);
        return;
      }

      const res = await fetch(`/api/groups/${gid}`);
      if (res.ok) {
        const data = (await res.json()) as GroupWorkspaceData;
        setWorkspace(data);
      } else if (res.status === 404) {
        setWorkspace(null);
      }
    },
    [activeGroupId, isAdmin]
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
    window.location.assign("/login");
  }

  async function handleJoinCircle(params: {
    groupId?: string;
    inviteCode?: string;
  }) {
    setBusy(true);
    try {
      const res = await fetch("/api/groups/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const data = (await res.json()) as {
        error?: string;
        groupId?: string;
      };
      if (!res.ok) {
        notify("err", data.error || "Could not join circle.");
      } else if (data.groupId) {
        setJoinCodeInput("");
        setActiveGroupId(data.groupId);
        setActiveTab("circle");
        router.replace(
          `/?group=${encodeURIComponent(data.groupId)}&tab=circle`,
          { scroll: false }
        );
        await refreshWorkspace(data.groupId);
        setBurstKey((k) => k + 1);
        notify("ok", "Joined Secret Santa circle!");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteCircle(groupId: string, name: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/groups/${groupId}`, { method: "DELETE" });
      if (res.ok) {
        const remaining = groups.filter((g) => g.id !== groupId);
        const nextId =
          activeGroupId === groupId
            ? remaining[0]?.id ?? null
            : activeGroupId;
        setActiveGroupId(nextId);
        await refreshWorkspace(nextId ?? undefined);
        notify("ok", `Deleted circle "${name}".`);
      } else {
        const data = (await res.json()) as { error?: string };
        notify("err", data.error || "Could not delete circle.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleAddUserToCircle(groupId: string, userId: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/circles/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupId, userId }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        notify("err", data.error || "Could not add member.");
      } else {
        await refreshWorkspace();
        notify("ok", "User added to circle.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteUser(userId: string, name: string) {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/admin/users?userId=${encodeURIComponent(userId)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        await refreshWorkspace();
        notify("ok", `Removed account "${name}".`);
      } else {
        const data = (await res.json()) as { error?: string };
        notify("err", data.error || "Could not remove user.");
      }
    } finally {
      setBusy(false);
    }
  }

  const handleCopyInvite = useCallback(async () => {
    if (!workspace) return;
    const url = `${window.location.origin}/join/${workspace.group.inviteCode}`;
    await navigator.clipboard.writeText(url);
    setCopiedInvite(true);
    notify("ok", "Private invite link copied to clipboard");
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
        setBurstKey((k) => k + 1);
        notify("ok", `Created circle! Invite link ready to copy.`);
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
        setBurstKey((k) => k + 1);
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
    imageUrl?: string;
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

  async function handleUpdateWishImage(
    itemId: string,
    imageUrl: string | null
  ) {
    if (!workspace) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/groups/${workspace.group.id}/wishlist`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId, imageUrl }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        notify("err", data.error || "Could not update product photo.");
      } else {
        await refreshWorkspace();
        notify("ok", imageUrl ? "Product photo updated!" : "Photo cleared.");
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
      else if (e.key === "2" && isAdmin) handleSelectTab("admin");
      else if (e.key === "2") handleSelectTab("wishlist");
      else if (e.key === "3") handleSelectTab(isAdmin ? "wishlist" : "reveal");
      else if (e.key === "4" && isAdmin) handleSelectTab("reveal");
      else if (e.key === "?") {
        e.preventDefault();
        setShowPalette(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSelectTab, isAdmin]);

  const isHost = isAdmin;

  const paletteCommands: CommandItem[] = useMemo(() => {
    const list: CommandItem[] = [
      {
        id: "tab-circle",
        group: "View",
        label: isHost ? "Open Circle & Host Dashboard" : "Open My Circle",
        shortcut: "1",
        onRun: () => handleSelectTab("circle"),
      },
      {
        id: "tab-wishlist",
        group: "View",
        label: "Open My Wishlist & Guardrails",
        shortcut: isAdmin ? "3" : "2",
        onRun: () => handleSelectTab("wishlist"),
      },
      {
        id: "tab-reveal",
        group: "View",
        label: "Open Wax-Seal Match Reveal",
        shortcut: isAdmin ? "4" : "3",
        onRun: () => handleSelectTab("reveal"),
      },
    ];
    if (isAdmin) {
      list.splice(1, 0, {
        id: "tab-admin",
        group: "View",
        label: "Open Admin Console (All Users & Circles)",
        shortcut: "2",
        onRun: () => handleSelectTab("admin"),
      });
      list.push({
        id: "action-create",
        group: "Admin",
        label: "Create New Secret Santa Circle",
        onRun: () => setShowCreateGroup(true),
      });
    }
    if (workspace && isAdmin) {
      list.push({
        id: "action-copy",
        group: "Invite",
        label: "Copy Circle Invite Link",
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
    isAdmin,
    isHost,
    workspace,
  ]);
  const navTabs = useMemo(
    () =>
      isAdmin
        ? ([
            { id: "circle", label: "Circle & Host" },
            { id: "admin", label: "Admin Console" },
            { id: "wishlist", label: "My Wishlist" },
            { id: "reveal", label: "Wax-Seal Reveal" },
          ] as const)
        : ([
            { id: "circle", label: "My Circle" },
            { id: "wishlist", label: "My Wishlist" },
            { id: "reveal", label: "Wax-Seal Reveal" },
          ] as const),
    [isAdmin]
  );
  const tabIndex = Math.max(
    0,
    navTabs.findIndex((t) => t.id === activeTab)
  );

  return (
    <div className="relative z-20 min-h-screen flex flex-col">
      <SnowCanvas flakeCount={48} zIndexClass="z-10" />
      <BurstCanvas triggerKey={burstKey} />

      <div className="relative z-20 flex-1 max-w-[1240px] w-full mx-auto px-4 sm:px-6 py-5 sm:py-7 flex flex-col gap-6">
        {/* Compact Floating Liquid Glass Instrument Header */}
        <header className="surface-liquid-chrome rounded-2xl sm:rounded-full px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/landing"
              className="inline-flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-cranberry rounded-full"
            >
              <span className="w-2.5 h-2.5 rounded-full bg-cranberry" />
              <span className="font-display text-[1.32rem] font-bold text-frost-ink tracking-tight">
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
            className={`relative grid ${
              isAdmin ? "grid-cols-4" : "grid-cols-3"
            } p-1 rounded-full bg-light-surface-container border border-light-outline-variant/80 order-3 lg:order-2 w-full lg:w-auto`}
            aria-label="Workspace navigation"
          >
            <div
              aria-hidden="true"
              className={`absolute top-1 bottom-1 left-1 ${
                isAdmin ? "w-[calc((100%-8px)/4)]" : "w-[calc((100%-8px)/3)]"
              } rounded-full bg-cranberry shadow-xs transition-transform duration-200 ease-[var(--ease-settle)]`}
              style={{ transform: `translateX(${tabIndex * 100}%)` }}
            />
            {navTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-current={activeTab === t.id ? "page" : undefined}
                onClick={() => handleSelectTab(t.id)}
                className={`relative z-10 px-3 sm:px-4 py-1.5 rounded-full font-label text-label-sm sm:text-label-md transition-colors whitespace-nowrap cursor-pointer ${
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
            {workspace && isAdmin ? (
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
                <span className="font-label text-label-sm">
                  {copiedInvite ? "Link Copied" : "Copy Invite"}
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

            {isAdmin ? (
              <button
                type="button"
                onClick={() => setShowCreateGroup(true)}
                title="Create new circle"
                aria-label="Create new circle"
                className="w-8 h-8 rounded-full bg-white/90 border border-light-outline-variant flex items-center justify-center text-frost-ink hover:bg-white cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
              </button>
            ) : null}

            <div
              title={`${user.name} (${isAdmin ? "Admin · id: admin" : user.email})`}
              className="inline-flex items-center gap-2 pr-2.5 pl-0.5 py-0.5 rounded-full bg-white/85 border border-light-outline-variant"
            >
              <div
                className="w-7 h-7 rounded-full flex items-center justify-center font-title text-label-sm text-white border border-white shadow-xs shrink-0"
                style={{ backgroundColor: user.avatarColor }}
              >
                {user.name[0]}
              </div>
              <span className="hidden md:inline font-mono text-[11px] text-frost-ink max-w-[140px] truncate">
                {isAdmin ? "admin" : user.email}
              </span>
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

        {!isAdmin && workspace && availableAdminCircles.length > 0 ? (
          <div className="surface-paper rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 border border-pine/20">
            <div>
              <p className="font-label text-label-sm text-pine uppercase tracking-wider">
                Open Circle Created by Admin
              </p>
              <p className="font-body text-body-sm text-frost-ink">
                <strong>{availableAdminCircles[0].name}</strong> (
                {availableAdminCircles[0].budgetCap} cap ·{" "}
                {availableAdminCircles[0].memberCount} players)
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void handleJoinCircle({
                  groupId: availableAdminCircles[0].id,
                })
              }
              className="btn-wax px-4 py-1.5 rounded-full font-label text-label-sm cursor-pointer"
            >
              Join Circle
            </button>
          </div>
        ) : null}

        {isAdmin && activeTab === "admin" && adminOverview ? (
          <main className="flex-1">
            <div className="app-panel-in">
              <AdminConsoleView
                overview={adminOverview}
                busy={busy}
                onOpenCircle={async (gid) => {
                  setActiveGroupId(gid);
                  setActiveTab("circle");
                  router.replace(`/?group=${encodeURIComponent(gid)}&tab=circle`, {
                    scroll: false,
                  });
                  await refreshWorkspace(gid);
                }}
                onCreateCircle={() => setShowCreateGroup(true)}
                onDeleteCircle={handleDeleteCircle}
                onAddUserToCircle={handleAddUserToCircle}
                onDeleteUser={handleDeleteUser}
              />
            </div>
          </main>
        ) : !workspace ? (
          <TiltCard
            glowTone="gold"
            intensity={3.5}
            className="mx-auto mt-6 w-full max-w-2xl surface-elevated rounded-[26px] p-8 sm:p-10 text-center flex flex-col items-center gap-5"
          >
            <CrimsonWaxSeal size="md" label="SS" />
            <h1 className="font-display text-display-lg text-frost-ink text-display-3d">
              Welcome, {user.name.split(" ")[0]}.
            </h1>

            {isAdmin ? (
              <>
                <p className="font-body text-body-md text-frost-secondary">
                  Create your Secret Santa circle as Atelier Admin so new
                  members automatically see and join it.
                </p>
                <div className="flex flex-wrap justify-center gap-3">
                  <MagneticBox>
                    <button
                      type="button"
                      onClick={() => setShowCreateGroup(true)}
                      className="btn-wax px-6 py-3 rounded-full font-label text-label-md cursor-pointer"
                    >
                      Create a Circle
                    </button>
                  </MagneticBox>
                </div>
              </>
            ) : availableAdminCircles.length > 0 ? (
              <>
                <p className="font-body text-body-md text-frost-secondary">
                  Circles opened by your Atelier Admin are ready to join:
                </p>
                <div className="w-full grid gap-3 text-left">
                  {availableAdminCircles.map((circle) => (
                    <div
                      key={circle.id}
                      className="rounded-2xl bg-light-surface-container-low border border-light-outline-variant p-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-display text-headline-sm text-frost-ink">
                          {circle.name}
                        </p>
                        <p className="font-mono text-[11.5px] text-frost-muted">
                          {circle.budgetCap} cap · Exchange {circle.exchangeDate}{" "}
                          · {circle.memberCount} joined
                        </p>
                      </div>
                      <MagneticBox>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleJoinCircle({ groupId: circle.id })
                          }
                          className="btn-wax px-5 py-2 rounded-full font-label text-label-sm cursor-pointer"
                        >
                          Enter Circle
                        </button>
                      </MagneticBox>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <>
                <p className="font-body text-body-md text-frost-secondary">
                  No open Admin circle is available yet. Enter an invite code if
                  your Admin shared one, or check back after Admin opens the
                  circle.
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!joinCodeInput.trim()) return;
                    void handleJoinCircle({ inviteCode: joinCodeInput });
                  }}
                  className="w-full max-w-md flex flex-col sm:flex-row gap-2.5 pt-1"
                >
                  <input
                    type="text"
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value)}
                    placeholder="Invite code (e.g. SANTA-XXXXXX)"
                    aria-label="Circle invite code"
                    className="flex-1 rounded-full bg-light-surface-container-low border border-light-outline-variant px-4 py-2.5 font-mono text-body-sm text-frost-ink outline-none focus:border-cranberry"
                  />
                  <button
                    type="submit"
                    disabled={busy || !joinCodeInput.trim()}
                    className="btn-wax px-5 py-2.5 rounded-full font-label text-label-sm disabled:opacity-50 cursor-pointer"
                  >
                    Join Circle
                  </button>
                </form>
              </>
            )}
          </TiltCard>
        ) : (
          <main className="flex-1">
            {activeTab === "circle" ? (
              <div key={`circle-${workspace.group.id}`} className="app-panel-in">
                <CircleDashboardView
                  user={user}
                  workspace={workspace}
                  busy={busy}
                  onRunAssigner={handleRunAssigner}
                  onRequestResetDraw={() => setShowResetDraw(true)}
                  onAddExclusion={handleAddExclusion}
                  onRemoveExclusion={handleRemoveExclusion}
                  onOpenRevealTab={() => handleSelectTab("reveal")}
                  onOpenWishlistTab={() => handleSelectTab("wishlist")}
                />
              </div>
            ) : null}

            {activeTab === "wishlist" ? (
              <div key={`wishlist-${workspace.group.id}`} className="app-panel-in">
                <WishlistBuilderView
                  user={user}
                  workspace={workspace}
                  busy={busy}
                  onAddWish={handleAddWish}
                  onDeleteWish={handleDeleteWish}
                  onToggleTopPick={handleToggleTopPick}
                  onUpdateWishImage={handleUpdateWishImage}
                  onSaveHints={handleSaveHints}
                  onSendIncomingElfReply={(msg) =>
                    handleSendElfMessage("giftee", msg)
                  }
                />
              </div>
            ) : null}

            {activeTab === "reveal" ? (
              <div key={`reveal-${workspace.group.id}`} className="app-panel-in">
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

      {/* MODAL: Create New Circle (Admin Only) */}
      {isAdmin ? (
        <GlassModal
          open={showCreateGroup}
          onClose={() => setShowCreateGroup(false)}
          title="Create Secret Santa Circle"
          subtitle="Sets up a new exchange circle visible to members and generates an invite link."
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
      ) : null}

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
