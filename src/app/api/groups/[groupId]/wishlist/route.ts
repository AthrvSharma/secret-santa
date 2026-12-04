import crypto from "node:crypto";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { fetchLinkPreview, validateDirectImageUrl } from "@/lib/link-preview";
import { isLikelyLogoOrIconUrl, PriorityLevel } from "@/lib/types";
import {
  checkRateLimit,
  noStoreJson,
  parseJsonBody,
  rateLimitResponse,
  verifySameOrigin,
} from "@/lib/security";

const MAX_WISHLIST_ITEMS_PER_USER = 40;

export async function POST(
  req: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  if (!verifySameOrigin(req)) {
    return noStoreJson({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return noStoreJson({ error: "Unauthorized" }, { status: 401 });
  }

  const limit = checkRateLimit(`wishlist:${user.id}`, 40, 60_000);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSec);
  }

  const parsed = await parseJsonBody<{
    title?: string;
    productUrl?: string;
    imageUrl?: string;
    priceText?: string;
    notes?: string;
    priority?: PriorityLevel;
  }>(req);
  if (!parsed.ok) return parsed.error;

  const { groupId } = await context.params;
  const db = await getDb();

  const member = await db.queryOne<{ id: string }>(
    "SELECT id FROM group_members WHERE group_id = $1 AND user_id = $2",
    [groupId, user.id]
  );
  if (!member) {
    return noStoreJson({ error: "Not a member" }, { status: 403 });
  }

  const countRow = await db.queryOne<{ cnt: number | string }>(
    "SELECT COUNT(*) AS cnt FROM wishlist_items WHERE group_id = $1 AND user_id = $2",
    [groupId, user.id]
  );
  if (Number(countRow?.cnt ?? 0) >= MAX_WISHLIST_ITEMS_PER_USER) {
    return noStoreJson(
      { error: `Maximum ${MAX_WISHLIST_ITEMS_PER_USER} wishlist items allowed per circle.` },
      { status: 409 }
    );
  }

  try {
    const body = parsed.data;
    const rawUrl = (body.productUrl ?? "").trim();
    let previewTitle: string | null = null;
    let previewImage: string | null = null;
    let previewDomain: string | null = null;
    let normalizedUrl: string | null = null;

    if (rawUrl) {
      const preview = await fetchLinkPreview(rawUrl);
      if (!preview.valid) {
        return noStoreJson(
          { error: "Product URL must be a valid http/https web address." },
          { status: 400 }
        );
      }
      normalizedUrl = preview.normalizedUrl;
      previewTitle = preview.title;
      previewImage =
        preview.image && !isLikelyLogoOrIconUrl(preview.image)
          ? preview.image
          : null;
      previewDomain = preview.domain;
    }

    const customImageRaw = (body.imageUrl ?? "").trim();
    if (customImageRaw) {
      const validatedImg = await validateDirectImageUrl(customImageRaw);
      if (!validatedImg) {
        return noStoreJson(
          {
            error:
              "Product image URL must be a valid public http/https image link.",
          },
          { status: 400 }
        );
      }
      previewImage = validatedImg;
      if (!previewDomain) {
        try {
          previewDomain = new URL(validatedImg).hostname.replace(/^www\./i, "");
        } catch {
          // ignore
        }
      }
    }

    const title = (body.title ?? "").trim() || previewTitle || "";
    if (title.length < 2) {
      return noStoreJson(
        { error: "Please provide a gift title or a valid product URL." },
        { status: 400 }
      );
    }

    const priority: PriorityLevel =
      body.priority === "must" || body.priority === "dream"
        ? body.priority
        : "nice";

    const id = crypto.randomUUID();
    await db.execute(
      `INSERT INTO wishlist_items
        (id, group_id, user_id, title, product_url, preview_title, preview_image, preview_domain, price_text, notes, priority, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        id,
        groupId,
        user.id,
        title.slice(0, 140),
        normalizedUrl,
        previewTitle,
        previewImage,
        previewDomain,
        (body.priceText ?? "").trim().slice(0, 30) || null,
        (body.notes ?? "").trim().slice(0, 280) || null,
        priority,
        new Date().toISOString(),
      ]
    );

    return noStoreJson({ ok: true, id });
  } catch (err) {
    console.error("Wishlist POST error:", err);
    return noStoreJson(
      { error: "Could not add wishlist item." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  if (!verifySameOrigin(req)) {
    return noStoreJson({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return noStoreJson({ error: "Unauthorized" }, { status: 401 });
  }

  const limit = checkRateLimit(`wishlist-del:${user.id}`, 40, 60_000);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSec);
  }

  const { groupId } = await context.params;
  const { searchParams } = new URL(req.url);
  const itemId = searchParams.get("itemId");
  if (!itemId) {
    return noStoreJson({ error: "Missing itemId" }, { status: 400 });
  }

  const db = await getDb();
  const res = await db.execute(
    "DELETE FROM wishlist_items WHERE id = $1 AND group_id = $2 AND user_id = $3",
    [itemId, groupId, user.id]
  );

  if (res.rowCount === 0) {
    return noStoreJson({ error: "Item not found" }, { status: 404 });
  }

  return noStoreJson({ ok: true });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ groupId: string }> }
) {
  if (!verifySameOrigin(req)) {
    return noStoreJson({ error: "Cross-origin request blocked." }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return noStoreJson({ error: "Unauthorized" }, { status: 401 });
  }

  const limit = checkRateLimit(`wishlist-patch:${user.id}`, 60, 60_000);
  if (!limit.allowed) {
    return rateLimitResponse(limit.retryAfterSec);
  }

  const parsed = await parseJsonBody<{
    itemId?: string;
    claimedBySanta?: boolean;
    priority?: PriorityLevel;
    imageUrl?: string | null;
  }>(req, 8 * 1024);
  if (!parsed.ok) return parsed.error;

  const { groupId } = await context.params;
  const body = parsed.data;

  if (!body.itemId) {
    return noStoreJson({ error: "Missing itemId" }, { status: 400 });
  }

  const db = await getDb();

  if (body.imageUrl !== undefined) {
    let nextImage: string | null = null;
    const rawImg = (body.imageUrl ?? "").trim();
    if (rawImg) {
      const validated = await validateDirectImageUrl(rawImg);
      if (!validated) {
        return noStoreJson(
          {
            error:
              "Product image URL must be a valid public http/https image link.",
          },
          { status: 400 }
        );
      }
      nextImage = validated;
    }
    const res = await db.execute(
      "UPDATE wishlist_items SET preview_image = $1 WHERE id = $2 AND group_id = $3 AND user_id = $4",
      [nextImage, body.itemId, groupId, user.id]
    );
    if (res.rowCount === 0) {
      return noStoreJson({ error: "Item not found" }, { status: 404 });
    }
    return noStoreJson({ ok: true, previewImage: nextImage });
  }

  if (body.priority) {
    const validPriority: PriorityLevel =
      body.priority === "must" || body.priority === "dream"
        ? body.priority
        : "nice";
    const res = await db.execute(
      "UPDATE wishlist_items SET priority = $1 WHERE id = $2 AND group_id = $3 AND user_id = $4",
      [validPriority, body.itemId, groupId, user.id]
    );

    if (res.rowCount === 0) {
      return noStoreJson({ error: "Item not found" }, { status: 404 });
    }
    return noStoreJson({ ok: true });
  }

  const assignment = await db.queryOne<{ recipient_user_id: string }>(
    `SELECT a.recipient_user_id
     FROM assignments a
     INNER JOIN wishlist_items wi ON wi.user_id = a.recipient_user_id AND wi.group_id = a.group_id
     WHERE a.group_id = $1 AND a.santa_user_id = $2 AND wi.id = $3`,
    [groupId, user.id, body.itemId]
  );

  if (!assignment) {
    return noStoreJson(
      { error: "Only the assigned Secret Santa can mark this item claimed." },
      { status: 403 }
    );
  }

  await db.execute(
    "UPDATE wishlist_items SET claimed_by_santa = $1 WHERE id = $2 AND group_id = $3",
    [body.claimedBySanta ? 1 : 0, body.itemId, groupId]
  );

  return noStoreJson({ ok: true });
}
