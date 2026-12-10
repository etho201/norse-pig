/* ==========================================================================
   Norse Pig — page behaviour
   Gift value, scroll reveals, nav state, poker dealer, checklist,
   snowfall, confetti, and print handling.
   ========================================================================== */
(function () {
  "use strict";

  /* Change this one number to update the minimum everywhere on the page. */
  const GIFT_VALUE = 50;

  const P = window.NorsePigPoker;
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const reduceMotion = () => motionQuery.matches;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $all = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  function safeInit(name, fn) {
    try {
      fn();
    } catch (error) {
      console.error(`[Norse Pig] ${name} failed to initialise`, error);
    }
  }

  /* ----------------------------------------------------------------------
     Gift value
  ---------------------------------------------------------------------- */
  function initGiftValue() {
    const value = String(GIFT_VALUE);
    const plusTwenty = String(GIFT_VALUE + 20);
    $all(".giftValue").forEach((el) => {
      el.textContent = value;
    });
    $all(".giftValuePlus20").forEach((el) => {
      el.textContent = plusTwenty;
    });
  }

  /* ----------------------------------------------------------------------
     Scroll reveals
     The html.js class is added here, not in the document head, so the page
     remains fully visible if this script ever fails to load.
  ---------------------------------------------------------------------- */
  function initReveals() {
    const items = $all(".reveal");
    if (!items.length) {
      return;
    }

    if (!("IntersectionObserver" in window) || reduceMotion()) {
      items.forEach((item) => item.classList.add("is-visible"));
      return;
    }

    document.documentElement.classList.add("js");

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) {
            return;
          }
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.05, rootMargin: "0px 0px -6% 0px" }
    );

    items.forEach((item) => observer.observe(item));

    // A belt-and-braces scroll sweep: if a fast scroll ever outruns the
    // observer, anything in the viewport is shown anyway.
    let sweepQueued = false;
    function sweep() {
      sweepQueued = false;
      items.forEach((item) => {
        if (item.classList.contains("is-visible")) {
          return;
        }
        if (item.getBoundingClientRect().top < window.innerHeight * 0.96) {
          item.classList.add("is-visible");
          observer.unobserve(item);
        }
      });
    }
    function queueSweep() {
      if (sweepQueued) {
        return;
      }
      sweepQueued = true;
      window.requestAnimationFrame(sweep);
    }

    window.addEventListener("scroll", queueSweep, { passive: true });
    window.addEventListener("resize", queueSweep, { passive: true });

    // If anything above the fold missed both passes, reveal it after load.
    window.setTimeout(() => {
      items.forEach((item) => {
        if (!item.classList.contains("is-visible") && item.getBoundingClientRect().top < window.innerHeight * 1.1) {
          item.classList.add("is-visible");
          observer.unobserve(item);
        }
      });
    }, 900);
  }

  /* ----------------------------------------------------------------------
     Header shadow + active nav link
  ---------------------------------------------------------------------- */
  function initHeader() {
    const header = $("#site-header");
    const links = $all(".site-nav a");
    const targets = links
      .map((link) => ({
        link,
        section: document.querySelector(link.getAttribute("href"))
      }))
      .filter((target) => target.section);

    let ticking = false;

    function update() {
      const scrollY = window.scrollY || window.pageYOffset || 0;
      if (header) {
        header.classList.toggle("is-scrolled", scrollY > 14);
      }

      const marker = scrollY + Math.min(window.innerHeight * 0.35, 320);
      let current = null;
      targets.forEach((target) => {
        const top = target.section.getBoundingClientRect().top + scrollY;
        if (top <= marker) {
          current = target;
        }
      });

      targets.forEach((target) => {
        const active = Boolean(current) && current.link === target.link;
        target.link.classList.toggle("is-active", active);
        if (active) {
          target.link.setAttribute("aria-current", "location");
        } else {
          target.link.removeAttribute("aria-current");
        }
      });
    }

    function requestUpdate() {
      if (ticking) {
        return;
      }
      ticking = true;
      window.requestAnimationFrame(() => {
        update();
        ticking = false;
      });
    }

    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", requestUpdate, { passive: true });
    update();
  }

  /* ----------------------------------------------------------------------
     Hero “Deal your fate” shortcut
  ---------------------------------------------------------------------- */
  function initDealJump() {
    const trigger = $("[data-deal-jump]");
    const dealer = $("#dealer");
    const dealButton = $("#deal-btn");
    if (!trigger || !dealer || !dealButton) {
      return;
    }

    trigger.addEventListener("click", () => {
      dealer.scrollIntoView({
        behavior: reduceMotion() ? "auto" : "smooth",
        block: "center"
      });

      const delay = reduceMotion() ? 60 : 700;
      window.setTimeout(() => {
        if (!dealButton.disabled) {
          dealButton.click();
        }
      }, delay);
    });
  }

  /* ----------------------------------------------------------------------
     Poker dealer demo
  ---------------------------------------------------------------------- */
  function initDealer() {
    const handEl = $("#your-hand");
    const resultEl = $("#your-result");
    const seatListEl = $("#seat-list");
    const dealButton = $("#deal-btn");
    const dealLabel = $("#deal-label");

    if (!handEl || !resultEl || !seatListEl || !dealButton) {
      return;
    }

    if (!P) {
      resultEl.textContent = "The dealer is offline. Refresh the page, or use a real deck.";
      dealButton.disabled = true;
      return;
    }

    const NAME_BUCKET =
      window.NorsePigFamily &&
      Array.isArray(window.NorsePigFamily.names) &&
      window.NorsePigFamily.names.length
        ? window.NorsePigFamily.names
        : [
            "Erik", "Renee", "Germund", "Carol", "Mike", "Kristina", "Lisa", "Soren",
            "Kaj", "Dakota", "Suzette", "Brandon", "Noah", "Abbey", "Leah", "Crystal",
            "Tristan", "Mackenzie", "Colton"
          ];
    // The game itself supports 3–10 players with one deck. The demo uses
    // 5–8 so the table stays readable while the whole family bucket rotates.
    const TABLE_MIN = 5;
    const TABLE_MAX = 8;
    const SEAT_NAMES = {
      1: "Ace", 2: "King", 3: "Queen", 4: "Jack", 5: "10",
      6: "9", 7: "8", 8: "7", 9: "6", 10: "5"
    };
    const seatName = (place) => SEAT_NAMES[place] || P.seatLabel(place);
    const dealerBadge = $(".dealer-badge");

    function seatFlavour(place, total) {
      const seat = seatName(place);
      if (place === 1) {
        return "You drew the <strong>Ace seat</strong>. First pick of the pile — and first to challenge. The boar approves.";
      }
      if (place === total) {
        return `You drew the <strong>${seat} seat</strong>. Last pick, lowest seat. The underdog seat is a dangerous place to be.`;
      }
      const lineByPlace = {
        2: "Second pick, and a very good view of the drama.",
        3: "A solid middle seat with a target on your back.",
        4: "Fourth pick. Time to get creative.",
        5: "A solid middle seat with a target on your back.",
        6: "Sixth pick. Deep in the pack, and dangerous.",
        7: "Seventh pick. The long-odds seat.",
        8: "Eighth pick. You&rsquo;ll need a little boar luck.",
        9: "Ninth pick. The boar is testing you.",
        10: "Tenth pick. The longest odds in the room."
      };
      return `You drew the <strong>${seat} seat</strong>. ${lineByPlace[place] || "A seat with a story in it."}`;
    }

    let dealing = false;
    let hasDealt = false;

    function cardCorner(card, bottom) {
      const corner = document.createElement("div");
      corner.className = "card-corner" + (bottom ? " card-corner--bottom" : "");

      const rank = document.createElement("span");
      rank.className = "card-rank";
      rank.textContent = card.rank;

      const suit = document.createElement("span");
      suit.className = "card-suit-small";
      suit.textContent = card.suit;

      corner.append(rank, suit);
      return corner;
    }

    function makeCardSlot(card) {
      const slot = document.createElement("div");
      slot.className = "card-slot";
      slot.setAttribute("role", "img");
      slot.setAttribute("aria-label", card ? P.cardLabel(card) : "Face-down card");

      const inner = document.createElement("div");
      inner.className = "card-inner";

      const back = document.createElement("div");
      back.className = "card-face card-back";
      back.setAttribute("aria-hidden", "true");
      inner.append(back);

      if (card) {
        const front = document.createElement("div");
        front.className = "card-face card-front" + (card.red ? " is-red" : "");
        front.setAttribute("aria-hidden", "true");

        const center = document.createElement("div");
        center.className = "card-center";
        center.textContent = card.suit;

        front.append(cardCorner(card, false), center, cardCorner(card, true));
        inner.append(front);
      }

      slot.append(inner);
      return slot;
    }

    function renderIdle() {
      handEl.replaceChildren(...Array.from({ length: 5 }, () => makeCardSlot(null)));
      handEl.setAttribute("aria-label", "Five face-down cards. Press deal to reveal your hand.");
      resultEl.textContent = "Press deal to see your fate.";
      seatListEl.replaceChildren();
    }

    function finishDeal(ranked, hands, players) {
      const yourEntry = ranked.ranked.find((entry) => entry.index === 0);
      if (!yourEntry) {
        return;
      }

      resultEl.innerHTML = seatFlavour(yourEntry.place, players.length);
      handEl.setAttribute(
        "aria-label",
        `Your hand: ${P.handLabel(hands[0])}. ${yourEntry.result.name}. ${seatName(yourEntry.place)} seat.`
      );

      const rows = ranked.ranked.map((entry) => {
        const row = document.createElement("li");
        row.className = "seat-row" + (entry.index === 0 ? " is-you" : "");

        const chip = document.createElement("span");
        chip.className = "seat-chip";
        chip.setAttribute("aria-hidden", "true");
        chip.textContent = P.seatLabel(entry.place);

        const seatForScreenReaders = document.createElement("span");
        seatForScreenReaders.className = "sr-only";
        seatForScreenReaders.textContent = `${seatName(entry.place)} seat, `;

        const name = document.createElement("span");
        name.className = "seat-name";
        name.textContent = players[entry.index];

        const hand = document.createElement("span");
        hand.className = "seat-hand";
        hand.textContent = entry.result.name;

        row.append(chip, seatForScreenReaders, name, hand);
        return row;
      });

      seatListEl.replaceChildren(...rows);

      if (dealLabel) {
        dealLabel.textContent = "Deal again";
      }
      hasDealt = true;
      dealing = false;
      dealButton.disabled = false;
    }

    function deal() {
      if (dealing) {
        return;
      }
      dealing = true;
      dealButton.disabled = true;
      resultEl.textContent = hasDealt ? "The boar reshuffles…" : "The boar is shuffling…";
      seatListEl.replaceChildren();

      const tableSize = TABLE_MIN + Math.floor(Math.random() * (TABLE_MAX - TABLE_MIN + 1));
      const players = ["You", ...P.shuffle(NAME_BUCKET).slice(0, tableSize - 1)];

      if (dealerBadge) {
        dealerBadge.textContent = `${players.length} players`;
      }

      let ranked;
      let hands;
      for (let attempt = 0; attempt < 80; attempt += 1) {
        hands = P.dealHands(players.length, 5);
        ranked = P.rankHands(hands);
        if (!ranked.hasTies) {
          break;
        }
      }

      const slots = hands[0].map((card) => makeCardSlot(card));
      handEl.replaceChildren(...slots);
      handEl.setAttribute("aria-label", "Your hand is being dealt.");

      // Force a style/layout read so the flip transition runs after insertion.
      void handEl.offsetWidth;

      const stagger = reduceMotion() ? 0 : 85;
      slots.forEach((slot, index) => {
        if (reduceMotion()) {
          slot.classList.add("is-revealed");
          return;
        }
        window.setTimeout(() => {
          slot.classList.add("is-revealed");
        }, 40 + index * stagger);
      });

      const settleDelay = reduceMotion() ? 0 : 40 + (slots.length - 1) * stagger + 480;
      window.setTimeout(() => finishDeal(ranked, hands, players), settleDelay);
    }

    renderIdle();
    dealButton.addEventListener("click", deal);
    dealButton.disabled = false;
  }

  /* ----------------------------------------------------------------------
     Gift-readiness checklist
  ---------------------------------------------------------------------- */
  function initChecklist() {
    const card = $(".checklist-card");
    const checks = $all("input[data-check]");
    const meter = $("#check-meter");
    const fill = $("#check-fill");
    const message = $("#check-message");

    if (!card || !checks.length || !meter || !fill || !message) {
      return;
    }

    const total = checks.length;

    function update() {
      const count = checks.filter((check) => check.checked).length;
      const ready = count === total;

      fill.style.width = `${(count / total) * 100}%`;
      meter.setAttribute("aria-valuenow", String(count));
      meter.setAttribute("aria-valuetext", `${count} of ${total} checks complete`);
      message.textContent = ready ? "Boar-approved. Go wrap it." : `${count} of ${total} ready.`;
      card.classList.toggle("is-ready", ready);
    }

    checks.forEach((check) => check.addEventListener("change", update));
    update();
  }

  /* ----------------------------------------------------------------------
     Print: open every <details> so the printed rules are complete.
  ---------------------------------------------------------------------- */
  function initPrint() {
    const allDetails = $all("details");
    const printButtons = $all("[data-print]");
    let savedState = null;

    function openAll() {
      if (!savedState) {
        savedState = allDetails.map((detail) => detail.open);
      }
      allDetails.forEach((detail) => {
        detail.open = true;
      });
    }

    function restore() {
      if (!savedState) {
        return;
      }
      allDetails.forEach((detail, index) => {
        detail.open = savedState[index];
      });
      savedState = null;
    }

    window.addEventListener("beforeprint", openAll);
    window.addEventListener("afterprint", restore);

    printButtons.forEach((button) => {
      button.addEventListener("click", () => {
        openAll();
        window.print();
      });
    });
  }

  /* ----------------------------------------------------------------------
     Skål toast + confetti
  ---------------------------------------------------------------------- */
  const SKAL_LINES = [
    "Skål! The boar is pleased.",
    "Skål! May your hand be full and your receipt be valid.",
    "Skål! To good gifts and better stories.",
    "Skål! The Nisse has been notified.",
    "Skål! May your challenges be bold and your ties be rare.",
    "Skål! Someone hide the good scissors."
  ];

  let confettiRunning = false;

  function launchConfetti() {
    if (reduceMotion() || confettiRunning) {
      return;
    }

    const canvas = $("#confetti");
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    confettiRunning = true;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const colors = ["#c9a24a", "#e8cf8c", "#9e2b25", "#c4544a", "#1f5a46", "#f7f0e1"];
    const count = width < 560 ? 90 : 150;
    const originX = width / 2;
    const originY = height * 0.62;
    const particles = [];

    for (let i = 0; i < count; i += 1) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.45;
      const speed = 6 + Math.random() * 10;
      particles.push({
        x: originX + (Math.random() - 0.5) * width * 0.4,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gravity: 0.22 + Math.random() * 0.18,
        w: 4 + Math.random() * 7,
        h: 3 + Math.random() * 5,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.32,
        life: 1,
        decay: 0.0055 + Math.random() * 0.0055,
        shape: Math.random() < 0.28 ? "circle" : "rect"
      });
    }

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

        if (particle.shape === "circle") {
          ctx.beginPath();
          ctx.arc(0, 0, particle.w / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-particle.w / 2, -particle.h / 2, particle.w, particle.h);
        }

        ctx.restore();
      });

      if (alive > 0 && now - start < 4500) {
        window.requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, width, height);
        confettiRunning = false;
      }
    }

    window.requestAnimationFrame(frame);
  }

  function initSkal() {
    const buttons = $all("[data-skal]");
    const toast = $("#skal-toast");
    if (!buttons.length || !toast) {
      return;
    }

    let toastTimer = 0;

    function showToast(text) {
      toast.textContent = text;
      toast.classList.remove("is-visible");
      void toast.offsetWidth;
      toast.classList.add("is-visible");
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => {
        toast.classList.remove("is-visible");
      }, 3200);
    }

    buttons.forEach((button) => {
      button.addEventListener("click", () => {
        const line = SKAL_LINES[Math.floor(Math.random() * SKAL_LINES.length)];
        showToast(line);
        launchConfetti();
      });
    });
  }

  /* ----------------------------------------------------------------------
     Snowfall in the hero
  ---------------------------------------------------------------------- */
  function initSnow() {
    const canvas = $("#snowfall");
    const hero = $(".hero");
    if (!canvas || !hero || reduceMotion()) {
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    let width = 0;
    let height = 0;
    let flakes = [];
    let running = false;
    let frameId = 0;
    let resizeTimer = 0;

    function makeFlake() {
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        radius: 0.7 + Math.random() * 1.8,
        vy: 0.22 + Math.random() * 0.8,
        vx: (Math.random() - 0.5) * 0.38,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.22 + Math.random() * 0.52,
        gold: Math.random() < 0.18
      };
    }

    function draw(now) {
      ctx.clearRect(0, 0, width, height);
      const seconds = now / 1000;

      flakes.forEach((flake) => {
        flake.y += flake.vy;
        flake.x += flake.vx + Math.sin(seconds + flake.phase) * 0.12;

        if (flake.y > height + 4) {
          flake.y = -4;
          flake.x = Math.random() * width;
        }
        if (flake.x < -6) {
          flake.x = width + 6;
        } else if (flake.x > width + 6) {
          flake.x = -6;
        }

        ctx.beginPath();
        ctx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
        ctx.fillStyle = flake.gold
          ? `rgba(232, 207, 140, ${flake.alpha})`
          : `rgba(247, 240, 225, ${flake.alpha})`;
        ctx.fill();
      });
    }

    function loop(now) {
      if (!running) {
        return;
      }
      draw(now);
      frameId = window.requestAnimationFrame(loop);
    }

    function start() {
      if (running) {
        return;
      }
      running = true;
      frameId = window.requestAnimationFrame(loop);
    }

    function stop() {
      running = false;
      window.cancelAnimationFrame(frameId);
    }

    function resize() {
      const rect = hero.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = Math.max(34, Math.min(90, Math.round(width / 15)));
      flakes = Array.from({ length: count }, makeFlake);
      draw(performance.now());
    }

    function scheduleResize() {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(resize, 160);
    }

    resize();

    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              start();
            } else {
              stop();
            }
          });
        },
        { threshold: 0 }
      );
      observer.observe(hero);
    } else {
      start();
    }

    window.addEventListener("resize", scheduleResize, { passive: true });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        stop();
      } else if (hero.getBoundingClientRect().bottom > 0) {
        start();
      }
    });

    if ("ResizeObserver" in window) {
      const resizeObserver = new ResizeObserver(scheduleResize);
      resizeObserver.observe(hero);
    }
  }

  /* ----------------------------------------------------------------------
     Footer year
  ---------------------------------------------------------------------- */
  function initYear() {
    const year = $("#year");
    if (year) {
      year.textContent = String(new Date().getFullYear());
    }
  }

  /* ----------------------------------------------------------------------
     Boot
  ---------------------------------------------------------------------- */
  function boot() {
    safeInit("gift value", initGiftValue);
    safeInit("scroll reveals", initReveals);
    safeInit("header", initHeader);
    safeInit("deal shortcut", initDealJump);
    safeInit("dealer", initDealer);
    safeInit("checklist", initChecklist);
    safeInit("print", initPrint);
    safeInit("skål", initSkal);
    safeInit("snow", initSnow);
    safeInit("year", initYear);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
