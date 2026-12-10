#!/usr/bin/env node
"use strict";

/*
 * Norse Pig — poker engine tests
 *
 * Run with:  node tests/poker.test.js
 * No dependencies. Exits non-zero if anything fails.
 */

const P = require("../poker.js");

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

function assertEqual(actual, expected, label) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) {
    throw new Error(`${label || "value"}: expected ${b}, got ${a}`);
  }
}

function assertTrue(value, label) {
  if (!value) {
    throw new Error(label || "expected true");
  }
}

const SUIT_MAP = { s: "♠", h: "♥", d: "♦", c: "♣" };
const SUIT_NAMES = { "♠": "spades", "♥": "hearts", "♦": "diamonds", "♣": "clubs" };
const VALUE_MAP = {
  2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, J: 11, Q: 12, K: 13, A: 14
};

// Parse a compact hand such as "As Kh 10d 4c 2s" (T is accepted for ten).
function hand(text) {
  return text.trim().split(/\s+/).map((token) => {
    const suit = SUIT_MAP[token.slice(-1)];
    if (!suit) {
      throw new Error(`Bad suit in token "${token}"`);
    }
    let rank = token.slice(0, -1);
    if (rank === "T") {
      rank = "10";
    }
    const value = VALUE_MAP[rank];
    if (!value) {
      throw new Error(`Bad rank in token "${token}"`);
    }
    return { rank, value, suit, suitName: SUIT_NAMES[suit], red: suit === "♥" || suit === "♦" };
  });
}

function evaluate(text) {
  return P.evaluateHand(hand(text));
}

function compare(a, b) {
  return P.compareHands(evaluate(a), evaluate(b));
}

/* -------------------------------------------------------------------------
   Hand categories and tie-break vectors
------------------------------------------------------------------------- */
console.log("\nHand categories");
const categories = [
  ["As Ks Qs Js 10s", 8, "Royal flush", [14]],
  ["9h 8h 7h 6h 5h", 8, "Straight flush", [9]],
  ["7s 7h 7d 7c Ks", 7, "Four of a kind", [7, 13]],
  ["Ks Kh Kd 4c 4s", 6, "Full house", [13, 4]],
  ["Ac Jc 8c 5c 2c", 5, "Flush", [14, 11, 8, 5, 2]],
  ["9s 8h 7d 6c 5s", 4, "Straight", [9]],
  ["As 2h 3d 4c 5s", 4, "Straight", [5]],
  ["Qs Qh Qd 9c 4s", 3, "Three of a kind", [12, 9, 4]],
  ["Js Jh 8d 8c As", 2, "Two pair", [11, 8, 14]],
  ["10s 10h Ad 7c 3s", 1, "Pair", [10, 14, 7, 3]],
  ["As Qh 9d 6c 3s", 0, "High card", [14, 12, 9, 6, 3]]
];

categories.forEach(([cards, category, name, tiebreak]) => {
  const result = evaluate(cards);
  test(`${name}: ${cards}`, () => {
    assertEqual(result.category, category, "category");
    assertEqual(result.name, name, "name");
    assertEqual(result.tiebreak, tiebreak, "tiebreak");
  });
});

/* -------------------------------------------------------------------------
   The full strength ladder
------------------------------------------------------------------------- */
console.log("\nHand strength ladder");
const ladder = [
  "As Ks Qs Js 10s", "9h 8h 7h 6h 5h", "7s 7h 7d 7c Ks", "Ks Kh Kd 4c 4s",
  "Ac Jc 8c 5c 2c", "9s 8h 7d 6c 5s", "Qs Qh Qd 9c 4s", "Js Jh 8d 8c As",
  "10s 10h Ad 7c 3s", "As Qh 9d 6c 3s"
];
for (let i = 0; i < ladder.length - 1; i += 1) {
  test(`rank ${i + 1} beats rank ${i + 2}`, () => {
    assertTrue(compare(ladder[i], ladder[i + 1]) < 0, "stronger hand should compare negative");
    assertTrue(compare(ladder[i + 1], ladder[i]) > 0, "reverse comparison should be positive");
  });
}

/* -------------------------------------------------------------------------
   Specific tie-breaks
------------------------------------------------------------------------- */
console.log("\nTie-breaks");
const tiebreaks = [
  ["two-pair kicker", "Js Jh 8d 8c As", "Js Jh 8d 8c Ks"],
  ["full-house rank", "Ks Kh Kd 4c 4s", "Qs Qh Qd Ac As"],
  ["flush kicker", "Ac Jc 8c 5c 3c", "Ac Jc 8c 5c 2c"],
  ["straight high card", "9s 8h 7d 6c 5s", "8s 7h 6d 5c 4s"],
  ["six-high beats the wheel", "6s 5h 4d 3c 2s", "As 2h 3d 4c 5s"],
  ["four-of-a-kind kicker", "7s 7h 7d 7c As", "7s 7h 7d 7c Ks"],
  ["pair kicker (last card)", "10s 10h Ad 7c 3s", "10s 10h Ad 7c 2s"],
  ["pair kicker (second card)", "10s 10h Ad 7c 3s", "10s 10h Kd Qc Js"],
  ["three-of-a-kind kicker", "Qs Qh Qd 9c 4s", "Qs Qh Qd 8c 7s"],
  ["high-card kicker", "As Qh 9d 6c 3s", "As Qh 9d 6c 2s"]
];
tiebreaks.forEach(([name, stronger, weaker]) => {
  test(name, () => {
    assertTrue(compare(stronger, weaker) < 0, `${stronger} should beat ${weaker}`);
    assertTrue(compare(weaker, stronger) > 0, "reverse comparison should be positive");
  });
});

/* -------------------------------------------------------------------------
   Exact ties
------------------------------------------------------------------------- */
console.log("\nExact ties");
const tieA = hand("As Ah 9d 9c Ks");
const tieB = hand("Ad Ac 9s 9h Kh");
test("identical ranks compare as a tie", () => {
  assertEqual(P.compareHands(P.evaluateHand(tieA), P.evaluateHand(tieB)), 0);
});

test("rankHands flags exact ties and shares places", () => {
  const result = P.rankHands([tieA, tieB, hand("2s 3h 4d 5c 7s")]);
  assertEqual(result.hasTies, true, "hasTies");
  assertEqual(result.ranked.map((entry) => entry.place), [1, 1, 3], "places");
});

test("rankHands orders a clean field strongest-first", () => {
  const result = P.rankHands([
    hand("2s 3h 4d 5c 7s"),
    hand("As Ks Qs Js 10s"),
    hand("9h 8h 7h 6h 5h")
  ]);
  assertEqual(result.ranked.map((entry) => entry.result.name), ["Royal flush", "Straight flush", "High card"]);
  assertEqual(result.ranked.map((entry) => entry.place), [1, 2, 3]);
  assertEqual(result.hasTies, false);
});

/* -------------------------------------------------------------------------
   Best five of more than five
------------------------------------------------------------------------- */
console.log("\nBest five of more than five");

test("a sixth card can complete a royal flush", () => {
  const result = P.evaluateBestHand(hand("As Ks Qs Js 10s 2h"));
  assertEqual(result.name, "Royal flush");
  assertEqual(result.tiebreak, [14]);
});

test("a sixth card can complete a straight flush", () => {
  const result = P.evaluateBestHand(hand("9h 8h 7h 6h 2c 5h"));
  assertEqual(result.name, "Straight flush");
  assertEqual(result.tiebreak, [9]);
});

test("a sixth card can upgrade two pair", () => {
  const result = P.evaluateBestHand(hand("As Ah 9d 9c Ks Kd"));
  assertEqual(result.name, "Two pair");
  assertEqual(result.tiebreak, [14, 13, 9]);
});

test("the best five can beat the five-card hand it came from", () => {
  const sixCards = hand("2s 3h 4d 5c 6s 7h");
  assertEqual(P.evaluateBestHand(sixCards).name, "Straight");
  assertEqual(P.compareHands(P.evaluateBestHand(sixCards), P.evaluateHand(sixCards.slice(0, 5))) < 0, true);
});

test("two six-card hands compare by their best five", () => {
  const upgraded = P.evaluateBestHand(hand("As Ah 9d 9c Ks Kd"));
  const unchanged = P.evaluateBestHand(hand("Ad Ac 9s 9h Kh 2c"));
  assertEqual(P.compareHands(upgraded, unchanged) < 0, true);
});

test("evaluateBestHand rejects fewer than five cards", () => {
  let threw = false;
  try {
    P.evaluateBestHand(hand("As Ks Qs Js"));
  } catch (error) {
    threw = true;
  }
  assertTrue(threw, "expected an error for four cards");
});

/* -------------------------------------------------------------------------
   Deck, dealing, seats
------------------------------------------------------------------------- */
console.log("\nDeck, dealing and seats");
test("a deck has 52 unique cards", () => {
  const deck = P.createDeck();
  assertEqual(deck.length, 52);
  assertEqual(new Set(deck.map((card) => card.rank + card.suit)).size, 52);
});

test("ten players can be dealt five cards each", () => {
  const hands = P.dealHands(10, 5);
  assertEqual(hands.length, 10);
  assertEqual(new Set(hands.flat().map((card) => card.rank + card.suit)).size, 50);
});

test("eleven players cannot be dealt five cards from one deck", () => {
  let threw = false;
  try {
    P.dealHands(11, 5);
  } catch (error) {
    threw = true;
  }
  assertTrue(threw, "expected an error for 11 x 5 cards");
});

test("seat labels run A through 2, then fall back to numbers", () => {
  assertEqual(P.seatLabel(1), "A");
  assertEqual(P.seatLabel(5), "10");
  assertEqual(P.seatLabel(13), "2");
  assertEqual(P.seatLabel(14), "Seat 14");
});

test("card and hand labels are readable", () => {
  assertEqual(P.cardLabel(hand("As")[0]), "A of spades");
  assertEqual(P.handText(hand("As Kh 10d")), "A♠ K♥ 10♦");
});

test("evaluateHand rejects a six-card hand", () => {
  let threw = false;
  try {
    P.evaluateHand(hand("As Ks Qs Js 10s 2s"));
  } catch (error) {
    threw = true;
  }
  assertTrue(threw, "expected an error for six cards");
});

/* -------------------------------------------------------------------------
   Summary
------------------------------------------------------------------------- */
console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed === 0 ? 0 : 1);
