"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Gift, ImagePlus, Sparkles } from "lucide-react";
import {
  BioPreferences,
  GroupWorkspaceData,
  isLikelyLogoOrIconUrl,
  PriorityLevel,
  PublicUser,
  safeExternalHref,
} from "@/lib/types";
import { StoreWishThumbnail } from "./DispatchVisuals";
import { TiltCard } from "./animations/MotionPrimitives";

interface WishlistBuilderViewProps {
  user: PublicUser;
  workspace: GroupWorkspaceData;
  busy: boolean;
  onAddWish: (payload: {
    title?: string;
    productUrl: string;
    imageUrl?: string;
    priceText?: string;
    priority?: PriorityLevel;
  }) => Promise<void>;
  onDeleteWish: (itemId: string) => Promise<void>;
  onToggleTopPick: (itemId: string, nextPriority: PriorityLevel) => Promise<void>;
  onUpdateWishImage: (itemId: string, imageUrl: string | null) => Promise<void>;
  onSaveHints: (prefs: BioPreferences) => Promise<void>;
  onSendIncomingElfReply: (message: string) => Promise<void>;
}

function parseBudgetNumber(cap: string): number | null {
  const num = parseFloat(cap.replace(/[^0-9.]/g, ""));
  return Number.isNaN(num) ? null : num;
}

export function WishlistBuilderView({
  user,
  workspace,
  busy,
  onAddWish,
  onDeleteWish,
  onToggleTopPick,
  onUpdateWishImage,
  onSaveHints,
  onSendIncomingElfReply,
}: WishlistBuilderViewProps) {
  const [urlInput, setUrlInput] = useState("");
  const [imageUrlInput, setImageUrlInput] = useState("");
  const [showImageField, setShowImageField] = useState(false);
  const [priceInput, setPriceInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [ogPreview, setOgPreview] = useState<{
    title: string | null;
    image: string | null;
    domain: string | null;
    imageKind?: string;
  } | null>(null);
  const [editingPhotoId, setEditingPhotoId] = useState<string | null>(null);
  const [editingPhotoVal, setEditingPhotoVal] = useState("");
  const [checkingOg, setCheckingOg] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewImgFailed, setPreviewImgFailed] = useState(false);
  const [brokenImgIds, setBrokenImgIds] = useState<Record<string, boolean>>({});
  const [hydratedImages, setHydratedImages] = useState<Record<string, string>>({});
  const lastFetchedUrlRef = useRef<string>("");
  const lastAutoFilledTitleRef = useRef<string>("");
  const hydratedIdsRef = useRef<Set<string>>(new Set());
  const titleInputRef = useRef<string>(titleInput);
  titleInputRef.current = titleInput;

  const [prefs, setPrefs] = useState<BioPreferences>(workspace.myPreferences);
  const [savingHints, setSavingHints] = useState(false);
  const [elfReply, setElfReply] = useState("");

  useEffect(() => {
    setPrefs(workspace.myPreferences);
  }, [workspace.myPreferences]);

  const firstName = user.name.split(" ")[0];
  const budgetNumeric = useMemo(
    () => parseBudgetNumber(workspace.group.budgetCap),
    [workspace.group.budgetCap]
  );

  const parsedInputPrice = useMemo(() => {
    const num = parseFloat(priceInput.replace(/[^0-9.]/g, ""));
    return Number.isNaN(num) ? null : num;
  }, [priceInput]);

  const isOverCap =
    budgetNumeric !== null &&
    parsedInputPrice !== null &&
    parsedInputPrice > budgetNumeric;

  const budgetFillPct = useMemo(() => {
    if (!budgetNumeric || !parsedInputPrice) return 0;
    return Math.min(100, Math.round((parsedInputPrice / budgetNumeric) * 100));
  }, [budgetNumeric, parsedInputPrice]);

  const liveDomain = useMemo(() => {
    const val = urlInput.trim();
    if (!val) return null;
    try {
      const candidate = /^https?:\/\//i.test(val) ? val : `https://${val}`;
      return new URL(candidate).hostname.replace(/^www\./i, "");
    } catch {
      return null;
    }
  }, [urlInput]);

  const inspectUrl = useCallback(
    async (force = false) => {
      const val = urlInput.trim();
      if (!val) {
        setOgPreview(null);
        setPreviewError(null);
        lastFetchedUrlRef.current = "";
        return;
      }
      if (!liveDomain) {
        if (force) setPreviewError("Enter a valid https:// store URL.");
        return;
      }
      if (!force && lastFetchedUrlRef.current === val) return;

      lastFetchedUrlRef.current = val;
      setCheckingOg(true);
      setPreviewError(null);
      setPreviewImgFailed(false);
      try {
        const res = await fetch("/api/link-preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: val }),
        });
        const data = (await res.json()) as {
          error?: string;
          title?: string | null;
          image?: string | null;
          domain?: string | null;
          imageKind?: string;
        };
          if (res.ok) {
            const cleanImg =
              data.image && !isLikelyLogoOrIconUrl(data.image)
                ? data.image
                : null;
            setOgPreview({
              title: data.title ?? null,
              image: cleanImg,
              domain: data.domain ?? liveDomain,
              imageKind: data.imageKind,
            });
            if (
              data.title &&
              (!titleInputRef.current.trim() ||
                titleInputRef.current.trim() === lastAutoFilledTitleRef.current)
            ) {
              setTitleInput(data.title);
              lastAutoFilledTitleRef.current = data.title;
            }
          } else {
            setOgPreview(null);
            setPreviewError(data.error || "Unable to preview that URL.");
          }
        } catch {
          setPreviewError("Unable to reach preview service.");
        } finally {
          setCheckingOg(false);
        }
      },
      [liveDomain, urlInput]
    );

  // Automatically enrich saved wishlist items missing a real product photo
  useEffect(() => {
    const missing = workspace.myWishlist
      .filter(
        (item) =>
          Boolean(item.productUrl) &&
          (!item.previewImage || isLikelyLogoOrIconUrl(item.previewImage)) &&
          !hydratedIdsRef.current.has(item.id)
      )
      .slice(0, 4);

    if (missing.length === 0) return;

    let cancelled = false;
    for (const item of missing) {
      hydratedIdsRef.current.add(item.id);
      void fetch("/api/link-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: item.productUrl }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { image?: string | null; imageKind?: string } | null) => {
          if (
            !cancelled &&
            data?.image &&
            data.imageKind !== "none" &&
            !isLikelyLogoOrIconUrl(data.image)
          ) {
            setHydratedImages((prev) => ({
              ...prev,
              [item.id]: data.image as string,
            }));
          }
        })
        .catch(() => undefined);
    }

    return () => {
      cancelled = true;
    };
  }, [workspace.myWishlist]);

  // Automatic debounced live URL preview when pasting/typing a store link
  useEffect(() => {
    const val = urlInput.trim();
    if (!val || !liveDomain || !val.includes(".")) return;
    const timer = setTimeout(() => {
      void inspectUrl(false);
    }, 280);
    return () => clearTimeout(timer);
  }, [inspectUrl, liveDomain, urlInput]);

  async function handleSubmitWish(e: React.FormEvent) {
    e.preventDefault();
    if (!urlInput.trim() && !titleInput.trim() && !imageUrlInput.trim()) return;
    await onAddWish({
      title: titleInput.trim() || undefined,
      productUrl: urlInput.trim(),
      imageUrl: imageUrlInput.trim() || undefined,
      priceText: priceInput.trim() || undefined,
      priority: "nice",
    });
    setUrlInput("");
    setImageUrlInput("");
    setShowImageField(false);
    setPriceInput("");
    setTitleInput("");
    setOgPreview(null);
    setPreviewError(null);
    setPreviewImgFailed(false);
    lastFetchedUrlRef.current = "";
    lastAutoFilledTitleRef.current = "";
  }

  async function handleHintsSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSavingHints(true);
    try {
      await onSaveHints(prefs);
    } finally {
      setSavingHints(false);
    }
  }

  const count = workspace.myWishlist.length;
  const activePreviewImage = useMemo(() => {
    const manual = safeExternalHref(imageUrlInput);
    if (manual) return manual;
    if (ogPreview?.image && !isLikelyLogoOrIconUrl(ogPreview.image)) {
      return ogPreview.image;
    }
    return null;
  }, [imageUrlInput, ogPreview?.image]);

  const statusPillText = isOverCap
    ? `Over ${workspace.group.budgetCap} Cap`
    : checkingOg
    ? "Loading Preview…"
    : activePreviewImage && ogPreview?.imageKind === "direct"
    ? "Direct Image"
    : activePreviewImage
    ? "Photo Ready"
    : ogPreview?.title
    ? "Title Ready"
    : liveDomain
    ? "Link Ready"
    : "Auto-Preview";

  return (
    <div className="flex flex-col gap-5">
      {/* Wishlist Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 px-1">
        <div>
          <span className="font-mono text-[11.5px] uppercase tracking-wider text-pine">
            {workspace.group.name} · {workspace.group.budgetCap} Cap
          </span>
          <h1 className="font-display text-display-lg-mobile md:text-display-lg text-frost-ink mt-1 text-display-3d">
            {firstName}&apos;s Wishlist
          </h1>
        </div>
        <span className="px-4 py-1.5 rounded-full bg-white/90 border border-light-outline-variant font-mono text-mono-md text-frost-ink">
          {count} {count === 1 ? "Item" : "Items"}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 8 Cols: Composer + Wishlist Grid + Incoming Elf Messages */}
        <div className="lg:col-span-8 flex flex-col gap-5">
          {/* Smart Store Link Composer */}
          <section className="surface-elevated rounded-2xl p-6 flex flex-col gap-4">
            <form
              onSubmit={handleSubmitWish}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <label className="md:col-span-6 flex flex-col gap-1.5">
                <span className="font-label text-label-md text-frost-ink">
                  Store Product URL or Direct Image Link
                </span>
                <input
                  type="text"
                  inputMode="url"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    setPreviewError(null);
                  }}
                  onBlur={() => void inspectUrl(false)}
                  placeholder="https://store.com/product or direct image link"
                  className="w-full rounded-xl bg-light-surface-container-low border border-light-outline-variant px-3.5 py-2.5 text-body-md text-frost-ink placeholder:text-frost-muted/70 focus-visible:ring-2 focus-visible:ring-cranberry outline-none"
                />
              </label>
              <label className="md:col-span-3 flex flex-col gap-1.5">
                <span className="font-label text-label-md text-frost-ink">
                  Price
                </span>
                <input
                  type="text"
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                  placeholder="$28"
                  className="w-full rounded-xl bg-light-surface-container-low border border-light-outline-variant px-3.5 py-2.5 text-body-md text-frost-ink placeholder:text-frost-muted/70 focus-visible:ring-2 focus-visible:ring-cranberry outline-none tabular-nums"
                />
              </label>
              <div className="md:col-span-3">
                <button
                  type="submit"
                  disabled={
                    busy ||
                    (!urlInput.trim() && !titleInput.trim() && !imageUrlInput.trim())
                  }
                  className="btn-wax w-full px-5 py-2.5 rounded-full font-label text-label-md disabled:opacity-55 cursor-pointer"
                >
                  Add Wish
                </button>
              </div>
              <label className="md:col-span-12 flex flex-col gap-1">
                <span className="font-label text-label-sm text-frost-muted">
                  Gift Name (auto-filled from store link or type your own)
                </span>
                <input
                  type="text"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="e.g. Ceramic Travel Mug · Matte Black"
                  className="w-full rounded-xl bg-light-surface-container-low border border-light-outline-variant px-3.5 py-2 text-body-sm text-frost-ink placeholder:text-frost-muted/70 focus-visible:ring-2 focus-visible:ring-cranberry outline-none"
                />
              </label>

              {showImageField || (ogPreview && !activePreviewImage && !checkingOg) ? (
                <label className="md:col-span-12 flex flex-col gap-1 app-panel-in">
                  <span className="font-label text-label-sm text-frost-muted">
                    Product Image Link (optional — right-click any product photo → Copy Image Address)
                  </span>
                  <input
                    type="url"
                    inputMode="url"
                    value={imageUrlInput}
                    onChange={(e) => {
                      setImageUrlInput(e.target.value);
                      setPreviewImgFailed(false);
                    }}
                    placeholder="https://cdn.example.com/product-photo.jpg"
                    className="w-full rounded-xl bg-light-surface-container-low border border-light-outline-variant px-3.5 py-2 text-body-sm text-frost-ink placeholder:text-frost-muted/70 focus-visible:ring-2 focus-visible:ring-pine outline-none"
                  />
                </label>
              ) : null}
            </form>

            {/* Live Budget Cap Gauge + OG Preview */}
            <div
              className={`rounded-xl bg-light-surface-container-low border border-light-outline-variant/80 p-3.5 flex flex-col gap-3 ${
                checkingOg ? "shimmer-scan" : ""
              }`}
            >
              {parsedInputPrice !== null && budgetNumeric ? (
                <div className="flex items-center gap-3">
                  <div className="flex-1 h-1.5 rounded-full bg-light-surface-container-high overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${
                        isOverCap ? "bg-cranberry" : "bg-pine"
                      }`}
                      style={{ width: `${budgetFillPct}%` }}
                    />
                  </div>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      isOverCap ? "text-cranberry font-semibold" : "text-pine"
                    }`}
                  >
                    ${parsedInputPrice} / {workspace.group.budgetCap}
                  </span>
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  {activePreviewImage || ogPreview || liveDomain ? (
                    <StoreWishThumbnail
                      image={activePreviewImage}
                      domain={ogPreview?.domain ?? liveDomain}
                      title={ogPreview?.title || liveDomain || "Store Preview"}
                      broken={previewImgFailed}
                      onBroken={() => setPreviewImgFailed(true)}
                      size="sm"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-lg bg-white border border-light-outline-variant flex items-center justify-center shrink-0">
                      <Gift className="w-5 h-5 text-cranberry" aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="font-label text-label-md text-frost-ink truncate">
                      {previewError
                        ? "Preview unavailable"
                        : ogPreview?.title ||
                          (liveDomain
                            ? `Previewing ${liveDomain}…`
                            : "Instant Store Link Preview")}
                    </p>
                    <p
                      className={`font-body text-body-sm truncate ${
                        previewError ? "text-cranberry" : "text-frost-muted"
                      }`}
                    >
                      {previewError ||
                        (ogPreview && !activePreviewImage
                          ? `${ogPreview.domain ?? liveDomain} blocked auto-photo · paste an image URL above if desired`
                          : urlInput.trim()) ||
                        "Paste any store link or direct image URL to preview automatically."}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!showImageField ? (
                    <button
                      type="button"
                      onClick={() => setShowImageField(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-light-outline-variant font-label text-[11px] text-frost-secondary hover:text-frost-ink cursor-pointer"
                    >
                      <ImagePlus className="w-3 h-3" aria-hidden="true" />
                      <span>Photo URL</span>
                    </button>
                  ) : null}
                  {urlInput.trim() ? (
                    <button
                      type="button"
                      disabled={checkingOg}
                      onClick={() => void inspectUrl(true)}
                      className="px-3 py-1 rounded-full bg-white border border-light-outline-variant font-label text-[11px] text-frost-ink hover:bg-light-surface-container cursor-pointer"
                    >
                      {checkingOg ? "Fetching…" : "Preview"}
                    </button>
                  ) : null}
                  <span
                    className={`px-2.5 py-1 rounded-full font-mono text-[11px] whitespace-nowrap ${
                      isOverCap || previewError
                        ? "bg-cranberry/10 text-cranberry"
                        : "bg-pine/10 text-pine"
                    }`}
                  >
                    {statusPillText}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Wishlist Grid */}
          {workspace.myWishlist.length === 0 ? (
            <div className="surface-paper rounded-2xl p-8 text-center">
              <p className="font-title text-title-lg text-frost-ink">
                No wishlist items added yet
              </p>
              <p className="mt-1 font-body text-body-md text-frost-muted">
                Paste a store link above so your Secret Santa can pick the exact
                item.
              </p>
            </div>
          ) : (
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {workspace.myWishlist.map((item) => {
                const isTopPick = item.priority === "must";
                const resolvedCardImage =
                  (item.previewImage && !isLikelyLogoOrIconUrl(item.previewImage)
                    ? item.previewImage
                    : null) ||
                  hydratedImages[item.id] ||
                  null;
                const safeLink = safeExternalHref(item.productUrl);
                const isEditingPhoto = editingPhotoId === item.id;
                return (
                  <TiltCard
                    key={item.id}
                    glowTone={isTopPick ? "gold" : "pine"}
                    intensity={4}
                    lift={3}
                    className={`surface-elevated rounded-2xl p-4 flex flex-col justify-between gap-3 transition-colors ${
                      isTopPick ? "border-gold-warm/60 ring-1 ring-gold-warm/20" : ""
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <StoreWishThumbnail
                        image={resolvedCardImage}
                        domain={item.previewDomain}
                        title={item.title}
                        broken={Boolean(brokenImgIds[item.id])}
                        onBroken={() =>
                          setBrokenImgIds((prev) => ({
                            ...prev,
                            [item.id]: true,
                          }))
                        }
                        size="lg"
                      />
                      <div className="flex flex-col gap-1 min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-pine truncate">
                            {item.previewDomain || "custom wish"}
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              onToggleTopPick(
                                item.id,
                                isTopPick ? "nice" : "must"
                              )
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-label text-[11px] whitespace-nowrap transition cursor-pointer ${
                              isTopPick
                                ? "bg-gold-soft text-light-tertiary"
                                : "bg-light-surface-container text-frost-muted hover:text-frost-ink"
                            }`}
                          >
                            <Sparkles className="w-3 h-3" aria-hidden="true" />
                            {isTopPick ? "Top Pick" : "Mark Top"}
                          </button>
                        </div>
                        <h3 className="font-title text-title-md text-frost-ink leading-snug">
                          {item.title}
                        </h3>
                        {item.priceText ? (
                          <span className="font-mono text-mono-md text-cranberry tabular-nums">
                            {item.priceText}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {isEditingPhoto ? (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          await onUpdateWishImage(
                            item.id,
                            editingPhotoVal.trim() || null
                          );
                          setBrokenImgIds((prev) => ({
                            ...prev,
                            [item.id]: false,
                          }));
                          setEditingPhotoId(null);
                          setEditingPhotoVal("");
                        }}
                        className="flex gap-1.5 pt-1"
                      >
                        <input
                          type="url"
                          value={editingPhotoVal}
                          onChange={(e) => setEditingPhotoVal(e.target.value)}
                          placeholder="Paste direct image URL…"
                          className="flex-1 min-w-0 rounded-lg bg-light-surface-container-low border border-light-outline-variant px-2.5 py-1 text-body-sm text-frost-ink outline-none focus-visible:ring-2 focus-visible:ring-pine"
                          autoFocus
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          className="px-2.5 py-1 rounded-lg bg-pine text-white font-label text-[11px] cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPhotoId(null);
                            setEditingPhotoVal("");
                          }}
                          className="px-2 py-1 rounded-lg bg-light-surface-container font-label text-[11px] text-frost-muted cursor-pointer"
                        >
                          Cancel
                        </button>
                      </form>
                    ) : null}

                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-light-outline-variant/60">
                      {safeLink ? (
                        <a
                          href={safeLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-label text-label-sm text-pine hover:underline"
                        >
                          <span>Open Link</span>
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="font-body text-body-sm text-frost-muted">
                          Custom item
                        </span>
                      )}
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setEditingPhotoId(isEditingPhoto ? null : item.id);
                            setEditingPhotoVal(resolvedCardImage ?? "");
                          }}
                          className="inline-flex items-center gap-1 font-label text-label-sm text-pine hover:underline cursor-pointer"
                        >
                          <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{resolvedCardImage ? "Photo" : "Add Photo"}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onDeleteWish(item.id)}
                          className="font-label text-label-sm text-cranberry hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </TiltCard>
                );
              })}
            </section>
          )}

          {/* Anonymous Messages from / to Incoming Secret Elf */}
          {workspace.incomingGift ? (
            <section className="surface-elevated rounded-2xl p-6 border-pine/25 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2 border-b border-light-outline-variant/65 pb-3">
                <div>
                  <span className="font-mono text-[11px] uppercase tracking-wider text-pine">
                    Santa Identity Sealed
                  </span>
                  <h2 className="font-display text-headline-md text-frost-ink">
                    Messages with Your Secret Elf
                  </h2>
                </div>
                <span className="px-3 py-1 rounded-full bg-pine/10 font-label text-label-sm text-pine capitalize">
                  {workspace.incomingGift.giftStatus}
                </span>
              </div>

              <div className="flex flex-col gap-2.5 max-h-56 overflow-y-auto">
                {workspace.incomingGift.elfMessages.length === 0 ? (
                  <p className="py-3 text-body-sm text-frost-muted text-center">
                    No messages yet. Leave an anonymous note for your Secret
                    Santa below if you want to share extra hints.
                  </p>
                ) : (
                  workspace.incomingGift.elfMessages.map((msg) => {
                    const isMine = msg.senderRole === "giftee";
                    return (
                      <div
                        key={msg.id}
                        className={`max-w-[85%] rounded-xl px-4 py-2.5 text-body-sm ${
                          isMine
                            ? "self-end bg-pine text-white"
                            : "self-start bg-light-surface-container border border-light-outline-variant text-frost-ink"
                        }`}
                      >
                        <p className="font-label text-[11px] opacity-80 mb-0.5">
                          {isMine ? "You" : "Your Secret Elf"}
                        </p>
                        <p>{msg.body}</p>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!elfReply.trim()) return;
                  await onSendIncomingElfReply(elfReply);
                  setElfReply("");
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={elfReply}
                  onChange={(e) => setElfReply(e.target.value)}
                  placeholder="Reply anonymously to your Secret Santa…"
                  className="flex-1 rounded-full bg-light-surface-container-low border border-light-outline-variant px-4 py-2 text-body-sm text-frost-ink outline-none focus-visible:ring-2 focus-visible:ring-pine"
                />
                <button
                  type="submit"
                  disabled={busy || !elfReply.trim()}
                  className="px-5 py-2 rounded-full bg-pine text-white font-label text-label-md hover:brightness-110 disabled:opacity-50 cursor-pointer"
                >
                  Reply
                </button>
              </form>
            </section>
          ) : null}
        </div>

        {/* Right 4 Cols: Gift Hints & Guardrails Folio */}
        <aside className="lg:col-span-4 surface-elevated rounded-2xl p-6 flex flex-col gap-4">
          <header className="border-b border-light-outline-variant/65 pb-3">
            <h2 className="font-display text-headline-md text-frost-ink">
              Gift Guardrails
            </h2>
            <p className="font-body text-body-sm text-frost-muted">
              Visible only to your assigned Secret Santa.
            </p>
          </header>

          <form onSubmit={handleHintsSubmit} className="flex flex-col gap-3.5">
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-frost-muted">
                  Shirt Size
                </span>
                <input
                  type="text"
                  value={prefs.shirtSize}
                  onChange={(e) =>
                    setPrefs({ ...prefs, shirtSize: e.target.value })
                  }
                  placeholder="Women's M"
                  className="rounded-xl bg-light-surface-container-low border border-light-outline-variant px-3 py-2 text-body-sm text-frost-ink focus-visible:ring-2 focus-visible:ring-cranberry outline-none"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-frost-muted">
                  Shoe Size
                </span>
                <input
                  type="text"
                  value={prefs.shoeSize}
                  onChange={(e) =>
                    setPrefs({ ...prefs, shoeSize: e.target.value })
                  }
                  placeholder="US 8"
                  className="rounded-xl bg-light-surface-container-low border border-light-outline-variant px-3 py-2 text-body-sm text-frost-ink focus-visible:ring-2 focus-visible:ring-cranberry outline-none"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-frost-muted">
                Favorite Treats
              </span>
              <input
                type="text"
                value={prefs.favoriteTreats}
                onChange={(e) =>
                  setPrefs({ ...prefs, favoriteTreats: e.target.value })
                }
                placeholder="Dark chocolate, matcha"
                className="rounded-xl bg-light-surface-container-low border border-light-outline-variant px-3 py-2 text-body-sm text-frost-ink focus-visible:ring-2 focus-visible:ring-cranberry outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-frost-muted">
                Allergies
              </span>
              <input
                type="text"
                value={prefs.allergies}
                onChange={(e) =>
                  setPrefs({ ...prefs, allergies: e.target.value })
                }
                placeholder="No peanuts or shellfish"
                className="rounded-xl bg-light-surface-container-low border border-light-outline-variant px-3 py-2 text-body-sm text-frost-ink focus-visible:ring-2 focus-visible:ring-cranberry outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-frost-muted">
                Dislikes / Avoid
              </span>
              <input
                type="text"
                value={prefs.dislikes}
                onChange={(e) =>
                  setPrefs({ ...prefs, dislikes: e.target.value })
                }
                placeholder="Strong floral scents"
                className="rounded-xl bg-light-surface-container-low border border-light-outline-variant px-3 py-2 text-body-sm text-frost-ink focus-visible:ring-2 focus-visible:ring-cranberry outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-frost-muted">
                Delivery Notes
              </span>
              <input
                type="text"
                value={prefs.deliveryNote}
                onChange={(e) =>
                  setPrefs({ ...prefs, deliveryNote: e.target.value })
                }
                placeholder="HQ Desk 4B or concierge"
                className="rounded-xl bg-light-surface-container-low border border-light-outline-variant px-3 py-2 text-body-sm text-frost-ink focus-visible:ring-2 focus-visible:ring-cranberry outline-none"
              />
            </label>

            <button
              type="submit"
              disabled={savingHints}
              className="w-full py-2.5 rounded-full bg-pine text-white font-label text-label-md hover:brightness-110 transition cursor-pointer disabled:opacity-55"
            >
              {savingHints ? "Saving Hints…" : "Save Gift Hints"}
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
