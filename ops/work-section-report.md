# Our Work section — 3/2/1 card grid (visual refinement)

## What changed
- `dist/index.html` (+ root mirror `index.html`): rewrote `#work` into three equal cards,
  each with a 16:9 thumbnail (`object-fit: cover`), category, name, concise description,
  a "View Project" CTA and a small caption note. Removed the old Mbote showcase
  (browser + phone frames) from the card; `#mbote-detail` case study is untouched. Mbote
  keeps `#mbote-detail` ("View Project") and `#contact` ("Discuss a similar project")
  plus both full-size screenshot links; OpenDuka keeps its full-size link; shopfront is
  labelled "Concept". Links/copy preserved; only card descriptions shortened.
- `dist/assets/css/site.css` (+ root mirror): CSS Grid — 3 columns desktop, 2 tablet,
  1 mobile; centred, ~1200 px max width (`.wrap-wide`); consistent 16:9 thumbs, subtle
  border, 18 px radius, amber border on hover (no shadows, no new animations). Removed
  dead work-card rules; kept brand tokens and typography.

## Measured dimensions (rendered in Chromium)
| Viewport | Before (task body) | After |
|---|---|---|
| 1440 desktop | 3 cards 1160 px wide, 997–1051 px tall, section 2710 px | 3 cols, cards 384×605 (equal), section 905 px |
| 1024 tablet  | not recorded | 2 cols, cards 453×599 (equal), section 1504 px |
| 390 mobile   | not recorded | 1 col, cards 350 px wide, section 2119 px |

No horizontal overflow at any width; thumbnails render at exactly 16:9 (1.778), no distortion.

## Verification
- `node scripts/sync-public.mjs` — dist → root mirror, no drift.
- `node scripts/deploy-config.mjs --write-and-check` — OK: 30 rules, 23 pages, six headers.
- `node --test tests/*.test.mjs` — 149 passed, 0 failed.
- Browser checks at 1440/1024/390: 3/2/1 columns, no horizontal scroll, no distortion;
  card titles and "View Project" buttons share baselines at 1440.

## Notes / not verified
- Repo had no `orion/work-section` branch and `repo-work` was mid-rebase, so I created
  `orion/work-section` off `main` (tree identical to the stated base `91045d8`) in a
  separate worktree `…/migration/work-section`; `repo-work` left untouched. Nothing
  committed, pushed or deployed.
- Followed the README dist-edit chain (sync-public + deploy-config + tests); skipped the
  `build:production` social-preview/metadata step — unrelated to a content/CSS edit.
- Image files left as-is (≤94 KB, two of three already WebP); no srcset generated since
  `object-fit: cover` crops instead of distorts. Only 1440/1024/390 visually checked.

## Caching correction (added after the staging preview)

The staging preview deployed correctly but a returning visitor saw the old layout: `/assets/*`
was served `Cache-Control: public, max-age=31536000, immutable` with **unhashed** URLs, so a
browser kept the pre-change stylesheet for a year and styled the new markup with it.

- `config/deploy/headers.txt` (copied to `dist/_headers` by deploy-config): `/assets/*` and
  `/fonts/*` are now `public, max-age=0, must-revalidate`. No rule caches an unhashed URL as
  immutable; the misleading "Hashed, immutable assets" comment is corrected, and the file
  records content-hashing as a future optimisation.
- One-time URL version marker `?v=20261206` on every `assets/css/*.css` and `assets/js/*.js`
  reference across all 23 pages (83 references), so a browser holding the old immutable copy
  has no cache entry for the new URL and fetches it immediately.
- `tests/caching.test.mjs` (5 tests): no immutable directive on unhashed assets, source and
  built headers agree, every page versions its CSS/JS with one marker, six security headers
  preserved. Suite: 159 tests, 0 failures.
- Rendered in Chromium at 1440: 3 columns, cards 384x605, section 905 px, stylesheet requested
  as `assets/css/site.css?v=20261206`.
