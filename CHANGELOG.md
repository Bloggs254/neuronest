# NeuroNest changes

## Selected Projects layout preview

Aligned four projects in two columns from 900px, with one column below. Kept all project text and links. Restore the layout from 1dea667 to undo.

## KodiNest preview

Added KodiNest to Selected Projects with fictional dashboard screenshots, a contact link and updated project list checks. Restore the pre-preview backup at 878122e to undo.

## Staging verification · 29 December 2026

- Staging run 18 checked the new Mbote page on the live domain and rolled staging back. The staging checker now tests each sitemap path on the staging site, including the page used for the security header check.
- The website files, live sitemap and production checks are unchanged. Revert this checker commit to restore the previous behaviour.

## Email and phone preview · 29 December 2026

- Kept the email address and both email links. Added Copy email with a temporary Copied confirmation and manual instructions if the browser blocks copying.
- Cropped Mbote’s existing phone screenshot around the four business figures up to 600px wide. Kept the demonstration label and the original desktop image.
- Verified package content against b76fc53 and checked 14 screen widths. All 160 automated tests passed. Copy success and denial were tested with a simulated clipboard.

To undo this local change, revert the email and phone preview commit. The previous version is also saved in neuronest-before-email-b76fc53.zip.

## Local preview · 29 December 2026

- Grouped the desktop menu beside Contact. Links have 28px gaps and the gap before Contact is 40px. The mobile menu still starts at 960px.
- Replaced the large homepage logo with the Mbote demo dashboard, updated the introduction and linked the existing WhatsApp number.
- Moved the full demonstration to work/mbote.html. The homepage now has a short summary that identifies the fictional example.
- Hid guide links and the homepage guide section. The old address stays out of search results and the sitemap until approval.
- Simplified the package lists on the homepage and website services page. Prices and inclusions remain those of the original a2a6d6fb version.
- Added one-time fades, subtle hover movement and a contact logo that draws once. The content remains visible without scripts and the effects respect reduced motion.

The original version remains on local main and in the separate neuronest-main-a2a6d6fb.zip backup. No publication or deployment.
