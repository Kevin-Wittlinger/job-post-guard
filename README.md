# Job Post Guard

A browser extension for Brave (and other Chromium browsers) that scans job postings
on **LinkedIn** and **Indeed** for two categories of red flags:

1. **Company impersonation** — a posting claims to be from a well-known company
   (Amazon, Microsoft, a bank, etc.) but the contact email or "Apply" link uses a
   free email provider, a lookalike/typosquatted domain, or an unrelated domain.
2. **Malicious or suspicious links** — links in the description that use URL
   shorteners, point straight to an executable file, use a raw IP address instead
   of a domain, use a risky top-level domain, or whose visible text doesn't match
   where they actually go.

It also flags common scam-content patterns: requests for SSN/bank details before
any real hiring step, upfront "fees," pressure to move to WhatsApp/Telegram
immediately, and high-pressure "no interview needed" language.

Flagged postings get an inline warning banner on the page itself, and high-risk
postings (score ≥ 60/100) trigger a one-time browser notification. There's also
a small floating indicator (bottom-right corner of the page, like Simplify's
widget) that's always visible while you're on a job listings/search/view page —
it updates live as you click through job listings, so you don't need to click
the extension's toolbar icon each time. Click the floating indicator to expand
it and see the score breakdown; drag its handle to reposition it (your chosen
spot is remembered). The toolbar popup still works too, and shows the same info
for whichever tab is active.

The extension only runs on actual job-listing pages, not your whole LinkedIn/
Indeed session:
- LinkedIn: any `linkedin.com/jobs/...` URL (job search and individual postings)
- Indeed: `indeed.com/jobs...` (search results), `indeed.com/viewjob...`
  (a single posting), and Indeed's keyword/city search URLs
  (`indeed.com/q-...-jobs.html`)

It won't inject on your LinkedIn feed, messaging, profile pages, or Indeed's
homepage.

## Install (Brave, unpacked)

1. Unzip this folder somewhere permanent (don't delete it after installing — Brave
   loads the extension directly from these files).
2. Open Brave and go to `brave://extensions`.
3. Turn on **Developer mode** (top right toggle).
4. Click **Load unpacked** and select the `job-post-guard` folder.
5. Pin the extension (puzzle-piece icon → pin) so it's easy to click.
6. Open a job posting on LinkedIn or Indeed — the extension scans it automatically.

## Notes / limitations

- **Heuristic, not definitive.** This flags *signals* correlated with scam
  postings, not proof. Always use your own judgment, especially for medium-risk
  flags — plenty of legitimate small companies use Gmail for recruiting, for
  instance.
- **Selectors may drift.** LinkedIn and Indeed periodically change their page
  structure. If the banner stops appearing, the CSS selectors in
  `content-linkedin.js` / `content-indeed.js` likely need small updates.
- **Custom companies.** Click the gear icon in the popup (or go to the extension's
  options page) to add companies beyond the built-in list — useful if you want
  postings for a specific smaller company you're applying to checked as well.
- **No data leaves your browser.** Everything runs locally; nothing is sent to a
  server. `notifications` and `storage` permissions are used only for the
  in-browser alert and your custom company list.

## Files

- `manifest.json` — extension config (Manifest V3)
- `companies.js` — built-in list of frequently-impersonated companies + real domains
- `detector.js` — the heuristic scoring engine (pure functions, no DOM)
- `floating-widget.js` — persistent on-page indicator (Shadow DOM), shared by both content scripts
- `content-linkedin.js` / `content-indeed.js` — scrape the current posting, run
  the detector, inject the warning banner, update the floating widget
- `background.js` — service worker; tracks results per-tab, fires notifications
- `popup.html/css/js` — toolbar popup showing the current tab's scan result
- `options.html/css/js` — settings page for adding custom companies
