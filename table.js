/* ==========================================================================
   Norse Pig — the digital table interface
   Renders the setup, The Draw, The Raid, the roster, and the saga.
   All game rules live in game.js; this file only draws and listens.
   ========================================================================== */
(function () {
  "use strict";

  const P = window.NorsePigPoker;
  const G = window.NorsePigGame;
  const FAMILY =
    window.NorsePigFamily && Array.isArray(window.NorsePigFamily.names) && window.NorsePigFamily.names.length
      ? window.NorsePigFamily.names
      : ["Erik", "Renee", "Germund", "Carol", "Mike"];

  const mainEl = document.getElementById("app-main");
  const sideEl = document.getElementById("app-side");
  const announcer = document.getElementById("announcer");
  const toastEl = document.getElementById("toast");
  const STORAGE_KEY = "norse-pig-table-v1";
  const DEFAULT_COUNT = 5;

  if (!mainEl || !sideEl) {
    return;
  }

  if (!P || !G) {
    const panel = el("section", "panel");
    panel.append(
      el("h2", "panel-title", "The table could not load"),
      el("p", "panel-sub", "Refresh the page. If it keeps happening, the scripts may be blocked.")
    );
    mainEl.replaceChildren(panel);
    return;
  }

  let state = null;
  let duelView = null;
  let declareView = null;
  let duelRevealPending = false;
  let draft = createDraft(DEFAULT_COUNT);
  let toastTimer = 0;

  /* ------------------------------------------------------------------------
     Small helpers
  ------------------------------------------------------------------------ */

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined && text !== null) {
      node.textContent = String(text);
    }
    return node;
  }

  function svgIcon(name, className) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "icon" + (className ? ` ${className}` : ""));
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", `#icon-${name}`);
    svg.append(use);
    return svg;
  }

  function button(className, label, iconName) {
    const node = el("button", className);
    node.type = "button";
    if (iconName) {
      node.append(svgIcon(iconName));
    }
    node.append(document.createTextNode(label));
    return node;
  }

  // A small capsule for a gift's label, so it stands apart from the prose.
  function giftTag(label, large) {
    return el("span", `gift-tag${large ? " gift-tag--lg" : ""}`, label);
  }

  // A game term such as The Draw, The Raid, or Keeper of the Boar.
  function term(label) {
    return el("strong", "term", label);
  }

  const LOG_TERMS = ["The Draw", "The Raid", "The Keep", "Keeper of the Boar"];

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  // The saga is generated as plain text. Wrap its game terms and any gift
  // labels in the same emphasis used elsewhere on the table.
  function emphasizeLogText(text, giftLabels) {
    const fragment = document.createDocumentFragment();
    // Word boundaries keep "The Keep" from matching the start of
    // "Keeper of the Boar".
    const termPattern = new RegExp(`\\b(${LOG_TERMS.map(escapeRegExp).join("|")})\\b`, "gi");
    const parts = String(text).split(termPattern);

    parts.forEach((part, index) => {
      if (!part) {
        return;
      }
      if (index % 2 === 1) {
        fragment.append(term(part));
        return;
      }

      const labels = giftLabels.filter(Boolean).sort((a, b) => b.length - a.length);
      if (!labels.length) {
        fragment.append(document.createTextNode(part));
        return;
      }

      const giftPattern = new RegExp(`(${labels.map(escapeRegExp).join("|")})`, "g");
      part.split(giftPattern).forEach((piece, pieceIndex) => {
        if (!piece) {
          return;
        }
        fragment.append(pieceIndex % 2 === 1 ? giftTag(piece) : document.createTextNode(piece));
      });
    });

    return fragment;
  }

  function ordinal(number) {
    const value = number % 100;
    if (value >= 11 && value <= 13) {
      return `${number}th`;
    }
    switch (number % 10) {
      case 1: return `${number}st`;
      case 2: return `${number}nd`;
      case 3: return `${number}rd`;
      default: return `${number}th`;
    }
  }

  function createDraft(count) {
    const names = [];
    for (let index = 0; index < count; index += 1) {
      names.push(FAMILY[index % FAMILY.length] || `Player ${index + 1}`);
    }
    return {
      names,
      rules: { defenderSwap: false },
      gifts: [],
      manual: false
    };
  }

  function resizeDraft(count) {
    while (draft.names.length < count) {
      const index = draft.names.length;
      draft.names.push(FAMILY[index % FAMILY.length] || `Player ${index + 1}`);
    }
    draft.names.length = count;
  }

  function announce(text) {
    if (announcer) {
      announcer.textContent = text;
    }
  }

  function showToast(text) {
    if (!toastEl) {
      return;
    }
    toastEl.textContent = text;
    toastEl.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove("is-visible");
    }, 3200);
  }

  /* ------------------------------------------------------------------------
     Persistence
  ------------------------------------------------------------------------ */

  function save() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, state }));
    } catch (error) {
      /* Private mode or a full store: the game just will not survive a reload. */
    }
  }

  function load() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return null;
      }
      const data = JSON.parse(raw);
      if (!data || data.v !== 1 || !data.state) {
        return null;
      }
      const restored = data.state;
      if (!Array.isArray(restored.players) || restored.players.length < G.MIN_PLAYERS) {
        return null;
      }
      if (!["order", "draw", "raid", "end"].includes(restored.phase)) {
        return null;
      }
      if (restored.mode !== "manual") {
        restored.mode = "digital";
      }
      return restored;
    } catch (error) {
      return null;
    }
  }

  function clearSaved() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      /* nothing to do */
    }
  }

  /* ------------------------------------------------------------------------
     Render switch
  ------------------------------------------------------------------------ */

  function render() {
    mainEl.replaceChildren();

    if (!state) {
      document.body.classList.remove("modal-open");
      mainEl.append(renderSetup());
      renderSide();
      return;
    }

    if (!duelView) {
      duelRevealPending = false;
    }

    const pending = Boolean(state.pendingDecision);
    const declaring = Boolean(declareView);

    if (state.phase === "order") {
      mainEl.append(renderOrder());
    } else if (state.phase === "draw") {
      mainEl.append(renderDraw());
    } else if (duelView) {
      // Always show the duel that was just fought, even when it ended the game.
      mainEl.append(renderDuel());
    } else if (state.phase === "raid") {
      mainEl.append(renderRaid());
    } else {
      mainEl.append(renderEnd());
    }

    if (pending) {
      mainEl.append(renderDecisionModal());
    }
    if (declaring) {
      mainEl.append(renderDeclareModal());
    }

    document.body.classList.toggle("modal-open", pending || declaring);
    renderSide();

    if (duelRevealPending) {
      playDuelReveal();
    }
  }

  function panelHead(kicker, title, subtitle) {
    const head = el("div", "panel-head");
    head.append(el("p", "eyebrow", kicker), el("h2", "panel-title", title));
    if (subtitle) {
      head.append(el("p", "panel-sub", subtitle));
    }
    return head;
  }

  /* ------------------------------------------------------------------------
     Setup
  ------------------------------------------------------------------------ */

  function renderSetup() {
    const panel = el("section", "panel setup-panel");
    panel.append(
      panelHead(
        "Round 0",
        "Set the table",
        "Three to ten players, one deck, and a wrapped gift each. Names are prefilled with the family — edit them however you like."
      )
    );

    const form = el("form", "setup-form");
    form.noValidate = true;

    const namesGrid = el("div", "name-grid");

    function paintNames() {
      namesGrid.replaceChildren();
      draft.names.forEach((value, index) => {
        const field = el("label", "name-field");
        field.append(el("span", "name-label", `Player ${index + 1}`));
        const input = el("input", "input");
        input.type = "text";
        input.value = value;
        input.maxLength = 24;
        input.autocomplete = "off";
        input.spellcheck = false;
        input.addEventListener("input", () => {
          draft.names[index] = input.value;
        });
        input.addEventListener("keydown", (event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            form.requestSubmit();
          }
        });
        field.append(input);
        namesGrid.append(field);
      });
    }

    paintNames();

    form.append(
      selectField("player-count", "Players", playerCountOptions(), String(draft.names.length), (value) => {
        resizeDraft(Number(value));
        paintNames();
      })
    );

    const namesField = el("div", "field");
    namesField.append(el("span", "field-label", "Names"), namesGrid);
    form.append(namesField);

    const rulesRow = el("div", "rules-row");
    rulesRow.append(
      selectField("defender-swap", "Defender's reward", [
        ["standard", "No gift swap — seat only"],
        ["variant", "Option to swap and retire"]
      ], draft.rules.defenderSwap ? "variant" : "standard", (value) => {
        draft.rules.defenderSwap = value === "variant";
      })
    );
    form.append(rulesRow);

    form.append(
      el(
        "p",
        "field-note",
        "Round 1 ties: draw one card each and keep the poker hands as dealt. Duel ties: deal one extra card each and compare the best five, until one hand is clearly stronger."
      ),
      el(
        "p",
        "field-note",
        "With the option to swap and retire, a defending winner may trade gifts and leave the game instead of keeping the gift and staying."
      ),
      el(
        "p",
        "field-note",
        "No rematches: the same two players can't duel twice in a row. When only two remain, that ends the game after one duel."
      )
    );

    const errorEl = el("p", "form-error");
    errorEl.hidden = true;
    errorEl.setAttribute("role", "alert");
    form.append(errorEl);

    const manualToggle = el("label", "check check--mode");
    const manualInput = document.createElement("input");
    manualInput.type = "checkbox";
    manualInput.id = "manual-mode";
    manualInput.checked = Boolean(draft.manual);
    const manualBox = el("span", "check-box");
    manualBox.append(svgIcon("check"));
    const manualText = el("span", "check-text");
    manualText.append(
      el("strong", null, "Play with real cards"),
      document.createElement("br"),
      document.createTextNode(
        "Enter the seat order from the real hands, then declare each duel. The cards decide; the app keeps the gifts and the saga."
      )
    );
    manualToggle.append(manualInput, manualBox, manualText);
    form.append(manualToggle);

    const submit = el("button", "btn btn-primary btn-wide");
    submit.type = "submit";
    const submitLabel = el("span", null, draft.manual ? "Enter the seat order" : "Deal The Draw");
    submit.append(svgIcon(draft.manual ? "people" : "cards"), submitLabel);
    form.append(submit);

    manualInput.addEventListener("change", () => {
      draft.manual = manualInput.checked;
      submitLabel.textContent = draft.manual ? "Enter the seat order" : "Deal The Draw";
      submit.replaceChild(svgIcon(draft.manual ? "people" : "cards"), submit.firstChild);
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      beginGame(errorEl);
    });

    panel.append(form);

    const note = el("p", "panel-note");
    note.append(
      document.createTextNode("One device sits on the table and runs the bookkeeping. The gifts stay real. "),
      linkTo("index.html#play", "Read the full rules"),
      document.createTextNode(".")
    );
    panel.append(note);

    return panel;
  }

  function playerCountOptions() {
    const options = [];
    for (let count = G.MIN_PLAYERS; count <= G.MAX_PLAYERS; count += 1) {
      options.push([String(count), count === G.MAX_PLAYERS ? `${count} players — full deck` : `${count} players`]);
    }
    return options;
  }

  function selectField(id, labelText, options, value, onChange) {
    const field = el("div", "field");
    const label = el("label", "field-label", labelText);
    label.htmlFor = id;
    const select = el("select", "input");
    select.id = id;
    options.forEach(([optionValue, optionText]) => {
      const option = document.createElement("option");
      option.value = optionValue;
      option.textContent = optionText;
      option.selected = optionValue === value;
      select.append(option);
    });
    select.addEventListener("change", () => onChange(select.value));
    field.append(label, select);
    return field;
  }

  function linkTo(href, text) {
    const link = el("a", "inline-link", text);
    link.href = href;
    return link;
  }

  function beginGame(errorEl) {
    const names = draft.names.map((name, index) => String(name || "").trim() || `Player ${index + 1}`);
    draft.names = names;

    try {
      state = G.createGame({ names, rules: draft.rules, mode: draft.manual ? "manual" : "digital" });

      if (draft.manual) {
        duelView = null;
        declareView = null;
        draft.gifts = [];
        save();
        render();
        announce("Enter the seat order from the real cards.");
        return;
      }

      G.startDraw(state);
      duelView = null;
      draft.gifts = [];
      save();
      render();
      announce(`The Draw is dealt. ${G.rankOrder(state)[0].name} takes the Ace seat.`);
    } catch (error) {
      if (errorEl) {
        errorEl.hidden = false;
        errorEl.textContent = error.message;
      } else {
        showToast(error.message);
      }
    }
  }

  /* ------------------------------------------------------------------------
     Manual seat order
  ------------------------------------------------------------------------ */

  function renderOrder() {
    const panel = el("section", "panel setup-panel");
    panel.append(
      panelHead(
        "Real cards",
        "Enter the seat order",
        "Deal the hands at the table, then set each seat here. The strongest hand takes the Ace seat, and the Ace picks first."
      )
    );

    const form = el("form", "order-form");
    const list = el("div", "order-list");
    const current = G.rankOrder(state);
    const selects = [];

    current.forEach((player, index) => {
      const row = el("label", "order-row");
      row.append(el("span", "seat-chip", P.seatLabel(index + 1)));
      const select = el("select", "input");
      state.players.forEach((candidate) => {
        const option = document.createElement("option");
        option.value = candidate.id;
        option.textContent = candidate.name;
        option.selected = candidate.id === player.id;
        select.append(option);
      });
      row.append(select);
      list.append(row);
      selects.push(select);
    });

    // Picking a player who is already in another seat swaps the two players.
    // Setting the other select programmatically does not fire its change event,
    // so this cannot cascade.
    const swapSeat = (changed) => {
      const next = changed.value;
      const previous = changed.dataset.current;
      if (next === previous) {
        return;
      }
      changed.dataset.current = next;

      const other = selects.find((select) => select !== changed && select.value === next);
      if (!other) {
        return;
      }

      other.value = previous;
      other.dataset.current = previous;

      [changed, other].forEach((select) => {
        const row = select.closest(".order-row");
        if (!row) {
          return;
        }
        row.classList.remove("is-swapped");
        void row.offsetWidth;
        row.classList.add("is-swapped");
        window.setTimeout(() => row.classList.remove("is-swapped"), 650);
      });
    };

    selects.forEach((select) => {
      select.dataset.current = select.value;
      select.addEventListener("change", () => swapSeat(select));
    });

    form.append(list);
    form.append(el("p", "order-hint", "Choosing a player who is already in another seat swaps the two."));

    const errorEl = el("p", "form-error");
    errorEl.hidden = true;
    errorEl.setAttribute("role", "alert");
    form.append(errorEl);

    const submit = button("btn btn-primary btn-wide", "Start the game", "cards");
    submit.type = "submit";
    form.append(submit);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const order = [...form.querySelectorAll("select")].map((select) => select.value);
      try {
        G.startManualDraw(state, order);
        draft.gifts = [];
        save();
        render();
        announce("The seat order is set. Label the gifts as they open.");
      } catch (error) {
        errorEl.hidden = false;
        errorEl.textContent = error.message;
      }
    });

    panel.append(form);
    panel.append(
      el(
        "p",
        "panel-note",
        "Every gift is opened before the Raid. The app keeps the seats, the swaps, and the saga; the cards decide the rest."
      )
    );

    return panel;
  }

  /* ------------------------------------------------------------------------
     The Draw
  ------------------------------------------------------------------------ */

  function cardCorner(card, bottom) {
    const corner = el("div", "card-corner" + (bottom ? " card-corner--bottom" : ""));
    corner.append(el("span", "card-rank", card.rank), el("span", "card-suit-small", card.suit));
    return corner;
  }

  function cardSlot(card, revealed) {
    const slot = el("div", "card-slot");
    slot.setAttribute("role", "img");
    slot.setAttribute("aria-label", card ? P.cardLabel(card) : "Face-down card");

    const inner = el("div", "card-inner");
    const back = el("div", "card-face card-back");
    back.setAttribute("aria-hidden", "true");
    inner.append(back);

    if (card) {
      const front = el("div", "card-face card-front" + (card.red ? " is-red" : ""));
      front.setAttribute("aria-hidden", "true");
      const center = el("div", "card-center", card.suit);
      front.append(cardCorner(card, false), center, cardCorner(card, true));
      inner.append(front);
    }

    slot.append(inner);
    if (revealed) {
      slot.classList.add("is-revealed");
    }
    return slot;
  }

  function miniCard(card, large) {
    const node = el("span", `mini-card${large ? " mini-card--lg" : ""}${card.red ? " is-red" : ""}`);
    node.append(el("span", "mini-rank", card.rank), el("span", "mini-suit", card.suit));
    node.setAttribute("role", "img");
    node.setAttribute("aria-label", P.cardLabel(card));
    return node;
  }

  function renderDraw() {
    const panel = el("section", "panel draw-panel");
    panel.append(
      panelHead(
        "Round 1",
        "The Draw",
        "Strongest hand takes the Ace seat, then the King, the Queen, and on down. The Ace picks first."
      )
    );

    if (state.tiebreakUsed) {
      panel.append(
        el("p", "panel-note panel-note--tight", "A tie was settled by drawing a single card. The poker hands stand as dealt.")
      );
    }

    const order = G.rankOrder(state);
    const list = el("ol", "draw-list");
    order.forEach((player, index) => {
      // The last seat is always last to pick, so give it a plain "Last" tag
      // rather than an ordinal that implies a fixed pick number.
      const isLast = index === order.length - 1;
      const row = el("li", `draw-row${index === 0 ? " is-top" : ""}`);
      row.style.setProperty("--row-index", String(index));
      row.append(el("span", "seat-chip draw-seat", P.seatLabel(player.rank)));

      const info = el("div", "draw-info");
      info.append(el("span", "draw-name", player.name));
      if (player.handName) {
        info.append(el("span", "draw-hand", player.handName));
      } else if (state.mode === "manual") {
        info.append(el("span", "draw-hand", "Seat set by the real cards"));
      }
      info.append(el("span", "pick-tag", isLast ? "Last" : `${ordinal(index + 1)} pick`));
      if (player.tiebreak && player.tiebreak.length) {
        info.append(
          el("span", "draw-tie", `Tie-break: ${player.tiebreak.map((card) => `${card.rank}${card.suit}`).join(", ")}`)
        );
      }
      row.append(info);

      if (player.hand.length) {
        const cards = el("div", "mini-hand");
        player.hand.forEach((card) => cards.append(miniCard(card)));
        row.append(cards);
      }

      list.append(row);
    });
    panel.append(list);

    const giftStep = el("div", "gift-step");
    const giftHead = el("div", "gift-head");
    giftHead.append(
      el("h3", "step-title", "Gifts, opened"),
      el("p", "step-note", "Optional: label each gift so the raid log reads like the real table. Leave it blank for Gift 1, Gift 2, and so on.")
    );
    giftStep.append(giftHead);

    const giftList = el("div", "gift-list");
    G.rankOrder(state).forEach((player, index) => {
      const row = el("label", "gift-row");
      row.append(el("span", "gift-who", `${P.seatLabel(player.rank)} · ${player.name}`));
      const input = el("input", "input gift-input");
      input.type = "text";
      input.maxLength = 32;
      input.autocomplete = "off";
      input.placeholder = `Gift ${index + 1}`;
      input.value = draft.gifts[index] || "";
      input.addEventListener("input", () => {
        draft.gifts[index] = input.value;
      });
      row.append(input);
      giftList.append(row);
    });
    giftStep.append(giftList);

    const actions = el("div", "panel-actions");
    const beginRaid = button("btn btn-primary", "Begin The Raid", "horn");
    beginRaid.addEventListener("click", () => {
      G.assignGifts(state, draft.gifts);
      save();
      render();
      announce(`The Raid begins. ${G.playerById(state, state.actorId).name} holds the Ace seat and acts first.`);
      focusFirst([".target-btn", "#pass-btn"]);
    });

    if (state.mode === "manual") {
      const editOrder = button("btn btn-outline btn-small", "Edit seat order", "people");
      editOrder.addEventListener("click", () => {
        G.editSeatOrder(state);
        save();
        render();
        announce("Edit the seat order from the real cards.");
      });
      actions.append(beginRaid, editOrder);
    } else {
      const redeal = el("button", "btn btn-outline btn-small");
      redeal.type = "button";
      const redealLabel = el("span", null, "Redeal the Draw");
      redeal.append(svgIcon("cards"), redealLabel);

      let redealArmed = false;
      let redealTimer = 0;
      redeal.addEventListener("click", () => {
        if (!redealArmed) {
          redealArmed = true;
          redealLabel.textContent = "Tap again to redeal";
          redeal.classList.add("is-armed");
          announce("Tap again to redeal the Draw.");
          window.clearTimeout(redealTimer);
          redealTimer = window.setTimeout(() => {
            redealArmed = false;
            redealLabel.textContent = "Redeal the Draw";
            redeal.classList.remove("is-armed");
          }, 4000);
          return;
        }

        window.clearTimeout(redealTimer);
        G.startDraw(state);
        draft.gifts = [];
        save();
        render();
        announce("The Draw has been redealt.");
      });

      actions.append(beginRaid, redeal);
    }
    giftStep.append(actions);
    panel.append(giftStep);

    return panel;
  }

  /* ------------------------------------------------------------------------
     The Raid
  ------------------------------------------------------------------------ */

  function renderRaid() {
    const actor = G.playerById(state, state.actorId);
    const panel = el("section", "panel raid-panel");

    if (!actor) {
      panel.append(panelHead("The Raid", "The table is quiet", "There is no active seat to act."));
      return panel;
    }

    panel.append(
      panelHead("Round 2", "The Raid", "Challenge a lower active seat for their gift — or pass and retire with yours.")
    );

    const status = el("div", "raid-status");
    status.append(el("span", "seat-chip", P.seatLabel(actor.rank)));
    const statusText = el("div", "raid-status-text");
    const firstLine = el("p", "raid-status-line");
    firstLine.append(el("strong", null, actor.name), document.createTextNode(` holds the ${G.seatWord(actor.rank)} seat and acts next.`));
    const giftLine = el("p", "raid-status-gift");
    giftLine.append(
      document.createTextNode("Holding "),
      giftTag(actor.gift ? actor.gift.label : "a gift"),
      document.createTextNode(".")
    );
    statusText.append(firstLine, giftLine);
    status.append(statusText);
    panel.append(status);

    const targets = G.legalTargets(state, actor.id);

    // Name the opponent who is barred by the no-rematch rule, so the missing
    // target is explained rather than simply absent.
    let rematchOpponent = null;
    if (state.lastDuel) {
      const otherId =
        state.lastDuel.a === actor.id
          ? state.lastDuel.b
          : state.lastDuel.b === actor.id
            ? state.lastDuel.a
            : null;
      const other = otherId ? G.playerById(state, otherId) : null;
      if (other && other.active && other.rank > actor.rank) {
        rematchOpponent = other;
      }
    }

    if (targets.length) {
      panel.append(
        el(
          "p",
          "raid-hint",
          targets.length === 1
            ? "Challenge the lower active seat, or pass."
            : `Challenge one of the ${targets.length} lower active seats, or pass.`
        )
      );
    } else if (rematchOpponent) {
      panel.append(
        el(
          "p",
          "raid-hint raid-hint--none",
          `You can't challenge ${rematchOpponent.name} twice in a row. Pass and retire.`
        )
      );
    } else {
      panel.append(
        el("p", "raid-hint raid-hint--none", "No lower active seats are left. The only move is to pass and retire.")
      );
    }

    // Keep the barred opponent visible, but disabled and faded, in seat order.
    const candidates = targets.map((player) => ({ player, blocked: false }));
    if (rematchOpponent) {
      candidates.push({ player: rematchOpponent, blocked: true });
    }
    candidates.sort((a, b) => a.player.rank - b.player.rank);

    if (candidates.length) {
      const list = el("div", "target-list");
      candidates.forEach(({ player: target, blocked }) => {
        const targetButton = el("button", `target-btn${blocked ? " target-btn--blocked" : ""}`);
        targetButton.type = "button";
        targetButton.disabled = blocked;
        targetButton.append(el("span", "seat-chip", P.seatLabel(target.rank)));

        const text = el("span", "target-text");
        const holdingLine = el("span");
        holdingLine.append(
          document.createTextNode(" holding "),
          giftTag(target.gift ? target.gift.label : "a gift")
        );
        text.append(el("strong", null, target.name), holdingLine);
        targetButton.append(text);

        if (blocked) {
          targetButton.append(el("span", "target-blocked-tag", "No rematch"));
        } else {
          targetButton.append(svgIcon("swap"));
          targetButton.addEventListener("click", () => runChallenge(actor, target));
        }

        list.append(targetButton);
      });
      panel.append(list);
    }

    const passButton = el("button", "btn btn-outline btn-pass");
    passButton.type = "button";
    passButton.id = "pass-btn";
    passButton.append(
      svgIcon("door"),
      document.createTextNode("Pass & retire with "),
      giftTag(actor.gift ? actor.gift.label : "your gift")
    );
    passButton.addEventListener("click", () => {
      const name = actor.name;
      G.pass(state, actor.id);
      save();
      render();
      announce(`${name} retires.`);
      focusFirst([".target-btn", "#pass-btn"]);
    });
    panel.append(passButton);

    return panel;
  }

  function runChallenge(actor, target) {
    if (state.mode === "manual") {
      declareView = { actorId: actor.id, targetId: target.id };
      render();
      return;
    }

    try {
      duelView = G.challenge(state, actor.id, target.id);
      duelRevealPending = Boolean(duelView.duel) && !prefersReducedMotion();
      save();
      render();

      if (duelView.pendingDefender) {
        announce(`${target.name} wins the duel. Defender, choose whether to swap and retire.`);
      } else {
        announce(
          duelView.challengerWins
            ? `${actor.name} wins the duel and retires with the gift.`
            : `${target.name} wins the duel. The seats swap.`
        );
        focusFirst(["#next-turn"]);
      }
    } catch (error) {
      showToast(error.message);
    }
  }

  function renderDuel() {
    const { duel, actor, target, challengerWins } = duelView;
    const manual = !duel;
    const reveal = duelRevealPending && !manual;
    const pending = Boolean(state.pendingDecision);
    const swapped = duelView.defenderChoice === "swap";
    const panel = el("section", "panel raid-panel");
    panel.append(
      panelHead(
        "The duel",
        "Two hands, one gift",
        manual
          ? "Played with real cards. The table declared the winner."
          : "The challenger's hand against the defender's. Stronger hand takes it."
      )
    );

    const duelEl = el("div", "duel");
    if (manual) {
      duelEl.append(manualSide("Challenger", actor, challengerWins, duelView.challengerSeat));
      duelEl.append(el("div", "duel-vs", "VS"));
      duelEl.append(manualSide("Defender", target, !challengerWins, duelView.defenderSeat));
    } else {
      duelEl.append(
        duelSide(
          "Challenger",
          actor,
          duel.challengerCards,
          duel.challengerResult,
          challengerWins,
          duelView.challengerSeat,
          duel.extraCards,
          reveal
        )
      );
      duelEl.append(el("div", "duel-vs", "VS"));
      duelEl.append(
        duelSide(
          "Defender",
          target,
          duel.targetCards,
          duel.targetResult,
          !challengerWins,
          duelView.defenderSeat,
          duel.extraCards,
          reveal
        )
      );
    }
    panel.append(duelEl);

    const outcome = el("div", `outcome ${challengerWins ? "outcome--win" : "outcome--lose"}`);
    outcome.append(el("p", "outcome-title", challengerWins ? `${actor.name} wins the duel` : `${target.name} wins the duel`));

    const winner = challengerWins ? actor : target;
    const loser = challengerWins ? target : actor;

    const outcomeText = el("p", "outcome-text");
    if (challengerWins) {
      outcomeText.append(
        document.createTextNode(`Gifts swap, and ${winner.name} retires with `),
        giftTag(winner.gift ? winner.gift.label : "the better gift"),
        document.createTextNode(".")
      );
    } else if (pending) {
      outcomeText.append(
        document.createTextNode(
          `${target.name} takes the ${G.seatWord(target.rank)} seat. The defender is deciding whether to swap and retire.`
        )
      );
    } else if (swapped) {
      outcomeText.append(
        document.createTextNode(`${target.name} trades gifts and retires with `),
        giftTag(target.gift ? target.gift.label : "the other gift"),
        document.createTextNode(`. ${actor.name} keeps `),
        giftTag(actor.gift ? actor.gift.label : "the gift"),
        document.createTextNode(` and stays at the ${G.seatWord(actor.rank)}.`)
      );
    } else {
      outcomeText.append(
        document.createTextNode(
          `No gifts swap. ${winner.name} and ${loser.name} trade seats — ${winner.name} is now the ${G.seatWord(winner.rank)}.`
        )
      );
    }
    outcome.append(outcomeText);

    if (duel && duel.fallback) {
      outcome.append(
        el("p", "outcome-text outcome-text--note", "Even after ten extra cards the hands were level, so the defender takes it.")
      );
    } else if (duel && duel.extraCards > 0) {
      outcome.append(
        el(
          "p",
          "outcome-text outcome-text--note",
          `The five-card hands tied; ${duel.extraCards === 1 ? "one extra card" : `${duel.extraCards} extra cards`} each settled it.`
        )
      );
    }
    if (state.phase === "end") {
      const keeper = G.playerById(state, state.winnerId);
      const finalLine = el("p", "outcome-text outcome-text--final");
      finalLine.append(
        document.createTextNode(
          `That was the last challenge. ${keeper ? keeper.name : "The last active seat"} is the last seat standing — and inherits the title `
        ),
        term("Keeper of the Boar"),
        document.createTextNode(".")
      );
      outcome.append(finalLine);
    }
    if (reveal) {
      outcome.classList.add("is-hidden");
    }
    panel.append(outcome);

    if (!pending) {
      const next = button("btn btn-primary", state.phase === "end" ? "See the results" : "Next turn", "arrow");
      next.id = "next-turn";
      next.addEventListener("click", () => {
        duelView = null;
        render();
        focusFirst([".target-btn", "#pass-btn", ".btn-primary"]);
      });
      const nextRow = el("div", "panel-actions");
      nextRow.append(next);
      if (reveal) {
        nextRow.classList.add("is-hidden");
      }
      panel.append(nextRow);
    }

    return panel;
  }

  /* ------------------------------------------------------------------------
     The defender's decision
  ------------------------------------------------------------------------ */

  function renderDecisionModal() {
    const pending = state.pendingDecision;
    const defender = G.playerById(state, pending.defenderId);
    const challenger = G.playerById(state, pending.challengerId);

    const overlay = el("div", "modal-overlay");
    const dialog = el("div", "modal");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "decision-title");
    dialog.setAttribute("aria-describedby", "decision-desc");

    if (!defender || !challenger) {
      dialog.append(el("h2", "modal-title", "The duel is missing its players."));
      overlay.append(dialog);
      return overlay;
    }

    const defenderGift = defender.gift ? defender.gift.label : "your gift";
    const challengerGift = challenger.gift ? challenger.gift.label : "their gift";

    dialog.append(el("p", "eyebrow", "Defender’s call"));
    dialog.append(el("h2", "modal-title", `${defender.name} wins the duel.`));

    const modalDesc = el("p", "modal-desc");
    modalDesc.append(
      document.createTextNode(`${defender.name} holds the ${G.seatWord(defender.rank)} seat now. Keep the gift and stay in `),
      term("The Raid"),
      document.createTextNode(", or swap gifts and retire with the other one.")
    );
    dialog.append(modalDesc);

    const options = el("div", "modal-options");

    const keep = el("button", "modal-option");
    keep.type = "button";
    keep.append(el("span", "modal-option-label", "Keep and stay"));
    keep.append(giftTag(defenderGift, true));
    const keepNote = el("span");
    keepNote.append(
      document.createTextNode("Stay in "),
      term("The Raid"),
      document.createTextNode(` at the ${G.seatWord(defender.rank)} seat.`)
    );
    keep.append(keepNote);
    keep.addEventListener("click", () => resolveDecision("keep"));

    const swap = el("button", "modal-option modal-option--swap");
    swap.type = "button";
    swap.append(el("span", "modal-option-label", "Swap and retire"));
    swap.append(giftTag(challengerGift, true));
    const swapNote = el("span");
    swapNote.append(
      document.createTextNode(`Leave the game with it. ${challenger.name} stays with `),
      giftTag(defenderGift),
      document.createTextNode(".")
    );
    swap.append(swapNote);
    swap.addEventListener("click", () => resolveDecision("swap"));

    options.append(keep, swap);
    dialog.append(options);
    dialog.append(el("p", "modal-note", "Escape keeps your gift."));

    dialog.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        resolveDecision("keep");
        return;
      }
      if (event.key === "Tab") {
        event.preventDefault();
        (document.activeElement === keep ? swap : keep).focus();
      }
    });

    overlay.append(dialog);
    window.requestAnimationFrame(() => keep.focus());
    return overlay;
  }

  function resolveDecision(choice) {
    const pending = state.pendingDecision;
    if (!pending) {
      return;
    }

    const defender = G.playerById(state, pending.defenderId);
    const defenderName = defender ? defender.name : "The defender";

    try {
      G.resolveDefenderDecision(state, choice);
      if (duelView) {
        duelView.defenderChoice = choice;
      }
      save();
      render();
      announce(
        choice === "swap"
          ? `${defenderName} swaps gifts and retires.`
          : `${defenderName} keeps the gift and stays.`
      );
      focusFirst(["#next-turn"]);
    } catch (error) {
      showToast(error.message);
    }
  }

  function duelSide(role, player, cards, result, won, seatLabel, extraCards, reveal) {
    const side = el("div", "duel-side");
    if (won) {
      side.dataset.winner = "true";
      if (!reveal) {
        side.classList.add("is-winner");
      }
    }
    side.append(el("span", "duel-role", role));

    const nameLine = el("p", "duel-name");
    nameLine.append(el("strong", null, player.name), el("span", "seat-chip", seatLabel || P.seatLabel(player.rank)));
    side.append(nameLine);

    const hand = el("div", "duel-cards");
    cards.forEach((card) => hand.append(cardSlot(card, !reveal)));
    side.append(hand);

    const handName = el("p", "duel-hand-name", result.name);
    const tieNote =
      extraCards > 0
        ? el("p", "duel-tie-note", `${extraCards} extra card${extraCards === 1 ? "" : "s"} each — best five`)
        : null;

    if (reveal) {
      handName.classList.add("is-hidden");
      if (tieNote) {
        tieNote.classList.add("is-hidden");
      }
    }

    side.append(handName);
    if (tieNote) {
      side.append(tieNote);
    }
    return side;
  }

  function manualSide(role, player, won, seatLabel) {
    const side = el("div", `duel-side${won ? " is-winner" : ""}`);
    side.append(el("span", "duel-role", role));

    const nameLine = el("p", "duel-name");
    nameLine.append(el("strong", null, player.name), el("span", "seat-chip", seatLabel || P.seatLabel(player.rank)));
    side.append(nameLine);

    const giftLine = el("p", "duel-hand-name");
    giftLine.append(
      document.createTextNode("Holding "),
      giftTag(player.gift ? player.gift.label : "a gift")
    );
    side.append(giftLine);

    return side;
  }

  // Reveal the dealt duel one card at a time, then show the result. Tie-break
  // cards flip in as their own pair before the outcome appears.
  function playDuelReveal() {
    duelRevealPending = false;

    const panel = document.querySelector(".raid-panel");
    const sides = Array.from(document.querySelectorAll(".duel-side"));

    const finish = () => {
      if (!panel || !document.body.contains(panel)) {
        return;
      }
      panel.querySelectorAll(".is-hidden").forEach((node) => node.classList.remove("is-hidden"));
      panel
        .querySelectorAll(".duel-side[data-winner='true']")
        .forEach((side) => side.classList.add("is-winner"));
    };

    if (!panel || sides.length !== 2) {
      finish();
      return;
    }

    const challenger = Array.from(sides[0].querySelectorAll(".card-slot"));
    const defender = Array.from(sides[1].querySelectorAll(".card-slot"));
    const base = 5;
    const extraPairs = Math.max(0, Math.min(challenger.length, defender.length) - base);

    if (prefersReducedMotion()) {
      challenger.concat(defender).forEach((slot) => slot.classList.add("is-revealed"));
      finish();
      return;
    }

    const timers = [];
    const schedule = (fn, delay) => {
      timers.push(
        window.setTimeout(() => {
          if (!document.body.contains(panel)) {
            timers.forEach((timer) => window.clearTimeout(timer));
            return;
          }
          fn();
        }, delay)
      );
    };

    let delay = 60;
    const stagger = 75;

    for (let i = 0; i < base; i += 1) {
      const slot = challenger[i];
      if (slot) {
        schedule(() => slot.classList.add("is-revealed"), delay);
      }
      delay += stagger;
    }

    delay += 100;

    for (let i = 0; i < base; i += 1) {
      const slot = defender[i];
      if (slot) {
        schedule(() => slot.classList.add("is-revealed"), delay);
      }
      delay += stagger;
    }

    for (let i = 0; i < extraPairs; i += 1) {
      delay += 450;
      const extraChallenger = challenger[base + i];
      const extraDefender = defender[base + i];
      if (extraChallenger) {
        schedule(() => extraChallenger.classList.add("is-revealed"), delay);
      }
      delay += 100;
      if (extraDefender) {
        schedule(() => extraDefender.classList.add("is-revealed"), delay);
      }
      delay += 100;
    }

    delay += 420;
    schedule(finish, delay);
  }

  /* ------------------------------------------------------------------------
     Declaring a real-card duel
  ------------------------------------------------------------------------ */

  function renderDeclareModal() {
    const actor = G.playerById(state, declareView.actorId);
    const target = G.playerById(state, declareView.targetId);

    const overlay = el("div", "modal-overlay");
    const dialog = el("div", "modal");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "declare-title");
    dialog.setAttribute("aria-describedby", "declare-desc");

    if (!actor || !target) {
      dialog.append(el("h2", "modal-title", "The duel is missing its players."));
      overlay.append(dialog);
      return overlay;
    }

    dialog.append(el("p", "eyebrow", "Real cards"));
    dialog.append(el("h2", "modal-title", "Who won the challenge?"));
    const desc = el("p", "modal-desc");
    desc.id = "declare-desc";
    desc.append(
      document.createTextNode(
        `${actor.name} (${G.seatWord(actor.rank)}) challenged ${target.name} (${G.seatWord(target.rank)}). Declare the winner as the cards decided.`
      )
    );
    dialog.append(desc);

    const options = el("div", "modal-options");

    const challenger = el("button", "modal-option declare-option");
    challenger.type = "button";
    challenger.append(el("span", "modal-option-label", "Challenger won"));
    challenger.append(el("strong", null, actor.name));
    const challengerNote = el("span");
    challengerNote.append(
      document.createTextNode(`${G.seatWord(actor.rank)} seat · holding `),
      giftTag(actor.gift ? actor.gift.label : "a gift")
    );
    challenger.append(challengerNote);

    const defender = el("button", "modal-option declare-option");
    defender.type = "button";
    defender.append(el("span", "modal-option-label", "Defender won"));
    defender.append(el("strong", null, target.name));
    const defenderNote = el("span");
    defenderNote.append(
      document.createTextNode(`${G.seatWord(target.rank)} seat · holding `),
      giftTag(target.gift ? target.gift.label : "a gift")
    );
    defender.append(defenderNote);

    challenger.addEventListener("click", () => resolveDeclaration("challenger"));
    defender.addEventListener("click", () => resolveDeclaration("defender"));

    options.append(challenger, defender);
    dialog.append(options);
    dialog.append(el("p", "modal-note", "Escape cancels and returns to the table."));

    dialog.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        cancelDeclaration();
        return;
      }
      if (event.key === "Tab") {
        event.preventDefault();
        (document.activeElement === challenger ? defender : challenger).focus();
      }
    });

    overlay.append(dialog);
    window.requestAnimationFrame(() => challenger.focus());
    return overlay;
  }

  function resolveDeclaration(winner) {
    const pending = declareView;
    if (!pending) {
      return;
    }

    const actor = G.playerById(state, pending.actorId);
    const target = G.playerById(state, pending.targetId);
    if (!actor || !target) {
      declareView = null;
      render();
      return;
    }

    try {
      duelView = G.declareChallenge(state, actor.id, target.id, winner);
      duelRevealPending = false;
      declareView = null;
      save();
      render();
      announce(`${winner === "challenger" ? actor.name : target.name} wins the challenge.`);
      focusFirst(["#next-turn"]);
    } catch (error) {
      showToast(error.message);
    }
  }

  function cancelDeclaration() {
    declareView = null;
    render();
    focusFirst([".target-btn", "#pass-btn"]);
  }

  /* ------------------------------------------------------------------------
     The Keep
  ------------------------------------------------------------------------ */

  function renderEnd() {
    const winner = G.playerById(state, state.winnerId);
    const panel = el("section", "panel panel--dark end-panel");

    const badge = el("span", "end-badge");
    badge.append(svgIcon("crown"));
    panel.append(badge);

    panel.append(el("p", "eyebrow eyebrow--light", "The Keep"));
    panel.append(el("h2", "end-title", `${winner ? winner.name : "The last seat"} is the Keeper of the Boar.`));
    const endSub = el("p", "end-sub");
    endSub.append(
      document.createTextNode(
        "One active seat remains. Everyone keeps the gift in their hands — and the last seat becomes the "
      ),
      term("Keeper of the Boar"),
      document.createTextNode(", chores included.")
    );
    panel.append(endSub);

    const finalList = el("ol", "final-list");
    G.rankOrder(state).forEach((player) => {
      const row = el("li", `final-row${player.id === state.winnerId ? " is-winner" : ""}`);
      row.append(el("span", "seat-chip", P.seatLabel(player.rank)));

      const text = el("span", "final-text");
      const finalGift = el("span", "final-gift");
      if (player.gift) {
        finalGift.append(giftTag(player.gift.label));
      } else {
        finalGift.textContent = "—";
      }
      text.append(el("span", "final-name", player.name), finalGift);
      row.append(text);

      row.append(el("span", "final-state", player.id === state.winnerId ? "Keeper" : "Retired"));
      finalList.append(row);
    });
    panel.append(finalList);

    const tradeNote = el(
      "p",
      "end-trade-note",
      "Can’t take your gift home? The host runs a no-questions trade after the Keep."
    );
    panel.append(tradeNote);

    const actions = el("div", "panel-actions panel-actions--center");
    const again = button("btn btn-primary", "Play again", "cards");
    again.addEventListener("click", playAgain);
    const fresh = button("btn btn-outline btn-small", "New table", "people");
    fresh.addEventListener("click", resetGame);
    const printButton = button("btn btn-outline btn-small", "Print results", "print");
    printButton.addEventListener("click", () => window.print());
    actions.append(again, fresh, printButton);
    panel.append(actions);

    return panel;
  }

  function playAgain() {
    const names = state.players.map((player) => player.name);
    const rules = { defenderSwap: state.rules.defenderSwap };
    const manual = state.mode === "manual";

    state = G.createGame({ names, rules, mode: manual ? "manual" : "digital" });
    duelView = null;
    declareView = null;
    draft.gifts = [];

    if (manual) {
      save();
      render();
      announce("Enter the seat order for the new game.");
      return;
    }

    G.startDraw(state);
    save();
    render();
    announce("A new Draw is dealt.");
  }

  function resetGame() {
    if (state) {
      draft.names = state.players.map((player) => player.name);
      draft.rules = { defenderSwap: state.rules.defenderSwap };
      draft.manual = state.mode === "manual";
    }
    state = null;
    duelView = null;
    declareView = null;
    draft.gifts = [];
    clearSaved();
    render();
    announce("New game. Set the table.");
  }

  /* ------------------------------------------------------------------------
     The side panel: roster, saga, new game
  ------------------------------------------------------------------------ */

  function renderSide() {
    sideEl.replaceChildren();

    if (!state) {
      const help = el("section", "side-card");
      help.append(el("h2", "side-title", "How the table works"));
      const steps = el("ol", "side-steps");
      const stepOne = el("li");
      stepOne.append(document.createTextNode("Set your players and deal "), term("The Draw"), document.createTextNode("."));
      const stepTwo = el("li", null, "The Ace picks first; label the gifts as they open.");
      const stepThree = el("li");
      stepThree.append(document.createTextNode("Run "), term("The Raid"), document.createTextNode(" until one seat remains."));
      steps.append(stepOne, stepTwo, stepThree);
      help.append(steps);
      help.append(linkTo("index.html#play", "Full rules"));
      sideEl.append(help);
      return;
    }

    const roster = el("section", "side-card");
    roster.append(el("h2", "side-title", "The table"));

    const list = el("ol", "roster");
    G.rankOrder(state).forEach((player) => {
      const isActor = player.id === state.actorId && state.phase === "raid";
      const row = el("li", `roster-row${isActor ? " is-actor" : ""}${player.active ? "" : " is-out"}`);
      row.append(el("span", "seat-chip", P.seatLabel(player.rank)));

      const text = el("span", "roster-text");
      text.append(el("span", "roster-name", player.name));
      const rosterGift = el("span", "roster-gift");
      if (player.gift) {
        rosterGift.append(giftTag(player.gift.label));
      } else {
        rosterGift.textContent = state.phase === "draw" ? "Awaiting pick" : "—";
      }
      text.append(rosterGift);
      row.append(text);

      const status = state.phase === "end"
        ? player.id === state.winnerId ? "Keeper" : "Retired"
        : player.active
          ? isActor ? "Turn" : ""
          : "Retired";
      row.append(el("span", "roster-state", status));
      list.append(row);
    });
    roster.append(list);
    sideEl.append(roster);

    const saga = el("section", "side-card");
    saga.append(el("h2", "side-title", "The saga"));
    const log = el("ol", "log");
    const giftLabels = Array.from(
      new Set(state.players.map((player) => (player.gift ? player.gift.label : "")).filter(Boolean))
    );
    state.log.forEach((entry) => {
      const item = el("li", "log-item");
      item.dataset.tone = entry.tone || "note";
      item.append(emphasizeLogText(entry.text, giftLabels));
      log.append(item);
    });
    saga.append(log);
    sideEl.append(saga);

    const actions = el("div", "side-actions");
    const newGame = el("button", "btn btn-outline btn-small btn-wide", "New game");
    newGame.type = "button";
    let armed = false;
    let timer = 0;
    newGame.addEventListener("click", () => {
      if (state && state.phase !== "end" && !armed) {
        armed = true;
        newGame.textContent = "Tap again to start over";
        newGame.classList.add("is-armed");
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          armed = false;
          newGame.textContent = "New game";
          newGame.classList.remove("is-armed");
        }, 4000);
        return;
      }
      resetGame();
    });
    actions.append(newGame);
    sideEl.append(actions);
  }

  /* ------------------------------------------------------------------------
     Focus and celebration
  ------------------------------------------------------------------------ */

  function focusFirst(selectors) {
    for (const selector of selectors) {
      const target = Array.from(document.querySelectorAll(selector)).find((element) => !element.disabled);
      if (target) {
        target.focus({ preventScroll: true });
        return;
      }
    }
  }

  function prefersReducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function celebrate() {
    const canvas = document.getElementById("confetti");
    if (!canvas || prefersReducedMotion()) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const colors = ["#c9a24a", "#e8cf8c", "#9e2b25", "#c4544a", "#1f5a46", "#f7f0e1"];
    const count = width < 560 ? 80 : 130;
    const particles = Array.from({ length: count }, () => {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
      const speed = 6 + Math.random() * 9;
      return {
        x: width / 2 + (Math.random() - 0.5) * width * 0.35,
        y: height * 0.62,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gravity: 0.22 + Math.random() * 0.18,
        w: 4 + Math.random() * 7,
        h: 3 + Math.random() * 5,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.3,
        life: 1,
        decay: 0.006 + Math.random() * 0.006
      };
    });

    const start = performance.now();
    let last = start;

    function frame(now) {
      const delta = Math.min(32, now - last) / 16.67;
      last = now;
      ctx.clearRect(0, 0, width, height);

      let alive = 0;
      particles.forEach((particle) => {
        if (particle.life <= 0) {
          return;
        }
        particle.vy += particle.gravity * delta;
        particle.vx *= Math.pow(0.992, delta);
        particle.x += particle.vx * delta;
        particle.y += particle.vy * delta;
        particle.rotation += particle.spin * delta;
        particle.life -= particle.decay * delta;

        if (particle.life <= 0 || particle.y > height + 60) {
          return;
        }

        alive += 1;
        ctx.save();
        ctx.globalAlpha = Math.min(1, particle.life * 1.6);
        ctx.translate(particle.x, particle.y);
        ctx.rotate(particle.rotation);
        ctx.fillStyle = particle.color;
        ctx.fillRect(-particle.w / 2, -particle.h / 2, particle.w, particle.h);
        ctx.restore();
      });

      if (alive > 0 && now - start < 4000) {
        window.requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    }

    window.requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------------------
     Boot
  ------------------------------------------------------------------------ */

  function boot() {
    const restored = load();
    if (restored) {
      state = restored;
      if (state.phase === "draw") {
        draft.gifts = [];
      }
      if (state.pendingDecision && state.pendingDecision.kind === "defender-swap") {
        const pending = state.pendingDecision;
        const actor = G.playerById(state, pending.challengerId);
        const target = G.playerById(state, pending.defenderId);
        if (actor && target) {
          duelView = {
            challengerWins: false,
            duel: pending.duel || null,
            actor,
            target,
            challengerSeat: pending.challengerSeat,
            defenderSeat: pending.defenderSeat,
            pendingDefender: true
          };
        }
      }
    }

    render();
    document.getElementById("year").textContent = String(new Date().getFullYear());

    if (state && state.phase === "end") {
      celebrate();
    }

    // Keep the active nav link visible when the mobile nav scrolls.
    const activeLink = document.querySelector(".site-nav a.is-active");
    if (activeLink && activeLink.parentElement) {
      const nav = activeLink.parentElement;
      if (nav.scrollWidth > nav.clientWidth) {
        nav.scrollLeft = Math.max(0, activeLink.offsetLeft - 12);
      }
    }

    const header = document.getElementById("site-header");
    window.addEventListener("scroll", () => {
      if (header) {
        header.classList.toggle("is-scrolled", window.scrollY > 14);
      }
    }, { passive: true });

    // Announce a restored game so it is not a silent surprise.
    if (restored) {
      showToast("Welcome back. Your table was restored.");
    }
  }

  boot();
})();
