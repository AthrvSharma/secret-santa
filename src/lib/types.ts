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
