# Norse Pig

An original Thomsen family Christmas gift exchange — poker luck, a pile of wrapped gifts, and a little Danish hygge — redesigned as a festive one-page site.

Deploys to: <https://etho201.github.io/norse-pig/>

## Run it locally

The site is plain HTML, CSS, and JavaScript. There is no build step.

```bash
cd norse-pig
python3 -m http.server 8000
```

Then open <http://localhost:8000/>.

Use a local server rather than double-clicking `index.html`; it keeps the Google Fonts, relative image paths, and the print behaviour closer to the GitHub Pages version.

## Test the poker engine

```bash
node tests/poker.test.js
```

That runs 39 assertions covering all ten hand categories, every tie-break, exact ties, the 52-card deck limit, dealing, and seat labels. It exits non-zero on failure, so it can go straight into CI.

The same engine powers the **Deal yourself a seat** demo on the page. If the tests pass, the demo's ranking logic is sound.

## Manual QA checklist

1. **No horizontal scroll** at 1440, 1024, 820, and 390 px wide. The page should fit exactly.
2. **Dealer demo**: press *Deal my fate* twice. Five cards flip and five to eight seat rows appear (A, K, Q, J, 10, 9, 8, 7), with a different table size and a fresh draw from the 19-name family bucket each time. The "You" row is highlighted, the badge shows the current player count, and the result line matches the seat. No console errors.
3. **Checklist**: tick all six boxes. The meter reaches 100%, the message becomes "Boar-approved. Go wrap it.", and the wax seal appears.
4. **Print**: press *Print the rules* (in *How to Play* or the footer). The print preview should hide the hero, nav, dealer, checklist, and footer, and show the gift rules, how-to-play, and all open House Rules. The URL should print in the header.
5. **Skål**: press *Raise a horn* or *Skål!*. A toast appears and confetti fires. With **Reduce Motion** enabled in your OS, the confetti is skipped but the toast remains.
6. **Keyboard**: Tab from the top. The skip link appears, focus outlines are visible, the checklist is operable, and the House Rules accordions open with Enter/Space.
7. **Responsive**: on a phone, the nav should fit in one row (or scroll cleanly), the hero title should not clip, and the dealer cards should stay inside the panel.
8. **Content**: the wordmark should read **Norse Pig**, not "Norse Pia" (the gold gradient used to clip the *g* descender; it is fixed).

## Project files

| File | What it does |
| --- | --- |
| `index.html` | Page structure, copy, inline SVG icon sprite |
| `styles.css` | Entire visual system, responsive rules, print stylesheet |
| `poker.js` | Dependency-free five-card poker evaluator (browser + Node) |
| `app.js` | Gift value, scroll reveals, nav state, dealer demo, checklist, snow, confetti, print |
| `tests/poker.test.js` | Node test suite for `poker.js` |
| `images/norse-pig-hero-*.webp/jpg` | Optimized hero art (the original 3.1 MB PNG is still in `images/`) |
| `images/og-norse-pig.png` | 1200 × 630 social-share card |
| `images/poker-cheatsheet.jpg` | Original hand-strength cheat sheet, linked from Round 1 |

To change the minimum gift value, edit `GIFT_VALUE` at the top of `app.js` (currently `50`). The HTML contains a `50` fallback for no-JavaScript visitors; update those spans too if you make a permanent change.

To change the sample family names, edit `NAME_BUCKET` in `app.js`. The demo draws a random 5–8 player table from that bucket, always keeping the highlighted row as "You" (the viewer). The game itself supports 3–10 players with one deck.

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

Any static host will also work — Netlify, Cloudflare Pages, Vercel, S3, or a plain web server — because the whole app is `index.html` + CSS + JS + images. GitHub Pages is the simplest fit.
