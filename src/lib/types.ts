export interface BioPreferences {
  shirtSize: string;
  shoeSize: string;
  favoriteTreats: string;
  allergies: string;
  dislikes: string;
  deliveryNote: string;
}

export const EMPTY_PREFERENCES: BioPreferences = {
  shirtSize: "",
  shoeSize: "",
  favoriteTreats: "",
  allergies: "",
  dislikes: "",
  deliveryNote: "",
};

export function parsePreferences(
  raw: string | null | undefined
): BioPreferences {
  if (!raw) return { ...EMPTY_PREFERENCES };
  try {
    const parsed = JSON.parse(raw) as Partial<BioPreferences>;
    return {
      shirtSize: String(parsed.shirtSize ?? ""),
      shoeSize: String(parsed.shoeSize ?? ""),
      favoriteTreats: String(parsed.favoriteTreats ?? ""),
      allergies: String(parsed.allergies ?? ""),
      dislikes: String(parsed.dislikes ?? ""),
      deliveryNote: String(parsed.deliveryNote ?? ""),
    };
  } catch {
    return { ...EMPTY_PREFERENCES };
  }
}

/**
 * Extracts a clean human-readable gift title from a store product URL path
 * when external metadata scraping is unavailable or omitted.
 */
export function deriveReadableGiftTitle(rawUrl: string): string | null {
  try {
    const trimmed = rawUrl.trim();
    if (!trimmed) return null;
    const candidate = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(candidate);
    const segments = parsed.pathname
      .split("/")
      .map((s) => decodeURIComponent(s).trim())
      .filter(Boolean);

    // Pick the most descriptive slug segment (skip generic route folders and SKU tokens)
    const ignored = new Set([
      "p",
      "dp",
      "gp",
      "ip",
      "itm",
      "pd",
      "pn",
      "pvid",
      "prn",
      "pid",
      "s",
      "search",
      "product",
      "products",
      "shop",
      "item",
      "items",
      "collections",
      "collection",
      "catalog",
      "cat",
      "c",
      "b",
      "us",
      "in",
      "uk",
      "en",
      "en-us",
      "buy",
      "detail",
      "details",
      "ref",
    ]);

    const idMarkers = new Set(["p", "dp", "gp", "ip", "itm", "pd", "pvid", "pid"]);

    for (let i = segments.length - 1; i >= 0; i--) {
      const prevSegment = i > 0 ? segments[i - 1].toLowerCase() : "";
      if (idMarkers.has(prevSegment)) {
        continue;
      }
      const clean = segments[i]
        .replace(/\.(html?|php|aspx?)$/i, "")
        .replace(/[_+]+/g, " ")
        .replace(/-/g, " ")
        .trim();
      const singleToken = !clean.includes(" ");
      const isOpaqueSku =
        singleToken &&
        (/^itm[a-z0-9]{5,}$/i.test(clean) ||
          /^(?=.*[a-z])(?=.*\d)[a-z0-9]{6,28}$/i.test(clean) ||
          /^[a-f0-9-]{8,}$/i.test(clean) ||
          /^[a-z0-9]{10}$/i.test(clean) ||
          /^\d+$/.test(clean));
      if (
        clean.length >= 3 &&
        !ignored.has(clean.toLowerCase()) &&
        !isOpaqueSku
      ) {
        return clean
          .replace(/\s+/g, " ")
          .replace(/\b\w/g, (ch) => ch.toUpperCase())
          .slice(0, 120);
      }
    }

    for (const paramKey of ["q", "k", "keywords", "query"]) {
      const q = parsed.searchParams.get(paramKey)?.trim();
      if (q && q.length >= 2) {
        return q
          .replace(/[-_+]+/g, " ")
          .replace(/\s+/g, " ")
          .replace(/\b\w/g, (ch) => ch.toUpperCase())
          .slice(0, 120);
      }
    }

    const host = parsed.hostname.replace(/^www\./i, "").split(".")[0];
    return host
      ? `${host.charAt(0).toUpperCase()}${host.slice(1)} Gift Item`
      : null;
  } catch {
    return null;
  }
}

export type PriorityLevel = "must" | "nice" | "dream";
export type GiftStatus = "planning" | "purchased" | "wrapped" | "shipped";

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  preferences: BioPreferences;
}

export interface WishlistItem {
  id: string;
  groupId: string;
  userId: string;
  title: string;
  productUrl: string | null;
  previewTitle: string | null;
  previewImage: string | null;
  previewDomain: string | null;
  priceText: string | null;
  notes: string | null;
  priority: PriorityLevel;
  /** Only populated when viewed by the owner's Secret Santa, NEVER returned to the owner */
  claimedBySanta?: boolean;
  createdAt: string;
}

export interface GroupSummary {
  id: string;
  name: string;
  inviteCode: string;
  budgetCap: string;
  exchangeDate: string;
  description: string;
  hostUserId: string;
  drawStatus: "open" | "drawn";
  drawnAt: string | null;
  memberCount: number;
}

export interface GroupMemberView {
  id: string;
  name: string;
  avatarColor: string;
  wishlistCount: number;
  isHost: boolean;
  joinedAt: string;
}

export interface ExclusionRule {
  id: string;
  userAId: string;
  userAName: string;
  userBId: string;
  userBName: string;
}

export interface ElfMessage {
  id: string;
  senderRole: "santa" | "giftee";
  body: string;
  createdAt: string;
}

/**
 * Strictly one-way view: only shows who YOU are buying for (never who is buying for you).
 */
export interface OutgoingMatchView {
  assignmentId: string;
  revealedAt: string | null;
  giftStatus: GiftStatus;
  recipient: PublicUser;
  wishlist: WishlistItem[];
  elfMessages: ElfMessage[];
}

/**
 * Strictly anonymized status of the gift coming TO the logged-in user.
 * Never includes any identifier, name, email, or avatar of the Secret Santa.
 */
export interface IncomingGiftView {
  giftStatus: GiftStatus;
  elfMessages: ElfMessage[];
}

export interface GroupWorkspaceData {
  group: GroupSummary;
  members: GroupMemberView[];
  exclusions: ExclusionRule[];
  myWishlist: WishlistItem[];
  myPreferences: BioPreferences;
  outgoingMatch: OutgoingMatchView | null;
  incomingGift: IncomingGiftView | null;
}
