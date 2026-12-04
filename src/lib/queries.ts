import { getDb } from "./db.ts";
import { parsePreferences } from "./types.ts";
import type {
  AdminCircleSummary,
  AdminOverviewData,
  AdminUserSummary,
  ElfMessage,
  ExclusionRule,
  GiftStatus,
  GroupMemberView,
  GroupSummary,
  GroupWorkspaceData,
  IncomingGiftView,
  OutgoingMatchView,
  PriorityLevel,
  WishlistItem,
} from "./types.ts";

async function isUserAdminById(
  db: Awaited<ReturnType<typeof getDb>>,
  userId: string
): Promise<boolean> {
  if (userId === "admin") return true;
  const row = await db.queryOne<{ id: string; role: string | null }>(
    "SELECT id, role FROM users WHERE id = $1",
    [userId]
  );
  return Boolean(row && (row.role === "admin" || row.id === "admin"));
}

interface WishlistRow {
  id: string;
  group_id: string;
  user_id: string;
  title: string;
  product_url: string | null;
  preview_title: string | null;
  preview_image: string | null;
  preview_domain: string | null;
  price_text: string | null;
  notes: string | null;
  priority: string;
  claimed_by_santa: number | boolean;
  created_at: string;
}

function mapWishlistRow(
  row: WishlistRow,
  includeClaimedFlag: boolean
): WishlistItem {
  const base: WishlistItem = {
    id: row.id,
    groupId: row.group_id,
    userId: row.user_id,
    title: row.title,
    productUrl: row.product_url,
    previewTitle: row.preview_title,
    previewImage: row.preview_image,
    previewDomain: row.preview_domain,
    priceText: row.price_text,
    notes: row.notes,
    priority: row.priority as PriorityLevel,
    createdAt: row.created_at,
  };
  if (includeClaimedFlag) {
    base.claimedBySanta = Boolean(Number(row.claimed_by_santa));
  }
  return base;
}

export async function getUserGroups(userId: string): Promise<GroupSummary[]> {
  const db = await getDb();
  const isAdmin = await isUserAdminById(db, userId);

  const rows = isAdmin
    ? await db.query<{
        id: string;
        name: string;
        invite_code: string;
        budget_cap: string;
        exchange_date: string;
        description: string;
        host_user_id: string;
        draw_status: "open" | "drawn";
        drawn_at: string | null;
        member_count: number | string;
      }>(
        `
        SELECT
          g.id, g.name, g.invite_code, g.budget_cap, g.exchange_date,
          g.description, g.host_user_id, g.draw_status, g.drawn_at,
          COALESCE(mc.cnt, 0) AS member_count
        FROM groups g
        LEFT JOIN (
          SELECT group_id, COUNT(*) AS cnt
          FROM group_members
          GROUP BY group_id
        ) mc ON mc.group_id = g.id
        ORDER BY g.created_at DESC
        `
      )
    : await db.query<{
        id: string;
        name: string;
        invite_code: string;
        budget_cap: string;
        exchange_date: string;
        description: string;
        host_user_id: string;
        draw_status: "open" | "drawn";
        drawn_at: string | null;
        member_count: number | string;
      }>(
        `
        SELECT
          g.id, g.name, g.invite_code, g.budget_cap, g.exchange_date,
          g.description, g.host_user_id, g.draw_status, g.drawn_at,
          COALESCE(mc.cnt, 0) AS member_count
        FROM groups g
        INNER JOIN group_members gm ON gm.group_id = g.id
        LEFT JOIN (
          SELECT group_id, COUNT(*) AS cnt
          FROM group_members
          GROUP BY group_id
        ) mc ON mc.group_id = g.id
        WHERE gm.user_id = $1
        ORDER BY g.created_at DESC
        `,
        [userId]
      );

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    inviteCode: isAdmin ? r.invite_code : "",
    budgetCap: r.budget_cap,
    exchangeDate: r.exchange_date,
    description: r.description,
    hostUserId: r.host_user_id,
    drawStatus: r.draw_status,
    drawnAt: r.drawn_at,
    memberCount: Number(r.member_count),
  }));
}

export async function getAvailableAdminCircles(
  userId: string
): Promise<GroupSummary[]> {
  const db = await getDb();
  const isAdmin = await isUserAdminById(db, userId);
  if (isAdmin) return [];

  const rows = await db.query<{
    id: string;
    name: string;
    budget_cap: string;
    exchange_date: string;
    description: string;
    host_user_id: string;
    draw_status: "open" | "drawn";
    drawn_at: string | null;
    member_count: number | string;
  }>(
    `
    SELECT
      g.id, g.name, g.budget_cap, g.exchange_date,
      g.description, g.host_user_id, g.draw_status, g.drawn_at,
      COALESCE(mc.cnt, 0) AS member_count
    FROM groups g
    INNER JOIN users host ON host.id = g.host_user_id
    LEFT JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = $1
    LEFT JOIN (
      SELECT group_id, COUNT(*) AS cnt
      FROM group_members
      GROUP BY group_id
    ) mc ON mc.group_id = g.id
    WHERE (host.role = 'admin' OR host.id = 'admin')
      AND g.draw_status = 'open'
      AND gm.id IS NULL
    ORDER BY g.created_at DESC
    `,
    [userId]
  );

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    inviteCode: "",
    budgetCap: r.budget_cap,
    exchangeDate: r.exchange_date,
    description: r.description,
    hostUserId: r.host_user_id,
    drawStatus: r.draw_status,
    drawnAt: r.drawn_at,
    memberCount: Number(r.member_count),
  }));
}

export async function getGroupWorkspace(
  groupId: string,
  userId: string
): Promise<GroupWorkspaceData | null> {
  const db = await getDb();
  const isAdmin = await isUserAdminById(db, userId);

  // Admin can manage any circle; regular users require explicit circle membership
  const groupRow = isAdmin
    ? await db.queryOne<{
        id: string;
        name: string;
        invite_code: string;
        budget_cap: string;
        exchange_date: string;
        description: string;
        host_user_id: string;
        draw_status: "open" | "drawn";
        drawn_at: string | null;
        member_count: number | string;
      }>(
        `
        SELECT
          g.id, g.name, g.invite_code, g.budget_cap, g.exchange_date,
          g.description, g.host_user_id, g.draw_status, g.drawn_at,
          (SELECT COUNT(*) FROM group_members gm2 WHERE gm2.group_id = g.id) AS member_count
        FROM groups g
        WHERE g.id = $1
        `,
        [groupId]
      )
    : await db.queryOne<{
        id: string;
        name: string;
        invite_code: string;
        budget_cap: string;
        exchange_date: string;
        description: string;
        host_user_id: string;
        draw_status: "open" | "drawn";
        drawn_at: string | null;
        member_count: number | string;
      }>(
        `
        SELECT
          g.id, g.name, g.invite_code, g.budget_cap, g.exchange_date,
          g.description, g.host_user_id, g.draw_status, g.drawn_at,
          (SELECT COUNT(*) FROM group_members gm2 WHERE gm2.group_id = g.id) AS member_count
        FROM groups g
        INNER JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = $2
        WHERE g.id = $1
        `,
        [groupId, userId]
      );

  if (!groupRow) return null;

  const isHost = isAdmin;

  const group: GroupSummary = {
    id: groupRow.id,
    name: groupRow.name,
    inviteCode: isAdmin ? groupRow.invite_code : "",
    budgetCap: groupRow.budget_cap,
    exchangeDate: groupRow.exchange_date,
    description: groupRow.description,
    hostUserId: groupRow.host_user_id,
    drawStatus: groupRow.draw_status,
    drawnAt: groupRow.drawn_at,
    memberCount: Number(groupRow.member_count),
  };

  // Run independent workspace reads concurrently (aggregated join eliminates N+1)
  const [memberRows, exclusionRows, myWishlistRows, userRow, outRow, inRow] =
    await Promise.all([
      db.query<{
        id: string;
        name: string;
        avatar_color: string;
        joined_at: string;
        wishlist_count: number | string;
      }>(
        `
        SELECT
          u.id, u.name, u.avatar_color, gm.joined_at,
          COALESCE(wc.cnt, 0) AS wishlist_count
        FROM group_members gm
        INNER JOIN users u ON u.id = gm.user_id
        LEFT JOIN (
          SELECT user_id, COUNT(*) AS cnt
          FROM wishlist_items
          WHERE group_id = $1
          GROUP BY user_id
        ) wc ON wc.user_id = gm.user_id
        WHERE gm.group_id = $1
        ORDER BY gm.joined_at ASC
        `,
        [groupId]
      ),
      isHost
        ? db.query<{
            id: string;
            user_a_id: string;
            user_a_name: string;
            user_b_id: string;
            user_b_name: string;
          }>(
            `
            SELECT
              e.id, e.user_a_id, ua.name AS user_a_name,
              e.user_b_id, ub.name AS user_b_name
            FROM exclusions e
            INNER JOIN users ua ON ua.id = e.user_a_id
            INNER JOIN users ub ON ub.id = e.user_b_id
            WHERE e.group_id = $1
            `,
            [groupId]
          )
        : Promise.resolve([]),
      db.query<WishlistRow>(
        `SELECT * FROM wishlist_items WHERE group_id = $1 AND user_id = $2 ORDER BY created_at DESC`,
        [groupId, userId]
      ),
      db.queryOne<{ bio_preferences: string }>(
        "SELECT bio_preferences FROM users WHERE id = $1",
        [userId]
      ),
      // 1) Outgoing assignment: ONLY where santa_user_id === userId
      db.queryOne<{
        assignment_id: string;
        revealed_at: string | null;
        gift_status: GiftStatus;
        recipient_id: string;
        name: string;
        email: string;
        avatar_color: string;
        bio_preferences: string;
      }>(
        `
        SELECT
          a.id AS assignment_id, a.revealed_at, a.gift_status,
          u.id AS recipient_id, u.name, u.email, u.avatar_color, u.bio_preferences
        FROM assignments a
        INNER JOIN users u ON u.id = a.recipient_user_id
        WHERE a.group_id = $1 AND a.santa_user_id = $2
        `,
        [groupId, userId]
      ),
      // 2) Incoming gift notice: STRICTLY anonymized (NO santa_user_id, NO name, NO email)
      db.queryOne<{ id: string; gift_status: GiftStatus }>(
        `SELECT id, gift_status FROM assignments WHERE group_id = $1 AND recipient_user_id = $2`,
        [groupId, userId]
      ),
    ]);

  const members: GroupMemberView[] = memberRows.map((m) => ({
    id: m.id,
    name: m.name,
    avatarColor: m.avatar_color,
    wishlistCount: Number(m.wishlist_count),
    isHost: m.id === group.hostUserId,
    joinedAt: m.joined_at,
  }));

  const exclusions: ExclusionRule[] = exclusionRows.map((e) => ({
    id: e.id,
    userAId: e.user_a_id,
    userAName: e.user_a_name,
    userBId: e.user_b_id,
    userBName: e.user_b_name,
  }));

  // NEVER include claimedBySanta so my own surprises stay secret
  const myWishlist = myWishlistRows.map((row) => mapWishlistRow(row, false));
  const myPreferences = parsePreferences(userRow?.bio_preferences);

  const [recWishlistRows, outElfRows, inMessages] = await Promise.all([
    outRow
      ? db.query<WishlistRow>(
          `SELECT * FROM wishlist_items WHERE group_id = $1 AND user_id = $2 ORDER BY
            CASE priority WHEN 'must' THEN 0 WHEN 'nice' THEN 1 ELSE 2 END, created_at DESC`,
          [groupId, outRow.recipient_id]
        )
      : Promise.resolve([] as WishlistRow[]),
    outRow
      ? db.query<{
          id: string;
          sender_role: "santa" | "giftee";
          body: string;
          created_at: string;
        }>(
          `SELECT id, sender_role, body, created_at FROM elf_messages WHERE assignment_id = $1 ORDER BY created_at ASC`,
          [outRow.assignment_id]
        )
      : Promise.resolve([]),
    inRow
      ? db.query<{
          id: string;
          sender_role: "santa" | "giftee";
          body: string;
          created_at: string;
        }>(
          `SELECT id, sender_role, body, created_at FROM elf_messages WHERE assignment_id = $1 ORDER BY created_at ASC`,
          [inRow.id]
        )
      : Promise.resolve([]),
  ]);

  const outgoingMatch: OutgoingMatchView | null = outRow
    ? {
        assignmentId: outRow.assignment_id,
        revealedAt: outRow.revealed_at,
        giftStatus: outRow.gift_status,
        recipient: {
          id: outRow.recipient_id,
          name: outRow.name,
          email: outRow.email,
          avatarColor: outRow.avatar_color,
          preferences: parsePreferences(outRow.bio_preferences),
        },
        wishlist: recWishlistRows.map((r) => mapWishlistRow(r, true)),
        elfMessages: outElfRows.map((m): ElfMessage => ({
          id: m.id,
          senderRole: m.sender_role,
          body: m.body,
          createdAt: m.created_at,
        })),
      }
    : null;

  const incomingGift: IncomingGiftView | null = inRow
    ? {
        giftStatus: inRow.gift_status,
        elfMessages: inMessages.map((m): ElfMessage => ({
          id: m.id,
          senderRole: m.sender_role,
          body: m.body,
          createdAt: m.created_at,
        })),
      }
    : null;

  return {
    group,
    members,
    exclusions,
    myWishlist,
    myPreferences,
    outgoingMatch,
    incomingGift,
  };
}

export async function getAdminOverview(
  adminUserId: string
): Promise<AdminOverviewData | null> {
  const db = await getDb();
  if (!(await isUserAdminById(db, adminUserId))) return null;

  const [userRows, membershipRows, circleRows] = await Promise.all([
    db.query<{
      id: string;
      name: string;
      email: string;
      avatar_color: string;
      role: string | null;
      bio_preferences: string;
      created_at: string;
      wishlist_count: number | string;
    }>(
      `
      SELECT
        u.id, u.name, u.email, u.avatar_color, u.role, u.bio_preferences, u.created_at,
        COALESCE(wc.cnt, 0) AS wishlist_count
      FROM users u
      LEFT JOIN (
        SELECT user_id, COUNT(*) AS cnt
        FROM wishlist_items
        GROUP BY user_id
      ) wc ON wc.user_id = u.id
      ORDER BY CASE WHEN u.role = 'admin' OR u.id = 'admin' THEN 0 ELSE 1 END, u.created_at DESC
      `
    ),
    db.query<{
      user_id: string;
      group_id: string;
      group_name: string;
    }>(
      `
      SELECT gm.user_id, gm.group_id, g.name AS group_name
      FROM group_members gm
      INNER JOIN groups g ON g.id = gm.group_id
      ORDER BY g.created_at DESC
      `
    ),
    db.query<{
      id: string;
      name: string;
      invite_code: string;
      budget_cap: string;
      exchange_date: string;
      description: string;
      host_user_id: string;
      host_name: string | null;
      draw_status: "open" | "drawn";
      drawn_at: string | null;
      member_count: number | string;
      ready_count: number | string;
    }>(
      `
      SELECT
        g.id, g.name, g.invite_code, g.budget_cap, g.exchange_date,
        g.description, g.host_user_id, host.name AS host_name,
        g.draw_status, g.drawn_at,
        COALESCE(mc.cnt, 0) AS member_count,
        COALESCE(rc.ready_cnt, 0) AS ready_count
      FROM groups g
      LEFT JOIN users host ON host.id = g.host_user_id
      LEFT JOIN (
        SELECT group_id, COUNT(*) AS cnt
        FROM group_members
        GROUP BY group_id
      ) mc ON mc.group_id = g.id
      LEFT JOIN (
        SELECT gm.group_id, COUNT(DISTINCT wi.user_id) AS ready_cnt
        FROM group_members gm
        INNER JOIN wishlist_items wi
          ON wi.group_id = gm.group_id AND wi.user_id = gm.user_id
        GROUP BY gm.group_id
      ) rc ON rc.group_id = g.id
      ORDER BY g.created_at DESC
      `
    ),
  ]);

  const userGroupsMap = new Map<string, Array<{ id: string; name: string }>>();
  for (const m of membershipRows) {
    const arr = userGroupsMap.get(m.user_id) ?? [];
    arr.push({ id: m.group_id, name: m.group_name });
    userGroupsMap.set(m.user_id, arr);
  }

  const users: AdminUserSummary[] = userRows.map((u) => {
    const memberships = userGroupsMap.get(u.id) ?? [];
    const prefs = parsePreferences(u.bio_preferences);
    const hasPreferences = Boolean(
      prefs.shirtSize ||
        prefs.shoeSize ||
        prefs.favoriteTreats ||
        prefs.allergies ||
        prefs.dislikes ||
        prefs.deliveryNote
    );
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      avatarColor: u.avatar_color,
      role: u.role === "admin" || u.id === "admin" ? "admin" : "member",
      createdAt: u.created_at,
      wishlistCount: Number(u.wishlist_count),
      groupIds: memberships.map((g) => g.id),
      groupNames: memberships.map((g) => g.name),
      hasPreferences,
    };
  });

  const circles: AdminCircleSummary[] = circleRows.map((c) => ({
    id: c.id,
    name: c.name,
    inviteCode: c.invite_code,
    budgetCap: c.budget_cap,
    exchangeDate: c.exchange_date,
    description: c.description,
    hostUserId: c.host_user_id,
    hostName: c.host_name ?? "Atelier Admin",
    drawStatus: c.draw_status,
    drawnAt: c.drawn_at,
    memberCount: Number(c.member_count),
    readyCount: Number(c.ready_count),
  }));

  return { users, circles };
}
