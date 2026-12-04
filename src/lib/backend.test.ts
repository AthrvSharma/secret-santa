import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

const tempDbDir = fs.mkdtempSync(path.join(os.tmpdir(), "santa-backend-test-"));
const tempDbPath = path.join(tempDbDir, "test.db");
process.env.SANTA_SQLITE_PATH = tempDbPath;
process.env.SANTA_SEED_DEMO = "false";

import { getDb, prepareSqlForSqlite } from "./db.ts";
import { generateSecretSantaAssignments } from "./assigner.ts";
import {
  getAdminOverview,
  getAvailableAdminCircles,
  getGroupWorkspace,
  getUserGroups,
} from "./queries.ts";
import { isGenericOrBlockedTitle, sanitizeExternalUrl } from "./link-preview.ts";
import {
  deriveReadableGiftTitle,
  EMPTY_PREFERENCES,
  isLikelyLogoOrIconUrl,
} from "./types.ts";
import bcrypt from "bcryptjs";

after(() => {
  try {
    fs.rmSync(tempDbDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup error
  }
});

test("prepareSqlForSqlite rewrites parameters only outside SQL string literals", () => {
  const sql =
    "INSERT INTO notes (a, b, c) VALUES ($1, 'literal $1 and ''$2''', $2) WHERE id = $1";
  const prepared = prepareSqlForSqlite(sql, ["first", "second"]);
  assert.equal(
    prepared.sql,
    "INSERT INTO notes (a, b, c) VALUES (?, 'literal $1 and ''$2''', ?) WHERE id = ?"
  );
  assert.deepEqual(prepared.params, ["first", "second", "first"]);
});

test("sanitizeExternalUrl blocks localhost, private ranges, cloud metadata, and unsafe schemes", () => {
  const blocked = [
    "http://localhost:3000",
    "http://127.0.0.1/admin",
    "http://169.254.169.254/latest/meta-data/",
    "http://10.0.0.42",
    "http://192.168.1.1",
    "http://172.16.5.9",
    "http://[::1]:8080",
    "http://[ff02::1]/",
    "http://[64:ff9b::1]/",
    "https://example.com:6379/",
    "https://example.com:5432/",
    "http://user:pass@example.com",
    "javascript:alert(1)",
    "file:///etc/passwd",
  ];
  for (const url of blocked) {
    assert.equal(sanitizeExternalUrl(url), null, `Expected blocked URL: ${url}`);
  }

  const clean = sanitizeExternalUrl("fellowproducts.com/products/carter");
  assert.equal(clean?.toString(), "https://fellowproducts.com/products/carter");
});

test("deriveReadableGiftTitle extracts clean product titles from URL paths", () => {
  assert.equal(
    deriveReadableGiftTitle("https://fellowproducts.com/products/carter-move-mug"),
    "Carter Move Mug"
  );
  assert.equal(
    deriveReadableGiftTitle("https://www.leuchtturm1917.us/notebook-classic.html"),
    "Notebook Classic"
  );
  assert.equal(
    deriveReadableGiftTitle(
      "https://www.flipkart.com/boat-rockerz-450-bluetooth-headset/p/itmf457212583804"
    ),
    "Boat Rockerz 450 Bluetooth Headset"
  );
  assert.equal(
    deriveReadableGiftTitle("https://www.amazon.in/Sony-WH-1000XM5/dp/B09XS7JWHH"),
    "Sony WH 1000XM5"
  );
  assert.equal(
    deriveReadableGiftTitle("https://www.zeptonow.com/pn/boat-rockerz-450/pvid/abc"),
    "Boat Rockerz 450"
  );
  assert.equal(
    deriveReadableGiftTitle("https://www.flipkart.com/search?q=wireless+headphones"),
    "Wireless Headphones"
  );
  assert.equal(
    deriveReadableGiftTitle(
      "https://www.zepto.com/pn/grand-theft-auto-vi/b3e1e443-3228-4346-ad85-9ec24fbe22b2"
    ),
    "Grand Theft Auto Vi"
  );
  assert.equal(
    deriveReadableGiftTitle("https://cdn.example.com/photos/espresso-tamper-kit.webp"),
    "Espresso Tamper Kit"
  );
});

test("isLikelyLogoOrIconUrl filters brand logos and favicons while allowing product photos", () => {
  assert.equal(
    isLikelyLogoOrIconUrl(
      "https://t2.gstatic.com/faviconV2?client=SOCIAL&url=https://zepto.com&size=128"
    ),
    true
  );
  assert.equal(
    isLikelyLogoOrIconUrl(
      "https://www.orbitkey.com/cdn/shop/files/Orbitkey_logo_orbitkey_black_1-01_1200x1200.png"
    ),
    true
  );
  assert.equal(
    isLikelyLogoOrIconUrl("https://www.zepto.com/apple-touch-icon.png"),
    true
  );
  assert.equal(
    isLikelyLogoOrIconUrl(
      "https://fellowproducts.com/cdn/shop/files/Web_PDP_CarterMoveMug-16oz_Sienna_2.png"
    ),
    false
  );
  assert.equal(
    isLikelyLogoOrIconUrl(
      "https://cdn.zeptonow.com/production/tr:w-400,ar-1-1/cms/product_variant/item-photo.webp"
    ),
    false
  );
});

test("isGenericOrBlockedTitle filters storefront homepage and bot-check titles", () => {
  assert.equal(
    isGenericOrBlockedTitle(
      "Buy Products Online at Best Price in India - All Categories | Flipkart.com",
      "flipkart.com"
    ),
    true
  );
  assert.equal(isGenericOrBlockedTitle("Robot Check", "amazon.in"), true);
  assert.equal(isGenericOrBlockedTitle("Flipkart.com", "flipkart.com"), true);
  assert.equal(isGenericOrBlockedTitle("www.zeptonow.com", "zepto.com"), true);
  assert.equal(isGenericOrBlockedTitle("Site Maintenance", "myntra.com"), true);
  assert.equal(
    isGenericOrBlockedTitle("Carter Move Mug | Fellow Official Store", "fellowproducts.com"),
    false
  );
});

test("seeded admin account authenticates with admin1 and has host access", async () => {
  const adminDbDir = fs.mkdtempSync(path.join(os.tmpdir(), "santa-admin-test-"));
  const adminDbPath = path.join(adminDbDir, "admin-test.db");
  try {
    const prevPath = process.env.SANTA_SQLITE_PATH;
    const prevSeed = process.env.SANTA_SEED_DEMO;
    process.env.SANTA_SQLITE_PATH = adminDbPath;
    process.env.SANTA_SEED_DEMO = "true";
    // Reset module cache globals cleanly for isolated DB verification
    global.__santaSqliteConn = undefined;
    global.__santaInitPromise = undefined;

    const adminDb = await getDb();
    const row = await adminDb.queryOne<{ id: string; password_hash: string }>(
      "SELECT id, password_hash FROM users WHERE LOWER(id) = $1",
      ["admin"]
    );
    assert.ok(row);
    assert.equal(await bcrypt.compare("admin1", row.password_hash), true);

    const groupRow = await adminDb.queryOne<{ host_user_id: string }>(
      "SELECT host_user_id FROM groups WHERE id = $1",
      ["demo-group-atelier"]
    );
    assert.equal(groupRow?.host_user_id, "admin");

    process.env.SANTA_SQLITE_PATH = prevPath;
    process.env.SANTA_SEED_DEMO = prevSeed;
    global.__santaSqliteConn = undefined;
    global.__santaInitPromise = undefined;
  } finally {
    fs.rmSync(adminDbDir, { recursive: true, force: true });
  }
});

test("120 concurrent users join, run batched transactional draw, and enforce strict one-way anonymity", async () => {
  const db = await getDb();
  const ping = await db.ping();
  assert.equal(ping.ok, true);

  const now = new Date().toISOString();
  const groupId = "stress-circle-120";
  const hostId = "user-0";

  const userIds: string[] = [];
  for (let i = 0; i < 120; i++) {
    const uid = `user-${i}`;
    userIds.push(uid);
    await db.execute(
      `INSERT INTO users (id, name, email, password_hash, avatar_color, bio_preferences, token_version, role, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, 1, $7, $8)`,
      [
        uid,
        `Player ${i}`,
        `player${i}@circle.test`,
        "hash-stub",
        "#e11d48",
        JSON.stringify({ ...EMPTY_PREFERENCES, shirtSize: "M" }),
        i === 0 ? "admin" : "member",
        now,
      ]
    );
  }

  await db.execute(
    `INSERT INTO groups (id, name, invite_code, budget_cap, exchange_date, description, host_user_id, draw_status, created_at)
     VALUES ($1, $2, $3, '$50', '2026-12-24', 'Stress test', $4, 'open', $5)`,
    [groupId, "120 Player Gala", "GALA120", hostId, now]
  );

  // Concurrent transactional joins across all 120 users simultaneously
  await Promise.all(
    userIds.map((uid) =>
      db.transaction(async (tx) => {
        await tx.execute(
          `INSERT INTO group_members (id, group_id, user_id, joined_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (group_id, user_id) DO NOTHING`,
          [crypto.randomUUID(), groupId, uid, now]
        );
      })
    )
  );

  // Add wishlist items & an exclusion pair
  await db.execute(
    `INSERT INTO wishlist_items (id, group_id, user_id, title, priority, claimed_by_santa, created_at)
     VALUES ($1, $2, $3, 'Espresso Grinder', 'must', 1, $4)`,
    ["wish-host-secret", groupId, hostId, now]
  );

  await db.execute(
    `INSERT INTO exclusions (id, group_id, user_a_id, user_b_id, bidirectional)
     VALUES ($1, $2, $3, $4, 1)`,
    ["ex-0-1", groupId, "user-0", "user-1"]
  );

  // Transactional batched draw
  const t0 = performance.now();
  await db.transaction(async (tx) => {
    const pairs = generateSecretSantaAssignments(userIds, [
      { userAId: "user-0", userBId: "user-1", bidirectional: true },
    ]);
    for (let i = 0; i < pairs.length; i += 100) {
      const chunk = pairs.slice(i, i + 100);
      const params: unknown[] = [];
      const placeholders = chunk.map((pair, idx) => {
        const offset = idx * 4;
        params.push(
          crypto.randomUUID(),
          groupId,
          pair.santaUserId,
          pair.recipientUserId
        );
        return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4})`;
      });
      await tx.execute(
        `INSERT INTO assignments (id, group_id, santa_user_id, recipient_user_id)
         VALUES ${placeholders.join(", ")}`,
        params
      );
    }
    await tx.execute(
      "UPDATE groups SET draw_status = 'drawn', drawn_at = $1 WHERE id = $2",
      [now, groupId]
    );
  });
  const drawElapsedMs = performance.now() - t0;
  assert.ok(drawElapsedMs < 500, `Expected 120-user draw < 500ms, got ${drawElapsedMs}ms`);

  // Verify host workspace: loads cleanly, sees all 120 members, inviteCode, and exclusions
  const hostGroups = await getUserGroups(hostId);
  assert.equal(hostGroups.length, 1);
  assert.equal(hostGroups[0].memberCount, 120);
  assert.equal(hostGroups[0].inviteCode, "GALA120");

  const ws = await getGroupWorkspace(groupId, hostId);
  assert.ok(ws);
  assert.equal(ws.members.length, 120);
  assert.equal(ws.exclusions.length, 1);
  assert.equal(ws.group.inviteCode, "GALA120");
  assert.ok(ws.outgoingMatch);
  assert.notEqual(ws.outgoingMatch.recipient.id, hostId);
  assert.notEqual(ws.outgoingMatch.recipient.id, "user-1");

  // Strict one-way secrecy check on owner's wishlist (`claimedBySanta` omitted)
  assert.equal(ws.myWishlist.length, 1);
  assert.equal("claimedBySanta" in ws.myWishlist[0], false);

  // Strict one-way secrecy check on incomingGift (only giftStatus + elfMessages)
  assert.ok(ws.incomingGift);
  assert.deepEqual(Object.keys(ws.incomingGift).sort(), [
    "elfMessages",
    "giftStatus",
  ]);

  // Verify non-host participant CANNOT see host exclusions or inviteCode
  const memberGroups = await getUserGroups("user-1");
  assert.equal(memberGroups.length, 1);
  assert.equal(memberGroups[0].inviteCode, "");

  const memberWs = await getGroupWorkspace(groupId, "user-1");
  assert.ok(memberWs);
  assert.equal(memberWs.exclusions.length, 0);
  assert.equal(memberWs.group.inviteCode, "");

  // Admin overview & open Admin circle discovery for newly registered accounts
  const deniedOverview = await getAdminOverview("user-1");
  assert.equal(deniedOverview, null);

  const adminOverview = await getAdminOverview(hostId);
  assert.ok(adminOverview);
  assert.ok(adminOverview.users.length >= 120);
  assert.equal(adminOverview.circles.length, 1);

  await db.execute(
    `INSERT INTO users (id, name, email, password_hash, avatar_color, bio_preferences, token_version, role, created_at)
     VALUES ('outsider-user', 'Outsider', 'outsider@circle.test', 'hash-stub', '#10b981', '{}', 1, 'member', $1)`,
    [now]
  );
  await db.execute(
    `INSERT INTO groups (id, name, invite_code, budget_cap, exchange_date, description, host_user_id, draw_status, created_at)
     VALUES ('open-admin-circle', 'Open Admin Circle', 'OPENADM1', $1, '2026-12-24', 'Open to new signups', $1, 'open', $2)`,
    [hostId, now]
  );

  const available = await getAvailableAdminCircles("outsider-user");
  assert.equal(available.length, 1);
  assert.equal(available[0].id, "open-admin-circle");
  assert.equal(available[0].inviteCode, "");
});
