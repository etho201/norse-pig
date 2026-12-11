# Norse Pig

An original Thomsen family Christmas gift exchange — poker luck, a pile of wrapped gifts, and a little Danish hygge — redesigned as a festive site with a rules page, a gift guide, and a digital table.

Deploys to: <https://etho201.github.io/norse-pig/>

## Run it locally

The site is plain HTML, CSS, and JavaScript. There is no build step.

```bash
cd norse-pig
python3 -m http.server 8000
```

Then open:

- <http://localhost:8000/> — the rules and the story of the game.
- <http://localhost:8000/gifts.html> — gift ideas, the anti-lame framework, and the AI prompt.
- <http://localhost:8000/table.html> — the digital table.

Use a local server rather than double-clicking `index.html`; it keeps the Google Fonts, relative image paths, and the print behaviour closer to the GitHub Pages version.

## Gift rules

Every player brings one wrapped gift, with a receipt showing a paid value before tax between $40 and $60 (aim for $45–$55, roughly $50). The gift has to suit anyone at the table, and it stays wrapped until the raid.

- **No screens:** no movies, music, video games, DVDs, Blu-rays, or screen-first gadgets.
- **No board games:** no board games or tabletop games (anything with a rulebook).
- **No clothing:** no jackets, shirts, hoodies, shoes, or anything sized — everyone is a different size.
- **No live animals:** no pets or livestock as gifts.
- **No cash or gift cards:** no cash, gift cards, open vouchers, or IOUs. A specific booked experience counts.
- **Alcohol is allowed:** a sealed bottle is fine. If it lands with someone who can't or doesn't want it, the host runs a no-questions trade at the end.

Need ideas? `gifts.html` has rules-safe examples, the anti-lame test, and a ready-to-paste prompt for any AI assistant.

## The digital table

`table.html` is a companion for the real game, not a replacement. One phone sits on the table and keeps the bookkeeping. It can deal the hands itself, or you can play with real cards and enter the results by hand — see **Play with real cards** below.

1. **Set the table.** Choose 3–10 players. Names are prefilled from `family.js`; edit or add anyone.
2. **The Draw.** Everyone gets a real five-card hand, ranked strongest to weakest into seats A, K, Q, J, 10, 9… Ties are broken by drawing a single card (the house rule), and the poker hands stand.
3. **Gifts, opened.** Optionally label each gift as it is unwrapped, so the raid log reads like the real table ("wool socks", "the big box"). Blank labels become Gift 1, Gift 2, and so on.
4. **The Raid.** The highest active seat acts: challenge a lower seat or pass and retire. Challenger wins → gifts swap and the challenger retires. Challenger loses → no swap, seats swap, and the challenger stays in. A tied duel deals one extra card each and compares the best five, repeating until a hand is clearly stronger. **The same two players can't duel twice in a row**, so the next challenge must involve somebody else; at two players that forces the defender to pass, and the last duel settles the game. The roster, the current turn, and the saga update after every move. With the optional **Defender's reward → Option to swap and retire** rule, a defending winner is offered a dialog: keep the gift and stay, or swap gifts and retire.
5. **The Keep.** When one active seat remains, the table shows the Keeper, the final gift for everyone, and a print-ready summary.

The game saves to `localStorage` after every action, so a refresh or a locked phone does not lose the table. **New game** starts over.

Ties follow fixed house rules: Round 1 ties draw one card each (the poker hands stand as dealt), and duel ties deal one extra card each and compare the best five, repeating until a hand is clearly stronger. The only selectable rule is the optional **Defender's reward** variant below.

## Play with real cards

The digital table also has a manual mode for playing with a real deck. Tick **Play with real cards** in setup:

1. **Enter the seat order.** Deal real hands at the table, then set each seat (Ace first) from the dropdowns. Ties are settled at the table; enter the final order. The order can be reopened until the Raid begins.
2. **Label the gifts** as they are opened, exactly as in the digital game.
3. **Declare each challenge.** When someone challenges, a dialog asks **Challenger won** or **Defender won**. The engine applies the same rules — gifts swap and the challenger retires, or seats swap and the challenger stays — and writes the same saga, without hand names.
4. **The Keep** works the same way.

Nothing is random in this mode: no cards are dealt and no winner is decided by the app. The optional defender swap-and-retire variant still applies, and the table survives a refresh. Leave the box unticked to play the fully digital game; both modes share the same seats, gifts, rules, and saga.

## Rule experiments

The default ruleset stays as printed: the challenger stakes their seat, the defender stakes their gift, and the winner takes the other's stake. Two defender-reward variants were considered and are recorded here in case the family wants to revisit them.

### Variant 1 — swap and retire (available as an option)

When the defender wins, the seats swap first, then the defender may trade gifts with the challenger and retire instead of keeping the gift and staying.

- **Enable it** in the digital table under **Defender's reward → Option to swap and retire**. When the defender wins, a dialog offers **Keep and stay** or **Swap and retire**.
- **Why it is optional:** if the defender prefers the challenger's gift, the swap hands the losing challenger the gift they challenged for. The duel then decides *who retires* rather than *who gets the gift*. It is a coherent trade, but it changes what the duel is for.
- Escape in the dialog keeps the gift (the standard outcome).

### Variant 2 — swap and stay (rejected)

The defender may swap gifts and remain active.

- **Rejected** because the defender would collect both stakes: the better gift (in their view) and the higher seat, while the challenger must retire to get the gift. That makes defending strictly better than challenging.
- It also hands the losing challenger the contested gift, so the duel decides even less.
- Worth remembering why it is tempting: a challenge is evidence that the challenger wants the defender's gift, so the defender already holds the prize. Swapping is usually a taste-based trade, not an upgrade.

### Default — seat only

The defender keeps the gift that was just fought over and takes the challenger's seat: safety from everyone below, more legal targets, and the first move. In an eight-seat game, a seat-7 defender beating a seat-2 challenger jumps five places at once.

## Test the engines

```bash
node tests/poker.test.js
node tests/game.test.js
```

`poker.test.js` runs 45 assertions covering all ten hand categories, every tie-break, exact ties, the best-five-of-more evaluator, the 52-card deck limit, dealing, and seat labels.

`game.test.js` runs 43 assertions covering both tables: player limits, rank order, card tie-breaks, gift assignment, legal challenges, the no-rematch rule, passing, both challenge outcomes, extra-card duel ties, the unbeatable-hand fallback, the optional defender variant, manual seat entry and declared challenges, full games played to the end, gift conservation, and JSON round-tripping.

Both exit non-zero on failure, so they can go straight into CI. The same poker engine powers the **Deal yourself a seat** demo and the digital table, so passing tests mean the ranking logic is sound.

## Manual QA checklist

1. **No horizontal scroll** at 1440, 1024, 820, and 390 px wide. The page should fit exactly.
2. **Dealer demo**: press *Deal my fate* twice. Five cards flip and five to eight seat rows appear (A, K, Q, J, 10, 9, 8, 7), with a different table size and a fresh draw from the 19-name family bucket each time. The "You" row is highlighted, the badge shows the current player count, and the result line matches the seat. No console errors.
3. **Checklist**: tick all nine boxes. The meter reaches 100%, the message becomes "Boar-approved. Go wrap it.", and the wax seal appears.
4. **Print**: press *Print the rules* (in *How to Play* or the footer). The print preview should hide the hero, nav, dealer, checklist, and footer, and show the gift rules, how-to-play, and all open House Rules. The URL should print in the header.
5. **Skål**: press *Raise a horn* or *Skål!*. A toast appears and confetti fires. With **Reduce Motion** enabled in your OS, the confetti is skipped but the toast remains.
6. **Keyboard**: Tab from the top. The skip link appears, focus outlines are visible, the checklist is operable, and the House Rules accordions open with Enter/Space.
7. **Responsive**: on a phone, the nav should fit in one row (or scroll cleanly), the hero title should not clip, and the dealer cards should stay inside the panel.
8. **Content**: the wordmark should read **Norse Pig**, not "Norse Pia" (the gold gradient used to clip the *g* descender; it is fixed).
9. **Digital table**: open `table.html`, pick 8 players, and deal. Seats should run A through 7 with five cards each. Begin the Raid, run it to the end, and confirm one Keeper remains with every gift still in play exactly once. Reload mid-game and confirm the table is restored. Press **New game** twice and confirm it returns to setup.
10. **Final duel**: when only two seats remain and the higher seat wins a challenge, the duel hands and the outcome should appear first, with a **See the results** button. Only then should the Keeper screen replace them.
11. **Real cards**: tick **Play with real cards**, submit, and set a seat order. The draw screen should show no cards. In the Raid, a challenge should open a *Who won the challenge?* dialog; declaring a winner should apply the normal gift/seat rule and log it without hand names. Reload mid-raid and confirm the manual table is restored.

## Project files

| File | What it does |
| --- | --- |
| `index.html` | Rules and story page |
| `gifts.html` | Gift guide: rules-safe ideas, anti-lame framework, AI prompt |
| `table.html` | The digital table |
| `styles.css` | Entire visual system for all three pages, responsive rules, print stylesheet |
| `poker.js` | Dependency-free five-card poker evaluator (browser + Node) |
| `game.js` | The Draw / The Raid state machine: seats, gifts, turn order, declared duels, log (browser + Node) |
| `family.js` | The shared 19-name family bucket used by both pages |
| `app.js` | Gift value, scroll reveals, nav state, dealer demo, checklist, snow, confetti, print |
| `gifts.js` | Copy-to-clipboard for the gift prompt, footer year |
| `table.js` | Table interface: setup, manual seat order, draw, raid, declared duels, roster, saga |
| `tests/poker.test.js` | Node test suite for `poker.js` |
| `tests/game.test.js` | Node test suite for `game.js` |
| `images/norse-pig-hero-*.webp/jpg` | Optimized hero art (the original 3.1 MB PNG is still in `images/`) |
| `images/og-norse-pig.png` | 1200 × 630 social-share card |
| `images/poker-cheatsheet.png` | Original hand-strength cheat sheet, linked from Round 1 |
| `favicon.ico`, `images/favicon-32.png`, `images/favicon-192.png` | Gold-boar browser icon and home-screen PNGs |
| `images/favicon-preview.png` | Before/after favicon preview |

To change the target gift value, edit `GIFT_VALUE` at the top of `app.js` (currently `50`). The $40–$60 range is written into the HTML; update those spans too if you make a permanent change.

To change the family names, edit the list in `family.js`. Both pages read from it: the home-page demo draws a random 5–8 player table from that bucket (always keeping one highlighted row as "You"), and the digital table prefills its setup with the same names. The game itself supports 3–10 players with one deck.

## Deploy to GitHub Pages

This is already a GitHub Pages site: repo `etho201/norse-pig`, branch `main`, served from the repository root. There is no build step, no server-side code, and no runtime dependency beyond the Google Fonts stylesheet.

1. In the repo, open **Settings → Pages → Build and deployment** and confirm **Source: Deploy from a branch**, **Branch: `main`**, **Folder: `/ (root)`**.
2. Commit and push the redesign:

   ```bash
   git add .
   git commit -m "Redesign Norse Pig for the holidays"
   git push origin main
   ```

3. Wait for the Pages build (usually under a minute), then open <https://etho201.github.io/norse-pig/>. If you still see the old page, hard-refresh — GitHub Pages caches for about 10 minutes.

The `.nojekyll` file at the root tells Pages to serve the files as-is instead of running Jekyll.

GitHub Pages caches assets for ten minutes. Both HTML files reference `styles.css` and the scripts with a `?v=` query; bump that value on each deploy (`styles.css?v=…` plus the script tags in `index.html` and `table.html`) so returning visitors fetch the new files instead of a cached copy.

Any static host will also work — Netlify, Cloudflare Pages, Vercel, S3, or a plain web server — because the whole app is `index.html` + CSS + JS + images. GitHub Pages is the simplest fit.
