"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  Copy,
  Gift,
  Plus,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { AdminOverviewData, AdminUserSummary } from "@/lib/types";
import { MagneticBox } from "./animations/MotionPrimitives";

interface AdminConsoleViewProps {
  overview: AdminOverviewData;
  busy: boolean;
  onOpenCircle: (groupId: string) => Promise<void>;
  onCreateCircle: () => void;
  onDeleteCircle: (groupId: string, name: string) => Promise<void>;
  onAddUserToCircle: (groupId: string, userId: string) => Promise<void>;
  onDeleteUser: (userId: string, name: string) => Promise<void>;
}

export function AdminConsoleView({
  overview,
  busy,
  onOpenCircle,
  onCreateCircle,
  onDeleteCircle,
  onAddUserToCircle,
  onDeleteUser,
}: AdminConsoleViewProps) {
  const [userSearch, setUserSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [assignCircleByUser, setAssignCircleByUser] = useState<
    Record<string, string>
  >({});
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(
    null
  );
  const [confirmDeleteCircleId, setConfirmDeleteCircleId] = useState<
    string | null
  >(null);

  const openCircles = useMemo(
    () => overview.circles.filter((c) => c.drawStatus === "open"),
    [overview.circles]
  );

  const totalWishes = useMemo(
    () => overview.users.reduce((acc, u) => acc + u.wishlistCount, 0),
    [overview.users]
  );

  const drawnCirclesCount = useMemo(
    () => overview.circles.filter((c) => c.drawStatus === "drawn").length,
    [overview.circles]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return overview.users;
    return overview.users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q) ||
        u.groupNames.some((gn) => gn.toLowerCase().includes(q))
    );
  }, [overview.users, userSearch]);

  function resolveAssignTarget(u: AdminUserSummary): string {
    const selected = assignCircleByUser[u.id];
    if (
      selected &&
      openCircles.some((c) => c.id === selected && !u.groupIds.includes(c.id))
    ) {
      return selected;
    }
    return (
      openCircles.find((c) => !u.groupIds.includes(c.id))?.id ?? ""
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Admin Summary Strip */}
      <section className="surface-paper rounded-2xl p-5 sm:px-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-cranberry">
            <Shield className="w-4 h-4" aria-hidden="true" />
            <span className="font-mono text-[11px] uppercase tracking-wider">
              Admin Only · Platform Console
            </span>
          </div>
          <h1 className="font-display text-headline-lg text-frost-ink text-display-3d mt-0.5">
            All Users &amp; Secret Santa Circles
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="grid grid-cols-4 gap-3 text-center px-3 py-2 rounded-xl bg-light-surface-container-low border border-light-outline-variant/75">
            <div>
              <span className="block font-display text-headline-sm text-frost-ink tabular-nums">
                {overview.users.length}
              </span>
              <span className="font-mono text-[10px] uppercase text-frost-muted">
                Users
              </span>
            </div>
            <div>
              <span className="block font-display text-headline-sm text-frost-ink tabular-nums">
                {overview.circles.length}
              </span>
              <span className="font-mono text-[10px] uppercase text-frost-muted">
                Circles
              </span>
            </div>
            <div>
              <span className="block font-display text-headline-sm text-pine tabular-nums">
                {drawnCirclesCount}
              </span>
              <span className="font-mono text-[10px] uppercase text-frost-muted">
                Drawn
              </span>
            </div>
            <div>
              <span className="block font-display text-headline-sm text-cranberry tabular-nums">
                {totalWishes}
              </span>
              <span className="font-mono text-[10px] uppercase text-frost-muted">
                Wishes
              </span>
            </div>
          </div>

          <MagneticBox>
            <button
              type="button"
              onClick={onCreateCircle}
              className="btn-wax inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full font-label text-label-md cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Create Circle</span>
            </button>
          </MagneticBox>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 5 Cols: Circles Directory */}
        <section className="lg:col-span-5 surface-elevated rounded-2xl p-6 flex flex-col gap-4">
          <header className="flex items-center justify-between border-b border-light-outline-variant/65 pb-3.5">
            <div>
              <h2 className="font-display text-headline-md text-frost-ink">
                All Circles ({overview.circles.length})
              </h2>
              <p className="font-body text-body-sm text-frost-muted">
                Open circles appear automatically for newly registered members.
              </p>
            </div>
          </header>

          {overview.circles.length === 0 ? (
            <div className="py-8 text-center flex flex-col items-center gap-3">
              <Gift className="w-8 h-8 text-cranberry/70" aria-hidden="true" />
              <p className="font-body text-body-sm text-frost-muted">
                No circles created yet. Create your first circle to open it for
                new members.
              </p>
              <button
                type="button"
                onClick={onCreateCircle}
                className="btn-wax px-4 py-2 rounded-full font-label text-label-sm cursor-pointer"
              >
                Create First Circle
              </button>
            </div>
          ) : (
            <div className="divide-y divide-light-outline-variant/65">
              {overview.circles.map((c) => (
                <div key={c.id} className="py-3.5 flex flex-col gap-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-title text-title-md text-frost-ink truncate">
                        {c.name}
                      </p>
                      <p className="font-mono text-[11px] text-frost-muted">
                        {c.memberCount} members · {c.readyCount} ready ·{" "}
                        {c.budgetCap} · {c.exchangeDate}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-mono text-[10.5px] uppercase shrink-0 ${
                        c.drawStatus === "drawn"
                          ? "bg-pine/10 text-pine"
                          : "bg-gold-soft text-light-tertiary"
                      }`}
                    >
                      {c.drawStatus}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const url = `${window.location.origin}/join/${c.inviteCode}`;
                        await navigator.clipboard.writeText(url).catch(() => {});
                        setCopiedId(c.id);
                        setTimeout(
                          () => setCopiedId((prev) => (prev === c.id ? null : prev)),
                          1600
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-surface-container border border-light-outline-variant/80 font-mono text-[11px] text-frost-ink hover:bg-white cursor-pointer"
                    >
                      {copiedId === c.id ? (
                        <Check className="w-3 h-3 text-pine" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3 h-3 text-frost-muted" aria-hidden="true" />
                      )}
                      <span>{c.inviteCode}</span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void onOpenCircle(c.id)}
                        className="px-3 py-1 rounded-full bg-pine text-white font-label text-label-sm hover:brightness-110 cursor-pointer"
                      >
                        Manage
                      </button>
                      {confirmDeleteCircleId === c.id ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            await onDeleteCircle(c.id, c.name);
                            setConfirmDeleteCircleId(null);
                          }}
                          className="px-2.5 py-1 rounded-full bg-cranberry text-white font-label text-label-sm cursor-pointer"
                        >
                          Confirm
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeleteCircleId(c.id)}
                          title={`Delete ${c.name}`}
                          aria-label={`Delete ${c.name}`}
                          className="p-1.5 rounded-full text-frost-muted hover:text-cranberry hover:bg-cranberry/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right 7 Cols: All Registered Users Directory */}
        <section className="lg:col-span-7 surface-elevated rounded-2xl p-6 flex flex-col gap-4">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-light-outline-variant/65 pb-3.5">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-cranberry" aria-hidden="true" />
              <div>
                <h2 className="font-display text-headline-md text-frost-ink">
                  Registered Users ({overview.users.length})
                </h2>
                <p className="font-body text-body-sm text-frost-muted">
                  Full directory visible exclusively to the Atelier Admin.
                </p>
              </div>
            </div>

            <input
              type="search"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search name, email, or circle…"
              aria-label="Search all registered users"
              className="w-full sm:w-64 rounded-xl bg-light-surface-container-low border border-light-outline-variant px-3.5 py-1.5 text-body-sm text-frost-ink outline-none focus:border-cranberry"
            />
          </header>

          <div className="divide-y divide-light-outline-variant/65 max-h-[560px] overflow-y-auto pr-1">
            {filteredUsers.length === 0 ? (
              <p className="py-8 text-center text-body-sm text-frost-muted">
                No users match your search.
              </p>
            ) : (
              filteredUsers.map((u) => {
                const isAdminRow = u.role === "admin" || u.id === "admin";
                const assignTarget = resolveAssignTarget(u);
                const unjoinedOpen = openCircles.filter(
                  (c) => !u.groupIds.includes(c.id)
                );

                return (
                  <div
                    key={u.id}
                    className="py-3.5 flex flex-col gap-2.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-9 h-9 rounded-full flex items-center justify-center font-title text-label-md text-white shrink-0"
                          style={{ backgroundColor: u.avatarColor }}
                        >
                          {u.name[0]?.toUpperCase() || "?"}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-title text-title-md text-frost-ink truncate">
                              {u.name}
                            </p>
                            <span
                              className={`px-2 py-0.5 rounded-full font-mono text-[10px] uppercase ${
                                isAdminRow
                                  ? "bg-cranberry/12 text-cranberry"
                                  : "bg-pine/10 text-pine"
                              }`}
                            >
                              {isAdminRow ? "Admin" : "Member"}
                            </span>
                          </div>
                          <p className="font-mono text-[11.5px] text-frost-secondary truncate">
                            {u.email}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="block font-mono text-[11px] text-frost-ink tabular-nums">
                          {u.wishlistCount}{" "}
                          {u.wishlistCount === 1 ? "wish" : "wishes"}
                        </span>
                        <span className="block font-mono text-[10px] text-frost-muted">
                          {u.hasPreferences ? "Hints saved" : "No hints yet"}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pl-12">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {u.groupNames.length > 0 ? (
                          u.groupNames.map((gn, idx) => (
                            <span
                              key={`${u.id}-${u.groupIds[idx] ?? gn}`}
                              className="px-2.5 py-0.5 rounded-full bg-light-surface-container border border-light-outline-variant/75 font-label text-[11px] text-frost-ink"
                            >
                              {gn}
                            </span>
                          ))
                        ) : (
                          <span className="font-body text-[12px] text-frost-muted italic">
                            Not in any circle yet
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {unjoinedOpen.length > 0 ? (
                          <div className="inline-flex items-center gap-1">
                            <select
                              aria-label={`Select open circle for ${u.name}`}
                              value={assignTarget}
                              onChange={(e) =>
                                setAssignCircleByUser((prev) => ({
                                  ...prev,
                                  [u.id]: e.target.value,
                                }))
                              }
                              className="rounded-lg bg-light-surface-container-low border border-light-outline-variant px-2 py-1 text-[11.5px] text-frost-ink"
                            >
                              {unjoinedOpen.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={busy || !assignTarget}
                              onClick={() =>
                                void onAddUserToCircle(assignTarget, u.id)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-pine/10 text-pine font-label text-[11px] hover:bg-pine/15 cursor-pointer"
                            >
                              <UserPlus className="w-3 h-3" aria-hidden="true" />
                              <span>Add</span>
                            </button>
                          </div>
                        ) : null}

                        {!isAdminRow ? (
                          confirmDeleteUserId === u.id ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                await onDeleteUser(u.id, u.name);
                                setConfirmDeleteUserId(null);
                              }}
                              className="px-2.5 py-1 rounded-full bg-cranberry text-white font-label text-[11px] cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteUserId(u.id)}
                              title={`Remove user ${u.name}`}
                              aria-label={`Remove user ${u.name}`}
                              className="p-1.5 rounded-full text-frost-muted hover:text-cranberry hover:bg-cranberry/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
