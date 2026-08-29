// content-linkedin.js
// Content script for LinkedIn job pages. Uses fallback selectors to handle page changes.
// Wrapped in IIFE to avoid leaking into page's global scope.
(function () {
  // CSS selector candidates in priority order; first match wins.
  const COMPANY_SELECTORS = [
    ".job-details-jobs-unified-top-card__company-name a",
    ".job-details-jobs-unified-top-card__company-name",
    ".jobs-unified-top-card__company-name a",
    ".jobs-unified-top-card__company-name",
    "a[data-tracking-control-name='public_jobs_topcard-org-name']",
  ];

  const DESCRIPTION_SELECTORS = [
    "#job-details",
    ".jobs-description__content",
    ".jobs-box__html-content",
    ".show-more-less-html__markup",
  ];

  const APPLY_SELECTORS = [
    "a.jobs-apply-button--top-card",
    "a[data-tracking-control-name*='apply']",
    "button[data-tracking-control-name*='apply']",
  ];

  // Returns first matching element from selector array or null.
  function queryFirst(selectors, root = document) {
    for (const sel of selectors) {
      const el = root.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  // Extracts links from job description as {href, text} objects.
  function extractLinks(root) {
    return Array.from(root.querySelectorAll("a[href]")).map((a) => ({
      href: a.href, // resolved absolute URL
      text: (a.textContent || "").trim(),
    }));
  }

  // Gathers company name, description, links, and apply URL from current posting.
  // Returns null if essential elements not found.
  function gatherPosting() {
    const companyEl = queryFirst(COMPANY_SELECTORS);
    const descEl = queryFirst(DESCRIPTION_SELECTORS);
    const applyEl = queryFirst(APPLY_SELECTORS);

    if (!companyEl || !descEl) return null;

    let applyUrl = "";
    if (applyEl && applyEl.tagName === "A") applyUrl = applyEl.href;

    return {
      companyName: (companyEl.textContent || "").trim(),
      descriptionText: (descEl.textContent || "").trim(),
      links: extractLinks(descEl),
      applyUrl,
      containerForBanner: descEl, // for renderBanner()
    };
  }

  // Removes existing banner to prevent duplicates when switching postings.
  function removeExistingBanner() {
    const existing = document.querySelector(".jpg-banner");
    if (existing) existing.remove();
  }

  // Inserts inline warning banner above job description (only for medium/high risk).
  function renderBanner(container, result, companyName) {
    removeExistingBanner();
    if (result.level === "low") return;

    const banner = document.createElement("div");
    banner.className = `jpg-banner jpg-banner-${result.level}`;
    const icon = result.level === "high" ? "\u26A0\uFE0F" : "\u2757";
    const label =
      result.level === "high"
        ? "High risk - possible scam"
        : "Some red flags detected";

    // Escape findings text to prevent HTML injection.
    banner.innerHTML = `
      <div class="jpg-banner-header"><span class="jpg-banner-icon">${icon}</span> Job Post Guard: ${label} (score ${result.score}/100)</div>
      <ul>${result.findings.map((f) => `<li>${escapeHtml(f)}</li>`).join("")}</ul>
    `;
    container.parentElement.insertBefore(banner, container);
  }

  // Escapes HTML by converting through DOM's textContent -> innerHTML.
  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  // Tracks last analyzed posting to avoid redundant re-analysis (company + first 80 chars).
  let lastKey = "";

  function runAnalysis() {
    const posting = gatherPosting();
    if (!posting) {
      // No posting currently displayed; reset to idle state.
      JPGWidget.setIdle();
      removeExistingBanner();
      lastKey = ""; // reset so returning to same posting re-triggers analysis
      return;
    }

    const key =
      posting.companyName + "::" + posting.descriptionText.slice(0, 80);
    if (key === lastKey) return; // same posting, skip analysis
    lastKey = key;

    const result = analyzePosting(posting); // from detector.js
    renderBanner(posting.containerForBanner, result, posting.companyName);
    JPGWidget.update(posting.companyName, result); // from floating-widget.js

    // Send result to background worker for notifications and popup display.
    chrome.runtime.sendMessage({
      type: "POSTING_ANALYZED",
      site: "linkedin",
      companyName: posting.companyName,
      url: location.href,
      result,
    });
  }

  // Create floating widget immediately (idempotent init).
  JPGWidget.init();

  // Watch for DOM mutations and debounce re-analysis (LinkedIn uses SPA navigation).
  const observer = new MutationObserver(() => {
    clearTimeout(window.__jpgDebounce);
    window.__jpgDebounce = setTimeout(runAnalysis, 700);
  });

  observer.observe(document.body, { childList: true, subtree: true });

  // Load custom companies before first analysis.
  chrome.storage.local.get(["customCompanies"], (data) => {
    if (data.customCompanies)
      Object.assign(KNOWN_COMPANIES, data.customCompanies);
    setTimeout(runAnalysis, 1200); // delay to let page finish initial render
  });
})();
