#!/usr/bin/env node
"use strict";

/*
 * Norse Pig — digital table engine tests
 *
 * Run with:  node tests/game.test.js
 * No dependencies. Exits non-zero if anything fails.
 */

const P = require("../poker.js");
const G = require("../game.js");

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`  ✗ ${name}\n    ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message || "expected condition to hold");
  }
}

function assertEqual(actual, expected, label) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) {
    throw new Error(`${label || "value"}: expected ${b}, got ${a}`);
  }
}

function assertThrows(fn, label) {
  let threw = false;
  try {
    fn();
  } catch (error) {
    threw = true;
  }
  assert(threw, label || "expected the call to throw");
}

// Deterministic RNG so failures are reproducible.
function seeded(seed) {
  let a = seed >>> 0;
  return function random() {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Parse a compact hand such as "As Kh 10d 4c 2s" for rigged-deal tests.
const SUIT_MAP = { s: "\u2660", h: "\u2665", d: "\u2666", c: "\u2663" };
const SUIT_NAMES = { "\u2660": "spades", "\u2665": "hearts", "\u2666": "diamonds", "\u2663": "clubs" };
const VALUE_MAP = {
  2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, J: 11, Q: 12, K: 13, A: 14
};

function hand(text) {
  return text.trim().split(/\s+/).map((token) => {
    const suit = SUIT_MAP[token.slice(-1)];
    let rank = token.slice(0, -1);
    if (rank === "T") rank = "10";
    return {
      rank,
      value: VALUE_MAP[rank],
      suit,
      suitName: SUIT_NAMES[suit],
      red: suit === "\u2665" || suit === "\u2666"
    };
  });
}

// Temporarily replace the deal so a test can force an exact tie.
function withRiggedDeal(hands, fn) {
  const original = P.dealHands;
  P.dealHands = () => hands.map((cards) => cards.map((card) => ({ ...card })));
  try {
    return fn();
  } finally {
    P.dealHands = original;
  }
}

// A duel deals from one shuffled deck: the challenger's five, the defender's
// five, then the tie-break cards in alternating order.
function withRiggedDeck(tokens, fn) {
  const original = P.shuffle;
  const deck = tokens.map((token) => hand(token)[0]);
  P.shuffle = () => deck.map((card) => ({ ...card }));
  try {
    return fn();
  } finally {
    P.shuffle = original;
  }
}

function giftIds(state) {
  return state.players.map((player) => (player.gift ? player.gift.id : null)).sort();
}

function rankPermutation(state) {
  return state.players.map((player) => player.rank).sort((a, b) => a - b);
}

/* -------------------------------------------------------------------------
   Setup
------------------------------------------------------------------------- */
console.log("\nSetup");

test("rejects fewer than three players", () => {
  assertThrows(() => G.createGame({ names: ["A", "B"] }));
});

test("rejects more than ten players", () => {
  const names = Array.from({ length: 11 }, (_, i) => `P${i}`);
  assertThrows(() => G.createGame({ names }));
});

test("accepts three to ten players and starts in setup", () => {
  [3, 7, 10].forEach((count) => {
    const names = Array.from({ length: count }, (_, i) => `P${i + 1}`);
    const state = G.createGame({ names });
    assertEqual(state.players.length, count, "player count");
    assertEqual(state.phase, "setup");
  });
});

test("falls back to Player N for blank names", () => {
  const state = G.createGame({ names: ["", "  ", "Renee"] });
  assertEqual(state.players.map((p) => p.name), ["Player 1", "Player 2", "Renee"]);
});

/* -------------------------------------------------------------------------
   The Draw
------------------------------------------------------------------------- */
console.log("\nThe Draw");

test("deals five cards to everyone and assigns a full rank order", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol", "Mike"] });
  G.startDraw(state, seeded(1));

  assertEqual(state.phase, "draw");
  state.players.forEach((player) => {
    assertEqual(player.hand.length, 5, `${player.name} hand size`);
    assert(player.handName.length > 0, `${player.name} hand name`);
  });
  assertEqual(rankPermutation(state), [1, 2, 3, 4, 5], "ranks are 1..N");
});

test("every seat is stronger than the seat below it", () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol", "Mike", "Kristina"] });
    G.startDraw(state, seeded(seed));
    const order = G.rankOrder(state);
    for (let i = 0; i < order.length - 1; i += 1) {
      assert(
        P.compareHands(order[i].handResult, order[i + 1].handResult) < 0,
        `seed ${seed}: seat ${i + 1} should beat seat ${i + 2}`
      );
    }
  }
});

test("a tied hand is settled by a card draw, not by re-ranking the table", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol", "Mike"] });

  // Two identical top hands, then three clearly weaker ones.
  const rigged = [
    hand("As Ah 9d 9c Ks"),
    hand("Ad Ac 9s 9h Kh"),
    hand("Qs Qh Jd Jc 3s"),
    hand("10s 10h 8d 7c 2s"),
    hand("5s 4h 3d 2c 7s")
  ];

  withRiggedDeal(rigged, () => G.startDraw(state, seeded(1)));

  assertEqual(state.tiebreakUsed, true, "tiebreak flag");
  assertEqual(rankPermutation(state), [1, 2, 3, 4, 5], "ranks stay a full permutation");

  const order = G.rankOrder(state);
  assertEqual([order[0].name, order[1].name].sort(), ["Erik", "Renee"], "the tied pair takes the top two seats");
  assert(order[0].tiebreak.length > 0, "the top seat drew a tie-break card");
  assert(order[1].tiebreak.length > 0, "the second seat drew a tie-break card");
  assertEqual(order[2].name, "Germund", "everyone else keeps their original place");
  assertEqual(order[2].tiebreak.length, 0, "no tie-break card for a clear seat");
});

/* -------------------------------------------------------------------------
   Gifts
------------------------------------------------------------------------- */
console.log("\nGifts");

test("gifts are assigned in pick order with sensible defaults", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol"] });
  G.startDraw(state, seeded(3));
  G.assignGifts(state, ["socks"]);

  assertEqual(state.phase, "raid");
  const order = G.rankOrder(state);
  assertEqual(order[0].gift.label, "socks");
  assertEqual(order[1].gift.label, "Gift 2");
  assertEqual(order[2].gift.label, "Gift 3");
  assertEqual(order[3].gift.label, "Gift 4");
  assertEqual(order[0].gift.id, "gift-1");
});

test("the highest active seat acts first", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol"] });
  G.startDraw(state, seeded(4));
  G.assignGifts(state, []);
  assertEqual(G.playerById(state, state.actorId).rank, 1);
});

/* -------------------------------------------------------------------------
   Legal targets
------------------------------------------------------------------------- */
console.log("\nLegal targets");

test("only lower, active seats are legal targets", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol", "Mike"] });
  G.startDraw(state, seeded(6));
  G.assignGifts(state, []);

  const actor = G.nextActor(state);
  const targets = G.legalTargets(state, actor.id);
  targets.forEach((target) => {
    assert(target.active, "target must be active");
    assert(target.rank > actor.rank, "target must sit lower");
  });
  assertEqual(targets.length, 4, "the Ace can challenge four players");
});

test("the lowest active seat has no legal target", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund"] });
  G.startDraw(state, seeded(7));
  G.assignGifts(state, []);
  const lowest = G.rankOrder(state).filter((player) => player.active).slice(-1)[0];
  assertEqual(G.legalTargets(state, lowest.id).length, 0);
});

test("retired players drop out of the target list", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol", "Mike"] });
  G.startDraw(state, seeded(8));
  G.assignGifts(state, []);
  const actor = G.nextActor(state);
  const victim = G.legalTargets(state, actor.id).slice(-1)[0];
  victim.active = false;
  victim.retired = true;
  const targets = G.legalTargets(state, actor.id);
  assert(!targets.some((player) => player.id === victim.id), "retired player should not be targetable");
});

/* -------------------------------------------------------------------------
   Passing
------------------------------------------------------------------------- */
console.log("\nPassing");

test("passing retires the player and moves to the next seat", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol", "Mike"] });
  G.startDraw(state, seeded(10));
  G.assignGifts(state, []);
  const actor = G.nextActor(state);
  const gift = actor.gift.label;

  G.pass(state, actor.id);

  assertEqual(actor.active, false);
  assertEqual(actor.retired, true);
  assertEqual(actor.gift.label, gift, "retiring keeps the gift");
  assertEqual(G.nextActor(state).rank, 2, "the King acts next");
  assertEqual(state.phase, "raid");
});

test("the game ends when one active player remains", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund"] });
  G.startDraw(state, seeded(11));
  G.assignGifts(state, []);

  G.pass(state, state.actorId);
  G.pass(state, state.actorId);

  assertEqual(state.phase, "end");
  assertEqual(state.winnerId, state.players.filter((p) => p.active)[0].id);
  assertEqual(state.log[state.log.length - 1].tone, "end");
});

test("passing out of turn is rejected", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund"] });
  G.startDraw(state, seeded(12));
  G.assignGifts(state, []);
  const notActor = G.rankOrder(state).find((player) => player.id !== state.actorId);
  assertThrows(() => G.pass(state, notActor.id), "expected an out-of-turn error");
});

const WEAK_HAND = "2s 3h 4d 5c 7s";
const STRONG_HAND = "As Ah Ad Kc Ks";

/* -------------------------------------------------------------------------
   Challenges
------------------------------------------------------------------------- */
console.log("\nChallenges");

test("a challenge applies the correct outcome in both directions", () => {
  const seen = { win: false, lose: false };

  for (let seed = 1; seed <= 60; seed += 1) {
    const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol", "Mike"] });
    G.startDraw(state, seeded(seed));
    G.assignGifts(state, []);

    const actor = G.nextActor(state);
    const target = G.legalTargets(state, actor.id).slice(-1)[0];

    const before = {
      actorRank: actor.rank,
      targetRank: target.rank,
      actorGift: actor.gift.id,
      targetGift: target.gift.id,
      active: state.players.filter((p) => p.active).length
    };

    const result = G.challenge(state, actor.id, target.id, seeded(seed * 31));
    const afterActive = state.players.filter((p) => p.active).length;

    if (result.challengerWins) {
      seen.win = true;
      assertEqual(actor.active, false, "winning challenger retires");
      assertEqual(actor.rank, before.actorRank, "ranks do not change on a win");
      assertEqual(target.rank, before.targetRank, "ranks do not change on a win");
      assertEqual(actor.gift.id, before.targetGift, "challenger takes the target's gift");
      assertEqual(target.gift.id, before.actorGift, "target takes the challenger's gift");
      assertEqual(afterActive, before.active - 1, "one fewer active player");
    } else {
      seen.lose = true;
      assertEqual(actor.active, true, "losing challenger stays active");
      assertEqual(actor.rank, before.targetRank, "challenger drops to the target's seat");
      assertEqual(target.rank, before.actorRank, "target rises to the challenger's seat");
      assertEqual(actor.gift.id, before.actorGift, "no gift swap on a loss");
      assertEqual(target.gift.id, before.targetGift, "no gift swap on a loss");
      assertEqual(afterActive, before.active, "nobody retires on a loss");
    }

    assertEqual(rankPermutation(state), [1, 2, 3, 4, 5], "ranks stay a permutation");
    assertEqual(state.actorId, G.nextActor(state).id, "turn moves to the highest active seat");
  }

  assert(seen.win && seen.lose, "both outcomes should occur across seeds");
});

test("challenging a higher seat is rejected", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol"] });
  G.startDraw(state, seeded(13));
  G.assignGifts(state, []);
  const actor = G.nextActor(state);
  const higher = state.players.find((player) => player.id !== actor.id && player.rank < actor.rank);
  assertThrows(() => G.challenge(state, actor.id, higher.id));
});

test("a tied duel is settled by one extra card each", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol", "Mike"] });
  G.startDraw(state, seeded(14));
  G.assignGifts(state, []);

  const actor = G.nextActor(state);
  const target = G.legalTargets(state, actor.id)[0];

  const result = withRiggedDeck(
    [
      // Challenger: two pair, aces and nines, king kicker.
      "As", "Ah", "9d", "9c", "Ks",
      // Defender: an identical hand.
      "Ad", "Ac", "9s", "9h", "Kh",
      // Extra card each: the challenger's king upgrades them to aces and kings.
      "Kd", "2c"
    ],
    () => G.challenge(state, actor.id, target.id, seeded(5))
  );

  assertEqual(result.duel.extraCards, 1, "one extra card each");
  assertEqual(result.duel.challengerCards.length, 6, "the challenger holds six cards");
  assertEqual(result.duel.targetCards.length, 6, "the defender holds six cards");
  assertEqual(result.duel.challengerResult.name, "Two pair");
  assertEqual(result.duel.challengerResult.tiebreak, [14, 13, 9], "the extra king makes a better two pair");
  assertEqual(result.duel.targetResult.tiebreak, [14, 9, 13], "the defender is still aces and nines");
  assertEqual(result.challengerWins, true, "the upgraded hand wins");
  assertEqual(result.duel.fallback, false, "the tie was broken");

  const dealt = [...result.duel.challengerCards, ...result.duel.targetCards].map((card) => card.rank + card.suit);
  assertEqual(new Set(dealt).size, dealt.length, "no card is dealt twice");
});

test("a duel with no tie deals only five cards each", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol"] });
  G.startDraw(state, seeded(15));
  G.assignGifts(state, []);

  const actor = G.nextActor(state);
  const target = G.legalTargets(state, actor.id)[0];
  const result = withRiggedDeck([...WEAK_HAND.split(" "), ...STRONG_HAND.split(" ")], () =>
    G.challenge(state, actor.id, target.id, seeded(5))
  );

  assertEqual(result.duel.extraCards, 0, "no tie-break needed");
  assertEqual(result.duel.challengerCards.length, 5);
  assertEqual(result.duel.targetCards.length, 5);
  assertEqual(result.duel.fallback, false);
});

test("two unbeatable hands are capped, and the defender takes it", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol"] });
  G.startDraw(state, seeded(16));
  G.assignGifts(state, []);

  const actor = G.nextActor(state);
  const target = G.legalTargets(state, actor.id)[0];

  const result = withRiggedDeck(
    [
      "As", "Ks", "Qs", "Js", "10s",
      "Ah", "Kh", "Qh", "Jh", "10h",
      "2c", "2d", "2h", "2s", "3c", "3d", "3h", "3s", "4c", "4d",
      "4h", "4s", "5c", "5d", "5h", "5s", "6c", "6d", "6h", "6s"
    ],
    () => G.challenge(state, actor.id, target.id, seeded(5))
  );

  assertEqual(result.duel.challengerResult.name, "Royal flush");
  assertEqual(result.duel.targetResult.name, "Royal flush");
  assertEqual(result.duel.extraCards, 10, "the cap is ten extra cards");
  assertEqual(result.duel.challengerCards.length, 15);
  assertEqual(result.duel.fallback, true, "the fallback is flagged");
  assertEqual(result.challengerWins, false, "the defender takes an unresolvable tie");
});

/* -------------------------------------------------------------------------
   Defender's reward variant
------------------------------------------------------------------------- */
console.log("\nDefender's reward variant");

function pendingVariantState() {
  const state = G.createGame({
    names: ["Erik", "Renee", "Germund", "Carol"],
    rules: { defenderSwap: true }
  });
  G.startDraw(state, seeded(12));
  G.assignGifts(state, []);

  const actor = G.nextActor(state);
  const target = G.legalTargets(state, actor.id)[0];
  const before = {
    actorRank: actor.rank,
    targetRank: target.rank,
    actorGift: actor.gift.id,
    targetGift: target.gift.id
  };

  const result = withRiggedDeck([...WEAK_HAND.split(" "), ...STRONG_HAND.split(" ")], () =>
    G.challenge(state, actor.id, target.id, seeded(3))
  );

  return { state, actor, target, before, result };
}

test("the standard rule resolves a defender win without pausing", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol", "Mike"] });
  G.startDraw(state, seeded(11));
  G.assignGifts(state, []);

  const actor = G.nextActor(state);
  const target = G.legalTargets(state, actor.id)[0];
  const result = withRiggedDeck([...WEAK_HAND.split(" "), ...STRONG_HAND.split(" ")], () =>
    G.challenge(state, actor.id, target.id, seeded(3))
  );

  assertEqual(result.challengerWins, false, "the defender should win");
  assertEqual(result.pendingDefender, false, "no pause under the standard rule");
  assertEqual(state.pendingDecision, null);
  assertEqual(state.phase, "raid");
  assert(state.actorId !== null, "the turn should advance");
});

test("the variant swaps seats, then pauses for the defender", () => {
  const { state, actor, target, before, result } = pendingVariantState();

  assertEqual(result.pendingDefender, true);
  assert(state.pendingDecision && state.pendingDecision.kind === "defender-swap", "pending decision");
  assertEqual(state.phase, "raid");
  assertEqual(state.actorId, null, "nobody acts until the choice is made");
  assertEqual(actor.rank, before.targetRank, "seats swap before the decision");
  assertEqual(target.rank, before.actorRank, "seats swap before the decision");
  assertEqual(actor.gift.id, before.actorGift, "gifts are untouched until the decision");
  assertEqual(target.gift.id, before.targetGift, "gifts are untouched until the decision");
});

test("passing or challenging is blocked while the defender decides", () => {
  const { state, actor, target } = pendingVariantState();
  assertThrows(() => G.pass(state, actor.id), "passing should be blocked");
  assertThrows(() => G.challenge(state, actor.id, target.id, seeded(4)), "challenging should be blocked");
});

test("swap and retire exchanges gifts and removes the defender", () => {
  const { state, actor, target, before } = pendingVariantState();

  const resolved = G.resolveDefenderDecision(state, "swap");

  assertEqual(resolved.choice, "swap");
  assertEqual(target.active, false, "the defender retires");
  assertEqual(target.retired, true, "the defender is retired");
  assertEqual(actor.active, true, "the challenger stays");
  assertEqual(actor.gift.id, before.targetGift, "the challenger takes the defender's old gift");
  assertEqual(target.gift.id, before.actorGift, "the defender leaves with the challenger's old gift");
  assertEqual(state.pendingDecision, null);
  assertEqual(state.phase, "raid", "three players remain");
  assert(state.actorId !== null, "the turn advances");
});

test("keeping the gift leaves the defender in the game", () => {
  const { state, actor, target, before } = pendingVariantState();

  const resolved = G.resolveDefenderDecision(state, "keep");

  assertEqual(resolved.choice, "keep");
  assertEqual(target.active, true, "the defender stays");
  assertEqual(target.retired, false);
  assertEqual(actor.gift.id, before.actorGift, "no gifts swap");
  assertEqual(target.gift.id, before.targetGift, "no gifts swap");
  assertEqual(state.pendingDecision, null);
  assertEqual(state.phase, "raid");
});

test("swap and retire at two players ends the game", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund"], rules: { defenderSwap: true } });
  G.startDraw(state, seeded(13));
  G.assignGifts(state, []);

  G.pass(state, state.actorId);

  const actor = G.nextActor(state);
  const target = G.legalTargets(state, actor.id)[0];
  const targetGift = target.gift.id;

  withRiggedDeck([...WEAK_HAND.split(" "), ...STRONG_HAND.split(" ")], () =>
    G.challenge(state, actor.id, target.id, seeded(3))
  );

  G.resolveDefenderDecision(state, "swap");

  assertEqual(state.phase, "end");
  assertEqual(state.winnerId, actor.id, "the challenger is the last active seat");
  assertEqual(actor.gift.id, targetGift, "the challenger keeps the traded gift");
});

test("a pending defender decision survives a JSON round-trip", () => {
  const { state } = pendingVariantState();
  const restored = JSON.parse(JSON.stringify(state));
  assert(restored.pendingDecision && restored.pendingDecision.kind === "defender-swap", "pending decision survives");
  assertEqual(restored.pendingDecision.challengerId, state.pendingDecision.challengerId);
  assert(restored.pendingDecision.duel && restored.pendingDecision.duel.challengerCards.length === 5, "duel is stored");
});

/* -------------------------------------------------------------------------
   Manual mode (real cards)
------------------------------------------------------------------------- */
console.log("\nManual mode");

test("a manual game starts by asking for the seat order", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol"], mode: "manual" });
  assertEqual(state.mode, "manual");
  assertEqual(state.phase, "order");
  assertEqual(state.players.length, 4);
});

test("manual order sets the seats and clears the dealt hands", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol"], mode: "manual" });
  G.startManualDraw(state, ["p3", "p1", "p4", "p2"]);

  assertEqual(state.phase, "draw");
  assertEqual(G.rankOrder(state).map((player) => player.name), ["Germund", "Erik", "Carol", "Renee"]);
  state.players.forEach((player) => {
    assertEqual(player.hand.length, 0, `${player.name} has no dealt hand`);
    assertEqual(player.handName, "", "no hand name");
    assertEqual(player.tiebreak.length, 0, "no tie-break cards");
  });
  assert(state.log[0].text.includes("real cards"), "the saga records the manual draw");
});

test("manual order rejects missing, duplicate, or unknown players", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol"], mode: "manual" });
  assertThrows(() => G.startManualDraw(state, ["p1", "p2"]), "short order");
  assertThrows(() => G.startManualDraw(state, ["p1", "p1", "p2", "p3"]), "duplicate player");
  assertThrows(() => G.startManualDraw(state, ["p1", "p2", "p3", "pX"]), "unknown player");
  assertEqual(state.phase, "order", "a failed order leaves the table in place");
});

test("the seat order can be reopened before the Raid", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund"], mode: "manual" });
  G.startManualDraw(state, ["p1", "p2", "p3"]);
  G.editSeatOrder(state);
  assertEqual(state.phase, "order");
  G.startManualDraw(state, ["p2", "p1", "p3"]);
  G.assignGifts(state, []);
  assertThrows(() => G.editSeatOrder(state), "the order is locked once the Raid begins");
});

test("a declared challenger win swaps gifts and retires the challenger", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol"], mode: "manual" });
  G.startManualDraw(state, ["p1", "p2", "p3", "p4"]);
  G.assignGifts(state, []);

  const actor = G.nextActor(state);
  const target = G.legalTargets(state, actor.id)[0];
  const before = { actorGift: actor.gift.id, targetGift: target.gift.id };

  const result = G.declareChallenge(state, actor.id, target.id, "challenger");

  assertEqual(result.duel, null, "no cards are dealt");
  assertEqual(result.challengerWins, true);
  assertEqual(result.pendingDefender, false);
  assertEqual(actor.active, false, "the challenger retires");
  assertEqual(actor.gift.id, before.targetGift, "the challenger takes the target's gift");
  assertEqual(target.gift.id, before.actorGift, "the target takes the challenger's gift");
  assert(!state.log[state.log.length - 1].text.includes("with a"), "the saga has no hand names");
});

test("a declared defender win swaps seats and keeps the gifts", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol"], mode: "manual" });
  G.startManualDraw(state, ["p1", "p2", "p3", "p4"]);
  G.assignGifts(state, []);

  const actor = G.nextActor(state);
  const target = G.legalTargets(state, actor.id)[0];
  const before = {
    actorRank: actor.rank,
    targetRank: target.rank,
    actorGift: actor.gift.id,
    targetGift: target.gift.id
  };

  const result = G.declareChallenge(state, actor.id, target.id, "defender");

  assertEqual(result.challengerWins, false);
  assertEqual(actor.active, true, "the challenger stays");
  assertEqual(actor.rank, before.targetRank, "seats swap");
  assertEqual(target.rank, before.actorRank, "seats swap");
  assertEqual(actor.gift.id, before.actorGift, "no gift swap");
  assertEqual(target.gift.id, before.targetGift, "no gift swap");
});

test("a declared defender win honours the swap-and-retire variant", () => {
  const state = G.createGame({
    names: ["Erik", "Renee", "Germund"],
    mode: "manual",
    rules: { defenderSwap: true }
  });
  G.startManualDraw(state, ["p1", "p2", "p3"]);
  G.assignGifts(state, []);

  const actor = G.nextActor(state);
  const target = G.legalTargets(state, actor.id)[0];

  const result = G.declareChallenge(state, actor.id, target.id, "defender");

  assertEqual(result.pendingDefender, true);
  assert(state.pendingDecision, "the defender is asked");
  assertEqual(state.actorId, null);

  G.resolveDefenderDecision(state, "swap");
  assertEqual(target.active, false, "the defender retires");
  assertEqual(state.pendingDecision, null);
});

test("manual tables cannot use the dealt paths", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund"], mode: "manual" });
  assertThrows(() => G.startDraw(state, seeded(1)), "no random draw");
  G.startManualDraw(state, ["p1", "p2", "p3"]);
  G.assignGifts(state, []);
  const actor = G.nextActor(state);
  const target = G.legalTargets(state, actor.id)[0];
  assertThrows(() => G.challenge(state, actor.id, target.id, seeded(1)), "no dealt duel");
  assertThrows(() => G.declareChallenge(state, actor.id, target.id, "nobody"), "a winner must be named");
});

test("a manual order survives a JSON round-trip", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund"], mode: "manual" });
  G.startManualDraw(state, ["p2", "p3", "p1"]);
  const restored = JSON.parse(JSON.stringify(state));
  assertEqual(restored.mode, "manual");
  assertEqual(restored.phase, "draw");
  assertEqual(G.rankOrder(restored).map((player) => player.name), ["Renee", "Germund", "Erik"]);
});

/* -------------------------------------------------------------------------
   No back-to-back rematches
------------------------------------------------------------------------- */
console.log("\nNo rematches");

test("the pair that just duelled cannot challenge each other again", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund"], mode: "manual" });
  G.startManualDraw(state, ["p1", "p2", "p3"]);
  G.assignGifts(state, []);

  const actor = G.nextActor(state);
  const target = G.legalTargets(state, actor.id)[0];
  G.declareChallenge(state, actor.id, target.id, "defender");

  const defender = G.nextActor(state);
  assertEqual(defender.id, target.id, "the defender acts next");
  assertEqual(G.legalTargets(state, defender.id).map((player) => player.id), ["p3"], "only the third player is a target");
  assertThrows(
    () => G.declareChallenge(state, defender.id, actor.id, "challenger"),
    "an immediate rematch is rejected"
  );
});

test("at two players the defender must pass, ending the game", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund"], mode: "manual" });
  G.startManualDraw(state, ["p1", "p2", "p3"]);
  G.assignGifts(state, []);

  G.pass(state, G.nextActor(state).id);

  const actor = G.nextActor(state);
  const target = G.legalTargets(state, actor.id)[0];
  G.declareChallenge(state, actor.id, target.id, "defender");

  const defender = G.nextActor(state);
  assertEqual(defender.id, target.id);
  assertEqual(G.legalTargets(state, defender.id).length, 0, "the only lower seat is the previous opponent");

  G.pass(state, defender.id);

  assertEqual(state.phase, "end");
  assertEqual(state.winnerId, actor.id, "the challenger is the last active seat");
});

test("a new draw clears the rematch restriction", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund"], mode: "manual" });
  G.startManualDraw(state, ["p1", "p2", "p3"]);
  G.assignGifts(state, []);

  const actor = G.nextActor(state);
  const target = G.legalTargets(state, actor.id)[0];
  G.declareChallenge(state, actor.id, target.id, "defender");
  assert(state.lastDuel, "the duel is recorded");

  G.startManualDraw(state, ["p2", "p1", "p3"]);
  assertEqual(state.lastDuel, null, "a fresh draw has no rematch restriction");
});

test("a dealt duel records the pair, and it survives a round-trip", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol", "Mike"] });
  G.startDraw(state, seeded(31));
  G.assignGifts(state, []);

  const actor = G.nextActor(state);
  const target = G.legalTargets(state, actor.id)[0];
  G.challenge(state, actor.id, target.id, seeded(7));

  assertEqual(state.lastDuel, { a: actor.id, b: target.id });
  const restored = JSON.parse(JSON.stringify(state));
  assertEqual(restored.lastDuel, state.lastDuel);
});

/* -------------------------------------------------------------------------
   Full games
------------------------------------------------------------------------- */
console.log("\nFull games");

test("a game played to the end has one winner and conserves every gift", () => {
  for (let seed = 1; seed <= 12; seed += 1) {
    const random = seeded(seed * 977);
    const state = G.createGame({
      names: ["Erik", "Renee", "Germund", "Carol", "Mike", "Kristina", "Lisa"]
    });
    G.startDraw(state, random);
    G.assignGifts(state, []);

    const originalGifts = giftIds(state);
    assertEqual(originalGifts.length, 7, "one gift per player");
    assert(!originalGifts.includes(null), "every gift is assigned");

    let guard = 0;
    while (state.phase === "raid" && guard < 400) {
      guard += 1;
      const actor = G.playerById(state, state.actorId);
      const targets = G.legalTargets(state, actor.id);

      if (targets.length && random() < 0.8) {
        const target = targets[Math.floor(random() * targets.length)];
        G.challenge(state, actor.id, target.id, random);
      } else {
        G.pass(state, actor.id);
      }

      assertEqual(giftIds(state), originalGifts, "gifts are never created or lost");
      assertEqual(rankPermutation(state), [1, 2, 3, 4, 5, 6, 7], "ranks stay a permutation");
    }

    assertEqual(state.phase, "end", `seed ${seed}: game should end`);
    const active = state.players.filter((player) => player.active);
    assertEqual(active.length, 1, "exactly one active player");
    assertEqual(state.winnerId, active[0].id, "the winner is the last active player");
    assert(active[0].gift !== null, "the winner keeps a gift");
  }
});

test("the log records every action with a tone", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund"] });
  G.startDraw(state, seeded(21));
  G.assignGifts(state, []);
  G.pass(state, state.actorId);
  G.pass(state, state.actorId);

  assert(state.log.length >= 5, "draw, gift, two passes and the end");
  state.log.forEach((entry) => {
    assert(typeof entry.text === "string" && entry.text.length > 0, "log text");
    assert(typeof entry.tone === "string" && entry.tone.length > 0, "log tone");
  });
});

test("state survives a JSON round-trip", () => {
  const state = G.createGame({ names: ["Erik", "Renee", "Germund", "Carol"] });
  G.startDraw(state, seeded(22));
  G.assignGifts(state, ["socks"]);

  const restored = JSON.parse(JSON.stringify(state));
  assertEqual(restored.phase, "raid");
  assertEqual(restored.players.length, 4);
  assertEqual(G.playerById(restored, restored.actorId).name, G.playerById(state, state.actorId).name);
  assertEqual(restored.log.length, state.log.length);
});

/* -------------------------------------------------------------------------
   Summary
------------------------------------------------------------------------- */
console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed === 0 ? 0 : 1);
