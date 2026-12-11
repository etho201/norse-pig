/* ==========================================================================
   Norse Pig — the digital table
   A dependency-free state machine for The Draw and The Raid.

   The engine never touches the DOM. Feed it names, deal, challenge, and it
   keeps seats, gifts, the turn order, and the running log straight.

   Loaded after poker.js. Works in the browser (window.NorsePigGame) and in
   Node (module.exports) so the rules can be tested without a browser.
   ========================================================================== */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./poker.js"));
  } else {
    root.NorsePigGame = factory(root.NorsePigPoker);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (P) {
  "use strict";

  if (!P) {
    throw new Error("NorsePigGame requires poker.js to be loaded first");
  }

  const MIN_PLAYERS = 3;
  const MAX_PLAYERS = 10;
  const MAX_TIE_ROUNDS = 40;
  // Each tied duel deals one extra card to each player. The cap only matters in
  // the vanishingly rare case where both hands are already unbeatable.
  const MAX_DUEL_EXTRA_CARDS = 10;

  const SEAT_WORDS = { 1: "Ace", 2: "King", 3: "Queen", 4: "Jack" };

  function seatWord(rank) {
    return SEAT_WORDS[rank] || P.seatLabel(rank);
  }

  function seatLabel(rank) {
    return P.seatLabel(rank);
  }

  /* ------------------------------------------------------------------------
     Setup
  ------------------------------------------------------------------------ */

  function createGame(options) {
    const opts = options || {};
    const names = Array.isArray(opts.names) ? opts.names : [];
    const manual = opts.mode === "manual";

    if (names.length < MIN_PLAYERS || names.length > MAX_PLAYERS) {
      throw new Error(`Norse Pig needs ${MIN_PLAYERS} to ${MAX_PLAYERS} players`);
    }

    const rules = opts.rules || {};

    const players = names.map((rawName, index) => {
      const trimmed = rawName == null ? "" : String(rawName).trim();
      return {
        id: `p${index + 1}`,
        name: trimmed || `Player ${index + 1}`,
        rank: index + 1,
        active: true,
        retired: false,
        hand: [],
        handName: "",
        handResult: null,
        tiebreak: [],
        gift: null
      };
    });

    return {
      mode: manual ? "manual" : "digital",
      players,
      rules: {
        // Optional house rule: a defending winner may trade gifts and retire.
        defenderSwap: rules.defenderSwap === true
      },
      phase: manual ? "order" : "setup",
      actorId: null,
      winnerId: null,
      tiebreakUsed: false,
      deals: 0,
      pendingDecision: null,
      // The pair that just duelled. They cannot duel each other again until
      // somebody else has duelled.
      lastDuel: null,
      log: []
    };
  }

  /* ------------------------------------------------------------------------
     Lookups
  ------------------------------------------------------------------------ */

  function playerById(state, id) {
    return state.players.find((player) => player.id === id) || null;
  }

  function activePlayers(state) {
    return state.players.filter((player) => player.active);
  }

  // Every player, strongest seat first.
  function rankOrder(state) {
    return state.players.slice().sort((a, b) => a.rank - b.rank);
  }

  // The highest-ranked active player acts next.
  function nextActor(state) {
    return activePlayers(state).sort((a, b) => a.rank - b.rank)[0] || null;
  }

  // The same two players cannot duel twice in a row: the next challenge must
  // involve somebody else.
  function isRematch(state, actorId, targetId) {
    const last = state.lastDuel;
    if (!last) {
      return false;
    }
    return (
      (last.a === actorId && last.b === targetId) ||
      (last.b === actorId && last.a === targetId)
    );
  }

  // Legal challenges: active players in a strictly lower seat, excluding the
  // opponent from the immediately preceding duel.
  function legalTargets(state, actorId) {
    const actor = playerById(state, actorId);
    if (!actor || !actor.active) {
      return [];
    }
    return activePlayers(state)
      .filter((player) => {
        if (player.id === actor.id || player.rank <= actor.rank) {
          return false;
        }
        return !isRematch(state, actor.id, player.id);
      })
      .sort((a, b) => a.rank - b.rank);
  }

  function isOver(state) {
    return state.phase === "end";
  }

  /* ------------------------------------------------------------------------
     Tie-breaking for The Draw
     House rule: tied players draw one card each until the order is clear.
     The original poker hands stand, so the rest of the table is never re-ranked.
  ------------------------------------------------------------------------ */

  function randomCard(rng) {
    const deck = P.createDeck();
    return deck[Math.floor(rng() * deck.length)];
  }

  function tiebreakKey(entry) {
    return entry.tiebreak.map((card) => card.value).join("-");
  }

  function breakTie(run, rng) {
    run.forEach((entry) => {
      entry.tiebreak = [];
    });

    for (let round = 0; round < MAX_TIE_ROUNDS; round += 1) {
      const counts = new Map();
      run.forEach((entry) => {
        const key = tiebreakKey(entry);
        counts.set(key, (counts.get(key) || 0) + 1);
      });

      const tiedKeys = new Set(
        Array.from(counts.entries())
          .filter(([, count]) => count > 1)
          .map(([key]) => key)
      );

      if (tiedKeys.size === 0) {
        return;
      }

      run.forEach((entry) => {
        if (tiedKeys.has(tiebreakKey(entry))) {
          entry.tiebreak.push(randomCard(rng));
        }
      });
    }
  }

  function compareTiebreak(a, b) {
    const length = Math.max(a.tiebreak.length, b.tiebreak.length);
    for (let index = 0; index < length; index += 1) {
      const aValue = a.tiebreak[index] ? a.tiebreak[index].value : 0;
      const bValue = b.tiebreak[index] ? b.tiebreak[index].value : 0;
      if (aValue !== bValue) {
        return bValue - aValue;
      }
    }
    return 0;
  }

  function groupRuns(sortedEntries) {
    const runs = [];
    sortedEntries.forEach((entry) => {
      const last = runs[runs.length - 1];
      if (last && P.compareHands(last[0].result, entry.result) === 0) {
        last.push(entry);
      } else {
        runs.push([entry]);
      }
    });
    return runs;
  }

  /* ------------------------------------------------------------------------
     The Draw
  ------------------------------------------------------------------------ */

  function startDraw(state, rng) {
    if (state.mode === "manual") {
      throw new Error("This table enters its own seat order");
    }

    const random = typeof rng === "function" ? rng : Math.random;
    const count = state.players.length;

    let tiebreakUsed = false;

    // Round 1 ties are always settled by drawing one card each. The poker
    // hands stand as dealt, so the rest of the table is never re-ranked.
    const dealt = P.dealHands(count, 5, random);
    const entries = state.players.map((player, index) => ({
      player,
      cards: dealt[index],
      result: P.evaluateHand(dealt[index]),
      tiebreak: []
    }));
    const sorted = entries.slice().sort((a, b) => P.compareHands(a.result, b.result));

    const order = [];
    groupRuns(sorted).forEach((run) => {
      if (run.length === 1) {
        order.push(run[0]);
        return;
      }
      tiebreakUsed = true;
      breakTie(run, random);
      order.push(...run.slice().sort(compareTiebreak));
    });

    order.forEach((entry, index) => {
      const player = entry.player;
      player.rank = index + 1;
      player.hand = entry.cards;
      player.handResult = entry.result;
      player.handName = entry.result.name;
      player.tiebreak = entry.tiebreak;
      player.active = true;
      player.retired = false;
      player.gift = null;
    });

    state.phase = "draw";
    state.actorId = null;
    state.winnerId = null;
    state.pendingDecision = null;
    state.lastDuel = null;
    state.tiebreakUsed = tiebreakUsed;
    state.deals += 1;

    const top = order[0];
    state.log = [
      {
        tone: "draw",
        text: `The Draw is dealt. ${top.player.name} takes the ${seatWord(1)} seat with a ${top.result.name.toLowerCase()}.`
      }
    ];

    if (tiebreakUsed) {
      state.log.push({
        tone: "note",
        text: "A tie was settled by drawing a single card — the poker hands stand as dealt."
      });
    }

    return state;
  }

  // Gifts are recorded in pick order: the Ace picks first, so gift 1 is the
  // Ace's pick, gift 2 the King's, and so on.
  function assignGifts(state, labels) {
    if (state.phase !== "draw") {
      throw new Error("Gifts can only be assigned after The Draw");
    }

    const order = rankOrder(state);
    order.forEach((player, index) => {
      const raw = Array.isArray(labels) ? labels[index] : "";
      const label = raw && String(raw).trim() ? String(raw).trim() : `Gift ${index + 1}`;
      player.gift = {
        id: `gift-${index + 1}`,
        label,
        pickedById: player.id
      };
      player.active = true;
      player.retired = false;
    });

    state.phase = "raid";
    state.pendingDecision = null;
    state.lastDuel = null;
    state.actorId = nextActor(state).id;
    state.log.push({
      tone: "gift",
      text: "All gifts are open. The Raid begins with the highest active seat."
    });

    return state;
  }

  /* ------------------------------------------------------------------------
     The Raid
  ------------------------------------------------------------------------ */

  function requireTurn(state, actorId) {
    if (state.phase !== "raid") {
      throw new Error("The Raid is not running");
    }
    if (state.pendingDecision) {
      throw new Error("The defender must choose first");
    }
    if (state.actorId !== actorId) {
      throw new Error("It is not that player's turn");
    }
    const actor = playerById(state, actorId);
    if (!actor || !actor.active) {
      throw new Error("That player is not active");
    }
    return actor;
  }

  function pass(state, actorId) {
    const actor = requireTurn(state, actorId);

    actor.active = false;
    actor.retired = true;

    state.log.push({
      tone: "pass",
      text: `${actor.name} passes and retires with ${actor.gift ? actor.gift.label : "their gift"}.`
    });

    advance(state);
    return actor;
  }

  function dealDuel(state, random) {
    // One deck for both hands and every tie-break card, so no card is ever
    // dealt twice in the same duel.
    const deck = P.shuffle(P.createDeck(), random);
    let index = 0;

    const challengerCards = deck.slice(index, index + 5);
    index += 5;
    const targetCards = deck.slice(index, index + 5);
    index += 5;

    let challengerResult = P.evaluateHand(challengerCards);
    let targetResult = P.evaluateHand(targetCards);
    let comparison = P.compareHands(challengerResult, targetResult);
    let extraCards = 0;

    // A tied duel deals one extra card to each player and compares the best
    // five. Repeat until a hand is clearly stronger.
    while (comparison === 0 && extraCards < MAX_DUEL_EXTRA_CARDS && index + 2 <= deck.length) {
      challengerCards.push(deck[index]);
      targetCards.push(deck[index + 1]);
      index += 2;
      extraCards += 1;
      challengerResult = P.evaluateBestHand(challengerCards);
      targetResult = P.evaluateBestHand(targetCards);
      comparison = P.compareHands(challengerResult, targetResult);
    }

    return {
      challengerCards,
      targetCards,
      challengerResult,
      targetResult,
      comparison,
      extraCards,
      fallback: comparison === 0
    };
  }

  function duelNote(duel) {
    if (!duel) {
      return "";
    }
    if (duel.fallback) {
      return " Even after ten extra cards the hands were level, so the defender takes it.";
    }
    if (duel.extraCards > 0) {
      const drawn = duel.extraCards === 1 ? "an extra card" : `${duel.extraCards} extra cards`;
      return ` The five-card hands tied, so ${drawn} each settled it.`;
    }
    return "";
  }

  function validateChallenge(state, actorId, targetId) {
    const actor = requireTurn(state, actorId);
    const target = playerById(state, targetId);

    if (!target || !target.active) {
      throw new Error("That player is not active");
    }
    if (target.id === actor.id || target.rank <= actor.rank) {
      throw new Error("You can only challenge a lower seat");
    }
    if (isRematch(state, actor.id, target.id)) {
      throw new Error("Those two just duelled — challenge someone else or pass");
    }

    return { actor, target };
  }

  // Shared by the dealt duel and the manually declared one. A null duel means
  // the table played this challenge with real cards.
  function applyDuelOutcome(state, actor, target, challengerWins, duel) {
    state.lastDuel = { a: actor.id, b: target.id };

    const actorSeat = seatWord(actor.rank);
    const targetSeat = seatWord(target.rank);
    const actorSeatLabel = P.seatLabel(actor.rank);
    const targetSeatLabel = P.seatLabel(target.rank);
    const handNote = duel
      ? ` with a ${duel.challengerResult.name.toLowerCase()} against a ${duel.targetResult.name.toLowerCase()}`
      : "";
    const tieNote = duel ? duelNote(duel) : "";
    let pendingDefender = false;

    if (challengerWins) {
      const swapped = actor.gift;
      actor.gift = target.gift;
      target.gift = swapped;
      actor.active = false;
      actor.retired = true;

      state.log.push({
        tone: "win",
        text:
          `${actor.name} (${actorSeat}) challenged ${target.name} (${targetSeat})${handNote} — and won.` +
          tieNote +
          ` Gifts swap; ${actor.name} retires with ${actor.gift ? actor.gift.label : "the better gift"}.`
      });

      advance(state);
    } else {
      // The seats swap first, then the defender decides what to do with the win.
      const rank = actor.rank;
      actor.rank = target.rank;
      target.rank = rank;

      state.log.push({
        tone: "lose",
        text:
          `${actor.name} (${actorSeat}) challenged ${target.name} (${targetSeat})${handNote} — and lost.` +
          tieNote +
          ` No gifts swap; they swap seats. ${target.name} is now the ${seatWord(target.rank)}.`
      });

      if (state.rules.defenderSwap) {
        pendingDefender = true;
        state.actorId = null;
        state.pendingDecision = {
          kind: "defender-swap",
          defenderId: target.id,
          challengerId: actor.id,
          challengerSeat: actorSeatLabel,
          defenderSeat: targetSeatLabel,
          duel: duel || null
        };
        state.log.push({
          tone: "note",
          text:
            `${target.name} may swap gifts with ${actor.name} and retire, ` +
            `or keep the gift and stay in the Raid.`
        });
      } else {
        advance(state);
      }
    }

    return {
      challengerWins,
      duel: duel || null,
      actor,
      target,
      // Seats as they stood before the duel, for display.
      challengerSeat: actorSeatLabel,
      defenderSeat: targetSeatLabel,
      pendingDefender
    };
  }

  function challenge(state, actorId, targetId, rng) {
    if (state.mode === "manual") {
      throw new Error("This table declares each duel by hand");
    }

    const random = typeof rng === "function" ? rng : Math.random;
    const { actor, target } = validateChallenge(state, actorId, targetId);
    const duel = dealDuel(state, random);
    const challengerWins = duel.comparison < 0;

    return applyDuelOutcome(state, actor, target, challengerWins, duel);
  }

  // Manual mode: the table played the challenge with real cards and declares
  // the winner. The engine applies the same outcome and writes the same saga.
  function declareChallenge(state, actorId, targetId, winner) {
    if (state.mode !== "manual") {
      throw new Error("This table deals its own cards");
    }
    if (winner !== "challenger" && winner !== "defender") {
      throw new Error("Declare the challenger or the defender as the winner");
    }

    const { actor, target } = validateChallenge(state, actorId, targetId);
    return applyDuelOutcome(state, actor, target, winner === "challenger", null);
  }

  // Manual mode: the seat order comes from the real hands.
  function startManualDraw(state, order) {
    if (state.mode !== "manual") {
      throw new Error("This game is dealt by the app");
    }
    if (!Array.isArray(order) || order.length !== state.players.length) {
      throw new Error("Choose a seat for every player");
    }

    const seen = new Set();
    const players = order.map((id) => {
      const player = playerById(state, id);
      if (!player) {
        throw new Error("Unknown player in the seat order");
      }
      if (seen.has(id)) {
        throw new Error("Each player needs a different seat");
      }
      seen.add(id);
      return player;
    });

    players.forEach((player, index) => {
      player.rank = index + 1;
      player.hand = [];
      player.handResult = null;
      player.handName = "";
      player.tiebreak = [];
      player.active = true;
      player.retired = false;
      player.gift = null;
    });

    state.phase = "draw";
    state.actorId = null;
    state.winnerId = null;
    state.pendingDecision = null;
    state.lastDuel = null;
    state.tiebreakUsed = false;
    state.deals += 1;
    state.log = [
      {
        tone: "draw",
        text: `The Draw is set by the real cards. ${players[0].name} takes the ${seatWord(1)} seat.`
      }
    ];

    return state;
  }

  function editSeatOrder(state) {
    if (state.mode !== "manual") {
      throw new Error("This game is dealt by the app");
    }
    if (state.phase !== "draw") {
      throw new Error("The seat order can only be changed before the Raid");
    }
    state.phase = "order";
    state.actorId = null;
    state.pendingDecision = null;
    return state;
  }

  // The optional defender's reward: trade gifts and retire, or keep the gift
  // and stay. The seats have already swapped by the time this is called.
  function resolveDefenderDecision(state, choice) {
    const pending = state.pendingDecision;

    if (!pending || pending.kind !== "defender-swap") {
      throw new Error("There is no defender decision to resolve");
    }

    const defender = playerById(state, pending.defenderId);
    const challenger = playerById(state, pending.challengerId);
    if (!defender || !challenger) {
      throw new Error("The duel players are missing");
    }

    const swap = choice === "swap";

    if (swap) {
      const gift = defender.gift;
      defender.gift = challenger.gift;
      challenger.gift = gift;
      defender.active = false;
      defender.retired = true;

      state.log.push({
        tone: "swap",
        text:
          `${defender.name} trades gifts with ${challenger.name} and retires with ` +
          `${defender.gift ? defender.gift.label : "the other gift"}. ` +
          `${challenger.name} keeps ${challenger.gift ? challenger.gift.label : "the gift"} and stays.`
      });
    } else {
      state.log.push({
        tone: "keep",
        text: `${defender.name} keeps ${defender.gift ? defender.gift.label : "the gift"} and stays in the Raid.`
      });
    }

    state.pendingDecision = null;
    advance(state);

    return {
      choice: swap ? "swap" : "keep",
      defender,
      challenger
    };
  }

  function advance(state) {
    const active = activePlayers(state);

    if (active.length <= 1) {
      state.phase = "end";
      state.actorId = null;
      state.winnerId = active.length === 1 ? active[0].id : null;

      if (active.length === 1) {
        const winner = active[0];
        state.log.push({
          tone: "end",
          text:
            `${winner.name} is the last seat standing — the Keeper of the Boar — ` +
            `and keeps ${winner.gift ? winner.gift.label : "their gift"}.`
        });
      } else {
        state.log.push({ tone: "end", text: "The game ends with no active seats." });
      }
      return;
    }

    state.actorId = nextActor(state).id;
  }

  return {
    MIN_PLAYERS,
    MAX_PLAYERS,
    createGame,
    startDraw,
    startManualDraw,
    editSeatOrder,
    assignGifts,
    legalTargets,
    pass,
    challenge,
    declareChallenge,
    resolveDefenderDecision,
    playerById,
    activePlayers,
    rankOrder,
    nextActor,
    isOver,
    isRematch,
    seatLabel,
    seatWord
  };
});
