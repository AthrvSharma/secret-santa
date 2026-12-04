import crypto from "node:crypto";

export interface ExclusionPair {
  userAId: string;
  userBId: string;
  bidirectional?: boolean;
}

export interface AssignmentPair {
  santaUserId: string;
  recipientUserId: string;
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Generates a valid randomized Secret Santa derangement using polynomial-time
 * bipartite augmenting-path matching + randomized edge-swap mixing.
 * Handles 100-1,000+ participants with exclusions reliably in a few milliseconds
 * without exponential backtracking stalls.
 */
export function generateSecretSantaAssignments(
  participantIds: string[],
  exclusions: ExclusionPair[] = []
): AssignmentPair[] {
  const uniqueIds = Array.from(new Set(participantIds));
  const n = uniqueIds.length;

  if (n < 2) {
    throw new Error(
      "At least 2 participants are required to run a Secret Santa draw."
    );
  }

  const indexById = new Map<string, number>();
  uniqueIds.forEach((id, i) => indexById.set(id, i));

  // Forbidden adjacency sets indexed 0..n-1
  const forbidden: Set<number>[] = Array.from(
    { length: n },
    (_, i) => new Set<number>([i])
  );

  for (const rule of exclusions) {
    const a = indexById.get(rule.userAId);
    const b = indexById.get(rule.userBId);
    if (a === undefined || b === undefined) continue;
    forbidden[a].add(b);
    if (rule.bidirectional !== false) {
      forbidden[b].add(a);
    }
  }

  // Build randomized candidate adjacency lists & verify degree preconditions
  const adj: number[][] = Array.from({ length: n }, () => []);
  const inDegree = new Int32Array(n);

  for (let s = 0; s < n; s++) {
    const blocked = forbidden[s];
    const allowed: number[] = [];
    for (let r = 0; r < n; r++) {
      if (!blocked.has(r)) {
        allowed.push(r);
        inDegree[r]++;
      }
    }
    if (allowed.length === 0) {
      throw new Error(
        "Current exclusion rules leave a participant with zero eligible recipients."
      );
    }
    adj[s] = shuffleInPlace(allowed);
  }

  for (let r = 0; r < n; r++) {
    if (inDegree[r] === 0) {
      throw new Error(
        "Current exclusion rules leave a participant with zero possible Santas."
      );
    }
  }

  // Randomize Santa order with minimum-remaining-values (fewest allowed first)
  const orderedSantas = shuffleInPlace(
    Array.from({ length: n }, (_, i) => i)
  ).sort((a, b) => adj[a].length - adj[b].length);

  const matchOfSanta = new Int32Array(n).fill(-1);
  const matchOfRecipient = new Int32Array(n).fill(-1);

  // Fast greedy initial pass (assigns ~95-100% in linear time)
  for (const s of orderedSantas) {
    for (const r of adj[s]) {
      if (matchOfRecipient[r] === -1) {
        matchOfSanta[s] = r;
        matchOfRecipient[r] = s;
        break;
      }
    }
  }

  // Iterative BFS augmenting-path repair for any remaining unmatched Santas (O(V * E))
  const parentRecipient = new Int32Array(n);
  const prevSantaForRecipient = new Int32Array(n);
  const seenRecipient = new Int32Array(n);
  const queue = new Int32Array(n);
  let stamp = 0;

  for (const startSanta of orderedSantas) {
    if (matchOfSanta[startSanta] !== -1) continue;

    stamp++;
    let head = 0;
    let tail = 0;
    queue[tail++] = startSanta;
    let augmentingEndRecipient = -1;

    while (head < tail && augmentingEndRecipient === -1) {
      const s = queue[head++];
      for (const r of adj[s]) {
        if (seenRecipient[r] === stamp) continue;
        seenRecipient[r] = stamp;
        prevSantaForRecipient[r] = s;

        const nextSanta = matchOfRecipient[r];
        if (nextSanta === -1) {
          augmentingEndRecipient = r;
          break;
        }
        parentRecipient[nextSanta] = r;
        queue[tail++] = nextSanta;
      }
    }

    if (augmentingEndRecipient === -1) {
      throw new Error(
        "Unable to find a valid Secret Santa assignment with these exclusion rules. Try removing a restriction."
      );
    }

    // Augment along path back to startSanta
    let currR = augmentingEndRecipient;
    while (currR !== -1) {
      const s = prevSantaForRecipient[currR];
      const displacedR = matchOfSanta[s];
      matchOfSanta[s] = currR;
      matchOfRecipient[currR] = s;
      if (s === startSanta) break;
      currR = displacedR;
    }
  }

  // Cycle-mixing 2-opt swaps across valid edges for uniform random entropy even at 100+ users
  const swaps = Math.min(n * 4, 2000);
  for (let k = 0; k < swaps; k++) {
    const s1 = crypto.randomInt(0, n);
    const s2 = crypto.randomInt(0, n);
    if (s1 === s2) continue;
    const r1 = matchOfSanta[s1];
    const r2 = matchOfSanta[s2];
    if (!forbidden[s1].has(r2) && !forbidden[s2].has(r1)) {
      matchOfSanta[s1] = r2;
      matchOfSanta[s2] = r1;
    }
  }

  return uniqueIds.map((santaUserId, i) => ({
    santaUserId,
    recipientUserId: uniqueIds[matchOfSanta[i]],
  }));
}
