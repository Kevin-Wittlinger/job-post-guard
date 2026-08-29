// content-indeed.js
// Content script for Indeed job pages. Similar to content-linkedin.js but with Indeed-specific selectors.

(function () {
  // CSS selector candidates in priority order, same pattern as LinkedIn.
  const COMPANY_SELECTORS = [
    "[data-testid='inlineHeader-companyName'] a",
    "[data-testid='inlineHeader-companyName']",
    ".jobsearch-CompanyInfoContainer a",
    ".jobsearch-InlineCompanyRating a",
    ".jobsearch-CompanyInfoWithoutHeaderImage a",
  ];

  const DESCRIPTION_SELECTORS = [
    "#jobDescriptionText",
    ".jobsearch-jobDescriptionText",
  ];

  const APPLY_SELECTORS = [
    "#applyButtonLinkContainer a",
    "button[id^='indeedApplyButton']",
    "a[id*='apply']",
  ];

  function queryFirst(selectors, root = document) {
    for (const sel of selectors) {
      const el = root.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  function extractLinks(root) {
    return Array.from(root.querySelectorAll("a[href]")).map((a) => ({
      href: a.href,
      text: (a.textContent || "").trim(),
    }));
  }

  // Scrape company, description, links, and apply URL (returns null if not found).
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
      containerForBanner: descEl,
    };
  }

  function removeExistingBanner() {
    const existing = document.querySelector(".jpg-banner");
    if (existing) existing.remove();
  }

  // Inserts inline banner (same as LinkedIn version, medium/high risk only).
  function renderBanner(container, result) {
    removeExistingBanner();
    if (result.level === "low") return;

    const banner = document.createElement("div");
    banner.className = `jpg-banner jpg-banner-${result.level}`;
    const icon = result.level === "high" ? "\u26A0\uFE0F" : "\u2757";
    const label =
      result.level === "high"
        ? "High risk - possible scam"
        : "Some red flags detected";

    banner.innerHTML = `
      <div class="jpg-banner-header"><span class="jpg-banner-icon">${icon}</span> Job Post Guard: ${label} (score ${result.score}/100)</div>
      <ul>${result.findings.map((f) => `<li>${escapeHtml(f)}</li>`).join("")}</ul>
    `;
    container.parentElement.insertBefore(banner, container);
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  // Same dedupe key strategy as LinkedIn to avoid redundant re-analysis.
  let lastKey = "";

  function runAnalysis() {
    const posting = gatherPosting();
    if (!posting) {
      JPGWidget.setIdle();
      removeExistingBanner();
      lastKey = "";
      return;
    }

    const key =
      posting.companyName + "::" + posting.descriptionText.slice(0, 80);
    if (key === lastKey) return;
    lastKey = key;

    const result = analyzePosting(posting);
    renderBanner(posting.containerForBanner, result);
    JPGWidget.update(posting.companyName, result);

    chrome.runtime.sendMessage({
      type: "POSTING_ANALYZED",
      site: "indeed",
      companyName: posting.companyName,
      url: location.href,
      result,
    });
  }

  JPGWidget.init();

  // Watch for DOM mutations and debounce (Indeed also uses SPA-like updates).
  const observer = new MutationObserver(() => {
    clearTimeout(window.__jpgDebounce);
    window.__jpgDebounce = setTimeout(runAnalysis, 700);
  });

  observer.observe(document.body, { childList: true, subtree: true });

  // Merge user-added companies before first scan.
  chrome.storage.local.get(["customCompanies"], (data) => {
    if (data.customCompanies)
      Object.assign(KNOWN_COMPANIES, data.customCompanies);
    setTimeout(runAnalysis, 1200);
  });
})();
