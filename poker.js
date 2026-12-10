/* ==========================================================================
   Norse Pig — five-card poker engine
   Small, dependency-free, and testable in Node.
   Exposes window.NorsePigPoker in the browser, module.exports in Node.
   ========================================================================== */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.NorsePigPoker = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SUITS = [
    { symbol: "♠", name: "spades", red: false },
    { symbol: "♥", name: "hearts", red: true },
    { symbol: "♦", name: "diamonds", red: true },
    { symbol: "♣", name: "clubs", red: false }
  ];

  const RANKS = [
    { label: "2", value: 2 },
    { label: "3", value: 3 },
    { label: "4", value: 4 },
    { label: "5", value: 5 },
    { label: "6", value: 6 },
    { label: "7", value: 7 },
    { label: "8", value: 8 },
    { label: "9", value: 9 },
    { label: "10", value: 10 },
    { label: "J", value: 11 },
    { label: "Q", value: 12 },
    { label: "K", value: 13 },
    { label: "A", value: 14 }
  ];

  // The 13 seat names used by the game, strongest first. Larger tables fall
  // back to "Seat N" so the labels never run out.
  const SEAT_LABELS = ["A", "K", "Q", "J", "10", "9", "8", "7", "6", "5", "4", "3", "2"];

  const CATEGORY_NAMES = {
    8: "Straight flush",
    7: "Four of a kind",
    6: "Full house",
    5: "Flush",
    4: "Straight",
    3: "Three of a kind",
    2: "Two pair",
    1: "Pair",
    0: "High card"
  };

  function createDeck() {
    const deck = [];
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        deck.push({
          rank: rank.label,
          value: rank.value,
          suit: suit.symbol,
          suitName: suit.name,
          red: suit.red
        });
      }
    }
    return deck;
  }

  // Fisher-Yates. Returns a new array; the input is untouched.
  function shuffle(cards, rng) {
    const random = typeof rng === "function" ? rng : Math.random;
    const result = cards.slice();
    for (let i = result.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function dealHands(playerCount, cardsPerPlayer = 5, rng) {
    const count = Number(playerCount);
    const size = Number(cardsPerPlayer);
    if (!Number.isInteger(count) || count < 1) {
      throw new Error("playerCount must be a positive integer");
    }
    if (!Number.isInteger(size) || size < 1) {
      throw new Error("cardsPerPlayer must be a positive integer");
    }
    if (count * size > 52) {
      throw new Error("A single 52-card deck cannot deal that many cards");
    }
    const deck = shuffle(createDeck(), rng);
    const hands = [];
    for (let p = 0; p < count; p += 1) {
      hands.push(deck.slice(p * size, (p + 1) * size));
    }
    return hands;
  }

  function groupCards(cards) {
    const counts = new Map();
    for (const card of cards) {
      counts.set(card.value, (counts.get(card.value) || 0) + 1);
    }
    return Array.from(counts, ([value, count]) => ({ value, count })).sort(
      (a, b) => b.count - a.count || b.value - a.value
    );
  }

  function isStraight(values) {
    const unique = Array.from(new Set(values)).sort((a, b) => b - a);
    if (unique.length !== 5) {
      return { straight: false, high: 0 };
    }
    if (unique[0] - unique[4] === 4) {
      return { straight: true, high: unique[0] };
    }
    // Wheel: A-2-3-4-5. The ace plays low, so the straight is five-high.
    if (unique[0] === 14 && unique[1] === 5 && unique[2] === 4 && unique[3] === 3 && unique[4] === 2) {
      return { straight: true, high: 5 };
    }
    return { straight: false, high: 0 };
  }

  function evaluateHand(cards) {
    if (!Array.isArray(cards) || cards.length !== 5) {
      throw new Error("A poker hand must contain exactly five cards");
    }
    for (const card of cards) {
      if (!card || typeof card.value !== "number" || typeof card.suit !== "string") {
        throw new Error("Invalid card in hand");
      }
    }

    const values = cards.map((card) => card.value).sort((a, b) => b - a);
    const groups = groupCards(cards);
    const flush = cards.every((card) => card.suit === cards[0].suit);
    const straightInfo = isStraight(values);
    const straight = straightInfo.straight;
    const high = straightInfo.high;

    let category;
    let name;
    let tiebreak;

    if (flush && straight) {
      category = 8;
      name = high === 14 ? "Royal flush" : "Straight flush";
      tiebreak = [high];
    } else if (groups[0].count === 4) {
      category = 7;
      name = CATEGORY_NAMES[category];
      tiebreak = [groups[0].value, groups[1].value];
    } else if (groups[0].count === 3 && groups[1].count === 2) {
      category = 6;
      name = CATEGORY_NAMES[category];
      tiebreak = [groups[0].value, groups[1].value];
    } else if (flush) {
      category = 5;
      name = CATEGORY_NAMES[category];
      tiebreak = values;
    } else if (straight) {
      category = 4;
      name = CATEGORY_NAMES[category];
      tiebreak = [high];
    } else if (groups[0].count === 3) {
      category = 3;
      name = CATEGORY_NAMES[category];
      const kickers = groups
        .filter((group) => group.count === 1)
        .map((group) => group.value)
        .sort((a, b) => b - a);
      tiebreak = [groups[0].value, ...kickers];
    } else if (groups[0].count === 2 && groups[1].count === 2) {
      category = 2;
      name = CATEGORY_NAMES[category];
      const pairs = groups
        .filter((group) => group.count === 2)
        .map((group) => group.value)
        .sort((a, b) => b - a);
      const kicker = groups.find((group) => group.count === 1);
      tiebreak = [pairs[0], pairs[1], kicker.value];
    } else if (groups[0].count === 2) {
      category = 1;
      name = CATEGORY_NAMES[category];
      const kickers = groups
        .filter((group) => group.count === 1)
        .map((group) => group.value)
        .sort((a, b) => b - a);
      tiebreak = [groups[0].value, ...kickers];
    } else {
      category = 0;
      name = CATEGORY_NAMES[category];
      tiebreak = values;
    }

    return {
      category,
      name,
      tiebreak,
      values,
      cards: cards.slice()
    };
  }

  // Negative if hand A is stronger, positive if B is stronger, 0 for a tie.
  function compareHands(a, b) {
    const handA = a && a.tiebreak ? a : evaluateHand(a);
    const handB = b && b.tiebreak ? b : evaluateHand(b);
    if (handA.category !== handB.category) {
      return handB.category - handA.category;
    }
    const length = Math.max(handA.tiebreak.length, handB.tiebreak.length);
    for (let i = 0; i < length; i += 1) {
      const valueA = handA.tiebreak[i] || 0;
      const valueB = handB.tiebreak[i] || 0;
      if (valueA !== valueB) {
        return valueB - valueA;
      }
    }
    return 0;
  }

  // The best five-card hand from five or more cards. Used for duel tie-breaks,
  // where each player is dealt an extra card until one hand is clearly stronger.
  function evaluateBestHand(cards) {
    if (!Array.isArray(cards) || cards.length < 5) {
      throw new Error("evaluateBestHand needs at least five cards");
    }
    if (cards.length === 5) {
      return evaluateHand(cards);
    }
    if (cards.length > 15) {
      throw new Error("evaluateBestHand supports up to fifteen cards");
    }

    let best = null;
    for (let a = 0; a < cards.length - 4; a += 1) {
      for (let b = a + 1; b < cards.length - 3; b += 1) {
        for (let c = b + 1; c < cards.length - 2; c += 1) {
          for (let d = c + 1; d < cards.length - 1; d += 1) {
            for (let e = d + 1; e < cards.length; e += 1) {
              const result = evaluateHand([cards[a], cards[b], cards[c], cards[d], cards[e]]);
              if (!best || compareHands(result, best) < 0) {
                best = result;
              }
            }
          }
        }
      }
    }
    return best;
  }

  // Returns hands sorted strongest-first with a 1-based place.
  // hasTies is true when two or more hands are exactly equal.
  function rankHands(hands) {
    if (!Array.isArray(hands) || hands.length === 0) {
      throw new Error("rankHands needs at least one hand");
    }
    const evaluated = hands.map((cards, index) => ({
      index,
      cards,
      result: evaluateHand(cards)
    }));
    evaluated.sort((a, b) => compareHands(a.result, b.result));

    let hasTies = false;
    evaluated.forEach((entry, position) => {
      if (position === 0) {
        entry.place = 1;
        entry.tie = false;
        return;
      }
      if (compareHands(entry.result, evaluated[position - 1].result) === 0) {
        entry.place = evaluated[position - 1].place;
        entry.tie = true;
        evaluated[position - 1].tie = true;
        hasTies = true;
      } else {
        entry.place = position + 1;
        entry.tie = false;
      }
    });

    return { ranked: evaluated, hasTies };
  }

  function seatLabel(place) {
    if (!Number.isInteger(place) || place < 1) {
      return "";
    }
    return SEAT_LABELS[place - 1] || `Seat ${place}`;
  }

  function cardLabel(card) {
    if (!card) {
      return "";
    }
    return `${card.rank} of ${card.suitName || card.suit}`;
  }

  function handLabel(cards) {
    return cards.map(cardLabel).join(", ");
  }

  function handText(cards) {
    return cards.map((card) => `${card.rank}${card.suit}`).join(" ");
  }

  return {
    SUITS,
    RANKS,
    SEAT_LABELS,
    CATEGORY_NAMES,
    createDeck,
    shuffle,
    dealHands,
    evaluateHand,
    evaluateBestHand,
    compareHands,
    rankHands,
    seatLabel,
    cardLabel,
    handLabel,
    handText
  };
});
