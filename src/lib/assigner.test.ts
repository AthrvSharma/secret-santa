import test from "node:test";
import assert from "node:assert/strict";
import { generateSecretSantaAssignments } from "./assigner.ts";

test("generates a valid derangement for 5 participants", () => {
  const ids = ["u1", "u2", "u3", "u4", "u5"];
  const pairs = generateSecretSantaAssignments(ids);

  assert.equal(pairs.length, 5);
  const santas = new Set(pairs.map((p) => p.santaUserId));
  const recipients = new Set(pairs.map((p) => p.recipientUserId));
  assert.equal(santas.size, 5);
  assert.equal(recipients.size, 5);

  for (const pair of pairs) {
    assert.notEqual(pair.santaUserId, pair.recipientUserId);
  }
});

test("respects bidirectional exclusion pairs", () => {
  const ids = ["alice", "bob", "carol", "dave"];
  const exclusions = [{ userAId: "alice", userBId: "bob", bidirectional: true }];

  for (let i = 0; i < 30; i++) {
    const pairs = generateSecretSantaAssignments(ids, exclusions);
    for (const p of pairs) {
      if (p.santaUserId === "alice") assert.notEqual(p.recipientUserId, "bob");
      if (p.santaUserId === "bob") assert.notEqual(p.recipientUserId, "alice");
    }
  }
});

test("throws clear error for fewer than 2 participants", () => {
  assert.throws(
    () => generateSecretSantaAssignments(["only-one"]),
    /At least 2 participants/
  );
});

test("throws clear error when exclusions make draw impossible", () => {
  assert.throws(
    () =>
      generateSecretSantaAssignments(
        ["a", "b"],
        [{ userAId: "a", userBId: "b", bidirectional: true }]
      ),
    /zero eligible recipients/
  );
});

test("detects Hall-style impossible cut where each node still has degree >= 1", () => {
  // Complete exclusion between {a,b} and {c}: {a,b} can only give to each other, Wait:
  // If a <-> c excluded and b <-> c excluded in 3-node circle:
  // c has ZERO allowed recipients -> immediate degree-0; test 4-node bottleneck instead:
  // u1 and u2 excluded from u3 and u4? No, {u1, u2} both only allowed -> {u3}:
  // Make u1 & u2 excluded from u1,u2,u4 (each only allowed u3 -> size 2 into size 1 Hall violation!)
  assert.throws(
    () =>
      generateSecretSantaAssignments(
        ["u1", "u2", "u3", "u4"],
        [
          { userAId: "u1", userBId: "u2", bidirectional: false },
          { userAId: "u1", userBId: "u4", bidirectional: false },
          { userAId: "u2", userBId: "u1", bidirectional: false },
          { userAId: "u2", userBId: "u4", bidirectional: false },
        ]
      ),
    /Unable to find a valid Secret Santa assignment/
  );
});

test("solves 250-user circle with 60 couple/team exclusions in under 50ms", () => {
  const n = 250;
  const ids = Array.from({ length: n }, (_, i) => `user-${i}`);
  const exclusions = [];
  for (let i = 0; i < 120; i += 2) {
    exclusions.push({
      userAId: ids[i],
      userBId: ids[i + 1],
      bidirectional: true,
    });
  }

  const t0 = performance.now();
  const pairs = generateSecretSantaAssignments(ids, exclusions);
  const elapsedMs = performance.now() - t0;

  assert.equal(pairs.length, n);
  assert.equal(new Set(pairs.map((p) => p.santaUserId)).size, n);
  assert.equal(new Set(pairs.map((p) => p.recipientUserId)).size, n);
  assert.ok(elapsedMs < 50, `Expected < 50ms, took ${elapsedMs.toFixed(2)}ms`);

  const excludedSet = new Set(
    exclusions.flatMap((e) => [
      `${e.userAId}->${e.userBId}`,
      `${e.userBId}->${e.userAId}`,
    ])
  );
  for (const p of pairs) {
    assert.notEqual(p.santaUserId, p.recipientUserId);
    assert.equal(excludedSet.has(`${p.santaUserId}->${p.recipientUserId}`), false);
  }
});
